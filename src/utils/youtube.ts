// Shared YouTube URL and timestamp parsing
export interface ParsedYouTubeUrl {
  videoId: string;
  startSeconds: number;
}

export interface ParsedYouTubePlaylist {
  playlistId: string;
  cleanUrl: string;
  raw: string;
}

const YOUTUBE_ID_PATTERN =
  /(?:youtube\.com\/(?:watch\?(?:[^\s#]*&)?v=|shorts\/|embed\/|live\/)|youtube-nocookie\.com\/embed\/|youtu\.be\/)([A-Za-z0-9_-]{11})/i;

/** Accepts 90, 90s, 1h2m3s, 15m20s, 29:49, 01:15:10, etc. */
export function parseTimestampToSeconds(value: string): number {
  const trimmed = value.trim();
  if (!trimmed) return 0;

  if (/^\d+$/.test(trimmed)) {
    return Math.max(0, Math.floor(Number(trimmed)));
  }

  if (trimmed.includes(":")) {
    const parts = trimmed.split(":").map((part) => Number(part));
    if (
      parts.length < 2 ||
      parts.length > 3 ||
      parts.some((part) => !Number.isFinite(part) || part < 0)
    ) {
      return 0;
    }
    const seconds = parts.reduce((total, part) => total * 60 + part, 0);
    return Math.max(0, Math.floor(seconds));
  }

  const match = trimmed.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i);
  if (!match) return 0;

  const [, hours, minutes, seconds] = match;
  return Math.max(
    0,
    Math.floor(
      (Number(hours) || 0) * 3600 +
        (Number(minutes) || 0) * 60 +
        (Number(seconds) || 0)
    )
  );
}

export function parseYouTubeUrl(url: string): ParsedYouTubeUrl | null {
  const trimmed = url.trim();
  if (!trimmed) return null;

  const idMatch = trimmed.match(YOUTUBE_ID_PATTERN);
  if (!idMatch) return null;

  const videoId = idMatch[1];
  let startSeconds = 0;

  try {
    const parsed = new URL(
      /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
    );
    const timeValue =
      parsed.searchParams.get("t") ?? parsed.searchParams.get("start");
    if (timeValue) {
      startSeconds = parseTimestampToSeconds(timeValue);
    } else {
      const hashTime = parsed.hash.match(/(?:t|start)=([^&]+)/i)?.[1];
      if (hashTime) startSeconds = parseTimestampToSeconds(hashTime);
    }
  } catch {
    // The video id is still usable even if the URL parameters are malformed.
  }

  return { videoId, startSeconds };
}

export function parseYouTubePlaylistUrl(
  text: string
): ParsedYouTubePlaylist | null {
  const match = text.match(
    /(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\/[^\s#]*[?&]list=([A-Za-z0-9_-]+)/i
  );
  if (!match) return null;

  const playlistId = match[1];
  return {
    playlistId,
    cleanUrl: `https://www.youtube.com/playlist?list=${playlistId}`,
    raw: match[0],
  };
}

export function isOnlyYouTubePlaylistUrl(text: string): boolean {
  const trimmed = text.trim();
  if (!parseYouTubePlaylistUrl(trimmed)) return false;
  return /^(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\/\S+$/i.test(
    trimmed
  );
}

/** Rewrites a YouTube resource URL to point at an exact start time. */
export function setYouTubeStart(url: string, seconds: number): string {
  const parsed = parseYouTubeUrl(url);
  if (!parsed) return url;

  const cleanSeconds = Math.max(0, Math.floor(seconds));

  try {
    const target = new URL(
      /^https?:\/\//i.test(url) ? url : `https://${url}`
    );
    target.searchParams.delete("start");
    target.searchParams.set("t", String(cleanSeconds));
    target.hash = "";
    return target.toString();
  } catch {
    const base = url.split("#")[0].replace(/([?&])(t|start)=[^&]*/gi, "$1");
    return `${base}${base.includes("?") ? "&" : "?"}t=${cleanSeconds}`;
  }
}

export function formatTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(
      seconds
    ).padStart(2, "0")}`;
  }
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function buildYouTubeWatchUrl(
  videoId: string,
  startSeconds = 0
): string {
  const cleanId = videoId.trim();
  if (!cleanId) return "";
  const safeStart =
    typeof startSeconds === "number" && Number.isFinite(startSeconds)
      ? Math.max(0, Math.floor(startSeconds))
      : 0;
  return `https://www.youtube.com/watch?v=${encodeURIComponent(cleanId)}${
    safeStart > 0 ? `&t=${safeStart}` : ""
  }`;
}

export function clampVideoSegment(
  startSec?: number,
  endSec?: number,
  durationSec?: number
): { videoStartSec?: number; videoEndSec?: number } {
  const cleanDuration =
    typeof durationSec === "number" &&
    Number.isFinite(durationSec) &&
    durationSec > 0
      ? Math.floor(durationSec)
      : undefined;

  let clampedStart =
    typeof startSec === "number" && Number.isFinite(startSec)
      ? Math.max(0, Math.floor(startSec))
      : undefined;
  let clampedEnd =
    typeof endSec === "number" && Number.isFinite(endSec)
      ? Math.max(0, Math.floor(endSec))
      : undefined;

  if (cleanDuration !== undefined) {
    if (clampedStart !== undefined) {
      clampedStart = Math.min(clampedStart, cleanDuration);
    }
    if (clampedEnd !== undefined) {
      clampedEnd = Math.min(clampedEnd, cleanDuration);
    }
  }

  if (
    clampedStart !== undefined &&
    clampedEnd !== undefined &&
    clampedEnd < clampedStart
  ) {
    clampedEnd = clampedStart;
  }

  return {
    ...(clampedStart !== undefined ? { videoStartSec: clampedStart } : {}),
    ...(clampedEnd !== undefined ? { videoEndSec: clampedEnd } : {}),
  };
}

export interface VideoSegmentBadge {
  label: string;
  rangeLabel: string;
  durationLabel: string;
  title: string;
  startSec: number;
  endSec: number | null;
}

export function formatVideoSegmentBadge(node: {
  videoStartSec?: number;
  videoEndSec?: number;
  videoTitle?: string;
}): VideoSegmentBadge | null {
  const hasStart =
    typeof node.videoStartSec === "number" &&
    Number.isFinite(node.videoStartSec) &&
    node.videoStartSec >= 0;
  const hasEnd =
    typeof node.videoEndSec === "number" &&
    Number.isFinite(node.videoEndSec) &&
    node.videoEndSec > 0;

  if (!hasStart && !hasEnd) return null;

  const startSec = hasStart ? Math.floor(node.videoStartSec!) : 0;
  const endSec = hasEnd ? Math.floor(node.videoEndSec!) : null;
  const prefix = node.videoTitle?.trim() ? `${node.videoTitle.trim()} · ` : "";

  if (hasStart && endSec !== null && endSec > startSec) {
    const spanSeconds = endSec - startSec;
    const mins = Math.round(spanSeconds / 60);
    const durationLabel = mins >= 1 ? `${mins}m` : `${spanSeconds}s`;
    const rangeLabel = `${formatTimestamp(startSec)}–${formatTimestamp(endSec)}`;
    return {
      label: rangeLabel,
      rangeLabel,
      durationLabel,
      title: `${prefix}${rangeLabel} (${durationLabel})`,
      startSec,
      endSec,
    };
  }

  if (hasStart) {
    const ts = formatTimestamp(startSec);
    return {
      label: ts,
      rangeLabel: ts,
      durationLabel: "",
      title: `${prefix}Starts at ${ts}`,
      startSec,
      endSec: null,
    };
  }

  const mins = Math.max(1, Math.round((endSec ?? 0) / 60));
  const durationLabel = `${mins}m`;
  const rangeLabel = `0:00–${formatTimestamp(endSec ?? 0)}`;
  return {
    label: durationLabel,
    rangeLabel,
    durationLabel,
    title: `${prefix}${rangeLabel} (~${durationLabel})`,
    startSec: 0,
    endSec,
  };
}

export function hasExplicitYouTubeTimestamp(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(
      /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
    );
    if (parsed.searchParams.has("t") || parsed.searchParams.has("start")) {
      return true;
    }
    return /(?:^|[&#])(?:t|start)=/i.test(parsed.hash);
  } catch {
    return /(?:[?&#])(?:t|start)=/i.test(trimmed);
  }
}

export interface ResolvedNodeVideoSource {
  url: string;
  videoId: string;
  startSec: number;
  segmentStartSec: number | null;
  segmentEndSec: number | null;
}

export function resolveNodeVideoSource(
  node:
    | {
        resourceUrl?: string;
        videoUrl?: string;
        videoId?: string;
        videoStartSec?: number;
        videoEndSec?: number;
      }
    | null
    | undefined,
  explicitResourceUrl?: string
): ResolvedNodeVideoSource | null {
  const trimmedExplicit = explicitResourceUrl?.trim() ?? "";
  if (trimmedExplicit) {
    const explicitParsed = parseYouTubeUrl(trimmedExplicit);
    if (!explicitParsed) return null;
    const nodeStart =
      typeof node?.videoStartSec === "number" &&
      Number.isFinite(node.videoStartSec) &&
      node.videoStartSec >= 0
        ? Math.floor(node.videoStartSec)
        : null;
    const nodeEnd =
      typeof node?.videoEndSec === "number" &&
      Number.isFinite(node.videoEndSec) &&
      node.videoEndSec > 0
        ? Math.floor(node.videoEndSec)
        : null;
    const explicitTime = hasExplicitYouTubeTimestamp(trimmedExplicit);
    const matchesNodeVideo =
      !node?.videoId || node.videoId === explicitParsed.videoId;
    const startSec = explicitTime
      ? explicitParsed.startSeconds
      : matchesNodeVideo && nodeStart !== null
        ? nodeStart
        : explicitParsed.startSeconds;

    return {
      url: trimmedExplicit,
      videoId: explicitParsed.videoId,
      startSec,
      segmentStartSec: matchesNodeVideo ? nodeStart : null,
      segmentEndSec:
        matchesNodeVideo && nodeEnd !== null
          ? Math.max(nodeStart ?? 0, nodeEnd)
          : null,
    };
  }

  const candidateUrl =
    node?.resourceUrl?.trim() ||
    node?.videoUrl?.trim() ||
    (node?.videoId
      ? buildYouTubeWatchUrl(node.videoId, node.videoStartSec ?? 0)
      : "");

  if (!candidateUrl) return null;
  const parsed = parseYouTubeUrl(candidateUrl);
  if (!parsed) return null;

  const nodeStart =
    typeof node?.videoStartSec === "number" &&
    Number.isFinite(node.videoStartSec) &&
    node.videoStartSec >= 0
      ? Math.floor(node.videoStartSec)
      : null;
  const nodeEnd =
    typeof node?.videoEndSec === "number" &&
    Number.isFinite(node.videoEndSec) &&
    node.videoEndSec > 0
      ? Math.floor(node.videoEndSec)
      : null;

  const startSec = hasExplicitYouTubeTimestamp(candidateUrl)
    ? parsed.startSeconds
    : (nodeStart ?? parsed.startSeconds);

  return {
    url: candidateUrl,
    videoId: parsed.videoId,
    startSec,
    segmentStartSec: nodeStart,
    segmentEndSec: nodeEnd !== null ? Math.max(nodeStart ?? 0, nodeEnd) : null,
  };
}

export function shouldTriggerSegmentAutoPause(
  currentTimeSec: number,
  segmentEndSec: number | null,
  enabled: boolean,
  armed: boolean
): boolean {
  if (!enabled || !armed || segmentEndSec === null || segmentEndSec <= 0) {
    return false;
  }
  return Number.isFinite(currentTimeSec) && currentTimeSec >= segmentEndSec;
}
