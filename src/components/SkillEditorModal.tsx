// Create or customize a skill node and its branch connections
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import type { SkillNode } from "../types/tree";
import { MAX_SKILL_XP } from "../utils/tree";

export interface SkillEditorValues {
  title: string;
  description: string;
  xp: number;
  prerequisites: string[];
  unlocks: string[];
}

interface SkillEditorModalProps {
  mode: "create" | "edit";
  node: SkillNode | null;
  allNodes: SkillNode[];
  onClose: () => void;
  onSave: (values: SkillEditorValues) => void;
  onDelete?: () => void;
}

interface ConnectionPickerProps {
  title: string;
  hint: string;
  icon: ReactNode;
  candidates: SkillNode[];
  selected: string[];
  onToggle: (nodeId: string) => void;
  emptyText: string;
}

function ConnectionPicker({
  title,
  hint,
  icon,
  candidates,
  selected,
  onToggle,
  emptyText,
}: ConnectionPickerProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-rpg-text-dimmed uppercase tracking-wider">
            {icon}
            {title}
          </div>
          <p className="text-[10px] text-rpg-text-dimmed mt-0.5">{hint}</p>
        </div>
        <span className="shrink-0 text-[10px] text-rpg-text-dimmed">
          {selected.length} selected
        </span>
      </div>

      {candidates.length === 0 ? (
        <p className="text-[11px] text-rpg-text-dimmed px-1">{emptyText}</p>
      ) : (
        <div className="max-h-[140px] overflow-y-auto rounded-xl border border-rpg-border bg-rpg-panel/40 p-1.5 space-y-0.5">
          {candidates.map((candidate) => {
            const isSelected = selected.includes(candidate.id);
            return (
              <button
                key={candidate.id}
                onClick={() => onToggle(candidate.id)}
                className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left text-xs transition ${
                  isSelected
                    ? "bg-rpg-accent/10 text-rpg-text"
                    : "text-rpg-text-dimmed hover:bg-rpg-panel-hover hover:text-rpg-text"
                }`}
              >
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                    isSelected
                      ? "border-rpg-accent bg-rpg-accent/20 text-rpg-accent"
                      : "border-rpg-border"
                  }`}
                >
                  {isSelected && <Check className="h-3 w-3" />}
                </span>
                <span className="truncate">{candidate.title}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function SkillEditorModal({
  mode,
  node,
  allNodes,
  onClose,
  onSave,
  onDelete,
}: SkillEditorModalProps) {
  const [title, setTitle] = useState(node?.title ?? "");
  const [description, setDescription] = useState(node?.description ?? "");
  const [xp, setXp] = useState(String(node?.xp ?? 100));
  const [prerequisites, setPrerequisites] = useState<string[]>(
    node?.prerequisites ?? []
  );
  const [unlocks, setUnlocks] = useState<string[]>(() =>
    node
      ? allNodes
          .filter((candidate) => candidate.prerequisites.includes(node.id))
          .map((candidate) => candidate.id)
      : []
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const isEdit = mode === "edit";
  const candidates = allNodes.filter((candidate) => candidate.id !== node?.id);
  const xpValue = Number(xp);
  const canSave =
    title.trim().length > 0 &&
    Number.isFinite(xpValue) &&
    xpValue >= 0 &&
    xpValue <= MAX_SKILL_XP;

  const togglePrerequisite = (nodeId: string) => {
    setPrerequisites((previous) =>
      previous.includes(nodeId)
        ? previous.filter((id) => id !== nodeId)
        : [...previous, nodeId]
    );
    setUnlocks((previous) => previous.filter((id) => id !== nodeId));
  };

  const toggleUnlock = (nodeId: string) => {
    setUnlocks((previous) =>
      previous.includes(nodeId)
        ? previous.filter((id) => id !== nodeId)
        : [...previous, nodeId]
    );
    setPrerequisites((previous) => previous.filter((id) => id !== nodeId));
  };

  const handleSave = () => {
    if (!canSave) return;
    onSave({
      title: title.trim(),
      description: description.trim(),
      xp: Math.min(MAX_SKILL_XP, xpValue),
      prerequisites,
      unlocks,
    });
  };

  return createPortal(
    <div className="fixed inset-0 z-[80]">
      <div
        className="absolute inset-0 bg-rpg-bg/70 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[560px] max-w-[calc(100vw-2rem)] max-h-[88vh] rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl flex flex-col">
        <div className="p-4 border-b border-rpg-border flex items-center justify-between">
          <h2 className="text-sm font-bold text-rpg-text tracking-tight flex items-center gap-1.5">
            {isEdit ? (
              <Pencil className="h-4 w-4 text-rpg-accent" />
            ) : (
              <Plus className="h-4 w-4 text-rpg-accent" />
            )}
            {isEdit ? "Customize Skill" : "Add Skill"}
          </h2>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-lg hover:bg-rpg-panel-hover flex items-center justify-center text-rpg-text-dimmed hover:text-rpg-text transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          <div className="space-y-2">
            <label className="text-[11px] font-bold text-rpg-text-dimmed uppercase tracking-wider">
              Skill name
            </label>
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Advanced SQL Joins"
              className="w-full p-3 rounded-xl border border-rpg-border bg-rpg-panel/40 text-rpg-text text-sm focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
            />
          </div>

          <div className="space-y-2">
            <label className="text-[11px] font-bold text-rpg-text-dimmed uppercase tracking-wider">
              Description
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="What will you learn in this skill?"
              className="w-full p-3 rounded-xl border border-rpg-border bg-rpg-panel/40 text-rpg-text text-sm focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition resize-none"
            />
          </div>

          <div className="space-y-2">
            <label className="text-[11px] font-bold text-rpg-text-dimmed uppercase tracking-wider">
              XP reward
            </label>
            <input
              type="number"
              min={0}
              max={MAX_SKILL_XP}
              value={xp}
              onChange={(e) => setXp(e.target.value)}
              className="w-full p-3 rounded-xl border border-rpg-border bg-rpg-panel/40 text-rpg-text text-sm focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
            />
            <p className="text-[10px] text-rpg-text-dimmed">
              Maximum {MAX_SKILL_XP} XP per skill.
            </p>
          </div>

          <div className="rounded-xl border border-rpg-border bg-rpg-panel/20 p-3 space-y-4">
            <div className="text-[10px] font-bold text-rpg-text-dimmed uppercase tracking-wider">
              Branch connections
            </div>

            <ConnectionPicker
              title="Incoming arrows"
              hint="This skill unlocks after the selected skills."
              icon={<ArrowDownLeft className="h-3.5 w-3.5 text-cyan-400" />}
              candidates={candidates}
              selected={prerequisites}
              onToggle={togglePrerequisite}
              emptyText="Add more skills first to connect this one to a branch."
            />

            <ConnectionPicker
              title="Outgoing arrows"
              hint="This skill unlocks the selected skills."
              icon={<ArrowUpRight className="h-3.5 w-3.5 text-rpg-success" />}
              candidates={candidates}
              selected={unlocks}
              onToggle={toggleUnlock}
              emptyText="Add more skills first to create an outgoing branch."
            />
          </div>
        </div>

        <div className="p-4 border-t border-rpg-border flex items-center justify-between gap-2">
          {isEdit && onDelete ? (
            <button
              onClick={onDelete}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red/30 bg-red/5 text-[11px] font-medium text-red-400 hover:bg-red/10 hover:border-red/50 transition"
            >
              <Trash2 className="h-4 w-4" /> Delete
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[11px] font-medium text-rpg-text hover:bg-rpg-panel-hover transition"
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={!canSave}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[11px] font-medium text-rpg-accent hover:bg-rpg-accent/20 disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              <Save className="h-4 w-4" />
              {isEdit ? "Save Changes" : "Add Skill"}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
