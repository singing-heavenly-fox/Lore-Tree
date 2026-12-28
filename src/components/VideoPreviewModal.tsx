import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Clock,
  ExternalLink,
  FileText,
  Play,
  RotateCcw,
  Video,
  X,
} from "lucide-react";
import type { AttachedYouTubeItem } from "../utils/sourceQueue";
import {
  formatWatchDuration,
  getYouTubeSelectedWatchSeconds,
} from "../utils/sourceQueue";
import { formatTimestamp } from "../utils/youtube";
import { parseChaptersFromDescription } from "../utils/youtubeExtractor";
import {
  buildYouTubeCommandMessage,
  buildYouTubeListeningMessage,
  buildYouTubePreviewEmbedUrl,
  computeScopedVideoRangeUpdate,
  formatRangeDisplayLabel,
  formatRangeTimestamp,
  parseYouTubePlayerCurrentTime,
} from "../utils/videoPreviewHelpers";

interface VideoPreviewModalProps {
  item: AttachedYouTubeItem;
  onSetTimeRange?: (startSec: number, endSec: number) => void;
  onToggleChapter?: (startSec: number) => void;
  onTogglePlaylistVideo?: (videoId: string) => void;
  onChangeManualNotes?: (notes: string) => void;
  onClose: () => void;
}

type ModalTab = "video-chapters" | "transcript";

