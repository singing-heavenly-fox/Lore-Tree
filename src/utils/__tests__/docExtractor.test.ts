import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("pdfjs-dist", async () => {
  return await import("pdfjs-dist/legacy/build/pdf.mjs");
});

vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", async () => {
  const { pathToFileURL } = await import("node:url");
  const p = await import("node:path");
  return {
    default: pathToFileURL(
      p.resolve(
        process.cwd(),
        "node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs"
      )
    ).href,
  };
});

import {
  detectSourceDocKind,
  extractDocxDocument,
  extractSourceDocument,
  htmlToCleanMarkdown,
  sanitizeDocxHtml,
  splitTextIntoSections,
} from "../docExtractor";
import {
  buildCombinedSourceText,
  computeCombinedQueueSummary,
  getProviderLimitWarning,
  moveAttachedItem,
  removeAttachedItem,
  type AttachedSourceItem,
} from "../sourceQueue";

function loadMammothFixture(fileName: string): File {
  const filePath = path.resolve(
    process.cwd(),
    "node_modules/mammoth/test/test-data",
    fileName
  );
  const buffer = readFileSync(filePath);
  return new File([buffer], fileName, {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}

function buildSimplePdfFile(name: string, pagesText: string[][]): File {
  const objects: string[] = [];
  objects.push("1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj");
  const pageRefs = pagesText.map((_, i) => `${4 + i * 2} 0 R`).join(" ");
  objects.push(
    `2 0 obj << /Type /Pages /Kids [${pageRefs}] /Count ${pagesText.length} >> endobj`
  );
  objects.push(
    "3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj"
  );

  pagesText.forEach((lines, i) => {
    const pageObj = 4 + i * 2;
    const contentObj = 5 + i * 2;
    const esc = (s: string) => s.replace(/[()\\]/g, "\\$&");
    let stream = `BT /F1 14 Tf 50 740 Td (${esc(lines[0])}) Tj `;
    for (let j = 1; j < lines.length; j += 1) {
      stream += `/F1 12 Tf 0 -24 Td (${esc(lines[j])}) Tj `;
    }
    stream += "ET";
    objects.push(
      `${pageObj} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObj} 0 R >> endobj`
    );
    objects.push(
      `${contentObj} 0 obj << /Length ${Buffer.byteLength(stream, "utf8")} >> stream\n${stream}\nendstream endobj`
    );
  });

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += `${obj}\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return new File([Buffer.from(pdf, "utf8")], name, { type: "application/pdf" });
}

describe("htmlToCleanMarkdown & sanitizeDocxHtml", () => {
  it("converts headings, nested lists, bold emphasis, and tables to clean Markdown", () => {
    const html = `
      <h1>Module 1: Linear Algebra</h1>
      <h2>Core Concepts</h2>
      <p>Understand <strong>eigenvalues</strong> and <em>eigenvectors</em>.</p>
      <ul>
        <li>Matrix operations
          <ol>
            <li>Dot product</li>
            <li>Cross product</li>
          </ol>
        </li>
        <li>Determinants</li>
      </ul>
      <table>
        <thead><tr><th>Topic</th><th>Complexity</th></tr></thead>
        <tbody><tr><td>Gaussian Elimination</td><td>O(n^3)</td></tr></tbody>
      </table>
    `;

    const md = htmlToCleanMarkdown(html);
    expect(md).toContain("# Module 1: Linear Algebra");
    expect(md).toContain("## Core Concepts");
    expect(md).toContain("Understand **eigenvalues** and *eigenvectors*.");
    expect(md).toContain("- Matrix operations");
    expect(md).toContain("  1. Dot product");
    expect(md).toContain("  2. Cross product");
    expect(md).toContain("- Determinants");
    expect(md).toContain("| Topic | Complexity |");
    expect(md).toContain("| --- | --- |");
    expect(md).toContain("| Gaussian Elimination | O(n^3) |");
  });

  it("strips dangerous scripts and javascript links from previewHtml", () => {
    const dirty = `
      <h2>Safe Heading</h2>
      <script>alert(1)</script>
      <p onclick="evil()">Text <a href="javascript:alert(1)">bad</a> <a href="https://example.com">good</a></p>
    `;
    const safe = sanitizeDocxHtml(dirty);
    expect(safe).toContain("<h2>Safe Heading</h2>");
    expect(safe).not.toContain("<script>");
    expect(safe).not.toContain("onclick");
    expect(safe).not.toContain("javascript:");
    expect(safe).toContain('href="https://example.com"');
  });
});

describe("extractDocxDocument & extractSourceDocument", () => {
  it("extracts real .docx fixtures with lists and tables via lazy mammoth", async () => {
    const listDoc = await extractDocxDocument(
      loadMammothFixture("simple-list.docx")
    );
    expect(listDoc.kind).toBe("docx");
    expect(listDoc.pageCount).toBeGreaterThanOrEqual(1);
    expect(listDoc.markdown).toContain("- ");
    expect(listDoc.previewHtml).toContain("<ul>");

    const tableDoc = await extractDocxDocument(
      loadMammothFixture("tables.docx")
    );
    expect(tableDoc.kind).toBe("docx");
    expect(tableDoc.markdown).toContain("| ");
    expect(tableDoc.previewHtml).toContain("<table>");
  });

  it("extracts .md and .txt files and rejects legacy .doc files clearly", async () => {
    const mdFile = new File(
      ["# Chapter 1\nIntro\n\n## Chapter 2\nDetails"],
      "syllabus.md",
      { type: "text/markdown" }
    );
    const mdDoc = await extractSourceDocument(mdFile);
    expect(mdDoc.kind).toBe("md");
    expect(mdDoc.outline.map((entry) => entry.title)).toEqual([
      "Chapter 1",
      "Chapter 2",
    ]);

    const txtFile = new File(["Line 1\nLine 2"], "notes.txt", {
      type: "text/plain",
    });
    const txtDoc = await extractSourceDocument(txtFile);
    expect(txtDoc.kind).toBe("txt");
    expect(txtDoc.markdown).toBe("Line 1\nLine 2");

    const legacyDoc = new File(["binary"], "old.doc", {
      type: "application/msword",
    });
    expect(detectSourceDocKind(legacyDoc)).toBeNull();
    await expect(extractSourceDocument(legacyDoc)).rejects.toThrow(/\.docx/i);
  });

  it("splits markdown sections cleanly by headings", () => {
    const result = splitTextIntoSections(
      "# Unit 1\nAlpha\n\n## Unit 2\nBeta",
      true
    );
    expect(result.pages).toHaveLength(2);
    expect(result.outline).toEqual([
      { title: "Unit 1", pageNumber: 1 },
      { title: "Unit 2", pageNumber: 2 },
    ]);
  });
});

describe("Multi-file PDF + Word upload queue", () => {
  it("supports 2 PDFs + 1 .docx simultaneously, reordering, summary counts, and removal", async () => {
    const pdf1 = buildSimplePdfFile("Module1.pdf", [
      ["Module 1 Page 1", "Relational algebra basics"],
      ["Module 1 Page 2", "Selection and projection"],
    ]);
    const pdf2 = buildSimplePdfFile("Module2.pdf", [
      ["Module 2 Page 1", "B-Tree indexing and query plans"],
    ]);
    const docx = loadMammothFixture("tables.docx");

    const [doc1, doc2, doc3] = await Promise.all([
      extractSourceDocument(pdf1),
      extractSourceDocument(pdf2),
      extractSourceDocument(docx),
    ]);

    let queue: AttachedSourceItem[] = [
      {
        id: "item-1",
        file: pdf1,
        document: doc1,
        selectedPages: new Set([1, 2]),
      },
      {
        id: "item-2",
        file: pdf2,
        document: doc2,
        selectedPages: new Set([1]),
      },
      {
        id: "item-3",
        file: docx,
        document: doc3,
        selectedPages: new Set(doc3.pages.map((p) => p.pageNumber)),
      },
    ];

    const summary = computeCombinedQueueSummary(queue);
    expect(summary.fileCount).toBe(3);
    expect(summary.pdfCount).toBe(2);
    expect(summary.totalUnitsCount).toBe(3 + doc3.pageCount);
    expect(summary.unitLabel).toBe("pages");
    expect(summary.totalEstimatedTokens).toBeGreaterThan(0);

    // Reorder: move LectureNotes/tables.docx (index 2) up to index 1
    queue = moveAttachedItem(queue, 2, "up");
    expect(queue.map((q) => q.file.name)).toEqual([
      "Module1.pdf",
      "tables.docx",
      "Module2.pdf",
    ]);

    const combined = buildCombinedSourceText(queue);
    expect(combined).toContain("=== SOURCE 1: Module1.pdf (Pages 1-2) ===");
    expect(combined).toContain("=== SOURCE 2: tables.docx ===");
    expect(combined).toContain("=== SOURCE 3: Module2.pdf (Pages 1) ===");
    expect(combined.indexOf("SOURCE 2")).toBeLessThan(
      combined.indexOf("SOURCE 3")
    );

    // Provider limit warnings trigger appropriately when tokens exceed limit
    expect(
      getProviderLimitWarning(
        { ...summary, totalEstimatedTokens: 20_000 },
        "groq",
        false
      )
    ).toContain("GROQ");
    expect(
      getProviderLimitWarning(
        { ...summary, totalEstimatedTokens: 20_000 },
        "gemini",
        false
      )
    ).toBeNull();

    // Remove item
    queue = removeAttachedItem(queue, "item-2");
    expect(queue.map((q) => q.id)).toEqual(["item-1", "item-3"]);
  });
});
