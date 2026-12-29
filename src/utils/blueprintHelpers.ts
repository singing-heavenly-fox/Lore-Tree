// Pure helpers for Blueprint Review (phase colors, node pruning, rename,
// readable math rendering, compact source chip labels) and guardrail scoping.
import type { SkillChapter, SkillNode, SkillTree } from "../types/tree";
import { computeLongestLinearChain, pruneTreePrerequisites } from "./layout";
import { PHASE_PALETTE, getPhasePaletteToken } from "./phaseColors";
import { formatTimestamp, parseYouTubeUrl } from "./youtube";
import type { AIProviderId } from "./providers";
import type {
  AttachedSourceItem,
  CombinedQueueSummary,
} from "./sourceQueue";

const LATEX_SYMBOLS: Array<[RegExp, string]> = [
  [/\\equiv\b/g, "≡"],
  [/\\leq?\b/g, "≤"],
  [/\\geq?\b/g, "≥"],
  [/\\neq\b|\\ne\b/g, "≠"],
  [/\\approx\b/g, "≈"],
  [/\\pm\b/g, "±"],
  [/\\mp\b/g, "∓"],
  [/\\times\b/g, "×"],
  [/\\cdot\b/g, "·"],
  [/\\div\b/g, "÷"],
  [/\\sum\b/g, "∑"],
  [/\\prod\b/g, "∏"],
  [/\\int\b/g, "∫"],
  [/\\infty\b/g, "∞"],
  [/\\rightarrow\b|\\to\b/g, "→"],
  [/\\leftarrow\b/g, "←"],
  [/\\leftrightarrow\b/g, "↔"],
  [/\\Rightarrow\b|\\implies\b/g, "⇒"],
  [/\\Leftrightarrow\b|\\iff\b/g, "⇔"],
  [/\\notin\b/g, "∉"],
  [/\\in\b/g, "∈"],
  [/\\subseteq\b/g, "⊆"],
  [/\\subset\b/g, "⊂"],
  [/\\supseteq\b/g, "⊇"],
  [/\\cup\b/g, "∪"],
  [/\\cap\b/g, "∩"],
  [/\\emptyset\b|\\varnothing\b/g, "∅"],
  [/\\forall\b/g, "∀"],
  [/\\exists\b/g, "∃"],
  [/\\neg\b|\\lnot\b/g, "¬"],
  [/\\land\b|\\wedge\b/g, "∧"],
  [/\\lor\b|\\vee\b/g, "∨"],
  [/\\sqrt\b/g, "√"],
  [/\\alpha\b/g, "α"],
  [/\\beta\b/g, "β"],
  [/\\gamma\b/g, "γ"],
  [/\\delta\b/g, "δ"],
  [/\\Delta\b/g, "Δ"],
  [/\\theta\b/g, "θ"],
  [/\\lambda\b/g, "λ"],
  [/\\sigma\b/g, "σ"],
  [/\\pi\b/g, "π"],
  [/\\phi\b/g, "φ"],
  [/\\omega\b/g, "ω"],
  [/\\Omega\b/g, "Ω"],
  [/\\bmod\b/g, "mod"],
  [/\\ldots\b|\\cdots\b|\\dots\b/g, "…"],
];

const SUPERSCRIPTS: Record<string, string> = {
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
  "+": "⁺",
  "-": "⁻",
  "=": "⁼",
  "(": "⁽",
  ")": "⁾",
  n: "ⁿ",
  i: "ⁱ",
  k: "ᵏ",
  r: "ʳ",
  m: "ᵐ",
  t: "ᵗ",
};

const SUBSCRIPTS: Record<string, string> = {
  "0": "₀",
  "1": "₁",
  "2": "₂",
  "3": "₃",
  "4": "₄",
  "5": "₅",
  "6": "₆",
  "7": "₇",
  "8": "₈",
  "9": "₉",
  "+": "₊",
  "-": "₋",
  "=": "₌",
  "(": "₍",
  ")": "₎",
  a: "ₐ",
  e: "ₑ",
  h: "ₕ",
  i: "ᵢ",
  j: "ⱼ",
  k: "ₖ",
  l: "ₗ",
  m: "ₘ",
  n: "ₙ",
  o: "ₒ",
  p: "ₚ",
  r: "ᵣ",
  s: "ₛ",
  t: "ₜ",
  u: "ᵤ",
  v: "ᵥ",
  x: "ₓ",
};

