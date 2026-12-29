// Unified YouTube URL parsing, chapter extraction, and multi-tier metadata
// / playlist resolution with zero-key public oEmbed fallback.
import {
  parseTimestampToSeconds,
  parseYouTubeUrl,
} from "./youtube";

const YOUTUBE_API_KEY_STORAGE_KEY = "youtube-data-api-key";
export const DEFAULT_MAX_PLAYLIST_VIDEOS = 500;
const PLAYLIST_FETCH_CONCURRENCY = 2;
const VIDEOS_API_BATCH_SIZE = 50;

export interface YouTubePlaylistProgress {
  phase: "listing" | "details";
  fetched: number;
  total: number | null;
  skippedUnavailable: number;
}

export interface ParsedYouTubeSourceUrl {
  videoId: string | null;
  playlistId: string | null;
  startSec: number;
  kind: "video" | "playlist" | "both";
  /** True when both `v=` (or short/live video ID) and `list=` are present in the same URL. */
  isAmbiguous: boolean;
  singleVideoUrl: string | null;
  playlistUrl: string | null;
  normalizedUrl: string;
}

export interface ExtractedYoutubeChapter {
  title: string;
  startSec: number;
  endSec: number;
}

export interface ExtractedYoutubePlaylistVideo {
  videoId: string;
  title: string;
  durationSec: number;
  thumbnailUrl: string;
  selected: boolean;
  description?: string;
}

export type ExtractedYoutubeQuality =
  | "chapters"
  | "playlist"
  | "transcript"
  | "title-only";

export interface ExtractedYoutubeSource {
  kind: "video" | "playlist";
  id: string;
  title: string;
  channelName: string;
  thumbnailUrl: string;
  totalDurationSec: number;
  chapters: ExtractedYoutubeChapter[];
  videos?: ExtractedYoutubePlaylistVideo[];
  transcriptText?: string;
  quality: ExtractedYoutubeQuality;
  /** Optional raw video description when fetched via middleware or Data API v3. */
  description?: string;
  /** Reported `pageInfo.totalResults` when fetched from playlist API/middleware. */
  totalPlaylistResults?: number;
  /** Count of unavailable/private/deleted entries skipped cleanly while preserving order. */
  skippedUnavailableCount?: number;
}

export interface ExtractYouTubeOptions {
  /** Disambiguate combined `?v=...&list=...` links in 1 click. */
  preferredKind?: "video" | "playlist";
  /** Optional explicit YouTube Data API v3 key (defaults to saved browser key). */
  apiKey?: string;
  /** Optional pasted text containing extra chapter timestamps alongside the link. */
  descriptionHint?: string;
  /** Attempt transcript fetch from `/api/yt-transcript` when video lacks chapters (default true). */
  includeTranscript?: boolean;
  /** Maximum playlist videos to load (1..500, default 500). */
  maxVideos?: number;
  /** Optional AbortSignal for cancelling large playlist fetches. */
  signal?: AbortSignal;
  /** Stream live pagination & duration-batching progress for UI status. */
  onProgress?: (progress: YouTubePlaylistProgress) => void;
}

