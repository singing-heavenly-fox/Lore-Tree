// Client-side outline-first chunking for large PDFs.
//
// When extracted Smart Text exceeds ~24,000 characters, we avoid blindly
// truncating the end of the PDF. Instead we chunk by chapter/page boundaries,
// summarize each chunk into a syllabus digest (Pass 1), then synthesize the
// final deduplicated Skill Tree DAG (Pass 2).
//
// NOTE ON BUNDLE SIZE: this module imports nothing heavy. It delegates all AI
// calls to `requestStructuredJson` from aiGenerator.

import {
  buildRangeConstraintNote,
  requestStructuredJson,
  type GenerationStats,
} from "./aiGenerator";
import {
  GenerationPausedError,
  waitInterPhasePacing,
  type GenerationRuntimeContext,
} from "./aiResilience";
import {
  saveGenerationCheckpoint,
  type GenerationCheckpoint,
} from "./generationCheckpoint";
import { normalizeSkillTree } from "./tree";
import { getPhasePaletteToken } from "./phaseColors";
import type { SkillTree } from "../types/tree";

const LARGE_PDF_CHAR_THRESHOLD = 24000;
const MAX_CHUNK_CHARS = 12000;

export type PdfDocumentType =
  | "concept-roadmap"
  | "problem-set"
  | "exam-cram"
  | "textbook-chapters"
  | "course-roadmap"
  | "code-along"
  | "fast-digest";

export interface PdfChunk {
  pages: number[];
  title: string;
  text: string;
  charCount: number;
  sourceFile?: string;
}

export interface PdfChunkerInput {
  sourceText: string;
  pageNumbers: number[];
  chapters: Array<{ title: string; pageNumber: number }>;
  quality: "high" | "math-heavy" | "scanned-low-text";
  documentType: PdfDocumentType;
  maxNodes: number;
  minNodes?: number;
  customInstructions: string;
  sourceFileNames?: string[];
  /** Force outline-first chunking even below the default char threshold (e.g., Gemini >18 MB PDF fallback). */
  forceChunking?: boolean;
  onNotice?: (message: string) => void;
  onGenerationStats?: (stats: GenerationStats) => void;
  runtimeCtx?: GenerationRuntimeContext;
  checkpointState?: {
    checkpoint: GenerationCheckpoint;
    onCheckpointSaved?: (checkpoint: GenerationCheckpoint) => void;
  };
}

