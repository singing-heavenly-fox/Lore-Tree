// Dedicated full-document viewer modal for PDFs (lazy pdfjs-dist canvas
// rendering + native fallback + page-range picking) and Word/Markdown/Text
// documents (Preview Doc formatted sheet + Extracted Text tab).
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Loader2,
  Maximize2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { SourceDocKind } from "../utils/docExtractor";
import { renderMarkdownCached } from "../utils/markdown";
import {
  PDF_PREVIEW_MAX_SCALE,
  PDF_PREVIEW_MIN_SCALE,
  computeEndPageRange,
  computeFitWidthScale,
  computeStartPageRange,
  createManagedBlobRegistry,
  stepPdfZoom,
} from "../utils/pdfPreviewHelpers";

export interface ExtractedPreviewPage {
  pageNumber: number;
  text: string;
  charCount: number;
}

export interface PdfPreviewModalProps {
  file: File;
  kind?: SourceDocKind;
  totalPages: number;
  pages: ExtractedPreviewPage[];
  markdown?: string;
  previewHtml?: string;
  rangeFrom: number | null;
  rangeTo: number | null;
  onSetRange?: (from: number, to: number) => void;
  onOpenInNewTab?: () => void;
  onClose: () => void;
}

let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | null = null;

async function loadPdfJs(): Promise<typeof import("pdfjs-dist")> {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const [pdfjs, workerModule] = await Promise.all([
        import("pdfjs-dist"),
        import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
      ]);
      pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default;
      return pdfjs;
    })();
  }
  return pdfjsPromise;
}

