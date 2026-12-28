// Shared types for PDF vision/multimodal rendering.
export interface PdfRenderOptions {
  /** Callback invoked after each page renders: (currentPage, totalPages). */
  onProgress?: (currentPage: number, totalPages: number) => void;
  /** Maximum number of pages to render (default 12). */
  maxPages?: number;
}

export interface PdfPageImage {
  pageNumber: number;
  dataUrl: string; // data:image/jpeg;base64,...
  width: number;
  height: number;
}