function mapScriptChars(raw: string, table: Record<string, string>): string | null {
  let out = "";
  for (const ch of raw) {
    if (ch === " ") continue;
    const mapped = table[ch];
    if (!mapped) return null;
    out += mapped;
  }
  return out;
}

function sanitizeMathExpression(expr: string): string {
  let out = expr.trim();

  // Replace \pmod m / \pmod{m} cleanly before individual macro replacements.
  out = out.replace(/\\pmod\s*\{([^}]+)\}/g, "(mod $1)");
  out = out.replace(/\\pmod\s+([A-Za-z0-9]+)/g, "(mod $1)");

  // Convert \frac{num}{den} -> num/den.
  out = out.replace(/\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, (_m, a: string, b: string) => {
    const left = a.trim().includes(" ") ? `(${a.trim()})` : a.trim();
    const right = b.trim().includes(" ") ? `(${b.trim()})` : b.trim();
    return `${left}/${right}`;
  });

  // Unwrap \text{...}, \mathrm{...}, \mathbf{...}, etc.
  out = out.replace(/\\(?:text|mathrm|mathbf|mathit|operatorname)\s*\{([^{}]*)\}/g, "$1");
  out = out.replace(/\\(?:left|right)\b/g, "");
  out = out.replace(/\\[,;:!]/g, " ");

  for (const [pattern, symbol] of LATEX_SYMBOLS) {
    out = out.replace(pattern, symbol);
  }

  // Convert superscripts (^{expr} or ^x).
  out = out.replace(/\^\{([^{}]+)\}|\^([A-Za-z0-9])/g, (_m, braced?: string, single?: string) => {
    const inner = (braced ?? single ?? "").trim();
    const mapped = mapScriptChars(inner, SUPERSCRIPTS);
    if (mapped) return mapped;
    return inner.length === 1 ? `^${inner}` : `^(${inner})`;
  });

  // Convert subscripts (_{expr} or _x).
  out = out.replace(/_\{([^{}]+)\}|_([A-Za-z0-9])/g, (_m, braced?: string, single?: string) => {
    const inner = (braced ?? single ?? "").trim();
    const mapped = mapScriptChars(inner, SUBSCRIPTS);
    if (mapped) return mapped;
    return inner.length === 1 ? `_${inner}` : `_(${inner})`;
  });

  // Strip leftover simple braces around identifiers, keeping spaces tidy.
  out = out.replace(/\{([^{}]+)\}/g, "$1");
  return out.replace(/\s{2,}/g, " ").trim();
}

function looksLikeMathSpan(content: string): boolean {
  return (
    /\\[a-zA-Z]+/.test(content) ||
    /[_^]/.test(content) ||
    /[A-Za-z0-9)]\s*[=<>≡≤≥≠→⇒⇔+−×·]\s*[A-Za-z0-9(]/.test(content)
  );
}

/**
 * Render raw AI LaTeX / backticked math inside skill descriptions into crisp
 * Unicode math without altering stored tree data or Markdown notes.
 */
