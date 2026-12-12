// Slide-out side panel for notes, links, and "Mark Complete"
import { useState } from "react";
import {
  ArrowRight,
  CheckCircle,
  ChevronDown,
  ExternalLink,
  Link,
  Lock,
  Pencil,
  PlayCircle,
  Save,
  Trash2,
  Zap,
} from "lucide-react";
import type { SkillNode } from "../types/tree";
import {
  formatTimestamp,
  parseTimestampToSeconds,
  parseYouTubeUrl,
  setYouTubeStart,
} from "../utils/youtube";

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

interface StartTimeInputProps {
  initialSeconds: number;
  onCommit: (seconds: number) => void;
}

function StartTimeInput({ initialSeconds, onCommit }: StartTimeInputProps) {
  const [value, setValue] = useState(() => formatTimestamp(initialSeconds));

  const commit = () => {
    const seconds = parseTimestampToSeconds(value);
    onCommit(seconds);
    setValue(formatTimestamp(seconds));
  };

  return (
    <div className="flex items-center gap-2">
      <input
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          }
        }}
        placeholder="MM:SS or HH:MM:SS"
        className="flex-1 p-2.5 rounded-lg border border-rpg-border bg-rpg-panel/40 text-rpg-text text-xs font-mono focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
      />
      <button
        onMouseDown={(event) => event.preventDefault()}
        onClick={commit}
        className="px-3 py-2.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[10px] font-bold text-rpg-accent hover:bg-rpg-accent/20 transition"
      >
        Set
      </button>
    </div>
  );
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
  const [watchOpen, setWatchOpen] = useState(false);

  if (!isOpen || !node) return null;

  const youtube = parseYouTubeUrl(resourceUrl);
  const embedUrl = youtube
    ? `https://www.youtube-nocookie.com/embed/${youtube.videoId}?start=${youtube.startSeconds}&rel=0`
    : null;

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

        <div className="p-4 sm:p-6 pb-8 overflow-y-auto flex-1 space-y-6">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-rpg-border bg-rpg-panel/50">
            <span className="text-[10px] font-bold text-rpg-text-dimmed uppercase tracking-wider">
              XP Reward
            </span>
            <span className="text-sm font-bold text-rpg-accent">{node.xp}</span>
          </div>

          {youtube && embedUrl && (
            <div className="rounded-2xl border border-rpg-border bg-rpg-panel/40 overflow-hidden">
              <button
                onClick={() => setWatchOpen((open) => !open)}
                className="w-full flex items-center justify-between gap-3 px-3.5 py-3 text-left hover:bg-rpg-panel-hover/50 transition"
              >
                <span className="flex items-center gap-2 text-xs font-bold text-rpg-text">
                  <PlayCircle className="h-4 w-4 text-rpg-accent" />
                  Watch Video
                </span>
                <span className="flex items-center gap-2 text-[10px] text-rpg-text-dimmed">
                  {youtube.startSeconds > 0 &&
                    `Starts at ${formatTimestamp(youtube.startSeconds)}`}
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${
                      watchOpen ? "rotate-180" : ""
                    }`}
                  />
                </span>
              </button>
              {watchOpen && (
                <div className="px-3.5 pb-3.5">
                  <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-rpg-border bg-black">
                    <iframe
                      key={`${youtube.videoId}-${youtube.startSeconds}`}
                      src={embedUrl}
                      title={`YouTube video for ${node.title}`}
                      className="absolute inset-0 h-full w-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      allowFullScreen
                      referrerPolicy="strict-origin-when-cross-origin"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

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
                  {youtube ? "Open on YouTube" : "Open"}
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
            {youtube && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                    Start Time
                  </span>
                  <span className="text-[9px] text-rpg-text-dimmed">
                    syncs to &amp;t={youtube.startSeconds}
                  </span>
                </div>
                <StartTimeInput
                  key={`${youtube.videoId}-${youtube.startSeconds}`}
                  initialSeconds={youtube.startSeconds}
                  onCommit={(seconds) =>
                    onSaveResourceUrl(setYouTubeStart(resourceUrl, seconds))
                  }
                />
              </div>
            )}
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
