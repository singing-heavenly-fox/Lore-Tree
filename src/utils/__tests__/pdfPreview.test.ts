import { afterEach, describe, expect, it, vi } from "vitest";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import {
  PDF_PREVIEW_MAX_SCALE,
  PDF_PREVIEW_MIN_SCALE,
  computeEndPageRange,
  computeFitWidthScale,
  computeStartPageRange,
  createManagedBlobRegistry,
  stepPdfZoom,
} from "../pdfPreviewHelpers";

function buildMathHomeworkPdfBytes(): Uint8Array {
  const pages = [
    [
      "Calculus & Linear Algebra - Homework 4",
      "Page 1: Limits and Continuity",
      "Problem 1. Evaluate lim (x -> 2) (x^2 - 4) / (x - 2) = 4.",
    ],
    [
      "Page 2: Derivatives & Chain Rule",
      "Problem 2. Differentiate f(x) = sin(3x^2 + 1).",
    ],
    [
      "Page 3: Integration Techniques",
      "Problem 3. Compute integral from 0 to 1 of x * e^(x^2) dx.",
    ],
    [
      "Page 4: Eigenvalues & Matrix Rank",
      "Problem 4. Verify det(A - lambda I) = 0 gives lambda = 5, 2.",
    ],
  ];

  const objects: string[] = [];
  objects.push("1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj");
  const pageRefs = pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ");
  objects.push(
    `2 0 obj << /Type /Pages /Kids [${pageRefs}] /Count ${pages.length} >> endobj`
  );
  objects.push(
    "3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj"
  );

  pages.forEach((lines, i) => {
    const pageObj = 4 + i * 2;
    const contentObj = 5 + i * 2;
    const esc = (s: string) => s.replace(/[()\\]/g, "\\$&");
    let stream = `BT /F1 16 Tf 50 740 Td (${esc(lines[0])}) Tj `;
    for (let j = 1; j < lines.length; j += 1) {
      stream += `/F1 12 Tf 0 -30 Td (${esc(lines[j])}) Tj `;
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
  return new Uint8Array(Buffer.from(pdf, "utf8"));
}

describe("pdfPreviewHelpers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("computes Set as Start Page and Set as End Page ranges accurately", () => {
    expect(computeStartPageRange(4, 25, 25)).toEqual({ from: 4, to: 25 });
    expect(computeStartPageRange(20, 15, 25)).toEqual({ from: 20, to: 25 });
    expect(computeEndPageRange(12, 4, 25)).toEqual({ from: 4, to: 12 });
    expect(computeEndPageRange(3, 10, 25)).toEqual({ from: 1, to: 3 });
  });

  it("scales Fit Width cleanly for desktop and mobile viewports", () => {
    const desktopScale = computeFitWidthScale(860, 612);
    const mobileScale = computeFitWidthScale(374, 612);
    expect(desktopScale).toBeGreaterThan(1.2);
    expect(mobileScale).toBeCloseTo((374 - 32) / 612, 3);
    expect(mobileScale).toBeGreaterThanOrEqual(0.4);
  });

  it("steps zoom within allowed min/max bounds", () => {
    expect(stepPdfZoom(1.0, "in")).toBe(1.25);
    expect(stepPdfZoom(1.0, "out")).toBe(0.75);
    expect(stepPdfZoom(PDF_PREVIEW_MAX_SCALE, "in")).toBe(
      PDF_PREVIEW_MAX_SCALE
    );
    expect(stepPdfZoom(PDF_PREVIEW_MIN_SCALE, "out")).toBe(
      PDF_PREVIEW_MIN_SCALE
    );
  });

  it("creates and revokes object URLs without leaks on replacement or unmount", () => {
    let counter = 0;
    const createSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockImplementation(() => `blob:mock-${++counter}`);
    const revokeSpy = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});

    const registry = createManagedBlobRegistry();
    const blob = new Blob(["%PDF-1.4"], { type: "application/pdf" });

    const firstUrl = registry.create(blob);
    expect(firstUrl).toBe("blob:mock-1");
    expect(registry.getCurrent()).toBe("blob:mock-1");
    expect(revokeSpy).not.toHaveBeenCalled();

    const secondUrl = registry.create(blob);
    expect(secondUrl).toBe("blob:mock-2");
    expect(revokeSpy).toHaveBeenCalledTimes(1);
    expect(revokeSpy).toHaveBeenCalledWith("blob:mock-1");

    registry.revoke();
    registry.revoke();
    expect(createSpy).toHaveBeenCalledTimes(2);
    expect(revokeSpy).toHaveBeenCalledTimes(2);
    expect(revokeSpy).toHaveBeenNthCalledWith(2, "blob:mock-2");
    expect(registry.getCurrent()).toBeNull();
  });
});

describe("PdfPreviewModal math PDF compatibility", () => {
  it("parses multi-page math homework PDF pages cleanly with pdfjs-dist", async () => {
    const bytes = buildMathHomeworkPdfBytes();
    const loadingTask = pdfjs.getDocument({ data: bytes, verbosity: 0 });
    const doc = await loadingTask.promise;
    try {
      expect(doc.numPages).toBe(4);
      const page1 = await doc.getPage(1);
      const textContent1 = await page1.getTextContent();
      const text1 = textContent1.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ");
      expect(text1).toContain("Calculus & Linear Algebra");
      expect(text1).toContain("Problem 1");
      page1.cleanup();

      const page4 = await doc.getPage(4);
      const textContent4 = await page4.getTextContent();
      const text4 = textContent4.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ");
      expect(text4).toContain("Eigenvalues");
      expect(text4).toContain("det(A - lambda I) = 0");
      page4.cleanup();
    } finally {
      await loadingTask.destroy();
    }
  });
});