/** Split extracted text into chunks by source & page boundaries, capping chars per chunk. */
export function chunkByPages(
  sourceText: string,
  chapters: Array<{ title: string; pageNumber: number }>,
  maxChars: number
): PdfChunk[] {
  const chunks: PdfChunk[] = [];

  // Split by multi-source boundaries (`=== SOURCE N: ... ===`, `=== VIDEO N: ... ===`, `=== PLAYLIST N: ... ===`)
  // and per-page boundaries (`--- Page N ---`).
  const markerRegex =
    /===\s*(?:SOURCE|VIDEO|PLAYLIST)\s+\d+:\s*(.+?)(?:\s+\((?:Pages\s+[^)]+|\d{1,2}(?::\d{2}){1,2}–\d{1,2}(?::\d{2}){1,2})\))?\s*===|---\s*Page\s*(\d+)\s*---/g;
  const parts: Array<{ pageNumber: number; sourceFile?: string; text: string }> =
    [];
  let lastIndex = 0;
  let currentSourceFile: string | undefined;
  let match: RegExpExecArray | null;

  while ((match = markerRegex.exec(sourceText)) !== null) {
    const preceding = sourceText.slice(lastIndex, match.index).trim();
    if (preceding) {
      if (parts.length > 0) {
        parts[parts.length - 1].text = parts[parts.length - 1].text
          ? `${parts[parts.length - 1].text}\n\n${preceding}`
          : preceding;
      } else {
        parts.push({
          pageNumber: 1,
          ...(currentSourceFile ? { sourceFile: currentSourceFile } : {}),
          text: preceding,
        });
      }
    }

    if (match[1] !== undefined) {
      currentSourceFile = match[1].trim();
      parts.push({
        pageNumber: 1,
        sourceFile: currentSourceFile,
        text: "",
      });
    } else if (match[2] !== undefined) {
      const pageNumber = Number(match[2]);
      if (
        parts.length > 0 &&
        parts[parts.length - 1].text === "" &&
        parts[parts.length - 1].sourceFile === currentSourceFile
      ) {
        parts[parts.length - 1].pageNumber = pageNumber;
      } else {
        parts.push({
          pageNumber,
          ...(currentSourceFile ? { sourceFile: currentSourceFile } : {}),
          text: "",
        });
      }
    }
    lastIndex = markerRegex.lastIndex;
  }

  const trailing = sourceText.slice(lastIndex).trim();
  if (trailing) {
    if (parts.length > 0) {
      parts[parts.length - 1].text = parts[parts.length - 1].text
        ? `${parts[parts.length - 1].text}\n\n${trailing}`
        : trailing;
    } else {
      parts.push({
        pageNumber: 1,
        ...(currentSourceFile ? { sourceFile: currentSourceFile } : {}),
        text: trailing,
      });
    }
  }

  let currentPages: number[] = [];
  let currentText = "";
  let chunkSourceFile: string | undefined;

  const flushChunk = () => {
    if (!currentText.trim()) return;
    const label = chunkSourceFile
      ? `${chunkSourceFile} (${chapterTitleForRange(
          currentPages[0],
          currentPages[currentPages.length - 1],
          chapters
        )})`
      : chapterTitleForRange(
          currentPages[0],
          currentPages[currentPages.length - 1],
          chapters
        );
    chunks.push({
      pages: [...currentPages],
      title: label,
      text: currentText.trim(),
      charCount: currentText.trim().length,
      ...(chunkSourceFile ? { sourceFile: chunkSourceFile } : {}),
    });
  };

  const splitOversizedText = (text: string): string[] => {
    if (text.length <= maxChars) return [text];
    const blocks = text.split(/\n{2,}/);
    const segments: string[] = [];
    let buf = "";
    for (const block of blocks) {
      const candidate = buf ? `${buf}\n\n${block}` : block;
      if (candidate.length > maxChars && buf.length > 0) {
        segments.push(buf.trim());
        buf = block;
      } else {
        buf = candidate;
      }
    }
    if (buf.trim()) segments.push(buf.trim());
    return segments;
  };

  for (const part of parts) {
    if (!part.text) continue;
    for (const segment of splitOversizedText(part.text)) {
      const sourceChanged =
        chunkSourceFile !== undefined && part.sourceFile !== chunkSourceFile;
      const combined = currentText ? `${currentText}\n\n${segment}` : segment;
      if ((combined.length > maxChars || sourceChanged) && currentText.length > 0) {
        flushChunk();
        currentPages = [part.pageNumber];
        currentText = segment;
        chunkSourceFile = part.sourceFile;
      } else {
        if (!currentPages.includes(part.pageNumber)) {
          currentPages.push(part.pageNumber);
        }
        chunkSourceFile = part.sourceFile ?? chunkSourceFile;
        currentText = combined;
      }
    }
  }

  flushChunk();

  if (chunks.length === 0 && sourceText.trim().length > 0) {
    chunks.push({
      pages: [1],
      title: "Section 1",
      text: sourceText.trim(),
      charCount: sourceText.trim().length,
    });
  }

  return chunks;
}

function chapterTitleForRange(
  startPage: number,
  endPage: number,
  chapters: Array<{ title: string; pageNumber: number }>
): string {
  const relevant = chapters.filter(
    (c) => c.pageNumber >= startPage && c.pageNumber <= endPage
  );
  if (relevant.length > 0) return relevant[0].title;
  return `Pages ${startPage}${endPage > startPage ? `-${endPage}` : ""}`;
}

