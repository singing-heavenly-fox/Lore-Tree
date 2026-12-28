import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AttachedSourceItem } from "../sourceQueue";
import { buildCombinedSourceText } from "../sourceQueue";
import { chunkByPages } from "../pdfChunker";
import {
  buildAiPrompt,
  generateSkillTreeFromText,
  saveGeminiApiKey,
  saveGeminiModel,
} from "../aiGenerator";
import { saveAIConfig, createBackup, parseBackup } from "../storage";
import * as storageModule from "../storage";
import {
  deletePdfBlob,
  getPdfBlobUrl,
  pdfBlobStorageKey,
  revokePdfBlobUrl,
  storePdfBlob,
} from "../pdfBlobStore";

// Build a minimal realistic in-memory IDBObjectStore with keyPath="treeId"
// so pdfBlobStore's get, getAll, put, and delete logic run verbatim.
const fakePdfStore = new Map<string, Record<string, unknown>>();

function createFakeDb(): IDBDatabase {
  let pending = 0;
  const tx = {
    oncomplete: null as ((ev: Event) => void) | null,
    onerror: null as ((ev: Event) => void) | null,
    onabort: null as ((ev: Event) => void) | null,
    objectStore: () => objectStore,
  };

  const trackRequest = <T,>(executor: () => T): IDBRequest<T> => {
    pending += 1;
    const req = {
      result: undefined as unknown as T,
      error: null,
      onsuccess: null as ((ev: Event) => void) | null,
      onerror: null as ((ev: Event) => void) | null,
    };
    queueMicrotask(() => {
      try {
        req.result = executor();
        req.onsuccess?.(new Event("success"));
      } catch (err) {
        (req as unknown as { error: unknown }).error = err;
        req.onerror?.(new Event("error"));
      } finally {
        pending -= 1;
        if (pending === 0) {
          queueMicrotask(() => {
            if (pending === 0) {
              tx.oncomplete?.(new Event("complete"));
            }
          });
        }
      }
    });
    return req as unknown as IDBRequest<T>;
  };

  const objectStore = {
    keyPath: "treeId",
    put: (record: Record<string, unknown>, explicitKey?: IDBValidKey) =>
      trackRequest(() => {
        if (explicitKey !== undefined) {
          throw new DOMException(
            "Failed to execute 'put' on 'IDBObjectStore': The object store uses in-line keys and the key parameter was provided.",
            "DataError"
          );
        }
        const key = String(record.treeId ?? "");
        fakePdfStore.set(key, record);
        return key;
      }),
    get: (key: IDBValidKey) =>
      trackRequest(() => fakePdfStore.get(String(key)) ?? undefined),
    getAll: () => trackRequest(() => [...fakePdfStore.values()]),
    delete: (key: IDBValidKey) =>
      trackRequest(() => {
        fakePdfStore.delete(String(key));
        return undefined;
      }),
    getAllKeys: () =>
      trackRequest(() => [...fakePdfStore.keys()] as IDBValidKey[]),
  };

  return {
    transaction: () => tx,
  } as unknown as IDBDatabase;
}

vi.mock("../storage", async (importOriginal) => {
  const actual = await importOriginal<typeof storageModule>();
  return {
    ...actual,
    openLoreTreeDb: vi.fn(async () => createFakeDb()),
  };
});

