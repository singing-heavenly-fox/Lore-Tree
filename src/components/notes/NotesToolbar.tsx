// Shared Word-style notes toolbar used by the study drawer and Lorebook.
import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type RefObject,
} from "react";
import {
  Bold,
  ChevronDown,
  Clock,
  Code,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Italic,
  List,
  ListChecks,
  Minus,
  Quote,
  Strikethrough,
  Table,
  Underline,
} from "lucide-react";
import {
  NOTES_COLOR_PALETTE,
  applyColorTag,
  clearColorTags,
  formatNoteTimestamp,
  insertAfterSelection,
  insertWrappedBlock,
  loadNotesPrefs,
  saveNotesPrefs,
  toggleLinePrefix,
  toggleWrap,
  type TextEdit,
} from "../../utils/notes";
import PortalPopover from "./PortalPopover";

interface NotesToolbarProps {
  value: string;
  onChange: (next: string) => void;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  getTimestamp?: () => number | null;
}

type MenuKind = "color" | "bg" | "callout";

interface MenuState {
  kind: MenuKind;
  anchor: DOMRect;
  selection: { start: number; end: number };
}

function ToolButton({
  title,
  onClick,
  children,
  active = false,
}: {
  title: string;
  onClick: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  children: ReactNode;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      title={title}
      aria-label={title}
      className={`flex h-8 min-w-8 items-center justify-center rounded-md border px-2 text-[10px] font-bold shadow-sm transition ${
        active
          ? "border-rpg-accent/70 bg-rpg-accent/20 text-rpg-accent shadow-[0_0_12px_var(--color-rpg-accent-glow)]"
          : "border-rpg-border bg-rpg-panel/80 text-rpg-text hover:border-rpg-accent/50 hover:bg-rpg-panel-hover hover:text-rpg-accent hover:shadow-[0_0_10px_var(--color-rpg-accent-glow)]"
      }`}
    >
      {children}
    </button>
  );
}