/** Pass 1: summarize one chunk into a compact syllabus digest. */
async function summarizeChunk(
  chunk: PdfChunk,
  documentType: PdfDocumentType,
  quality: "high" | "math-heavy" | "scanned-low-text",
  customInstructions: string,
  runtimeCtx?: GenerationRuntimeContext,
  phaseHint?: string
): Promise<string> {
  const styleRule = documentTypeStyleRule(documentType);
  const qualityNote =
    quality === "math-heavy"
      ? "Preserve exact formulas, equations, and math notation; do not simplify them away."
      : quality === "scanned-low-text"
        ? "This section came from a scanned/low-text PDF; rely on whatever text was recovered and flag uncertain readings briefly."
        : "";

  const systemPrompt = `You are analyzing one section of a PDF document for a study skill tree.

Return ONLY a JSON object with this shape:
{
  "topics": ["topic 1", "topic 2"],
  "keyFormulas": ["formula 1", "formula 2"],
  "summary": "A concise 2-3 sentence summary of this section's core concepts.",
  "pageSpan": [${chunk.pages[0]}, ${chunk.pages[chunk.pages.length - 1]}]
}

Rules:
- topics: list the distinct concepts/skills taught in this section (3-8 items).
- keyFormulas: list the most important formulas/equations exactly as written, using plain text or Markdown code spans (e.g. \`a_r = 2^r\`). Empty array if none.
- summary: concise, specific, no fluff.
- pageSpan: [startPage, endPage] for this section.
- Do not include markdown, code fences, or commentary.
- ${qualityNote}`;

  const userText = `${styleRule}

${chunk.sourceFile ? `Source file: ${chunk.sourceFile}\n` : ""}Section title: ${chunk.title}
Pages: ${chunk.pages.join("-")}
${customInstructions ? `Custom instructions: ${customInstructions}\n` : ""}

Section text:
${chunk.text}`;

  const parsed = await requestStructuredJson(
    {
      systemPrompt,
      userText,
      maxOutputTokens: 2048,
      temperature: 0.3,
    },
    runtimeCtx,
    phaseHint
  );

  if (
    typeof parsed === "object" &&
    parsed !== null &&
    Array.isArray((parsed as Record<string, unknown>).topics)
  ) {
    const record = parsed as Record<string, unknown>;
    const topics = (record.topics as unknown[]).filter(
      (t): t is string => typeof t === "string"
    );
    const formulas = Array.isArray(record.keyFormulas)
      ? (record.keyFormulas as unknown[]).filter(
          (f): f is string => typeof f === "string"
        )
      : [];
    const summary = typeof record.summary === "string" ? record.summary.trim() : "";
    return `Topics: ${topics.join(", ")}
${formulas.length > 0 ? `Key formulas: ${formulas.join("; ")}\n` : ""}Summary: ${summary}`;
  }

  return `Topics: (unparsed)
Summary: Section ${chunk.title} (pages ${chunk.pages.join("-")})`;
}

/** Style-rule appendix for each document type (short hint for Pass 1). */
function documentTypeStyleRule(documentType: PdfDocumentType): string {
  switch (documentType) {
    case "problem-set":
      return `Document type: Problem Set / Homework.
- Group skills by problem technique or method, not strictly by page order.
- Each skill node should represent a problem type with worked-step sub-quests.`;
    case "exam-cram":
      return `Document type: Exam Cram Guide.
- Focus on high-yield concepts most likely to appear on an exam.
- Add starter sub-quests (Memory Leaves) for quick recall on each node.`;
    case "textbook-chapters":
      return `Document type: Textbook Chapters.
- Map each chapter into its own Phase Zone grouping.
- Organize skills chapter-by-chapter with clear phase boundaries.`;
    case "concept-roadmap":
    default:
      return `Document type: Concept Roadmap (default).
- Build a prerequisite skill DAG: foundation concepts first, then dependent skills.
- Logical parallel branches where topics are independent.`;
  }
}

