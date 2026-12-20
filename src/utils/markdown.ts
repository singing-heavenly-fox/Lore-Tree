// Dependency-free, XSS-safe Markdown renderer for study notes.
// Code spans are protected before any inline formatting is parsed.

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeHex(value: string): string {
  const clean = value.replace("#", "").toLowerCase();
  if (clean.length === 3) {
    return `#${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`;
  }
  return `#${clean}`;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace("#", "");
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function relativeLuminance(r: number, g: number, b: number): number {
  const channel = (value: number) => {
    const normalized = value / 255;
    return normalized <= 0.03928
      ? normalized / 12.92
      : Math.pow((normalized + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function renderBgSpan(hex: string, inner: string): string {
  const { r, g, b } = hexToRgb(hex);
  const readable =
    relativeLuminance(r, g, b) > 0.5 ? "#0b0f19" : "inherit";
  return `<span class="md-bg" style="--md-bg:rgba(${r}, ${g}, ${b}, 0.28);--md-bg-border:rgba(${r}, ${g}, ${b}, 0.65);color:${readable}">${inner}</span>`;
}

function renderColorTags(source: string, tokens: string[]): string {
  const open = /\{(color|bg):#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})\}/.exec(source);
  if (!open) return source;

  const kind = open[1];
  const hex = normalizeHex(open[2]);
  const start = open.index;
  const innerStart = start + open[0].length;
  const tagPattern = new RegExp(
    `\\{(?:${kind}):#[0-9a-fA-F]{3,6}\\}|\\{\\/${kind}\\}`,
    "g"
  );
  tagPattern.lastIndex = innerStart;

  let depth = 1;
  let match: RegExpExecArray | null;
  while ((match = tagPattern.exec(source))) {
    if (match[0].startsWith("{/")) depth -= 1;
    else depth += 1;

    if (depth !== 0) continue;

    const inner = source.slice(innerStart, match.index);
    const rendered = renderInline(inner);
    const html =
      kind === "bg"
        ? renderBgSpan(hex, rendered)
        : `<span class="md-color" style="color:${hex}">${rendered}</span>`;
    const token = `\uE000T${tokens.length}\uE001`;
    tokens.push(html);

    return renderColorTags(
      source.slice(0, start) + token + source.slice(match.index + match[0].length),
      tokens
    );
  }

  return source;
}

function renderInline(raw: string): string {
  const tokens: string[] = [];

  // Inline code is protected first so nothing inside it is ever parsed.
  let text = raw.replace(/`([^`\n]+)`/g, (_match, code: string) => {
    const token = `\uE000T${tokens.length}\uE001`;
    tokens.push(`<code>${escapeHtml(code)}</code>`);
    return token;
  });

  text = renderColorTags(text, tokens);
  text = escapeHtml(text);

  // Clickable [MM:SS] / [H:MM:SS] timestamp pills (never markdown links).
  text = text.replace(
    /\[(\d{1,2}:\d{2}(?::\d{2})?)\](?!\()/g,
    (match, label: string) => {
      const parts = label.split(":").map(Number);
      const seconds = parts.reduce((total, part) => total * 60 + part, 0);
      return `<button type="button" class="md-timestamp" data-seconds="${seconds}">▶ ${match.slice(
        1,
        -1
      )}</button>`;
    }
  );

  // Safe links only.
  text = text.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/gi,
    (_match, label: string, href: string) =>
      `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`
  );

  text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/__([^_]+)__/g, "<strong>$1</strong>");
  text = text.replace(/\+\+([^+]+)\+\+/g, "<u>$1</u>");
  text = text.replace(/~~([^~]+)~~/g, "<del>$1</del>");
  text = text.replace(
    /==([^=]+)==/g,
    '<mark class="md-highlight">$1</mark>'
  );
  text = text.replace(/\^([^^]+)\^/g, "<sup>$1</sup>");
  text = text.replace(/(^|[^~])~([^~]+)~(?!~)/g, "$1<sub>$2</sub>");
  text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
  text = text.replace(/(^|[^_])_([^_\n]+)_(?!_)/g, "$1<em>$2</em>");

  return text.replace(
    /\uE000T(\d+)\uE001/g,
    (_match, index: string) => tokens[Number(index)] ?? ""
  );
}

export function hasUnclosedCodeFence(source: string): boolean {
  const fenceLines = source
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((line) => /^\s*```/.test(line)).length;
  return fenceLines % 2 === 1;
}

interface RenderContext {
  taskIndex: number;
}

const CALLOUT_META: Record<
  string,
  { icon: string; label: string }
> = {
  DEF: { icon: "◆", label: "Definition" },
  TIP: { icon: "✦", label: "Tip" },
  WARN: { icon: "▲", label: "Warning" },
  EXAM: { icon: "★", label: "Exam" },
  NOTE: { icon: "●", label: "Note" },
};

function splitTableRow(row: string): string[] {
  return row
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function hasOuterPipes(row: string): boolean {
  return /^\s*\|.*\|\s*$/.test(row);
}

function isTableSeparator(row: string, columnCount: number): boolean {
  const cells = splitTableRow(row);
  return (
    cells.length === columnCount &&
    cells.every((cell) => /^:?-{2,}:?$/.test(cell))
  );
}

function renderListItems(
  items: { level: number; ordered: boolean; content: string }[],
  start: number,
  level: number,
  context: RenderContext
): { html: string; next: number } {
  const ordered = items[start].ordered;
  const tag = ordered ? "ol" : "ul";
  let html = `<${tag} class="md-list">`;
  let index = start;

  while (
    index < items.length &&
    items[index].level === level &&
    items[index].ordered === ordered
  ) {
    const item = items[index];
    let content = item.content;

    const task = content.match(/^\[([ xX])\]\s+(.*)$/);
    if (task) {
      const taskIndex = context.taskIndex;
      context.taskIndex += 1;
      const checked = task[1].toLowerCase() === "x";
      content = `<input type="checkbox" class="md-task" data-task-index="${taskIndex}"${
        checked ? " checked" : ""
      } /> <span class="${checked ? "md-task-done" : ""}">${renderInline(
        task[2]
      )}</span>`;
    } else {
      content = renderInline(content);
    }

    let next = index + 1;
    if (next < items.length && items[next].level > level) {
      const child = renderListItems(
        items,
        next,
        items[next].level,
        context
      );
      content += child.html;
      next = child.next;
    }

    html += `<li>${content}</li>`;
    index = next;
  }

  html += `</${tag}>`;
  return { html, next: index };
}

function renderBlocks(source: string, context: RenderContext): string {
  const lines = source.split("\n");
  const html: string[] = [];
  let index = 0;
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    const rendered = renderInline(paragraph.join("\n")).replace(
      /\n/g,
      "<br />"
    );
    html.push(`<p>${rendered}</p>`);
    paragraph = [];
  };

  while (index < lines.length) {
    const line = lines[index];

    const fence = line.match(/^\s*```(\S*)\s*$/);
    if (fence) {
      flushParagraph();
      const language = (fence[1] ?? "").replace(/[^a-z0-9_+#.-]/gi, "");
      const codeLines: string[] = [];
      index += 1;

      while (index < lines.length) {
        const codeLine = lines[index];
        const closingFence = codeLine.match(/^(.*?)```\s*$/);
        if (closingFence) {
          if (closingFence[1].trim()) {
            codeLines.push(closingFence[1].replace(/\s+$/, ""));
          }
          index += 1;
          break;
        }
        codeLines.push(codeLine);
        index += 1;
      }

      const code = codeLines.join("\n");
      html.push(
        `<div class="md-code-block"><div class="md-code-bar"><span class="md-code-lang">${escapeHtml(
          (language || "code").toUpperCase()
        )}</span><button type="button" class="md-copy" data-copy="${escapeHtml(
          code
        )}">Copy</button></div><pre class="md-code"><code>${escapeHtml(
          code
        )}</code></pre></div>`
      );
      continue;
    }

    const spoiler = line.match(/^:::\s*(.*)$/);
    if (spoiler) {
      flushParagraph();
      const title = spoiler[1].trim() || "Spoiler";
      const inner: string[] = [];
      index += 1;
      while (index < lines.length && !/^:::\s*$/.test(lines[index])) {
        inner.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      html.push(
        `<details class="md-spoiler"><summary><span>${renderInline(
          title
        )}</span><span class="md-spoiler-chevron">▾</span></summary><div class="md-spoiler-body">${renderBlocks(
          inner.join("\n"),
          context
        )}</div></details>`
      );
      continue;
    }

    // Pipe table: header row followed by a separator row.
    if (line.includes("|") && index + 1 < lines.length) {
      const header = splitTableRow(line);
      const separator = lines[index + 1];
      const singleColumn = header.length === 1;
      const validShape =
        header.length >= 1 &&
        header.some((cell) => cell.trim().length > 0) &&
        isTableSeparator(separator, header.length) &&
        (!singleColumn ||
          (hasOuterPipes(line) && hasOuterPipes(separator)));

      if (validShape) {
        flushParagraph();
        index += 2;
        const rows: string[][] = [];
        while (
          index < lines.length &&
          lines[index].includes("|") &&
          lines[index].trim()
        ) {
          const cells = splitTableRow(lines[index]);
          rows.push(
            Array.from(
              { length: header.length },
              (_, column) => cells[column] ?? ""
            )
          );
          index += 1;
        }

        html.push(
          `<div class="md-table-wrap${
            singleColumn ? " md-table-wrap-single" : ""
          }"><table class="md-table${
            singleColumn ? " md-table-single" : ""
          }"><thead><tr>${header
            .map((cell) => `<th>${renderInline(cell)}</th>`)
            .join("")}</tr></thead><tbody>${rows
            .map(
              (row) =>
                `<tr>${row
                  .map((cell) => `<td>${renderInline(cell)}</td>`)
                  .join("")}</tr>`
            )
            .join("")}</tbody></table></div>`
        );
        continue;
      }
    }

    if (!line.trim()) {
      flushParagraph();
      index += 1;
      continue;
    }

    // Accept `# Title` as well as the more forgiving `#Title`.
    const heading = line.match(/^(#{1,6})\s*(.+)$/);
    if (heading) {
      flushParagraph();
      const level = heading[1].length;
      const headingText = heading[2].replace(/\s*#+\s*$/, "");
      if (headingText.trim()) {
        html.push(`<h${level}>${renderInline(headingText)}</h${level}>`);
        index += 1;
        continue;
      }
    }

    if (/^\s*---+\s*$/.test(line)) {
      flushParagraph();
      html.push('<hr class="md-divider" />');
      index += 1;
      continue;
    }

    const pointer = line.match(/^\s*>\s?(.*)$/);
    if (pointer) {
      flushParagraph();
      const quoteLines = [pointer[1]];
      index += 1;

      while (index < lines.length) {
        const next = lines[index].match(/^\s*>\s?(.*)$/);
        if (!next) break;
        quoteLines.push(next[1]);
        index += 1;
      }

      const callout = quoteLines[0].match(/^\[!(\w+)\]\s*(.*)$/i);
      if (callout) {
        const rawType = callout[1].toUpperCase();
        const type = CALLOUT_META[rawType] ? rawType : "NOTE";
        const meta = CALLOUT_META[type];
        const title = callout[2].trim();
        const bodyLines = quoteLines.slice(1);
        const body =
          bodyLines.length > 0
            ? renderBlocks(bodyLines.join("\n"), context)
            : "";

        html.push(
          `<div class="md-callout md-callout-${type.toLowerCase()}"><div class="md-callout-head"><span class="md-callout-badge">${meta.icon} ${type}</span>${
            title
              ? `<span class="md-callout-title">${renderInline(title)}</span>`
              : ""
          }</div>${
            body ? `<div class="md-callout-body">${body}</div>` : ""
          }</div>`
        );
      } else {
        html.push(
          `<blockquote class="md-pointer">${quoteLines
            .map((quoteLine) => renderInline(quoteLine))
            .join("<br />")}</blockquote>`
        );
      }
      continue;
    }

    const listItem = line.match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
    if (listItem) {
      flushParagraph();
      const items: { level: number; ordered: boolean; content: string }[] =
        [];

      while (index < lines.length) {
        const match = lines[index].match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
        if (!match) break;
        const indent = match[1].replace(/\t/g, "  ").length;
        items.push({
          level: Math.min(8, Math.floor(indent / 2)),
          ordered: /^\d+\./.test(match[2]),
          content: match[3],
        });
        index += 1;
      }

      let cursor = 0;
      while (cursor < items.length) {
        const rendered = renderListItems(
          items,
          cursor,
          items[cursor].level,
          context
        );
        html.push(rendered.html);
        cursor = rendered.next;
      }
      continue;
    }

    paragraph.push(line);
    index += 1;
  }

  flushParagraph();
  return html.join("\n");
}

export function renderMarkdown(source: string): string {
  return renderBlocks(source.replace(/\r\n/g, "\n"), { taskIndex: 0 });
}

/** Removes visual formatting tags for plain-text previews and flashcards. */
export function stripNoteFormatting(source: string): string {
  return source
    .replace(/\{(color|bg):#[0-9a-fA-F]{3,6}\}/g, "")
    .replace(/\{\/(color|bg)\}/g, "")
    .replace(/^:::\s*.*$/gm, "")
    .replace(/==([^=\n]+)==/g, "$1")
    .replace(/\+\+([^+\n]+)\+\+/g, "$1")
    .replace(/\^([^^\n]+)\^/g, "$1")
    .replace(/~~([^~\n]+)~~/g, "$1")
    .replace(/(^|[^~])~([^~\n]+)~(?!~)/g, "$1$2")
    .replace(/\[!(\w+)\]\s*/gi, "")
    .replace(/^\s*>\s?/gm, "")
    .trim();
}

// Bounded cache so unchanged notes are never re-parsed when a panel reopens.
const MARKDOWN_CACHE_LIMIT = 40;
const markdownCache = new Map<string, string>();

export function renderMarkdownCached(scope: string, source: string): string {
  const key = `${scope}\u0000${source}`;
  const cached = markdownCache.get(key);
  if (cached !== undefined) {
    markdownCache.delete(key);
    markdownCache.set(key, cached);
    return cached;
  }

  const html = renderMarkdown(source);
  markdownCache.set(key, html);
  if (markdownCache.size > MARKDOWN_CACHE_LIMIT) {
    const oldest = markdownCache.keys().next().value;
    if (oldest !== undefined) markdownCache.delete(oldest);
  }
  return html;
}
