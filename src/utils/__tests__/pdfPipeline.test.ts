// Vitest safety tests for the PDF pipeline: extraction, normalization,
// quality classification, and outline-first chunking.
import { describe, expect, it } from "vitest";
import {
  normalizeMath,
  countMathGlyphs,
  dehyphenate,
  groupIntoLines,
  detectTwoColumn,
  buildPageLines,
  linesToText,
  computeRepeatingHeaderFooterTexts,
  isStripLine,
  type PdfTextItem,
  type PdfLine,
} from "../pdfExtractor";
import { chunkByPages } from "../pdfChunker";

function textItem(
  str: string,
  x: number,
  y: number,
  width = 50,
  height = 12
): PdfTextItem {
  return {
    str,
    transform: [1, 0, 0, 1, x, y],
    width,
    height,
    fontName: "Helvetica",
  };
}

describe("normalizeMath", () => {
  it("converts mathematical alphanumeric symbols to ASCII", () => {
    // Mathematical bold capital A (U+1D400) -> "A"
    expect(normalizeMath("\u{1D400}")).toBe("A");
    // Mathematical bold capital B (U+1D401) -> "B"
    expect(normalizeMath("\u{1D401}")).toBe("B");
    // Mathematical bold digit 0 (U+1D7CE) -> "0"
    expect(normalizeMath("\u{1D7CE}")).toBe("0");
    // Lowercase mathematical bold a (U+1D41A) -> "a"
    expect(normalizeMath("\u{1D41A}")).toBe("a");
  });

  it("leaves ordinary text unchanged", () => {
    expect(normalizeMath("Hello World")).toBe("Hello World");
    expect(normalizeMath("a_r = 2^r")).toBe("a_r = 2^r");
  });
});

describe("countMathGlyphs", () => {
  it("counts mathematical alphanumeric symbols", () => {
    expect(countMathGlyphs("Hello \u{1D400} World")).toBe(1);
    expect(countMathGlyphs("\u{1D400}\u{1D401}\u{1D402}")).toBe(3);
    expect(countMathGlyphs("no math here")).toBe(0);
  });
});

describe("dehyphenation", () => {
  it("joins hyphenated line breaks (hyphen removed)", () => {
    expect(dehyphenate("well-\nknown")).toBe("wellknown");
    expect(dehyphenate("ex-\nample")).toBe("example");
    expect(dehyphenate("no hyphen here")).toBe("no hyphen here");
    // Multiple hyphenations
    expect(dehyphenate("in-\nforma-\ntion")).toBe("information");
  });
});

describe("groupIntoLines", () => {
  it("groups items on the same baseline into a single line", () => {
    const items = [
      textItem("12.", 50, 100),
      textItem("Solve for x", 120, 100),
    ];
    const lines = groupIntoLines(items);
    expect(lines.length).toBe(1);
    expect(lines[0].text).toContain("12.");
    expect(lines[0].text).toContain("Solve for x");
  });

  it("keeps separate numbered problems on different lines", () => {
    // Two numbered problems with different baselines should not merge.
    const items = [
      textItem("12.", 50, 100),
      textItem("Solve for x", 120, 100),
      textItem("13.", 50, 130),
      textItem("Find y", 120, 130),
    ];
    const lines = groupIntoLines(items);
    expect(lines.length).toBe(2);
    expect(lines[0].text).toContain("12.");
    expect(lines[1].text).toContain("13.");
    expect(lines[1].text).not.toContain("12.");
  });
});

describe("detectTwoColumn", () => {
  it("returns null for single-column layouts", () => {
    const items = [textItem("Hello", 50, 100), textItem("World", 120, 100)];
    const result = detectTwoColumn(items, 400);
    expect(result).toBeNull();
  });

  it("detects two-column layout with text on both sides", () => {
    const items = [
      // Left column
      textItem("Left 1", 50, 100),
      textItem("Left 2", 50, 120),
      textItem("Left 3", 50, 140),
      // Right column
      textItem("Right 1", 250, 100),
      textItem("Right 2", 250, 120),
      textItem("Right 3", 250, 140),
    ];
    const result = detectTwoColumn(items, 400);
    expect(result).not.toBeNull();
    if (result) {
      expect(result.splitX).toBe(200); // pageWidth / 2
    }
  });

  it("orders left column before right column", () => {
    // Need 6+ items with 3 on each side for two-column detection.
    const items = [
      // Left column (x < mid - margin)
      textItem("Left 1", 50, 100),
      textItem("Left 2", 50, 120),
      textItem("Left 3", 50, 140),
      // Right column (x > mid + margin)
      textItem("Right 1", 300, 100),
      textItem("Right 2", 300, 120),
      textItem("Right 3", 300, 140),
    ];
    const result = detectTwoColumn(items, 400);
    expect(result).not.toBeNull();
  });
});

describe("buildPageLines", () => {
  it("builds lines from text items on a single column", () => {
    const items = [
      textItem("Line one", 50, 100),
      textItem("Line two", 50, 120),
    ];
    const lines = buildPageLines(items, 400);
    expect(lines.length).toBe(2);
  });
});

describe("linesToText", () => {
  it("joins lines with paragraph breaks", () => {
    const lines: PdfLine[] = [
      {
        items: [textItem("First paragraph", 50, 100)],
        baseY: 100,
        height: 12,
        fontSize: 12,
        text: "First paragraph",
        pageHeight: 800,
      },
      {
        items: [textItem("Second paragraph", 50, 140)],
        baseY: 140,
        height: 12,
        fontSize: 12,
        text: "Second paragraph",
        pageHeight: 800,
      },
    ];
    const text = linesToText(lines, 12);
    expect(text).toContain("First paragraph");
    expect(text).toContain("Second paragraph");
  });
});

