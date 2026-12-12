// Progress bar, XP counter, and "Import/Reset" buttons
import React from "react";

interface TopBarProps {
  completed: number;
  total: number;
  xp: number;
  onImport: () => void;
  onReset: () => void;
}

export default function TopBar({
  completed,
  total,
  xp,
  onImport,
  onReset,
}: TopBarProps) {
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);

  return (
    <div className="border-b border-gray-700 bg-gray-900/80 backdrop-blur sticky top-0 z-40 p-4 flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-white">Skill Tree</h1>
          <p className="text-xs text-gray-400">
            {completed} / {total} skills completed
          </p>
        </div>
        <div className="text-right">
          <div className="text-2xl font-bold text-indigo-400">{xp} XP</div>
        </div>
      </div>

      <div className="w-full bg-gray-700 rounded-full h-2.5 overflow-hidden">
        <div
          className="bg-indigo-500 h-full transition-all duration-500"
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="text-xs text-gray-400 text-right">{percent}% complete</p>

      <div className="flex gap-3">
        <button
          onClick={onImport}
          className="flex-1 py-2 px-4 rounded bg-gray-800 border border-gray-600 text-white text-sm hover:bg-gray-700 transition"
        >
          Import
        </button>
        <button
          onClick={onReset}
          className="flex-1 py-2 px-4 rounded bg-gray-800 border border-gray-600 text-white text-sm hover:bg-gray-700 transition"
        >
          Reset
        </button>
      </div>
    </div>
  );
}