const ANY_YOUTUBE_URL_PATTERN =
  /(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com)\/[^\s<>"'`]+/i;

const PLAYLIST_PARAM_PATTERN = /[?&#]list=([A-Za-z0-9_-]+)/i;

function readSavedYouTubeApiKey(): string {
  try {
    return localStorage.getItem(YOUTUBE_API_KEY_STORAGE_KEY)?.trim() ?? "";
  } catch {
    return "";
  }
}

export function defaultVideoThumbnailUrl(
  videoId: string,
  size: "mq" | "hq" = "hq"
): string {
  return `https://i.ytimg.com/vi/${videoId}/${size}default.jpg`;
}

/**
 * Parse every common YouTube URL shape (`watch?v=`, `youtu.be/`, `shorts/`,
 * `live/`, `embed/`, `playlist?list=`, and combined `?v=...&list=...&t=90s`).
 * Returns both IDs cleanly when both are present so callers can offer a 1-click
 * `Import Single Video` vs `Import Full Playlist` choice.
 */
export function parseYouTubeSourceUrl(
  input: string
): ParsedYouTubeSourceUrl | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(ANY_YOUTUBE_URL_PATTERN);
  const candidateUrl = urlMatch ? urlMatch[0] : trimmed;

  const parsedVideo = parseYouTubeUrl(candidateUrl);
  let playlistId: string | null = null;
  let startSec = parsedVideo?.startSeconds ?? 0;

  try {
    const urlObj = new URL(
      /^https?:\/\//i.test(candidateUrl)
        ? candidateUrl
        : `https://${candidateUrl}`
    );
    const hostname = urlObj.hostname.toLowerCase();
    const isYouTubeHost =
      hostname === "youtu.be" ||
      hostname.endsWith(".youtu.be") ||
      hostname === "youtube.com" ||
      hostname.endsWith(".youtube.com") ||
      hostname === "youtube-nocookie.com" ||
      hostname.endsWith(".youtube-nocookie.com");

    if (!isYouTubeHost) return null;

    const listParam = urlObj.searchParams.get("list")?.trim() ?? "";
    if (listParam && /^[A-Za-z0-9_-]+$/.test(listParam)) {
      playlistId = listParam;
    }

    if (!startSec) {
      const tParam =
        urlObj.searchParams.get("t") ?? urlObj.searchParams.get("start");
      if (tParam) {
        startSec = parseTimestampToSeconds(tParam);
      } else {
        const hashTime = urlObj.hash.match(/(?:t|start)=([^&]+)/i)?.[1];
        if (hashTime) startSec = parseTimestampToSeconds(hashTime);
      }
    }
  } catch {
    const fallbackList = candidateUrl.match(PLAYLIST_PARAM_PATTERN)?.[1] ?? null;
    if (fallbackList) playlistId = fallbackList;
  }

  const videoId = parsedVideo?.videoId ?? null;
  if (!videoId && !playlistId) return null;

  const singleVideoUrl = videoId
    ? `https://www.youtube.com/watch?v=${videoId}${
        startSec > 0 ? `&t=${startSec}` : ""
      }`
    : null;
  const playlistUrl = playlistId
    ? `https://www.youtube.com/playlist?list=${playlistId}`
    : null;

  const kind: ParsedYouTubeSourceUrl["kind"] =
    videoId && playlistId ? "both" : playlistId ? "playlist" : "video";

  return {
    videoId,
    playlistId,
    startSec,
    kind,
    isAmbiguous: Boolean(videoId && playlistId),
    singleVideoUrl,
    playlistUrl,
    normalizedUrl:
      kind === "playlist"
        ? (playlistUrl ?? candidateUrl)
        : (singleVideoUrl ?? playlistUrl ?? candidateUrl),
  };
}

function isValidTimestampToken(token: string): boolean {
  const parts = token.split(":").map((part) => Number(part));
  if (
    parts.length < 2 ||
    parts.length > 3 ||
    parts.some((part) => !Number.isInteger(part) || part < 0)
  ) {
    return false;
  }
  if (parts.length === 2) {
    const [, seconds] = parts;
    return seconds < 60;
  }
  const [, minutes, seconds] = parts;
  return minutes < 60 && seconds < 60;
}

function cleanChapterTopic(raw: string): string {
  return raw
    .replace(/^[-–—:.)|\s]+/, "")
    .replace(/[-–—:|\s]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parse chapter timestamps (`MM:SS` and `HH:MM:SS`) from a YouTube description,
 * sort chronologically, deduplicate identical timestamps, and compute `endSec`
 * from the following chapter's `startSec` (or `totalDurationSec` for the last).
 */
export function parseChaptersFromDescription(
  description: string,
  totalDurationSec = 0
): ExtractedYoutubeChapter[] {
  if (!description.trim()) return [];

  const rawEntries: Array<{ startSec: number; title: string }> = [];

  for (const line of description.split(/\r?\n/)) {
    if (!line.trim()) continue;
    // Skip URL lines or plain clock times with am/pm suffixes.
    if (/https?:\/\//i.test(line)) continue;
    if (/\b\d{1,2}:\d{2}\s*(?:am|pm)\b/i.test(line)) continue;

    // Leading timestamp: `0:00 Intro`, `1:04:12 Dynamic Programming`,
    // `(12:30) - Joins`, `[05:15] Setup`, `- 08:10 Case`, `1. [04:30] Variables`,
    // or range `05:15 - 08:20 Setup`.
    const leading = line.match(
      /^\s*(?:[-*•]\s*|\d+[.)]\s*)?[[(]?(\d{1,3}(?::\d{2}){1,2})[\])]?(?=$|[\s\-–—:.)|])(?:\s*[-–—]\s*[[(]?\d{1,3}(?::\d{2}){1,2}[\])]?)?\s*[-–—:.)|]?\s*(.+?)\s*$/
    );
    if (leading && isValidTimestampToken(leading[1])) {
      const title = cleanChapterTopic(leading[2]);
      if (title && /[\p{L}\p{N}]/u.test(title)) {
        rawEntries.push({
          startSec: parseTimestampToSeconds(leading[1]),
          title,
        });
        continue;
      }
    }

    // Trailing timestamp: `Functions and Scope - 21:00`, `5. Recursion | 01:02:10`
    const trailing = line.match(
      /^\s*(?:[-*•]\s*|\d+[.)]\s*)?(.+?)\s*(?:[-–—:.)|]\s*[[(]?|[[(])(\d{1,3}(?::\d{2}){1,2})[\])]?\s*$/
    );
    if (trailing && isValidTimestampToken(trailing[2])) {
      const title = cleanChapterTopic(trailing[1]);
      if (title && /[\p{L}\p{N}]/u.test(title)) {
        rawEntries.push({
          startSec: parseTimestampToSeconds(trailing[2]),
          title,
        });
      }
    }
  }

  rawEntries.sort((a, b) => a.startSec - b.startSec);

  const deduped: Array<{ startSec: number; title: string }> = [];
  const seenStartSecs = new Set<number>();
  for (const entry of rawEntries) {
    if (seenStartSecs.has(entry.startSec)) continue;
    seenStartSecs.add(entry.startSec);
    deduped.push(entry);
  }

  const cleanTotalDuration =
    Number.isFinite(totalDurationSec) && totalDurationSec > 0
      ? Math.floor(totalDurationSec)
      : 0;

  return deduped.map((entry, index) => {
    const next = deduped[index + 1];
    const endSec = next
      ? Math.max(entry.startSec, next.startSec)
      : Math.max(entry.startSec, cleanTotalDuration);
    return {
      title: entry.title,
      startSec: entry.startSec,
      endSec,
    };
  });
}