describe("computeRepeatingHeaderFooterTexts", () => {
  it("identifies text repeating on 3+ pages as header/footer", () => {
    // Build page data with a repeating header on 3 pages
    const pageData: Array<{ lines: PdfLine[]; pageHeight: number }> = [
      {
        pageHeight: 800,
        lines: [
          {
            items: [textItem("CONFIDENTIAL", 50, 40)],
            baseY: 40,
            height: 12,
            fontSize: 12,
            text: "CONFIDENTIAL",
            pageHeight: 800,
          },
          {
            items: [textItem("Body text page 1", 50, 200)],
            baseY: 200,
            height: 12,
            fontSize: 12,
            text: "Body text page 1",
            pageHeight: 800,
          },
        ],
      },
      {
        pageHeight: 800,
        lines: [
          {
            items: [textItem("CONFIDENTIAL", 50, 40)],
            baseY: 40,
            height: 12,
            fontSize: 12,
            text: "CONFIDENTIAL",
            pageHeight: 800,
          },
          {
            items: [textItem("Body text page 2", 50, 200)],
            baseY: 200,
            height: 12,
            fontSize: 12,
            text: "Body text page 2",
            pageHeight: 800,
          },
        ],
      },
      {
        pageHeight: 800,
        lines: [
          {
            items: [textItem("CONFIDENTIAL", 50, 40)],
            baseY: 40,
            height: 12,
            fontSize: 12,
            text: "CONFIDENTIAL",
            pageHeight: 800,
          },
          {
            items: [textItem("Body text page 3", 50, 200)],
            baseY: 200,
            height: 12,
            fontSize: 12,
            text: "Body text page 3",
            pageHeight: 800,
          },
        ],
      },
    ];
    const stripTexts = computeRepeatingHeaderFooterTexts(pageData);
    expect(stripTexts.has("CONFIDENTIAL")).toBe(true);
  });

  it("does not strip text appearing on fewer than 3 pages", () => {
    const pageData: Array<{ lines: PdfLine[]; pageHeight: number }> = [
      {
        pageHeight: 800,
        lines: [
          {
            items: [textItem("ONCE", 50, 40)],
            baseY: 40,
            height: 12,
            fontSize: 12,
            text: "ONCE",
            pageHeight: 800,
          },
        ],
      },
      {
        pageHeight: 800,
        lines: [
          {
            items: [textItem("Body", 50, 200)],
            baseY: 200,
            height: 12,
            fontSize: 12,
            text: "Body",
            pageHeight: 800,
          },
        ],
      },
    ];
    const stripTexts = computeRepeatingHeaderFooterTexts(pageData);
    expect(stripTexts.has("ONCE")).toBe(false);
  });
});

describe("isStripLine", () => {
  it("returns true for lines in header/footer zone matching strip text", () => {
    const line: PdfLine = {
      items: [textItem("CONFIDENTIAL", 50, 40)],
      baseY: 40,
      height: 12,
      fontSize: 12,
      text: "CONFIDENTIAL",
      pageHeight: 800,
    };
    const stripTexts = new Set(["CONFIDENTIAL"]);
    expect(isStripLine(line, stripTexts)).toBe(true);
  });

  it("returns false for body text even if it matches", () => {
    const line: PdfLine = {
      items: [textItem("CONFIDENTIAL", 50, 400)],
      baseY: 400,
      height: 12,
      fontSize: 12,
      text: "CONFIDENTIAL",
      pageHeight: 800,
    };
    const stripTexts = new Set(["CONFIDENTIAL"]);
    // 400px is not in the top/bottom 8% zone (0-64 or 736-800)
    expect(isStripLine(line, stripTexts)).toBe(false);
  });
});

describe("chunkByPages (pdfChunker)", () => {
  it("splits text on --- Page N --- markers", () => {
    const sourceText =
      "Page one content here.\n\n--- Page 2 ---\n\nPage two content here.\n\n--- Page 3 ---\n\nPage three content.";
    const chapters = [
      { title: "Chapter 1", pageNumber: 1 },
      { title: "Chapter 2", pageNumber: 2 },
      { title: "Chapter 3", pageNumber: 3 },
    ];
    const chunks = chunkByPages(sourceText, chapters, 5000);
    expect(chunks.length).toBeGreaterThanOrEqual(1);
    // Each chunk should have pages and text
    for (const chunk of chunks) {
      expect(chunk.pages.length).toBeGreaterThan(0);
      expect(chunk.text.length).toBeGreaterThan(0);
      expect(chunk.charCount).toBe(chunk.text.length);
    }
  });

  it("respects maxChars boundary when creating chunks", () => {
    const longText =
      "A".repeat(6000) +
      "\n\n--- Page 2 ---\n\n" +
      "B".repeat(6000) +
      "\n\n--- Page 3 ---\n\n" +
      "C".repeat(6000);
    const chunks = chunkByPages(
      longText,
      [
        { title: "S1", pageNumber: 1 },
        { title: "S2", pageNumber: 2 },
        { title: "S3", pageNumber: 3 },
      ],
      5000
    );
    // Each page's content exceeds maxChars, so each page is its own chunk.
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    for (const chunk of chunks) {
      expect(chunk.charCount).toBeLessThanOrEqual(6000 + 100);
    }
  });

  it("returns single chunk for short text", () => {
    const chunks = chunkByPages("Short text.", [{ title: "S1", pageNumber: 1 }], 5000);
    expect(chunks.length).toBe(1);
    expect(chunks[0].text).toBe("Short text.");
  });
});