/** Pass 2: synthesize the final tree from all chunk digests. */
async function synthesizeTreeFromDigests(
  combinedDigest: string,
  options: {
    documentType: PdfDocumentType;
    maxNodes: number;
    minNodes?: number;
    customInstructions: string;
    pageNumbers: number[];
    sourceFileNames?: string[];
    runtimeCtx?: GenerationRuntimeContext;
  }
): Promise<SkillTree> {
  const {
    documentType,
    maxNodes,
    minNodes,
    customInstructions,
    pageNumbers,
    sourceFileNames = [],
    runtimeCtx,
  } = options;
  const pageRange =
    pageNumbers.length > 0
      ? ` This source covers pages ${Math.min(...pageNumbers)} to ${Math.max(...pageNumbers)}.`
      : "";

  const subQuestRule =
    documentType === "exam-cram"
      ? `- Every node should include 1-2 starter subQuests (Memory Leaves) for active recall: short Q&A pairs drawn from the node's content.`
      : documentType === "problem-set"
        ? `- Every node should include starter subQuests showing worked steps for solving that problem type.`
        : `- Include starter subQuests where helpful for active recall or worked examples.`;

  const chapterRule =
    sourceFileNames.length > 1
      ? `- Group distinct modules or source files into distinct Phase Zones in the "chapters" array ({ id, title, nodeIds }).`
      : documentType === "textbook-chapters"
        ? `- Group related skills into "chapters" (Phase Zones), one per textbook chapter, with nodeIds listing each member skill.`
        : "";

  const multiDocRules =
    sourceFileNames.length > 1
      ? `- Multi-document sources attached (${sourceFileNames.join(", ")}):
  - Merge overlapping or repeated concepts across files into one cohesive skill node instead of creating duplicate nodes.
  - Map distinct modules/files to distinct Phase Zones in "chapters".
  - Set "sourceFile" on every node to the exact matching source filename.`
      : sourceFileNames.length === 1
        ? `- Set "sourceFile" on every node to "${sourceFileNames[0]}".`
        : "";

  const systemPrompt = `You are a curriculum designer synthesizing a final SkillTree from section digests of source documents.

Return ONLY one JSON object. Do not use markdown, code fences, or commentary.

The JSON must have exactly this shape:
{
  "id": "kebab-case-unique-tree-id",
  "title": "Short descriptive tree title",
  "nodes": [
    {
      "id": "kebab-case-node-id",
      "title": "Node title",
      "description": "One or two sentences about what is learned.",
      "xp": 100,
      "prerequisites": ["another-node-id"],
      "status": "Locked",
      "notes": "",
      "links": [],
      "resourceUrl": "",
      "subQuests": [
        { "id": "sub-1", "text": "Recall question or worked step", "done": false }
      ],
      "pdfPages": [startPage, endPage],
      "sourceFile": "source-filename.pdf"
    }
  ],
  "edges": [
    { "source": "another-node-id", "target": "kebab-case-node-id" }
  ],
  "chapters": [
    { "id": "chapter-1", "title": "Phase Zone title", "nodeIds": ["node-id-1", "node-id-2"] }
  ]
}

Rules:
${buildRangeConstraintNote(minNodes, maxNodes).trim()}
- Clean, readable math formatting: write crisp Unicode math symbols (≡, ≤, ≥, ≠, →, ∑, ×, ∞, a², aᵢ, mod) instead of garbled PDF artifacts or raw LaTeX fragments inside backticks.
- Prerequisites must reference node ids that exist in the same JSON. Never self-reference. Never create cycles.
- List ONLY direct immediate parents. 1-2 prerequisites per node (at most 3 for the final capstone).
- Keep at most 3 direct children per node. Build logical parallel branches, then merge into a capstone.
- Every prerequisite relationship must also appear as an edge.
- ${subQuestRule}
- ${chapterRule}
${multiDocRules ? `${multiDocRules}\n` : ""}- pdfPages is optional [startPage, endPage] when the skill clearly comes from a specific page span in a PDF.
- sourceFile is optional: exact source filename from the attached files.
- Leave resourceUrl as an empty string.
- Every node uses status "Locked", notes "", links [].
- All ids unique kebab-case strings.
- Include exactly one final boss/capstone node.
- Do not include any extra keys.

${customInstructions ? `Custom instructions: ${customInstructions}\n` : ""}

Source section digests (pages referenced):
${combinedDigest}`;

  const parsed = await requestStructuredJson(
    {
      systemPrompt,
      userText: `Synthesize the final skill tree from these section digests:${pageRange}`,
      maxOutputTokens: Math.min(65536, Math.max(8192, maxNodes * 200)),
      temperature: 0.6,
    },
    runtimeCtx,
    "Final Synthesis"
  );

  const tree = normalizeSkillTree(parsed);
  if (!tree) {
    throw new Error("The AI returned JSON that is not a valid SkillTree.");
  }

  if (tree.chapters && tree.chapters.length > 0) {
    tree.chapters = tree.chapters.map((chapter, index) => ({
      ...chapter,
      ...(chapter.colorToken
        ? {}
        : { colorToken: getPhasePaletteToken(index) }),
    }));
  }

  return tree;
}

