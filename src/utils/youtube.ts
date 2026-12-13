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
    /(?:https?:\/\/)?(?:www\.)?(?:youtube\.com|m\.youtube\.com)\/[^\s#]*[?&]list=([A-Za-z0-9_-]+)/i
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
  return /^(?:https?:\/\/)?(?:www\.)?(?:youtube\.com|m\.youtube\.com)\/\S+$/i.test(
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
