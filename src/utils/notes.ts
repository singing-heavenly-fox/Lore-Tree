// Shared note-editing helpers, palettes, and preferences.
import type {
  KeyboardEvent as ReactKeyboardEvent,
  RefObject,
} from "react";

export interface NotesPrefs {
  textColor: string;
  highlightColor: string;
}

export const NOTES_PREFS_KEY = "loretree-notes-prefs";

export function formatNoteTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  return hours > 0
    ? `[${hours}:${pad(minutes)}:${pad(seconds)}]`
    : `[${minutes}:${pad(seconds)}]`;
}

export const NOTES_COLOR_PALETTE: { name: string; hex: string }[] = [
  { name: "Yellow", hex: "#fde047" },
  { name: "Amber", hex: "#fbbf24" },
  { name: "Coral Red", hex: "#f87171" },
  { name: "Rose Pink", hex: "#f472b6" },
  { name: "Violet", hex: "#c084fc" },
  { name: "Sky Blue", hex: "#38bdf8" },
  { name: "Cyan", hex: "#22d3ee" },
  { name: "Emerald", hex: "#34d399" },
  { name: "Lime", hex: "#a3e635" },
  { name: "Crisp White", hex: "#f8fafc" },
];

const DEFAULT_NOTES_PREFS: NotesPrefs = {
  textColor: "#38bdf8",
  highlightColor: "#fde047",
};

export function loadNotesPrefs(): NotesPrefs {
  try {
    const raw = localStorage.getItem(NOTES_PREFS_KEY);
    if (!raw) return DEFAULT_NOTES_PREFS;
    const parsed = JSON.parse(raw) as Partial<NotesPrefs>;
    const valid = (value: unknown): value is string =>
      typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
    return {
      textColor: valid(parsed.textColor)
        ? parsed.textColor
        : DEFAULT_NOTES_PREFS.textColor,
      highlightColor: valid(parsed.highlightColor)
        ? parsed.highlightColor
        : DEFAULT_NOTES_PREFS.highlightColor,
    };
  } catch {
    return DEFAULT_NOTES_PREFS;
  }
}

