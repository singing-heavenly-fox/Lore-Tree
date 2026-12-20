// Shared preview renderer with copy buttons, task checkboxes, and quick colors.
import {
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { Highlighter, Palette, X } from "lucide-react";
import { renderMarkdownCached } from "../../utils/markdown";
import { NOTES_COLOR_PALETTE } from "../../utils/notes";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";

interface NotesPreviewProps {
  value: string;
  onChange?: (next: string) => void;
  onTimestampClick?: (seconds: number) => void;
  className?: string;
  cacheKey?: string;
  debounceMs?: number;
}

interface SelectionBar {
  top: number;
  left: number;
  text: string;
}

const QUICK_COLORS = NOTES_COLOR_PALETTE.slice(0, 6);

export default function NotesPreview({
  value,
  onChange,
  onTimestampClick,
  className = "",
  cacheKey = "preview",
  debounceMs = 0,
}: NotesPreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [selectionBar, setSelectionBar] = useState<SelectionBar | null>(null);
  const previewValue = useDebouncedValue(value, debounceMs);
  const rendered = useMemo(
    () => renderMarkdownCached(cacheKey, previewValue),
    [cacheKey, previewValue]
  );

  const toggleTask = (taskIndex: number) => {
    if (!onChange) return;
    const lines = value.split("\n");
    let seen = 0;
    for (let index = 0; index < lines.length; index += 1) {
      const match = lines[index].match(/^(\s*[-*+]\s+\[)([ xX])(\]\s*.*)$/);
      if (!match) continue;
      if (seen === taskIndex) {
        lines[index] = `${match[1]}${match[2] === " " ? "x" : " "}${match[3]}`;
        onChange(lines.join("\n"));
        return;
      }
      seen += 1;
    }
  };

  const handleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;

    const timestamp = target.closest(".md-timestamp") as HTMLElement | null;
    if (timestamp) {
      event.preventDefault();
      const seconds = Number(timestamp.dataset.seconds ?? "");
      if (Number.isFinite(seconds)) onTimestampClick?.(seconds);
      return;
    }

    const copyButton = target.closest(".md-copy") as HTMLElement | null;
    if (copyButton) {
      const text = copyButton.dataset.copy ?? "";
      void navigator.clipboard?.writeText(text).then(
        () => {
          copyButton.textContent = "Copied!";
          window.setTimeout(() => {
            copyButton.textContent = "Copy";
          }, 1400);
        },
        () => {}
      );
      return;
    }

    const task = target.closest("input.md-task") as HTMLInputElement | null;
    if (task) {
      event.preventDefault();
      toggleTask(Number(task.dataset.taskIndex ?? -1));
    }
  };

  const updateSelection = () => {
    if (!onChange) return;
    const container = containerRef.current;
    const selection = window.getSelection();
    if (!container || !selection || selection.isCollapsed || !selection.rangeCount) {
      setSelectionBar(null);
      return;
    }

    const range = selection.getRangeAt(0);
    if (!container.contains(range.commonAncestorContainer)) {
      setSelectionBar(null);
      return;
    }

    const elementFor = (node: Node): HTMLElement | null =>
      node.nodeType === Node.TEXT_NODE
        ? node.parentElement
        : (node as HTMLElement);
    const anchorElement = elementFor(range.startContainer);
    const focusElement = elementFor(range.endContainer);
    if (anchorElement?.closest("pre, code") || focusElement?.closest("pre, code")) {
      setSelectionBar(null);
      return;
    }

    const anchorBlock = anchorElement?.closest(
      "p, li, td, th, blockquote, summary"
    );
    const focusBlock = focusElement?.closest(
      "p, li, td, th, blockquote, summary"
    );
    if (anchorBlock !== focusBlock) {
      setSelectionBar(null);
      return;
    }

    const text = selection.toString().trim();
    if (text.length < 2) {
      setSelectionBar(null);
      return;
    }

    // Only offer the bar when the phrase maps to exactly one source occurrence.
    const occurrences = value.split(text).length - 1;
    if (occurrences !== 1) {
      setSelectionBar(null);
      return;
    }

    const rect = range.getBoundingClientRect();
    setSelectionBar({
      top: Math.max(8, rect.top - 48),
      left: Math.min(
        Math.max(130, rect.left + rect.width / 2),
        window.innerWidth - 130
      ),
      text,
    });
  };

  const scheduleSelection = () => {
    window.setTimeout(updateSelection, 0);
  };

  const applyColor = (kind: "color" | "bg", hex: string) => {
    if (!selectionBar || !onChange) return;
    const index = value.indexOf(selectionBar.text);
    if (index === -1) return;
    const wrapped = `{${kind}:${hex}}${selectionBar.text}{/${kind}}`;
    onChange(
      value.slice(0, index) + wrapped + value.slice(index + selectionBar.text.length)
    );
    window.getSelection()?.removeAllRanges();
    setSelectionBar(null);
  };

  const clearColors = () => {
    if (!selectionBar || !onChange) return;
    const index = value.indexOf(selectionBar.text);
    if (index === -1) return;
    const before = value.slice(0, index);
    const after = value.slice(index + selectionBar.text.length);
    const open = before.match(/\{(color|bg):#[0-9a-fA-F]{3,6}\}$/);
    const close = after.match(/^\{\/(color|bg)\}/);
    if (open && close && open[1] === close[1]) {
      onChange(
        before.slice(0, -open[0].length) +
          selectionBar.text +
          after.slice(close[0].length)
      );
    } else {
      onChange(before + selectionBar.text + after);
    }
    window.getSelection()?.removeAllRanges();
    setSelectionBar(null);
  };

  return (
    <>
      <div
        ref={containerRef}
        onClick={handleClick}
        onMouseUp={scheduleSelection}
        onTouchEnd={scheduleSelection}
        onScroll={() => setSelectionBar(null)}
        className={`notes-preview ${className}`}
        dangerouslySetInnerHTML={{ __html: rendered }}
      />

      {selectionBar && (
        <div
          onMouseDown={(event) => event.preventDefault()}
          style={{ top: selectionBar.top, left: selectionBar.left }}
          className="fixed z-[75] flex max-w-[calc(100vw-1rem)] -translate-x-1/2 flex-wrap items-center gap-1 rounded-xl border border-rpg-border bg-rpg-panel p-1.5 shadow-2xl"
        >
          <span className="flex items-center gap-1 px-1 text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
            <Highlighter className="h-3 w-3" />
          </span>
          {QUICK_COLORS.map((color) => (
            <button
              key={`bg-${color.hex}`}
              type="button"
              onClick={() => applyColor("bg", color.hex)}
              title={`Highlight ${color.name}`}
              className="h-5 w-5 rounded border border-white/20"
              style={{ backgroundColor: color.hex }}
            />
          ))}
          <span className="mx-0.5 h-5 w-px bg-rpg-border" />
          <span className="flex items-center gap-1 px-1 text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
            <Palette className="h-3 w-3" />
          </span>
          {QUICK_COLORS.map((color) => (
            <button
              key={`text-${color.hex}`}
              type="button"
              onClick={() => applyColor("color", color.hex)}
              title={`Text ${color.name}`}
              className="flex h-5 w-5 items-center justify-center rounded border border-rpg-border text-[9px] font-bold"
              style={{ color: color.hex }}
            >
              A
            </button>
          ))}
          <button
            type="button"
            onClick={clearColors}
            title="Clear color"
            aria-label="Clear color"
            className="flex h-5 w-5 items-center justify-center rounded border border-rpg-border text-rpg-text-dimmed hover:text-rpg-text"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}
    </>
  );
}
