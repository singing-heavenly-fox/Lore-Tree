// Client-side PDF page rendering for vision/multimodal AI ingestion.
//
// NOTE ON BUNDLE SIZE: pdfjs-dist is imported lazily inside renderPagesToImages
// (dynamic import), so the renderer stays out of the main bundle. The 500 KB
// main-bundle budget is preserved.
import type { PdfRenderOptions } from "./pdfVisionTypes";

const RENDER_SCALE = 1.25; // crisp readable scale for vision models
const JPEG_QUALITY = 0.78; // compressed JPEG to keep prompt token cost down
const MAX_VISION_PAGES = 12; // cap for image-based vision fallback

interface PdfPageImage {
  pageNumber: number;
  dataUrl: string; // data:image/jpeg;base64,...
  width: number;
  height: number;
}

let pdfjsModule: typeof import("pdfjs-dist") | null = null;

async function ensurePdfjsLoaded(): Promise<typeof import("pdfjs-dist")> {
  if (pdfjsModule) return pdfjsModule;
  const pdfjs = await import("pdfjs-dist");
  const { default: workerUrl } = await import(
    "pdfjs-dist/build/pdf.worker.min.mjs?url"
  );
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  pdfjsModule = pdfjs;
  return pdfjs;
}

/**
 * Render selected PDF pages to compressed JPEG data URLs for vision models.
 * Only the requested page numbers are rendered; pages are capped at
 * MAX_VISION_PAGES to keep the multimodal prompt within limits.
 */
export async function renderPdfPagesToImages(
  file: File,
  pageNumbers: number[],
  options: PdfRenderOptions = {}
): Promise<PdfPageImage[]> {
  const { onProgress, maxPages = MAX_VISION_PAGES } = options;
  const pagesToRender = pageNumbers.slice(0, maxPages);
  const data = new Uint8Array(await file.arrayBuffer());

  const pdfjs = await ensurePdfjsLoaded();
  const loadingTask = pdfjs.getDocument({ data });

  try {
    const pdf = await loadingTask.promise;
    const images: PdfPageImage[] = [];

    for (let i = 0; i < pagesToRender.length; i += 1) {
      const pageNumber = pagesToRender[i];
      if (onProgress) onProgress(i + 1, pagesToRender.length);
      const page = await pdf.getPage(pageNumber);
      try {
        const viewport = page.getViewport({ scale: RENDER_SCALE });
        const canvas = new OffscreenCanvas(viewport.width, viewport.height);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          throw new Error("OffscreenCanvas 2D context is not available.");
        }

        await page.render({
          canvas: null,
          canvasContext: ctx as unknown as CanvasRenderingContext2D,
          viewport,
        }).promise;

        const blob = await canvas.convertToBlob({
          type: "image/jpeg",
          quality: JPEG_QUALITY,
        });
        const dataUrl = await blobToDataUrl(blob);

        images.push({
          pageNumber,
          dataUrl,
          width: viewport.width,
          height: viewport.height,
        });
      } finally {
        page.cleanup();
      }
    }

    return images;
  } finally {
    await loadingTask.destroy();
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * Estimate whether a PDF file is small enough to send inline as base64
 * to Gemini (native PDF mode). Limit: 18 MB.
 */
export function isPdfSmallEnoughForInline(file: File): boolean {
  return file.size <= 18 * 1024 * 1024;
}