function parseIsoDurationSeconds(iso: string): number {
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!match) return 0;
  return (
    (Number(match[1]) || 0) * 3600 +
    (Number(match[2]) || 0) * 60 +
    (Number(match[3]) || 0)
  );
}

function pickThumbnailUrl(
  thumbnails: unknown,
  fallbackUrl: string
): string {
  if (!thumbnails || typeof thumbnails !== "object") return fallbackUrl;
  const record = thumbnails as Record<string, { url?: unknown } | undefined>;
  for (const tier of ["high", "medium", "standard", "default", "maxres"]) {
    const candidate = record[tier]?.url;
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate.trim();
    }
  }
  return fallbackUrl;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException("YouTube fetch cancelled.", "AbortError");
  }
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException
    ? error.name === "AbortError"
    : error instanceof Error && error.name === "AbortError";
}

function isUnavailablePlaylistTitle(title: string): boolean {
  const normalized = title.trim().toLowerCase();
  return (
    normalized === "private video" ||
    normalized === "deleted video" ||
    normalized === "[private video]" ||
    normalized === "[deleted video]"
  );
}

async function fetchJsonSafe<T>(
  url: string,
  signal?: AbortSignal
): Promise<T | null> {
  throwIfAborted(signal);
  try {
    const response = await fetch(url, signal ? { signal } : undefined);
    if (!response.ok) return null;
    const text = await response.text();
    if (!text.trim().startsWith("{") && !text.trim().startsWith("[")) {
      return null;
    }
    return JSON.parse(text) as T;
  } catch (err) {
    if (isAbortError(err)) throw err;
    return null;
  }
}

function extractYouTubeErrorReason(rawText: string): string {
  try {
    const parsed = JSON.parse(rawText) as {
      error?: { message?: string; errors?: Array<{ reason?: string }> };
    };
    return (
      parsed.error?.message ||
      parsed.error?.errors?.[0]?.reason ||
      ""
    );
  } catch {
    return rawText.slice(0, 140);
  }
}

