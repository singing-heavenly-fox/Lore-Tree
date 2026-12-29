// Client-side PDF text extraction with coordinate-aware layout reconstruction.
//
// NOTE ON BUNDLE SIZE: pdfjs-dist is imported at the top of this module, but this
// module is only ever loaded through a dynamic `import()` (see GenerateModal), so the
// parser stays out of the main bundle and the 500 KB budget is preserved.
import * as pdfjs from "pdfjs-dist";
import workerSrc from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;

export interface PdfOutlineEntry {
  title: string;
  pageNumber: number;
  /** Bookmark nesting level: 1 = Phase, 2 = Skill, 3+ = Sub-Quest. */
  level?: number;
}

export interface ExtractedPdfPage {
  pageNumber: number;
  text: string;
  charCount: number;
}

export type PdfQuality = "high" | "math-heavy" | "scanned-low-text";

export interface ExtractedPdfDocument {
  fileName: string;
  pageCount: number;
  outline: PdfOutlineEntry[];
  pages: ExtractedPdfPage[];
  quality: PdfQuality;
  estimatedTokens: number;
}

export interface ExtractPdfOptions {
  onProgress?: (currentPage: number, totalPages: number) => void;
}

export interface PdfTextItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
  fontName: string;
}

export interface PdfLine {
  items: PdfTextItem[];
  baseY: number;
  height: number; // max item height in the line
  fontSize: number; // max item height in the line
  text: string; // joined left-to-right, math-normalized, with superscript/subscript cues
  pageHeight: number; // annotated after creation
}

// Tuning constants.
const LINE_TOLERANCE_FACTOR = 0.35; // ~35% of font height
const PARAGRAPH_GAP_FACTOR = 1.45; // vertical gap > 1.45x median line height
const HEADING_SIZE_FACTOR = 1.25; // short line >= 1.25x median body font
const SUPERSCRIPT_SIZE_FACTOR = 0.8; // small glyph
const SUPERSCRIPT_SHIFT_PX = 3; // y-shift within a line
const HEADER_FOOTER_ZONE = 0.08; // top/bottom 8% of page
const MIN_REPEAT_PAGES = 3; // header/footer repeats on 3+ pages
const SCANNED_CHARS_PER_PAGE = 60;
const MATH_HEAVY_RATIO = 0.03; // >3% math glyphs => math-heavy

// Numbered problem boundaries that must never merge with the previous item.
const NUMBERED_PROBLEM = /^(?:\d{1,3}\.\s|\d+\)\s|Q\d+\.\s|Problem\s+\d+)/i;

// ---------------------------------------------------------------------------
// Mathematical alphanumeric normalization (U+1D400-U+1D7FF -> ASCII).
// ---------------------------------------------------------------------------

function buildMathNormalizationMap(): Map<string, string> {
  const map = new Map<string, string>();
  const add = (start: number, letters: string) => {
    for (let i = 0; i < letters.length; i += 1) {
      map.set(String.fromCodePoint(start + i), letters[i]);
    }
  };
  // Mathematical Bold
  add(0x1d400, "ABCDEFGHIJKLMNOPQRSTUVWXYZ");
  add(0x1d41a, "abcdefghijklmnopqrstuvwxyz");
  // Mathematical Italic
  add(0x1d434, "ABCDEFGHIJKLMNOPQRSTUVWXYZ");
  add(0x1d44e, "abcdefghijklmnopqrstuvwxyz");
  // Mathematical digits (bold)
  add(0x1d7ce, "0123456789");
  return map;
}

const MATH_MAP = buildMathNormalizationMap();

export function normalizeMath(str: string): string {
  let out = "";
  for (const ch of str) {
    const cp = ch.codePointAt(0);
    if (cp !== undefined && cp >= 0x1d400 && cp <= 0x1d7ff) {
      const mapped = MATH_MAP.get(ch);
      out += mapped !== undefined ? mapped : ch;
    } else {
      out += ch;
    }
  }
  return out;
}

export function countMathGlyphs(text: string): number {
  let n = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (cp !== undefined && cp >= 0x1d400 && cp <= 0x1d7ff) n += 1;
  }
  return n;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
}

export function dehyphenate(text: string): string {
  // Join words split across line wraps: "algo-\nrithm" -> "algorithm".
  return text.replace(/-\r?\n/g, "");
}