export default function VideoPreviewModal({
  item,
  onSetTimeRange,
  onToggleChapter,
  onTogglePlaylistVideo,
  onChangeManualNotes,
  onClose,
}: VideoPreviewModalProps) {
  const { youtube, selectedChapterStarts, startTimeSec, endTimeSec, manualNotes } =
    item;
  const isPlaylist = youtube.kind === "playlist";
  const playlistVideos = isPlaylist ? (youtube.videos ?? []) : [];
  const selectedPlaylistVideos = playlistVideos.filter((v) => v.selected);

  const [activeTab, setActiveTab] = useState<ModalTab>("video-chapters");
  const [activeVideoId, setActiveVideoId] = useState<string>(() =>
    isPlaylist
      ? (selectedPlaylistVideos[0]?.videoId ?? playlistVideos[0]?.videoId ?? "")
      : youtube.id,
  );
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(() =>
    !isPlaylist ? Math.max(0, startTimeSec) : 0,
  );

  // Kept only for initial iframe load; chapter seeks go via postMessage without reloading.
  const [initialStartSec] = useState<number>(() =>
    !isPlaylist ? Math.max(0, startTimeSec) : 0,
  );
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const sendPlayerCommand = useCallback(
    (
      func:
        | "seekTo"
        | "playVideo"
        | "pauseVideo"
        | "stopVideo"
        | "getCurrentTime",
      args: unknown[] = [],
    ) => {
      iframeRef.current?.contentWindow?.postMessage(
        buildYouTubeCommandMessage(func, args),
        "*",
      );
    },
    [],
  );

  const stopModalPlayback = useCallback(() => {
    const targetWindow = iframeRef.current?.contentWindow;
    if (!targetWindow) return;
    targetWindow.postMessage(buildYouTubeCommandMessage("pauseVideo"), "*");
    targetWindow.postMessage(buildYouTubeCommandMessage("stopVideo"), "*");
  }, []);

  const handleClose = useCallback(() => {
    stopModalPlayback();
    onClose();
  }, [onClose, stopModalPlayback]);

  // Listen strictly to messages originating from this modal's iframe so any
  // minimized NodeDrawer iframe stays completely unaffected.
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const iframeWindow = iframeRef.current?.contentWindow;
      if (!iframeWindow || event.source !== iframeWindow) return;
      const reportedSec = parseYouTubePlayerCurrentTime(event.data);
      if (reportedSec !== null) {
        setCurrentTimeSec(reportedSec);
      }
    };

    window.addEventListener("message", handleMessage);
    const timer = window.setInterval(() => {
      sendPlayerCommand("getCurrentTime");
    }, 1000);

    return () => {
      window.removeEventListener("message", handleMessage);
      window.clearInterval(timer);
    };
  }, [sendPlayerCommand]);

  // Ensure playback stops cleanly on unmount as well.
  useEffect(() => {
    return () => {
      stopModalPlayback();
    };
  }, [stopModalPlayback]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") handleClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleClose]);

  const seekWithoutReload = (seconds: number) => {
    const safe = Math.max(0, Math.floor(seconds));
    setCurrentTimeSec(safe);
    sendPlayerCommand("seekTo", [safe, true]);
    sendPlayerCommand("playVideo");
  };

  const handleScopeAction = (action: "set-start" | "set-end" | "reset") => {
    if (!onSetTimeRange) return;
    const next = computeScopedVideoRangeUpdate(
      action,
      currentTimeSec,
      startTimeSec,
      endTimeSec,
      youtube.totalDurationSec,
    );
    onSetTimeRange(next.startSec, next.endSec);
    if (action === "reset") {
      seekWithoutReload(0);
    }
  };

  const effectiveVideoId = activeVideoId || youtube.id;
  const parsedManualChapters =
    !isPlaylist && youtube.chapters.length === 0 && manualNotes.trim()
      ? parseChaptersFromDescription(manualNotes, youtube.totalDurationSec)
      : [];
  const chapters =
    youtube.chapters.length > 0 ? youtube.chapters : parsedManualChapters;

  const embedOrigin =
    typeof window !== "undefined" ? window.location?.origin : undefined;
  const embedSrc = effectiveVideoId
    ? buildYouTubePreviewEmbedUrl(
        effectiveVideoId,
        isPlaylist ? 0 : initialStartSec,
        embedOrigin,
      )
    : "";

  const openUrl = isPlaylist
    ? effectiveVideoId
      ? `https://www.youtube.com/watch?v=${effectiveVideoId}&list=${youtube.id}`
      : `https://www.youtube.com/playlist?list=${youtube.id}`
    : `https://www.youtube.com/watch?v=${youtube.id}${
        currentTimeSec > 0 ? `&t=${currentTimeSec}` : ""
      }`;

  const selectedWatchSec = getYouTubeSelectedWatchSeconds(item);

  return createPortal(
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-4 max-md:p-0"
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${youtube.title}`}
    >
      <div
        className="absolute inset-0 bg-rpg-bg/85 backdrop-blur-sm"
        onClick={handleClose}
      />

      <div className="relative z-10 flex h-[86dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl max-md:h-[100dvh] max-md:max-h-none max-md:max-w-none max-md:rounded-none max-md:border-0">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-rpg-border px-4 py-3">
          <div className="min-w-0 flex-1">
            <h3 className="flex items-center gap-2 text-base font-bold text-rpg-text truncate">
              <Video className="h-4 w-4 shrink-0 text-rpg-accent" />
              <span className="truncate">{youtube.title}</span>
            </h3>
            <p className="text-[13px] text-rpg-text-dimmed truncate mt-0.5">
              {youtube.channelName}
              {youtube.totalDurationSec > 0
                ? ` · ${formatWatchDuration(youtube.totalDurationSec)}`
                : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <div className="inline-flex items-center rounded-lg border border-rpg-border bg-rpg-bg/70 p-0.5">
              <button
                type="button"
                onClick={() => setActiveTab("video-chapters")}
                aria-pressed={activeTab === "video-chapters"}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] font-semibold transition max-md:min-h-[44px] ${
                  activeTab === "video-chapters"
                    ? "bg-rpg-accent/15 text-rpg-accent"
                    : "text-rpg-text-dimmed hover:text-rpg-text"
                }`}
              >
                <Play className="h-3.5 w-3.5 shrink-0" />
                Video &amp; Chapters
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("transcript")}
                aria-pressed={activeTab === "transcript"}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] font-semibold transition max-md:min-h-[44px] ${
                  activeTab === "transcript"
                    ? "bg-rpg-accent/15 text-rpg-accent"
                    : "text-rpg-text-dimmed hover:text-rpg-text"
                }`}
              >
                <FileText className="h-3.5 w-3.5 shrink-0" />
                Transcript / Notes
              </button>
            </div>

            <a
              href={openUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Open on YouTube"
              aria-label="Open on YouTube"
              className="inline-flex items-center gap-1.5 rounded-lg border border-rpg-border bg-rpg-bg/70 px-3 py-1.5 text-[13px] font-medium text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text max-md:min-h-[44px]"
            >
              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              <span className="max-sm:hidden">Open on YouTube</span>
            </a>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close video preview"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-rpg-border bg-rpg-bg/70 text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text max-md:min-h-[44px] max-md:min-w-[44px]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        {activeTab === "video-chapters" ? (
          <div
            className={`flex-1 overflow-y-auto ${
              isPlaylist && playlistVideos.length > 0
                ? "grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px]"
                : "flex flex-col"
            }`}
          >
            <div className="p-4 space-y-3.5 min-w-0">
              {embedSrc ? (
                <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-rpg-border bg-rpg-bg">
                  <iframe
                    ref={iframeRef}
                    key={effectiveVideoId}
                    src={embedSrc}
                    title={youtube.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                    onLoad={(event) => {
                      event.currentTarget.contentWindow?.postMessage(
                        buildYouTubeListeningMessage("loretree-preview"),
                        "*",
                      );
                    }}
                    className="h-full w-full border-0"
                  />
                </div>
              ) : (
                <div className="flex aspect-video w-full items-center justify-center rounded-xl border border-rpg-border bg-rpg-bg text-sm text-rpg-text-dimmed p-4 text-center">
                  No video stream available for this playlist without a server
                  proxy or YouTube API key.
                </div>
              )}

              {/* Visual Timestamp-Range Scoping Toolbar */}
              {!isPlaylist ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rpg-border bg-rpg-bg/75 px-3.5 py-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-[13px]">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-rpg-text tabular-nums">
                      <Clock className="h-3.5 w-3.5 text-rpg-accent shrink-0" />
                      Selected Range:{" "}
                      <span className="font-mono text-rpg-accent">
                        {formatRangeDisplayLabel(
                          startTimeSec,
                          endTimeSec,
                          youtube.totalDurationSec,
                        )}
                      </span>
                    </span>
                    <span className="font-mono text-rpg-text-dimmed tabular-nums">
                      (Now: {formatRangeTimestamp(currentTimeSec)})
                    </span>
                  </div>

                  {onSetTimeRange && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleScopeAction("set-start")}
                        className="rounded-lg border border-rpg-accent/40 bg-rpg-accent/15 px-2.5 py-1.5 text-[13px] font-semibold text-rpg-accent transition hover:bg-rpg-accent/25 max-md:min-h-[44px]"
                      >
                        Set Current Time as Start
                      </button>
                      <button
                        type="button"
                        onClick={() => handleScopeAction("set-end")}
                        className="rounded-lg border border-rpg-accent/40 bg-rpg-accent/15 px-2.5 py-1.5 text-[13px] font-semibold text-rpg-accent transition hover:bg-rpg-accent/25 max-md:min-h-[44px]"
                      >
                        Set Current Time as End
                      </button>
                      <button
                        type="button"
                        onClick={() => handleScopeAction("reset")}
                        className="inline-flex items-center gap-1 rounded-lg border border-rpg-border bg-rpg-panel px-2.5 py-1.5 text-[13px] font-medium text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text max-md:min-h-[44px]"
                      >
                        <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                        Reset Full Video
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rpg-border bg-rpg-bg/75 px-3.5 py-2.5 text-[13px]">
                  <span className="font-semibold text-rpg-text">
                    Playlist Selection:{" "}
                    <span className="font-mono text-rpg-accent">
                      {selectedPlaylistVideos.length}/{playlistVideos.length}{" "}
                      videos
                    </span>
                  </span>
                  <span className="font-mono text-rpg-text-dimmed">
                    Selected watch time: {formatWatchDuration(selectedWatchSec)}
                  </span>
                </div>
              )}

              {/* Clickable Chapter Rows (seek without reloading iframe) */}
              {!isPlaylist && chapters.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold uppercase tracking-wider text-rpg-text">
                      Chapters ({chapters.length})
                    </span>
                    <span className="text-[13px] text-rpg-text-dimmed">
                      Click any chapter to seek
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {chapters.map((ch) => {
                      const isIncluded =
                        youtube.chapters.length === 0 ||
                        selectedChapterStarts.has(ch.startSec);
                      const isActive =
                        currentTimeSec >= ch.startSec &&
                        (ch.endSec <= ch.startSec || currentTimeSec < ch.endSec);

                      return (
                        <div
                          key={`${ch.startSec}-${ch.title}`}
                          className={`flex items-center gap-2 rounded-xl border px-3 py-2 transition ${
                            isActive
                              ? "border-rpg-accent/50 bg-rpg-accent/10"
                              : "border-rpg-border bg-rpg-bg/60 hover:bg-rpg-panel-hover"
                          }`}
                        >
                          {onToggleChapter && youtube.chapters.length > 0 && (
                            <input
                              type="checkbox"
                              checked={isIncluded}
                              onChange={() => onToggleChapter(ch.startSec)}
                              aria-label={`Include chapter ${ch.title}`}
                              style={{ accentColor: "var(--color-rpg-accent)" }}
                              className="h-4 w-4 shrink-0 cursor-pointer"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => seekWithoutReload(ch.startSec)}
                            className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left max-md:min-h-[44px]"
                          >
                            <span
                              className={`truncate text-sm font-medium ${
                                isActive ? "text-rpg-accent" : "text-rpg-text"
                              }`}
                            >
                              {ch.title}
                            </span>
                            <span className="shrink-0 rounded-md border border-rpg-border bg-rpg-panel px-2 py-0.5 font-mono text-[13px] text-rpg-accent">
                              {formatTimestamp(ch.startSec)}
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Playlist Sidebar */}
            {isPlaylist && playlistVideos.length > 0 && (
              <div className="flex flex-col border-t lg:border-t-0 lg:border-l border-rpg-border bg-rpg-bg/50 p-3.5 space-y-2.5 min-h-[240px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold uppercase tracking-wider text-rpg-text">
                    Playlist Videos
                  </span>
                  <span className="font-mono text-[13px] text-rpg-text-dimmed">
                    {selectedPlaylistVideos.length}/{playlistVideos.length}
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 max-h-[55vh] lg:max-h-none">
                  {playlistVideos.map((video, idx) => {
                    const isPlaying = effectiveVideoId === video.videoId;
                    return (
                      <div
                        key={video.videoId}
                        className={`flex items-start gap-2 rounded-xl border p-2 transition ${
                          isPlaying
                            ? "border-rpg-accent/50 bg-rpg-accent/10"
                            : "border-rpg-border/70 bg-rpg-panel/60 hover:bg-rpg-panel-hover"
                        }`}
                      >
                        {onTogglePlaylistVideo && (
                          <input
                            type="checkbox"
                            checked={video.selected}
                            onChange={() =>
                              onTogglePlaylistVideo(video.videoId)
                            }
                            aria-label={`Include ${video.title}`}
                            style={{ accentColor: "var(--color-rpg-accent)" }}
                            className="mt-1 h-4 w-4 shrink-0 cursor-pointer"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setActiveVideoId(video.videoId);
                            setCurrentTimeSec(0);
                          }}
                          className="min-w-0 flex-1 text-left space-y-0.5 max-md:min-h-[44px]"
                        >
                          <div
                            className={`text-[13px] font-semibold leading-snug line-clamp-2 ${
                              isPlaying ? "text-rpg-accent" : "text-rpg-text"
                            }`}
                          >
                            {idx + 1}. {video.title}
                          </div>
                          {video.durationSec > 0 && (
                            <div className="font-mono text-[13px] text-rpg-text-dimmed">
                              {formatWatchDuration(video.durationSec)}
                            </div>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Tab 2: Full-Height Readable Transcript / Notes View */
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 flex flex-col gap-3">
            {youtube.transcriptText?.trim() && (
              <div className="rounded-xl border border-rpg-border bg-rpg-bg/75 p-4 space-y-2">
                <div className="text-[13px] font-semibold uppercase tracking-wider text-rpg-accent">
                  Fetched Video Transcript
                </div>
                <p className="text-sm leading-relaxed text-rpg-text whitespace-pre-wrap">
                  {youtube.transcriptText}
                </p>
              </div>
            )}

            <div className="flex-1 flex flex-col space-y-2 min-h-[260px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="video-preview-transcript-notes"
                  className="text-[13px] font-semibold uppercase tracking-wider text-rpg-text"
                >
                  Transcript / Chapter Notes
                </label>
                {parsedManualChapters.length > 0 && (
                  <span className="text-[13px] font-medium text-rpg-success">
                    {parsedManualChapters.length} chapter timestamp
                    {parsedManualChapters.length === 1 ? "" : "s"} parsed
                  </span>
                )}
              </div>
              <textarea
                id="video-preview-transcript-notes"
                value={manualNotes}
                readOnly={!onChangeManualNotes}
                onChange={(event) => onChangeManualNotes?.(event.target.value)}
                placeholder={
                  "Paste chapter timestamps or transcript text here...\n\n0:00 Intro\n08:15 Key Definitions\n21:40 Worked Example"
                }
                className="flex-1 min-h-[220px] w-full rounded-xl border border-rpg-border bg-rpg-bg/80 p-4 text-sm leading-relaxed text-rpg-text focus:border-rpg-accent/60 focus:outline-none focus:ring-1 focus:ring-rpg-accent transition"
              />
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
