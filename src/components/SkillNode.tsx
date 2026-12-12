// Custom RPG-styled node card (Locked / Available / Completed)
import React from "react";
import { Handle, Position } from "reactflow";
import { SkillNode } from "../types/tree";

interface SkillNodeProps {
  data: { label: string; node: SkillNode };
}

export default function SkillNode({ data }: SkillNodeProps) {
  const { node } = data;

  const statusColors: Record<SkillNode["status"], string> = {
    Locked: "bg-gray-700 border-gray-500 text-gray-300",
    Available: "bg-indigo-600/20 border-indigo-500 text-indigo-100",
    Completed: "bg-emerald-500/20 border-emerald-500 text-emerald-100",
  };

  return (
    <div
      className={`w-56 p-4 rounded-xl border shadow relative overflow-hidden ${statusColors[node.status]}`}
    >
      <div className="absolute top-0 left-0 right-0 h-1" />
      <h3 className="text-sm font-semibold mb-1">{node.title}</h3>
      <p className="text-xs text-opacity-70 mb-3 line-clamp-2">{node.description}</p>
      <div className="flex items-center justify-between text-[10px] mb-2">
        <span>XP {node.xp}</span>
        <span className="text-capitalize">{node.status}</span>
      </div>
      <Handle type="source" position={Position.Right} id="right" />
      <Handle type="target" position={Position.Left} id="left" />
    </div>
  );
}
