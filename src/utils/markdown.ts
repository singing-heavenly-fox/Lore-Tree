// Tiny, dependency-free, XSS-safe Markdown renderer for study notes
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderInline(raw: string): string {
  const codeTokens: string[] = [];

  let text = raw.replace(/`([^`]+)`/g, (_match, code: string) => {
    const token = `\uE000CODE${codeTokens.length}\uE001`;
    codeTokens.push(`<code>${escapeHtml(code)}</code>`);
    return token;
  });

  text = escapeHtml(text);
  text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/__([^_]+)__/g, "<strong>$1</strong>");
  text = text.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, "$1<em>$2</em>");
  text = text.replace(/(^|[^_])_([^_]+)_(?!_)/g, "$1<em>$2</em>");

  return text.replace(
    /\uE000CODE(\d+)\uE001/g,
    (_match, index: string) => codeTokens[Number(index)] ?? ""
  );
}

export function hasUnclosedCodeFence(source: string): boolean {
  let inCode = false;

  for (const line of source.replace(/\r\n/g, "\n").split("\n")) {
    if (!inCode) {
      if (/^\s*```/.test(line)) inCode = true;
    } else if (/```\s*$/.test(line)) {
      inCode = false;
    }
  }

  return inCode;
}

export function renderMarkdown(source: string): string {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const html: string[] = [];
  let index = 0;
  let listOpen = false;
  let paragraph: string[] = [];

  const closeList = () => {
    if (!listOpen) return;
    html.push("</ul>");
    listOpen = false;
  };

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    html.push(
      `<p>${paragraph.map((line) => renderInline(line)).join("<br />")}</p>`
    );
    paragraph = [];
  };

  while (index < lines.length) {
    const line = lines[index];

    const fence = line.match(/^\s*```(\S*)\s*$/);
    if (fence) {
      flushParagraph();
      closeList();

      const language = (fence[1] ?? "").replace(/[^a-z0-9_-]/gi, "");
      const codeLines: string[] = [];
      index += 1;

      while (index < lines.length) {
        const codeLine = lines[index];
        // Close even when the user types ``` at the end of a code line.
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

      html.push(
        `<pre class="md-code"${
          language ? ` data-language="${escapeHtml(language)}"` : ""
        }><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`
      );
      continue;
    }

    if (!line.trim()) {
      flushParagraph();
      closeList();
      index += 1;
      continue;
    }

    // Accept `# Title` as well as the more forgiving `#Title`.
    const heading = line.match(/^(#{1,6})\s*(.+)$/);
    if (heading) {
      flushParagraph();
      closeList();
      const level = heading[1].length;
      const headingText = heading[2].replace(/\s*#+\s*$/, "");
      if (headingText.trim()) {
        html.push(`<h${level}>${renderInline(headingText)}</h${level}>`);
        index += 1;
        continue;
      }
    }

    const pointer = line.match(/^\s*>\s?(.*)$/);
    if (pointer) {
      flushParagraph();
      closeList();
      const pointerLines = [pointer[1]];
      index += 1;

      while (index < lines.length) {
        const next = lines[index].match(/^\s*>\s?(.*)$/);
        if (!next) break;
        pointerLines.push(next[1]);
        index += 1;
      }

      html.push(
        `<blockquote class="md-pointer">${pointerLines
          .map((pointerLine) => renderInline(pointerLine))
          .join("<br />")}</blockquote>`
      );
      continue;
    }

    const listItem = line.match(/^\s*[-*+]\s+(.*)$/);
    if (listItem) {
      flushParagraph();
      if (!listOpen) {
        html.push("<ul>");
        listOpen = true;
      }
      html.push(`<li>${renderInline(listItem[1])}</li>`);
      index += 1;
      continue;
    }

    closeList();
    paragraph.push(line);
    index += 1;
  }

  flushParagraph();
  closeList();

  return html.join("\n");
}
