// Pure range, zoom, and object-URL lifecycle helpers for PDF previewing.
export const PDF_PREVIEW_MIN_SCALE = 0.5;
export const PDF_PREVIEW_MAX_SCALE = 2.5;

export function computeStartPageRange(
  currentPage: number,
  rangeTo: number | null,
  totalPages: number
): { from: number; to: number } {
  const safeTotal = Math.max(1, Math.floor(totalPages));
  const from = Math.max(1, Math.min(safeTotal, Math.floor(currentPage)));
  const to =
    rangeTo !== null && rangeTo >= from && rangeTo <= safeTotal
      ? Math.floor(rangeTo)
      : safeTotal;
  return { from, to };
}

export function computeEndPageRange(
  currentPage: number,
  rangeFrom: number | null,
  totalPages: number
): { from: number; to: number } {
  const safeTotal = Math.max(1, Math.floor(totalPages));
  const to = Math.max(1, Math.min(safeTotal, Math.floor(currentPage)));
  const from =
    rangeFrom !== null && rangeFrom >= 1 && rangeFrom <= to
      ? Math.floor(rangeFrom)
      : 1;
  return { from, to };
}

export function computeFitWidthScale(
  containerWidth: number,
  pageBaseWidth: number
): number {
  const availableWidth = Math.max(240, (containerWidth || 720) - 32);
  if (!Number.isFinite(pageBaseWidth) || pageBaseWidth <= 0) return 1;
  return Math.max(
    0.4,
    Math.min(PDF_PREVIEW_MAX_SCALE, availableWidth / pageBaseWidth)
  );
}

export function stepPdfZoom(
  currentScale: number,
  direction: "in" | "out"
): number {
  if (direction === "out") {
    return Math.max(
      PDF_PREVIEW_MIN_SCALE,
      Math.floor((currentScale - 0.05) * 4) / 4
    );
  }
  return Math.min(
    PDF_PREVIEW_MAX_SCALE,
    Math.ceil((currentScale + 0.05) * 4) / 4
  );
}

export interface ManagedBlobRegistry {
  create: (blob: Blob, autoRevokeMs?: number) => string;
  revoke: () => void;
  getCurrent: () => string | null;
}

/** Tracks a single active object URL and guarantees leak-free revocation. */
export function createManagedBlobRegistry(): ManagedBlobRegistry {
  let activeUrl: string | null = null;
  let timerId: number | null = null;

  const revoke = () => {
    if (timerId !== null && typeof window !== "undefined") {
      window.clearTimeout(timerId);
      timerId = null;
    }
    if (activeUrl) {
      URL.revokeObjectURL(activeUrl);
      activeUrl = null;
    }
  };

  const create = (blob: Blob, autoRevokeMs?: number): string => {
    revoke();
    const url = URL.createObjectURL(blob);
    activeUrl = url;
    if (
      typeof autoRevokeMs === "number" &&
      autoRevokeMs > 0 &&
      typeof window !== "undefined"
    ) {
      timerId = window.setTimeout(() => {
        if (activeUrl === url) {
          URL.revokeObjectURL(url);
          activeUrl = null;
          timerId = null;
        }
      }, autoRevokeMs);
    }
    return url;
  };

  return { create, revoke, getCurrent: () => activeUrl };
}
