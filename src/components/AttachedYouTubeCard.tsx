import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  FileText,
  Play,
  Trash2,
  Video,
} from "lucide-react";
import type { AttachedYouTubeItem } from "../utils/sourceQueue";
import {
  formatWatchDuration,
  getSelectedYouTubeChapters,
  getYouTubeSelectedWatchSeconds,
} from "../utils/sourceQueue";
import { formatTimestamp, parseTimestampToSeconds } from "../utils/youtube";
import { parseChaptersFromDescription } from "../utils/youtubeExtractor";

interface AttachedYouTubeCardProps {
  item: AttachedYouTubeItem;
  index: number;
  totalCount: number;
  busy: boolean;
  onPreview: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
  onToggleChapter: (startSec: number) => void;
  onSelectAllChapters: () => void;
  onClearChapters: () => void;
  onSetTimeRange: (startSec: number, endSec: number) => void;
  onTogglePlaylistVideo: (videoId: string) => void;
  onSelectAllVideos: () => void;
  onClearVideos: () => void;
  onChangeManualNotes: (notes: string) => void;
}

function TimestampInput({
  id,
  label,
  seconds,
  disabled,
  onCommit,
}: {
  id: string;
  label: string;
  seconds: number;
  disabled: boolean;
  onCommit: (nextSeconds: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  const commit = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed) {
      onCommit(parseTimestampToSeconds(trimmed));
    }
    setEditing(false);
  };

  return (
    <input
      id={id}
      type="text"
      aria-label={label}
      disabled={disabled}
      value={editing ? draft : formatTimestamp(seconds)}
      onFocus={() => {
        setDraft(formatTimestamp(seconds));
        setEditing(true);
      }}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => commit(draft)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          commit(draft);
          event.currentTarget.blur();
        }
      }}
      placeholder="0:00"
      className="w-[74px] rounded-md border border-rpg-border bg-rpg-panel/70 px-2 py-1 text-center font-mono text-[13px] text-rpg-text focus:border-rpg-accent/60 focus:outline-none disabled:opacity-50 max-md:min-h-[44px]"
    />
  );
}

