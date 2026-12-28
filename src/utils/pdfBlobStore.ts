// Offline PDF Blob Store in IndexedDB.
//
// A dedicated `pdf-blobs` object store inside `loretree-db` holds the original
// PDF Blob(s) for each tree generated from PDFs. Multiple PDFs per tree are
// keyed by `${treeId}::${fileName}` while legacy single-PDF records keyed by
// `${treeId}` remain readable with zero destructive schema migrations.
// `.loretree.json` backups stay lightweight — raw PDF binary is never embedded
// in JSON.
//
// Size guard: blobs larger than 30 MB are refused. Callers handle the refusal
// gracefully (Smart Text path continues to work without the blob).

import { openLoreTreeDb } from "./storage";

const PDF_BLOB_STORE = "pdf-blobs";
const MAX_PDF_BLOB_BYTES = 30 * 1024 * 1024; // 30 MB
const KEY_SEPARATOR = "::";

export interface PdfBlobRecord {
  treeId: string;
  baseTreeId?: string;
  fileName: string;
  size: number;
  type: string;
  storedAt: number;
}

export function pdfBlobStorageKey(treeId: string, fileName?: string): string {
  const cleanName = fileName?.trim();
  return cleanName ? `${treeId}${KEY_SEPARATOR}${cleanName}` : treeId;
}

function belongsToTree(
  recordKey: string,
  baseTreeId: string,
  recordBaseId?: string
): boolean {
  return (
    recordKey === baseTreeId ||
    recordBaseId === baseTreeId ||
    recordKey.startsWith(`${baseTreeId}${KEY_SEPARATOR}`)
  );
}

/**
 * Store a PDF Blob for a tree. When `fileName` (or `file.name`) is present,
 * stores under `${treeId}::${fileName}` so multiple PDFs per tree coexist.
 * Returns false if refused (too large or IndexedDB unavailable).
 */
export async function storePdfBlob(
  treeId: string,
  file: File | Blob,
  fileName?: string
): Promise<boolean> {
  if (file.size > MAX_PDF_BLOB_BYTES) return false;

  const db = await openLoreTreeDb();
  if (!db) return false;

  const explicitName = fileName?.trim();
  const filePropName =
    typeof (file as File).name === "string" ? (file as File).name.trim() : "";
  const resolvedName = explicitName || filePropName;
  const storageKey = pdfBlobStorageKey(treeId, resolvedName || undefined);

  return new Promise((resolve) => {
    try {
      const transaction = db.transaction(PDF_BLOB_STORE, "readwrite");
      const store = transaction.objectStore(PDF_BLOB_STORE);
      const record: PdfBlobRecord & { blob: Blob } = {
        treeId: storageKey,
        baseTreeId: treeId,
        fileName: resolvedName || `pdf-${treeId}`,
        size: file.size,
        type: file.type || "application/pdf",
        storedAt: Date.now(),
        blob: file,
      };
      if (store.keyPath) {
        store.put(record);
      } else {
        store.put(record, storageKey);
      }
      transaction.oncomplete = () => resolve(true);
      transaction.onerror = () => resolve(false);
      transaction.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

/**
 * Retrieve a stored PDF Blob for a tree.
 * When `fileName` is provided, checks `${treeId}::${fileName}`, then
 * case-insensitive filename match within that tree, then legacy `${treeId}`.
 * When `fileName` is omitted, checks legacy `${treeId}`, then any PDF stored
 * for that tree.
 */
export async function getPdfBlob(
  treeId: string,
  fileName?: string
): Promise<Blob | null> {
  const db = await openLoreTreeDb();
  if (!db) return null;

  const cleanName = fileName?.trim();

  return new Promise((resolve) => {
    try {
      const transaction = db.transaction(PDF_BLOB_STORE, "readonly");
      const store = transaction.objectStore(PDF_BLOB_STORE);

      const fallbackScan = () => {
        const allReq = store.getAll();
        allReq.onsuccess = () => {
          const all = Array.isArray(allReq.result)
            ? (allReq.result as Array<PdfBlobRecord & { blob: Blob }>)
            : [];
          if (cleanName) {
            const lower = cleanName.toLowerCase();
            const matched = all.find(
              (rec) =>
                belongsToTree(rec.treeId, treeId, rec.baseTreeId) &&
                rec.fileName.trim().toLowerCase() === lower &&
                rec.blob
            );
            if (matched?.blob) {
              resolve(matched.blob);
              return;
            }
          }
          const legacyOrFirst =
            all.find((rec) => rec.treeId === treeId && rec.blob) ??
            all.find(
              (rec) =>
                belongsToTree(rec.treeId, treeId, rec.baseTreeId) && rec.blob
            );
          resolve(legacyOrFirst?.blob ?? null);
        };
        allReq.onerror = () => resolve(null);
      };

      const primaryKey = cleanName
        ? pdfBlobStorageKey(treeId, cleanName)
        : treeId;
      const primaryReq = store.get(primaryKey);
      primaryReq.onsuccess = () => {
        const record = primaryReq.result as
          | (PdfBlobRecord & { blob: Blob })
          | undefined;
        if (record?.blob) {
          resolve(record.blob);
          return;
        }
        fallbackScan();
      };
      primaryReq.onerror = () => fallbackScan();
    } catch {
      resolve(null);
    }
  });
}

/** Delete all stored PDF Blobs belonging to `treeId` (legacy + multi-PDF keys). */
export async function deletePdfBlob(treeId: string): Promise<void> {
  const db = await openLoreTreeDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const transaction = db.transaction(PDF_BLOB_STORE, "readwrite");
      const store = transaction.objectStore(PDF_BLOB_STORE);
      const request = store.getAll();
      request.onsuccess = () => {
        const records = Array.isArray(request.result)
          ? (request.result as Array<PdfBlobRecord>)
          : [];
        for (const rec of records) {
          if (belongsToTree(rec.treeId, treeId, rec.baseTreeId)) {
            store.delete(rec.treeId);
          }
        }
      };
      // Also delete legacy key directly in case store uses out-of-line keys.
      store.delete(treeId);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => resolve();
      transaction.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

/** List all stored PDF blob records (blobs excluded, for debugging / cleanup). */
export async function listPdfBlobs(): Promise<PdfBlobRecord[]> {
  const db = await openLoreTreeDb();
  if (!db) return [];

  return new Promise((resolve) => {
    try {
      const transaction = db.transaction(PDF_BLOB_STORE, "readonly");
      const request = transaction.objectStore(PDF_BLOB_STORE).getAll();
      request.onsuccess = () => {
        const records = (request.result as Array<
          PdfBlobRecord & { blob: Blob }
        >).map((record) => ({
          treeId: record.treeId,
          ...(record.baseTreeId ? { baseTreeId: record.baseTreeId } : {}),
          fileName: record.fileName,
          size: record.size,
          type: record.type,
          storedAt: record.storedAt,
        }));
        resolve(records);
      };
      request.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

/** Returns a blob URL for the stored PDF, or null if unavailable. */
export async function getPdfBlobUrl(
  treeId: string,
  fileName?: string
): Promise<string | null> {
  const blob = await getPdfBlob(treeId, fileName);
  if (!blob) return null;
  return URL.createObjectURL(blob);
}

/** Revoke a previously created blob URL to free memory. */
export function revokePdfBlobUrl(url: string | null): void {
  if (url) URL.revokeObjectURL(url);
}
