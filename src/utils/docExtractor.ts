// Unified source document extraction for PDF, Word (.docx), Markdown (.md),
// and plain text (.txt) files.
//
// NOTE ON BUNDLE SIZE: `mammoth` and `./pdfExtractor` (pdfjs-dist) are strictly
// imported dynamically inside their extractor functions so neither parser enters
// the main bundle.

import type { ExtractedPdfDocument, ExtractPdfOptions } from "./pdfExtractor";

export type SourceDocKind = "pdf" | "docx" | "md" | "txt";

export interface ExtractedSourcePage {
  pageNumber: number;
  text: string;
  charCount: number;
}

export interface ExtractedSourceOutlineEntry {
  title: string;
  pageNumber: number;
  level?: number;
}

export interface ExtractedSourceDoc {
  kind: SourceDocKind;
  fileName: string;
  pageCount: number;
  outline: ExtractedSourceOutlineEntry[];
  pages: ExtractedSourcePage[];
  quality: "high" | "math-heavy" | "scanned-low-text";
  estimatedTokens: number;
  markdown: string;
  previewHtml?: string;
  warnings?: string[];
}

const SECTION_FALLBACK_CHARS = 3000;

export function detectSourceDocKind(file: File): SourceDocKind | null {
  const name = file.name.toLowerCase();
  const type = (file.type || "").toLowerCase();

  if (name.endsWith(".pdf") || type === "application/pdf") return "pdf";
  if (
    name.endsWith(".docx") ||
    type ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return "docx";
  }
  if (name.endsWith(".md") || name.endsWith(".markdown") || type === "text/markdown") {
    return "md";
  }
  if (name.endsWith(".txt") || type === "text/plain") return "txt";
  return null;
}

export function isLegacyWordDoc(file: File): boolean {
  const name = file.name.toLowerCase();
  const type = (file.type || "").toLowerCase();
  return name.endsWith(".doc") || type === "application/msword";
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec: string) =>
      String.fromCodePoint(Number(dec))
    )
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) =>
      String.fromCodePoint(parseInt(hex, 16))
    );
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function wrapInlineMarker(inner: string, marker: string): string {
  if (!inner.trim()) return inner;
  const leading = inner.match(/^\s*/)?.[0] ?? "";
  const trailing = inner.match(/\s*$/)?.[0] ?? "";
  const core = inner.trim();
  return `${leading}${marker}${core}${marker}${trailing}`;
}