export function saveNotesPrefs(prefs: NotesPrefs): void {
  try {
    localStorage.setItem(NOTES_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Preference persistence is optional.
  }
}

export interface TextEdit {
  next: string;
  start: number;
  end: number;
}

export function wrapSelection(
  value: string,
  start: number,
  end: number,
  before: string,
  after: string,
  placeholder: string
): TextEdit {
  const selected = value.slice(start, end);
  const content = selected || placeholder;
  const next =
    value.slice(0, start) + before + content + after + value.slice(end);
  return {
    next,
    start: start + before.length,
    end: start + before.length + content.length,
  };
}

function tagTokenAt(
  value: string,
  index: number
): { start: number; end: number } | null {
  const open = value.lastIndexOf("{", index);
  // `index` is a caret/edge position: only snap when it is strictly inside.
  if (open === -1 || open >= index) return null;
  const close = value.indexOf("}", index);
  if (close === -1) return null;
  const token = value.slice(open, close + 1);
  if (
    /^\{(?:color|bg):#[0-9a-fA-F]{3,6}\}$/.test(token) ||
    /^\{\/(?:color|bg)\}$/.test(token)
  ) {
    return { start: open, end: close + 1 };
  }
  return null;
}

/** Expands a selection so it never starts/ends inside a color tag token. */
export function snapSelectionToTags(
  value: string,
  start: number,
  end: number
): { start: number; end: number } {
  const startTag = tagTokenAt(value, start);
  const endTag = tagTokenAt(value, end);
  return {
    start: startTag ? startTag.start : start,
    end: endTag ? endTag.end : end,
  };
}

export function toggleWrap(
  value: string,
  start: number,
  end: number,
  before: string,
  after: string,
  placeholder: string
): TextEdit {
  const selected = value.slice(start, end);

  if (
    selected.startsWith(before) &&
    selected.endsWith(after) &&
    selected.length >= before.length + after.length
  ) {
    const inner = selected.slice(before.length, selected.length - after.length);
    return {
      next: value.slice(0, start) + inner + value.slice(end),
      start,
      end: start + inner.length,
    };
  }

  const beforeText = value.slice(0, start);
  const afterText = value.slice(end);
  if (beforeText.endsWith(before) && afterText.startsWith(after)) {
    const outerStart = start - before.length;
    const outerEnd = end + after.length;
    const next =
      value.slice(0, outerStart) + selected + value.slice(outerEnd);
    return { next, start: outerStart, end: outerStart + selected.length };
  }

  const content = selected || placeholder;
  const next =
    value.slice(0, start) + before + content + after + value.slice(end);
  return {
    next,
    start: start + before.length,
    end: start + before.length + content.length,
  };
}

export function toggleLinePrefix(
  value: string,
  start: number,
  end: number,
  prefix: string,
  placeholder: string
): TextEdit {
  const lineStart = value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
  const nextBreak = value.indexOf("\n", end);
  const lineEnd = nextBreak === -1 ? value.length : nextBreak;
  const block = value.slice(lineStart, lineEnd);
  const lines = block.split("\n");

  if (start === end && block.trim() === "") {
    const inserted = prefix + placeholder;
    const next = value.slice(0, lineStart) + inserted + value.slice(lineEnd);
    return {
      next,
      start: lineStart + prefix.length,
      end: lineStart + inserted.length,
    };
  }

  const nonEmpty = lines.filter((line) => line.trim().length > 0);
  const allPrefixed =
    nonEmpty.length > 0 && nonEmpty.every((line) => line.startsWith(prefix));

  const nextLines = lines.map((line) => {
    if (allPrefixed) {
      return line.startsWith(prefix) ? line.slice(prefix.length) : line;
    }
    if (!line.trim()) return line;
    if (line.startsWith(prefix)) return line;
    if (prefix === "- [ ] " && line.startsWith("- ")) {
      return `- [ ] ${line.slice(2)}`;
    }
    return prefix + line;
  });

  const nextBlock = nextLines.join("\n");
  return {
    next: value.slice(0, lineStart) + nextBlock + value.slice(lineEnd),
    start: lineStart,
    end: lineStart + nextBlock.length,
  };
}

export function insertWrappedBlock(
  value: string,
  start: number,
  end: number,
  open: string,
  close: string,
  fallback: string
): TextEdit {
  const selected = value.slice(start, end) || fallback;
  const needsLeading = start > 0 && value[start - 1] !== "\n";
  const block = `${needsLeading ? "\n" : ""}${open}${selected}${close}`;
  const next = value.slice(0, start) + block + value.slice(end);
  return {
    next,
    start: start + block.length - close.length - selected.length,
    end: start + block.length - close.length,
  };
}

export function insertAfterSelection(
  value: string,
  end: number,
  block: string
): TextEdit {
  const needsNewline = end > 0 && value[end - 1] !== "\n";
  const text = `${needsNewline ? "\n" : ""}${block}\n`;
  const next = value.slice(0, end) + text + value.slice(end);
  return { next, start: end + text.length, end: end + text.length };
}

export function applyColorTag(
  value: string,
  start: number,
  end: number,
  kind: "color" | "bg",
  hex: string
): TextEdit {
  const safe = snapSelectionToTags(value, start, end);
  const selected = value.slice(safe.start, safe.end);
  const before = value.slice(0, safe.start);
  const after = value.slice(safe.end);

  const included = selected.match(
    new RegExp(`^\\{${kind}:#[0-9a-fA-F]{3,6}\\}([\\s\\S]*)\\{\\/${kind}\\}$`)
  );
  if (included) {
    const content = selected.replace(
      new RegExp(`^\\{${kind}:#[0-9a-fA-F]{3,6}\\}`),
      `{${kind}:${hex}}`
    );
    return {
      next: before + content + after,
      start: safe.start,
      end: safe.start + content.length,
    };
  }

  const open = before.match(new RegExp(`\\{${kind}:#[0-9a-fA-F]{3,6}\\}$`));
  const close = after.match(new RegExp(`^\\{\\/${kind}\\}`));
  if (open && close) {
    const nextOpen = open[0].replace(/#[0-9a-fA-F]{3,6}/, hex);
    const newBefore = before.slice(0, -open[0].length) + nextOpen;
    return {
      next: newBefore + selected + after,
      start: newBefore.length,
      end: newBefore.length + selected.length,
    };
  }

  const content = `{${kind}:${hex}}${selected || "text"}{/${kind}}`;
  return {
    next: before + content + after,
    start: safe.start,
    end: safe.start + content.length,
  };
}

export function clearColorTags(
  value: string,
  start: number,
  end: number
): TextEdit {
  const safe = snapSelectionToTags(value, start, end);
  let rangeStart = safe.start;
  let rangeEnd = safe.end;

  const before = value.slice(0, rangeStart);
  const after = value.slice(rangeEnd);
  const open = before.match(/\{(color|bg):#[0-9a-fA-F]{3,6}\}$/);
  if (open) {
    const closePattern = new RegExp(`\\{\\/${open[1]}\\}`);
    const closeMatch = closePattern.exec(after);
    if (closeMatch) {
      rangeStart -= open[0].length;
      rangeEnd += closeMatch.index + closeMatch[0].length;
    }
  }

  const selected = value
    .slice(rangeStart, rangeEnd)
    .replace(/\{(color|bg):#[0-9a-fA-F]{3,6}\}|\{\/(color|bg)\}/g, "");
  return {
    next: value.slice(0, rangeStart) + selected + value.slice(rangeEnd),
    start: rangeStart,
    end: rangeStart + selected.length,
  };
}

export function handleNotesKeyDown(
  event: ReactKeyboardEvent<HTMLTextAreaElement>,
  value: string,
  onChange: (next: string) => void,
  textareaRef: RefObject<HTMLTextAreaElement | null>,
  highlightColor: string
): void {
  const textarea = textareaRef.current;
  if (!textarea) return;

  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const meta = event.metaKey || event.ctrlKey;
  const key = event.key.toLowerCase();
  let edit: TextEdit | null = null;

  if (meta && !event.shiftKey && key === "b") {
    edit = toggleWrap(value, start, end, "**", "**", "bold");
  } else if (meta && !event.shiftKey && key === "i") {
    edit = toggleWrap(value, start, end, "*", "*", "italic");
  } else if (meta && !event.shiftKey && key === "u") {
    edit = toggleWrap(value, start, end, "++", "++", "underline");
  } else if (meta && event.shiftKey && key === "h") {
    edit = applyColorTag(value, start, end, "bg", highlightColor);
  } else if (event.key === "Tab") {
    edit = indentSelection(value, start, end, event.shiftKey);
  }

  if (!edit) return;
  event.preventDefault();
  onChange(edit.next);
  const selection = { start: edit.start, end: edit.end };
  requestAnimationFrame(() => {
    textarea.focus();
    textarea.setSelectionRange(selection.start, selection.end);
  });
}

export function indentSelection(
  value: string,
  start: number,
  end: number,
  outdent: boolean
): TextEdit {
  const lineStart = value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
  const nextBreak = value.indexOf("\n", end);
  const lineEnd = nextBreak === -1 ? value.length : nextBreak;
  const block = value.slice(lineStart, lineEnd);
  const lines = block.split("\n").map((line) => {
    if (outdent) return line.replace(/^ {1,2}/, "");
    return `  ${line}`;
  });
  const nextBlock = lines.join("\n");
  const next =
    value.slice(0, lineStart) + nextBlock + value.slice(lineEnd);
  return {
    next,
    start: lineStart,
    end: lineStart + nextBlock.length,
  };
}