export default function NotesToolbar({
  value,
  onChange,
  textareaRef,
  getTimestamp,
}: NotesToolbarProps) {
  const [prefs, setPrefs] = useState(loadNotesPrefs);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const selectionRef = useRef({ start: value.length, end: value.length });

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const update = () => {
      selectionRef.current = {
        start: textarea.selectionStart,
        end: textarea.selectionEnd,
      };
    };
    update();
    textarea.addEventListener("select", update);
    textarea.addEventListener("keyup", update);
    textarea.addEventListener("mouseup", update);
    return () => {
      textarea.removeEventListener("select", update);
      textarea.removeEventListener("keyup", update);
      textarea.removeEventListener("mouseup", update);
    };
  }, [textareaRef]);

  const readSelection = () => {
    const textarea = textareaRef.current;
    if (textarea) {
      selectionRef.current = {
        start: textarea.selectionStart,
        end: textarea.selectionEnd,
      };
    }
    return selectionRef.current;
  };

  const applyEdit = (edit: TextEdit) => {
    onChange(edit.next);
    const range = { start: edit.start, end: edit.end };
    requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      textarea?.focus();
      textarea?.setSelectionRange(range.start, range.end);
    });
  };

  const toggleInline = (
    before: string,
    after: string,
    placeholder: string,
    selection = readSelection()
  ) => {
    applyEdit(
      toggleWrap(
        value,
        selection.start,
        selection.end,
        before,
        after,
        placeholder
      )
    );
  };

  const toggleLine = (prefix: string, placeholder: string) => {
    const selection = readSelection();
    applyEdit(
      toggleLinePrefix(
        value,
        selection.start,
        selection.end,
        prefix,
        placeholder
      )
    );
  };

  const insertTimestamp = () => {
    const seconds = getTimestamp?.();
    if (seconds === null || seconds === undefined) return;
    const label = formatNoteTimestamp(seconds);
    const selection = readSelection();
    const next =
      value.slice(0, selection.start) +
      label +
      value.slice(selection.end);
    applyEdit({
      next,
      start: selection.start + label.length,
      end: selection.start + label.length,
    });
  };

  const applyColor = (
    kind: "color" | "bg",
    hex: string,
    selection = readSelection()
  ) => {
    applyEdit(
      applyColorTag(value, selection.start, selection.end, kind, hex)
    );
    const next = {
      ...prefs,
      ...(kind === "color" ? { textColor: hex } : { highlightColor: hex }),
    };
    setPrefs(next);
    saveNotesPrefs(next);
    setMenu(null);
  };

  const clearColor = (selection = readSelection()) => {
    applyEdit(clearColorTags(value, selection.start, selection.end));
    setMenu(null);
  };

  const openMenu = (
    kind: MenuKind,
    event: ReactMouseEvent<HTMLElement>
  ) => {
    setMenu({
      kind,
      anchor: event.currentTarget.getBoundingClientRect(),
      selection: readSelection(),
    });
  };

  const insertCallout = (
    type: string,
    selection = readSelection()
  ) => {
    const selected = value.slice(selection.start, selection.end);
    const body = selected
      ? selected
          .split("\n")
          .map((line) => `> ${line}`)
          .join("\n")
      : "> ";
    const header =
      type === "POINTER" ? "" : `> [!${type}] ${type === "DEF" ? "Definition" : "Title"}\n`;
    const block = `${header}${body}`;
    const needsLeading =
      selection.start > 0 && value[selection.start - 1] !== "\n";
    const text = `${needsLeading ? "\n" : ""}${block}`;
    const next =
      value.slice(0, selection.start) + text + value.slice(selection.end);
    applyEdit({
      next,
      start: selection.start + text.length,
      end: selection.start + text.length,
    });
    setMenu(null);
  };

  return (
    <div className="flex flex-wrap items-center gap-1">
      <ToolButton title="Heading 1" onClick={() => toggleLine("# ", "Heading")}>
        <Heading1 className="h-3.5 w-3.5" />
      </ToolButton>
      <ToolButton
        title="Heading 2"
        onClick={() => toggleLine("## ", "Heading")}
      >
        <Heading2 className="h-3.5 w-3.5" />
      </ToolButton>
      <ToolButton
        title="Heading 3"
        onClick={() => toggleLine("### ", "Heading")}
      >
        <Heading3 className="h-3.5 w-3.5" />
      </ToolButton>
      {getTimestamp && (
        <ToolButton
          title="Insert current video time (+ Timestamp)"
          onClick={insertTimestamp}
        >
          <Clock className="h-3.5 w-3.5 shrink-0" />
          <span className="ml-1 whitespace-nowrap text-[10px]">
            + Timestamp
          </span>
        </ToolButton>
      )}
      <ToolButton
        title="Bold"
        onClick={() => toggleInline("**", "**", "bold")}
      >
        <Bold className="h-3.5 w-3.5" />
      </ToolButton>
      <ToolButton
        title="Italic"
        onClick={() => toggleInline("*", "*", "italic")}
      >
        <Italic className="h-3.5 w-3.5" />
      </ToolButton>
      <ToolButton
        title="Underline"
        onClick={() => toggleInline("++", "++", "underline")}
      >
        <Underline className="h-3.5 w-3.5" />
      </ToolButton>
      <ToolButton
        title="Strikethrough"
        onClick={() => toggleInline("~~", "~~", "strikethrough")}
      >
        <Strikethrough className="h-3.5 w-3.5" />
      </ToolButton>

      <div className="relative flex items-center rounded-md border border-rpg-border bg-rpg-panel/80 shadow-sm">
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => applyColor("color", prefs.textColor)}
          title="Apply text color"
          className="flex h-8 items-center gap-1 px-1.5 text-[11px] font-bold text-rpg-text transition hover:text-rpg-accent"
        >
          <span className="flex flex-col items-center leading-none">
            <span>A</span>
            <span
              className="mt-0.5 block h-0.5 w-3 rounded-full"
              style={{ backgroundColor: prefs.textColor }}
            />
          </span>
        </button>
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => openMenu("color", event)}
          title="Text color palette"
          className="flex h-8 items-center px-0.5 text-rpg-text-dimmed hover:text-rpg-accent"
        >
          <ChevronDown className="h-3 w-3" />
        </button>
      </div>

      <div className="relative flex items-center rounded-md border border-rpg-border bg-rpg-panel/80 shadow-sm">
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => applyColor("bg", prefs.highlightColor)}
          title="Apply highlight"
          className="flex h-8 items-center gap-1 px-1.5 text-rpg-text transition hover:text-rpg-accent"
        >
          <span className="flex flex-col items-center leading-none">
            <Highlighter className="h-3.5 w-3.5" />
            <span
              className="mt-0.5 block h-0.5 w-3 rounded-full"
              style={{ backgroundColor: prefs.highlightColor }}
            />
          </span>
        </button>
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => openMenu("bg", event)}
          title="Highlight palette"
          className="flex h-8 items-center px-0.5 text-rpg-text-dimmed hover:text-rpg-accent"
        >
          <ChevronDown className="h-3 w-3" />
        </button>
      </div>

      <ToolButton title="Bullet list" onClick={() => toggleLine("- ", "item")}>
        <List className="h-3.5 w-3.5" />
      </ToolButton>
      <ToolButton
        title="Checklist"
        onClick={() => toggleLine("- [ ] ", "Task")}
      >
        <ListChecks className="h-3.5 w-3.5" />
      </ToolButton>
      <ToolButton
        title="Inline code"
        onClick={() => toggleInline("`", "`", "code")}
      >
        <Code className="h-3.5 w-3.5" />
      </ToolButton>
      <ToolButton
        title="Code block"
        onClick={() => {
          const selection = readSelection();
          applyEdit(
            insertWrappedBlock(
              value,
              selection.start,
              selection.end,
              "```\n",
              "\n```",
              "code here"
            )
          );
        }}
      >
        <Code2 className="h-3.5 w-3.5" />
      </ToolButton>
      <ToolButton
        title="Table template"
        onClick={() => {
          const selection = readSelection();
          applyEdit(
            insertAfterSelection(
              value,
              selection.end,
              "| Column 1 | Column 2 |\n| --- | --- |\n| Cell | Cell |"
            )
          );
        }}
      >
        <Table className="h-3.5 w-3.5" />
      </ToolButton>
      <ToolButton
        title="Collapsible toggle"
        onClick={() => {
          const selection = readSelection();
          applyEdit(
            insertWrappedBlock(
              value,
              selection.start,
              selection.end,
              "::: Solution\n",
              "\n:::",
              "Hidden answer"
            )
          );
        }}
      >
        <span className="text-[10px] font-bold">:::</span>
      </ToolButton>
      <ToolButton
        title="Divider"
        onClick={() => {
          const selection = readSelection();
          applyEdit(insertAfterSelection(value, selection.end, "---"));
        }}
      >
        <Minus className="h-3.5 w-3.5" />
      </ToolButton>
      <ToolButton
        title="Insert callout"
        onClick={(event) => openMenu("callout", event)}
      >
        <Quote className="h-3.5 w-3.5" />
      </ToolButton>

      {menu && (
        <PortalPopover
          anchor={menu.anchor}
          onClose={() => setMenu(null)}
          width={menu.kind === "callout" ? 180 : 228}
          maxHeight={menu.kind === "callout" ? 260 : 320}
          align={menu.kind === "callout" ? "right" : "left"}
        >
          {menu.kind === "callout" ? (
            <div className="space-y-1">
              {["POINTER", "DEF", "TIP", "WARN", "EXAM", "NOTE"].map((type) => (
                <button
                  key={type}
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => insertCallout(type, menu.selection)}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[10px] font-bold text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
                >
                  <Quote className="h-3 w-3" />
                  {type === "POINTER" ? "Pointer" : type}
                </button>
              ))}
            </div>
          ) : (
            <>
              <div className="mb-1 text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                {menu.kind === "color" ? "Text color" : "Highlight"}
              </div>
              <div className="grid grid-cols-5 gap-1">
                {NOTES_COLOR_PALETTE.map((swatch) => (
                  <button
                    key={swatch.hex}
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() =>
                      applyColor(menu.kind as "color" | "bg", swatch.hex, menu.selection)
                    }
                    title={swatch.name}
                    className={`h-7 rounded-md border transition hover:scale-105 ${
                      (menu.kind === "color"
                        ? prefs.textColor
                        : prefs.highlightColor
                      ).toLowerCase() === swatch.hex.toLowerCase()
                        ? "border-rpg-text ring-1 ring-rpg-text/40"
                        : "border-white/15"
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  />
                ))}
              </div>
              <div className="mt-2 flex items-center gap-1.5">
                <input
                  type="color"
                  value={
                    menu.kind === "color"
                      ? prefs.textColor
                      : prefs.highlightColor
                  }
                  onChange={(event) =>
                    applyColor(
                      menu.kind as "color" | "bg",
                      event.target.value,
                      menu.selection
                    )
                  }
                  aria-label="Custom color"
                  className="h-7 w-9 cursor-pointer rounded border border-rpg-border bg-transparent p-0.5"
                />
                <span className="min-w-0 flex-1 truncate font-mono text-[9px] text-rpg-text-dimmed">
                  {menu.kind === "color"
                    ? prefs.textColor
                    : prefs.highlightColor}
                </span>
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => clearColor(menu.selection)}
                  className="rounded-md border border-rpg-border bg-rpg-panel/50 px-1.5 py-1 text-[9px] font-bold text-rpg-text-dimmed transition hover:text-rpg-text"
                >
                  Clear
                </button>
              </div>
            </>
          )}
        </PortalPopover>
      )}
    </div>
  );
}
