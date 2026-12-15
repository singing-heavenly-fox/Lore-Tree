// Viewport-clamped popover rendered into document.body at z-[85].
import { createPortal } from "react-dom";
import type { ReactNode } from "react";

interface PortalPopoverProps {
  anchor: DOMRect;
  onClose: () => void;
  children: ReactNode;
  width?: number;
  maxHeight?: number;
  align?: "left" | "right" | "center";
  className?: string;
}

const MARGIN = 12;

export default function PortalPopover({
  anchor,
  onClose,
  children,
  width = 260,
  maxHeight,
  align = "left",
  className = "",
}: PortalPopoverProps) {
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const safeWidth = Math.min(width, viewportWidth - MARGIN * 2);

  let left =
    align === "right"
      ? anchor.right - safeWidth
      : align === "center"
        ? anchor.left + anchor.width / 2 - safeWidth / 2
        : anchor.left;
  left = Math.min(
    Math.max(MARGIN, left),
    Math.max(MARGIN, viewportWidth - safeWidth - MARGIN)
  );

  const spaceBelow = viewportHeight - anchor.bottom - MARGIN - 8;
  const spaceAbove = anchor.top - MARGIN - 8;
  const preferredHeight = maxHeight ?? 320;
  const openUp = spaceBelow < preferredHeight && spaceAbove > spaceBelow;
  const available = Math.max(140, openUp ? spaceAbove : spaceBelow);
  const boundedHeight = Math.min(maxHeight ?? available, available);

  return createPortal(
    <>
      <div className="fixed inset-0 z-[84]" onClick={onClose} />
      <div
        style={{
          left,
          width: safeWidth,
          maxHeight: boundedHeight,
          ...(openUp
            ? { bottom: viewportHeight - anchor.top + 8 }
            : { top: anchor.bottom + 8 }),
        }}
        className={`fixed z-[85] overflow-y-auto rounded-xl border border-rpg-border bg-rpg-panel p-2 shadow-2xl ${className}`}
      >
        {children}
      </div>
    </>,
    document.body
  );
}