async function fetchYouTubeApiJson<T>(
  url: string,
  signal?: AbortSignal
): Promise<T> {
  throwIfAborted(signal);
  const response = await fetch(url, signal ? { signal } : undefined);
  const rawText = await response.text();
  if (!response.ok) {
    const reason = extractYouTubeErrorReason(rawText);
    if (response.status === 403 || response.status === 429) {
      throw new Error(
        `YouTube Data API quota or rate limit (${response.status})${reason ? `: ${reason}` : "."}`
      );
    }
    throw new Error(
      `YouTube Data API error (${response.status})${reason ? `: ${reason}` : "."}`
    );
  }
  return JSON.parse(rawText) as T;
}

interface OEmbedPayload {
  title?: string;
  author_name?: string;
  thumbnail_url?: string;
  error?: string;
}

async function fetchPublicOEmbed(targetUrl: string): Promise<OEmbedPayload | null> {
  const noembed = await fetchJsonSafe<OEmbedPayload>(
    `https://noembed.com/embed?url=${encodeURIComponent(targetUrl)}`
  );
  if (noembed && !noembed.error && noembed.title?.trim()) {
    return noembed;
  }

  const ytOEmbed = await fetchJsonSafe<OEmbedPayload>(
    `https://www.youtube.com/oembed?url=${encodeURIComponent(targetUrl)}&format=json`
  );
  if (ytOEmbed && !ytOEmbed.error && ytOEmbed.title?.trim()) {
    return ytOEmbed;
  }

  return null;
}

interface MiddlewareMetaPayload {
  title?: string;
  author?: string;
  description?: string;
  durationSeconds?: number;
  chapters?: Array<{ timeLabel?: string; seconds?: number; topic?: string }>;
}

interface MiddlewareTranscriptPayload {
  text?: string;
  hasCaptions?: boolean;
}

function finalizeVideoChapters(
  rawChapters: MiddlewareMetaPayload["chapters"],
  description: string,
  descriptionHint: string,
  durationSec: number
): ExtractedYoutubeChapter[] {
  const normalizedMiddleware: Array<{ startSec: number; title: string }> = [];
  if (Array.isArray(rawChapters)) {
    for (const item of rawChapters) {
      if (!item || typeof item !== "object") continue;
      const title =
        typeof item.topic === "string" ? cleanChapterTopic(item.topic) : "";
      if (!title) continue;
      const startSec =
        typeof item.seconds === "number" && Number.isFinite(item.seconds)
          ? Math.max(0, Math.floor(item.seconds))
          : parseTimestampToSeconds(
              typeof item.timeLabel === "string" ? item.timeLabel : ""
            );
      normalizedMiddleware.push({ startSec, title });
    }
  }

  if (normalizedMiddleware.length > 0) {
    normalizedMiddleware.sort((a, b) => a.startSec - b.startSec);
    const deduped: Array<{ startSec: number; title: string }> = [];
    const seen = new Set<number>();
    for (const entry of normalizedMiddleware) {
      if (seen.has(entry.startSec)) continue;
      seen.add(entry.startSec);
      deduped.push(entry);
    }
    return deduped.map((entry, idx) => {
      const next = deduped[idx + 1];
      return {
        title: entry.title,
        startSec: entry.startSec,
        endSec: next
          ? Math.max(entry.startSec, next.startSec)
          : Math.max(entry.startSec, durationSec),
      };
    });
  }

  const fromDesc = parseChaptersFromDescription(description, durationSec);
  if (fromDesc.length > 0) return fromDesc;
  return parseChaptersFromDescription(descriptionHint, durationSec);
}