function extractAttr(attrs: string, attrName: string): string {
  const match = attrs.match(
    new RegExp(`${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i")
  );
  return decodeHtmlEntities(match?.[1] ?? match?.[2] ?? match?.[3] ?? "");
}

/**
 * Pure TypeScript converter from Mammoth's semantic HTML into clean Markdown.
 * Preserves headings (H1-H6), nested bullet/numbered lists, bold/italic
 * emphasis, code blocks, links, blockquotes, and GFM tables while ignoring
 * inline base64 data URIs so AI token budgets stay compact.
 */
export function htmlToCleanMarkdown(html: string): string {
  if (!html.trim()) return "";

  const cleaned = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[\s\S]*?<\/style>/gi, "");

  const tokenRegex = /<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>|([^<]+)/g;

  const listStack: Array<{ ordered: boolean; count: number }> = [];
  const buffers: string[] = [""];
  const pushBuffer = () => buffers.push("");
  const popBuffer = () => buffers.pop() ?? "";
  const emit = (text: string) => {
    buffers[buffers.length - 1] += text;
  };

  interface TableState {
    rows: string[][];
    currentRow: string[] | null;
  }
  const tableStack: TableState[] = [];
  let inPre = false;
  const linkHrefStack: string[] = [];

  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(cleaned)) !== null) {
    const rawText = match[3];
    if (rawText !== undefined) {
      const decoded = decodeHtmlEntities(rawText);
      emit(inPre ? decoded : decoded.replace(/\r?\n/g, " "));
      continue;
    }

    const fullTag = match[0];
    const tag = match[1].toLowerCase();
    const attrs = match[2] ?? "";
    const isClosing = fullTag.startsWith("</");
    const isSelfClosing = fullTag.endsWith("/>") || tag === "br" || tag === "hr" || tag === "img";
    const inTableCell =
      tableStack.length > 0 && tableStack[tableStack.length - 1].currentRow !== null;

    if (!isClosing) {
      if (tag === "br") {
        emit(inTableCell ? " " : "\n");
      } else if (tag === "hr") {
        emit("\n\n---\n\n");
      } else if (tag === "img") {
        const src = extractAttr(attrs, "src");
        const alt = extractAttr(attrs, "alt").trim();
        if (alt && !/^data:/i.test(src)) {
          emit(`[${alt}]`);
        }
      } else if (/^h[1-6]$/.test(tag)) {
        const level = Number(tag[1]);
        if (!inTableCell) emit(`\n\n${"#".repeat(level)} `);
        pushBuffer();
      } else if (tag === "p") {
        if (inTableCell) {
          if (buffers[buffers.length - 1].trim()) emit(" ");
        } else if (listStack.length === 0) {
          // Top-level paragraph separator handled on close
        }
        pushBuffer();
      } else if (tag === "strong" || tag === "b") {
        pushBuffer();
      } else if (tag === "em" || tag === "i") {
        pushBuffer();
      } else if (tag === "code") {
        pushBuffer();
      } else if (tag === "pre") {
        inPre = true;
        pushBuffer();
      } else if (tag === "blockquote") {
        pushBuffer();
      } else if (tag === "a") {
        linkHrefStack.push(extractAttr(attrs, "href"));
        pushBuffer();
      } else if (tag === "ul" || tag === "ol") {
        if (listStack.length > 0 && !buffers[buffers.length - 1].endsWith("\n")) {
          emit("\n");
        }
        listStack.push({ ordered: tag === "ol", count: 0 });
      } else if (tag === "li") {
        const top = listStack[listStack.length - 1];
        if (top) {
          top.count += 1;
          const indent = "  ".repeat(Math.max(0, listStack.length - 1));
          const prefix = top.ordered ? `${top.count}. ` : "- ";
          emit(`${indent}${prefix}`);
        }
        pushBuffer();
      } else if (tag === "table") {
        tableStack.push({ rows: [], currentRow: null });
      } else if (tag === "tr") {
        const tbl = tableStack[tableStack.length - 1];
        if (tbl) tbl.currentRow = [];
      } else if (tag === "th" || tag === "td") {
        pushBuffer();
      }

      if (isSelfClosing) continue;
    } else {
      if (/^h[1-6]$/.test(tag)) {
        const text = popBuffer().trim();
        if (text) emit(inTableCell ? `**${text}**` : `${text}\n\n`);
      } else if (tag === "p") {
        const text = popBuffer().trim();
        if (text) {
          if (inTableCell || listStack.length > 0) {
            emit(text);
          } else {
            emit(`${text}\n\n`);
          }
        }
      } else if (tag === "strong" || tag === "b") {
        emit(wrapInlineMarker(popBuffer(), "**"));
      } else if (tag === "em" || tag === "i") {
        emit(wrapInlineMarker(popBuffer(), "*"));
      } else if (tag === "code") {
        const codeText = popBuffer();
        if (inPre) {
          emit(codeText);
        } else if (codeText.trim()) {
          emit(`\`${codeText.trim()}\``);
        }
      } else if (tag === "pre") {
        inPre = false;
        const block = popBuffer().replace(/^\n+|\n+$/g, "");
        if (block) emit(`\n\n\`\`\`\n${block}\n\`\`\`\n\n`);
      } else if (tag === "blockquote") {
        const quoted = popBuffer()
          .trim()
          .split(/\r?\n/)
          .map((line) => (line.trim() ? `> ${line}` : ">"))
          .join("\n");
        if (quoted) emit(`\n\n${quoted}\n\n`);
      } else if (tag === "a") {
        const href = linkHrefStack.pop() ?? "";
        const label = popBuffer().trim();
        if (label && href && !/^\s*javascript:/i.test(href)) {
          emit(`[${label}](${href})`);
        } else {
          emit(label);
        }
      } else if (tag === "li") {
        const liText = popBuffer().replace(/\s+$/, "");
        emit(liText);
        if (!buffers[buffers.length - 1].endsWith("\n")) {
          emit("\n");
        }
      } else if (tag === "ul" || tag === "ol") {
        listStack.pop();
        if (listStack.length === 0 && !buffers[buffers.length - 1].endsWith("\n\n")) {
          emit("\n");
        }
      } else if (tag === "th" || tag === "td") {
        const cell = popBuffer()
          .replace(/\s+/g, " ")
          .replace(/\|/g, "\\|")
          .trim();
        const tbl = tableStack[tableStack.length - 1];
        if (tbl?.currentRow) tbl.currentRow.push(cell);
      } else if (tag === "tr") {
        const tbl = tableStack[tableStack.length - 1];
        if (tbl?.currentRow && tbl.currentRow.length > 0) {
          tbl.rows.push(tbl.currentRow);
        }
        if (tbl) tbl.currentRow = null;
      } else if (tag === "table") {
        const tbl = tableStack.pop();
        if (tbl && tbl.rows.length > 0) {
          const colCount = Math.max(...tbl.rows.map((r) => r.length));
          const padRow = (r: string[]) =>
            Array.from({ length: colCount }, (_, idx) => r[idx] ?? "");
          const header = padRow(tbl.rows[0]);
          const sep = Array.from({ length: colCount }, () => "---");
          const lines = [
            `| ${header.join(" | ")} |`,
            `| ${sep.join(" | ")} |`,
            ...tbl.rows.slice(1).map((row) => `| ${padRow(row).join(" | ")} |`),
          ];
          emit(`\n\n${lines.join("\n")}\n\n`);
        }
      }
    }
  }

  return buffers
    .join("")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const SAFE_PREVIEW_TAGS = new Set([
  "h1", "h2", "h3", "h4", "h5", "h6",
  "p", "br", "hr",
  "ul", "ol", "li",
  "strong", "b", "em", "i", "u", "s", "sup", "sub",
  "blockquote", "pre", "code",
  "table", "thead", "tbody", "tfoot", "tr", "th", "td",
  "a", "img", "span", "div",
]);

