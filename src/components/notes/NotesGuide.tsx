// Shared formatting cheat sheet for the ? popover.
const SECTIONS: { title: string; rows: [string, string][] }[] = [
  {
    title: "Text",
    rows: [
      ["**bold**", "Bold"],
      ["*italic*", "Italic"],
      ["++underline++", "Underline"],
      ["~~strike~~", "Strikethrough"],
      ["^sup^ / ~sub~", "Superscript / subscript"],
      ["==highlight==", "Quick highlight"],
      ["`code`", "Inline code"],
      ["[label](https://...)", "Safe link"],
    ],
  },
  {
    title: "Colors",
    rows: [
      ["{color:#38bdf8}text{/color}", "Text color"],
      ["{bg:#fde047}text{/bg}", "Highlight pill"],
      ["#fff or #ffffff", "3 or 6 digit hex"],
    ],
  },
  {
    title: "Callouts",
    rows: [
      ["> text", "Pointer"],
      ["> [!DEF] Title", "Definition"],
      ["> [!TIP] Title", "Tip"],
      ["> [!WARN] Edge case", "Warning"],
      ["> [!EXAM] Title", "Exam"],
      ["> [!NOTE] Title", "Note"],
    ],
  },
  {
    title: "Structure",
    rows: [
      ["| A | B |", "Table header"],
      ["| --- | --- |", "Table separator"],
      ["::: Solution", "Collapsible toggle"],
      [":::", "Close toggle"],
      ["- item / 1. item", "Bullet / numbered list"],
      ["  - nested", "2 spaces = nested"],
      ["- [ ] task", "Checklist"],
      ["---", "Divider"],
    ],
  },
  {
    title: "Code",
    rows: [
      ["```sql", "Fenced code with language"],
      ["```", "Close fence"],
    ],
  },
];

export default function NotesGuide() {
  return (
    <div className="space-y-3 text-[10px] text-rpg-text-dimmed">
      <p className="leading-relaxed">
        Formatting works in both the study drawer and the Lorebook. Code blocks
        and inline code are protected from every style rule.
      </p>

      {SECTIONS.map((section) => (
        <div key={section.title}>
          <div className="mb-1 text-[9px] font-bold uppercase tracking-wider text-rpg-accent">
            {section.title}
          </div>
          <div className="grid grid-cols-1 gap-y-1">
            {section.rows.map(([syntax, meaning]) => (
              <div key={syntax} className="flex items-baseline gap-2">
                <code className="shrink-0 rounded border border-rpg-border bg-rpg-bg px-1 py-0.5 font-mono text-[9px] text-rpg-accent">
                  {syntax}
                </code>
                <span className="min-w-0">{meaning}</span>
              </div>
            ))}
          </div>
        </div>
      ))}

      <div>
        <div className="mb-1 text-[9px] font-bold uppercase tracking-wider text-rpg-accent">
          Shortcuts
        </div>
        <div className="grid grid-cols-1 gap-y-1">
          <span>Ctrl/Cmd + B / I / U — bold, italic, underline</span>
          <span>Ctrl/Cmd + Shift + H — apply active highlight</span>
          <span>Tab / Shift + Tab — indent or outdent by 2 spaces</span>
          <span>Preview: drag-select prose to open quick color swatches</span>
        </div>
      </div>
    </div>
  );
}