async function resolveSingleVideo(
  videoId: string,
  apiKey: string,
  options: ExtractYouTubeOptions
): Promise<ExtractedYoutubeSource> {
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const descriptionHint = options.descriptionHint ?? "";
  const includeTranscript = options.includeTranscript !== false;
  const fallbackThumb = defaultVideoThumbnailUrl(videoId);

  let title = "";
  let channelName = "";
  let thumbnailUrl = fallbackThumb;
  let totalDurationSec = 0;
  let description = "";
  let chapters: ExtractedYoutubeChapter[] = [];
  let transcriptText: string | undefined;

  // Tier 1: Existing local dev / serverless middleware
  const middlewareMeta = await fetchJsonSafe<MiddlewareMetaPayload>(
    `/api/yt-meta?v=${encodeURIComponent(videoId)}`
  );
  if (
    middlewareMeta &&
    (middlewareMeta.title?.trim() ||
      middlewareMeta.description?.trim() ||
      (middlewareMeta.chapters?.length ?? 0) > 0)
  ) {
    title = middlewareMeta.title?.trim() ?? "";
    channelName = middlewareMeta.author?.trim() ?? "";
    description = middlewareMeta.description ?? "";
    totalDurationSec =
      typeof middlewareMeta.durationSeconds === "number" &&
      Number.isFinite(middlewareMeta.durationSeconds) &&
      middlewareMeta.durationSeconds > 0
        ? Math.floor(middlewareMeta.durationSeconds)
        : 0;
    chapters = finalizeVideoChapters(
      middlewareMeta.chapters,
      description,
      descriptionHint,
      totalDurationSec
    );
  }

  // Tier 2: YouTube Data API v3 when middleware absent or missing rich data
  if (!title && apiKey) {
    const apiData = await fetchJsonSafe<{
      items?: Array<{
        snippet?: {
          title?: string;
          channelTitle?: string;
          description?: string;
          thumbnails?: unknown;
        };
        contentDetails?: { duration?: string };
      }>;
    }>(
      `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails&id=${encodeURIComponent(
        videoId
      )}&key=${encodeURIComponent(apiKey)}`
    );
    const item = apiData?.items?.[0];
    if (item?.snippet) {
      title = item.snippet.title?.trim() ?? "";
      channelName = item.snippet.channelTitle?.trim() ?? "";
      description = item.snippet.description ?? "";
      thumbnailUrl = pickThumbnailUrl(item.snippet.thumbnails, fallbackThumb);
      totalDurationSec = item.contentDetails?.duration
        ? parseIsoDurationSeconds(item.contentDetails.duration)
        : 0;
      chapters = finalizeVideoChapters(
        undefined,
        description,
        descriptionHint,
        totalDurationSec
      );
    }
  }

  // Tier 3: Zero-key public oEmbed fallback
  if (!title) {
    const oembed = await fetchPublicOEmbed(watchUrl);
    if (!oembed) {
      throw new Error(
        "Could not fetch YouTube video metadata from local API, Data API v3, or public oEmbed."
      );
    }
    title = oembed.title?.trim() ?? "YouTube Video";
    channelName = oembed.author_name?.trim() ?? "Unknown channel";
    if (oembed.thumbnail_url?.trim()) {
      thumbnailUrl = oembed.thumbnail_url.trim();
    }
    chapters = parseChaptersFromDescription(descriptionHint, totalDurationSec);
  }

  if (includeTranscript && chapters.length === 0) {
    const transcriptData = await fetchJsonSafe<MiddlewareTranscriptPayload>(
      `/api/yt-transcript?v=${encodeURIComponent(videoId)}`
    );
    const cleanedTranscript = transcriptData?.text?.trim();
    if (cleanedTranscript) {
      transcriptText = cleanedTranscript;
    }
  }

  const quality: ExtractedYoutubeQuality =
    chapters.length > 0
      ? "chapters"
      : transcriptText
        ? "transcript"
        : "title-only";

  return {
    kind: "video",
    id: videoId,
    title: title || "YouTube Video",
    channelName: channelName || "Unknown channel",
    thumbnailUrl,
    totalDurationSec,
    chapters,
    ...(transcriptText ? { transcriptText } : {}),
    ...(description ? { description } : {}),
    quality,
  };
}

interface MiddlewarePlaylistPayload {
  playlistTitle?: string;
  author?: string;
  totalCount?: number;
  totalPlaylistResults?: number;
  skippedUnavailableCount?: number;
  videos?: Array<{
    videoId?: string;
    title?: string;
    durationSeconds?: number;
  }>;
}

