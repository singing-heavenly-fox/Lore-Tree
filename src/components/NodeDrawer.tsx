// Slide-out side panel for notes, links, and "Mark Complete"
import { useState } from "react";
import {
  ArrowRight,
  CheckCircle,
  ExternalLink,
  Link,
  Lock,
  Pencil,
  Save,
  Trash2,
  Zap,
} from "lucide-react";
import type { SkillNode } from "../types/tree";

interface NodeDrawerProps {
  node: SkillNode | null;
  isOpen: boolean;
  onClose: () => void;
  onSaveNotes: (notes: string) => void;
  onAddLink: (link: string) => void;
  onRemoveLink: (link: string) => void;
  resourceUrl: string;
  onSaveResourceUrl: (url: string) => void;
  onEditSkill: () => void;
  onDeleteSkill: () => void;
  onChallenge: () => void;
  onMarkComplete: () => void;
  isCompleted: boolean;
  isLocked: boolean;
}

export default function NodeDrawer({
  node,
  isOpen,
  onClose,
  onSaveNotes,
  onAddLink,
  onRemoveLink,
  resourceUrl,
  onSaveResourceUrl,
  onEditSkill,
  onDeleteSkill,
  onChallenge,
  onMarkComplete,
  isCompleted,
  isLocked,
}: NodeDrawerProps) {
  const [newLink, setNewLink] = useState("");

  if (!isOpen || !node) return null;

  return (
    <div className="fixed inset-0 z-50">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />
      <div className="absolute right-0 top-0 bottom-0 w-full sm:w-[420px] bg-rpg-panel border-l border-rpg-border shadow-2xl flex flex-col transition-transform">
        <div className="p-4 sm:p-5 border-b border-rpg-border flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent">
              <ArrowRight className="h-5 w-5" />
            </div>
            <h2 className="text-base sm:text-lg font-bold text-rpg-text tracking-tight truncate">
              {node.title}
            </h2>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={onEditSkill}
              title="Customize skill"
              className="w-8 h-8 rounded-lg hover:bg-rpg-accent/10 flex items-center justify-center text-rpg-text-dimmed hover:text-rpg-accent transition"
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-lg hover:bg-rpg-panel-hover flex items-center justify-center text-rpg-text-dimmed hover:text-rpg-text transition"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-6">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-rpg-border bg-rpg-panel/50">
            <span className="text-[10px] font-bold text-rpg-text-dimmed uppercase tracking-wider">
              XP Reward
            </span>
            <span className="text-sm font-bold text-rpg-accent">{node.xp}</span>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-rpg-text-dimmed uppercase tracking-wider">
                Notes
              </span>
              <span className="text-xs text-rpg-text-dimmed">auto-saved</span>
            </div>
            <textarea
              value={node.notes}
              onChange={(e) => onSaveNotes(e.target.value)}
              className="w-full min-h-[120px] p-3.5 rounded-xl border border-rpg-border bg-rpg-panel/40 text-rpg-text text-sm focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
              rows={6}
              placeholder="Jot down what you learned..."
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-rpg-text-dimmed uppercase tracking-wider">
                Resource URL
              </span>
              {resourceUrl && (
                <a
                  href={resourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 text-[10px] font-medium text-rpg-accent hover:text-rpg-accent/80 transition"
                >
                  <ExternalLink className="h-3 w-3" />
                  Open
                </a>
              )}
            </div>
            <div className="flex gap-2">
              <input
                value={resourceUrl}
                onChange={(e) => onSaveResourceUrl(e.target.value)}
                placeholder="https://youtube.com/watch?v=..."
                className="flex-1 p-3 rounded-xl border border-rpg-border bg-rpg-panel/40 text-rpg-text text-sm focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
              />
              {resourceUrl && (
                <button
                  onClick={() => onSaveResourceUrl("")}
                  title="Clear resource URL"
                  className="px-3 rounded-xl border border-rpg-border bg-rpg-panel/40 text-rpg-text-dimmed hover:text-red-400 hover:bg-red/10 transition"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
            <p className="text-[10px] text-rpg-text-dimmed">
              Saved for this node and kept in your browser.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-rpg-text-dimmed uppercase tracking-wider">
                Reference Links
              </span>
              <span className="text-[10px] text-rpg-text-dimmed">
                {node.links.length} saved
              </span>
            </div>
            <div className="flex gap-2">
              <input
                value={newLink}
                onChange={(e) => setNewLink(e.target.value)}
                onKeyPress={(e) => {
                  if (e.key === "Enter" && newLink.trim()) {
                    onAddLink(newLink.trim());
                    setNewLink("");
                  }
                }}
                placeholder="https://..."
                className="flex-1 p-3 rounded-xl border border-rpg-border bg-rpg-panel/40 text-rpg-text text-sm focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
              />
              <button
                onClick={() => {
                  if (newLink.trim()) {
                    onAddLink(newLink.trim());
                    setNewLink("");
                  }
                }}
                disabled={!newLink.trim()}
                className="p-3 rounded-xl border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent text-sm font-medium hover:bg-rpg-accent/20 disabled:opacity-40 disabled:cursor-not-allowed transition"
              >
                <Link className="h-4 w-4 mr-1.5" /> Add
              </button>
            </div>
            <div className="space-y-1.5">
              {node.links.map((link, i) => (
                <div
                  key={i}
                  className="flex items-center gap-2 p-3 rounded-xl border border-rpg-border bg-rpg-panel/40"
                >
                  <a
                    href={link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 text-[11px] text-rpg-accent underline underline-offset-2 hover:text-rpg-accent/80 truncate"
                  >
                    {link}
                  </a>
                  <button
                    onClick={() => onRemoveLink(link)}
                    className="w-6 h-6 rounded-lg hover:bg-red/10 text-rpg-text-dimmed hover:text-red-400 flex items-center justify-center transition"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="p-5 border-t border-rpg-border bg-rpg-panel/80 backdrop-blur space-y-2">
          {!node.mastered &&
            (node.status === "Available" ||
              node.status === "Completed") && (
              <button
                onClick={onChallenge}
                className="w-full py-3 rounded-xl border border-rpg-warning/40 bg-rpg-warning/10 text-xs font-bold text-rpg-warning flex items-center justify-center gap-2 hover:bg-rpg-warning/20 hover:border-rpg-warning/60 transition"
              >
                <Zap className="h-4 w-4" />
                Challenge Node
                <span className="text-[9px] font-medium opacity-80">
                  +50% Bonus XP
                </span>
              </button>
            )}
          <button
            onClick={onMarkComplete}
            disabled={isCompleted || isLocked}
            className={`w-full py-4 rounded-xl font-bold text-sm tracking-wide flex items-center justify-center gap-2 transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
              isCompleted || isLocked
                ? "bg-rpg-panel border border-rpg-border text-rpg-text-dimmed"
                : "bg-rpg-success/10 border border-rpg-success/50 text-rpg-success shadow-[0_0_20px_rgba(52,211,153,0.2)] hover:bg-rpg-success/20 hover:shadow-[0_0_28px_rgba(52,211,153,0.3)]"
            }`}
          >
            {isCompleted ? (
              <>
                <CheckCircle className="h-5 w-5" />
                Completed
              </>
            ) : isLocked ? (
              <>
                <Lock className="h-5 w-5" />
                Complete prerequisites first
              </>
            ) : (
              <>
                <Save className="h-5 w-5" />
                Mark Complete
              </>
            )}
          </button>
          <button
            onClick={onDeleteSkill}
            className="w-full py-2.5 rounded-xl border border-red/30 bg-red/5 text-[11px] font-medium text-red-400 flex items-center justify-center gap-1.5 hover:bg-red/10 hover:border-red/50 transition"
          >
            <Trash2 className="h-4 w-4" />
            Delete Node
          </button>
        </div>
      </div>
    </div>
  );
}