export function formatBlueprintMath(text: string): string {
  if (!text) return "";

  // Unwrap inline $...$ and \(...\) math delimiters first.
  let result = text.replace(/\$\$([^$]+)\$\$|\$([^$\n]+)\$/g, (_m, block?: string, inline?: string) =>
    sanitizeMathExpression(block ?? inline ?? "")
  );
  result = result.replace(/\\\((.+?)\\\)/g, (_m, inner: string) =>
    sanitizeMathExpression(inner)
  );

  // Convert backticked math spans like `a \equiv b \pmod 5` or `a_r = 2^r`.
  result = result.replace(/`([^`\n]+)`/g, (fullMatch, code: string) =>
    looksLikeMathSpan(code) ? sanitizeMathExpression(code) : fullMatch
  );

  // Also sanitize bare LaTeX commands outside backticks/dollars.
  if (/\\[a-zA-Z]+|[_^](?:\{|[A-Za-z0-9])/.test(result)) {
    result = sanitizeMathExpression(result);
  }

  return result;
}

/**
 * Shorten source filenames for Blueprint Preview Zone 3 footer pills
 * (e.g. "65194_Module 2_Homework Solution.pdf" + [6, 9] ->
 * label: "Module 2 Homework Solu… · p. 6–9", fullTitle for hover tooltip).
 */
export function formatSourceChipLabel(
  sourceFile?: string,
  pdfPages?: [number, number]
): { label: string; fullTitle: string } {
  const rawName = sourceFile?.trim() || (pdfPages ? "Source PDF" : "");
  const baseName = rawName.split(/[/\\]/).pop()?.trim() ?? rawName;
  const pageText = pdfPages
    ? pdfPages[1] > pdfPages[0]
      ? `p. ${pdfPages[0]}–${pdfPages[1]}`
      : `p. ${pdfPages[0]}`
    : "";
  const fullPageText = pdfPages
    ? pdfPages[1] > pdfPages[0]
      ? `Pages ${pdfPages[0]}–${pdfPages[1]}`
      : `Page ${pdfPages[0]}`
    : "";

  const cleanedName = baseName
    .replace(/^\d+[_-]+/, "")
    .replace(/\.(?:pdf|docx|markdown|md|txt)$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const displayName = cleanedName || baseName;
  const cappedName =
    displayName.length > 24
      ? `${displayName.slice(0, 23).trimEnd()}…`
      : displayName;

  const label = [cappedName, pageText].filter(Boolean).join(" · ");
  const fullTitle = [baseName, fullPageText].filter(Boolean).join(" · ");

  return { label, fullTitle };
}

/**
 * Format compact video timestamp citation pill for Blueprint Preview Zone 3
 * (e.g., "Java Full Course · 14:20–28:10" with full title + range on hover).
 */
export function formatVideoChipLabel(
  node: Pick<
    SkillNode,
    | "videoUrl"
    | "videoId"
    | "videoTitle"
    | "videoStartSec"
    | "videoEndSec"
    | "resourceUrl"
  >
): { label: string; fullTitle: string } | null {
  const parsedUrl = parseYouTubeUrl(node.videoUrl ?? node.resourceUrl ?? "");
  const hasVideoMeta = Boolean(
    node.videoId ||
      node.videoTitle ||
      node.videoStartSec !== undefined ||
      parsedUrl
  );
  if (!hasVideoMeta) return null;

  const fullVideoTitle = node.videoTitle?.trim() || "YouTube Video";
  const cappedTitle =
    fullVideoTitle.length > 24
      ? `${fullVideoTitle.slice(0, 23).trimEnd()}…`
      : fullVideoTitle;

  const startSec =
    typeof node.videoStartSec === "number" && Number.isFinite(node.videoStartSec)
      ? Math.max(0, Math.floor(node.videoStartSec))
      : parsedUrl && parsedUrl.startSeconds > 0
        ? parsedUrl.startSeconds
        : undefined;
  const endSec =
    typeof node.videoEndSec === "number" && Number.isFinite(node.videoEndSec)
      ? Math.max(0, Math.floor(node.videoEndSec))
      : undefined;

  let timeSpan = "";
  if (startSec !== undefined && endSec !== undefined && endSec > startSec) {
    timeSpan = `${formatTimestamp(startSec)}–${formatTimestamp(endSec)}`;
  } else if (startSec !== undefined) {
    timeSpan = formatTimestamp(startSec);
  }

  return {
    label: [cappedTitle, timeSpan].filter(Boolean).join(" · "),
    fullTitle: [fullVideoTitle, timeSpan].filter(Boolean).join(" · "),
  };
}

/**
 * Assign distinct PHASE_PALETTE tokens round-robin to every chapter so
 * adjacent Phase Zones never share the same hue. Preserves existing valid
 * non-duplicate tokens and replaces missing or colliding ones.
 */
export function assignDistinctPhaseColors(tree: SkillTree): SkillTree {
  if (!tree.chapters || tree.chapters.length === 0) return tree;

  const used = new Set<string>();
  const validIds = new Set(PHASE_PALETTE.map((entry) => entry.id));

  const nextChapters: SkillChapter[] = tree.chapters.map((chapter, index) => {
    const existing = chapter.colorToken?.trim();
    if (existing && validIds.has(existing) && !used.has(existing)) {
      used.add(existing);
      return chapter;
    }

    // Pick first unused palette color starting at round-robin index.
    let chosen = getPhasePaletteToken(index);
    for (let offset = 0; offset < PHASE_PALETTE.length; offset += 1) {
      const candidate = getPhasePaletteToken(index + offset);
      if (!used.has(candidate)) {
        chosen = candidate;
        break;
      }
    }
    used.add(chosen);
    return { ...chapter, colorToken: chosen };
  });

  return { ...tree, chapters: nextChapters };
}

/** Cycle a single Phase Zone's colorToken to the next PHASE_PALETTE hue. */
export function cycleChapterColorToken(
  tree: SkillTree,
  chapterId: string
): SkillTree {
  if (!tree.chapters || tree.chapters.length === 0) return tree;

  const nextChapters = tree.chapters.map((chapter, index) => {
    if (chapter.id !== chapterId) return chapter;
    const currentIndex = PHASE_PALETTE.findIndex(
      (entry) => entry.id === chapter.colorToken
    );
    const nextIndex =
      currentIndex >= 0
        ? (currentIndex + 1) % PHASE_PALETTE.length
        : (index + 1) % PHASE_PALETTE.length;
    return { ...chapter, colorToken: PHASE_PALETTE[nextIndex].id };
  });

  return { ...tree, chapters: nextChapters };
}

/** Rename a generated tree safely inside Blueprint Preview. */
export function renameBlueprintTree(
  tree: SkillTree,
  nextTitle: string
): SkillTree {
  return { ...tree, title: nextTitle };
}

/**
 * Remove a redundant/unwanted node during Blueprint Preview while keeping
 * prerequisites, edges, chapter groupings, and boss/capstone status valid.
 */
export function removeBlueprintNode(
  tree: SkillTree,
  nodeId: string
): SkillTree {
  if (tree.nodes.length <= 1) return tree;
  const remainingNodes = tree.nodes.filter((node) => node.id !== nodeId);
  if (remainingNodes.length === tree.nodes.length) return tree;

  const remainingIds = new Set(remainingNodes.map((node) => node.id));
  const cleanedNodes = remainingNodes.map((node) => ({
    ...node,
    prerequisites: node.prerequisites.filter(
      (prereqId) => prereqId !== nodeId && remainingIds.has(prereqId)
    ),
  }));

  // Ensure a boss/capstone flag still exists if the deleted node happened to be boss.
  const hasBoss = cleanedNodes.some((node) => node.isBoss);
  if (!hasBoss && cleanedNodes.length > 0) {
    const outgoing = new Set<string>();
    for (const node of cleanedNodes) {
      for (const prereq of node.prerequisites) {
        outgoing.add(prereq);
      }
    }
    const terminalIndex = cleanedNodes.findIndex(
      (node) => !outgoing.has(node.id)
    );
    const targetIdx =
      terminalIndex >= 0 ? terminalIndex : cleanedNodes.length - 1;
    cleanedNodes[targetIdx] = { ...cleanedNodes[targetIdx], isBoss: true };
  }

  const cleanedEdges = tree.edges.filter(
    (edge) =>
      edge.source !== nodeId &&
      edge.target !== nodeId &&
      remainingIds.has(edge.source) &&
      remainingIds.has(edge.target)
  );

  const cleanedChapters = tree.chapters
    ? tree.chapters
        .map((chapter) => ({
          ...chapter,
          nodeIds: chapter.nodeIds.filter((id) => remainingIds.has(id)),
        }))
        .filter((chapter) => chapter.nodeIds.length > 0)
    : undefined;

  return {
    ...tree,
    nodes: cleanedNodes,
    edges: cleanedEdges,
    ...(cleanedChapters ? { chapters: cleanedChapters } : {}),
  };
}

/**
 * Scope each attached PDF item with outline chapters down to the full page
 * spans of whichever chapter checkboxes are currently checked in `selectedPages`.
 */
export function keepOnlySelectedChapterPages(
  items: AttachedSourceItem[]
): { items: AttachedSourceItem[]; pagesRemoved: number; hasChapters: boolean } {
  let pagesRemoved = 0;
  let hasChapters = false;

  const nextItems = items.map((item) => {
    if (
      item.document.kind !== "pdf" ||
      item.document.outline.length === 0 ||
      item.document.pageCount <= 0
    ) {
      return item;
    }
    hasChapters = true;

    const sortedOutline = [...item.document.outline]
      .filter(
        (entry) =>
          entry.pageNumber >= 1 && entry.pageNumber <= item.document.pageCount
      )
      .sort((a, b) => a.pageNumber - b.pageNumber);

    if (sortedOutline.length === 0) return item;

    const nextSelected = new Set<number>();
    for (let i = 0; i < sortedOutline.length; i += 1) {
      const startPage = sortedOutline[i].pageNumber;
      if (!item.selectedPages.has(startPage)) continue;
      const nextStart = sortedOutline[i + 1]?.pageNumber;
      const endPage =
        typeof nextStart === "number" && nextStart > startPage
          ? nextStart - 1
          : nextStart === startPage
            ? startPage
            : item.document.pageCount;
      for (
        let page = startPage;
        page <= Math.min(item.document.pageCount, endPage);
        page += 1
      ) {
        nextSelected.add(page);
      }
    }

    if (nextSelected.size === 0 || nextSelected.size === item.selectedPages.size) {
      return item;
    }

    const removedForItem = Math.max(0, item.selectedPages.size - nextSelected.size);
    pagesRemoved += removedForItem;
    return { ...item, selectedPages: nextSelected };
  });

  return { items: nextItems, pagesRemoved, hasChapters };
}

export interface GenerationGuardrailInfo {
  isLargeUpload: boolean;
  usesTwoPassChunking: boolean;
  geminiInlineFallback: boolean;
  message: string;
}

const OUTLINE_CHUNKING_CHAR_THRESHOLD = 24_000;
const GUARDRAIL_TOKEN_THRESHOLD = 6_000;
const GEMINI_INLINE_CAP_BYTES = 18 * 1024 * 1024;

/**
 * Evaluate pre-generation guardrail state for large multi-file uploads so users
 * see upfront when 2-pass outline chunking will run and can scope chapters first.
 */
export function evaluateGenerationGuardrail(
  combinedSourceLength: number,
  summary: CombinedQueueSummary,
  providerId: AIProviderId,
  isVisionMode: boolean
): GenerationGuardrailInfo {
  const geminiInlineFallback =
    isVisionMode &&
    providerId === "gemini" &&
    summary.totalPdfBytes > GEMINI_INLINE_CAP_BYTES;

  const usesTwoPassChunking =
    geminiInlineFallback ||
    (!(isVisionMode && providerId === "gemini") &&
      combinedSourceLength > OUTLINE_CHUNKING_CHAR_THRESHOLD);

  const isLargeUpload =
    usesTwoPassChunking ||
    geminiInlineFallback ||
    summary.totalEstimatedTokens >= GUARDRAIL_TOKEN_THRESHOLD;

  if (!isLargeUpload) {
    return {
      isLargeUpload: false,
      usesTwoPassChunking: false,
      geminiInlineFallback: false,
      message: "",
    };
  }

  if (geminiInlineFallback) {
    return {
      isLargeUpload: true,
      usesTwoPassChunking: true,
      geminiInlineFallback: true,
      message:
        "Large upload detected (>18 MB Gemini inline limit): 2-pass outline chunking will be used to preserve full coverage.",
    };
  }

  if (usesTwoPassChunking) {
    return {
      isLargeUpload: true,
      usesTwoPassChunking: true,
      geminiInlineFallback: false,
      message:
        "Large upload detected: 2-pass outline chunking will be used cleanly without truncating sections.",
    };
  }

  return {
    isLargeUpload: true,
    usesTwoPassChunking: false,
    geminiInlineFallback: false,
    message: `Large upload detected (~${summary.totalEstimatedTokens.toLocaleString()} tokens): multi-section synthesis will run cleanly, or narrow chapters to speed up generation.`,
  };
}

export interface BlueprintChainHealth {
  longestChainLength: number;
  isLongChain: boolean;
  chainNodeIds: string[];
}

export function inspectBlueprintChainHealth(
  tree: Pick<SkillTree, "nodes" | "edges">
): BlueprintChainHealth {
  const { length, chainNodeIds } = computeLongestLinearChain(tree);
  return {
    longestChainLength: length,
    isLongChain: length > 8,
    chainNodeIds,
  };
}

const PRACTICE_OR_VARIANT_TITLE_RE =
  /\b(?:leetcode|lc|problem|question|exercise|practice|example|solution|walkthrough|drill|quiz|homework|hw|case study|coding|implementation|q\d+|#\d+|part\s*[2-9]|part\s+[ivx]+)\b/i;

function findLongChainsForBreaking(
  tree: Pick<SkillTree, "nodes" | "edges">,
  minLength = 6
): string[][] {
  const ids = new Set(tree.nodes.map((n) => n.id));
  const parents = new Map<string, string[]>(tree.nodes.map((n) => [n.id, []]));
  const children = new Map<string, string[]>(tree.nodes.map((n) => [n.id, []]));
  const seen = new Set<string>();

  const link = (source: string, target: string) => {
    if (source === target || !ids.has(source) || !ids.has(target)) return;
    const key = `${source}->${target}`;
    if (seen.has(key)) return;
    seen.add(key);
    children.get(source)?.push(target);
    parents.get(target)?.push(source);
  };

  for (const edge of tree.edges) link(edge.source, edge.target);
  for (const node of tree.nodes) {
    for (const p of node.prerequisites) link(p, node.id);
  }

  const assigned = new Set<string>();
  const chains: string[][] = [];

  for (const node of tree.nodes) {
    if (assigned.has(node.id)) continue;
    const out = children.get(node.id) ?? [];
    if (out.length !== 1) continue;
    const par = parents.get(node.id) ?? [];
    const parChildren = par.length === 1 ? (children.get(par[0]) ?? []) : [];
    if (par.length === 1 && parChildren.length === 1) continue;

    const chain = [node.id];
    const localVisited = new Set([node.id]);
    let curr = node.id;
    while (true) {
      const nexts = children.get(curr) ?? [];
      if (nexts.length !== 1) break;
      const nextId = nexts[0];
      if (assigned.has(nextId) || localVisited.has(nextId)) break;
      if ((parents.get(nextId) ?? []).length !== 1) break;
      chain.push(nextId);
      localVisited.add(nextId);
      curr = nextId;
    }

    if (chain.length >= minLength) {
      for (const id of chain) assigned.add(id);
      chains.push(chain);
    }
  }

  return chains;
}

/**
 * Re-parents consecutive practice/example/sequential nodes inside any unbranched
 * linear chain (>= 6 nodes) into parallel sibling branches of 2-4 nodes off
 * their nearest concept parent, turning long vertical/horizontal noodles into a
 * balanced branching DAG while preserving DAG order and avoiding cycles.
 */
export function breakLinearChainsIntoParallelBranches(
  tree: SkillTree,
  minChainLength = 6
): { tree: SkillTree; rewiredCount: number } {
  const chains = findLongChainsForBreaking(tree, minChainLength);
  if (chains.length === 0) {
    return { tree, rewiredCount: 0 };
  }

  const nodeMap = new Map(tree.nodes.map((node) => [node.id, node]));
  const nextPrereqs = new Map<string, string[]>(
    tree.nodes.map((node) => [node.id, [...node.prerequisites]])
  );
  let rewiredCount = 0;

  for (const chain of chains) {
    // Re-parent interior segments between chain[0] and chain[last]:
    // Keep anchor = chain[0], allow up to 3 parallel branches per anchor,
    // advancing anchor to a concept node or milestone when sibling capacity fills.
    let currentAnchor = chain[0];
    let branchesOnAnchor: string[] = [];

    for (let i = 1; i < chain.length; i += 1) {
      const nodeId = chain[i];
      const node = nodeMap.get(nodeId);
      if (!node) continue;

      const isFinalInChain = i === chain.length - 1;
      const looksPractice = PRACTICE_OR_VARIANT_TITLE_RE.test(node.title);
      const anchorFull = branchesOnAnchor.length >= 3;

      if (isFinalInChain && branchesOnAnchor.length >= 2) {
        // Converge active parallel branches into the tail/capstone node of the chain.
        const mergeParents = branchesOnAnchor.slice(0, 3);
        nextPrereqs.set(nodeId, mergeParents);
        rewiredCount += 1;
        currentAnchor = nodeId;
        branchesOnAnchor = [];
        continue;
      }

      if (!looksPractice && branchesOnAnchor.length >= 2) {
        // New concept milestone: depends on up to 3 completed sibling branches,
        // becoming the fresh foundation anchor for the next group.
        nextPrereqs.set(nodeId, branchesOnAnchor.slice(0, 3));
        rewiredCount += 1;
        currentAnchor = nodeId;
        branchesOnAnchor = [];
        continue;
      }

      if (anchorFull) {
        // Keep fanout <= 3–4 by rotating anchor to the first completed branch
        // before attaching more sibling branches.
        const nextAnchor = branchesOnAnchor[0];
        nextPrereqs.set(nodeId, [nextAnchor]);
        if (nextAnchor !== chain[i - 1]) rewiredCount += 1;
        currentAnchor = nextAnchor;
        branchesOnAnchor = [nodeId];
        continue;
      }

      if (currentAnchor !== chain[i - 1]) {
        nextPrereqs.set(nodeId, [currentAnchor]);
        rewiredCount += 1;
      } else {
        nextPrereqs.set(nodeId, [currentAnchor]);
      }
      branchesOnAnchor.push(nodeId);
    }
  }

  const updatedNodes = tree.nodes.map((node) => ({
    ...node,
    prerequisites: nextPrereqs.get(node.id) ?? node.prerequisites,
  }));

  const cleaned = pruneTreePrerequisites({
    ...tree,
    nodes: updatedNodes,
  });
  return { tree: cleaned, rewiredCount };
}