function clampMaxPlaylistVideos(maxVideos?: number): number {
  if (typeof maxVideos !== "number" || !Number.isFinite(maxVideos) || maxVideos <= 0) {
    return DEFAULT_MAX_PLAYLIST_VIDEOS;
  }
  return Math.min(DEFAULT_MAX_PLAYLIST_VIDEOS, Math.max(1, Math.floor(maxVideos)));
}

async function resolvePlaylistViaDataApi(
  playlistId: string,
  apiKey: string,
  maxVideos: number,
  options: ExtractYouTubeOptions
): Promise<ExtractedYoutubeSource> {
  const { signal, onProgress } = options;
  throwIfAborted(signal);

  const playlistMeta = await fetchJsonSafe<{
    items?: Array<{
      snippet?: {
        title?: string;
        channelTitle?: string;
        thumbnails?: unknown;
      };
    }>;
  }>(
    `https://www.googleapis.com/youtube/v3/playlists?part=snippet&id=${encodeURIComponent(
      playlistId
    )}&key=${encodeURIComponent(apiKey)}`,
    signal
  );

  const collected: Array<{
    videoId: string;
    title: string;
    fallbackThumb: string;
  }> = [];
  const seenVideoIds = new Set<string>();
  let playlistTitle = playlistMeta?.items?.[0]?.snippet?.title?.trim() ?? "";
  let channelName =
    playlistMeta?.items?.[0]?.snippet?.channelTitle?.trim() ?? "";
  let playlistThumb = pickThumbnailUrl(
    playlistMeta?.items?.[0]?.snippet?.thumbnails,
    ""
  );
  let pageToken = "";
  let skippedUnavailableCount = 0;
  let totalPlaylistResults: number | null = null;
  const maxPages = Math.ceil(maxVideos / 50) + 5;

  for (
    let page = 0;
    page < maxPages && collected.length < maxVideos;
    page += 1
  ) {
    throwIfAborted(signal);
    const itemsData = await fetchYouTubeApiJson<{
      nextPageToken?: string;
      pageInfo?: { totalResults?: number };
      items?: Array<{
        snippet?: {
          title?: string;
          channelTitle?: string;
          videoOwnerChannelTitle?: string;
          thumbnails?: unknown;
          resourceId?: { videoId?: string };
        };
        contentDetails?: { videoId?: string };
      }>;
    }>(
      `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&maxResults=50&playlistId=${encodeURIComponent(
        playlistId
      )}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}&key=${encodeURIComponent(
        apiKey
      )}`,
      signal
    );

    if (
      totalPlaylistResults === null &&
      typeof itemsData.pageInfo?.totalResults === "number" &&
      Number.isFinite(itemsData.pageInfo.totalResults)
    ) {
      totalPlaylistResults = Math.max(
        0,
        Math.floor(itemsData.pageInfo.totalResults)
      );
    }

    if (!Array.isArray(itemsData.items)) break;

    for (const entry of itemsData.items) {
      if (collected.length >= maxVideos) break;
      const videoId =
        entry.contentDetails?.videoId?.trim() ||
        entry.snippet?.resourceId?.videoId?.trim() ||
        "";
      const entryTitle = entry.snippet?.title?.trim() || "Untitled Video";
      if (!videoId || isUnavailablePlaylistTitle(entryTitle)) {
        skippedUnavailableCount += 1;
        continue;
      }
      if (!channelName) {
        channelName =
          entry.snippet?.videoOwnerChannelTitle?.trim() ||
          entry.snippet?.channelTitle?.trim() ||
          "";
      }
      if (seenVideoIds.has(videoId)) continue;
      seenVideoIds.add(videoId);
      collected.push({
        videoId,
        title: entryTitle,
        fallbackThumb: pickThumbnailUrl(
          entry.snippet?.thumbnails,
          defaultVideoThumbnailUrl(videoId, "mq")
        ),
      });
    }

    const effectiveTotal =
      totalPlaylistResults !== null
        ? Math.min(maxVideos, totalPlaylistResults)
        : null;
    onProgress?.({
      phase: "listing",
      fetched: collected.length,
      total: effectiveTotal,
      skippedUnavailable: skippedUnavailableCount,
    });

    if (!itemsData.nextPageToken || collected.length >= maxVideos) break;
    pageToken = itemsData.nextPageToken;
  }

  if (collected.length === 0) {
    throw new Error("No available videos were found in this playlist.");
  }

  const detailsById = new Map<
    string,
    { durationSec: number; description: string; thumbnailUrl?: string }
  >();

  // Strict 50-ID batching for `videos.list`, lightly throttled at max 2 concurrent calls.
  const batches: string[][] = [];
  for (let i = 0; i < collected.length; i += VIDEOS_API_BATCH_SIZE) {
    batches.push(
      collected.slice(i, i + VIDEOS_API_BATCH_SIZE).map((item) => item.videoId)
    );
  }

  let detailsLoaded = 0;
  for (
    let i = 0;
    i < batches.length;
    i += PLAYLIST_FETCH_CONCURRENCY
  ) {
    throwIfAborted(signal);
    const wave = batches.slice(i, i + PLAYLIST_FETCH_CONCURRENCY);
    await Promise.all(
      wave.map(async (batchIds) => {
        const joinedIds = batchIds.join(",");
        const videosData = await fetchJsonSafe<{
          items?: Array<{
            id?: string;
            snippet?: { description?: string; thumbnails?: unknown };
            contentDetails?: { duration?: string };
          }>;
        }>(
          `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails&id=${encodeURIComponent(
            joinedIds
          )}&key=${encodeURIComponent(apiKey)}`,
          signal
        );

        for (const v of videosData?.items ?? []) {
          if (!v.id) continue;
          detailsById.set(v.id, {
            durationSec: v.contentDetails?.duration
              ? parseIsoDurationSeconds(v.contentDetails.duration)
              : 0,
            description: v.snippet?.description ?? "",
            thumbnailUrl: pickThumbnailUrl(
              v.snippet?.thumbnails,
              defaultVideoThumbnailUrl(v.id, "mq")
            ),
          });
        }
        detailsLoaded = Math.min(
          collected.length,
          detailsLoaded + batchIds.length
        );
      })
    );
    onProgress?.({
      phase: "details",
      fetched: detailsLoaded,
      total: collected.length,
      skippedUnavailable: skippedUnavailableCount,
    });
  }

  const videos: ExtractedYoutubePlaylistVideo[] = collected.map((item) => {
    const detail = detailsById.get(item.videoId);
    return {
      videoId: item.videoId,
      title: item.title,
      durationSec: detail?.durationSec ?? 0,
      thumbnailUrl: detail?.thumbnailUrl || item.fallbackThumb,
      selected: true,
      ...(detail?.description ? { description: detail.description } : {}),
    };
  });

  if (!playlistThumb) {
    playlistThumb = defaultVideoThumbnailUrl(videos[0].videoId, "hq");
  }
  if (!playlistTitle) {
    playlistTitle = "YouTube Playlist";
  }

  return {
    kind: "playlist",
    id: playlistId,
    title: playlistTitle,
    channelName: channelName || "Unknown channel",
    thumbnailUrl: playlistThumb,
    totalDurationSec: videos.reduce((sum, v) => sum + v.durationSec, 0),
    chapters: [],
    videos,
    quality: "playlist",
    totalPlaylistResults: totalPlaylistResults ?? videos.length,
    ...(skippedUnavailableCount > 0 ? { skippedUnavailableCount } : {}),
  };
}

