import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SkillTree } from "../../types/tree";
import { PHASE_PALETTE, getPhasePaletteToken } from "../phaseColors";
import { htmlToCleanMarkdown } from "../docExtractor";
import {
  buildCombinedSourceText,
  computeCombinedQueueSummary,
  moveAttachedItem,
  type AttachedSourceItem,
} from "../sourceQueue";
import {
  assignDistinctPhaseColors,
  cycleChapterColorToken,
  evaluateGenerationGuardrail,
  formatBlueprintMath,
  formatSourceChipLabel,
  keepOnlySelectedChapterPages,
  removeBlueprintNode,
  renameBlueprintTree,
} from "../blueprintHelpers";
import {
  BUILT_IN_INSTRUCTION_CHIPS,
  GENERATOR_PREFS_KEY,
  SKILL_GRANULARITY_PRESETS,
  addCustomInstructionPreset,
  clampSkillRange,
  loadGeneratorPrefs,
  recommendSkillRangeForDocuments,
  removeCustomInstructionPreset,
  saveGeneratorRangePrefs,
  toggleInstructionSnippet,
} from "../generatorPrefs";
import {
  deletePdfBlob,
  getPdfBlobUrl,
  pdfBlobStorageKey,
  revokePdfBlobUrl,
  storePdfBlob,
} from "../pdfBlobStore";
import * as storageModule from "../storage";
import { createBackup, parseBackup } from "../storage";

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
    put: (record: Record<string, unknown>) =>
      trackRequest(() => {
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

function makeAttachedPdf(
  name: string,
  pageCount: number,
  outline: Array<{ title: string; pageNumber: number }> = [],
  byteSize = 2048
): AttachedSourceItem {
  const file = new File(["%PDF-sample"], name, { type: "application/pdf" });
  Object.defineProperty(file, "size", { value: byteSize });

  const pages = Array.from({ length: pageCount }, (_, i) => ({
    pageNumber: i + 1,
    text: `${name} content on page ${i + 1}`,
    charCount: 30,
  }));
  const markdown = pages.map((p) => p.text).join("\n\n");

  return {
    id: `pdf-${name}`,
    file,
    document: {
      kind: "pdf",
      fileName: name,
      pageCount,
      outline,
      pages,
      quality: "high",
      estimatedTokens: Math.ceil(markdown.length / 4),
      markdown,
    },
    selectedPages: new Set(pages.map((p) => p.pageNumber)),
  };
}

function makeAttachedDocx(name: string, markdown: string): AttachedSourceItem {
  const file = new File(["docx-placeholder"], name, {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  return {
    id: `docx-${name}`,
    file,
    document: {
      kind: "docx",
      fileName: name,
      pageCount: 1,
      outline: [{ title: "Notes", pageNumber: 1 }],
      pages: [{ pageNumber: 1, text: markdown, charCount: markdown.length }],
      quality: "high",
      estimatedTokens: Math.ceil(markdown.length / 4),
      markdown,
      previewHtml: `<p>${markdown}</p>`,
    },
    selectedPages: new Set([1]),
  };
}

function sampleBlueprintTree(): SkillTree {
  return {
    id: "tree-blueprint",
    title: "Original Syllabus Tree",
    nodes: [
      {
        id: "n1",
        title: "Limits",
        description: "Intro limits",
        xp: 100,
        prerequisites: [],
        status: "Locked",
        notes: "",
        links: [],
        sourceFile: "Module1.pdf",
        pdfPages: [1, 3],
      },
      {
        id: "n2",
        title: "Redundant Proof Drill",
        description: "Extra proof practice",
        xp: 140,
        prerequisites: ["n1"],
        status: "Locked",
        notes: "",
        links: [],
        sourceFile: "Module1.pdf",
        pdfPages: [4, 5],
      },
      {
        id: "n3",
        title: "Definite Integrals",
        description: "Area under curve",
        xp: 220,
        prerequisites: ["n1", "n2"],
        status: "Locked",
        notes: "",
        links: [],
        isBoss: true,
        sourceFile: "Module2.pdf",
        pdfPages: [2, 6],
      },
    ],
    edges: [
      { source: "n1", target: "n2" },
      { source: "n1", target: "n3" },
      { source: "n2", target: "n3" },
    ],
    chapters: [
      { id: "c1", title: "Phase A", nodeIds: ["n1"], colorToken: "amber" },
      { id: "c2", title: "Phase B", nodeIds: ["n2"], colorToken: "amber" },
      { id: "c3", title: "Phase C", nodeIds: ["n3"] },
    ],
  };
}

describe("multiDocPipeline QOL & reliability suite", () => {
  beforeEach(() => {
    localStorage.clear();
    fakePdfStore.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("assigns distinct PHASE_PALETTE tokens round-robin and cycles chapter colors on click", () => {
    for (let i = 0; i < PHASE_PALETTE.length; i += 1) {
      expect(getPhasePaletteToken(i)).toBe(PHASE_PALETTE[i].id);
    }
    expect(getPhasePaletteToken(PHASE_PALETTE.length)).toBe(PHASE_PALETTE[0].id);

    const assigned = assignDistinctPhaseColors(sampleBlueprintTree());
    const tokens = assigned.chapters?.map((c) => c.colorToken) ?? [];
    expect(tokens).toHaveLength(3);
    expect(new Set(tokens).size).toBe(3);

    const cycled = cycleChapterColorToken(assigned, "c1");
    expect(cycled.chapters?.[0].colorToken).toBe(PHASE_PALETTE[1].id);
  });

  it("converts Word HTML headings, nested lists, emphasis, and tables into structured Markdown", () => {
    const html = [
      "<h1>Module 1: Linear Algebra</h1>",
      "<h2>Vector Spaces</h2>",
      "<h3>Key Axioms</h3>",
      "<p>Use <strong>Gaussian elimination</strong> before finding <em>eigenvalues</em>.</p>",
      "<ul><li>Closure under addition<ul><li>Zero vector existence</li></ul></li></ul>",
      "<ol><li>Row reduce</li><li>Back substitute</li></ol>",
    ].join("");

    const md = htmlToCleanMarkdown(html);
    expect(md).toContain("# Module 1: Linear Algebra");
    expect(md).toContain("## Vector Spaces");
    expect(md).toContain("### Key Axioms");
    expect(md).toContain("**Gaussian elimination**");
    expect(md).toContain("- Closure under addition");
    expect(md).toContain("  - Zero vector existence");
    expect(md).toContain("1. Row reduce");
    expect(md).toContain("2. Back substitute");
  });

  it("assembles ordered SOURCE boundaries across multiple PDFs and Word documents", () => {
    const pdf1 = makeAttachedPdf("Part1.pdf", 3);
    const pdf2 = makeAttachedPdf("Part2.pdf", 2);
    const docx = makeAttachedDocx("Summary.docx", "# Cheat Sheet\n- Formula 1");

    const initial = [pdf1, pdf2, docx];
    const reordered = moveAttachedItem(initial, 2, "up");
    expect(reordered.map((item) => item.file.name)).toEqual([
      "Part1.pdf",
      "Summary.docx",
      "Part2.pdf",
    ]);

    const combined = buildCombinedSourceText(reordered);
    const s1 = combined.indexOf("=== SOURCE 1: Part1.pdf (Pages 1-3) ===");
    const s2 = combined.indexOf("=== SOURCE 2: Summary.docx ===");
    const s3 = combined.indexOf("=== SOURCE 3: Part2.pdf (Pages 1-2) ===");
    expect(s1).toBeGreaterThanOrEqual(0);
    expect(s2).toBeGreaterThan(s1);
    expect(s3).toBeGreaterThan(s2);
  });

  it("resolves ${treeId}::${fileName} PDF blobs cleanly alongside legacy ${treeId} fallback", async () => {
    expect(pdfBlobStorageKey("tree-x", "Homework2.pdf")).toBe(
      "tree-x::Homework2.pdf"
    );
    expect(pdfBlobStorageKey("tree-x")).toBe("tree-x");

    const pdfA = new File(["alpha-pdf"], "Alpha.pdf", {
      type: "application/pdf",
    });
    const pdfB = new File(["beta-pdf"], "Beta.pdf", { type: "application/pdf" });
    const legacyBlob = new Blob(["legacy-single"], { type: "application/pdf" });

    expect(await storePdfBlob("multi-tree", pdfA, "Alpha.pdf")).toBe(true);
    expect(await storePdfBlob("multi-tree", pdfB, "Beta.pdf")).toBe(true);
    expect(await storePdfBlob("legacy-tree", legacyBlob)).toBe(true);

    const urlBeta = await getPdfBlobUrl("multi-tree", "Beta.pdf");
    const urlAlphaCase = await getPdfBlobUrl("multi-tree", "alpha.pdf");
    const urlLegacy = await getPdfBlobUrl("legacy-tree", "MissingNewName.pdf");

    expect(urlBeta).toBeTruthy();
    expect(urlAlphaCase).toBeTruthy();
    expect(urlLegacy).toBeTruthy();

    revokePdfBlobUrl(urlBeta);
    revokePdfBlobUrl(urlAlphaCase);
    revokePdfBlobUrl(urlLegacy);

    await deletePdfBlob("multi-tree");
    expect(fakePdfStore.has("multi-tree::Alpha.pdf")).toBe(false);
    expect(fakePdfStore.has("multi-tree::Beta.pdf")).toBe(false);
    expect(fakePdfStore.has("legacy-tree")).toBe(true);
  });

  it("prunes unwanted blueprint nodes cleanly while keeping prerequisites, edges, and rename valid", () => {
    const base = sampleBlueprintTree();
    const renamed = renameBlueprintTree(base, "Calculus Master Plan");
    expect(renamed.title).toBe("Calculus Master Plan");

    const pruned = removeBlueprintNode(renamed, "n2");
    expect(pruned.nodes.map((n) => n.id)).toEqual(["n1", "n3"]);
    expect(pruned.nodes.find((n) => n.id === "n3")?.prerequisites).toEqual([
      "n1",
    ]);
    expect(pruned.edges).toEqual([{ source: "n1", target: "n3" }]);
    expect(pruned.chapters?.some((c) => c.id === "c2")).toBe(false);

    // Guardrail prevents deleting the last remaining node.
    const oneLeft = removeBlueprintNode(pruned, "n1");
    expect(removeBlueprintNode(oneLeft, "n3").nodes).toHaveLength(1);
  });

  it("evaluates large-upload guardrails and narrows PDFs via Keep Only Selected Chapters", () => {
    const bigPdf = makeAttachedPdf(
      "Textbook.pdf",
      20,
      [
        { title: "Chapter 1", pageNumber: 3 },
        { title: "Chapter 2", pageNumber: 10 },
        { title: "Chapter 3", pageNumber: 16 },
      ],
      20 * 1024 * 1024
    );
    // User unchecked Chapter 3 (page 16).
    bigPdf.selectedPages.delete(16);

    const scoped = keepOnlySelectedChapterPages([bigPdf]);
    expect(scoped.hasChapters).toBe(true);
    expect(scoped.pagesRemoved).toBe(6); // removes preface (1,2) + Chapter 3 body (17..20)
    const remaining = [...scoped.items[0].selectedPages].sort((a, b) => a - b);
    expect(remaining).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);

    const summary = computeCombinedQueueSummary([bigPdf]);
    const guardrail = evaluateGenerationGuardrail(30_000, summary, "gemini", true);
    expect(guardrail.isLargeUpload).toBe(true);
    expect(guardrail.usesTwoPassChunking).toBe(true);
    expect(guardrail.geminiInlineFallback).toBe(true);
  });

  it("persists and recovers custom instruction presets safely in loretree-generator-prefs", () => {
    localStorage.setItem(GENERATOR_PREFS_KEY, "{not-valid-json");
    expect(loadGeneratorPrefs()).toEqual({ presets: [] });

    const chipText = BUILT_IN_INSTRUCTION_CHIPS[0].text;
    const toggledOn = toggleInstructionSnippet("", chipText);
    expect(toggledOn).toBe(chipText);
    expect(toggleInstructionSnippet(toggledOn, chipText)).toBe("");

    const { prefs, added } = addCustomInstructionPreset(
      "CS Exam Focus",
      "Prioritize complexity bounds and recurrence proofs."
    );
    expect(added?.label).toBe("CS Exam Focus");
    expect(prefs.presets).toHaveLength(1);
    expect(localStorage.getItem(GENERATOR_PREFS_KEY)).toContain("CS Exam Focus");

    const afterDelete = removeCustomInstructionPreset(added!.id);
    expect(afterDelete.presets).toHaveLength(0);
  });

  it("preserves .loretree.json v1 compatibility and unknown fields for reviewed multi-color trees", () => {
    const tree = assignDistinctPhaseColors(sampleBlueprintTree());
    const backup = createBackup(
      { trees: [tree], activeTreeId: tree.id },
      {},
      {},
      {
        xp: 10,
        lifetimeXp: 10,
        streak: 1,
        lastActiveDate: null,
        totalCompleted: 0,
        longestStreak: 1,
        unlockedAchievements: [],
        ownedCosmetics: ["default"],
        activeTheme: "default",
      }
    );

    const serialized = JSON.stringify(backup);
    const restored = parseBackup(serialized);
    expect(restored?.version).toBe(1);
    expect(restored?.library.trees[0].chapters?.map((c) => c.colorToken)).toEqual(
      ["amber", "cyan", "emerald"]
    );
    expect(restored?.library.trees[0].nodes[2].sourceFile).toBe("Module2.pdf");
  });

  it("sanitizes raw LaTeX/backticked math into readable Unicode without corrupting non-math text", () => {
    expect(
      formatBlueprintMath(
        "Solve `a \\equiv b \\pmod 5` for `x \\le 10`, `y \\ge 2`, `z \\neq 0`, `\\sum_{i=1}^n x_i \\to \\infty`, `a^2 \\times b_i`."
      )
    ).toBe("Solve a ≡ b (mod 5) for x ≤ 10, y ≥ 2, z ≠ 0, ∑ᵢ₌₁ⁿ xᵢ → ∞, a² × bᵢ.");

    // Non-math backticked command stays intact
    expect(formatBlueprintMath("Run `npm run build` cleanly.")).toBe(
      "Run `npm run build` cleanly."
    );
  });

  it("shortens LMS filenames with numeric prefixes cleanly while preserving full tooltip metadata", () => {
    const chip = formatSourceChipLabel("65194_Module 1_Homework.pdf", [6, 9]);
    expect(chip.label).toBe("Module 1 Homework · p. 6–9");
    expect(chip.fullTitle).toBe("65194_Module 1_Homework.pdf · Pages 6–9");

    const capped = formatSourceChipLabel(
      "12345_Very_Long_Curriculum_Guide_For_Distributed_Systems.docx"
    );
    expect(capped.label.length).toBeLessThanOrEqual(24);
    expect(capped.label.endsWith("…")).toBe(true);
    expect(capped.fullTitle).toBe(
      "12345_Very_Long_Curriculum_Guide_For_Distributed_Systems.docx"
    );
  });

  it("enforces strict Min-Max clamping, granularity presets, recommendations, and range persistence", () => {
    expect(SKILL_GRANULARITY_PRESETS.map((p) => p.label)).toEqual([
      "Compact",
      "Standard",
      "Detailed",
      "Deep Dive",
      "Exhaustive",
    ]);

    expect(clampSkillRange(80, 60, "min")).toEqual({
      minSkills: 80,
      maxSkills: 80,
    });
    expect(clampSkillRange(80, 40, "max")).toEqual({
      minSkills: 40,
      maxSkills: 40,
    });
    expect(clampSkillRange(1, 999, "max")).toEqual({
      minSkills: 5,
      maxSkills: 350,
    });

    expect(recommendSkillRangeForDocuments(25, 2)).toEqual({
      min: 35,
      max: 65,
    });

    saveGeneratorRangePrefs({
      minSkills: 60,
      maxSkills: 90,
      autoExpandMin: true,
    });
    const loaded = loadGeneratorPrefs();
    expect(loaded.minSkills).toBe(60);
    expect(loaded.maxSkills).toBe(90);
    expect(loaded.autoExpandMin).toBe(true);
  });
});
