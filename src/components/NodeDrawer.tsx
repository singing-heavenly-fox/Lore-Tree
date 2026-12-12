// Slide-out side panel for notes, links, and "Mark Complete"
import React from "react";
import { SkillNode } from "../types/tree";

interface NodeDrawerProps {
  node: SkillNode | null;
  isOpen: boolean;
  onClose: () => void;
  onSaveNotes: (notes: string) => void;
  onAddLink: (link: string) => void;
  onRemoveLink: (link: string) => void;
  onMarkComplete: () => void;
  isCompleted: boolean;
}

export default function NodeDrawer({
  node,
  isOpen,
  onClose,
  onSaveNotes,
  onAddLink,
  onRemoveLink,
  onMarkComplete,
  isCompleted,
}: NodeDrawerProps) {
  if (!isOpen || !node) return null;

  const [newLink, setNewLink] = React.useState("");

  return (
    <div
      className={`fixed inset-0 z-50 ${isOpen ? "" : "hidden"}`}
    >
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm onClose" onClick={onClose} />
      <div className="absolute right-0 top-0 bottom-0 w-80 bg-gray-900 border-l border-gray-700 shadow-2xl flex flex-col">
        <div className="p-4 border-b border-gray-700 flex items-center justify-between">
          <h2 className="text-lg font-bold">{node.title}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-white">
            ✕
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1">
          <div className="mb-6">
            <label className="block text-xs font-medium text-gray-400 mb-2">
              Notes
            </label>
            <textarea
              value={node.notes}
              onChange={(e) => onSaveNotes(e.target.value)}
              className="w-full p-3 rounded bg-gray-800 border border-gray-600 text-white focus:outline-none focus:border-indigo-500"
              rows={6}
            />
          </div>

          <div className="mb-6">
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-medium text-gray-400">Links</label>
              <span className="text-xs text-indigo-400">{node.links.length} saved</span>
            </div>
            <div className="flex gap-2 mb-3">
              <input
                value={newLink}
                onChange={(e) => setNewLink(e.target.value)}
                onKeyPress={(e) => {
                  if (e.key === "Enter" && newLink.trim()) {
                    onAddLink(newLink.trim());
                    setNewLink("");
                  }
                }}
                placeholder="Add a link..."
                className="flex-1 p-2 rounded bg-gray-800 border border-gray-600 text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div className="space-y-2">
              {node.links.map((link, i) => (
                <div key={i} className="flex items-center justify-between p-2 rounded bg-gray-800 border border-gray-600">
                  <a
                    href={link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-indigo-400 hover:underline truncate max-w-[140px]"
                  >
                    {link}
                  </a>
                  <button
                    onClick={() => onRemoveLink(link)}
                    className="text-red-400 hover:text-red-300"
                  >
                    ╳
                  </button>
                </div>
              ))}
            </div>
          </div>

          <button
            onClick={onMarkComplete}
            disabled={isCompleted}
            className={`w-full py-3 rounded-lg font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-all ${
              isCompleted
                ? "bg-gray-700 text-gray-500"
                : "bg-indigo-600 text-white hover:bg-indigo-500 shadow-lg"
            }`}
          >
            {isCompleted ? "Already Completed" : "Mark Complete"}
          </button>
        </div>

        <div className="p-4 border-t border-gray-700 text-xs text-gray-500 text-center">
          XP reward: {node.xp}
        </div>
      </div>
    </div>
  );
}