function isPageNumberLike(text: string): boolean {
  return /^(page\s*)?\d+(\s*of\s*\d+)?\s*$/i.test(text);
}

// ---------------------------------------------------------------------------
// Line & paragraph reconstruction
// ---------------------------------------------------------------------------

/**
 * Group text items into lines by Y-coordinate (transform[5]) using a dynamic
 * tolerance (~35% of font height), then sort left-to-right by X (transform[4]).
 * Small vertically-shifted glyphs within a line get superscript (`^`) /
 * subscript (`_`) cues.
 */
export function groupIntoLines(items: PdfTextItem[]): PdfLine[] {
  if (items.length === 0) return [];

  const sorted = [...items].sort((a, b) => {
    const dy = a.transform[5] - b.transform[5];
    if (Math.abs(dy) > 1e-6) return dy;
    return a.transform[4] - b.transform[4];
  });

  const lines: PdfLine[] = [];
  for (const item of sorted) {
    const y = item.transform[5];
    const tolerance = LINE_TOLERANCE_FACTOR * Math.max(item.height, 8);
    let target: PdfLine | null = null;
    for (const line of lines) {
      if (Math.abs(y - line.baseY) <= tolerance) {
        target = line;
        break;
      }
    }
    if (!target) {
      target = { items: [], baseY: y, height: 0, fontSize: 0, text: "", pageHeight: 0 };
      lines.push(target);
    }
    target.items.push(item);
    target.height = Math.max(target.height, item.height);
    target.fontSize = Math.max(target.fontSize, item.height);
  }

  for (const line of lines) {
    line.items.sort((a, b) => a.transform[4] - b.transform[4]);
    const baseline = median(line.items.map((i) => i.transform[5]));
    let text = "";
    for (const item of line.items) {
      const norm = normalizeMath(item.str);
      const shift = item.transform[5] - baseline;
      let cue = "";
      if (
        item.height < SUPERSCRIPT_SIZE_FACTOR * line.height &&
        Math.abs(shift) > SUPERSCRIPT_SHIFT_PX
      ) {
        cue = shift < 0 ? "^" : "_"; // raised => superscript, lowered => subscript
      }
      const piece = cue + norm;
      if (text === "") {
        text = piece;
      } else if (cue) {
        text += piece; // attach superscript/subscript directly (e.g. "2^r", "a_r")
      } else {
        text += " " + piece;
      }
    }
    line.text = text;
  }
  return lines;
}

export function detectTwoColumn(
  items: PdfTextItem[],
  pageWidth: number
): { splitX: number } | null {
  if (items.length < 6) return null;
  const mid = pageWidth / 2;
  const margin = pageWidth * 0.06;
  const cx = (i: PdfTextItem) => i.transform[4] + i.width / 2;
  const left = items.filter((i) => cx(i) < mid - margin);
  const right = items.filter((i) => cx(i) > mid + margin);
  const center = items.filter(
    (i) => cx(i) >= mid - margin && cx(i) <= mid + margin,
  );
  // Consistent vertical whitespace gutter: near-empty central band with text on both sides.
  if (
    left.length >= 3 &&
    right.length >= 3 &&
    center.length <= Math.max(1, Math.floor(items.length * 0.05))
  ) {
    return { splitX: mid };
  }
  return null;
}

export function buildPageLines(items: PdfTextItem[], pageWidth: number): PdfLine[] {
  const twoCol = detectTwoColumn(items, pageWidth);
  const columns = twoCol
    ? [
        items.filter((i) => i.transform[4] + i.width / 2 < twoCol.splitX),
        items.filter((i) => i.transform[4] + i.width / 2 >= twoCol.splitX),
      ]
    : [items];
  const lines: PdfLine[] = [];
  for (const col of columns) {
    lines.push(...groupIntoLines(col));
  }
  return lines;
}

/**
 * Join reconstructed lines into page text:
 * - infer Markdown headings (# / ##) for short, large-font lines,
 * - insert \n\n paragraph breaks on vertical gaps and numbered problem boundaries,
 * - reflow wrapped lines within a paragraph with spaces.
 */