export default function AttachedYouTubeCard({
  item,
  index,
  totalCount,
  busy,
  onPreview,
  onMoveUp,
  onMoveDown,
  onRemove,
  onToggleChapter,
  onSelectAllChapters,
  onClearChapters,
  onSetTimeRange,
  onTogglePlaylistVideo,
  onSelectAllVideos,
  onClearVideos,
  onChangeManualNotes,
}: AttachedYouTubeCardProps) {
  const { youtube, selectedChapterStarts, startTimeSec, endTimeSec, manualNotes } =
    item;
  const isPlaylist = youtube.kind === "playlist";
  const playlistVideos = isPlaylist ? (youtube.videos ?? []) : [];
  const selectedVideos = playlistVideos.filter((v) => v.selected);
  const hasScopeableList = isPlaylist
    ? playlistVideos.length > 0
    : youtube.chapters.length > 0;

  const [thumbFailed, setThumbFailed] = useState(false);
  const [scopeOpen, setScopeOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(
    () => youtube.kind === "video" && youtube.quality === "title-only",
  );

  const selectedWatchSec = getYouTubeSelectedWatchSeconds(item);
  const parsedManualChapters =
    !isPlaylist && youtube.chapters.length === 0 && manualNotes.trim()
      ? parseChaptersFromDescription(manualNotes, youtube.totalDurationSec)
      : [];
  const activeVideoChapters = getSelectedYouTubeChapters(item);

  const badgeInfo = (() => {
    if (isPlaylist) {
      if (playlistVideos.length === 0) {
        return { label: "Playlist Metadata", tone: "warning" as const };
      }
      const label =
        selectedVideos.length === playlistVideos.length
          ? `${playlistVideos.length} Video${playlistVideos.length === 1 ? "" : "s"}`
          : `${selectedVideos.length}/${playlistVideos.length} Videos`;
      return { label, tone: "success" as const };
    }
    if (youtube.chapters.length > 0) {
      return {
        label: `${youtube.chapters.length} Chapter${youtube.chapters.length === 1 ? "" : "s"} Detected`,
        tone: "success" as const,
      };
    }
    if (youtube.transcriptText) {
      return { label: "Transcript Detected", tone: "success" as const };
    }
    if (parsedManualChapters.length > 0) {
      return {
        label: `${parsedManualChapters.length} Manual Chapters`,
        tone: "success" as const,
      };
    }
    return {
      label: "Basic Metadata — Paste Chapters/Transcript",
      tone: "warning" as const,
    };
  })();

  const badgeStyle = {
    borderColor: `var(--color-rpg-${badgeInfo.tone})`,
    color: `var(--color-rpg-${badgeInfo.tone})`,
    backgroundColor: `color-mix(in srgb, var(--color-rpg-${badgeInfo.tone}) 12%, transparent)`,
  };

  const watchHref = isPlaylist
    ? `https://www.youtube.com/playlist?list=${youtube.id}`
    : `https://www.youtube.com/watch?v=${youtube.id}`;

  return (
    <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-3.5 space-y-3">
      {/* Header Row: 16:9 Thumbnail, Metadata, Order & Remove */}
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          {youtube.thumbnailUrl && !thumbFailed ? (
            <img
              src={youtube.thumbnailUrl}
              alt=""
              onError={() => setThumbFailed(true)}
              className="w-24 aspect-video rounded-lg object-cover shrink-0 border border-rpg-border bg-rpg-bg"
            />
          ) : (
            <div className="flex w-24 aspect-video shrink-0 items-center justify-center rounded-lg border border-rpg-border bg-rpg-bg text-rpg-accent">
              <Video className="h-5 w-5" />
            </div>
          )}

          <div className="min-w-0 flex-1 space-y-1">
            <div
              className="text-sm font-bold text-rpg-text truncate"
              title={youtube.title}
            >
              {index + 1}. {youtube.title}
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-rpg-text-dimmed">
              <span className="truncate max-w-[180px]">
                {youtube.channelName}
              </span>
              {(selectedWatchSec > 0 || youtube.totalDurationSec > 0) && (
                <span className="inline-flex items-center gap-1 font-mono text-rpg-text">
                  <Clock className="h-3 w-3 text-rpg-accent shrink-0" />
                  {formatWatchDuration(
                    selectedWatchSec > 0
                      ? selectedWatchSec
                      : youtube.totalDurationSec,
                  )}
                </span>
              )}
              <span
                className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[13px] font-semibold"
                style={badgeStyle}
              >
                {badgeInfo.label}
              </span>
              {isPlaylist && (youtube.skippedUnavailableCount ?? 0) > 0 && (
                <span className="text-[13px] text-rpg-warning">
                  Loaded {playlistVideos.length} of{" "}
                  {youtube.totalPlaylistResults ??
                    playlistVideos.length +
                      (youtube.skippedUnavailableCount ?? 0)}{" "}
                  videos · {youtube.skippedUnavailableCount} private/deleted
                  skipped
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onMoveUp}
            disabled={busy || index === 0}
            aria-label={`Move ${youtube.title} up`}
            title="Move up"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-rpg-border bg-rpg-panel/60 text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text disabled:opacity-35 max-md:min-h-[44px] max-md:min-w-[44px]"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onMoveDown}
            disabled={busy || index === totalCount - 1}
            aria-label={`Move ${youtube.title} down`}
            title="Move down"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-rpg-border bg-rpg-panel/60 text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text disabled:opacity-35 max-md:min-h-[44px] max-md:min-w-[44px]"
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onRemove}
            disabled={busy}
            aria-label={`Remove ${youtube.title}`}
            title="Remove source"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-rpg-border bg-rpg-panel/60 text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text disabled:opacity-40 max-md:min-h-[44px] max-md:min-w-[44px]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Interactive Scoping Picker (Chapters / Playlist Videos + Time Range) */}
      {hasScopeableList && (
        <div className="border-t border-rpg-border/60 pt-2.5 space-y-2">
          <button
            type="button"
            onClick={() => setScopeOpen((prev) => !prev)}
            aria-expanded={scopeOpen}
            className="flex w-full items-center justify-between gap-2 rounded-lg border border-rpg-border/70 bg-rpg-bg/50 px-3 py-2 text-[13px] font-semibold text-rpg-text transition hover:bg-rpg-panel-hover max-md:min-h-[44px]"
          >
            <span className="truncate">
              {isPlaylist
                ? `Scope Playlist Videos (${selectedVideos.length}/${playlistVideos.length} selected · ${formatWatchDuration(selectedWatchSec)})`
                : `Scope Chapters & Time (${activeVideoChapters.length}/${youtube.chapters.length} checked)`}
            </span>
            {scopeOpen ? (
              <ChevronUp className="h-4 w-4 shrink-0 text-rpg-text-dimmed" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0 text-rpg-text-dimmed" />
            )}
          </button>

          {scopeOpen && (
            <div className="space-y-2.5 rounded-xl border border-rpg-border bg-rpg-bg/60 p-3">
              {!isPlaylist && youtube.chapters.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-[13px]">
                    <span className="text-rpg-text-dimmed">Start</span>
                    <TimestampInput
                      id={`yt-start-${item.id}`}
                      label="Video start time"
                      seconds={startTimeSec}
                      disabled={busy}
                      onCommit={(nextStart) =>
                        onSetTimeRange(
                          nextStart,
                          endTimeSec > 0 && endTimeSec < nextStart
                            ? nextStart
                            : endTimeSec,
                        )
                      }
                    />
                    <span className="text-rpg-text-dimmed">End</span>
                    <TimestampInput
                      id={`yt-end-${item.id}`}
                      label="Video end time"
                      seconds={
                        endTimeSec > 0
                          ? endTimeSec
                          : youtube.totalDurationSec ||
                            youtube.chapters[youtube.chapters.length - 1]
                              .startSec
                      }
                      disabled={busy}
                      onCommit={(nextEnd) =>
                        onSetTimeRange(
                          nextEnd < startTimeSec ? nextEnd : startTimeSec,
                          nextEnd,
                        )
                      }
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={onSelectAllChapters}
                      disabled={busy}
                      className="rounded-md border border-rpg-border bg-rpg-panel/60 px-2.5 py-1 text-[13px] font-medium text-rpg-text-dimmed hover:text-rpg-text max-md:min-h-[44px]"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={onClearChapters}
                      disabled={busy}
                      className="rounded-md border border-rpg-border bg-rpg-panel/60 px-2.5 py-1 text-[13px] font-medium text-rpg-text-dimmed hover:text-rpg-text max-md:min-h-[44px]"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}

              {isPlaylist && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] text-rpg-text-dimmed">
                    Uncheck intro, promo, or Q&amp;A videos before generating:
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={onSelectAllVideos}
                      disabled={busy}
                      className="rounded-md border border-rpg-border bg-rpg-panel/60 px-2.5 py-1 text-[13px] font-medium text-rpg-text-dimmed hover:text-rpg-text max-md:min-h-[44px]"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={onClearVideos}
                      disabled={busy}
                      className="rounded-md border border-rpg-border bg-rpg-panel/60 px-2.5 py-1 text-[13px] font-medium text-rpg-text-dimmed hover:text-rpg-text max-md:min-h-[44px]"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}

              <div className="max-h-[168px] overflow-y-auto space-y-1 pr-1">
                {!isPlaylist
                  ? youtube.chapters.map((ch) => {
                      const checked = selectedChapterStarts.has(ch.startSec);
                      return (
                        <label
                          key={`${ch.startSec}-${ch.title}`}
                          className="flex items-center gap-2 rounded-lg px-2 py-1 text-[13px] hover:bg-rpg-panel/50 cursor-pointer select-none max-md:min-h-[44px]"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={busy}
                            onChange={() => onToggleChapter(ch.startSec)}
                            style={{ accentColor: "var(--color-rpg-accent)" }}
                            className="h-4 w-4 shrink-0"
                          />
                          <span className="min-w-0 flex-1 truncate text-rpg-text">
                            {ch.title}
                          </span>
                          <span className="shrink-0 font-mono text-rpg-text-dimmed">
                            {formatTimestamp(ch.startSec)}
                          </span>
                        </label>
                      );
                    })
                  : playlistVideos.map((v, idx) => (
                      <label
                        key={v.videoId}
                        className="flex items-center gap-2 rounded-lg px-2 py-1 text-[13px] hover:bg-rpg-panel/50 cursor-pointer select-none max-md:min-h-[44px]"
                      >
                        <input
                          type="checkbox"
                          checked={v.selected}
                          disabled={busy}
                          onChange={() => onTogglePlaylistVideo(v.videoId)}
                          style={{ accentColor: "var(--color-rpg-accent)" }}
                          className="h-4 w-4 shrink-0"
                        />
                        <span className="min-w-0 flex-1 truncate text-rpg-text">
                          {idx + 1}. {v.title}
                        </span>
                        {v.durationSec > 0 && (
                          <span className="shrink-0 font-mono text-rpg-text-dimmed">
                            {formatWatchDuration(v.durationSec)}
                          </span>
                        )}
                      </label>
                    ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Zero-Key Manual Chapters / Transcript Helper */}
      {!isPlaylist &&
        (youtube.quality === "title-only" ||
          (youtube.chapters.length === 0 && !youtube.transcriptText)) && (
          <div className="border-t border-rpg-border/60 pt-2.5 space-y-2">
            <button
              type="button"
              onClick={() => setManualOpen((open) => !open)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rpg-warning/40 bg-rpg-warning/10 px-3 py-1.5 text-[13px] font-semibold text-rpg-warning transition hover:bg-rpg-warning/20 max-md:min-h-[44px]"
            >
              <FileText className="h-3.5 w-3.5 shrink-0" />
              {manualOpen
                ? "Hide Chapters / Transcript"
                : "Paste Chapters or Transcript"}
            </button>

            {manualOpen && (
              <div className="space-y-1.5">
                <textarea
                  value={manualNotes}
                  disabled={busy}
                  onChange={(event) => onChangeManualNotes(event.target.value)}
                  placeholder={"0:00 Intro\n05:15 Core Concept\n14:30 Worked Example\n\nOr paste video transcript text here..."}
                  className="w-full min-h-[96px] rounded-xl border border-rpg-border bg-rpg-bg/75 p-3 text-sm text-rpg-text focus:border-rpg-accent/60 focus:outline-none focus:ring-1 focus:ring-rpg-accent transition"
                />
                {parsedManualChapters.length > 0 && (
                  <p className="text-[13px] text-rpg-success">
                    Parsed {parsedManualChapters.length} chapter timestamp
                    {parsedManualChapters.length === 1 ? "" : "s"} cleanly.
                  </p>
                )}
              </div>
            )}
          </div>
        )}

      {/* Preview Actions */}
      <div className="flex items-center gap-2 pt-0.5">
        <button
          type="button"
          onClick={onPreview}
          disabled={busy}
          className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 px-4 py-2 text-[13px] font-semibold text-rpg-accent transition hover:bg-rpg-accent/20 disabled:opacity-40 max-md:min-h-[44px]"
        >
          <Play className="h-4 w-4 shrink-0" />
          Preview Video
        </button>
        <a
          href={watchHref}
          target="_blank"
          rel="noopener noreferrer"
          title="Open video on YouTube"
          aria-label={`Open ${youtube.title} on YouTube`}
          className="flex items-center justify-center rounded-lg border border-rpg-border bg-rpg-panel/60 px-3 py-2 text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text max-md:min-h-[44px] max-md:min-w-[44px]"
        >
          <ExternalLink className="h-4 w-4 shrink-0" />
        </a>
      </div>
    </div>
  );
}
