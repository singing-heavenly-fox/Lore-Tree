// Backward-compatible shim. The canonical implementation lives in ./pdfExtractor.
// This module (and pdfjs-dist) is loaded lazily via dynamic import in GenerateModal,
// so the PDF parser stays out of the main bundle.
export { extractPdfText, type ExtractPdfOptions } from "./pdfExtractor";