export function linesToText(lines: PdfLine[], medianBodyFontSize: number): string {
  if (lines.length === 0) return "";

  const medianLineHeight = median(lines.map((l) => l.height));
  const blocks: string[] = [];
  const buffer: string[] = [];
  let prevBottom: number | null = null;

  const flush = () => {
    if (buffer.length) {
      blocks.push(buffer.join(" "));
      buffer.length = 0;
    }
  };

  for (const line of lines) {
    const text = line.text;
    if (!text) {
      prevBottom = line.baseY + line.height;
      continue;
    }

    let breakBefore = false;
    if (prevBottom !== null) {
      const gap = line.baseY - prevBottom;
      if (gap > PARAGRAPH_GAP_FACTOR * medianLineHeight) breakBefore = true;
    }
    if (!breakBefore && NUMBERED_PROBLEM.test(text.trim())) breakBefore = true;

    const trimmed = text.trim();
    let headingPrefix = "";
    if (
      trimmed.length > 0 &&
      trimmed.length <= 60 &&
      medianBodyFontSize > 0
    ) {
      const ratio = line.fontSize / medianBodyFontSize;
      if (ratio >= HEADING_SIZE_FACTOR) {
        headingPrefix = ratio >= 1.5 ? "# " : "## ";
      }
    }
    if (headingPrefix) breakBefore = true; // headings always start their own block

    if (breakBefore) flush();

    if (headingPrefix) {
      blocks.push(headingPrefix + trimmed);
    } else {
      buffer.push(text);
    }
    prevBottom = line.baseY + line.height;
  }
  flush();
  return blocks.join("\n\n");
}

// ---------------------------------------------------------------------------
// Running header / footer / page-number stripping
// ---------------------------------------------------------------------------

export function computeRepeatingHeaderFooterTexts(
  pageData: Array<{ pageNumber: number; lines: PdfLine[] }>,
): Set<string> {
  const occurrences = new Map<string, Set<number>>();
  for (let p = 0; p < pageData.length; p += 1) {
    const pageHeight = pageData[p].lines[0]?.pageHeight ?? 0;
    const topLimit = HEADER_FOOTER_ZONE * pageHeight;
    const bottomLimit = (1 - HEADER_FOOTER_ZONE) * pageHeight;
    const seenThisPage = new Set<string>();
    for (const line of pageData[p].lines) {
      const y = line.baseY;
      if (pageHeight <= 0) continue;
      const inZone = y < topLimit || y > bottomLimit;
      if (!inZone) continue;
      const t = line.text.trim();
      if (!t || seenThisPage.has(t)) continue;
      seenThisPage.add(t);
      if (!occurrences.has(t)) occurrences.set(t, new Set());
      occurrences.get(t)!.add(p);
    }
  }
  const strip = new Set<string>();
  for (const [t, pages] of occurrences) {
    if (pages.size >= MIN_REPEAT_PAGES) {
      strip.add(t);
      continue;
    }
    if (isPageNumberLike(t) && pages.size >= 2) strip.add(t);
  }
  return strip;
}