function makeSourceItem(
  name: string,
  kind: "pdf" | "docx",
  pages: Array<{ pageNumber: number; text: string; heading?: string }>,
  fakeByteSize?: number,
  selectedPageNumbers?: number[]
): AttachedSourceItem {
  const file = new File([`dummy-content-for-${name}`], name, {
    type:
      kind === "pdf"
        ? "application/pdf"
        : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  if (typeof fakeByteSize === "number") {
    Object.defineProperty(file, "size", { value: fakeByteSize });
  }

  const combinedText = pages.map((p) => p.text).join("\n\n");

  return {
    id: `item-${name}`,
    file,
    kind,
    document: {
      fileName: name,
      kind,
      pageCount: pages.length,
      pages: pages.map((p) => ({
        pageNumber: p.pageNumber,
        text: p.text,
        charCount: p.text.length,
        ...(p.heading ? { heading: p.heading } : {}),
      })),
      fullText: pages
        .map((p) => `--- Page ${p.pageNumber} ---\n${p.text}`)
        .join("\n\n"),
      markdown: combinedText,
      previewHtml: `<p>${combinedText}</p>`,
      estimatedTokens: Math.ceil(combinedText.length / 4),
      quality: "high",
      totalMathGlyphs: 0,
      chapters: pages.map((p) => ({
        title: p.heading ?? `Section ${p.pageNumber}`,
        pageNumber: p.pageNumber,
      })),
    } as AttachedSourceItem["document"],
    selectedPages: new Set(
      selectedPageNumbers ?? pages.map((p) => p.pageNumber)
    ),
  };
}

function geminiJsonResponse(payload: unknown): Response {
  return new Response(
    JSON.stringify({
      candidates: [
        {
          content: {
            parts: [{ text: JSON.stringify(payload) }],
          },
        },
      ],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
}

describe("multi-document synthesis pipeline", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    localStorage.clear();
    fakePdfStore.clear();
    saveAIConfig({
      activeProvider: "gemini",
      providers: {
        gemini: { apiKey: "test-gemini-key", model: "gemini-2.5-flash" },
        openai: { apiKey: "", model: "gpt-4o-mini" },
        anthropic: { apiKey: "", model: "claude-sonnet-4-20250514" },
        openrouter: { apiKey: "", model: "google/gemini-2.5-flash" },
        deepseek: { apiKey: "", model: "deepseek-chat" },
        groq: { apiKey: "", model: "llama-3.3-70b-versatile" },
        ollama: { apiKey: "", model: "llama3.1", baseUrl: "http://localhost:11434/v1" },
      },
    });
    saveGeminiApiKey("test-gemini-key");
    saveGeminiModel("gemini-2.5-flash");
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("assembles ordered SOURCE boundaries across multiple PDFs and Word docs", () => {
    const mod1 = makeSourceItem("Module1.pdf", "pdf", [
      { pageNumber: 1, text: "Limits and continuity." },
      { pageNumber: 2, text: "Derivative rules." },
    ]);

    const mod2 = makeSourceItem(
      "Module2.pdf",
      "pdf",
      [
        { pageNumber: 1, text: "Intro to integrals." },
        { pageNumber: 2, text: "Substitution method." },
      ],
      undefined,
      [2]
    );

    const notes = makeSourceItem("Notes.docx", "docx", [
      { pageNumber: 1, text: "# Integration Notes\n- Review u-substitution." },
    ]);

    const combined = buildCombinedSourceText([mod1, mod2, notes]);
    const idx1 = combined.indexOf("=== SOURCE 1: Module1.pdf (Pages 1-2) ===");
    const idx2 = combined.indexOf("=== SOURCE 2: Module2.pdf (Pages 2) ===");
    const idx3 = combined.indexOf("=== SOURCE 3: Notes.docx ===");

    expect(idx1).toBeGreaterThanOrEqual(0);
    expect(idx2).toBeGreaterThan(idx1);
    expect(idx3).toBeGreaterThan(idx2);
    expect(combined).not.toContain("Intro to integrals.");

    const prompt = buildAiPrompt(
      combined,
      25,
      "concept-roadmap",
      "",
      ["Module1.pdf", "Module2.pdf", "Notes.docx"]
    );
    expect(prompt).toContain("Multi-document synthesis rules (3 attached sources");
    expect(prompt).toContain("Merge overlapping or repeated concepts");
    expect(prompt).toContain("distinct Phase Zones");
    expect(prompt).toContain('"sourceFile"');
  });

  it("splits multi-file chunks cleanly without crossing file boundaries", () => {
    const text = [
      "=== SOURCE 1: Module1.pdf (Pages 1-2) ===",
      "--- Page 1 ---\nAlpha topic ".repeat(200),
      "--- Page 2 ---\nBeta topic ".repeat(200),
      "=== SOURCE 2: Module2.pdf (Pages 1-1) ===",
      "--- Page 1 ---\nGamma topic ".repeat(200),
    ].join("\n\n");

    const chunks = chunkByPages(text, [], 4000);
    const mod1Chunks = chunks.filter((c) => c.sourceFile === "Module1.pdf");
    const mod2Chunks = chunks.filter((c) => c.sourceFile === "Module2.pdf");
    expect(mod1Chunks.length).toBeGreaterThan(0);
    expect(mod2Chunks.length).toBeGreaterThan(0);
    expect(mod1Chunks.every((c) => !c.text.includes("Gamma topic"))).toBe(true);
    expect(mod2Chunks.every((c) => !c.text.includes("Alpha topic"))).toBe(true);
  });

  it("attaches ordered Gemini inlineData PDF parts alongside .docx Markdown when <= 18 MB and assigns distinct phase colors", async () => {
    const mod1 = makeSourceItem("Module1.pdf", "pdf", [
      { pageNumber: 1, text: "Module 1 core basics. ".repeat(700) }, // > 24k total to verify inline bypasses chunking when <= 18 MB
    ]);
    const mod2 = makeSourceItem("Module2.pdf", "pdf", [
      { pageNumber: 1, text: "Module 2 intermediate topics. ".repeat(700) },
    ]);
    const notes = makeSourceItem("LectureNotes.docx", "docx", [
      { pageNumber: 1, text: "# Exam Synthesis\nCombine derivatives and integrals." },
    ]);

    const combined = buildCombinedSourceText([mod1, mod2, notes]);
    const capturedRequests: Array<{ parts: Array<Record<string, unknown>> }> = [];

    globalThis.fetch = vi.fn(async (_url, init) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        contents: Array<{ parts: Array<Record<string, unknown>> }>;
      };
      capturedRequests.push({ parts: body.contents[0].parts });

      return geminiJsonResponse({
        id: "calc-multi-tree",
        title: "Calculus Multi-Source Mastery",
        nodes: [
          {
            id: "limits",
            title: "Limits & Derivatives",
            description: "Foundation calculus",
            xp: 100,
            prerequisites: [],
            status: "Locked",
            notes: "",
            links: [],
            resourceUrl: "",
            sourceFile: "module1.pdf", // lowercase test for canonicalization
            pdfPages: [1, 1],
          },
          {
            id: "integrals",
            title: "Integral Techniques",
            description: "Applied integration",
            xp: 180,
            prerequisites: ["limits"],
            status: "Locked",
            notes: "",
            links: [],
            resourceUrl: "",
            sourceFile: "Module2.pdf",
            pdfPages: [4, 6],
          },
          {
            id: "exam-capstone",
            title: "Final Calculus Capstone",
            description: "Unified problem solving",
            xp: 350,
            prerequisites: ["integrals"],
            status: "Locked",
            notes: "",
            links: [],
            resourceUrl: "",
            sourceFile: "LectureNotes.docx",
          },
        ],
        edges: [
          { source: "limits", target: "integrals" },
          { source: "integrals", target: "exam-capstone" },
        ],
        chapters: [
          { id: "phase-1", title: "Module 1: Foundations", nodeIds: ["limits"] },
          { id: "phase-2", title: "Module 2: Integration", nodeIds: ["integrals"] },
          { id: "phase-3", title: "Lecture Synthesis", nodeIds: ["exam-capstone"] },
        ],
      });
    }) as unknown as typeof fetch;

    const tree = await generateSkillTreeFromText(combined, {
      maxNodes: 15,
      documentType: "concept-roadmap",
      largeDocChunking: true,
      sourceFileNames: ["Module1.pdf", "Module2.pdf", "LectureNotes.docx"],
      pdfInput: {
        file: mod1.file,
        mode: "vision-native-pdf",
        pageNumbers: [1],
        quality: "high",
        documentType: "concept-roadmap",
        customInstructions: "",
        additionalPdfs: [
          {
            file: mod2.file,
            pageNumbers: [1],
            quality: "high",
          },
        ],
      },
    });

    // Should be 1 single Gemini request with [text, inlinePdf1, inlinePdf2]
    expect(capturedRequests).toHaveLength(1);
    const sentParts = capturedRequests[0].parts;
    expect(sentParts).toHaveLength(3);
    expect(String(sentParts[0].text)).toContain("=== SOURCE 3: LectureNotes.docx ===");
    expect(sentParts[1].inlineData).toEqual({
      mimeType: "application/pdf",
      data: btoa("dummy-content-for-Module1.pdf"),
    });
    expect(sentParts[2].inlineData).toEqual({
      mimeType: "application/pdf",
      data: btoa("dummy-content-for-Module2.pdf"),
    });

    // Canonical sourceFile & distinct Phase Zone colorTokens
    expect(tree.nodes.find((n) => n.id === "limits")?.sourceFile).toBe("Module1.pdf");
    expect(tree.nodes.find((n) => n.id === "integrals")?.pdfPages).toEqual([4, 6]);
    expect(tree.chapters).toHaveLength(3);
    const colorTokens = new Set(tree.chapters?.map((c) => c.colorToken));
    expect(colorTokens.size).toBe(3);

    // Backup export stays tiny with zero embedded binary blobs
    const backup = createBackup(
      { trees: [tree], activeTreeId: tree.id },
      {},
      {},
      {
        xp: 0,
        lifetimeXp: 0,
        streak: 0,
        lastActiveDate: null,
        totalCompleted: 0,
        longestStreak: 0,
        unlockedAchievements: [],
        ownedCosmetics: ["default"],
        activeTheme: "default",
      }
    );
    const json = JSON.stringify(backup);
    expect(json.length).toBeLessThan(3000);
    expect(json).not.toContain("dummy-content-for-");
    const parsed = parseBackup(json);
    expect(parsed?.library.trees[0].nodes[0].sourceFile).toBe("Module1.pdf");
    expect(parsed?.library.trees[0].nodes[1].pdfPages).toEqual([4, 6]);
  });

  it("falls back to outline-first chunking when combined Gemini PDFs exceed the 18 MB cap", async () => {
    const bigPdf1 = makeSourceItem(
      "Big1.pdf",
      "pdf",
      [{ pageNumber: 1, text: "First big module overview." }],
      10 * 1024 * 1024
    );
    const bigPdf2 = makeSourceItem(
      "Big2.pdf",
      "pdf",
      [{ pageNumber: 1, text: "Second big module overview." }],
      10 * 1024 * 1024
    );
    const combined = buildCombinedSourceText([bigPdf1, bigPdf2]);
    const notices: string[] = [];
    let callCount = 0;

    globalThis.fetch = vi.fn(async (_url, init) => {
      callCount += 1;
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        contents: Array<{ parts: Array<Record<string, unknown>> }>;
      };
      // Ensure NO inlineData parts were sent after falling back
      expect(
        body.contents[0].parts.some((p) => "inlineData" in p)
      ).toBe(false);

      if (callCount < 3) {
        return geminiJsonResponse({
          topics: [
            {
              title: `Chunk Concept ${callCount}`,
              summary: "Key formula and worked example",
              pages: [1],
            },
          ],
        });
      }

      return geminiJsonResponse({
        id: "chunked-big-tree",
        title: "Large Multi-PDF Curriculum",
        nodes: [
          {
            id: "node-1",
            title: "Big1 Concept",
            description: "From Big1",
            xp: 100,
            prerequisites: [],
            status: "Locked",
            notes: "",
            links: [],
            resourceUrl: "",
            sourceFile: "Big1.pdf",
            pdfPages: [1, 1],
          },
          {
            id: "node-2",
            title: "Big2 Capstone",
            description: "From Big2",
            xp: 220,
            prerequisites: ["node-1"],
            status: "Locked",
            notes: "",
            links: [],
            resourceUrl: "",
            sourceFile: "Big2.pdf",
            pdfPages: [1, 1],
          },
        ],
        edges: [{ source: "node-1", target: "node-2" }],
        chapters: [
          { id: "c1", title: "Part 1", nodeIds: ["node-1"] },
          { id: "c2", title: "Part 2", nodeIds: ["node-2"] },
        ],
      });
    }) as unknown as typeof fetch;

    const tree = await generateSkillTreeFromText(combined, {
      maxNodes: 15,
      documentType: "concept-roadmap",
      largeDocChunking: true,
      sourceFileNames: ["Big1.pdf", "Big2.pdf"],
      onNotice: (msg) => notices.push(msg),
      pdfInput: {
        file: bigPdf1.file,
        mode: "vision-native-pdf",
        pageNumbers: [1],
        quality: "high",
        documentType: "concept-roadmap",
        customInstructions: "",
        additionalPdfs: [
          { file: bigPdf2.file, pageNumbers: [1], quality: "high" },
        ],
      },
    });

    expect(notices.some((n) => n.includes("18 MB"))).toBe(true);
    expect(callCount).toBe(3); // 2 chunk digests + 1 final synthesis
    expect(tree.nodes).toHaveLength(2);
    expect(tree.chapters?.map((c) => c.colorToken)).toHaveLength(2);
    expect(tree.chapters?.[0].colorToken).not.toBe(
      tree.chapters?.[1].colorToken
    );
  });

  it("stores, resolves, falls back for legacy keys, and cleans up multi-PDF blobs per tree", async () => {
    expect(pdfBlobStorageKey("tree-a", "Module2.pdf")).toBe(
      "tree-a::Module2.pdf"
    );
    expect(pdfBlobStorageKey("tree-a")).toBe("tree-a");

    const file1 = new File(["pdf-one"], "Module1.pdf", {
      type: "application/pdf",
    });
    const file2 = new File(["pdf-two"], "Module2.pdf", {
      type: "application/pdf",
    });
    const legacyBlob = new Blob(["pdf-legacy"], {
      type: "application/pdf",
    });
    const otherTreeFile = new File(["pdf-other"], "Module1.pdf", {
      type: "application/pdf",
    });

    expect(await storePdfBlob("tree-multi", file1, "Module1.pdf")).toBe(true);
    expect(await storePdfBlob("tree-multi", file2, "Module2.pdf")).toBe(true);
    expect(await storePdfBlob("tree-legacy", legacyBlob)).toBe(true);
    expect(await storePdfBlob("tree-other", otherTreeFile, "Module1.pdf")).toBe(
      true
    );

    const url2 = await getPdfBlobUrl("tree-multi", "Module2.pdf");
    const url1Case = await getPdfBlobUrl("tree-multi", "module1.pdf");
    const urlLegacy = await getPdfBlobUrl("tree-legacy", "SomeRenamed.pdf");

    expect(url2).toBeTruthy();
    expect(url1Case).toBeTruthy();
    expect(urlLegacy).toBeTruthy();

    if (url2) revokePdfBlobUrl(url2);
    if (url1Case) revokePdfBlobUrl(url1Case);
    if (urlLegacy) revokePdfBlobUrl(urlLegacy);

    await deletePdfBlob("tree-multi");
    expect(fakePdfStore.has("tree-multi::Module1.pdf")).toBe(false);
    expect(fakePdfStore.has("tree-multi::Module2.pdf")).toBe(false);
    expect(fakePdfStore.has("tree-other::Module1.pdf")).toBe(true);
    expect(fakePdfStore.has("tree-legacy")).toBe(true);
  });

  it("enforces minSkills contract in prompts, scales output tokens, and auto-expands under-min blueprints", async () => {
    const prompt = buildAiPrompt(
      "Number Theory & Modular Arithmetic notes",
      90,
      "concept-roadmap",
      "",
      ["NumberTheory.pdf"],
      60
    );
    expect(prompt).toContain("AT LEAST 60 and AT MOST 90 distinct skills");
    expect(prompt).toContain("Stopping early at 20–30 skills");

    const initialNodes = Array.from({ length: 30 }, (_, idx) => ({
      id: `init-${idx + 1}`,
      title: `Initial Concept ${idx + 1}`,
      description: `Covers step ${idx + 1}`,
      xp: 100,
      prerequisites: idx > 0 ? [`init-${idx}`] : [],
      status: "Locked",
      notes: "",
      links: [],
      resourceUrl: "",
      sourceFile: "NumberTheory.pdf",
      pdfPages: [1, 10],
    }));

    // Include 1 duplicate title to verify strict deduplication + 32 genuinely new skills.
    const expansionNodes = [
      {
        id: "dup-1",
        title: "Initial Concept 1",
        description: "Duplicate should be skipped",
        xp: 100,
        prerequisites: [],
        phaseId: "p1",
        sourceFile: "NumberTheory.pdf",
        pdfPages: [1, 2],
      },
      ...Array.from({ length: 32 }, (_, idx) => ({
        id: `exp-${idx + 1}`,
        title: `Atomic Technique ${idx + 1}`,
        description: `Modular identity a ≡ b (mod ${idx + 2})`,
        xp: 120,
        prerequisites: [idx === 0 ? "init-15" : `exp-${idx}`],
        phaseId: idx < 16 ? "p1" : "p2",
        sourceFile: "NumberTheory.pdf",
        pdfPages: [11, 25],
      })),
    ];

    const requests: Array<{ maxOutputTokens?: number }> = [];
    const notices: string[] = [];
    let callIndex = 0;

    globalThis.fetch = vi.fn(async (_url, init) => {
      callIndex += 1;
      const parsedBody = JSON.parse(String(init?.body ?? "{}")) as {
        generationConfig?: { maxOutputTokens?: number };
      };
      requests.push({
        maxOutputTokens: parsedBody.generationConfig?.maxOutputTokens,
      });

      if (callIndex === 1) {
        return geminiJsonResponse({
          id: "nt-tree",
          title: "Number Theory",
          nodes: initialNodes,
          edges: initialNodes.slice(1).map((n, i) => ({
            source: initialNodes[i].id,
            target: n.id,
          })),
          chapters: [
            {
              id: "p1",
              title: "Core Congruences",
              nodeIds: initialNodes.slice(0, 15).map((n) => n.id),
            },
            {
              id: "p2",
              title: "Euler & CRT",
              nodeIds: initialNodes.slice(15).map((n) => n.id),
            },
          ],
        });
      }

      return geminiJsonResponse({ newNodes: expansionNodes });
    }) as unknown as typeof fetch;

    const tree = await generateSkillTreeFromText(
      "Number Theory 25-page multi-module PDF notes",
      {
        minNodes: 60,
        maxNodes: 90,
        autoExpandUnderMin: true,
        sourceFileNames: ["NumberTheory.pdf"],
        onNotice: (msg) => notices.push(msg),
      }
    );

    expect(callIndex).toBe(2); // 1 initial pass (30 nodes) + 1 expansion pass (+30 capped to min=60)
    expect(requests[0].maxOutputTokens).toBe(Math.min(65536, 90 * 180));
    expect(notices.some((m) => m.includes("30/60 skills"))).toBe(true);
    expect(tree.nodes.length).toBeGreaterThanOrEqual(60);
    expect(tree.nodes.length).toBeLessThanOrEqual(90);
    expect(
      tree.nodes.filter((n) => n.title === "Initial Concept 1")
    ).toHaveLength(1);
    expect(tree.chapters?.every((c) => Boolean(c.colorToken))).toBe(true);
  });
});
