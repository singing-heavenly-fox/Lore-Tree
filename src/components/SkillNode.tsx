// Custom RPG-styled node card (Locked / Available / Completed)
import { Handle, Position } from "@xyflow/react";
import { Crown } from "lucide-react";
import type { SkillNode } from "../types/tree";

interface SkillNodeProps {
  data: { label: string; node: SkillNode };
}

export default function SkillNode({ data }: SkillNodeProps) {
  const { node } = data;

  const statusConfig: Record<
    SkillNode["status"],
    { border: string; bg: string; glow: string; text: string; cursor: string }
  > = {
    Locked: {
      border: "border-rpg-border/60",
      bg: "bg-rpg-panel/60",
      glow: "shadow-[0_0_14px_rgba(75,85,99,0.25)]",
      text: "text-rpg-text-dimmed",
      cursor: "cursor-pointer hover:border-rpg-border-hover hover:shadow-[0_0_20px_rgba(75,85,99,0.35)]",
    },
    Available: {
      border: "border-[color:var(--color-rpg-accent)]",
      bg: "bg-[var(--color-rpg-accent-glow)]",
      glow: "shadow-[0_0_22px_var(--color-rpg-accent-glow)] ring-1 ring-[color:var(--color-rpg-accent)]",
      text: "text-[color:var(--color-rpg-accent)]",
      cursor: "cursor-pointer hover:shadow-[0_0_28px_var(--color-rpg-accent-glow)] hover:border-[color:var(--color-rpg-accent)]",
    },
    Completed: {
      border: "border-[color:var(--color-rpg-success)]",
      bg: "bg-[var(--color-rpg-success-glow)]",
      glow: "shadow-[0_0_18px_var(--color-rpg-success-glow)] ring-1 ring-[color:var(--color-rpg-success)]",
      text: "text-rpg-text",
      cursor: "cursor-pointer hover:shadow-[0_0_24px_var(--color-rpg-success-glow)]",
    },
  };

  const s = statusConfig[node.status];
  const isMastered = node.mastered === true;
  const borderClass = isMastered ? "border-yellow-400" : s.border;
  const glowClass = isMastered
    ? "shadow-[0_0_30px_rgba(251,191,36,0.4)] ring-2 ring-yellow-400/60"
    : s.glow;
  const bgClass = isMastered ? "bg-yellow-400/5" : s.bg;
  const flourishGlow = isMastered
    ? "shadow-[0_0_12px_rgba(251,191,36,0.45)]"
    : node.status === "Available"
      ? "shadow-[0_0_12px_var(--color-rpg-accent-glow)]"
      : "";

  return (
    <div
      className={`group w-[260px] select-none rounded-2xl border p-5 relative overflow-hidden ${bgClass} ${borderClass} ${glowClass} ${s.cursor} transition-all duration-300 hover:-translate-y-0.5`}
    >
      <div
        className="absolute top-0 left-0 right-0 h-1.5"
        style={{
          background: isMastered
            ? "linear-gradient(90deg, transparent, #fbbf24, transparent)"
            : node.status === "Locked"
              ? "var(--color-rpg-border)"
              : node.status === "Available"
                ? "linear-gradient(90deg, transparent, var(--color-rpg-accent), transparent)"
                : "linear-gradient(90deg, transparent, var(--color-rpg-success), transparent)",
        }}
      />
      {/* Glowing corner flourishes */}
      <div className={`absolute top-2 left-2 w-3 h-3 border-t border-l ${borderClass} ${flourishGlow}`} />
      <div className={`absolute top-2 right-2 w-3 h-3 border-t border-r ${borderClass} ${flourishGlow}`} />
      <div className={`absolute bottom-2 left-2 w-3 h-3 border-b border-l ${borderClass} ${flourishGlow}`} />
      <div className={`absolute bottom-2 right-2 w-3 h-3 border-b border-r ${borderClass} ${flourishGlow}`} />

      <div className="flex items-center gap-2 mb-1">
        <h3
          className={`text-sm font-semibold tracking-tight truncate ${
            isMastered ? "text-yellow-200" : s.text
          }`}
          title={node.title}
        >
          {node.title}
        </h3>
        {isMastered ? (
          <span
            title="Mastered"
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-yellow-400/15 text-yellow-300 border border-yellow-400/40"
          >
            <Crown className="h-3 w-3" />
          </span>
        ) : (
          node.status === "Completed" && (
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-rpg-success/20 text-rpg-success text-[10px] font-bold border border-rpg-success/40">
              ✔
            </span>
          )
        )}
      </div>

      <p className="text-[11.5px] text-rpg-text-dimmed mb-3 line-clamp-3 leading-snug">
        {node.description}
      </p>

      <div className="flex items-center justify-between mb-3">
        <span className="text-[10px] font-bold tracking-wider text-rpg-text-dimmed uppercase">
          XP {node.xp}
        </span>
        <span
          className={`text-[10px] font-bold tracking-wider uppercase rounded px-2 py-0.5 border ${
            isMastered
              ? "border-yellow-400 text-yellow-300 bg-yellow-400/10"
              : node.status === "Locked"
                ? "border-rpg-border text-rpg-text-dimmed bg-rpg-panel"
                : node.status === "Available"
                  ? "border-rpg-accent text-rpg-accent bg-rpg-accent/30"
                  : "border-rpg-success text-rpg-success bg-rpg-success/20"
          }`}
        >
          {isMastered ? "Mastered" : node.status}
        </span>
      </div>

      <div className="mt-2 pt-2 border-t border-rpg-border/30 flex items-center justify-between">
        <span className="text-[10px] text-rpg-text-dimmed">
          {node.prerequisites.length > 0
            ? `${node.prerequisites.length} prerequisite${node.prerequisites.length > 1 ? "s" : ""}`
            : "No prerequisites"}
        </span>
      </div>

      <Handle type="source" position={Position.Bottom} id="bottom" />
      <Handle type="target" position={Position.Top} id="top" />
    </div>
  );
}