export function isStripLine(line: PdfLine, stripTexts: Set<string>): boolean {
  const t = line.text.trim();
  if (!t || !stripTexts.has(t)) return false;
  const ph = line.pageHeight;
  if (!ph) return false;
  return line.baseY < HEADER_FOOTER_ZONE * ph || line.baseY > (1 - HEADER_FOOTER_ZONE) * ph;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Extract a structured representation of a PDF. Reports live progress via
 * onProgress(currentPage, totalPages) so the UI never feels frozen on
 * 50+ page documents.
 */
export async function extractPdfDocument(
  file: File,
  options: ExtractPdfOptions = {},
): Promise<ExtractedPdfDocument> {
  const { onProgress } = options;
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data });

  try {
    const pdf = await loadingTask.promise;
    const totalPages = pdf.numPages;

    // Single pass over pages: collect text items (one getTextContent per page).
    const pageData: Array<{
      pageNumber: number;
      viewport: { width: number; height: number };
      lines: PdfLine[];
    }> = [];

    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      try {
        const viewport = page.getViewport({ scale: 1 });
        const content = await page.getTextContent();
        const items = content.items as unknown as PdfTextItem[];
        const lines = buildPageLines(items, viewport.width);
        for (const line of lines) line.pageHeight = viewport.height;
        pageData.push({ pageNumber, viewport, lines });
      } finally {
        page.cleanup();
      }
      if (onProgress) onProgress(pageNumber, totalPages);
    }

    // Native Table of Contents (resolves string/array destinations to 1-based page numbers).
    const outline: PdfOutlineEntry[] = [];
    try {
      const raw = await pdf.getOutline();
      if (Array.isArray(raw)) {
        const resolveDestPage = async (
          dest: unknown,
          fallbackPageNumber?: unknown
        ): Promise<number | null> => {
          try {
            let explicitDest: unknown = dest;
            if (typeof dest === "string" && dest.trim()) {
              explicitDest = await pdf.getDestination(dest);
            }
            if (Array.isArray(explicitDest) && explicitDest.length > 0) {
              const ref = explicitDest[0];
              if (ref && typeof ref === "object") {
                const pageIndex = await pdf.getPageIndex(
                  ref as Parameters<typeof pdf.getPageIndex>[0]
                );
                if (Number.isInteger(pageIndex) && pageIndex >= 0) {
                  return pageIndex + 1;
                }
              }
            }
            if (
              typeof fallbackPageNumber === "number" &&
              Number.isInteger(fallbackPageNumber) &&
              fallbackPageNumber >= 0
            ) {
              return fallbackPageNumber + 1;
            }
          } catch {
            // Unresolved/broken bookmark destination — skip safely.
          }
          return null;
        };

        const walk = async (entries: unknown[], level: number): Promise<void> => {
          for (const entry of entries) {
            if (!entry || typeof entry !== "object") continue;
            const e = entry as {
              title?: unknown;
              dest?: unknown;
              pageNumber?: unknown;
              items?: unknown[];
            };
            const cleanTitle =
              typeof e.title === "string" ? e.title.trim() : "";
            if (cleanTitle) {
              const pageNumber = await resolveDestPage(e.dest, e.pageNumber);
              if (pageNumber !== null && pageNumber <= totalPages) {
                outline.push({
                  title: cleanTitle,
                  pageNumber,
                  level,
                });
              }
            }
            if (Array.isArray(e.items) && e.items.length > 0) {
              await walk(e.items, Math.min(4, level + 1));
            }
          }
        };
        await walk(raw, 1);
      }
    } catch {
      // Outline is optional; absence is not an error.
    }

    // Document-wide median body font size for heading inference.
    const allFontSizes = pageData
      .flatMap((p) => p.lines.map((l) => l.fontSize))
      .filter((h) => h > 0);
    const medianBodyFontSize = median(allFontSizes);

    // Strip repeating headers / footers / page numbers (top/bottom 8%, 3+ pages).
    const stripTexts = computeRepeatingHeaderFooterTexts(pageData);

    const pages: ExtractedPdfPage[] = [];
    let totalChars = 0;
    let totalMathGlyphs = 0;

    for (const pd of pageData) {
      const filtered = pd.lines.filter((l) => !isStripLine(l, stripTexts));
      let text = linesToText(filtered, medianBodyFontSize);
      text = dehyphenate(text);
      const charCount = text.length;
      totalChars += charCount;
      totalMathGlyphs += countMathGlyphs(text);
      pages.push({ pageNumber: pd.pageNumber, text, charCount });
    }

    const avgChars = totalChars / Math.max(1, pages.length);
    const mathRatio = totalChars > 0 ? totalMathGlyphs / totalChars : 0;

    let quality: PdfQuality = "high";
    if (avgChars < SCANNED_CHARS_PER_PAGE) {
      quality = "scanned-low-text";
    } else if (mathRatio > MATH_HEAVY_RATIO) {
      quality = "math-heavy";
    }

    return {
      fileName: file.name,
      pageCount: totalPages,
      outline,
      pages,
      quality,
      estimatedTokens: Math.ceil(totalChars / 4),
    };
  } finally {
    // Releases worker/document buffers even when extraction throws.
    await loadingTask.destroy();
  }
}

/**
 * Backward-compatible string-oriented extraction. Returns the joined page text
 * so existing callers (e.g. GenerateModal) keep working unchanged.
 */
export async function extractPdfText(
  file: File,
  options: ExtractPdfOptions = {},
): Promise<string> {
  const doc = await extractPdfDocument(file, options);
  return doc.pages.map((p) => p.text).join("\n\n").trim();
}
