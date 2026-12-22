// Share a single tree as a compressed link + offline SVG QR code.
import { useMemo, useState } from "react";
import { Copy, Download, QrCode, Share2, X } from "lucide-react";
import qrcode from "qrcode-generator";
import type { SkillTree } from "../types/tree";
import { copyTextToClipboard } from "../utils/clipboard";
import {
  buildTreeShareUrl,
  stripTreeNotes,
  TREE_SHARE_URL_LIMIT,
} from "../utils/treeShare";

interface ShareTreeModalProps {
  tree: SkillTree;
  onClose: () => void;
  onDownloadTreeBackup: () => void;
}

interface QrMatrix {
  count: number;
  path: string;
}

function createQrMatrix(text: string): QrMatrix | null {
  try {
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    const count = qr.getModuleCount();
    let path = "";
    for (let row = 0; row < count; row += 1) {
      for (let column = 0; column < count; column += 1) {
        if (qr.isDark(row, column)) {
          path += `M${column} ${row}h1v1h-1z`;
        }
      }
    }
    return { count, path };
  } catch {
    // Too much data for a QR code.
    return null;
  }
}

export default function ShareTreeModal({
  tree,
  onClose,
  onDownloadTreeBackup,
}: ShareTreeModalProps) {
  const [structureOnly, setStructureOnly] = useState(false);
  const [copied, setCopied] = useState(false);

  const baseUrl = useMemo(
    () =>
      typeof window === "undefined"
        ? ""
        : `${window.location.origin}${window.location.pathname}`,
    []
  );
  const shareTree = structureOnly ? stripTreeNotes(tree) : tree;
  const { url, fitsUrl } = buildTreeShareUrl(shareTree, baseUrl);
  const qr = useMemo(() => (fitsUrl ? createQrMatrix(url) : null), [url, fitsUrl]);

  const copyLink = async () => {
    await copyTextToClipboard(url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-rpg-bg/75 p-4 backdrop-blur-sm">
      <div className="absolute inset-0" onClick={onClose} />
      <div className="relative flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-rpg-border px-4 py-3">
          <span className="flex items-center gap-2 text-sm font-bold text-rpg-text">
            <Share2 className="h-4 w-4 text-rpg-accent" />
            Share / Send to Phone
          </span>
          <button
            onClick={onClose}
            aria-label="Close share"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          <div>
            <div className="truncate text-[11px] font-bold text-rpg-text">
              {tree.title}
            </div>
            <div className="text-[9px] text-rpg-text-dimmed">
              {tree.nodes.length} skills ·{" "}
              {structureOnly ? "structure only" : "full tree"}
            </div>
          </div>

          {qr ? (
            <div className="flex justify-center">
              <div className="rounded-xl bg-white p-3">
                <svg
                  viewBox={`0 0 ${qr.count} ${qr.count}`}
                  className="h-52 w-52"
                  role="img"
                  aria-label="QR code for the share link"
                >
                  <path d={qr.path} fill="#0f172a" />
                </svg>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-rpg-warning/40 bg-rpg-warning/10 px-3 py-2 text-[10px] text-rpg-warning">
              <QrCode className="h-4 w-4 shrink-0" />
              This tree is too large for a QR code.
            </div>
          )}

          <input
            readOnly
            value={url}
            onFocus={(event) => event.currentTarget.select()}
            aria-label="Share link"
            className="w-full rounded-lg border border-rpg-border bg-rpg-bg px-2.5 py-2 font-mono text-[9px] text-rpg-text-dimmed"
          />

          {!fitsUrl && (
            <p className="text-[9px] leading-relaxed text-rpg-warning">
              This link is longer than the safe {TREE_SHARE_URL_LIMIT}-character
              limit and may not open on every device.
            </p>
          )}

          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => void copyLink()}
              className="flex items-center gap-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 px-3 py-2 text-[10px] font-bold text-rpg-accent transition hover:bg-rpg-accent/20"
            >
              <Copy className="h-3.5 w-3.5" />
              {copied ? "Copied!" : "Copy Share Link"}
            </button>
            {!structureOnly && (
              <button
                onClick={() => setStructureOnly(true)}
                className="flex items-center gap-1.5 rounded-lg border border-rpg-border bg-rpg-panel/60 px-3 py-2 text-[10px] font-bold text-rpg-text-dimmed transition hover:text-rpg-text"
              >
                Share Structure Only (No Notes)
              </button>
            )}
            <button
              onClick={onDownloadTreeBackup}
              className="flex items-center gap-1.5 rounded-lg border border-rpg-border bg-rpg-panel/60 px-3 py-2 text-[10px] font-bold text-rpg-text-dimmed transition hover:text-rpg-text"
            >
              <Download className="h-3.5 w-3.5" />
              Download .loretree.json
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