async function resolvePlaylist(
  playlistId: string,
  apiKey: string,
  options: ExtractYouTubeOptions
): Promise<ExtractedYoutubeSource> {
  const { signal, onProgress } = options;
  const maxVideos = clampMaxPlaylistVideos(options.maxVideos);
  const playlistUrl = `https://www.youtube.com/playlist?list=${playlistId}`;
  let dataApiError: Error | null = null;

  // Prefer direct YouTube Data API v3 first when an API key is available so
  // large playlists stream live pageInfo.totalResults progress and support abort.
  if (apiKey) {
    try {
      return await resolvePlaylistViaDataApi(
        playlistId,
        apiKey,
        maxVideos,
        options
      );
    } catch (error) {
      if (isAbortError(error)) throw error;
      dataApiError =
        error instanceof Error
          ? error
          : new Error("YouTube Data API playlist fetch failed.");
    }
  }

  // Fallback / keyless path: local dev or Vercel serverless `/api/yt-playlist`
  const middlewareData = await fetchJsonSafe<MiddlewarePlaylistPayload>(
    `/api/yt-playlist?list=${encodeURIComponent(playlistId)}&limit=${maxVideos}${
      apiKey ? `&key=${encodeURIComponent(apiKey)}` : ""
    }`,
    signal
  );
  if (
    middlewareData &&
    Array.isArray(middlewareData.videos) &&
    middlewareData.videos.length > 0
  ) {
    let localSkipped = middlewareData.skippedUnavailableCount ?? 0;
    const seenIds = new Set<string>();
    const videos: ExtractedYoutubePlaylistVideo[] = [];

    for (const v of middlewareData.videos) {
      if (videos.length >= maxVideos) break;
      const videoId = typeof v?.videoId === "string" ? v.videoId.trim() : "";
      const title = v?.title?.trim() || "Untitled Video";
      if (!videoId || isUnavailablePlaylistTitle(title)) {
        localSkipped += 1;
        continue;
      }
      if (seenIds.has(videoId)) continue;
      seenIds.add(videoId);
      videos.push({
        videoId,
        title,
        durationSec:
          typeof v.durationSeconds === "number" &&
          Number.isFinite(v.durationSeconds)
            ? Math.max(0, Math.floor(v.durationSeconds))
            : 0,
        thumbnailUrl: defaultVideoThumbnailUrl(videoId, "mq"),
        selected: true,
      });
    }

    if (videos.length > 0) {
      onProgress?.({
        phase: "details",
        fetched: videos.length,
        total:
          middlewareData.totalPlaylistResults ??
          middlewareData.totalCount ??
          videos.length,
        skippedUnavailable: localSkipped,
      });
      return {
        kind: "playlist",
        id: playlistId,
        title: middlewareData.playlistTitle?.trim() || "YouTube Playlist",
        channelName: middlewareData.author?.trim() || "Unknown channel",
        thumbnailUrl: defaultVideoThumbnailUrl(videos[0].videoId, "hq"),
        totalDurationSec: videos.reduce((sum, v) => sum + v.durationSec, 0),
        chapters: [],
        videos,
        quality: "playlist",
        totalPlaylistResults:
          middlewareData.totalPlaylistResults ?? videos.length,
        ...(localSkipped > 0 ? { skippedUnavailableCount: localSkipped } : {}),
      };
    }
  }

  if (dataApiError) {
    throw dataApiError;
  }

  // Zero-key public oEmbed fallback
  const oembed = await fetchPublicOEmbed(playlistUrl);
  if (oembed) {
    return {
      kind: "playlist",
      id: playlistId,
      title: oembed.title?.trim() || "YouTube Playlist",
      channelName: oembed.author_name?.trim() || "Unknown channel",
      thumbnailUrl: oembed.thumbnail_url?.trim() || "",
      totalDurationSec: 0,
      chapters: [],
      videos: [],
      quality: "playlist",
    };
  }

  throw new Error(
    "Could not fetch YouTube playlist metadata from Data API v3, local API, or public oEmbed."
  );
}

/**
 * Resolve unified video or playlist metadata across tiers:
 * 1) Dev / serverless middleware (`/api/yt-*`)
 * 2) YouTube Data API v3 (using saved or provided API key)
 * 3) Public `oEmbed` fallback (`noembed.com` / YouTube oEmbed)
 */
export async function extractYouTubeSource(
  input: string,
  options: ExtractYouTubeOptions = {}
): Promise<ExtractedYoutubeSource> {
  const parsed = parseYouTubeSourceUrl(input);
  if (!parsed) {
    throw new Error("That is not a supported YouTube video or playlist URL.");
  }

  const targetKind: "video" | "playlist" =
    parsed.kind === "both"
      ? options.preferredKind ?? "playlist"
      : parsed.kind;

  const apiKey = (options.apiKey ?? readSavedYouTubeApiKey()).trim();

  if (targetKind === "playlist" && parsed.playlistId) {
    return resolvePlaylist(parsed.playlistId, apiKey, options);
  }

  if (parsed.videoId) {
    return resolveSingleVideo(parsed.videoId, apiKey, options);
  }

  throw new Error("Could not determine a valid YouTube video or playlist ID.");
}