/** Full 2-step chunked generation for large PDFs / multi-document inputs. */
async function generateTreeFromLargePdf(
  input: PdfChunkerInput
): Promise<SkillTree> {
  const {
    sourceText,
    pageNumbers,
    chapters,
    quality,
    documentType,
    maxNodes,
    minNodes,
    customInstructions,
    sourceFileNames,
    onNotice,
    runtimeCtx,
    checkpointState,
  } = input;

  const activeCheckpoint = checkpointState?.checkpoint;
  const chunks =
    activeCheckpoint?.resumePayload.docChunks &&
    activeCheckpoint.resumePayload.docChunks.length > 0
      ? activeCheckpoint.resumePayload.docChunks.map((c) => ({
          ...c,
          charCount: c.text.length,
        }))
      : chunkByPages(sourceText, chapters, MAX_CHUNK_CHARS);

  const savedSummaries = new Map(
    (activeCheckpoint?.docChunkSummaries ?? []).map((s) => [s.index, s])
  );

  if (activeCheckpoint) {
    activeCheckpoint.sourceKind = "large-doc";
    activeCheckpoint.resumePayload.docChunks = chunks.map((c) => ({
      pages: c.pages,
      title: c.title,
      text: c.text,
      ...(c.sourceFile ? { sourceFile: c.sourceFile } : {}),
    }));
    if (activeCheckpoint.outlinePhases.length === 0) {
      activeCheckpoint.outlinePhases = chunks.map((c, idx) => ({
        id: `section-${idx + 1}`,
        title: c.title,
        colorToken: getPhasePaletteToken(idx),
        chunkIndices: [idx],
      }));
      await saveGenerationCheckpoint(activeCheckpoint);
      checkpointState?.onCheckpointSaved?.({ ...activeCheckpoint });
    }
  }

  const digests: Array<{
    pages: number[];
    title: string;
    digest: string;
    sourceFile?: string;
  }> = [];

  let executedChunk = 0;

  for (let i = 0; i < chunks.length; i += 1) {
    const chunk = chunks[i];
    const cached = savedSummaries.get(i);
    if (cached) {
      digests.push({
        pages: cached.pages,
        title: cached.title,
        digest: cached.digest,
        ...(cached.sourceFile ? { sourceFile: cached.sourceFile } : {}),
      });
      continue;
    }

    if (executedChunk > 0) {
      await waitInterPhasePacing(
        `Section ${i + 1}/${chunks.length}`,
        runtimeCtx
      );
    }
    executedChunk += 1;

    onNotice?.(`Analyzing section ${i + 1} of ${chunks.length}...`);
    try {
      const digest = await summarizeChunk(
        chunk,
        documentType,
        quality,
        customInstructions,
        runtimeCtx,
        `Section ${i + 1}/${chunks.length}`
      );
      const entry = {
        pages: chunk.pages,
        title: chunk.title,
        digest,
        ...(chunk.sourceFile ? { sourceFile: chunk.sourceFile } : {}),
      };
      digests.push(entry);

      if (activeCheckpoint) {
        savedSummaries.set(i, { index: i, ...entry });
        activeCheckpoint.docChunkSummaries = Array.from(
          savedSummaries.values()
        ).sort((a, b) => a.index - b.index);
        activeCheckpoint.completedPhaseIndices = Array.from(
          new Set([...activeCheckpoint.completedPhaseIndices, i])
        ).sort((a, b) => a - b);
        activeCheckpoint.lastError = undefined;
        activeCheckpoint.pausedByUser = false;
        await saveGenerationCheckpoint(activeCheckpoint);
        checkpointState?.onCheckpointSaved?.({ ...activeCheckpoint });
      }
    } catch (err) {
      if (activeCheckpoint) {
        activeCheckpoint.lastError =
          err instanceof Error ? err.message : "Document analysis paused.";
        activeCheckpoint.pausedByUser =
          err instanceof GenerationPausedError && err.reason === "user-paused";
        await saveGenerationCheckpoint(activeCheckpoint);
        checkpointState?.onCheckpointSaved?.({ ...activeCheckpoint });
      }
      throw err;
    }
  }

  if (executedChunk > 0) {
    await waitInterPhasePacing("final tree synthesis", runtimeCtx);
  }

  const combinedDigest = digests
    .map(
      (d, i) =>
        `Section ${i + 1}${d.sourceFile ? ` (${d.sourceFile}, pages ${d.pages.join("-")})` : ` (pages ${d.pages.join("-")})`} — ${d.title}:\n${d.digest}`
    )
    .join("\n\n");

  onNotice?.("Synthesizing final skill tree from analyzed sections...");
  try {
    return await synthesizeTreeFromDigests(combinedDigest, {
      documentType,
      maxNodes,
      minNodes,
      customInstructions,
      pageNumbers,
      sourceFileNames,
      runtimeCtx,
    });
  } catch (err) {
    if (activeCheckpoint) {
      activeCheckpoint.lastError =
        err instanceof Error ? err.message : "Final synthesis paused.";
      activeCheckpoint.pausedByUser =
        err instanceof GenerationPausedError && err.reason === "user-paused";
      await saveGenerationCheckpoint(activeCheckpoint);
      checkpointState?.onCheckpointSaved?.({ ...activeCheckpoint });
    }
    throw err;
  }
}

/**
 * Outline-first generation for large PDFs.
 *
 * If sourceText exceeds LARGE_PDF_CHAR_THRESHOLD characters, runs the
 * 2-step chunked synthesis. Otherwise returns null so the caller falls back
 * to single-pass generation.
 */
export async function generateTreeFromLargePdfIfNeeded(
  input: PdfChunkerInput
): Promise<SkillTree | null> {
  if (!input.forceChunking && input.sourceText.length <= LARGE_PDF_CHAR_THRESHOLD) {
    return null;
  }

  input.onNotice?.("Large PDF detected — analyzing in sections…");
  const tree = await generateTreeFromLargePdf(input);
  input.onGenerationStats?.({
    requestedMax: input.maxNodes,
    generatedCount: tree.nodes.length,
  });
  return tree;
}