export default function PdfPreviewModal({
  file,
  kind = "pdf",
  totalPages,
  pages,
  markdown,
  previewHtml,
  rangeFrom,
  rangeTo,
  onSetRange,
  onOpenInNewTab,
  onClose,
}: PdfPreviewModalProps) {
  const isPdf = kind === "pdf";
  const safeTotal = Math.max(1, totalPages);
  const initialPage =
    rangeFrom && rangeFrom >= 1 && rangeFrom <= safeTotal ? rangeFrom : 1;

  const [activeTab, setActiveTab] = useState<"pdf" | "doc" | "text">(
    isPdf ? "pdf" : "doc",
  );
  const [currentPage, setCurrentPage] = useState<number>(initialPage);
  const [pageInput, setPageInput] = useState<string>(String(initialPage));
  const [zoomMode, setZoomMode] = useState<"fit" | "manual">("fit");
  const [manualScale, setManualScale] = useState<number>(1);
  const [renderedScale, setRenderedScale] = useState<number>(1);
  const [containerWidth, setContainerWidth] = useState<number>(0);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [docLoading, setDocLoading] = useState<boolean>(isPdf);
  const [pageRendering, setPageRendering] = useState<boolean>(false);
  const [useNativeFallback, setUseNativeFallback] = useState<boolean>(false);
  const [fallbackBlobUrl, setFallbackBlobUrl] = useState<string | null>(null);

  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);
  const fallbackBlobRef = useRef(createManagedBlobRegistry());

  const goToPage = (page: number) => {
    const clamped = Math.max(1, Math.min(safeTotal, Math.floor(page)));
    setCurrentPage(clamped);
    setPageInput(String(clamped));
  };

  // Ensure any fallback object URL is revoked when file changes or modal unmounts.
  useEffect(() => {
    const registry = fallbackBlobRef.current;
    return () => {
      registry.revoke();
    };
  }, [file]);

  // Load the PDF document lazily when previewing a PDF.
  useEffect(() => {
    if (!isPdf) return;
    let cancelled = false;
    let activeTask: { destroy: () => Promise<void> } | null = null;
    const registry = fallbackBlobRef.current;

    queueMicrotask(async () => {
      if (cancelled) return;
      setDocLoading(true);
      setUseNativeFallback(false);
      setPdfDoc(null);

      try {
        const [pdfjs, buffer] = await Promise.all([
          loadPdfJs(),
          file.arrayBuffer(),
        ]);
        if (cancelled) return;

        const loadingTask = pdfjs.getDocument({
          data: new Uint8Array(buffer),
        });
        activeTask = loadingTask;
        const doc = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy();
          return;
        }
        setPdfDoc(doc);
        setDocLoading(false);
      } catch {
        if (!cancelled) {
          const url = registry.getCurrent() ?? registry.create(file);
          setFallbackBlobUrl(url);
          setDocLoading(false);
          setUseNativeFallback(true);
        }
      }
    });

    return () => {
      cancelled = true;
      if (activeTask) {
        void activeTask.destroy();
      }
    };
  }, [file, isPdf]);

  // Measure the PDF viewport width for Fit Width scaling.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || !isPdf || activeTab !== "pdf" || useNativeFallback) return;

    const updateWidth = () => {
      const next = el.clientWidth;
      if (next > 0) {
        setContainerWidth((prev) => (Math.abs(prev - next) >= 4 ? next : prev));
      }
    };

    updateWidth();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeTab, isPdf, useNativeFallback]);

  // Render the active PDF page onto the canvas at HiDPI sharpness.
  useEffect(() => {
    if (!isPdf || !pdfDoc || activeTab !== "pdf" || useNativeFallback) return;
    let cancelled = false;

    const triggerFallback = () => {
      const registry = fallbackBlobRef.current;
      const url = registry.getCurrent() ?? registry.create(file);
      setFallbackBlobUrl(url);
      setUseNativeFallback(true);
    };

    const renderPage = async () => {
      setPageRendering(true);
      try {
        const page = await pdfDoc.getPage(currentPage);
        if (cancelled) {
          page.cleanup();
          return;
        }

        try {
          const baseViewport = page.getViewport({ scale: 1 });
          const measuredWidth =
            containerWidth || viewportRef.current?.clientWidth || 720;
          const scale =
            zoomMode === "fit"
              ? computeFitWidthScale(measuredWidth, baseViewport.width)
              : manualScale;

          if (!cancelled) {
            setRenderedScale(scale);
          }

          const canvas = canvasRef.current;
          if (!canvas || cancelled) return;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            triggerFallback();
            return;
          }

          const outputScale = Math.min(window.devicePixelRatio || 1, 2);
          const viewport = page.getViewport({ scale });

          canvas.width = Math.max(1, Math.floor(viewport.width * outputScale));
          canvas.height = Math.max(
            1,
            Math.floor(viewport.height * outputScale),
          );
          canvas.style.width = `${Math.floor(viewport.width)}px`;
          canvas.style.height = `${Math.floor(viewport.height)}px`;
          ctx.setTransform(outputScale, 0, 0, outputScale, 0, 0);

          renderTaskRef.current?.cancel();
          const renderTask = page.render({
            canvas,
            canvasContext: ctx,
            viewport,
            background: "white",
          });
          renderTaskRef.current = renderTask;
          await renderTask.promise;
        } finally {
          page.cleanup();
        }
      } catch (err) {
        if (
          !cancelled &&
          !(err instanceof Error && err.name === "RenderingCancelledException")
        ) {
          triggerFallback();
        }
      } finally {
        if (!cancelled) setPageRendering(false);
      }
    };

    queueMicrotask(() => {
      if (!cancelled) void renderPage();
    });

    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
    };
  }, [
    isPdf,
    file,
    pdfDoc,
    currentPage,
    zoomMode,
    manualScale,
    containerWidth,
    activeTab,
    useNativeFallback,
  ]);

  // Keyboard shortcuts: Escape closes only this modal; arrows step pages.
  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
        return;
      }
      if (!isPdf || activeTab !== "pdf") return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === "ArrowLeft") {
        setCurrentPage((prev) => {
          const next = Math.max(1, prev - 1);
          setPageInput(String(next));
          return next;
        });
      } else if (event.key === "ArrowRight") {
        setCurrentPage((prev) => {
          const next = Math.min(safeTotal, prev + 1);
          setPageInput(String(next));
          return next;
        });
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [activeTab, isPdf, onClose, safeTotal]);

  const handleZoomOut = () => {
    const base = zoomMode === "fit" ? renderedScale : manualScale;
    setZoomMode("manual");
    setManualScale(stepPdfZoom(base, "out"));
  };

  const handleZoomIn = () => {
    const base = zoomMode === "fit" ? renderedScale : manualScale;
    setZoomMode("manual");
    setManualScale(stepPdfZoom(base, "in"));
  };

  const handleFitWidth = () => {
    setZoomMode("fit");
  };

  const commitPageInput = () => {
    const parsed = Number(pageInput);
    if (Number.isFinite(parsed) && parsed >= 1) {
      goToPage(parsed);
    } else {
      setPageInput(String(currentPage));
    }
  };

  const handlePageInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commitPageInput();
      event.currentTarget.blur();
    }
  };

  const handleSetStartPage = () => {
    if (!onSetRange) return;
    const { from, to } = computeStartPageRange(
      currentPage,
      rangeTo,
      safeTotal,
    );
    onSetRange(from, to);
  };

  const handleSetEndPage = () => {
    if (!onSetRange) return;
    const { from, to } = computeEndPageRange(
      currentPage,
      rangeFrom,
      safeTotal,
    );
    onSetRange(from, to);
  };

  const cleanedDocumentSections = useMemo(
    () =>
      pages.map((page) => ({
        ...page,
        inRange:
          !isPdf ||
          (rangeFrom !== null &&
            rangeTo !== null &&
            page.pageNumber >= rangeFrom &&
            page.pageNumber <= rangeTo),
      })),
    [isPdf, pages, rangeFrom, rangeTo],
  );

  const formattedDocHtml = useMemo(() => {
    if (isPdf) return "";
    if (kind === "docx" && previewHtml) {
      return previewHtml;
    }
    const rawMarkdown =
      markdown ?? pages.map((page) => page.text).join("\n\n");
    if (kind === "md" || kind === "docx") {
      return renderMarkdownCached("doc-preview", rawMarkdown);
    }
    return "";
  }, [isPdf, kind, markdown, pages, previewHtml]);

  const zoomPercent = Math.round(
    (zoomMode === "fit" ? renderedScale : manualScale) * 100,
  );
  const isStartPage = rangeFrom === currentPage;
  const isEndPage = rangeTo === currentPage;
  const inSelectedRange =
    rangeFrom !== null &&
    rangeTo !== null &&
    currentPage >= rangeFrom &&
    currentPage <= rangeTo;

  const headerSubtitle = isPdf
    ? rangeFrom !== null && rangeTo !== null
      ? `Selected range: Pages ${rangeFrom}–${rangeTo} of ${safeTotal}`
      : `${safeTotal} pages`
    : `${kind.toUpperCase()} · ${safeTotal} section${safeTotal === 1 ? "" : "s"}`;

  return createPortal(
    <div className="fixed inset-0 z-[95] flex items-center justify-center p-4 max-md:p-0">
      <div
        className="absolute inset-0 bg-rpg-bg/85 backdrop-blur-sm"
        onClick={onClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Document preview: ${file.name}`}
        className="relative z-10 flex h-[85dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl max-md:h-[100dvh] max-md:max-w-none max-md:rounded-none max-md:border-0"
      >
        {/* Modal Header */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-rpg-border bg-rpg-panel px-4 py-3">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <FileText className="h-4 w-4 shrink-0 text-rpg-accent" />
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold text-rpg-text">
                {file.name}
              </h3>
              <p className="text-[13px] text-rpg-text-dimmed">{headerSubtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* View Tabs */}
            <div className="inline-flex rounded-lg border border-rpg-border bg-rpg-bg p-0.5">
              {isPdf ? (
                <button
                  type="button"
                  onClick={() => setActiveTab("pdf")}
                  className={`rounded-md px-3 py-1.5 text-[13px] font-semibold transition max-md:min-h-[44px] ${
                    activeTab === "pdf"
                      ? "bg-rpg-accent/15 text-rpg-accent"
                      : "text-rpg-text-dimmed hover:text-rpg-text"
                  }`}
                >
                  PDF View
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveTab("doc")}
                  className={`rounded-md px-3 py-1.5 text-[13px] font-semibold transition max-md:min-h-[44px] ${
                    activeTab === "doc"
                      ? "bg-rpg-accent/15 text-rpg-accent"
                      : "text-rpg-text-dimmed hover:text-rpg-text"
                  }`}
                >
                  Preview Doc
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveTab("text")}
                className={`rounded-md px-3 py-1.5 text-[13px] font-semibold transition max-md:min-h-[44px] ${
                  activeTab === "text"
                    ? "bg-rpg-accent/15 text-rpg-accent"
                    : "text-rpg-text-dimmed hover:text-rpg-text"
                }`}
              >
                Extracted Text
              </button>
            </div>

            {onOpenInNewTab && (
              <button
                type="button"
                onClick={onOpenInNewTab}
                title="Open file in new tab"
                aria-label="Open file in new tab"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-rpg-border bg-rpg-bg text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text max-md:min-h-[44px] max-md:min-w-[44px]"
              >
                <ExternalLink className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close document preview"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text max-md:min-h-[44px] max-md:min-w-[44px]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Toolbar (PDF View) */}
        {isPdf && activeTab === "pdf" && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-rpg-border bg-rpg-panel px-4 py-2.5">
            {/* Page Navigation */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => goToPage(currentPage - 1)}
                disabled={currentPage <= 1}
                aria-label="Previous page"
                className="flex h-9 items-center gap-1 rounded-lg border border-rpg-border bg-rpg-bg px-2.5 text-[13px] font-semibold text-rpg-text transition hover:bg-rpg-panel-hover disabled:opacity-40 max-md:min-h-[44px] max-md:px-3"
              >
                <ChevronLeft className="h-4 w-4" />
                <span className="max-sm:hidden">Prev</span>
              </button>

              <div className="flex items-center gap-1.5 px-1 text-[13px] text-rpg-text-dimmed">
                <span>Page</span>
                <input
                  type="number"
                  min={1}
                  max={safeTotal}
                  value={pageInput}
                  onChange={(event) => setPageInput(event.target.value)}
                  onBlur={commitPageInput}
                  onKeyDown={handlePageInputKeyDown}
                  aria-label="Current page number"
                  className="h-8 w-14 rounded-lg border border-rpg-border bg-rpg-bg px-2 text-center font-mono text-[13px] font-bold text-rpg-text focus:border-rpg-accent focus:outline-none max-md:min-h-[44px]"
                />
                <span>/ {safeTotal}</span>
              </div>

              <button
                type="button"
                onClick={() => goToPage(currentPage + 1)}
                disabled={currentPage >= safeTotal}
                aria-label="Next page"
                className="flex h-9 items-center gap-1 rounded-lg border border-rpg-border bg-rpg-bg px-2.5 text-[13px] font-semibold text-rpg-text transition hover:bg-rpg-panel-hover disabled:opacity-40 max-md:min-h-[44px] max-md:px-3"
              >
                <span className="max-sm:hidden">Next</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Zoom Controls */}
            {!useNativeFallback && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleZoomOut}
                  disabled={
                    zoomMode === "manual" &&
                    manualScale <= PDF_PREVIEW_MIN_SCALE
                  }
                  aria-label="Zoom out"
                  title="Zoom out"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-rpg-border bg-rpg-bg text-rpg-text transition hover:bg-rpg-panel-hover disabled:opacity-40 max-md:min-h-[44px] max-md:min-w-[44px]"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <span className="min-w-[3.25rem] text-center font-mono text-[13px] font-semibold text-rpg-text-dim">
                  {zoomPercent}%
                </span>
                <button
                  type="button"
                  onClick={handleZoomIn}
                  disabled={
                    zoomMode === "manual" &&
                    manualScale >= PDF_PREVIEW_MAX_SCALE
                  }
                  aria-label="Zoom in"
                  title="Zoom in"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-rpg-border bg-rpg-bg text-rpg-text transition hover:bg-rpg-panel-hover disabled:opacity-40 max-md:min-h-[44px] max-md:min-w-[44px]"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleFitWidth}
                  className={`flex h-9 items-center gap-1 rounded-lg border px-2.5 text-[13px] font-semibold transition max-md:min-h-[44px] ${
                    zoomMode === "fit"
                      ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                      : "border-rpg-border bg-rpg-bg text-rpg-text-dimmed hover:bg-rpg-panel-hover hover:text-rpg-text"
                  }`}
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  Fit Width
                </button>
              </div>
            )}

            {/* Page Range Scoping Buttons */}
            {onSetRange && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleSetStartPage}
                  className={`h-9 rounded-lg border px-3 text-[13px] font-semibold transition max-md:min-h-[44px] ${
                    isStartPage
                      ? "border-rpg-accent/60 bg-rpg-accent/15 text-rpg-accent"
                      : "border-rpg-border bg-rpg-bg text-rpg-text hover:border-rpg-accent/40 hover:bg-rpg-panel-hover"
                  }`}
                >
                  {isStartPage ? `Start: p.${currentPage}` : "Set as Start Page"}
                </button>
                <button
                  type="button"
                  onClick={handleSetEndPage}
                  className={`h-9 rounded-lg border px-3 text-[13px] font-semibold transition max-md:min-h-[44px] ${
                    isEndPage
                      ? "border-rpg-accent/60 bg-rpg-accent/15 text-rpg-accent"
                      : "border-rpg-border bg-rpg-bg text-rpg-text hover:border-rpg-accent/40 hover:bg-rpg-panel-hover"
                  }`}
                >
                  {isEndPage ? `End: p.${currentPage}` : "Set as End Page"}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Main Content Viewport */}
        {isPdf && activeTab === "pdf" ? (
          <div
            ref={viewportRef}
            className="relative flex-1 min-h-0 overflow-auto bg-rpg-bg p-4 max-md:p-2"
          >
            {useNativeFallback && fallbackBlobUrl ? (
              <object
                data={`${fallbackBlobUrl}#page=${currentPage}`}
                type="application/pdf"
                aria-label={file.name}
                className="h-full w-full min-h-[60vh] rounded-lg border border-rpg-border bg-rpg-panel"
              >
                <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                  <p className="text-sm text-rpg-text-dim">
                    Inline PDF preview is unavailable in this browser.
                  </p>
                  {onOpenInNewTab && (
                    <button
                      type="button"
                      onClick={onOpenInNewTab}
                      className="flex items-center gap-2 rounded-lg border border-rpg-accent/50 bg-rpg-accent/15 px-4 py-2.5 text-sm font-semibold text-rpg-accent hover:bg-rpg-accent/25 transition"
                    >
                      <ExternalLink className="h-4 w-4" />
                      Open in New Tab
                    </button>
                  )}
                </div>
              </object>
            ) : (
              <div className="flex min-h-full w-full flex-col items-center justify-start">
                {(docLoading || pageRendering) && (
                  <div className="mb-2 flex items-center gap-2 rounded-full border border-rpg-border bg-rpg-panel px-3 py-1 text-[13px] text-rpg-text-dim">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-rpg-accent" />
                    {docLoading
                      ? "Loading PDF document…"
                      : `Rendering page ${currentPage}…`}
                  </div>
                )}

                <div
                  className={`relative rounded-lg border shadow-xl transition ${
                    inSelectedRange
                      ? "border-rpg-accent/60"
                      : "border-rpg-border opacity-85"
                  }`}
                >
                  <canvas
                    ref={canvasRef}
                    className="block rounded-lg"
                  />
                </div>
              </div>
            )}
          </div>
        ) : activeTab === "doc" && !isPdf ? (
          <div className="flex-1 min-h-0 overflow-y-auto bg-rpg-bg p-5 max-md:p-3">
            <article className="mx-auto max-w-3xl rounded-xl border border-rpg-border bg-rpg-panel p-6 sm:p-8 shadow-lg">
              {formattedDocHtml ? (
                <div
                  className="notes-preview doc-html-preview text-[14px] leading-relaxed"
                  dangerouslySetInnerHTML={{ __html: formattedDocHtml }}
                />
              ) : (
                <div className="whitespace-pre-wrap break-words text-[14px] leading-relaxed text-rpg-text">
                  {markdown ?? pages.map((page) => page.text).join("\n\n")}
                </div>
              )}
            </article>
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto bg-rpg-bg p-5 max-md:p-4">
            <div className="mx-auto max-w-3xl space-y-6">
              {cleanedDocumentSections.map((page) => (
                <section
                  key={page.pageNumber}
                  className={`rounded-xl border bg-rpg-panel p-4 ${
                    page.inRange
                      ? "border-rpg-border"
                      : "border-rpg-border/50 opacity-65"
                  }`}
                >
                  <div className="mb-2 flex items-center justify-between gap-2 border-b border-rpg-border pb-2">
                    <span className="font-mono text-[13px] font-bold uppercase tracking-wider text-rpg-accent">
                      {isPdf ? `Page ${page.pageNumber}` : `Section ${page.pageNumber}`}
                    </span>
                    <span className="text-[13px] text-rpg-text-dimmed">
                      {isPdf
                        ? page.inRange
                          ? "Included in range"
                          : "Outside range"
                        : `${page.charCount} chars`}
                      {isPdf ? ` · ${page.charCount} chars` : ""}
                    </span>
                  </div>
                  <div className="whitespace-pre-wrap break-words text-[14px] leading-relaxed text-rpg-text">
                    {page.text.trim() || "(No selectable text on this page.)"}
                  </div>
                </section>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
