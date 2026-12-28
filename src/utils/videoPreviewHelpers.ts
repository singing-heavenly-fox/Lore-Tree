// Pure helpers for VideoPreviewModal: embed URL building, YouTube IFrame API
// postMessage command serialization/parsing, and range scoping math.

export function formatRangeTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(
      seconds
    ).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(
    2,
    "0"
  )}`;
}

export function formatRangeDisplayLabel(
  startSec: number,
  endSec: number,
  totalDurationSec = 0
): string {
  const effectiveEnd =
    endSec > 0 ? endSec : totalDurationSec > 0 ? totalDurationSec : startSec;
  return `${formatRangeTimestamp(startSec)} – ${formatRangeTimestamp(
    Math.max(startSec, effectiveEnd)
  )}`;
}

export function buildYouTubePreviewEmbedUrl(
  videoId: string,
  startSec = 0,
  origin?: string
): string {
  const params = new URLSearchParams({
    enablejsapi: "1",
    start: String(Math.max(0, Math.floor(startSec))),
    rel: "0",
    playsinline: "1",
    modestbranding: "1",
  });
  if (origin && /^https?:\/\//i.test(origin)) {
    params.set("origin", origin);
  }
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
    videoId
  )}?${params.toString()}`;
}

export type YouTubePlayerCommand =
  | "seekTo"
  | "playVideo"
  | "pauseVideo"
  | "stopVideo"
  | "getCurrentTime";

export function buildYouTubeCommandMessage(
  func: YouTubePlayerCommand,
  args: unknown[] = []
): string {
  return JSON.stringify({
    event: "command",
    func,
    args,
  });
}

export function buildYouTubeListeningMessage(
  channelId = "loretree-preview"
): string {
  return JSON.stringify({
    event: "listening",
    id: channelId,
  });
}

/**
 * Parse a YouTube IFrame API `postMessage` payload to extract current playback time.
 * Callers MUST still verify `event.source === iframeRef.current?.contentWindow`
 * before passing `event.data` so minimized NodeDrawer videos never cross-talk.
 */
export function parseYouTubePlayerCurrentTime(raw: unknown): number | null {
  try {
    const data = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!data || typeof data !== "object" || Array.isArray(data)) return null;
    const record = data as Record<string, unknown>;
    if (record.event !== "infoDelivery") return null;
    const info = record.info;
    if (!info || typeof info !== "object" || Array.isArray(info)) return null;
    const time = (info as Record<string, unknown>).currentTime;
    if (typeof time !== "number" || !Number.isFinite(time) || time < 0) {
      return null;
    }
    return Math.floor(time);
  } catch {
    return null;
  }
}

export function computeScopedVideoRangeUpdate(
  action: "set-start" | "set-end" | "reset",
  currentPlaybackSec: number,
  currentStartSec: number,
  currentEndSec: number,
  totalDurationSec = 0
): { startSec: number; endSec: number } {
  const safeDuration =
    Number.isFinite(totalDurationSec) && totalDurationSec > 0
      ? Math.floor(totalDurationSec)
      : 0;

  if (action === "reset") {
    return { startSec: 0, endSec: safeDuration };
  }

  const clampedTime = Math.max(
    0,
    safeDuration > 0
      ? Math.min(safeDuration, Math.floor(currentPlaybackSec))
      : Math.floor(currentPlaybackSec)
  );

  if (action === "set-start") {
    const baselineEnd = currentEndSec > 0 ? currentEndSec : safeDuration;
    const nextEnd =
      baselineEnd > 0 && clampedTime > baselineEnd
        ? clampedTime
        : baselineEnd;
    return { startSec: clampedTime, endSec: nextEnd };
  }

  const nextStart =
    clampedTime < currentStartSec ? clampedTime : currentStartSec;
  return { startSec: nextStart, endSec: clampedTime };
}
