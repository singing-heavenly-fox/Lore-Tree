// Chapter / Phase editor used by the canvas toolbar and bulk action bar.
import { useMemo, useState } from "react";
import { Check, Loader2, Plus, Sparkles, Trash2, X, Palette } from "lucide-react";
import type { SkillChapter, SkillNode } from "../types/tree";
import {
  PHASE_COLOR_TOKENS as COLOR_TOKENS,
  PHASE_PALETTE,
  getPhasePaletteToken,
} from "../utils/phaseColors";

interface ChapterEditorModalProps {
  chapters: SkillChapter[];
  nodes: SkillNode[];
  initialChapterId?: string;
  selectedNodeIds: string[];
  onSave: (chapter: SkillChapter) => void;
  onDelete: (chapterId: string) => void;
  onClose: () => void;
  onSuggestPhases?: () => Promise<{
    chapters: SkillChapter[];
    usedAi: boolean;
  }>;
  onReplaceChapters?: (chapters: SkillChapter[]) => void;
  onAutoColorChapters?: (chapters: SkillChapter[]) => void;
}

function newChapterId(): string {
  return `chapter-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

export default function ChapterEditorModal({
  chapters,
  nodes,
  initialChapterId,
  selectedNodeIds,
  onSave,
  onDelete,
  onClose,
  onSuggestPhases,
  onReplaceChapters,
  onAutoColorChapters,
}: ChapterEditorModalProps) {
  const initial = chapters.find((chapter) => chapter.id === initialChapterId);
  const [editingId, setEditingId] = useState<string | undefined>(
    initialChapterId
  );
  const [title, setTitle] = useState(initial?.title ?? "");
  const [colorToken, setColorToken] = useState(
    initial?.colorToken ?? "accent"
  );
  const [nodeIds, setNodeIds] = useState<string[]>(
    initial
      ? [...new Set([...initial.nodeIds, ...selectedNodeIds])]
      : selectedNodeIds
  );
  const [nodeQuery, setNodeQuery] = useState("");
  const [suggesting, setSuggesting] = useState(false);
  const [suggestions, setSuggestions] = useState<SkillChapter[] | null>(null);
  const [suggestNotice, setSuggestNotice] = useState("");

  const selectChapter = (chapter: SkillChapter) => {
    setEditingId(chapter.id);
    setTitle(chapter.title);
    setColorToken(chapter.colorToken ?? "accent");
    setNodeIds([...new Set([...chapter.nodeIds, ...selectedNodeIds])]);
  };

  const resetForm = () => {
    setEditingId(undefined);
    setTitle("");
    setColorToken("accent");
    setNodeIds(selectedNodeIds);
  };

  const filteredNodes = useMemo(() => {
    const query = nodeQuery.trim().toLowerCase();
    return nodes
      .filter(
        (node) =>
          !query ||
          node.title.toLowerCase().includes(query) ||
          node.description.toLowerCase().includes(query)
      )
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [nodes, nodeQuery]);

  const save = () => {
    const trimmed = title.trim();
    if (!trimmed) return;
    onSave({
      id: editingId ?? newChapterId(),
      title: trimmed,
      colorToken,
      nodeIds,
    });
  };

  const suggest = async () => {
    if (!onSuggestPhases) return;
    setSuggesting(true);
    setSuggestNotice("");
    try {
      const result = await onSuggestPhases();
      setSuggestions(result.chapters);
      setSuggestNotice(
        result.usedAi
          ? `AI suggested ${result.chapters.length} phase(s).`
          : `AI unavailable; showing ${result.chapters.length} local phase(s).`
      );
    } catch {
      setSuggestNotice("Could not generate phases.");
    } finally {
      setSuggesting(false);
    }
  };

  const autoColor = () => {
    if (!onAutoColorChapters) return;
    const colored = chapters.map((chapter, index) => ({
      ...chapter,
      colorToken: getPhasePaletteToken(index),
    }));
    onAutoColorChapters(colored);
    setSuggestNotice(
      `Auto-colored ${colored.length} phase(s) with distinct palette colors.`
    );
  };

  return (
    <div className="fixed inset-0 z-[96] flex items-center justify-center bg-rpg-bg/80 p-4 backdrop-blur-sm">
      <div className="absolute inset-0" onClick={onClose} />
      <div className="relative flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl max-md:h-[100dvh] max-md:max-h-none max-md:max-w-none max-md:rounded-none max-md:border-0">
        <div className="flex shrink-0 items-center gap-2 border-b border-rpg-border px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-bold text-rpg-text">Phase Zones</h2>
            <p className="text-[10px] text-rpg-text-dimmed">
              Group skills into a labelled chapter frame.
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close phase editor"
            className="flex h-11 w-11 items-center justify-center rounded-lg text-rpg-text-dimmed hover:bg-rpg-panel-hover hover:text-rpg-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {(suggestNotice || suggestions) && (
            <div className="mb-3 space-y-2">
              {suggestNotice && (
                <p className="text-[10px] text-rpg-text-dimmed">
                  {suggestNotice}
                </p>
              )}
              {suggestions && (
                <div className="rounded-lg border border-rpg-accent/30 bg-rpg-accent/5 p-2">
                  <div className="space-y-1">
                    {suggestions.map((chapter) => (
                      <div
                        key={chapter.id}
                        className="flex items-center gap-2 text-[10px] font-bold text-rpg-text-dimmed"
                      >
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{
                            backgroundColor: COLOR_TOKENS.find(
                              (token) => token.id === chapter.colorToken
                            )?.color,
                          }}
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {chapter.title}
                        </span>
                        <span className="shrink-0 text-[9px] opacity-60">
                          {chapter.nodeIds.length}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 flex justify-end gap-2">
                    <button
                      onClick={() => setSuggestions(null)}
                      className="rounded-md border border-rpg-border bg-rpg-panel/50 px-2.5 py-1.5 text-[9px] font-bold text-rpg-text-dimmed"
                    >
                      Discard
                    </button>
                    <button
                      onClick={() => {
                        onReplaceChapters?.(suggestions);
                      }}
                      className="rounded-md border border-rpg-success/40 bg-rpg-success/10 px-3 py-1.5 text-[9px] font-bold text-rpg-success"
                    >
                      Apply phases
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {chapters.length > 0 && (
            <div className="mb-3 space-y-1">
              <div className="text-[8px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                Existing phases
              </div>
              {chapters.map((chapter) => {
                const token = COLOR_TOKENS.find(
                  (item) => item.id === chapter.colorToken
                );
                return (
                  <button
                    key={chapter.id}
                    onClick={() => selectChapter(chapter)}
                    className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-[10px] font-bold transition ${
                      editingId === chapter.id
                        ? "border-rpg-accent/50 bg-rpg-accent/10 text-rpg-accent"
                        : "border-rpg-border bg-rpg-panel/40 text-rpg-text-dimmed hover:text-rpg-text"
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: token?.color ?? "var(--accent-primary)" }}
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {chapter.title}
                    </span>
                    <span className="shrink-0 text-[9px] opacity-70">
                      {chapter.nodeIds.length}
                    </span>
                  </button>
                );
              })}
              <button
                onClick={resetForm}
                className="flex w-full items-center justify-center gap-1 rounded-lg border border-dashed border-rpg-border px-2.5 py-2 text-[9px] font-bold text-rpg-text-dimmed hover:text-rpg-text"
              >
                <Plus className="h-3 w-3" /> New Phase
              </button>
            </div>
          )}

          <div className="space-y-3">
            <label className="block">
              <span className="text-[8px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                Phase title
              </span>
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Phase 1: Foundations"
                className="mt-1 w-full rounded-lg border border-rpg-border bg-rpg-panel/50 px-2.5 py-2 text-xs text-rpg-text placeholder:text-rpg-text-dimmed focus:border-rpg-accent/60 focus:outline-none"
              />
            </label>

            <div>
              <div className="text-[8px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                Color
              </div>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {COLOR_TOKENS.map((token) => (
                  <button
                    key={token.id}
                    onClick={() => setColorToken(token.id)}
                    className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[9px] font-bold transition ${
                      colorToken === token.id
                        ? "border-rpg-accent/60 bg-rpg-accent/10 text-rpg-accent"
                        : "border-rpg-border bg-rpg-panel/40 text-rpg-text-dimmed"
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: token.color }}
                    />
                    {token.label}
                  </button>
                ))}
                {PHASE_PALETTE.map((token) => (
                  <button
                    key={token.id}
                    onClick={() => setColorToken(token.id)}
                    className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[9px] font-bold transition ${
                      colorToken === token.id
                        ? "border-rpg-accent/60 bg-rpg-accent/10 text-rpg-accent"
                        : "border-rpg-border bg-rpg-panel/40 text-rpg-text-dimmed"
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: token.color }}
                    />
                    {token.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[8px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                  Skills in this phase
                </span>
                <span className="flex gap-1">
                  <button
                    onClick={() =>
                      setNodeIds((previous) => [
                        ...new Set([
                          ...previous,
                          ...filteredNodes.map((node) => node.id),
                        ]),
                      ])
                    }
                    className="rounded border border-rpg-border bg-rpg-panel/40 px-1.5 py-0.5 text-[8px] font-bold text-rpg-text-dimmed hover:text-rpg-text"
                  >
                    All
                  </button>
                  <button
                    onClick={() => setNodeIds([])}
                    className="rounded border border-rpg-border bg-rpg-panel/40 px-1.5 py-0.5 text-[8px] font-bold text-rpg-text-dimmed hover:text-rpg-text"
                  >
                    Clear
                  </button>
                </span>
              </div>
              <input
                value={nodeQuery}
                onChange={(event) => setNodeQuery(event.target.value)}
                placeholder="Search skills…"
                className="mt-1 w-full rounded-lg border border-rpg-border bg-rpg-panel/50 px-2.5 py-1.5 text-[10px] text-rpg-text placeholder:text-rpg-text-dimmed focus:border-rpg-accent/60 focus:outline-none"
              />
              <div className="mt-1 max-h-44 overflow-y-auto rounded-lg border border-rpg-border bg-rpg-panel/40 p-1">
                {filteredNodes.length === 0 ? (
                  <p className="px-2 py-2 text-[10px] text-rpg-text-dimmed">
                    No skills match.
                  </p>
                ) : (
                  filteredNodes.map((skill) => {
                    const checked = nodeIds.includes(skill.id);
                    return (
                      <button
                        key={skill.id}
                        onClick={() =>
                          setNodeIds((previous) =>
                            checked
                              ? previous.filter((id) => id !== skill.id)
                              : [...previous, skill.id]
                          )
                        }
                        className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[10px] font-bold transition ${
                          checked
                            ? "bg-rpg-accent/15 text-rpg-accent"
                            : "text-rpg-text-dimmed hover:bg-rpg-panel-hover hover:text-rpg-text"
                        }`}
                      >
                        <span
                          className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                            checked
                              ? "border-rpg-accent bg-rpg-accent/20"
                              : "border-rpg-border"
                          }`}
                        >
                          {checked && <Check className="h-2.5 w-2.5" />}
                        </span>
                        <span className="min-w-0 flex-1 truncate">
                          {skill.title}
                        </span>
                        <span className="shrink-0 text-[8px] uppercase opacity-60">
                          {skill.status}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div className="rounded-lg border border-rpg-border bg-rpg-panel/40 px-3 py-2 text-[10px] text-rpg-text-dimmed">
              <b className="text-rpg-text">{nodeIds.length}</b> skill
              {nodeIds.length === 1 ? "" : "s"} in this phase
              {selectedNodeIds.length > 0 && (
                <span className="block text-[9px]">
                  {selectedNodeIds.length} selected skill
                  {selectedNodeIds.length === 1 ? "" : "s"} will be added.
                </span>
              )}
            </div>
        </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-rpg-border p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] md:pb-4">
          {editingId && (
            <button
              onClick={() => {
                onDelete(editingId);
              }}
              className="flex min-h-[44px] items-center gap-1.5 rounded-lg border border-red/35 bg-red/5 px-3 py-2 text-[10px] font-bold text-red-400 hover:bg-red/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          )}
          {onSuggestPhases && (
            <button
              onClick={() => void suggest()}
              disabled={suggesting}
              className="flex min-h-[44px] items-center gap-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 px-3 py-2 text-[10px] font-bold text-rpg-accent transition hover:bg-rpg-accent/20 disabled:opacity-50"
            >
              {suggesting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              AI Suggest
            </button>
          )}
          {onAutoColorChapters && (
            <button
              onClick={autoColor}
              className="flex min-h-[44px] items-center gap-1.5 rounded-lg border border-rpg-border bg-rpg-panel/50 px-3 py-2 text-[10px] font-bold text-rpg-text transition hover:bg-rpg-panel-hover"
            >
              <Palette className="h-3.5 w-3.5 shrink-0" />
              Auto-Color Phases
            </button>
          )}
          <div className="ml-auto flex gap-2">
            <button
              onClick={onClose}
              className="min-h-[44px] rounded-lg border border-rpg-border bg-rpg-panel/50 px-3 py-2 text-[10px] font-bold text-rpg-text-dimmed hover:text-rpg-text"
            >
              Cancel
            </button>
            <button
              onClick={save}
              disabled={!title.trim()}
              className="min-h-[44px] rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 px-4 py-2 text-[10px] font-bold text-rpg-accent transition hover:bg-rpg-accent/20 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Save Phase
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
