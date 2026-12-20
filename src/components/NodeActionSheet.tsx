// Thumb-reachable mobile action sheet for a skill node.
import { useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  BookOpen,
  CheckCircle2,
  Circle,
  Flame,
  GitBranch,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import type { SkillNode } from "../types/tree";

interface NodeActionSheetProps {
  node: SkillNode;
  completed: boolean;
  rusty: boolean;
  locked: boolean;
  onClose: () => void;
  onOpen: () => void;
  onToggleComplete: () => void;
  onTrace: () => void;
  onToggleRusty: () => void;
  onAddChild: () => void;
  onDelete: () => void;
}

interface SheetRowProps {
  icon: ReactNode;
  label: string;
  hint?: string;
  tone?: "default" | "danger";
  disabled?: boolean;
  onClick: () => void;
}

function SheetRow({
  icon,
  label,
  hint,
  tone = "default",
  disabled = false,
  onClick,
}: SheetRowProps) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`flex min-h-[52px] w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-40 ${
        tone === "danger"
          ? "border-red/30 bg-red/5 text-red-400 hover:bg-red/10"
          : "border-rpg-border bg-rpg-panel/50 text-rpg-text hover:bg-rpg-panel-hover"
      }`}
    >
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
          tone === "danger"
            ? "border-red/30 bg-red/10"
            : "border-rpg-accent/30 bg-rpg-accent/10 text-rpg-accent"
        }`}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold">{label}</span>
        {hint && (
          <span className="block truncate text-xs text-rpg-text-dimmed">
            {hint}
          </span>
        )}
      </span>
    </button>
  );
}

export default function NodeActionSheet({
  node,
  completed,
  rusty,
  locked,
  onClose,
  onOpen,
  onToggleComplete,
  onTrace,
  onToggleRusty,
  onAddChild,
  onDelete,
}: NodeActionSheetProps) {
  const touchStartY = useRef<number | null>(null);

  return createPortal(
    <div className="fixed inset-0 z-[85] flex flex-col justify-end">
      <div
        className="action-sheet-backdrop absolute inset-0 bg-rpg-bg/80 backdrop-blur-sm"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Actions for ${node.title}`}
        onTouchStart={(event) => {
          touchStartY.current = event.touches[0]?.clientY ?? null;
        }}
        onTouchEnd={(event) => {
          const start = touchStartY.current;
          touchStartY.current = null;
          if (start === null) return;
          const end = event.changedTouches[0]?.clientY ?? start;
          if (end - start > 70) onClose();
        }}
        className="action-sheet-in relative max-h-[82dvh] w-full overflow-y-auto rounded-t-2xl border-t border-rpg-border bg-rpg-panel px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-rpg-border" />

        <div className="flex items-start gap-2 pb-3">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-bold text-rpg-text">
              {node.title}
            </h2>
            <p className="text-xs text-rpg-text-dimmed">
              {completed ? "Completed" : node.status} · {node.xp} XP
              {rusty ? " · Rusty" : ""}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close actions"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-rpg-text-dimmed hover:bg-rpg-panel-hover hover:text-rpg-text"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-2">
          <SheetRow
            icon={<BookOpen className="h-4 w-4" />}
            label="Open Study Sheet"
            hint="Video, notes, memory leaves"
            onClick={onOpen}
          />
          <SheetRow
            icon={
              completed ? (
                <Circle className="h-4 w-4" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )
            }
            label={completed ? "Mark Incomplete" : "Toggle Complete"}
            hint={locked ? "Complete prerequisites first" : undefined}
            disabled={locked && !completed}
            onClick={onToggleComplete}
          />
          <SheetRow
            icon={<GitBranch className="h-4 w-4" />}
            label="Trace Prerequisites"
            hint="Highlight the dependency path"
            onClick={onTrace}
          />
          <SheetRow
            icon={<Flame className="h-4 w-4" />}
            label={rusty ? "Clear Rusty" : "Mark Rusty"}
            hint={rusty ? "Refresh this skill's review" : "Send it to review"}
            onClick={onToggleRusty}
          />
          <SheetRow
            icon={<Plus className="h-4 w-4" />}
            label="Add Child Skill"
            onClick={onAddChild}
          />
          <SheetRow
            icon={<Trash2 className="h-4 w-4" />}
            label="Delete Skill"
            tone="danger"
            onClick={onDelete}
          />
        </div>
      </div>
    </div>,
    document.body
  );
}