/** Sanitizes Mammoth HTML output for safe theme-styled Preview Doc rendering. */
export function sanitizeDocxHtml(html: string): string {
  const withoutDangerousBlocks = html
    .replace(/<(script|style|iframe|object|embed|svg|form|noscript)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<\/?(?:script|style|iframe|object|embed|svg|form|noscript|meta|link|base|input|button|textarea|select)\b[^>]*>/gi, "");

  return withoutDangerousBlocks.replace(
    /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g,
    (_full, slash: string, rawTag: string, attrs: string) => {
      const tag = rawTag.toLowerCase();
      if (!SAFE_PREVIEW_TAGS.has(tag)) return "";
      if (slash) return `</${tag}>`;

      const safeAttrs: string[] = [];
      if (tag === "a") {
        const href = extractAttr(attrs, "href").trim();
        if (/^(?:https?:\/\/|mailto:|#|\/)/i.test(href)) {
          safeAttrs.push(
            `href="${escapeHtmlAttr(href)}"`,
            'target="_blank"',
            'rel="noopener noreferrer"'
          );
        }
      } else if (tag === "img") {
        const src = extractAttr(attrs, "src").trim();
        if (/^(?:data:image\/(?:png|jpe?g|gif|webp);base64,|https?:\/\/)/i.test(src)) {
          safeAttrs.push(`src="${escapeHtmlAttr(src)}"`);
          const alt = extractAttr(attrs, "alt").trim();
          if (alt) safeAttrs.push(`alt="${escapeHtmlAttr(alt)}"`);
        } else {
          return "";
        }
      } else if (tag === "th" || tag === "td") {
        const colspan = extractAttr(attrs, "colspan");
        const rowspan = extractAttr(attrs, "rowspan");
        if (/^\d+$/.test(colspan) && Number(colspan) > 1) {
          safeAttrs.push(`colspan="${colspan}"`);
        }
        if (/^\d+$/.test(rowspan) && Number(rowspan) > 1) {
          safeAttrs.push(`rowspan="${rowspan}"`);
        }
      }

      const selfClose = tag === "br" || tag === "hr" || tag === "img";
      return `<${tag}${safeAttrs.length ? ` ${safeAttrs.join(" ")}` : ""}${selfClose ? " /" : ""}>`;
    }
  );
}

/** Splits Markdown or plain text into logical sections and builds an outline. */
export function splitTextIntoSections(
  text: string,
  preferMarkdownHeadings: boolean
): {
  pages: ExtractedSourcePage[];
  outline: ExtractedSourceOutlineEntry[];
} {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) {
    return { pages: [], outline: [] };
  }

  const outline: ExtractedSourceOutlineEntry[] = [];
  const rawSections: string[] = [];

  if (preferMarkdownHeadings) {
    const lines = normalized.split("\n");
    let currentLines: string[] = [];
    let currentHeading: string | null = null;
    let inFence = false;

    const flush = () => {
      const body = currentLines.join("\n").trim();
      if (!body) return;
      const pageNumber = rawSections.length + 1;
      rawSections.push(body);
      if (currentHeading) {
        outline.push({ title: currentHeading, pageNumber });
      }
    };

    for (const line of lines) {
      if (/^```/.test(line.trim())) inFence = !inFence;
      const headingMatch = !inFence
        ? line.match(/^(#{1,3})\s+(.+?)\s*#*\s*$/)
        : null;

      if (headingMatch && currentLines.some((l) => l.trim().length > 0)) {
        flush();
        currentLines = [line];
        currentHeading = headingMatch[2].trim();
      } else {
        if (headingMatch && !currentHeading) {
          currentHeading = headingMatch[2].trim();
        }
        currentLines.push(line);
      }
    }
    flush();
  }

  if (rawSections.length === 0) {
    // Chunk plain text cleanly on paragraph boundaries around ~3,000 chars.
    const paragraphs = normalized.split(/\n{2,}/);
    let current = "";
    for (const para of paragraphs) {
      const next = current ? `${current}\n\n${para}` : para;
      if (next.length > SECTION_FALLBACK_CHARS && current.length > 0) {
        rawSections.push(current);
        current = para;
      } else {
        current = next;
      }
    }
    if (current.trim()) rawSections.push(current.trim());
  }

  const pages: ExtractedSourcePage[] = rawSections.map((section, idx) => ({
    pageNumber: idx + 1,
    text: section,
    charCount: section.length,
  }));

  return { pages, outline };
}

/**
 * Extracts a Word `.docx` document lazily using `mammoth`.
 * Preserves headings, bullet/numbered lists, bold/italic emphasis, and tables
 * as clean Markdown, plus sanitized HTML for `Preview Doc`.
 */
export async function extractDocxDocument(
  file: File
): Promise<ExtractedSourceDoc> {
  const mammoth = await import("mammoth");
  const arrayBuffer = await file.arrayBuffer();
  const nodeBuffer = (
    globalThis as { Buffer?: { from: (buf: ArrayBuffer) => unknown } }
  ).Buffer;
  const mammothInput = (
    nodeBuffer
      ? { arrayBuffer, buffer: nodeBuffer.from(arrayBuffer) }
      : { arrayBuffer }
  ) as Parameters<typeof mammoth.convertToHtml>[0];

  const result = await mammoth.convertToHtml(mammothInput);
  let markdown = htmlToCleanMarkdown(result.value);

  if (!markdown.trim()) {
    const rawResult = await mammoth.extractRawText(mammothInput);
    markdown = rawResult.value.replace(/\r\n/g, "\n").trim();
  }

  if (!markdown.trim()) {
    throw new Error("No selectable text was found in that Word document.");
  }

  const { pages, outline } = splitTextIntoSections(markdown, true);
  const warnings = result.messages
    .filter((m) => m.type === "warning" && m.message)
    .map((m) => m.message);

  return {
    kind: "docx",
    fileName: file.name,
    pageCount: Math.max(1, pages.length),
    outline,
    pages,
    quality: "high",
    estimatedTokens: Math.ceil(markdown.length / 4),
    markdown,
    previewHtml: sanitizeDocxHtml(result.value),
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}

/** Extracts a Markdown (`.md`) or plain text (`.txt`) file into `ExtractedSourceDoc`. */
export async function extractTextDocument(
  file: File,
  kind: "md" | "txt"
): Promise<ExtractedSourceDoc> {
  const raw = await file.text();
  const markdown = raw.replace(/\r\n/g, "\n").trim();
  if (!markdown) {
    throw new Error(`"${file.name}" does not contain any text.`);
  }

  const { pages, outline } = splitTextIntoSections(markdown, kind === "md");

  return {
    kind,
    fileName: file.name,
    pageCount: Math.max(1, pages.length),
    outline,
    pages,
    quality: "high",
    estimatedTokens: Math.ceil(markdown.length / 4),
    markdown,
  };
}

/** Wraps an `ExtractedPdfDocument` into the unified `ExtractedSourceDoc` shape. */
export function pdfDocToSourceDoc(
  pdf: ExtractedPdfDocument
): ExtractedSourceDoc {
  const markdown = pdf.pages
    .map((p) => p.text.trim())
    .filter(Boolean)
    .map((text, idx) => `--- Page ${pdf.pages[idx].pageNumber} ---\n${text}`)
    .join("\n\n");

  return {
    kind: "pdf",
    fileName: pdf.fileName,
    pageCount: pdf.pageCount,
    outline: pdf.outline,
    pages: pdf.pages,
    quality: pdf.quality,
    estimatedTokens: pdf.estimatedTokens,
    markdown,
  };
}

/** Unified lazy dispatcher for `.pdf`, `.docx`, `.md`, and `.txt` files. */
export async function extractSourceDocument(
  file: File,
  options: ExtractPdfOptions = {}
): Promise<ExtractedSourceDoc> {
  if (isLegacyWordDoc(file)) {
    throw new Error(
      `"${file.name}" uses the legacy .doc format. Please save it as .docx or .pdf.`
    );
  }

  const kind = detectSourceDocKind(file);
  if (!kind) {
    throw new Error(
      `Unsupported file "${file.name}". Upload .pdf, .docx, .md, or .txt files.`
    );
  }

  if (kind === "pdf") {
    const { extractPdfDocument } = await import("./pdfExtractor");
    const pdfDoc = await extractPdfDocument(file, options);
    if (!pdfDoc.pages.some((p) => p.text.trim())) {
      throw new Error(`No selectable text was found in "${file.name}".`);
    }
    return pdfDocToSourceDoc(pdfDoc);
  }

  if (kind === "docx") {
    return extractDocxDocument(file);
  }

  return extractTextDocument(file, kind);
}
