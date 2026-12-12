// Custom RPG-styled node card (Locked / Available / Completed)
import { Handle, Position } from "@xyflow/react";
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
      cursor: "cursor-not-allowed",
    },
    Available: {
      border: "border-cyan-500/60",
      bg: "bg-cyan-500/5",
      glow: "shadow-[0_0_22px_rgba(6,182,212,0.35)] ring-1 ring-cyan-500/50",
      text: "text-cyan-300",
      cursor: "cursor-pointer hover:shadow-[0_0_28px_rgba(6,182,212,0.45)] hover:border-cyan-400/70",
    },
    Completed: {
      border: "border-rpg-success/50",
      bg: "bg-rpg-success-glow",
      glow: "shadow-[0_0_18px_rgba(52,211,153,0.25)] ring-1 ring-rpg-success/40",
      text: "text-rpg-text",
      cursor: "cursor-pointer hover:shadow-[0_0_24px_rgba(52,211,153,0.35)]",
    },
  };

  const s = statusConfig[node.status];

  return (
    <div
      className={`w-[260px] rounded-2xl border p-5 relative overflow-hidden ${s.bg} ${s.border} ${s.glow} ${s.cursor} transition-all duration-300`}
    >
      <div className="absolute top-0 left-0 right-0 h-1.5" />
      {/* Glowing corner flourishes */}
      <div className={`absolute top-2 left-2 w-3 h-3 border-t border-l ${s.border} ${node.status === "Available" ? "shadow-[0_0_12px_rgba(6,182,212,0.45)]" : ""}`} />
      <div className={`absolute top-2 right-2 w-3 h-3 border-t border-r ${s.border} ${node.status === "Available" ? "shadow-[0_0_12px_rgba(6,182,212,0.45)]" : ""}`} />
      <div className={`absolute bottom-2 left-2 w-3 h-3 border-b border-l ${s.border} ${node.status === "Available" ? "shadow-[0_0_12px_rgba(6,182,212,0.45)]" : ""}`} />
      <div className={`absolute bottom-2 right-2 w-3 h-3 border-b border-r ${s.border} ${node.status === "Available" ? "shadow-[0_0_12px_rgba(6,182,212,0.45)]" : ""}`} />

      <div className="flex items-center gap-2 mb-1">
        <h3 className="text-sm font-semibold tracking-tight {s.text}">
          {node.title}
        </h3>
        {node.status === "Completed" && (
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-rpg-success/20 text-rpg-success text-[10px] font-bold border border-rpg-success/40">
            ✔
          </span>
        )}
        {node.status === "Available" && (
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-cyan-500/10 text-cyan-400 text-[10px] font-bold border border-cyan-500/50 shadow-[0_0_10px_rgba(6,182,212,0.35)]">
            READY
          </span>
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
            node.status === "Locked"
              ? "border-rpg-border text-rpg-text-dimmed bg-rpg-panel"
              : node.status === "Available"
              ? "border-rpg-accent text-rpg-accent bg-rpg-accent/30"
              : "border-rpg-success text-rpg-success bg-rpg-success/20"
          }`}
        >
          {node.status}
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
