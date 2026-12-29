// Multi-provider AI generation for trees, quizzes, and recall tools
import type { SkillChapter, SkillNode, SkillTree } from "../types/tree";
import {
  MAX_TREE_NODES,
  hasSubstantialNotes,
  normalizeSkillTree,
} from "./tree";
import { stripNoteFormatting } from "./markdown";
import { pruneTreePrerequisites } from "./layout";
import {
  formatTimestamp,
  isOnlyYouTubePlaylistUrl,
  parseTimestampToSeconds,
  parseYouTubePlaylistUrl,
  parseYouTubeUrl,
} from "./youtube";
import { getActiveProvider, loadAIConfig, saveAIConfig } from "./storage";
import {
  ALL_PHASE_COLOR_IDS,
  PHASE_PALETTE_IDS,
  getPhasePaletteToken,
} from "./phaseColors";
import {
  assignDistinctPhaseColors,
  breakLinearChainsIntoParallelBranches,
} from "./blueprintHelpers";
import { DEFAULT_MAX_PLAYLIST_VIDEOS } from "./youtubeExtractor";
import {
  AI_PROVIDER_PRESETS,
  AI_PROVIDER_REGISTRY,
  type AIProviderId,
  type AIProviderSettings,
  isProviderConfigured,
  isVisionCapableModel,
  providerSupportsMultimodal,
  providerSupportsNativePdf,
  resolveProviderBaseUrl,
} from "./providers";
import {
  classifyProviderError,
  classifyTimeoutError,
  computeRetryDelayMs,
  DEFAULT_INTER_PHASE_PACING_MS,
  GenerationPausedError,
  isPauseRequested,
  MAX_TRANSIENT_RETRIES,
  parseRetryDelaySeconds,
  runInterruptibleCountdown,
  throwIfPaused,
  waitInterPhasePacing,
  type ClassifiedProviderError,
  type GenerationRuntimeContext,
  type ProviderSelection,
} from "./aiResilience";
import {
  getFirstIncompletePhaseIndex,
  saveGenerationCheckpoint,
  type CheckpointOutlinePhase,
  type GenerationCheckpoint,
} from "./generationCheckpoint";
import { buildLocalPhaseOutline } from "./localTreeBuilder";

export {
  classifyProviderError,
  computeRetryDelayMs,
  GenerationPausedError,
  parseRetryDelaySeconds,
  type GenerationRuntimeContext,
};
import { renderPdfPagesToImages, isPdfSmallEnoughForInline } from "./pdfVision";
import {
  generateTreeFromLargePdfIfNeeded,
  type PdfDocumentType,
} from "./pdfChunker";

export type { PdfDocumentType };

const YOUTUBE_API_KEY_STORAGE_KEY = "youtube-data-api-key";
export const DEFAULT_GEMINI_MODEL =
  AI_PROVIDER_PRESETS.gemini.defaultModel;

function getGeminiEndpoint(model: string): string {
  const selectedModel =
    model.trim().replace(/^models\//, "") || DEFAULT_GEMINI_MODEL;
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    selectedModel
  )}:generateContent`;
}

export interface ChapterMarker {
  seconds: number;
  topic: string;
}

export interface YouTubeMetadata {
  url: string;
  title: string;
  authorName: string;
  description: string;
  chapters: ChapterMarker[];
  durationSeconds?: number;
}

export interface PlaylistVideo {
  index: number;
  videoId: string;
  title: string;
  durationSeconds: number;
}

export type PlaylistSource =
  | "browse"
  | "html"
  | "yt-dlp"
  | "rss"
  | "youtube-api";

export interface YouTubePlaylistContext {
  playlistId: string;
  title: string;
  author: string;
  source: PlaylistSource;
  debugErrors: string[];
  videos: PlaylistVideo[];
}

const YOUTUBE_URL_PATTERN =
  /(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?[^\s#]*v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i;

export function findYouTubeUrl(
  text: string
): { raw: string; clean: string } | null {
  const match = text.match(YOUTUBE_URL_PATTERN);
  if (!match) return null;
  return {
    raw: match[0],
    clean: `https://www.youtube.com/watch?v=${match[1]}`,
  };
}

export function getCleanYouTubeUrl(text: string): string | null {
  return findYouTubeUrl(text)?.clean ?? null;
}

export function isOnlyYouTubeUrl(text: string): boolean {
  const trimmed = text.trim();
  const link = findYouTubeUrl(trimmed);
  if (!link) return false;
  const remaining = trimmed
    .replace(link.raw, "")
    .replace(/^[?&][^\s]*$/, "")
    .trim();
  return remaining.length === 0;
}

interface NoembedResponse {
  title?: string;
  author_name?: string;
  error?: string;
}

export async function fetchYouTubeMetadata(
  youtubeUrl: string
): Promise<YouTubeMetadata> {
  const cleanUrl = getCleanYouTubeUrl(youtubeUrl);
  if (!cleanUrl) {
    throw new Error("That is not a supported YouTube URL.");
  }

  for (const endpoint of [
    `https://noembed.com/embed?url=${encodeURIComponent(cleanUrl)}`,
    `https://www.youtube.com/oembed?url=${encodeURIComponent(cleanUrl)}&format=json`,
  ]) {
    try {
      const response = await fetch(endpoint);
      if (!response.ok) continue;
      const data = (await response.json()) as NoembedResponse;
      const title = data.title?.trim();
      if (!data.error && title) {
        return {
          url: cleanUrl,
          title,
          authorName: data.author_name?.trim() || "Unknown channel",
          description: "",
          chapters: [],
        };
      }
    } catch {
      // Try next public oEmbed endpoint.
    }
  }

  throw new Error("YouTube metadata was unavailable.");
}

interface YouTubeMetaResponse {
  title?: string;
  author?: string;
  description?: string;
  durationSeconds?: number;
  chapters?: { timeLabel?: string; seconds?: number; topic?: string }[];
}

function normalizeFetchedChapters(value: unknown): ChapterMarker[] {
  if (!Array.isArray(value)) return [];

  const chapters: ChapterMarker[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const topic =
      typeof record.topic === "string" ? record.topic.trim() : "";
    if (!topic) continue;

    const seconds =
      typeof record.seconds === "number" && Number.isFinite(record.seconds)
        ? Math.max(0, Math.floor(record.seconds))
        : parseTimestampToSeconds(
            typeof record.timeLabel === "string" ? record.timeLabel : ""
          );

    chapters.push({ seconds, topic });
  }

  return chapters.sort((a, b) => a.seconds - b.seconds);
}

export function loadYouTubeApiKey(): string {
  try {
    return localStorage.getItem(YOUTUBE_API_KEY_STORAGE_KEY)?.trim() ?? "";
  } catch {
    return "";
  }
}

export function saveYouTubeApiKey(apiKey: string): void {
  const trimmed = apiKey.trim();
  if (trimmed) {
    localStorage.setItem(YOUTUBE_API_KEY_STORAGE_KEY, trimmed);
  } else {
    localStorage.removeItem(YOUTUBE_API_KEY_STORAGE_KEY);
  }
}

export async function fetchYouTubeContext(
  videoId: string
): Promise<YouTubeMetadata | null> {
  const cleanUrl = `https://www.youtube.com/watch?v=${videoId}`;

  // Preferred: the Vite dev middleware that reads the public watch page.
  try {
    const response = await fetch(
      `/api/yt-meta?v=${encodeURIComponent(videoId)}`
    );
    if (response.ok) {
      const data = (await response.json()) as YouTubeMetaResponse;
      const title = data.title?.trim() ?? "";
      const authorName = data.author?.trim() ?? "";
      const description = data.description ?? "";
      const chapters = normalizeFetchedChapters(data.chapters);
      const durationSeconds =
        typeof data.durationSeconds === "number" &&
        Number.isFinite(data.durationSeconds) &&
        data.durationSeconds > 0
          ? Math.floor(data.durationSeconds)
          : 0;

      if (title || description || chapters.length > 0) {
        return {
          url: cleanUrl,
          title: title || "YouTube video",
          authorName: authorName || "Unknown channel",
          description,
          chapters,
          ...(durationSeconds > 0 ? { durationSeconds } : {}),
        };
      }
    }
  } catch {
    // Static deployments do not have the middleware; try the API fallback.
  }

  // Fallback: YouTube Data API v3 (a saved data key, or the Gemini key).
  const apiKey = loadYouTubeApiKey() || loadGeminiApiKey();
  if (apiKey) {
    try {
      const response = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails&id=${encodeURIComponent(
          videoId
        )}&key=${encodeURIComponent(apiKey)}`
      );
      if (response.ok) {
        const data = (await response.json()) as {
          items?: {
            snippet?: {
              title?: string;
              channelTitle?: string;
              description?: string;
            };
            contentDetails?: {
              duration?: string;
            };
          }[];
        };
        const item = data.items?.[0];
        const snippet = item?.snippet;
        if (snippet) {
          const description = snippet.description ?? "";
          const durationSeconds = item?.contentDetails?.duration
            ? parseIsoDuration(item.contentDetails.duration)
            : 0;
          return {
            url: cleanUrl,
            title: snippet.title?.trim() || "YouTube video",
            authorName: snippet.channelTitle?.trim() || "Unknown channel",
            description,
            chapters: parseChapterMarkers(description),
            ...(durationSeconds > 0 ? { durationSeconds } : {}),
          };
        }
      }
    } catch {
      // Fall through to the noembed title lookup.
    }
  }

  // Last resort: fetch at least the real title/channel from noembed.
  try {
    return await fetchYouTubeMetadata(cleanUrl);
  } catch {
    return null;
  }
}

function parseIsoDuration(value: string): number {
  const match = value.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!match) return 0;
  return (
    (Number(match[1]) || 0) * 3600 +
    (Number(match[2]) || 0) * 60 +
    (Number(match[3]) || 0)
  );
}

function normalizePlaylistVideos(value: unknown): PlaylistVideo[] {
  if (!Array.isArray(value)) return [];

  return value
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const record = item as Record<string, unknown>;
      const videoId =
        typeof record.videoId === "string" ? record.videoId.trim() : "";
      if (!videoId) return null;

      return {
        index: 0,
        videoId,
        title:
          typeof record.title === "string" && record.title.trim()
            ? record.title.trim()
            : "Untitled video",
        durationSeconds:
          typeof record.durationSeconds === "number" &&
          Number.isFinite(record.durationSeconds)
            ? Math.max(0, Math.floor(record.durationSeconds))
            : 0,
      };
    })
    .filter((video): video is PlaylistVideo => video !== null)
    .map((video, index) => ({ ...video, index: index + 1 }));
}

export async function fetchYouTubePlaylistContext(
  playlistId: string
): Promise<YouTubePlaylistContext | null> {
  let lastError: string | undefined;
  const apiKey = loadYouTubeApiKey() || loadGeminiApiKey();

  try {
    const response = await fetch(
      `/api/yt-playlist?list=${encodeURIComponent(playlistId)}&limit=${DEFAULT_MAX_PLAYLIST_VIDEOS}${
        apiKey ? `&key=${encodeURIComponent(apiKey)}` : ""
      }`
    );
    if (response.ok) {
      const data = (await response.json()) as {
        source?: string;
        playlistTitle?: string;
        author?: string;
        videos?: unknown;
        debugErrors?: unknown;
      };
      const videos = normalizePlaylistVideos(data.videos);
      if (videos.length > 0) {
        const source: PlaylistSource =
          data.source === "browse" ||
          data.source === "html" ||
          data.source === "yt-dlp" ||
          data.source === "rss"
            ? data.source
            : "html";
        const debugErrors = Array.isArray(data.debugErrors)
          ? data.debugErrors.filter(
              (entry): entry is string => typeof entry === "string"
            )
          : [];
        return {
          playlistId,
          title: data.playlistTitle?.trim() || "YouTube playlist",
          author: data.author?.trim() || "Unknown channel",
          source,
          debugErrors,
          videos,
        };
      }
      lastError = "Playlist middleware returned no videos.";
    } else {
      let detail = "";
      try {
        const data = (await response.json()) as { error?: string };
        detail = data.error ?? "";
      } catch {
        // The response was not JSON.
      }
      lastError = detail
        ? `Playlist middleware: ${detail}`
        : `Playlist middleware responded with ${response.status}.`;
    }
  } catch (err) {
    lastError = `Playlist middleware: ${
      err instanceof Error ? err.message : "unavailable"
    }`;
  }

  if (!apiKey) {
    throw new Error(
      lastError || "Could not fetch YouTube playlist metadata."
    );
  }

  try {
    const collected: { videoId: string; title: string }[] = [];
    const seenIds = new Set<string>();
    let channelTitle = "";
    let pageToken = "";
    const isUnavailable = (t: string) => {
      const n = t.trim().toLowerCase();
      return (
        n === "private video" ||
        n === "deleted video" ||
        n === "[private video]" ||
        n === "[deleted video]"
      );
    };

    for (
      let page = 0;
      page < 20 && collected.length < DEFAULT_MAX_PLAYLIST_VIDEOS;
      page += 1
    ) {
      const itemsResponse = await fetch(
        `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&maxResults=50&playlistId=${encodeURIComponent(
          playlistId
        )}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}&key=${encodeURIComponent(
          apiKey
        )}`
      );
      if (!itemsResponse.ok) {
        throw new Error(
          `YouTube Data API responded with ${itemsResponse.status}.`
        );
      }

      const itemsData = (await itemsResponse.json()) as {
        nextPageToken?: string;
        items?: {
          snippet?: {
            title?: string;
            channelTitle?: string;
            resourceId?: { videoId?: string };
          };
          contentDetails?: { videoId?: string };
        }[];
      };

      if (!channelTitle) {
        channelTitle = itemsData.items?.[0]?.snippet?.channelTitle ?? "";
      }

      for (const item of itemsData.items ?? []) {
        if (collected.length >= DEFAULT_MAX_PLAYLIST_VIDEOS) break;
        const videoId =
          item.contentDetails?.videoId ??
          item.snippet?.resourceId?.videoId ??
          "";
        const title = item.snippet?.title?.trim() || "Untitled video";
        if (!videoId || isUnavailable(title) || seenIds.has(videoId)) {
          continue;
        }
        seenIds.add(videoId);
        collected.push({ videoId, title });
      }

      pageToken = itemsData.nextPageToken ?? "";
      if (!pageToken || collected.length >= DEFAULT_MAX_PLAYLIST_VIDEOS) break;
    }

    const items = collected.slice(0, DEFAULT_MAX_PLAYLIST_VIDEOS);
    if (items.length === 0) {
      throw new Error("YouTube Data API returned no playlist videos.");
    }

    const durationById = new Map<string, number>();
    const videoIds = items.map((item) => item.videoId);

    for (let index = 0; index < videoIds.length; index += 50) {
      const chunk = videoIds.slice(index, index + 50);
      const durationsResponse = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${encodeURIComponent(
          chunk.join(",")
        )}&key=${encodeURIComponent(apiKey)}`
      );
      if (!durationsResponse.ok) continue;

      const durationsData = (await durationsResponse.json()) as {
        items?: {
          id?: string;
          contentDetails?: { duration?: string };
        }[];
      };
      for (const item of durationsData.items ?? []) {
        if (item.id && item.contentDetails?.duration) {
          durationById.set(
            item.id,
            parseIsoDuration(item.contentDetails.duration)
          );
        }
      }
    }

    return {
      playlistId,
      title: "YouTube Playlist",
      author: channelTitle || "Unknown channel",
      source: "youtube-api",
      debugErrors: [],
      videos: items.map((item, index) => ({
        index: index + 1,
        videoId: item.videoId,
        title: item.title,
        durationSeconds: durationById.get(item.videoId) ?? 0,
      })),
    };
  } catch (err) {
    throw new Error(
      `${lastError ? `${lastError} | ` : ""}YouTube Data API: ${
        err instanceof Error ? err.message : "failed"
      }`,
      { cause: err }
    );
  }
}

type GeminiPart =
  | { text: string }
  | { fileData: { fileUri: string } }
  | { inlineData: { mimeType: string; data: string } };

function cleanChapterTopic(raw: string): string {
  return raw
    .replace(/^[-–—:.)|\s]+/, "")
    .replace(/[-–—:|\s]+$/, "")
    .trim();
}

export function parseChapterMarkers(text: string): ChapterMarker[] {
  const chapters: ChapterMarker[] = [];

  for (const line of text.split(/\r?\n/)) {
    const leading = line.match(
      /^\s*(?:[-*•]\s*|\d+[.)]\s*)?[[(]?(\d{1,2}(?::\d{2}){1,2})[\])]?(?=$|[\s\-–—:.)|])(?:\s*[-–—]\s*[[(]?\d{1,2}(?::\d{2}){1,2}[\])]?)?\s*[-–—:.)|]?\s*(.+?)\s*$/
    );
    if (leading) {
      const topic = cleanChapterTopic(leading[2]);
      if (topic && /[\p{L}\p{N}]/u.test(topic)) {
        chapters.push({
          seconds: parseTimestampToSeconds(leading[1]),
          topic,
        });
        continue;
      }
    }

    const trailing = line.match(
      /^\s*(?:[-*•]\s*|\d+[.)]\s*)?(.+?)\s*(?:[-–—:.)|]\s*[[(]?|[[(])(\d{1,2}(?::\d{2}){1,2})[\])]?\s*$/
    );
    if (trailing) {
      const topic = cleanChapterTopic(trailing[1]);
      if (topic && /[\p{L}\p{N}]/u.test(topic)) {
        chapters.push({
          seconds: parseTimestampToSeconds(trailing[2]),
          topic,
        });
      }
    }
  }

  return chapters.sort((a, b) => a.seconds - b.seconds);
}

export const SKILL_TREE_SYSTEM_PROMPT = `You are a curriculum designer who converts syllabus text, YouTube playlist lists, or PDF content into a SkillTree JSON object.

Return ONLY one JSON object. Do not use markdown, code fences, or commentary.

The JSON must have exactly this shape:
{
  "id": "kebab-case-unique-tree-id",
  "title": "Short descriptive tree title",
  "nodes": [
    {
      "id": "kebab-case-node-id",
      "title": "Node title",
      "description": "One or two sentences about what is learned.",
      "xp": 100,
      "prerequisites": ["another-node-id"],
      "status": "Locked",
      "notes": "",
      "links": [],
      "resourceUrl": "",
      "subQuests": [
        { "id": "sub-1", "text": "Recall question or worked step", "done": false }
      ],
      "sourceFile": "source-filename.pdf",
      "pdfPages": [startPage, endPage],
      "videoUrl": "https://www.youtube.com/watch?v=video-id&t=860",
      "videoId": "video-id",
      "videoTitle": "Optional source video title",
      "videoStartSec": 860,
      "videoEndSec": 1690
    }
  ],
  "edges": [
    { "source": "another-node-id", "target": "kebab-case-node-id" }
  ],
  "chapters": [
    { "id": "chapter-1", "title": "Phase Zone title", "nodeIds": ["node-id-1", "node-id-2"] }
  ]
}

Rules:
- Leave resourceUrl as an empty string unless source-link instructions are provided.
- Follow the node-count instruction for this request.
- Include exactly one final boss/capstone node that depends on the ends of the main branches.
- Foundation nodes must have an empty prerequisites array.
- Prerequisites must reference node ids that exist in the same JSON. Never self-reference. Never create cycles.
- List ONLY direct immediate parents in prerequisites. Never repeat a root or grandparent id when a closer parent already implies it.
- Keep 1-2 prerequisites per node. Use at most 3 only for the final capstone.
- Keep at most 3 direct children per node. No node may fan out into 6-7 outgoing lines.
- NEVER output a long straight linear chain of more than 4–5 sequential prerequisites (A → B → C → D → E → F...). Organize large courses and playlists into distinct topical Phase Zones.
- Within each Phase Zone, create a real branching DAG: place core concept/theory lessons as foundation nodes, and branch practice problems, LeetCode questions, examples, or sub-variants in PARALLEL (2–4 sibling branches) off their parent concept node rather than chaining every single practice video end-to-end.
- Connect Phase Zones through milestone/capstone nodes (or allow independent topic phases like Trees vs. Graphs to branch from shared foundations like Recursion/Arrays) so the skill tree forms a wide, balanced RPG map.
- Every prerequisite relationship must also appear as an edge (source = prerequisite, target = dependent node).
- Use realistic XP values that increase with difficulty, roughly 60 to 500.
- Every node must use status "Locked", notes "", and links [].
- All ids must be unique kebab-case strings.
- Clean, readable math formatting: write crisp Unicode math symbols (≡, ≤, ≥, ≠, →, ∑, ×, ∞, a², aᵢ, mod) in short description strings instead of garbled PDF artifacts or raw LaTeX fragments inside backticks.
- subQuests is optional: 0-2 starter recall questions or worked steps per node, each with { id, text, done: false }.
- pdfPages is optional [startPage, endPage] when the skill clearly comes from a specific page span in the source PDF; clamp both values to valid page numbers (>= 1).
- sourceFile is optional: exact filename (e.g. "Module1.pdf" or "LectureNotes.docx") of the primary source document this skill comes from when multiple files or named documents are provided.
- videoUrl, videoId, videoTitle, videoStartSec, videoEndSec are optional for video/playlist-sourced skills: attach the exact source videoId, videoTitle, videoStartSec, videoEndSec (clamped to video duration), and watch/timestamp URL (alongside resourceUrl) when derived from YouTube chapters or videos.
- chapters is optional: group related skills into Phase Zones with { id, title, nodeIds }; each nodeId must reference an existing node.
- Do not include any extra keys.`;

export function multiSourceRuleAppendix(sourceFileNames?: string[]): string {
  if (!sourceFileNames || sourceFileNames.length === 0) return "";
  if (sourceFileNames.length === 1) {
    return `

Source document:
- Skills originate from "${sourceFileNames[0]}". Set sourceFile to "${sourceFileNames[0]}" on nodes derived from it (alongside pdfPages or video citation fields when applicable).`;
  }

  const numberedList = sourceFileNames
    .map((name, index) => `  ${index + 1}. "${name}"`)
    .join("\n");

  return `

Multi-document synthesis rules (${sourceFileNames.length} attached sources, in user order):
${numberedList}
- Merge overlapping or repeated concepts across sources into unified skill nodes instead of creating duplicate nodes.
- Map distinct modules, files, or videos/playlists into distinct Phase Zones in chapters ({ id, title, nodeIds }), using distinct progression zones while keeping cross-source prerequisite edges intact.
- Attach the exact matching "sourceFile" from the list above (and "pdfPages": [startPage, endPage] for PDF sources) on every PDF/Word node.
- For skills originating from YouTube videos or chapters, populate "videoUrl", "videoId", "videoTitle", "videoStartSec", "videoEndSec", and "resourceUrl" with that exact video or chapter timestamp URL ("https://www.youtube.com/watch?v=...&t=...") when provided.`;
}

export function buildRangeConstraintNote(
  minNodes?: number,
  maxNodes?: number
): string {
  if (typeof maxNodes !== "number" || !Number.isFinite(maxNodes) || maxNodes <= 0) {
    return "";
  }
  const maxLimit = Math.min(MAX_TREE_NODES, Math.max(1, Math.round(maxNodes)));
  const minLimit =
    typeof minNodes === "number" && Number.isFinite(minNodes) && minNodes > 0
      ? Math.min(maxLimit, Math.max(1, Math.round(minNodes)))
      : undefined;

  if (minLimit !== undefined && minLimit < maxLimit) {
    const midpoint = Math.round((minLimit + maxLimit) / 2);
    return `

Skill count range for this request (STRICT CONTRACT):
- You MUST generate AT LEAST ${minLimit} and AT MOST ${maxLimit} distinct skills (aim near ~${midpoint} skills if source depth supports it). Stopping early at 20–30 skills when ${minLimit} is required is a failure.
- Break broad topics into atomic definitions, theorems, proof techniques, individual worked problem archetypes (e.g., separate distinct homework problems into distinct skills rather than one vague node), edge cases, and synthesis checkpoints, distributed proportionally across all uploaded files and page ranges.
- Write clean readable Unicode math symbols (≡, ≤, ≥, ≠, →, ∑, ×, ∞, ², ᵢ, mod) inside concise "description" strings instead of raw backticked LaTeX commands.`;
  }

  if (minLimit !== undefined) {
    return `

Node count for this request:
- Generate exactly ${maxLimit} distinct skills (at least ${minLimit}, at most ${maxLimit}).
- Break broad topics into atomic definitions, worked examples, and checkpoints; write clean Unicode math symbols (≡, ≤, ≥, ≠, →, ∑, ×, ∞, ², ᵢ, mod) in short descriptions instead of raw LaTeX.`;
  }

  return `

Node count for this request:
- Target up to ${maxLimit} nodes.
- Never exceed ${maxLimit} nodes.
- Write clean Unicode math symbols (≡, ≤, ≥, ≠, →, ∑, ×, ∞, ², ᵢ, mod) in short descriptions instead of raw LaTeX.`;
}

export function buildAiPrompt(
  sourceText: string,
  maxNodes?: number,
  documentType?: PdfDocumentType,
  customInstructions?: string,
  sourceFileNames?: string[],
  minNodes?: number
): string {
  const limitNote = buildRangeConstraintNote(minNodes, maxNodes);

  const docTypeNote = documentType
    ? `\n\n${documentTypeRuleAppendix(documentType)}`
    : "";
  const multiSourceNote = multiSourceRuleAppendix(sourceFileNames);
  const customNote = customInstructions
    ? `\n\nCustom instructions:\n${customInstructions}`
    : "";

  return `${SKILL_TREE_SYSTEM_PROMPT}${limitNote}${docTypeNote}${multiSourceNote}${customNote}

Syllabus / playlist content:
${sourceText}`;
}

/** Document-type specific rule appendix appended to the system prompt. */
export function documentTypeRuleAppendix(documentType: PdfDocumentType): string {
  switch (documentType) {
    case "course-roadmap":
      return `
Generation style: Course Roadmap (Video / Series).
- Map course chapters or playlist modules into distinct colored Phase Zones in the "chapters" array ({ id, title, nodeIds }).
- Sequence skills from setup/fundamentals to advanced synthesis while branching independent modules into parallel tracks.
- Attach exact videoUrl, videoId, videoTitle, videoStartSec, videoEndSec (and resourceUrl) to every video-sourced skill.`;
    case "code-along":
      return `
Generation style: Code-Along Project.
- Split lectures into concrete hands-on implementation milestones, setup checkpoints, feature builds, and testing/debugging steps.
- Add 1-2 practical implementation subQuests per skill showing what to build or verify next.
- Attach exact videoUrl, videoId, videoTitle, videoStartSec, videoEndSec (and resourceUrl) so learners jump directly to each build segment.`;
    case "fast-digest":
      return `
Generation style: Fast Concept Digest.
- Extract high-yield mental models, key definitions, core patterns, and edge cases concisely without fluff.
- Include 1-2 starter subQuests (Memory Leaves) per node for quick active recall.
- Attach exact videoUrl, videoId, videoTitle, videoStartSec, videoEndSec (and resourceUrl).`;
    case "problem-set":
      return `
Document type: Problem Set / Homework.
- Group skills by problem technique or method, not strictly by page order.
- Each skill node should represent a problem type with worked-step sub-quests (step-by-step subQuests showing how to solve that problem type).
- Build prerequisite chains: simpler problem types before harder variants.`;
    case "exam-cram":
      return `
Document type: Exam Cram Guide.
- Focus on high-yield concepts most likely to appear on an exam.
- Prioritize definitions, formulas, theorems, and worked examples.
- Every node should include 1-2 starter subQuests (Memory Leaves) for active recall: short Q&A pairs drawn from the node's content.
- Include a capstone "Final Review" node that depends on all main branches.`;
    case "textbook-chapters":
      return `
Document type: Textbook Chapters.
- Map each chapter into its own Phase Zone (chapters array), one per textbook chapter.
- Organize skills chapter-by-chapter with clear phase boundaries.
- Within each chapter, build a logical progression from foundation to application.
- Include a chapters array with { id, title, nodeIds } grouping each phase.`;
    case "concept-roadmap":
    default:
      return `
Document type: Concept Roadmap (default).
- Build a prerequisite skill DAG: foundation concepts first, then dependent skills.
- Logical parallel branches where topics are independent, converging into a capstone.`;
  }
}

export function loadGeminiApiKey(): string {
  return loadAIConfig().providers.gemini.apiKey;
}

export function saveGeminiApiKey(apiKey: string): void {
  const config = loadAIConfig();
  config.providers.gemini = {
    ...config.providers.gemini,
    apiKey: apiKey.trim(),
  };
  saveAIConfig(config);
}

export function loadGeminiModel(): string {
  return (
    loadAIConfig().providers.gemini.model.trim() || DEFAULT_GEMINI_MODEL
  );
}

export function saveGeminiModel(model: string): void {
  const config = loadAIConfig();
  config.providers.gemini = {
    ...config.providers.gemini,
    model: model.trim() || DEFAULT_GEMINI_MODEL,
  };
  saveAIConfig(config);
}

interface GeminiResponse {
  candidates?: {
    content?: {
      parts?: { text?: string }[];
    };
  }[];
}

interface OpenAICompatibleResponse {
  choices?: {
    message?: {
      content?: string;
    };
  }[];
}

interface AnthropicResponse {
  content?: Array<{
    type?: string;
    text?: string;
  }>;
}

export function stripThinkingTags(raw: string): string {
  // Strip <think>...</think> reasoning blocks emitted by reasoning models
  // (Nemotron, Kimi, DeepSeek-R1, Qwen-Thinking) before extracting JSON.
  let cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  if (/^\s*<think>/i.test(cleaned)) {
    const firstJsonIdx = cleaned.search(/[[{]/);
    if (firstJsonIdx !== -1) {
      cleaned = cleaned.slice(firstJsonIdx).trim();
    }
  }
  return cleaned;
}

function parseJsonResponse(raw: string): unknown {
  const withoutThink = stripThinkingTags(raw);
  const withoutFence = withoutThink
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```$/, "")
    .trim();
  try {
    return JSON.parse(withoutFence);
  } catch {
    const firstBrace = withoutFence.indexOf("{");
    const lastBrace = withoutFence.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(withoutFence.slice(firstBrace, lastBrace + 1));
    }
    throw new Error("Invalid JSON");
  }
}

interface StructuredJsonRequest {
  systemPrompt: string;
  userText: string;
  userImageParts?: { type: "image_url"; image_url: { url: string } }[];
  geminiParts?: GeminiPart[];
  maxOutputTokens?: number;
  temperature?: number;
}

class ProviderHttpError extends Error {
  classified: ClassifiedProviderError;
  constructor(classified: ClassifiedProviderError) {
    super(classified.userMessage);
    this.name = "ProviderHttpError";
    this.classified = classified;
  }
}

export function formatCompactPlaylistLine(video: {
  index: number;
  title: string;
  durationSeconds?: number;
  durationSec?: number;
}): string {
  const cleanTitle = video.title.replace(/\|/g, "-").replace(/\s+/g, " ").trim();
  const dur = video.durationSeconds ?? video.durationSec ?? 0;
  const minLabel = dur > 0 ? `${Math.max(1, Math.round(dur / 60))}m` : "0m";
  return `${video.index}|${cleanTitle}|${minLabel}`;
}

export function formatUltraMinimalOutlineLine(video: {
  index: number;
  title: string;
}): string {
  const cleaned = video.title
    .replace(/\|/g, "-")
    .replace(/\s*\([^)]*(?:official|full course|hindi|english|playlist)[^)]*\)\s*/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const shortTitle =
    cleaned.length > 55 ? `${cleaned.slice(0, 52).trimEnd()}...` : cleaned;
  return `${video.index}|${shortTitle}`;
}

export function compressPlaylistVideosForPrompt(videos: PlaylistVideo[]): string {
  return videos.map((v) => formatCompactPlaylistLine(v)).join("\n");
}

export function estimateCompressedPlaylistTokens(
  videos: Array<{
    index?: number;
    title: string;
    durationSeconds?: number;
    durationSec?: number;
  }>
): number {
  if (videos.length === 0) return 0;
  const text = videos
    .map((v, i) =>
      formatCompactPlaylistLine({
        index: v.index ?? i + 1,
        title: v.title,
        durationSeconds: v.durationSeconds,
        durationSec: v.durationSec,
      })
    )
    .join("\n");
  return Math.ceil(text.length / 4);
}

/**
 * Hydrate compact `"v": [42]` video index references locally into full
 * YouTube URLs, IDs, titles, and durations right after parsing AI JSON.
 */
export function hydrateCompactSkillPayload(
  rawParsed: unknown,
  videosByIndex: Map<number, PlaylistVideo>
): unknown {
  if (!isRecord(rawParsed) || !Array.isArray(rawParsed.nodes)) {
    return rawParsed;
  }

  const nextNodes = rawParsed.nodes.map((rawNode) => {
    if (!isRecord(rawNode)) return rawNode;
    const rawRefs = Array.isArray(rawNode.v)
      ? rawNode.v
      : typeof rawNode.v === "number"
        ? [rawNode.v]
        : [];
    const indices = rawRefs
      .map((val) => Number(val))
      .filter((n) => Number.isInteger(n) && videosByIndex.has(n));

    if (indices.length === 0) return rawNode;

    const primary = videosByIndex.get(indices[0])!;
    const primaryUrl = `https://www.youtube.com/watch?v=${primary.videoId}`;
    const extraLinks = indices
      .slice(1)
      .map((idx) => videosByIndex.get(idx))
      .filter((vid): vid is PlaylistVideo => Boolean(vid))
      .map((vid) => ({
        label: vid.title,
        url: `https://www.youtube.com/watch?v=${vid.videoId}`,
      }));

    const cloned: Record<string, unknown> = { ...rawNode };
    delete cloned.v;

    if (typeof cloned.videoId !== "string" || !cloned.videoId.trim()) {
      cloned.videoId = primary.videoId;
    }
    if (typeof cloned.videoUrl !== "string" || !cloned.videoUrl.trim()) {
      cloned.videoUrl = primaryUrl;
    }
    if (typeof cloned.videoTitle !== "string" || !cloned.videoTitle.trim()) {
      cloned.videoTitle = primary.title;
    }
    if (typeof cloned.resourceUrl !== "string" || !cloned.resourceUrl.trim()) {
      cloned.resourceUrl = primaryUrl;
    }
    if (typeof cloned.videoStartSec !== "number") {
      cloned.videoStartSec = 0;
    }
    if (
      typeof cloned.videoEndSec !== "number" &&
      primary.durationSeconds > 0
    ) {
      cloned.videoEndSec = primary.durationSeconds;
    }
    if (extraLinks.length > 0) {
      const existingLinks = Array.isArray(cloned.links) ? cloned.links : [];
      cloned.links = [...existingLinks, ...extraLinks];
    }
    return cloned;
  });

  return {
    ...rawParsed,
    nodes: nextNodes,
  };
}

async function requestGeminiJson(
  request: StructuredJsonRequest,
  settings: AIProviderSettings,
  model: string,
  signal?: AbortSignal
): Promise<unknown> {
  const apiKey = settings.apiKey.trim();
  if (!apiKey) {
    throw new Error("Gemini API key is missing in Settings.");
  }

  const endpoint = getGeminiEndpoint(model);
  const parts = request.geminiParts ?? [{ text: request.userText }];
  const maxOutputTokens = request.maxOutputTokens ?? 4096;
  const temperature = request.temperature ?? 0.7;

  const send = (
    requestParts: GeminiPart[],
    useGrounding = false,
    outputLimit = maxOutputTokens
  ) =>
    fetch(`${endpoint}?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: request.systemPrompt }],
        },
        contents: [
          {
            role: "user",
            parts: requestParts,
          },
        ],
        ...(useGrounding ? { tools: [{ googleSearch: {} }] } : {}),
        generationConfig: {
          responseMimeType: "application/json",
          temperature,
          maxOutputTokens: outputLimit,
        },
      }),
    });

  let activeParts = parts;
  let response = await send(activeParts);
  const hasNativePart = parts.some((part) => "fileData" in part);

  if (
    !response.ok &&
    hasNativePart &&
    (response.status === 400 || response.status === 404)
  ) {
    const textOnlyParts: GeminiPart[] = [
      {
        text: `${request.userText}

Native YouTube video input was unavailable. Use the title and channel metadata above as the authoritative subject.`,
      },
    ];
    activeParts = textOnlyParts;
    response = await send(activeParts, true);
    if (!response.ok) {
      response = await send(activeParts, false);
    }
  }

  if (!response.ok && response.status === 400 && maxOutputTokens > 8192) {
    const detail = await response.text();
    if (/maxOutputTokens|max_output_tokens|output.?tokens?/i.test(detail)) {
      response = await send(activeParts, false, 8192);
    } else {
      throw new ProviderHttpError(
        classifyProviderError(
          400,
          detail,
          "Gemini",
          response.headers?.get("Retry-After")
        )
      );
    }
  }

  if (!response.ok) {
    const detail = await response.text();
    throw new ProviderHttpError(
      classifyProviderError(
        response.status,
        detail,
        "Gemini",
        response.headers?.get("Retry-After")
      )
    );
  }

  const data = (await response.json()) as GeminiResponse;
  const raw = data.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? "")
    .join("")
    .trim();

  if (!raw) {
    throw new Error("Gemini returned an empty response. Try again.");
  }

  try {
    return parseJsonResponse(raw);
  } catch {
    throw new Error("Gemini returned invalid JSON. Try again.");
  }
}

function formatProviderNetworkError(
  providerId: AIProviderId,
  providerLabel: string,
  err: unknown
): Error {
  const preset = AI_PROVIDER_REGISTRY[providerId];
  const isNetworkBlock =
    err instanceof TypeError ||
    (err instanceof Error && /failed to fetch|network|cors/i.test(err.message));
  if (isNetworkBlock && preset.browserCorsMode === "proxy-recommended") {
    return new Error(
      `${providerLabel} blocked the direct browser request (CORS). In local dev (npm run dev) it routes through /api/nvidia-nim; on static builds, enter a custom CORS proxy URL in AI Settings or switch to a direct-CORS provider (Gemini, OpenRouter, Groq, or Cerebras).`
    );
  }
  if (isNetworkBlock) {
    return new Error(
      `Could not reach ${providerLabel} (${
        err instanceof Error ? err.message : "network or CORS error"
      }). Check your internet connection, Base URL, or CORS proxy.`
    );
  }
  return err instanceof Error ? err : new Error(`${providerLabel} request failed.`);
}

async function requestAnthropicJson(
  settings: AIProviderSettings,
  request: StructuredJsonRequest,
  signal?: AbortSignal
): Promise<unknown> {
  const preset = AI_PROVIDER_REGISTRY.anthropic;
  const apiKey = settings.apiKey.trim();
  if (!apiKey) {
    throw new Error(`${preset.label} API key is missing in Settings.`);
  }

  const baseUrl =
    resolveProviderBaseUrl("anthropic", settings) || preset.defaultBaseUrl;
  const model = settings.model.trim() || preset.defaultModel;
  const requestedMaxTokens = Math.min(32768, request.maxOutputTokens ?? 4096);

  const contentBlocks: Array<Record<string, unknown>> = [
    { type: "text", text: request.userText },
  ];
  for (const img of request.userImageParts ?? []) {
    const match = img.image_url.url.match(/^data:([^;]+);base64,(.+)$/i);
    if (match) {
      contentBlocks.push({
        type: "image",
        source: {
          type: "base64",
          media_type: match[1],
          data: match[2],
        },
      });
    }
  }

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/messages`, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      signal,
      body: JSON.stringify({
        model,
        max_tokens: requestedMaxTokens,
        temperature: request.temperature ?? 0.7,
        system: request.systemPrompt,
        messages: [
          {
            role: "user",
            content:
              contentBlocks.length === 1 ? request.userText : contentBlocks,
          },
        ],
      }),
    });
  } catch (err) {
    if (
      (err instanceof DOMException && err.name === "AbortError") ||
      (err instanceof Error && err.name === "AbortError")
    ) {
      throw err;
    }
    throw formatProviderNetworkError("anthropic", preset.label, err);
  }

  if (!response.ok) {
    const detail = await response.text();
    throw new ProviderHttpError(
      classifyProviderError(
        response.status,
        detail,
        preset.label,
        response.headers?.get("Retry-After")
      )
    );
  }

  const data = (await response.json()) as AnthropicResponse;
  const raw = (data.content ?? [])
    .filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text ?? "")
    .join("")
    .trim();

  if (!raw) {
    throw new Error(`${preset.label} returned an empty response. Try again.`);
  }

  try {
    return parseJsonResponse(raw);
  } catch {
    throw new Error(`${preset.label} returned invalid JSON. Try again.`);
  }
}

export const NVIDIA_FIRST_BYTE_TIMEOUT_MS = 35_000;
export const NVIDIA_IDLE_CHUNK_TIMEOUT_MS = 45_000;

function isNvidiaStreamingProvider(providerId: AIProviderId): boolean {
  return providerId === "nvidia";
}

function assertNonHtmlProviderResponse(
  response: Response,
  providerId: AIProviderId,
  providerLabel: string,
  baseUrl: string
): void {
  const contentType = response.headers?.get("content-type")?.toLowerCase() ?? "";
  if (contentType.includes("text/html")) {
    if (providerId === "nvidia" || baseUrl.startsWith("/api/nvidia-nim")) {
      throw new Error(
        "NVIDIA dev proxy not active — restart `npm run dev` locally or set a CORS Proxy URL in AI Settings."
      );
    }
    throw new Error(
      `${providerLabel} returned an HTML page instead of API JSON. Check your Base URL or CORS proxy setting.`
    );
  }
}

async function readNvidiaSseContent(
  response: Response,
  idleTimeoutMs: number,
  parentSignal: AbortSignal | undefined,
  onTimeout: () => void
): Promise<string> {
  if (!response.body) {
    const rawText = await response.text();
    return extractTextFromSseOrJson(rawText);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let sseBuffer = "";
  let accumulatedContent = "";
  let rawFallbackText = "";
  let sawSseDataLine = false;

  while (true) {
    if (parentSignal?.aborted) {
      await reader.cancel().catch(() => {});
      throw new DOMException("Aborted", "AbortError");
    }

    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    const readResult = await new Promise<ReadableStreamReadResult<Uint8Array>>(
      (resolve, reject) => {
        const onAbort = () => {
          if (idleTimer) clearTimeout(idleTimer);
          void reader.cancel().catch(() => {});
          reject(new DOMException("Aborted", "AbortError"));
        };
        parentSignal?.addEventListener("abort", onAbort, { once: true });

        idleTimer = setTimeout(() => {
          onTimeout();
          void reader.cancel().catch(() => {});
          reject(new DOMException("Stream idle timeout", "AbortError"));
        }, idleTimeoutMs);

        reader
          .read()
          .then((res) => {
            if (idleTimer) clearTimeout(idleTimer);
            parentSignal?.removeEventListener("abort", onAbort);
            resolve(res);
          })
          .catch((err) => {
            if (idleTimer) clearTimeout(idleTimer);
            parentSignal?.removeEventListener("abort", onAbort);
            reject(err);
          });
      }
    );

    if (readResult.done) break;
    const chunkText = decoder.decode(readResult.value, { stream: true });
    rawFallbackText += chunkText;
    sseBuffer += chunkText;

    const lines = sseBuffer.split(/\r?\n/);
    sseBuffer = lines.pop() ?? "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || !trimmed.startsWith("data:")) continue;
      sawSseDataLine = true;
      const payloadStr = trimmed.slice(5).trim();
      if (!payloadStr || payloadStr === "[DONE]") continue;
      try {
        const parsedChunk = JSON.parse(payloadStr) as {
          choices?: Array<{
            delta?: { content?: string | null; reasoning_content?: string | null };
            message?: { content?: string | null };
          }>;
        };
        const choice = parsedChunk.choices?.[0];
        const deltaContent = choice?.delta?.content;
        if (typeof deltaContent === "string" && deltaContent.length > 0) {
          accumulatedContent += deltaContent;
        } else if (typeof choice?.message?.content === "string") {
          accumulatedContent += choice.message.content;
        }
      } catch {
        // Ignore partial or heartbeat SSE JSON lines cleanly.
      }
    }
  }

  const trailing = decoder.decode();
  if (trailing) {
    rawFallbackText += trailing;
    sseBuffer += trailing;
  }
  for (const line of sseBuffer.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) continue;
    sawSseDataLine = true;
    const payloadStr = trimmed.slice(5).trim();
    if (!payloadStr || payloadStr === "[DONE]") continue;
    try {
      const parsedChunk = JSON.parse(payloadStr) as {
        choices?: Array<{
          delta?: { content?: string | null };
          message?: { content?: string | null };
        }>;
      };
      const choice = parsedChunk.choices?.[0];
      if (typeof choice?.delta?.content === "string") {
        accumulatedContent += choice.delta.content;
      } else if (typeof choice?.message?.content === "string") {
        accumulatedContent += choice.message.content;
      }
    } catch {
      // Ignore trailing non-JSON SSE fragment.
    }
  }

  if (sawSseDataLine) {
    return accumulatedContent.trim();
  }
  return extractTextFromSseOrJson(rawFallbackText);
}

function extractTextFromSseOrJson(rawText: string): string {
  const trimmed = rawText.trim();
  if (!trimmed) return "";
  if (trimmed.includes("data:")) {
    let out = "";
    for (const line of trimmed.split(/\r?\n/)) {
      const t = line.trim();
      if (!t.startsWith("data:")) continue;
      const body = t.slice(5).trim();
      if (!body || body === "[DONE]") continue;
      try {
        const chunk = JSON.parse(body) as {
          choices?: Array<{
            delta?: { content?: string | null };
            message?: { content?: string | null };
          }>;
        };
        const c = chunk.choices?.[0];
        if (typeof c?.delta?.content === "string") out += c.delta.content;
        else if (typeof c?.message?.content === "string") out += c.message.content;
      } catch {
        // Ignore malformed line
      }
    }
    if (out.trim()) return out.trim();
  }
  try {
    const data = JSON.parse(trimmed) as OpenAICompatibleResponse;
    return data.choices?.[0]?.message?.content?.trim() ?? "";
  } catch {
    return trimmed;
  }
}

async function requestOpenAICompatibleJson(
  providerId: AIProviderId,
  settings: AIProviderSettings,
  request: StructuredJsonRequest,
  runtimeCtx?: GenerationRuntimeContext
): Promise<unknown> {
  const signal = runtimeCtx?.signal;
  const preset = AI_PROVIDER_REGISTRY[providerId];
  const apiKey = settings.apiKey.trim();
  if (preset.apiKeyRequired && !apiKey) {
    throw new Error(`${preset.label} API key is missing in Settings.`);
  }

  const baseUrl = resolveProviderBaseUrl(providerId, settings);
  if (!baseUrl) {
    throw new Error(
      `Set a Base URL for ${preset.label} (for example http://localhost:11434/v1).`
    );
  }

  const model = settings.model.trim() || preset.defaultModel;
  if (!model) {
    throw new Error(`Set a model name for ${preset.label} in Settings.`);
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  // For Ollama / Local or key-optional endpoints, omit Authorization when empty.
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  if (providerId === "openrouter") headers["X-Title"] = "LoreTree";

  const requestedMaxTokens = Math.min(
    32768,
    request.maxOutputTokens ?? 4096
  );
  const useStreaming = isNvidiaStreamingProvider(providerId);
  const firstByteTimeoutMs =
    runtimeCtx?.firstByteTimeoutMs ?? NVIDIA_FIRST_BYTE_TIMEOUT_MS;
  const idleChunkTimeoutMs =
    runtimeCtx?.idleChunkTimeoutMs ?? NVIDIA_IDLE_CHUNK_TIMEOUT_MS;

  const userContent:
    | string
    | Array<{ type: string; text?: string; image_url?: { url: string } }> =
    request.userImageParts?.length
      ? [{ type: "text", text: request.userText }, ...request.userImageParts]
      : request.userText;

  // Model-safe parameter hygiene:
  // - Cerebras rejects `n > 1` or combined `tools` + `response_format`.
  // - NVIDIA NIM uses SSE `stream: true`; never inject `enable_thinking: false`
  //   on `deepseek-v4` models or unsupported `reasoning_budget`/`reasoning_effort` flags.
  const messages = [
    { role: "system", content: request.systemPrompt },
    { role: "user", content: userContent },
  ];
  const minimalOpenAIPayload: Record<string, unknown> = {
    model,
    messages,
    temperature: request.temperature ?? 0.7,
    max_tokens: requestedMaxTokens,
    ...(useStreaming ? { stream: true } : {}),
  };
  const body: Record<string, unknown> = {
    ...minimalOpenAIPayload,
    ...(providerId === "cerebras" || providerId === "nvidia"
      ? {}
      : { response_format: { type: "json_object" } }),
  };

  const timeoutState: {
    hit: { phase: "first-byte" | "idle-chunk"; timeoutSec: number } | null;
  } = { hit: null };

  const send = async (payload: Record<string, unknown>): Promise<Response> => {
    const attemptController = new AbortController();
    const onParentAbort = () => attemptController.abort();
    signal?.addEventListener("abort", onParentAbort, { once: true });

    let firstByteTimer: ReturnType<typeof setTimeout> | null = null;
    if (useStreaming) {
      firstByteTimer = setTimeout(() => {
        timeoutState.hit = {
          phase: "first-byte",
          timeoutSec: Math.max(1, Math.round(firstByteTimeoutMs / 1000)),
        };
        attemptController.abort();
      }, firstByteTimeoutMs);
    }

    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers,
        signal: attemptController.signal,
        body: JSON.stringify(payload),
      });
      if (firstByteTimer) clearTimeout(firstByteTimer);
      signal?.removeEventListener("abort", onParentAbort);
      return res;
    } catch (err) {
      if (firstByteTimer) clearTimeout(firstByteTimer);
      signal?.removeEventListener("abort", onParentAbort);
      if (timeoutState.hit) {
        throw new ProviderHttpError(
          classifyTimeoutError(
            preset.label,
            timeoutState.hit.phase,
            timeoutState.hit.timeoutSec
          )
        );
      }
      if (
        (err instanceof DOMException && err.name === "AbortError") ||
        (err instanceof Error && err.name === "AbortError")
      ) {
        throw err;
      }
      throw formatProviderNetworkError(providerId, preset.label, err);
    }
  };

  let response = await send(body);
  assertNonHtmlProviderResponse(response, providerId, preset.label, baseUrl);

  if (response.status === 400) {
    const detail = await response.text();
    let adjusted = { ...body };
    let retried = false;

    if (
      /chat_template_kwargs|reasoning|enable_thinking|extra_body/i.test(detail)
    ) {
      adjusted = {
        ...minimalOpenAIPayload,
        ...(requestedMaxTokens > 8192 ? { max_tokens: 8192 } : {}),
      };
      retried = true;
    } else if (/response_format/i.test(detail) && "response_format" in adjusted) {
      delete adjusted.response_format;
      retried = true;
    } else if (
      requestedMaxTokens > 8192 &&
      /max_tokens|max_completion_tokens|token/i.test(detail)
    ) {
      adjusted = { ...adjusted, max_tokens: 8192 };
      retried = true;
    }

    if (retried) {
      timeoutState.hit = null;
      response = await send(adjusted);
      assertNonHtmlProviderResponse(response, providerId, preset.label, baseUrl);
    } else {
      throw new ProviderHttpError(
        classifyProviderError(
          400,
          detail,
          preset.label,
          response.headers?.get("Retry-After")
        )
      );
    }
  }

  if (!response.ok) {
    const detail = await response.text();
    throw new ProviderHttpError(
      classifyProviderError(
        response.status,
        detail,
        preset.label,
        response.headers?.get("Retry-After")
      )
    );
  }

  let raw: string;
  const okContentType =
    response.headers?.get("content-type")?.toLowerCase() ?? "";
  if (useStreaming || okContentType.includes("text/event-stream")) {
    try {
      raw = await readNvidiaSseContent(
        response,
        idleChunkTimeoutMs,
        signal,
        () => {
          timeoutState.hit = {
            phase: "idle-chunk",
            timeoutSec: Math.max(1, Math.round(idleChunkTimeoutMs / 1000)),
          };
        }
      );
    } catch (err) {
      if (timeoutState.hit) {
        throw new ProviderHttpError(
          classifyTimeoutError(
            preset.label,
            timeoutState.hit.phase,
            timeoutState.hit.timeoutSec
          )
        );
      }
      throw err;
    }
  } else {
    const data = (await response.json()) as OpenAICompatibleResponse;
    raw = data.choices?.[0]?.message?.content?.trim() ?? "";
  }

  if (!raw) {
    throw new Error(`${preset.label} returned an empty response. Try again.`);
  }

  try {
    return parseJsonResponse(raw);
  } catch {
    throw new Error(`${preset.label} returned invalid JSON. Try again.`);
  }
}

export async function fetchProviderModels(
  providerId: AIProviderId,
  settings: AIProviderSettings,
  signal?: AbortSignal
): Promise<string[]> {
  const preset = AI_PROVIDER_REGISTRY[providerId];
  if (!preset.supportsLiveModelFetch) {
    return preset.presetModels.map((m) => m.id);
  }

  const apiKey = settings.apiKey.trim();
  if (preset.apiKeyRequired && !apiKey) {
    throw new Error(`Enter your ${preset.label} API key first to fetch models.`);
  }

  const baseUrl = resolveProviderBaseUrl(providerId, settings);
  if (!baseUrl) {
    throw new Error(`Set a Base URL for ${preset.label} before fetching models.`);
  }

  const headers: Record<string, string> = {};
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  if (providerId === "openrouter") headers["X-Title"] = "LoreTree";

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/models`, {
      method: "GET",
      headers,
      signal,
    });
  } catch (err) {
    throw formatProviderNetworkError(providerId, preset.label, err);
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    if (response.status === 401) {
      throw new Error(`401 Invalid API Key for ${preset.label}.`);
    }
    if (response.status === 403 && providerId === "nvidia") {
      throw new Error(
        "403 Missing Public API permission (check build.nvidia.com org settings)."
      );
    }
    throw new Error(
      `${preset.label} model list failed (${response.status}). ${detail.slice(0, 160)}`
    );
  }

  const data = (await response.json()) as {
    data?: Array<{ id?: string }>;
    models?: Array<{ id?: string; name?: string }>;
  };

  const rawList = Array.isArray(data.data)
    ? data.data.map((m) => m.id)
    : Array.isArray(data.models)
      ? data.models.map((m) => m.id ?? m.name)
      : [];

  const unique = Array.from(
    new Set(
      rawList
        .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
        .map((id) => id.trim())
    )
  ).sort((a, b) => a.localeCompare(b));

  return unique;
}

export interface ConnectionTestResult {
  ok: boolean;
  status?: number;
  latencyMs: number;
  label: string;
  detail?: string;
}

export async function testProviderConnection(
  providerId: AIProviderId,
  settings: AIProviderSettings
): Promise<ConnectionTestResult> {
  const preset = AI_PROVIDER_REGISTRY[providerId];
  const apiKey = settings.apiKey.trim();
  const model = settings.model.trim() || preset.defaultModel;

  if (preset.apiKeyRequired && !apiKey) {
    return {
      ok: false,
      latencyMs: 0,
      label: `${preset.label} API key required`,
    };
  }

  const baseUrl = resolveProviderBaseUrl(providerId, settings);
  if (!baseUrl || !model) {
    return {
      ok: false,
      latencyMs: 0,
      label: "Base URL and Model required",
    };
  }

  const startedAt =
    typeof performance !== "undefined" ? performance.now() : Date.now();
  const elapsed = () =>
    Math.max(
      1,
      Math.round(
        (typeof performance !== "undefined" ? performance.now() : Date.now()) -
          startedAt
      )
    );

  let testTimedOut = false;
  const controller = new AbortController();
  const timeoutMs = 15_000;
  const timer = setTimeout(() => {
    testTimedOut = true;
    controller.abort();
  }, timeoutMs);

  const timeoutDiagnostic =
    providerId === "nvidia"
      ? "504 / Timeout — NVIDIA hosted model degraded or timing out; try meta/llama-3.1-8b-instruct or switch to Gemini / Groq / Cerebras / OpenRouter"
      : `504 / Timeout — ${preset.label} did not respond within 15s`;

  try {
    let response: Response;
    if (preset.protocol === "gemini") {
      const endpoint = getGeminiEndpoint(model);
      response = await fetch(`${endpoint}?key=${encodeURIComponent(apiKey)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: "Reply with OK." }] }],
          generationConfig: { maxOutputTokens: 8, temperature: 0 },
        }),
      });
    } else if (preset.protocol === "anthropic") {
      response = await fetch(`${baseUrl}/messages`, {
        method: "POST",
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          "content-type": "application/json",
          "anthropic-dangerous-direct-browser-access": "true",
        },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          max_tokens: 8,
          temperature: 0,
          messages: [{ role: "user", content: "Reply with OK." }],
        }),
      });
    } else {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      if (providerId === "openrouter") headers["X-Title"] = "LoreTree";
      const useStreamPing = isNvidiaStreamingProvider(providerId);
      response = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: "Reply with OK." }],
          max_tokens: 8,
          temperature: 0,
          ...(useStreamPing ? { stream: true } : {}),
        }),
      });
    }

    const contentType =
      response.headers?.get("content-type")?.toLowerCase() ?? "";
    if (contentType.includes("text/html")) {
      clearTimeout(timer);
      return {
        ok: false,
        latencyMs: elapsed(),
        label:
          providerId === "nvidia" || baseUrl.startsWith("/api/nvidia-nim")
            ? "NVIDIA dev proxy inactive (restart npm run dev or set CORS proxy)"
            : "Proxy / Base URL returned HTML instead of API JSON",
      };
    }

    if (response.ok) {
      if (
        isNvidiaStreamingProvider(providerId) &&
        (contentType.includes("text/event-stream") || response.body)
      ) {
        try {
          await readNvidiaSseContent(
            response,
            timeoutMs,
            controller.signal,
            () => {
              testTimedOut = true;
            }
          );
        } catch (streamErr) {
          clearTimeout(timer);
          if (testTimedOut) {
            return {
              ok: false,
              status: 504,
              latencyMs: elapsed(),
              label: timeoutDiagnostic,
            };
          }
          throw streamErr;
        }
      }
      clearTimeout(timer);
      const latencyMs = elapsed();
      return {
        ok: true,
        status: response.status,
        latencyMs,
        label: `Connected (${latencyMs}ms)`,
      };
    }

    clearTimeout(timer);
    const latencyMs = elapsed();
    const detail = (await response.text().catch(() => "")).slice(0, 200);
    if (response.status === 401) {
      return {
        ok: false,
        status: 401,
        latencyMs,
        label: "401 Invalid API Key",
        detail,
      };
    }
    if (response.status === 403) {
      return {
        ok: false,
        status: 403,
        latencyMs,
        label:
          providerId === "nvidia"
            ? "403 Missing Public API permission — check Public API Endpoints entitlement on build.nvidia.com"
            : "403 Access Forbidden",
        detail,
      };
    }
    if (response.status === 504) {
      return {
        ok: false,
        status: 504,
        latencyMs,
        label: timeoutDiagnostic,
        detail,
      };
    }
    if (response.status === 502 || response.status === 503 || response.status === 500) {
      return {
        ok: false,
        status: response.status,
        latencyMs,
        label: `${preset.label} ${
          response.status === 503
            ? "overloaded (503)"
            : response.status === 502
              ? "bad gateway (502)"
              : "server error (500)"
        }`,
        detail,
      };
    }
    if (response.status === 429) {
      return {
        ok: false,
        status: 429,
        latencyMs,
        label: "429 Quota/Rate Limit",
        detail,
      };
    }
    if (response.status === 402) {
      return {
        ok: false,
        status: 402,
        latencyMs,
        label: "402 Credits Depleted",
        detail,
      };
    }
    return {
      ok: false,
      status: response.status,
      latencyMs,
      label: `HTTP ${response.status} Error`,
      detail,
    };
  } catch (err) {
    clearTimeout(timer);
    const latencyMs = elapsed();
    if (testTimedOut) {
      return {
        ok: false,
        status: 504,
        latencyMs,
        label: timeoutDiagnostic,
      };
    }
    const isCorsOrNetwork =
      err instanceof TypeError ||
      (err instanceof Error && /failed to fetch|network|cors/i.test(err.message));
    return {
      ok: false,
      latencyMs,
      label: isCorsOrNetwork
        ? "CORS Blocked (proxy needed)"
        : err instanceof Error
          ? err.message
          : "Connection failed",
    };
  }
}

export async function requestStructuredJson(
  request: StructuredJsonRequest,
  runtimeCtx?: GenerationRuntimeContext,
  phaseHint?: string
): Promise<unknown> {
  let activeSelection: ProviderSelection =
    runtimeCtx?.activeProvider ?? getActiveProvider();

  const tryFailover = (status: number, summaryReason: string): boolean => {
    const fb = runtimeCtx?.fallbackProvider;
    if (
      !runtimeCtx ||
      !fb ||
      !isProviderConfigured(fb.id, fb.settings)
    ) {
      return false;
    }
    const fromId = activeSelection.id;
    const fromLabel = AI_PROVIDER_PRESETS[fromId].label;
    const toLabel = AI_PROVIDER_PRESETS[fb.id].label;
    const toModel =
      fb.settings.model.trim() || AI_PROVIDER_PRESETS[fb.id].defaultModel;

    runtimeCtx.activeProvider = fb;
    runtimeCtx.fallbackProvider = null;
    activeSelection = fb;

    const note = `${fromLabel} busy (${status}) — seamlessly continuing ${
      phaseHint || "remaining work"
    } via ${toLabel}...`;
    runtimeCtx.onStatus?.(note);
    runtimeCtx.onProviderSwitched?.({
      fromId,
      toId: fb.id,
      toModel,
      reason: summaryReason,
    });
    return true;
  };

  while (true) {
    const preset = AI_PROVIDER_PRESETS[activeSelection.id];
    const model = activeSelection.settings.model.trim() || preset.defaultModel;
    let attempt = 0;

    while (true) {
      throwIfPaused(runtimeCtx, true);

      try {
        if (preset.protocol === "gemini") {
          return await requestGeminiJson(
            request,
            activeSelection.settings,
            model,
            runtimeCtx?.signal
          );
        }
        if (preset.protocol === "anthropic") {
          return await requestAnthropicJson(
            activeSelection.settings,
            request,
            runtimeCtx?.signal
          );
        }
        return await requestOpenAICompatibleJson(
          activeSelection.id,
          activeSelection.settings,
          request,
          runtimeCtx
        );
      } catch (err) {
        if (
          isPauseRequested(runtimeCtx) ||
          (err instanceof DOMException && err.name === "AbortError") ||
          (err instanceof Error && err.name === "AbortError")
        ) {
          throw new GenerationPausedError(
            "Generation paused. Your completed progress is saved — resume anytime.",
            {
              reason: "user-paused",
              checkpointSaved: true,
              providerId: activeSelection.id,
            }
          );
        }

        if (err instanceof GenerationPausedError) {
          throw err;
        }

        if (err instanceof ProviderHttpError) {
          const { classified } = err;
          if (classified.kind === "daily_quota") {
            if (tryFailover(classified.status, classified.userMessage)) {
              break; // Switch to fallback provider outer loop cleanly.
            }
            throw new GenerationPausedError(classified.userMessage, {
              reason: "daily-quota",
              checkpointSaved: true,
              providerId: activeSelection.id,
              status: classified.status,
            });
          }

          if (
            classified.kind === "transient_rate_or_demand" ||
            classified.kind === "gateway_timeout"
          ) {
            if (runtimeCtx) runtimeCtx.hadRateLimitWarning = true;
            const maxRetries = classified.maxRetries ?? MAX_TRANSIENT_RETRIES;
            const scheduleSec =
              runtimeCtx?.backoffScheduleSec ?? classified.retryScheduleSec;
            const minServerDelaySec =
              classified.kind === "gateway_timeout" &&
              !runtimeCtx?.backoffScheduleSec
                ? 5
                : 2;

            if (attempt < maxRetries) {
              const delayMs = computeRetryDelayMs(
                attempt,
                classified.retryAfterSec,
                scheduleSec,
                runtimeCtx?.rng,
                minServerDelaySec
              );
              const nextAttempt = attempt + 1;
              const prefix = phaseHint ? `${phaseHint}: ` : "";
              const label =
                classified.shortLabel ??
                (classified.status === 503
                  ? "Model overloaded (503)"
                  : `${preset.label} rate limit (${classified.status})`);
              await runInterruptibleCountdown(
                delayMs,
                (sec) =>
                  `${prefix}${label} — retrying in ${sec}s (attempt ${nextAttempt}/${maxRetries})...`,
                runtimeCtx
              );
              attempt = nextAttempt;
              continue;
            }

            if (tryFailover(classified.status, classified.userMessage)) {
              break;
            }
            throw new GenerationPausedError(
              `${classified.userMessage} Retried ${maxRetries} times without success. Progress is saved — switch providers or resume later.`,
              {
                reason:
                  classified.kind === "gateway_timeout"
                    ? "gateway-timeout"
                    : "transient-exhausted",
                checkpointSaved: true,
                providerId: activeSelection.id,
                status: classified.status,
              }
            );
          }

          throw new Error(classified.userMessage, { cause: err });
        }

        throw err;
      }
    }
  }
}

function slugifyPlaylistTitle(value: string): string {
  return (
    value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "video"
  );
}

function defaultPlaylistXp(durationSeconds: number): number {
  const minutes = Math.max(0, durationSeconds) / 60;
  return Math.min(120, Math.max(50, 50 + Math.round(minutes * 1.5)));
}

function parsePrerequisiteIndex(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isInteger(value) ? value : null;
  }
  if (typeof value !== "string") return null;

  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);

  const match =
    trimmed.match(/(?:node|video)[-_ ]?(\d+)/i) ??
    trimmed.match(/^v(\d+)/i) ??
    trimmed.match(/(\d+)$/);
  return match ? Number(match[1]) : null;
}

interface PlaylistPhaseGroup {
  id: string;
  title: string;
  colorToken: string;
  videos: PlaylistVideo[];
}

function deterministicPhasePartition(
  videos: PlaylistVideo[],
  maxVideosPerPhase: number
): PlaylistPhaseGroup[] {
  const safeCap = Math.max(8, maxVideosPerPhase);
  const groups: PlaylistPhaseGroup[] = [];
  const totalPhases = Math.max(1, Math.ceil(videos.length / safeCap));

  for (let p = 0; p < totalPhases; p += 1) {
    const start = p * safeCap;
    const chunk = videos.slice(start, start + safeCap);
    if (chunk.length === 0) continue;
    groups.push({
      id: `phase-${groups.length + 1}`,
      title: `Module ${groups.length + 1} (Videos ${chunk[0].index}–${chunk[chunk.length - 1].index})`,
      colorToken: getPhasePaletteToken(groups.length),
      videos: chunk,
    });
  }
  return groups;
}

async function partitionPlaylistIntoPhases(
  playlist: YouTubePlaylistContext,
  videos: PlaylistVideo[],
  maxVideosPerPhase = 35,
  onNotice?: (message: string) => void,
  runtimeCtx?: GenerationRuntimeContext,
  options?: {
    fastLocalOutline?: boolean;
  }
): Promise<{ groups: PlaylistPhaseGroup[]; usedLocalFallback: boolean }> {
  if (videos.length <= 12) {
    return {
      groups: [
        {
          id: "phase-1",
          title: playlist.title,
          colorToken: getPhasePaletteToken(0),
          videos,
        },
      ],
      usedLocalFallback: false,
    };
  }

  const buildLocalGroups = (cap: number): PlaylistPhaseGroup[] => {
    const outline = buildLocalPhaseOutline(videos, cap);
    const groups = groupsFromPhaseOutline(outline, videos);
    return groups.length > 0
      ? groups
      : deterministicPhasePartition(videos, cap);
  };

  if (options?.fastLocalOutline && videos.length >= 30) {
    const localGroups = buildLocalGroups(Math.min(maxVideosPerPhase, 30));
    onNotice?.(
      `Fast Local Phase Outline mapped ${videos.length} videos into ${localGroups.length} topical Phase Zones.`
    );
    return { groups: localGroups, usedLocalFallback: true };
  }

  onNotice?.(
    `Pass 1/2: Mapping ${videos.length} playlist videos into topical Phase Zones...`
  );

  const isHugePlaylist = videos.length > 80;
  const indexListText = isHugePlaylist
    ? videos.map((v) => formatUltraMinimalOutlineLine(v)).join("\n")
    : videos.length > 30
      ? compressPlaylistVideosForPrompt(videos)
      : videos
          .map(
            (v) =>
              `${v.index}. ${v.title}${v.durationSeconds > 0 ? ` (${Math.max(1, Math.round(v.durationSeconds / 60))}m)` : ""}`
          )
          .join("\n");

  const systemPrompt = `You are organizing a ${videos.length}-video YouTube playlist into logical topical Phase Zones.

Return ONLY a JSON object with this shape:
{
  "phases": [
    { "title": "Foundations & Arrays", "videoIndexes": [1, 2, 3] }
  ]
}

Rules:
- Partition EVERY video index from the list into topical phases cleanly in curriculum order.
- Target roughly 8 to ${maxVideosPerPhase} videos per phase (split broad sections cleanly so no single phase has too many videos).
- Give each phase a short, specific, descriptive topic title (2–5 words).
- Never omit or invent video indexes.`;

  try {
    const outlineMaxTokens = isHugePlaylist
      ? Math.min(2048, Math.max(768, videos.length * 6))
      : Math.min(32768, Math.max(4096, videos.length * 16));

    const parsed = await requestStructuredJson(
      {
        systemPrompt,
        userText: `Playlist: "${playlist.title}" by ${playlist.author}\nTotal videos: ${videos.length}\n\nVideos${
          isHugePlaylist
            ? " (idx|shortTitle)"
            : videos.length > 30
              ? " (index|title|duration)"
              : ""
        }:\n${indexListText}`,
        maxOutputTokens: outlineMaxTokens,
        temperature: 0.4,
      },
      runtimeCtx,
      "Pass 1/2 (Phase Outline)"
    );

    const rawPhases =
      isRecord(parsed) && Array.isArray(parsed.phases) ? parsed.phases : [];
    const byIndex = new Map(videos.map((v) => [v.index, v]));
    const assigned = new Set<number>();
    const rawGroups: Array<{ title: string; videos: PlaylistVideo[] }> = [];

    for (const raw of rawPhases) {
      if (!isRecord(raw)) continue;
      const title =
        typeof raw.title === "string" && raw.title.trim()
          ? raw.title.trim()
          : `Phase ${rawGroups.length + 1}`;
      const rawIndexes = Array.isArray(raw.videoIndexes)
        ? raw.videoIndexes
        : [];
      const members: PlaylistVideo[] = [];
      for (const candidate of rawIndexes) {
        const idx = Number(candidate);
        if (!Number.isInteger(idx) || assigned.has(idx)) continue;
        const vid = byIndex.get(idx);
        if (!vid) continue;
        assigned.add(idx);
        members.push(vid);
      }
      if (members.length > 0) {
        rawGroups.push({ title, videos: members });
      }
    }

    // Slot any omitted videos cleanly into nearest groups by index order.
    const missing = videos.filter((v) => !assigned.has(v.index));
    if (missing.length > 0) {
      if (rawGroups.length === 0) {
        return {
          groups: buildLocalGroups(maxVideosPerPhase),
          usedLocalFallback: true,
        };
      }
      for (const v of missing) {
        let bestGroup = rawGroups[0];
        let bestDistance = Infinity;
        for (const g of rawGroups) {
          const avg =
            g.videos.reduce((s, item) => s + item.index, 0) / g.videos.length;
          const dist = Math.abs(avg - v.index);
          if (dist < bestDistance) {
            bestDistance = dist;
            bestGroup = g;
          }
        }
        bestGroup.videos.push(v);
      }
      for (const g of rawGroups) {
        g.videos.sort((a, b) => a.index - b.index);
      }
    }

    // Split any oversized phase cleanly so batches never exceed maxVideosPerPhase.
    const splitGroups: PlaylistPhaseGroup[] = [];
    for (const group of rawGroups) {
      if (group.videos.length <= maxVideosPerPhase) {
        splitGroups.push({
          id: `phase-${splitGroups.length + 1}`,
          title: group.title,
          colorToken: getPhasePaletteToken(splitGroups.length),
          videos: group.videos,
        });
      } else {
        const parts = Math.ceil(group.videos.length / maxVideosPerPhase);
        const perPart = Math.ceil(group.videos.length / parts);
        for (let i = 0; i < parts; i += 1) {
          const slice = group.videos.slice(i * perPart, (i + 1) * perPart);
          if (slice.length === 0) continue;
          splitGroups.push({
            id: `phase-${splitGroups.length + 1}`,
            title:
              parts > 1
                ? `${group.title} (${i + 1}/${parts})`
                : group.title,
            colorToken: getPhasePaletteToken(splitGroups.length),
            videos: slice,
          });
        }
      }
    }

    if (splitGroups.length > 0) {
      return { groups: splitGroups, usedLocalFallback: false };
    }
  } catch (err) {
    if (
      err instanceof GenerationPausedError &&
      (err.reason === "user-paused" || err.reason === "daily-quota")
    ) {
      throw err;
    }
    const reducedCap = Math.min(maxVideosPerPhase, 28);
    const localGroups = buildLocalGroups(reducedCap);
    onNotice?.(
      `Pass 1/2 timed out or unavailable — switched automatically to Local Phase Outline (${localGroups.length} topical phases) and continuing with smaller batches...`
    );
    return { groups: localGroups, usedLocalFallback: true };
  }

  return {
    groups: buildLocalGroups(maxVideosPerPhase),
    usedLocalFallback: true,
  };
}

function phaseOutlineFromGroups(
  groups: PlaylistPhaseGroup[]
): CheckpointOutlinePhase[] {
  return groups.map((group) => {
    const indexes = group.videos.map((v) => v.index);
    const range =
      indexes.length > 0
        ? `${indexes[0]}–${indexes[indexes.length - 1]}`
        : undefined;
    return {
      id: group.id,
      title: group.title,
      colorToken: group.colorToken,
      videoIndexes: indexes,
      ...(range ? { videoRangeLabel: range } : {}),
    };
  });
}

function groupsFromPhaseOutline(
  outline: CheckpointOutlinePhase[],
  videos: PlaylistVideo[]
): PlaylistPhaseGroup[] {
  const byIndex = new Map(videos.map((v) => [v.index, v]));
  return outline
    .map((phase, idx) => ({
      id: phase.id || `phase-${idx + 1}`,
      title: phase.title || `Phase ${idx + 1}`,
      colorToken: phase.colorToken || getPhasePaletteToken(idx),
      videos: (phase.videoIndexes ?? [])
        .map((n) => byIndex.get(n))
        .filter((v): v is PlaylistVideo => Boolean(v)),
    }))
    .filter((g) => g.videos.length > 0);
}

async function generateEnrichedPlaylistTree(
  playlist: YouTubePlaylistContext,
  videos: PlaylistVideo[],
  onNotice?: (message: string) => void,
  runtimeCtx?: GenerationRuntimeContext,
  checkpointState?: {
    checkpoint: GenerationCheckpoint;
    onCheckpointSaved?: (checkpoint: GenerationCheckpoint) => void;
  }
): Promise<SkillTree> {
  const makeNodeId = (video: PlaylistVideo) =>
    `v${video.index}-${slugifyPlaylistTitle(video.title).slice(0, 36)}`;

  const nodes: SkillNode[] = videos.map((video) => {
    const watchUrl = `https://www.youtube.com/watch?v=${video.videoId}`;
    return {
      id: makeNodeId(video),
      title: video.title,
      description: `Study "${video.title}" from ${playlist.title}.`,
      xp: defaultPlaylistXp(video.durationSeconds),
      prerequisites: [],
      status: "Locked",
      notes: "",
      links: [],
      resourceUrl: watchUrl,
      videoUrl: watchUrl,
      videoId: video.videoId,
      videoTitle: video.title,
      videoStartSec: 0,
      ...(video.durationSeconds > 0
        ? { videoEndSec: video.durationSeconds }
        : {}),
    };
  });

  const nodeIdByIndex = new Map(
    videos.map((video) => [video.index, makeNodeId(video)])
  );
  const nodeIndexById = new Map(
    nodes.map((node, i) => [node.id, i])
  );

  const activeCheckpoint = checkpointState?.checkpoint;
  const savedNodeById = new Map(
    (activeCheckpoint?.accumulatedSkills ?? []).map((n) => [n.id, n])
  );
  for (let i = 0; i < nodes.length; i += 1) {
    const prev = savedNodeById.get(nodes[i].id);
    if (prev) nodes[i] = prev;
  }

  // Pass 1: Partition into topical Phase Zones (<= 30 videos per phase),
  // reusing saved outline if resuming.
  const providerCap =
    runtimeCtx &&
    (runtimeCtx.activeProvider.id === "nvidia" ||
      runtimeCtx.activeProvider.id === "ollama" ||
      runtimeCtx.activeProvider.id === "custom")
      ? 26
      : 30;
  let phases: PlaylistPhaseGroup[];
  if (activeCheckpoint && activeCheckpoint.outlinePhases.length > 0) {
    phases = groupsFromPhaseOutline(activeCheckpoint.outlinePhases, videos);
  } else {
    try {
      const partitionResult = await partitionPlaylistIntoPhases(
        playlist,
        videos,
        providerCap,
        onNotice,
        runtimeCtx,
        { fastLocalOutline: activeCheckpoint?.fastLocalOutline }
      );
      phases = partitionResult.groups;
    } catch (err) {
      if (activeCheckpoint) {
        activeCheckpoint.lastError =
          err instanceof Error ? err.message : "Phase outline paused.";
        activeCheckpoint.pausedByUser =
          err instanceof GenerationPausedError && err.reason === "user-paused";
        await saveGenerationCheckpoint(activeCheckpoint);
        checkpointState?.onCheckpointSaved?.({ ...activeCheckpoint });
      }
      throw err;
    }
  }

  const chaptersSnapshot: SkillChapter[] = phases.map((phase, idx) => ({
    id: phase.id,
    title: phase.title,
    colorToken: phase.colorToken || getPhasePaletteToken(idx),
    nodeIds: phase.videos
      .map((v) => nodeIdByIndex.get(v.index))
      .filter((id): id is string => Boolean(id)),
  }));

  const persistProgress = async (extra?: Partial<GenerationCheckpoint>) => {
    if (!activeCheckpoint) return;
    activeCheckpoint.outlinePhases = phaseOutlineFromGroups(phases);
    activeCheckpoint.accumulatedSkills = nodes;
    activeCheckpoint.accumulatedChapters = chaptersSnapshot;
    if (runtimeCtx) {
      const m =
        runtimeCtx.activeProvider.settings.model.trim() ||
        AI_PROVIDER_PRESETS[runtimeCtx.activeProvider.id].defaultModel;
      activeCheckpoint.providerUsed = {
        providerId: runtimeCtx.activeProvider.id,
        model: m,
      };
    }
    if (extra) Object.assign(activeCheckpoint, extra);
    await saveGenerationCheckpoint(activeCheckpoint);
    checkpointState?.onCheckpointSaved?.({ ...activeCheckpoint });
  };

  if (activeCheckpoint && activeCheckpoint.outlinePhases.length === 0) {
    await persistProgress({ lastError: undefined, pausedByUser: false });
  }

  const completedSet = new Set(activeCheckpoint?.completedPhaseIndices ?? []);
  let videosProcessed = 0;
  let previousPhaseMilestones: number[] = [];
  let executedBatchInRun = 0;

  for (let pIdx = 0; pIdx < phases.length; pIdx += 1) {
    const phase = phases[pIdx];
    const phaseIndexSet = new Set(phase.videos.map((v) => v.index));
    const phaseNodeIds = phase.videos
      .map((v) => nodeIdByIndex.get(v.index))
      .filter((id): id is string => Boolean(id));

    if (completedSet.has(pIdx)) {
      videosProcessed = Math.min(videos.length, videosProcessed + phase.videos.length);
      const tail = phase.videos.slice(-2).map((v) => v.index);
      previousPhaseMilestones = [...previousPhaseMilestones.slice(-2), ...tail];
      continue;
    }

    const allowedEarlierSet = new Set(previousPhaseMilestones);
    const batchSize = 35;
    const handledInPhase = new Set<number>();

    for (let offset = 0; offset < phase.videos.length; offset += batchSize) {
      const chunk = phase.videos.slice(offset, offset + batchSize);
      const chunkIndexes = new Set(chunk.map((v) => v.index));
      videosProcessed = Math.min(videos.length, videosProcessed + chunk.length);

      if (executedBatchInRun > 0) {
        await waitInterPhasePacing(
          `Phase ${pIdx + 1}/${phases.length}`,
          runtimeCtx
        );
      }
      executedBatchInRun += 1;

      onNotice?.(
        `Building Phase ${pIdx + 1} of ${phases.length}: ${phase.title} (${videosProcessed} / ${videos.length} videos)...`
      );

      const earlierContextLines = previousPhaseMilestones
        .map((idx) => videos.find((v) => v.index === idx))
        .filter((v): v is PlaylistVideo => Boolean(v))
        .map((v) => `${v.index}. ${v.title}`)
        .join("\n");

      const systemPrompt = `You are organizing Phase ${pIdx + 1} ("${phase.title}") of a branching YouTube study tree.

Return ONLY a JSON object with this shape:
{
  "items": [
    {
      "index": 1,
      "summary": "A concise one-sentence summary.",
      "xp": 80,
      "prerequisites": []
    }
  ]
}

Anti-Noodle DAG Rules:
- Return exactly one item for every video index in this batch. Never omit an index.
- NEVER output a long straight linear chain of more than 4–5 sequential prerequisites (A -> B -> C -> D -> E -> F...).
- Place core concept/theory videos as foundation nodes in this phase, and branch practice problems, LeetCode questions, examples, or sub-variants in PARALLEL (2–4 sibling branches) off their parent concept node rather than chaining every single practice video end-to-end.
- Keep at most 3–4 direct children per node and 1–2 direct immediate parents per node.
- Prerequisites may reference earlier indexes in this phase${earlierContextLines ? ` OR foundation/milestone indexes from earlier phases (${previousPhaseMilestones.join(", ")})` : ""}. Never create cycles or reference a later index inside this phase.
- Write clean readable Unicode math symbols instead of raw backticked LaTeX.
- Do not return ids, titles, or URLs; TypeScript already owns those.`;

      const userText = `Playlist: "${playlist.title}" by ${playlist.author}
Phase ${pIdx + 1}/${phases.length}: "${phase.title}"
${earlierContextLines ? `Previous Phase Milestone Indexes:\n${earlierContextLines}\n\n` : ""}Videos (index|title|duration):
${chunk.map((v) => formatCompactPlaylistLine(v)).join("\n")}

Return items only for these indexes: ${[...chunkIndexes].join(", ")}.`;

      try {
        const parsed = await requestStructuredJson(
          {
            systemPrompt,
            userText,
            maxOutputTokens: Math.min(32768, Math.max(4096, chunk.length * 160)),
            temperature: 0.55,
          },
          runtimeCtx,
          `Phase ${pIdx + 1}/${phases.length}`
        );

        const rawItems =
          isRecord(parsed) && Array.isArray(parsed.items)
            ? parsed.items
            : Array.isArray(parsed)
              ? parsed
              : [];

        for (const raw of rawItems) {
          if (!isRecord(raw)) continue;
          const index = Number(raw.index);
          if (!Number.isInteger(index) || !chunkIndexes.has(index)) continue;

          const nodeId = nodeIdByIndex.get(index);
          const nodeIndex = nodeId ? (nodeIndexById.get(nodeId) ?? -1) : -1;
          if (nodeIndex === -1) continue;

          const summary =
            typeof raw.summary === "string" ? raw.summary.trim() : "";
          const xp =
            typeof raw.xp === "number" && Number.isFinite(raw.xp)
              ? Math.min(120, Math.max(50, Math.floor(raw.xp)))
              : null;

          const rawPrerequisites = Array.isArray(raw.prerequisites)
            ? raw.prerequisites
            : null;
          const prerequisiteIndexes = (rawPrerequisites ?? [])
            .map(parsePrerequisiteIndex)
            .filter(
              (val): val is number =>
                val !== null &&
                val !== index &&
                ((phaseIndexSet.has(val) && val < index) ||
                  allowedEarlierSet.has(val))
            );

          const prerequisiteIds = [
            ...new Set(
              prerequisiteIndexes
                .map((val) => nodeIdByIndex.get(val))
                .filter((id): id is string => Boolean(id))
            ),
          ];

          nodes[nodeIndex] = {
            ...nodes[nodeIndex],
            ...(summary ? { description: summary } : {}),
            ...(xp !== null ? { xp } : {}),
            ...(rawPrerequisites !== null
              ? { prerequisites: prerequisiteIds }
              : {}),
          };
          handledInPhase.add(index);
        }
      } catch (err) {
        if (err instanceof GenerationPausedError) {
          await persistProgress({
            lastError: err.message,
            pausedByUser: err.reason === "user-paused",
          });
          throw err;
        }
        if (err instanceof Error && !/invalid json/i.test(err.message)) {
          await persistProgress({
            lastError: err.message,
            pausedByUser: false,
          });
          throw err;
        }
        // JSON parse glitches fall back cleanly to deterministic branching below.
      }
    }

    // Deterministic branching fallback inside the phase for skipped items or
    // overly linear chains.
    for (let pos = 0; pos < phase.videos.length; pos += 1) {
      const vid = phase.videos[pos];
      if (handledInPhase.has(vid.index)) continue;
      const nIdx = nodeIndexById.get(nodeIdByIndex.get(vid.index) ?? "") ?? -1;
      if (nIdx === -1) continue;

      if (pos === 0) {
        if (
          previousPhaseMilestones.length > 0 &&
          nodes[nIdx].prerequisites.length === 0
        ) {
          const parentId = nodeIdByIndex.get(
            previousPhaseMilestones[previousPhaseMilestones.length - 1]
          );
          if (parentId)
            nodes[nIdx] = { ...nodes[nIdx], prerequisites: [parentId] };
        }
      } else if (nodes[nIdx].prerequisites.length === 0) {
        const anchorPos = Math.max(0, Math.floor((pos - 1) / 3) * 3);
        const anchorId = phaseNodeIds[anchorPos];
        if (anchorId && anchorId !== nodes[nIdx].id) {
          nodes[nIdx] = { ...nodes[nIdx], prerequisites: [anchorId] };
        }
      }
    }

    // Connect phase root cleanly to previous phase capstone if disconnected
    if (
      pIdx > 0 &&
      previousPhaseMilestones.length > 0 &&
      phaseNodeIds.length > 0
    ) {
      const phaseIdSet = new Set(phaseNodeIds);
      const hasExternalParent = phaseNodeIds.some((id) => {
        const idx = nodeIndexById.get(id);
        return (
          idx !== undefined &&
          nodes[idx].prerequisites.some((p) => !phaseIdSet.has(p))
        );
      });
      if (!hasExternalParent) {
        const firstIdx = nodeIndexById.get(phaseNodeIds[0]);
        const prevAnchorId = nodeIdByIndex.get(
          previousPhaseMilestones[previousPhaseMilestones.length - 1]
        );
        if (firstIdx !== undefined && prevAnchorId) {
          nodes[firstIdx] = {
            ...nodes[firstIdx],
            prerequisites: [prevAnchorId],
          };
        }
      }
    }

    // Enforce anti-noodle inside this phase using the shared chain breaker
    const phaseIdSet = new Set(phaseNodeIds);
    const localSubtree: SkillTree = {
      id: `${playlist.playlistId}-${phase.id}`,
      title: phase.title,
      nodes: phaseNodeIds
        .map((id) => nodes[nodeIndexById.get(id)!])
        .filter(Boolean)
        .map((n) => ({
          ...n,
          prerequisites: n.prerequisites.filter((p) => phaseIdSet.has(p)),
        })),
      edges: [],
    };
    const broken = breakLinearChainsIntoParallelBranches(localSubtree, 6);
    if (broken.rewiredCount > 0) {
      const localPrereqs = new Map(
        broken.tree.nodes.map((n) => [n.id, n.prerequisites])
      );
      for (const id of phaseNodeIds) {
        const idx = nodeIndexById.get(id);
        if (idx === undefined) continue;
        const externalPrereqs = nodes[idx].prerequisites.filter(
          (p) => !phaseIdSet.has(p)
        );
        nodes[idx] = {
          ...nodes[idx],
          prerequisites: [
            ...new Set([...externalPrereqs, ...(localPrereqs.get(id) ?? [])]),
          ],
        };
      }
    }

    if (activeCheckpoint && !completedSet.has(pIdx)) {
      completedSet.add(pIdx);
      activeCheckpoint.completedPhaseIndices = Array.from(completedSet).sort(
        (a, b) => a - b
      );
      await persistProgress({ lastError: undefined, pausedByUser: false });
    }

    const tail = phase.videos.slice(-2).map((v) => v.index);
    previousPhaseMilestones = [...previousPhaseMilestones.slice(-2), ...tail];
  }

  if (nodes.length > 0) {
    nodes[0] = { ...nodes[0], prerequisites: [] };
  }

  const edges: SkillTree["edges"] = [];
  const edgeKeys = new Set<string>();
  for (const node of nodes) {
    for (const prerequisite of node.prerequisites) {
      const key = `${prerequisite}->${node.id}`;
      if (edgeKeys.has(key)) continue;
      edgeKeys.add(key);
      edges.push({ source: prerequisite, target: node.id });
    }
  }

  const tree = normalizeSkillTree({
    id: `yt-playlist-${playlist.playlistId}`,
    title: `${playlist.title} Study Path`,
    nodes,
    edges,
    chapters: chaptersSnapshot,
  });

  if (!tree) {
    throw new Error("Could not build the playlist tree. Try again.");
  }

  return markCapstoneBoss(
    assignDistinctPhaseColors(pruneTreePrerequisites(tree))
  );
}

async function generateBatchedConceptPlaylistTree(
  playlist: YouTubePlaylistContext,
  videos: PlaylistVideo[],
  params: {
    minNodes?: number;
    maxNodes: number;
    documentType: PdfDocumentType;
    customInstructions: string;
    extraSourceText?: string;
    sourceFileNames: string[];
    videoSources: VideoMetadataSource[];
    onNotice?: (message: string) => void;
    runtimeCtx?: GenerationRuntimeContext;
    checkpointState?: {
      checkpoint: GenerationCheckpoint;
      onCheckpointSaved?: (checkpoint: GenerationCheckpoint) => void;
    };
  }
): Promise<SkillTree> {
  const activeCheckpoint = params.checkpointState?.checkpoint;
  const providerId = params.runtimeCtx?.activeProvider.id;
  const batchPhaseCap =
    providerId === "nvidia" ||
    providerId === "ollama" ||
    providerId === "custom"
      ? 28
      : 45;
  let phases: PlaylistPhaseGroup[];
  if (activeCheckpoint && activeCheckpoint.outlinePhases.length > 0) {
    phases = groupsFromPhaseOutline(activeCheckpoint.outlinePhases, videos);
  } else {
    try {
      const partitionResult = await partitionPlaylistIntoPhases(
        playlist,
        videos,
        batchPhaseCap,
        params.onNotice,
        params.runtimeCtx,
        { fastLocalOutline: activeCheckpoint?.fastLocalOutline }
      );
      phases = partitionResult.groups;
    } catch (err) {
      if (activeCheckpoint) {
        activeCheckpoint.lastError =
          err instanceof Error ? err.message : "Phase outline paused.";
        activeCheckpoint.pausedByUser =
          err instanceof GenerationPausedError && err.reason === "user-paused";
        await saveGenerationCheckpoint(activeCheckpoint);
        params.checkpointState?.onCheckpointSaved?.({ ...activeCheckpoint });
      }
      throw err;
    }
  }

  const mergedNodes: SkillNode[] = [
    ...(activeCheckpoint?.accumulatedSkills ?? []),
  ];
  const mergedChapters: SkillChapter[] = [
    ...(activeCheckpoint?.accumulatedChapters ?? []),
  ];
  const seenNodeIds = new Set<string>(mergedNodes.map((n) => n.id));
  const previousCapstones: Array<{ id: string; title: string }> =
    mergedChapters
      .slice(-2)
      .map((ch) => {
        const lastId = ch.nodeIds[ch.nodeIds.length - 1];
        const found = mergedNodes.find((n) => n.id === lastId);
        return found ? { id: found.id, title: found.title } : null;
      })
      .filter((x): x is { id: string; title: string } => Boolean(x));

  const persistProgress = async (extra?: Partial<GenerationCheckpoint>) => {
    if (!activeCheckpoint) return;
    activeCheckpoint.outlinePhases = phaseOutlineFromGroups(phases);
    activeCheckpoint.accumulatedSkills = [...mergedNodes];
    activeCheckpoint.accumulatedChapters = [...mergedChapters];
    if (params.runtimeCtx) {
      const m =
        params.runtimeCtx.activeProvider.settings.model.trim() ||
        AI_PROVIDER_PRESETS[params.runtimeCtx.activeProvider.id].defaultModel;
      activeCheckpoint.providerUsed = {
        providerId: params.runtimeCtx.activeProvider.id,
        model: m,
      };
    }
    if (extra) Object.assign(activeCheckpoint, extra);
    await saveGenerationCheckpoint(activeCheckpoint);
    params.checkpointState?.onCheckpointSaved?.({ ...activeCheckpoint });
  };

  if (activeCheckpoint && activeCheckpoint.outlinePhases.length === 0) {
    await persistProgress({ lastError: undefined, pausedByUser: false });
  }

  const completedSet = new Set(activeCheckpoint?.completedPhaseIndices ?? []);
  const useCompactRefs = videos.length > 30;
  let videosProcessed = 0;
  let executedPhaseInRun = 0;

  for (let pIdx = 0; pIdx < phases.length; pIdx += 1) {
    const phase = phases[pIdx];
    videosProcessed = Math.min(videos.length, videosProcessed + phase.videos.length);

    if (completedSet.has(pIdx)) {
      continue;
    }

    if (executedPhaseInRun > 0) {
      await waitInterPhasePacing(
        `Phase ${pIdx + 1}/${phases.length}`,
        params.runtimeCtx
      );
    }
    executedPhaseInRun += 1;

    params.onNotice?.(
      `Building Phase ${pIdx + 1} of ${phases.length}: ${phase.title} (${videosProcessed} / ${videos.length} videos)...`
    );

    const proportion = phase.videos.length / Math.max(1, videos.length);
    const phaseMax = Math.max(4, Math.round(params.maxNodes * proportion));
    const phaseMin =
      params.minNodes !== undefined
        ? Math.min(phaseMax, Math.max(3, Math.round(params.minNodes * proportion)))
        : undefined;

    const batchVideoLines = useCompactRefs
      ? compressPlaylistVideosForPrompt(phase.videos)
      : phase.videos
          .map(
            (v) =>
              `${v.index}. ${v.title} | videoId=${v.videoId} | videoUrl=https://www.youtube.com/watch?v=${v.videoId} | durationSeconds=${v.durationSeconds}`
          )
          .join("\n");

    const prevCapsText =
      previousCapstones.length > 0
        ? `\nPrevious Phase Foundations/Milestones (you may reference these IDs as cross-phase prerequisites):\n${previousCapstones
            .map((c) => `- "${c.id}": ${c.title}`)
            .join("\n")}`
        : "";

    const compactFieldInstruction = useCompactRefs
      ? `- TOKEN-DIET MODE: Do NOT repeat videoUrl, videoId, videoTitle, videoStartSec, or videoEndSec. Instead include "v": [<integer video index>] on each skill node (plus concise 1-sentence description). LoreTree hydrates all URLs and timestamps locally.`
      : `- Attach exact videoUrl, videoId, videoTitle, videoStartSec, videoEndSec (and resourceUrl) to every video-sourced skill.`;

    const systemPrompt = `${SKILL_TREE_SYSTEM_PROMPT}${buildRangeConstraintNote(phaseMin, phaseMax)}${documentTypeRuleAppendix(params.documentType)}${multiSourceRuleAppendix(params.sourceFileNames)}

Batched Phase Rules:
- This is Phase ${pIdx + 1} of ${phases.length}: "${phase.title}" for playlist "${playlist.title}".
- Build a wide branching DAG (NO long linear chains > 4-5 nodes; branch parallel practice/examples off core concepts).
- Include exactly one milestone/capstone node for this phase depending on the phase's branches.
${compactFieldInstruction}`;

    const userText = `Playlist: "${playlist.title}" by ${playlist.author}
Phase ${pIdx + 1}/${phases.length}: "${phase.title}"
Videos (${phase.videos.length}${useCompactRefs ? ", format: idx|title|durationMin" : ""}):
${batchVideoLines}${prevCapsText}${
      params.extraSourceText
        ? `\n\nAdditional Reference Notes / Syllabus:\n${params.extraSourceText.slice(0, 3000)}`
        : ""
    }${
      params.customInstructions
        ? `\n\nCustom instructions:\n${params.customInstructions}`
        : ""
    }`;

    let parsed: unknown;
    try {
      parsed = await requestStructuredJson(
        {
          systemPrompt,
          userText,
          maxOutputTokens: Math.min(65536, Math.max(8192, phaseMax * 180)),
          temperature: 0.65,
        },
        params.runtimeCtx,
        `Phase ${pIdx + 1}/${phases.length}`
      );
    } catch (err) {
      await persistProgress({
        lastError: err instanceof Error ? err.message : "Phase generation paused.",
        pausedByUser:
          err instanceof GenerationPausedError && err.reason === "user-paused",
      });
      throw err;
    }

    const phaseVideoByIndex = new Map(phase.videos.map((v) => [v.index, v]));
    const hydrated = useCompactRefs
      ? hydrateCompactSkillPayload(parsed, phaseVideoByIndex)
      : parsed;

    const normalized = normalizeSkillTree(hydrated);
    if (normalized && normalized.nodes.length > 0) {
      const idRemap = new Map<string, string>();
      const phasePrefix = `p${pIdx + 1}`;
      for (const node of normalized.nodes) {
        let nextId = `${phasePrefix}-${node.id}`;
        let suffix = 2;
        while (seenNodeIds.has(nextId)) {
          nextId = `${phasePrefix}-${node.id}-${suffix}`;
          suffix += 1;
        }
        seenNodeIds.add(nextId);
        idRemap.set(node.id, nextId);
      }

      const prevCapsIdSet = new Set(previousCapstones.map((c) => c.id));
      const remappedNodes: SkillNode[] = normalized.nodes.map((node) => {
        const remappedPrereqs = node.prerequisites
          .map((prereq) =>
            prevCapsIdSet.has(prereq) ? prereq : idRemap.get(prereq)
          )
          .filter((id): id is string => Boolean(id));

        return {
          ...node,
          id: idRemap.get(node.id) ?? node.id,
          prerequisites: [...new Set(remappedPrereqs)],
          isBoss: false,
        };
      });

      if (
        pIdx > 0 &&
        previousCapstones.length > 0 &&
        !remappedNodes.some((n) =>
          n.prerequisites.some((pr) => prevCapsIdSet.has(pr))
        )
      ) {
        const rootCandidate =
          remappedNodes.find((n) => n.prerequisites.length === 0) ??
          remappedNodes[0];
        if (rootCandidate) {
          rootCandidate.prerequisites = [
            previousCapstones[previousCapstones.length - 1].id,
          ];
        }
      }

      const broken = breakLinearChainsIntoParallelBranches(
        {
          id: `${playlist.playlistId}-${phase.id}`,
          title: phase.title,
          nodes: remappedNodes,
          edges: [],
        },
        6
      );

      const finalPhaseNodes = broken.tree.nodes;
      mergedNodes.push(...finalPhaseNodes);
      mergedChapters.push({
        id: phase.id,
        title: phase.title,
        colorToken: phase.colorToken,
        nodeIds: finalPhaseNodes.map((n) => n.id),
      });

      const lastNode = finalPhaseNodes[finalPhaseNodes.length - 1];
      if (lastNode) {
        previousCapstones.push({ id: lastNode.id, title: lastNode.title });
        if (previousCapstones.length > 4) previousCapstones.shift();
      }
    }

    if (activeCheckpoint && !completedSet.has(pIdx)) {
      completedSet.add(pIdx);
      activeCheckpoint.completedPhaseIndices = Array.from(completedSet).sort(
        (a, b) => a - b
      );
      await persistProgress({ lastError: undefined, pausedByUser: false });
    }
  }

  if (mergedNodes.length === 0) {
    throw new Error(
      "Could not generate skills from this large playlist. Try adjusting your Min–Max count or provider."
    );
  }

  const rebuilt = pruneTreePrerequisites({
    id: `yt-playlist-${playlist.playlistId}`,
    title: `${playlist.title} Roadmap`,
    nodes: mergedNodes,
    edges: [],
    chapters: mergedChapters,
  });

  return finalizeMultiSourceTree(
    assignDistinctPhaseColors(rebuilt),
    params.sourceFileNames,
    [],
    params.videoSources
  );
}

function markCapstoneBoss(tree: SkillTree): SkillTree {
  if (tree.nodes.length === 0) return tree;

  const nodeIds = new Set(tree.nodes.map((node) => node.id));
  const incoming = new Map(tree.nodes.map((node) => [node.id, 0]));
  const outgoing = new Map(tree.nodes.map((node) => [node.id, 0]));
  const children = new Map<string, string[]>();

  for (const edge of tree.edges) {
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) continue;
    incoming.set(edge.target, (incoming.get(edge.target) ?? 0) + 1);
    outgoing.set(edge.source, (outgoing.get(edge.source) ?? 0) + 1);
    const list = children.get(edge.source) ?? [];
    list.push(edge.target);
    children.set(edge.source, list);
  }

  const depth = new Map<string, number>();
  const remainingIncoming = new Map(incoming);
  const queue = tree.nodes
    .filter((node) => (remainingIncoming.get(node.id) ?? 0) === 0)
    .map((node) => node.id);

  for (const id of queue) depth.set(id, 0);

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) continue;
    const currentDepth = depth.get(current) ?? 0;

    for (const child of children.get(current) ?? []) {
      depth.set(child, Math.max(depth.get(child) ?? 0, currentDepth + 1));
      const nextIncoming = (remainingIncoming.get(child) ?? 1) - 1;
      remainingIncoming.set(child, nextIncoming);
      if (nextIncoming === 0) queue.push(child);
    }
  }

  const terminals = tree.nodes.filter(
    (node) => (outgoing.get(node.id) ?? 0) === 0
  );
  if (terminals.length === 0) return tree;

  const boss = terminals.reduce((best, node) =>
    (depth.get(node.id) ?? 0) >= (depth.get(best.id) ?? 0) ? node : best
  );

  return {
    ...tree,
    nodes: tree.nodes.map((node) =>
      node.id === boss.id ? { ...node, isBoss: true } : node
    ),
  };
}

function isLinearTree(tree: SkillTree): boolean {
  if (tree.nodes.length < 5) return false;

  const incoming = new Map(tree.nodes.map((node) => [node.id, 0]));
  const outgoing = new Map(tree.nodes.map((node) => [node.id, 0]));

  for (const edge of tree.edges) {
    incoming.set(edge.target, (incoming.get(edge.target) ?? 0) + 1);
    outgoing.set(edge.source, (outgoing.get(edge.source) ?? 0) + 1);
  }

  const roots = [...incoming.values()].filter((count) => count === 0).length;
  return (
    roots === 1 &&
    [...incoming.values()].every((count) => count <= 1) &&
    [...outgoing.values()].every((count) => count <= 1)
  );
}

export interface ChapterWithSpan extends ChapterMarker {
  index: number;
  spanSeconds: number;
}

const NON_STUDY_EXACT_PATTERN =
  /^(?:intro|introduction|welcome|opening|prologue|teaser|hook|trailer|channel intro|video intro|course intro|course trailer|promo|greeting|greetings|start|begin|let s begin|lets begin|outro|ending|wrap up|wrapup|goodbye|bye|farewell|credits|end screen|thank you|thanks|thanks for watching|thank you for watching|like and subscribe|subscribe|follow me|what s next|whats next|final words|closing|closing remarks|sponsor|sponsored|sponsored segment|ad|ad break|advertisement|paid promotion|promotion|commercial|shoutout|shoutouts|merch|patreon|membership|giveaway|discount|coupon|break|coffee break|short break|lunch break|intermission|pause|q a|q and a|qa|disclaimer|housekeeping|about me|about the instructor|about author|who am i|who is this for|target audience|prerequisites overview|course overview|course outline|course structure|curriculum overview|syllabus overview|table of contents|toc|agenda|timestamps|chapters|roadmap|how to use this course|how to learn|resources|links|links in description|discord|community|social media|socials)$/i;

const NON_STUDY_PREFIX_PATTERN =
  /^(?:sponsor(?:ed)?(?:\s+by)?|this video is sponsored|brought to you by|ad break|paid promo|thanks for watching|thank you for watching|don t forget to subscribe|please subscribe|like (?:and|&) subscribe|outro)\b/i;

const CAPSTONE_CHAPTER_PATTERN =
  /\b(?:capstone|final project|project|summary|wrap[- ]?up|review|recap|conclusion|putting it all together)\b/i;

export function isNonStudyTimestamp(
  topic: string,
  spanSeconds: number,
  position: number
): boolean {
  const normalized = topic
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s&+/]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!normalized) return true;
  if (NON_STUDY_EXACT_PATTERN.test(normalized)) return true;
  if (NON_STUDY_PREFIX_PATTERN.test(normalized)) return true;

  if (
    position === 0 &&
    spanSeconds > 0 &&
    spanSeconds <= 90 &&
    /^(?:overview|what we re building|what we ll build|course demo|preview|agenda|welcome)\b/i.test(
      normalized
    )
  ) {
    return true;
  }

  return false;
}

export function computeChaptersWithSpan(
  chapters: ChapterMarker[],
  durationSeconds = 0
): ChapterWithSpan[] {
  return chapters.map((chapter, index) => {
    const next = chapters[index + 1];
    let spanSeconds = 0;
    if (next) {
      spanSeconds = Math.max(0, next.seconds - chapter.seconds);
    } else if (durationSeconds > chapter.seconds) {
      spanSeconds = durationSeconds - chapter.seconds;
    }
    return {
      ...chapter,
      index: index + 1,
      spanSeconds,
    };
  });
}

function medianOf(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    : sorted[mid];
}

export function reconcileAutoVideoPlan(params: {
  allChapters: ChapterWithSpan[];
  studyChapters: ChapterWithSpan[];
  aiRecommendedSkills: number | null;
  durationSeconds?: number;
  hasExtraUserText?: boolean;
}): { studyChapters: ChapterWithSpan[]; targetNodes: number } {
  const {
    allChapters,
    studyChapters: rawStudyChapters,
    aiRecommendedSkills,
    durationSeconds = 0,
    hasExtraUserText = false,
  } = params;

  const studyChapters =
    rawStudyChapters.length > 0 ? rawStudyChapters : allChapters;
  if (studyChapters.length === 0) {
    const durationEstimate =
      durationSeconds > 0
        ? Math.min(MAX_TREE_NODES, Math.max(6, Math.round(durationSeconds / 360)))
        : 20;
    return {
      studyChapters: [],
      targetNodes: Math.min(
        MAX_TREE_NODES,
        aiRecommendedSkills && aiRecommendedSkills > 0
          ? aiRecommendedSkills
          : durationEstimate
      ),
    };
  }

  const knownSpans = studyChapters
    .map((chapter) => chapter.spanSeconds)
    .filter((span) => span > 0);
  const medianSpan = medianOf(knownSpans);
  const totalStudySeconds = knownSpans.reduce((sum, span) => sum + span, 0);
  const effectiveDuration =
    durationSeconds > 0 ? durationSeconds : totalStudySeconds;

  const validAi =
    typeof aiRecommendedSkills === "number" &&
    Number.isInteger(aiRecommendedSkills) &&
    aiRecommendedSkills >= 1
      ? Math.min(MAX_TREE_NODES, aiRecommendedSkills)
      : null;

  if (studyChapters.length === 1) {
    const singleSpan = studyChapters[0].spanSeconds || effectiveDuration;
    const durationFloor =
      singleSpan > 600
        ? Math.min(MAX_TREE_NODES, Math.max(5, Math.round(singleSpan / 360)))
        : 6;
    const targetNodes = Math.min(
      MAX_TREE_NODES,
      Math.max(4, validAi && validAi >= 4 ? validAi : durationFloor)
    );
    return { studyChapters, targetNodes };
  }

  if (medianSpan > 2400) {
    const durationFloor = Math.max(
      studyChapters.length,
      Math.round(totalStudySeconds / 1200)
    );
    const targetNodes = Math.min(
      MAX_TREE_NODES,
      Math.max(
        studyChapters.length,
        validAi && validAi > studyChapters.length ? validAi : durationFloor
      )
    );
    return { studyChapters, targetNodes };
  }

  if (medianSpan > 0 && medianSpan < 90) {
    const microEstimate = Math.max(
      Math.min(6, studyChapters.length),
      Math.round(totalStudySeconds / 240) ||
        Math.ceil(studyChapters.length / 3)
    );
    const targetNodes = Math.min(
      MAX_TREE_NODES,
      validAi && validAi >= 3 && validAi <= studyChapters.length + 1
        ? validAi
        : microEstimate
    );
    return { studyChapters, targetNodes };
  }

  const lastTopic = studyChapters[studyChapters.length - 1]?.topic ?? "";
  const needsExtraCapstone =
    studyChapters.length >= 3 &&
    studyChapters.length <= 35 &&
    !CAPSTONE_CHAPTER_PATTERN.test(lastTopic);
  const defaultFromChapters = Math.min(
    MAX_TREE_NODES,
    studyChapters.length + (needsExtraCapstone ? 1 : 0)
  );
  const minAccepted = Math.min(
    MAX_TREE_NODES,
    Math.max(1, Math.round(studyChapters.length * 0.85))
  );
  const maxAccepted = hasExtraUserText
    ? MAX_TREE_NODES
    : Math.min(
        MAX_TREE_NODES,
        studyChapters.length + (studyChapters.length <= 35 ? 2 : 0)
      );

  const targetNodes =
    validAi !== null && validAi >= minAccepted && validAi <= maxAccepted
      ? validAi
      : defaultFromChapters;

  return { studyChapters, targetNodes };
}

async function planAutoVideoStudy(
  youtube: YouTubeMetadata,
  chapters: ChapterMarker[],
  extraUserText: string
): Promise<{ studyChapters: ChapterWithSpan[]; targetNodes: number }> {
  const durationSeconds = youtube.durationSeconds ?? 0;
  const hasExtraUserText = extraUserText.trim().length > 80;

  if (chapters.length === 0) {
    const descriptionExcerpt = youtube.description.trim().slice(0, 1800);
    const durationEstimate =
      durationSeconds > 0
        ? Math.min(
            MAX_TREE_NODES,
            Math.max(6, Math.round(durationSeconds / 360))
          )
        : 20;

    if (!descriptionExcerpt && !hasExtraUserText) {
      return { studyChapters: [], targetNodes: durationEstimate };
    }

    try {
      const parsed = await requestStructuredJson({
        systemPrompt: `Estimate the ideal number of study skills for a YouTube video that has no chapter timestamps.
Return ONLY JSON: {"recommendedSkills": 16}
Rules:
- Base the count on the actual study topics described in the title, description, notes, and duration (do NOT blindly default to 20).
- Choose an integer between 4 and ${MAX_TREE_NODES}.`,
        userText: `Title: ${youtube.title}
Channel: ${youtube.authorName}
${durationSeconds > 0 ? `Duration: ${Math.round(durationSeconds / 60)} min\n` : ""}${
          descriptionExcerpt ? `Description:\n${descriptionExcerpt}\n` : ""
        }${hasExtraUserText ? `Extra user context:\n${extraUserText}` : ""}`,
        maxOutputTokens: 512,
        temperature: 0.2,
      });

      const aiValue =
        isRecord(parsed) &&
        typeof parsed.recommendedSkills === "number" &&
        Number.isFinite(parsed.recommendedSkills)
          ? Math.min(
              MAX_TREE_NODES,
              Math.max(4, Math.round(parsed.recommendedSkills))
            )
          : null;

      return {
        studyChapters: [],
        targetNodes: aiValue ?? durationEstimate,
      };
    } catch {
      return { studyChapters: [], targetNodes: durationEstimate };
    }
  }

  const allChapters = computeChaptersWithSpan(chapters, durationSeconds);
  const heuristicStudy = allChapters.filter(
    (chapter, index) =>
      !isNonStudyTimestamp(chapter.topic, chapter.spanSeconds, index)
  );
  const fallbackStudy = heuristicStudy.length > 0 ? heuristicStudy : allChapters;

  let aiStudyChapters: ChapterWithSpan[] | null = null;
  let aiRecommendedSkills: number | null = null;

  try {
    const parsed = await requestStructuredJson({
      systemPrompt: `You analyze a YouTube video's chapter timestamps before generating a study skill tree.

Return ONLY one JSON object with this shape:
{
  "studyIndexes": [2, 3, 4],
  "recommendedSkills": 24
}

Rules:
- "studyIndexes" must contain ONLY the 1-based chapter indexes that teach actual study material (concepts, theory, coding, math, examples, walkthroughs, practice, projects, setup/installation, reviews).
- Exclude non-study housekeeping timestamps from "studyIndexes": bare intros/welcomes, trailers/promos, course overviews without actual teaching, sponsors/ads, breaks, Q&A tangents, Discord/links/merch plugs, and outros/subscribe/thank-yous.
- Keep chapters like "Introduction to <Subject>" when they teach actual subject concepts.
- Choose "recommendedSkills" as an integer from 1 to ${MAX_TREE_NODES} reflecting the ACTUAL study content in the timestamps (never blindly default to 20):
  - For normal study chapters (roughly 2-45 min each), match the count of distinct study chapters (plus +1 only if a final capstone/review node is needed and not already present).
  - For giant multi-hour section timestamps (>45 min each), scale proportionally to cover the actual study depth (~1 skill per 12-20 min).
  - For tiny sub-minute micro-steps (<1 min trivial actions), group trivial actions and count genuine distinct study skills.
- Never return markdown or extra keys.`,
      userText: `Video: "${youtube.title}" by ${youtube.authorName}
${durationSeconds > 0 ? `Total duration: ${Math.round(durationSeconds / 60)} min\n` : ""}Total timestamps: ${allChapters.length}

Timestamps (index. time | span | topic):
${allChapters
  .map((chapter) => {
    const spanLabel =
      chapter.spanSeconds > 0
        ? chapter.spanSeconds >= 60
          ? `${Math.round(chapter.spanSeconds / 60)}m`
          : `${chapter.spanSeconds}s`
        : "unknown";
    return `${chapter.index}. ${formatTimestamp(chapter.seconds)} | ${spanLabel} | ${chapter.topic}`;
  })
  .join("\n")}${
        hasExtraUserText
          ? `\n\nExtra user notes/syllabus:\n${extraUserText.slice(0, 1200)}`
          : ""
      }`,
      maxOutputTokens: allChapters.length > 200 ? 8192 : 4096,
      temperature: 0.2,
    });

    if (isRecord(parsed)) {
      if (Array.isArray(parsed.studyIndexes)) {
        const indexSet = new Set(
          parsed.studyIndexes
            .map((value) => Number(value))
            .filter(
              (value) =>
                Number.isInteger(value) &&
                value >= 1 &&
                value <= allChapters.length
            )
        );
        if (indexSet.size > 0) {
          aiStudyChapters = allChapters.filter((chapter) =>
            indexSet.has(chapter.index)
          );
        }
      }

      if (
        typeof parsed.recommendedSkills === "number" &&
        Number.isFinite(parsed.recommendedSkills)
      ) {
        aiRecommendedSkills = Math.round(parsed.recommendedSkills);
      }
    }
  } catch {
    // Fall back to deterministic timestamp analysis.
  }

  return reconcileAutoVideoPlan({
    allChapters,
    studyChapters: aiStudyChapters ?? fallbackStudy,
    aiRecommendedSkills,
    durationSeconds,
    hasExtraUserText,
  });
}

async function generateEnrichedTimestampTree(
  youtube: YouTubeMetadata,
  videoId: string,
  chapters: ChapterWithSpan[]
): Promise<SkillTree> {
  const makeNodeId = (chapter: ChapterWithSpan, position: number) =>
    `c${position + 1}-${slugifyPlaylistTitle(chapter.topic).slice(0, 36)}`;

  const nodes: SkillNode[] = chapters.map((chapter, position) => ({
    id: makeNodeId(chapter, position),
    title: chapter.topic,
    description: `Study "${chapter.topic}" (${formatTimestamp(chapter.seconds)}) in ${youtube.title}.`,
    xp:
      chapter.spanSeconds > 0
        ? Math.min(
            150,
            Math.max(50, 50 + Math.round((chapter.spanSeconds / 60) * 2))
          )
        : 80,
    prerequisites:
      position === 0 ? [] : [makeNodeId(chapters[position - 1], position - 1)],
    status: "Locked",
    notes: "",
    links: [],
    resourceUrl: `${youtube.url}&t=${chapter.seconds}`,
  }));

  const chunkSize = 20;
  const handledPositions = new Set<number>();

  for (let offset = 0; offset < chapters.length; offset += chunkSize) {
    const chunk = chapters.slice(offset, offset + chunkSize);
    const chunkIndexes = new Set(
      chunk.map((_chapter, idx) => offset + idx + 1)
    );
    const earlierSummary =
      offset > 0
        ? `\nEarlier chapters already in this tree (for parent prerequisites):\n${chapters
            .slice(0, offset)
            .map((chapter, idx) => `${idx + 1}. ${chapter.topic}`)
            .join("\n")}\n`
        : "";

    const systemPrompt = `You are enriching a timestamped YouTube study tree.

Return ONLY a JSON object with this shape:
{
  "items": [
    {
      "index": 1,
      "summary": "A concise one-sentence summary of what is learned.",
      "xp": 80,
      "prerequisites": []
    }
  ]
}

Rules:
- Return exactly one item for every chapter index in this batch.
- Never omit an index.
- summary must be concise and specific to that topic.
- xp must be an integer from 50 to 200, scaled by depth and duration.
- prerequisites may be earlier chapter indexes (1-based integers < current index).
- Never reference the current index or a later index.
- List ONLY direct immediate parents in prerequisites. Never repeat a root or grandparent index when a closer parent already implies it.
- Keep 1-2 prerequisites per node (at most 3 for a final capstone).
- Keep at most 3 direct children per node.
- Distribute topics across 2-4 balanced parallel tracks when independent, and converge related branches into milestone/capstone chapters.
- Do not return nodes, ids, titles, or URLs; TypeScript already owns those.`;

    const userText = `Video: "${youtube.title}" by ${youtube.authorName}
Batch: ${offset + 1}-${offset + chunk.length} of ${chapters.length}${earlierSummary}
Chapters in this batch (index. time | span | topic):
${chunk
  .map((chapter, idx) => {
    const posIndex = offset + idx + 1;
    const spanLabel =
      chapter.spanSeconds > 0
        ? `${Math.max(1, Math.round(chapter.spanSeconds / 60))}m`
        : "unknown";
    return `${posIndex}. ${formatTimestamp(chapter.seconds)} | ${spanLabel} | ${chapter.topic}`;
  })
  .join("\n")}

Return items only for these indexes: ${[...chunkIndexes].join(", ")}.`;

    try {
      const parsed = await requestStructuredJson({
        systemPrompt,
        userText,
        maxOutputTokens: 8192,
        temperature: 0.6,
      });

      const rawItems =
        isRecord(parsed) && Array.isArray(parsed.items)
          ? parsed.items
          : Array.isArray(parsed)
            ? parsed
            : [];

      for (const raw of rawItems) {
        if (!isRecord(raw)) continue;
        const index = Number(raw.index);
        if (!Number.isInteger(index) || !chunkIndexes.has(index)) continue;

        const nodeIndex = index - 1;
        if (nodeIndex < 0 || nodeIndex >= nodes.length) continue;

        const summary =
          typeof raw.summary === "string" ? raw.summary.trim() : "";
        const xp =
          typeof raw.xp === "number" && Number.isFinite(raw.xp)
            ? Math.min(200, Math.max(50, Math.floor(raw.xp)))
            : null;
        const rawPrerequisites = Array.isArray(raw.prerequisites)
          ? raw.prerequisites
          : null;
        const hasPrerequisiteField = rawPrerequisites !== null;
        const prerequisiteIds = [
          ...new Set(
            (rawPrerequisites ?? [])
              .map(parsePrerequisiteIndex)
              .filter(
                (value): value is number =>
                  value !== null && value >= 1 && value < index
              )
              .map((value) => nodes[value - 1]?.id)
              .filter((id): id is string => Boolean(id))
          ),
        ];

        nodes[nodeIndex] = {
          ...nodes[nodeIndex],
          ...(summary ? { description: summary } : {}),
          ...(xp !== null ? { xp } : {}),
          ...(hasPrerequisiteField
            ? { prerequisites: prerequisiteIds }
            : {}),
        };
        handledPositions.add(nodeIndex);
      }
    } catch {
      // Keep deterministic defaults for this batch.
    }
  }

  for (let position = 0; position < nodes.length; position += 1) {
    if (handledPositions.has(position)) continue;
    if (position > 0 && nodes[position].prerequisites.length === 0) {
      nodes[position] = {
        ...nodes[position],
        prerequisites: [nodes[position - 1].id],
      };
    }
  }
  if (nodes.length > 0) {
    nodes[0] = { ...nodes[0], prerequisites: [] };
  }

  const edges: SkillTree["edges"] = [];
  const edgeKeys = new Set<string>();
  for (const node of nodes) {
    for (const prerequisite of node.prerequisites) {
      const key = `${prerequisite}->${node.id}`;
      if (edgeKeys.has(key)) continue;
      edgeKeys.add(key);
      edges.push({ source: prerequisite, target: node.id });
    }
  }

  const tree = normalizeSkillTree({
    id: `yt-video-${videoId}-${slugifyPlaylistTitle(youtube.title).slice(0, 24)}`,
    title: youtube.title,
    nodes,
    edges,
  });

  if (!tree) {
    throw new Error("Could not build the video skill tree. Try again.");
  }

  return markCapstoneBoss(pruneTreePrerequisites(tree));
}

export interface PlaylistInfo {
  source: PlaylistSource;
  count: number;
  truncatedAt15: boolean;
  debugErrors: string[];
}

export interface GenerationStats {
  requestedMin?: number;
  requestedMax: number;
  generatedCount: number;
}

export type PdfProcessingMode = "smart-text" | "vision-native-pdf";

export interface AdditionalPdfInput {
  file: File;
  pageNumbers: number[];
  quality: "high" | "math-heavy" | "scanned-low-text";
}

export interface PdfGenerationInput {
  file: File;
  mode: PdfProcessingMode;
  pageNumbers: number[];
  quality: "high" | "math-heavy" | "scanned-low-text";
  documentType: PdfDocumentType;
  customInstructions: string;
  additionalPdfs?: AdditionalPdfInput[];
}

export type ScopedYouTubeGenerationInput =
  | {
      kind: "video";
      videoId: string;
      url: string;
      title: string;
      channelName: string;
      durationSec: number;
      chapters: ChapterMarker[];
      description: string;
    }
  | {
      kind: "playlist";
      playlistId: string;
      title: string;
      channelName: string;
      videos: PlaylistVideo[];
    };

export interface VideoMetadataSource {
  videoId: string;
  title: string;
  durationSec: number;
}

export interface GenerateTreeOptions {
  minNodes?: number;
  maxNodes?: number;
  /** When true (default when minNodes is provided), runs up to 2 deficit top-up passes if initial tree is under minNodes. */
  autoExpandUnderMin?: boolean;
  onNotice?: (message: string) => void;
  onPlaylistInfo?: (info: PlaylistInfo) => void;
  onGenerationStats?: (stats: GenerationStats) => void;
  // Multimodal PDF ingestion options.
  pdfInput?: PdfGenerationInput;
  // Pre-scoped single YouTube video or playlist from the UI queue card.
  scopedYouTube?: ScopedYouTubeGenerationInput;
  // Video durations/titles across queue sources for timestamp clamping & citations.
  videoSources?: VideoMetadataSource[];
  // Skip implicit single-URL override when combining multiple queue sources.
  disableImplicitUrlDetection?: boolean;
  // Enable 2-step large-document chunking for non-PDF / multi-file Smart Text.
  largeDocChunking?: boolean;
  // Ordered filenames / labels of all attached sources.
  sourceFileNames?: string[];
  // Document-type preset for generation style.
  documentType?: PdfDocumentType;
  customInstructions?: string;
  // Explicit playlist generation style: every video 1:1 or AI-curated concept roadmap.
  playlistMode?: "auto" | "concept-roadmap" | "every-video";
  /** AbortSignal to cancel/pause active requests. */
  signal?: AbortSignal;
  /** Polled by pacing/retry loops so clicking Pause halts cleanly without discarding progress. */
  shouldPause?: () => boolean;
  /** Resume an interrupted multi-phase checkpoint without re-running completed phases. */
  resumeCheckpoint?: GenerationCheckpoint;
  /** Optional provider/model override (e.g., from the Switch Provider & Resume banner). */
  providerOverride?: ProviderSelection;
  /** Called whenever a checkpoint is saved or updated on error/pause. */
  onCheckpointSaved?: (checkpoint: GenerationCheckpoint) => void;
  /** Called when automatic backup failover switches provider mid-job. */
  onProviderSwitched?: (info: {
    fromId: AIProviderId;
    toId: AIProviderId;
    toModel: string;
    reason: string;
  }) => void;
  /** Override inter-phase cooldown in ms (defaults to 2800ms in browser, 0ms in Vitest unless provided). */
  pacingDelayMs?: number;
  /** Override countdown tick interval in ms (defaults to 250ms). */
  tickIntervalMs?: number;
  /** Override retry backoff delays in seconds (defaults to per-error schedule). */
  backoffScheduleSec?: number[];
  /** Use fast local topic clustering (<20ms) for Pass 1/2 playlist Phase Outline. */
  fastLocalOutline?: boolean;
}

function createGenerationRuntimeContext(
  options: GenerateTreeOptions
): GenerationRuntimeContext {
  const aiConfig = loadAIConfig();
  const primary: ProviderSelection = options.providerOverride ?? {
    id: aiConfig.activeProvider,
    settings: aiConfig.providers[aiConfig.activeProvider],
  };

  let fallback: ProviderSelection | null = null;
  if (
    aiConfig.fallbackProvider &&
    aiConfig.fallbackProvider !== primary.id
  ) {
    const fbBase = aiConfig.providers[aiConfig.fallbackProvider];
    const fbModel =
      aiConfig.fallbackModel?.trim() || fbBase.model;
    const fbSettings: AIProviderSettings = { ...fbBase, model: fbModel };
    if (isProviderConfigured(aiConfig.fallbackProvider, fbSettings)) {
      fallback = { id: aiConfig.fallbackProvider, settings: fbSettings };
    }
  }

  const envMeta =
    typeof import.meta !== "undefined"
      ? (import.meta as { env?: Record<string, unknown> }).env
      : undefined;
  const nodeEnv = (
    globalThis as { process?: { env?: Record<string, unknown> } }
  ).process?.env;
  const isTestEnv = Boolean(
    envMeta?.VITEST || envMeta?.MODE === "test" || nodeEnv?.VITEST
  );

  return {
    signal: options.signal,
    shouldPause: options.shouldPause,
    onStatus: options.onNotice,
    activeProvider: primary,
    fallbackProvider: fallback,
    onProviderSwitched: options.onProviderSwitched,
    hadRateLimitWarning: false,
    basePacingMs:
      options.pacingDelayMs ?? (isTestEnv ? 0 : DEFAULT_INTER_PHASE_PACING_MS),
    tickIntervalMs: options.tickIntervalMs,
    backoffScheduleSec: options.backoffScheduleSec,
  };
}

function normalizeTitleKey(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function wouldAddingEdgeCreateCycle(
  edges: Array<{ source: string; target: string }>,
  prereqId: string,
  dependentId: string
): boolean {
  if (prereqId === dependentId) return true;
  const adjacency = new Map<string, string[]>();
  for (const edge of edges) {
    const list = adjacency.get(edge.source) ?? [];
    list.push(edge.target);
    adjacency.set(edge.source, list);
  }
  const visited = new Set<string>();
  const stack = [dependentId];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current === prereqId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    for (const next of adjacency.get(current) ?? []) {
      if (!visited.has(next)) stack.push(next);
    }
  }
  return false;
}

function summarizeSourceCoverage(
  tree: SkillTree,
  sourceFileNames: string[]
): string {
  const byFile = new Map<string, Set<number>>();
  let unattributedCount = 0;

  for (const node of tree.nodes) {
    const file = node.sourceFile?.trim();
    if (!file) {
      unattributedCount += 1;
      continue;
    }
    const pages = byFile.get(file) ?? new Set<number>();
    if (node.pdfPages) {
      const start = Math.max(1, node.pdfPages[0]);
      const end = Math.max(start, node.pdfPages[1]);
      for (let p = start; p <= Math.min(end, start + 20); p += 1) {
        pages.add(p);
      }
    }
    byFile.set(file, pages);
  }

  const lines: string[] = [];
  const targets =
    sourceFileNames.length > 0 ? sourceFileNames : Array.from(byFile.keys());
  for (const name of targets) {
    const matchingNodes = tree.nodes.filter(
      (n) => n.sourceFile?.toLowerCase() === name.toLowerCase()
    ).length;
    const pages = Array.from(byFile.get(name) ?? []).sort((a, b) => a - b);
    lines.push(
      `- ${name}: ${matchingNodes} existing skills${
        pages.length > 0 ? ` (covered pages: ${pages.slice(0, 15).join(", ")}${pages.length > 15 ? "…" : ""})` : ""
      }`
    );
  }
  if (unattributedCount > 0 && lines.length === 0) {
    lines.push(`- ${unattributedCount} existing skills in blueprint`);
  }
  return lines.join("\n");
}

/**
 * Validate, deduplicate, and merge newly expanded skill nodes into an existing
 * blueprint without discarding user edits to title, phase colors, or pruned nodes.
 */
export function mergeExpandedNodes(
  baseTree: SkillTree,
  rawExpansion: unknown,
  maxNodes: number,
  sourceFileNames: string[] = [],
  pdfFileNames: string[] = [],
  videoSources: VideoMetadataSource[] = []
): { tree: SkillTree; addedCount: number } {
  const remainingBudget = Math.max(0, maxNodes - baseTree.nodes.length);
  if (remainingBudget <= 0 || !isRecord(rawExpansion)) {
    return { tree: baseTree, addedCount: 0 };
  }

  const rawList = Array.isArray(rawExpansion.newNodes)
    ? rawExpansion.newNodes
    : Array.isArray(rawExpansion.nodes)
      ? rawExpansion.nodes
      : [];
  if (rawList.length === 0) {
    return { tree: baseTree, addedCount: 0 };
  }

  const existingIds = new Set(baseTree.nodes.map((node) => node.id));
  const existingTitles = new Set(
    baseTree.nodes.map((node) => normalizeTitleKey(node.title)).filter(Boolean)
  );
  const titleToId = new Map<string, string>();
  for (const node of baseTree.nodes) {
    const key = normalizeTitleKey(node.title);
    if (key) titleToId.set(key, node.id);
  }

  const nextNodes = [...baseTree.nodes];
  const nextEdges = [...baseTree.edges];
  const edgeKeys = new Set(
    nextEdges.map((edge) => `${edge.source}->${edge.target}`)
  );

  const chapterList: SkillChapter[] = (baseTree.chapters ?? []).map((ch) => ({
    ...ch,
    nodeIds: [...ch.nodeIds],
  }));
  const chapterById = new Map(chapterList.map((ch) => [ch.id, ch]));

  const rawNewChapters = Array.isArray(rawExpansion.newChapters)
    ? rawExpansion.newChapters
    : [];
  const newChapterMetaById = new Map<string, string>();
  for (const item of rawNewChapters) {
    if (!isRecord(item)) continue;
    const chId = typeof item.id === "string" ? item.id.trim() : "";
    const chTitle = typeof item.title === "string" ? item.title.trim() : "";
    if (chId && chTitle) {
      newChapterMetaById.set(chId, chTitle);
    }
  }

  let addedCount = 0;

  for (const item of rawList) {
    if (addedCount >= remainingBudget) break;
    if (!isRecord(item)) continue;

    const title = typeof item.title === "string" ? item.title.trim() : "";
    const titleKey = normalizeTitleKey(title);
    if (!title || !titleKey || existingTitles.has(titleKey)) continue;

    const rawId = typeof item.id === "string" ? item.id.trim() : "";
    const baseSlug = slugifyPlaylistTitle(rawId || title);
    let candidateId = baseSlug;
    let suffix = 2;
    while (existingIds.has(candidateId)) {
      candidateId = `${baseSlug}-${suffix}`;
      suffix += 1;
    }

    const rawPrereqs = Array.isArray(item.prerequisites)
      ? item.prerequisites.filter(
          (entry): entry is string => typeof entry === "string" && entry.trim().length > 0
        )
      : [];

    const acceptedPrereqs: string[] = [];
    for (const rawParent of rawPrereqs) {
      if (acceptedPrereqs.length >= 2) break;
      const trimmed = rawParent.trim();
      const resolvedParentId = existingIds.has(trimmed)
        ? trimmed
        : titleToId.get(normalizeTitleKey(trimmed));
      if (!resolvedParentId || resolvedParentId === candidateId) continue;
      if (acceptedPrereqs.includes(resolvedParentId)) continue;
      if (wouldAddingEdgeCreateCycle(nextEdges, resolvedParentId, candidateId)) {
        continue;
      }
      acceptedPrereqs.push(resolvedParentId);
    }

    const rawSubQuests = Array.isArray(item.subQuests)
      ? item.subQuests
          .filter(isRecord)
          .map((sq, idx) => ({
            id:
              typeof sq.id === "string" && sq.id.trim()
                ? sq.id.trim()
                : `sub-${idx + 1}`,
            text: typeof sq.text === "string" ? sq.text.trim() : "",
            done: false,
          }))
          .filter((sq) => sq.text.length > 0)
          .slice(0, 2)
      : [];

    const pdfPages: [number, number] | undefined =
      Array.isArray(item.pdfPages) &&
      item.pdfPages.length === 2 &&
      typeof item.pdfPages[0] === "number" &&
      typeof item.pdfPages[1] === "number" &&
      Number.isFinite(item.pdfPages[0]) &&
      Number.isFinite(item.pdfPages[1])
        ? [
            Math.max(1, Math.round(item.pdfPages[0])),
            Math.max(Math.max(1, Math.round(item.pdfPages[0])), Math.round(item.pdfPages[1])),
          ]
        : undefined;

    const sourceFile =
      typeof item.sourceFile === "string" && item.sourceFile.trim()
        ? item.sourceFile.trim()
        : undefined;

    const videoUrl =
      typeof item.videoUrl === "string" && item.videoUrl.trim()
        ? item.videoUrl.trim()
        : undefined;
    const videoId =
      typeof item.videoId === "string" && item.videoId.trim()
        ? item.videoId.trim()
        : undefined;
    const videoTitle =
      typeof item.videoTitle === "string" && item.videoTitle.trim()
        ? item.videoTitle.trim()
        : undefined;
    const videoStartSec =
      typeof item.videoStartSec === "number" &&
      Number.isFinite(item.videoStartSec) &&
      item.videoStartSec >= 0
        ? Math.floor(item.videoStartSec)
        : undefined;
    const videoEndSec =
      typeof item.videoEndSec === "number" &&
      Number.isFinite(item.videoEndSec) &&
      item.videoEndSec >= 0
        ? Math.floor(item.videoEndSec)
        : undefined;
    const resourceUrl =
      typeof item.resourceUrl === "string" && item.resourceUrl.trim()
        ? item.resourceUrl.trim()
        : videoUrl ?? "";

    const xp =
      typeof item.xp === "number" && Number.isFinite(item.xp) && item.xp > 0
        ? Math.min(500, Math.max(50, Math.round(item.xp)))
        : 120;

    const newNode: SkillNode = {
      id: candidateId,
      title,
      description:
        typeof item.description === "string" ? item.description.trim() : "",
      xp,
      prerequisites: acceptedPrereqs,
      status: "Locked",
      notes: "",
      links: [],
      resourceUrl,
      ...(rawSubQuests.length > 0 ? { subQuests: rawSubQuests } : {}),
      ...(pdfPages ? { pdfPages } : {}),
      ...(sourceFile ? { sourceFile } : {}),
      ...(videoUrl ? { videoUrl } : {}),
      ...(videoId ? { videoId } : {}),
      ...(videoTitle ? { videoTitle } : {}),
      ...(videoStartSec !== undefined ? { videoStartSec } : {}),
      ...(videoEndSec !== undefined ? { videoEndSec } : {}),
    };

    nextNodes.push(newNode);
    existingIds.add(candidateId);
    existingTitles.add(titleKey);
    titleToId.set(titleKey, candidateId);

    for (const parentId of acceptedPrereqs) {
      const edgeKey = `${parentId}->${candidateId}`;
      if (!edgeKeys.has(edgeKey)) {
        edgeKeys.add(edgeKey);
        nextEdges.push({ source: parentId, target: candidateId });
      }
    }

    const phaseId =
      typeof item.phaseId === "string" ? item.phaseId.trim() : "";
    if (phaseId && chapterById.has(phaseId)) {
      chapterById.get(phaseId)!.nodeIds.push(candidateId);
    } else if (phaseId && newChapterMetaById.has(phaseId)) {
      const createdChapter: SkillChapter = {
        id: phaseId,
        title: newChapterMetaById.get(phaseId)!,
        nodeIds: [candidateId],
      };
      chapterList.push(createdChapter);
      chapterById.set(phaseId, createdChapter);
    } else if (chapterList.length > 0) {
      // Match phase containing another node from the same sourceFile if present.
      const sourceMatchChapter = sourceFile
        ? chapterList.find((ch) =>
            ch.nodeIds.some((nid) => {
              const member = nextNodes.find((n) => n.id === nid);
              return (
                member?.sourceFile?.toLowerCase() === sourceFile.toLowerCase()
              );
            })
          )
        : undefined;
      const fallbackChapter =
        sourceMatchChapter ?? chapterList[chapterList.length - 1];
      fallbackChapter.nodeIds.push(candidateId);
    }

    addedCount += 1;
  }

  if (addedCount === 0) {
    return { tree: baseTree, addedCount: 0 };
  }

  const merged: SkillTree = {
    ...baseTree,
    nodes: nextNodes,
    edges: nextEdges,
    ...(chapterList.length > 0 ? { chapters: chapterList } : {}),
  };

  const finalized = finalizeMultiSourceTree(
    assignDistinctPhaseColors(merged),
    sourceFileNames,
    pdfFileNames,
    videoSources
  );
  return { tree: finalized, addedCount };
}

export interface ExpandBlueprintOptions {
  tree: SkillTree;
  sourceText: string;
  addCount: number;
  maxNodes: number;
  sourceFileNames?: string[];
  videoSources?: VideoMetadataSource[];
  documentType?: PdfDocumentType;
  customInstructions?: string;
  pdfInput?: PdfGenerationInput;
  runtimeCtx?: GenerationRuntimeContext;
}

/**
 * Request additional atomic, non-duplicate skills to expand a blueprint toward
 * a minimum target or on user demand from Blueprint Preview.
 */
export async function expandBlueprintSkills(
  options: ExpandBlueprintOptions
): Promise<{ tree: SkillTree; addedCount: number }> {
  const {
    tree,
    sourceText,
    addCount,
    maxNodes,
    sourceFileNames = [],
    documentType = "concept-roadmap",
    customInstructions = "",
    pdfInput,
  } = options;

  const remainingBudget = Math.max(0, maxNodes - tree.nodes.length);
  const targetAdd = Math.min(remainingBudget, Math.max(1, Math.round(addCount)));
  if (targetAdd <= 0) return { tree, addedCount: 0 };

  const allPdfEntries: AdditionalPdfInput[] = pdfInput
    ? [
        {
          file: pdfInput.file,
          pageNumbers: pdfInput.pageNumbers,
          quality: pdfInput.quality,
        },
        ...(pdfInput.additionalPdfs ?? []),
      ]
    : [];
  const pdfFileNames = allPdfEntries.map((e) => e.file.name);
  const resolvedSourceNames =
    sourceFileNames.length > 0 ? sourceFileNames : pdfFileNames;

  const phaseList = (tree.chapters ?? [])
    .map((ch) => `- phaseId="${ch.id}": "${ch.title}"`)
    .join("\n");
  const existingSkillsList = tree.nodes
    .map((n) => `${n.id}: "${n.title}"`)
    .join("\n");
  const densitySummary = summarizeSourceCoverage(tree, resolvedSourceNames);

  const systemPrompt = `You are a curriculum designer expanding an existing SkillTree blueprint to add finer atomic study granularity.

Return ONLY one JSON object matching this exact shape (no markdown or commentary):
{
  "newNodes": [
    {
      "id": "kebab-case-new-node-id",
      "title": "Distinct Atomic Skill Title",
      "description": "One or two concise sentences with clean Unicode math symbols (≡, ≤, ≥, ≠, →, ∑, ×, ∞, ², ᵢ, mod).",
      "xp": 120,
      "prerequisites": ["existing-or-earlier-new-node-id"],
      "phaseId": "existing-phase-id",
      "subQuests": [
        { "id": "sub-1", "text": "Worked problem or recall question", "done": false }
      ],
      "sourceFile": "matching-source-filename.pdf",
      "pdfPages": [startPage, endPage],
      "videoUrl": "https://www.youtube.com/watch?v=video-id&t=860",
      "videoId": "video-id",
      "videoTitle": "Optional source video title",
      "videoStartSec": 860,
      "videoEndSec": 1690
    }
  ],
  "newChapters": [
    { "id": "optional-new-phase-id", "title": "New Phase Title" }
  ]
}

STRICT EXPANSION RULES:
- Generate exactly ${targetAdd} brand-new distinct skill objects in "newNodes" (total tree must NOT exceed ${maxNodes}).
- NEVER repeat, paraphrase, or duplicate any existing skill title listed below.
- Break uncovered or under-detailed topics into atomic definitions, theorems, proof steps, individual worked problem archetypes, edge cases, and verification checkpoints across low-density sections/pages.
- Every prerequisite id must reference an existing skill id above or an earlier item in "newNodes". Never create cycles.
- Assign each node's "phaseId" to one of the existing phaseIds below (or define it in "newChapters" only if no existing phase fits).
- Attach exact matching "sourceFile" and "pdfPages" [startPage, endPage] when derived from attached files.
${documentTypeRuleAppendix(documentType)}`;

  const truncatedSource =
    sourceText.trim().length > 28000
      ? `${sourceText.trim().slice(0, 28000)}\n\n[Source truncated for expansion context]`
      : sourceText.trim();

  const userText = `Expand the blueprint "${tree.title}" by adding ${targetAdd} distinct atomic skills.

Existing Phase Zones:
${phaseList || "- None yet (create clear phases in newChapters if helpful)"}

Current coverage by source document:
${densitySummary || "- General curriculum source"}

Existing skills (DO NOT DUPLICATE):
${existingSkillsList}

${customInstructions ? `Custom instructions:\n${customInstructions}\n\n` : ""}Source content:\n${truncatedSource}`;

  const { id: activeProviderId } = getActiveProvider();
  const totalPdfBytes = allPdfEntries.reduce((s, e) => s + e.file.size, 0);
  const attachGeminiInline =
    Boolean(pdfInput) &&
    pdfInput?.mode === "vision-native-pdf" &&
    activeProviderId === "gemini" &&
    providerSupportsNativePdf("gemini") &&
    allPdfEntries.length > 0 &&
    allPdfEntries.every((e) => isPdfSmallEnoughForInline(e.file)) &&
    totalPdfBytes <= 18 * 1024 * 1024;

  const geminiParts: GeminiPart[] = [{ text: userText }];
  if (attachGeminiInline) {
    for (const entry of allPdfEntries) {
      const arrayBuffer = await entry.file.arrayBuffer();
      const base64 = uint8ToBase64(new Uint8Array(arrayBuffer));
      geminiParts.push({
        inlineData: { mimeType: "application/pdf", data: base64 },
      });
    }
  }

  const parsed = await requestStructuredJson(
    {
      systemPrompt,
      userText,
      geminiParts,
      maxOutputTokens: Math.min(65536, Math.max(6144, targetAdd * 220)),
      temperature: 0.7,
    },
    options.runtimeCtx,
    "Blueprint Expansion"
  );

  return mergeExpandedNodes(
    tree,
    parsed,
    maxNodes,
    resolvedSourceNames,
    pdfFileNames,
    options.videoSources ?? []
  );
}

/**
 * Canonicalize node.sourceFile against attached filenames, clamp & populate
 * YouTube video citation metadata within real durations, and assign distinct
 * palette tokens to any chapter missing a colorToken.
 */
function finalizeMultiSourceTree(
  tree: SkillTree,
  sourceFileNames: string[],
  pdfFileNames: string[],
  videoSources: VideoMetadataSource[] = []
): SkillTree {
  const byLowerName = new Map(
    sourceFileNames.map((name) => [name.trim().toLowerCase(), name])
  );
  const resolveSourceName = (raw?: string): string | undefined => {
    if (!raw) return undefined;
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    const exact = byLowerName.get(trimmed.toLowerCase());
    if (exact) return exact;
    const base = trimmed.split(/[/\\]/).pop()?.trim().toLowerCase();
    if (base) {
      const byBase = byLowerName.get(base);
      if (byBase) return byBase;
    }
    return trimmed;
  };

  const singlePdfName = pdfFileNames.length === 1 ? pdfFileNames[0] : undefined;
  const videoInfoById = new Map(
    videoSources.map((v) => [v.videoId, v])
  );
  const singleVideoInfo = videoSources.length === 1 ? videoSources[0] : undefined;

  const nodes = tree.nodes.map((node) => {
    const resolvedSource =
      resolveSourceName(node.sourceFile) ??
      (!node.sourceFile && node.pdfPages && singlePdfName
        ? singlePdfName
        : undefined);

    const parsedFromVideoUrl = parseYouTubeUrl(node.videoUrl ?? "");
    const parsedFromResource = parseYouTubeUrl(node.resourceUrl ?? "");
    const resolvedVideoId =
      node.videoId?.trim() ||
      parsedFromVideoUrl?.videoId ||
      parsedFromResource?.videoId ||
      ((node.videoStartSec !== undefined || node.videoEndSec !== undefined || node.videoTitle) &&
      singleVideoInfo
        ? singleVideoInfo.videoId
        : undefined);

    if (!resolvedVideoId) {
      return resolvedSource && resolvedSource !== node.sourceFile
        ? { ...node, sourceFile: resolvedSource }
        : node;
    }

    const knownMeta = videoInfoById.get(resolvedVideoId);
    const maxDuration = knownMeta?.durationSec ?? 0;

    let startSec =
      typeof node.videoStartSec === "number" && Number.isFinite(node.videoStartSec)
        ? Math.max(0, Math.floor(node.videoStartSec))
        : parsedFromVideoUrl?.startSeconds || parsedFromResource?.startSeconds;
    if (startSec !== undefined && maxDuration > 0) {
      startSec = Math.min(maxDuration, startSec);
    }

    let endSec =
      typeof node.videoEndSec === "number" && Number.isFinite(node.videoEndSec)
        ? Math.max(0, Math.floor(node.videoEndSec))
        : undefined;
    if (endSec !== undefined) {
      if (maxDuration > 0) endSec = Math.min(maxDuration, endSec);
      if (startSec !== undefined && endSec < startSec) {
        endSec = startSec;
      }
    }

    const resolvedTitle =
      node.videoTitle?.trim() || knownMeta?.title || node.videoTitle;
    const canonicalWatchUrl = `https://www.youtube.com/watch?v=${resolvedVideoId}${
      startSec && startSec > 0 ? `&t=${startSec}` : ""
    }`;

    return {
      ...node,
      ...(resolvedSource ? { sourceFile: resolvedSource } : {}),
      videoId: resolvedVideoId,
      ...(resolvedTitle ? { videoTitle: resolvedTitle } : {}),
      ...(startSec !== undefined ? { videoStartSec: startSec } : {}),
      ...(endSec !== undefined ? { videoEndSec: endSec } : {}),
      videoUrl: canonicalWatchUrl,
      ...(node.resourceUrl?.trim() ? {} : { resourceUrl: canonicalWatchUrl }),
    };
  });

  const chapters =
    tree.chapters && tree.chapters.length > 0
      ? tree.chapters.map((chapter, index) => ({
          ...chapter,
          ...(chapter.colorToken
            ? {}
            : { colorToken: getPhasePaletteToken(index) }),
        }))
      : tree.chapters;

  return {
    ...tree,
    nodes,
    ...(chapters ? { chapters } : {}),
  };
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(""));
}

export async function generateSkillTreeFromText(
  sourceText: string,
  options: GenerateTreeOptions = {}
): Promise<SkillTree> {
  const resumeCp = options.resumeCheckpoint;
  const effectiveRawText =
    sourceText.trim() || resumeCp?.resumePayload.sourceText.trim() || "";
  if (!effectiveRawText) {
    throw new Error("Paste a syllabus or playlist before generating.");
  }

  const trimmedText = effectiveRawText;
  const runtimeCtx = createGenerationRuntimeContext(options);

  const playlistLink =
    options.scopedYouTube ||
    resumeCp?.resumePayload.playlist ||
    options.disableImplicitUrlDetection
      ? null
      : parseYouTubePlaylistUrl(trimmedText);
  const youtubeLink =
    options.scopedYouTube ||
    resumeCp?.resumePayload.playlist ||
    options.disableImplicitUrlDetection ||
    playlistLink
      ? null
      : findYouTubeUrl(trimmedText);
  let youtube: YouTubeMetadata | null = null;
  let videoId = "";
  let playlist: YouTubePlaylistContext | null =
    resumeCp?.resumePayload.playlist ?? null;

  if (options.scopedYouTube) {
    if (options.scopedYouTube.kind === "playlist") {
      playlist = {
        playlistId: options.scopedYouTube.playlistId,
        title: options.scopedYouTube.title,
        author: options.scopedYouTube.channelName,
        source: "youtube-api",
        debugErrors: [],
        videos: options.scopedYouTube.videos.map((v, idx) => ({
          ...v,
          index: idx + 1,
        })),
      };
    } else {
      videoId = options.scopedYouTube.videoId;
      youtube = {
        url: options.scopedYouTube.url,
        title: options.scopedYouTube.title,
        authorName: options.scopedYouTube.channelName,
        description: options.scopedYouTube.description,
        chapters: options.scopedYouTube.chapters,
        ...(options.scopedYouTube.durationSec > 0
          ? { durationSeconds: options.scopedYouTube.durationSec }
          : {}),
      };
    }
  } else if (playlistLink) {
    try {
      playlist = await fetchYouTubePlaylistContext(playlistLink.playlistId);
    } catch (err) {
      if (isOnlyYouTubePlaylistUrl(trimmedText)) {
        throw err;
      }
    }

    if (!playlist && isOnlyYouTubePlaylistUrl(trimmedText)) {
      throw new Error(
        "Could not fetch metadata for that YouTube playlist. Paste the playlist titles or chapter timestamps so LoreTree can follow the real subject instead of guessing."
      );
    }
  } else if (youtubeLink) {
    const parsedLink = parseYouTubeUrl(youtubeLink.clean);
    if (parsedLink) {
      videoId = parsedLink.videoId;
      youtube = await fetchYouTubeContext(parsedLink.videoId);
    }

    if (!youtube && isOnlyYouTubeUrl(trimmedText)) {
      throw new Error(
        "Could not fetch metadata for that YouTube video. Paste the video's chapter timestamps from the description so LoreTree can follow the real subject instead of guessing."
      );
    }
  }

  const chapterMap = new Map<number, string>();
  if (youtube) {
    const fallbackMarkers = options.scopedYouTube
      ? []
      : parseChapterMarkers(trimmedText);
    for (const chapter of [
      ...youtube.chapters,
      ...parseChapterMarkers(youtube.description),
      ...fallbackMarkers,
    ]) {
      if (!chapterMap.has(chapter.seconds)) {
        chapterMap.set(chapter.seconds, chapter.topic);
      }
    }
  }
  const rawChapters = [...chapterMap.entries()]
    .map(([seconds, topic]) => ({ seconds, topic }))
    .sort((a, b) => a.seconds - b.seconds);

  if (playlist) {
    options.onPlaylistInfo?.({
      source: playlist.source,
      count: playlist.videos.length,
      truncatedAt15: playlist.source === "rss",
      debugErrors: playlist.debugErrors,
    });
  }

  const maxNodes = options.maxNodes;
  const playlistVideos = playlist?.videos ?? [];
  const averageDurationSeconds =
    playlistVideos.length > 0
      ? playlistVideos.reduce(
          (total, video) => total + video.durationSeconds,
          0
        ) / playlistVideos.length
      : 0;
  const requestedPlaylistMode = options.playlistMode ?? "auto";
  const oneVideoPerNode =
    Boolean(playlist) &&
    (requestedPlaylistMode === "every-video"
      ? true
      : requestedPlaylistMode === "concept-roadmap"
        ? false
        : averageDurationSeconds <= 30 * 60 &&
          (options.minNodes === undefined ||
            options.minNodes <= playlistVideos.length));
  const longLectureMode =
    Boolean(playlist) && averageDurationSeconds > 45 * 60;

  // Never silently cap at 100 or 350 for large playlists: support all videos up
  // to DEFAULT_MAX_PLAYLIST_VIDEOS (500).
  const videoLimit = oneVideoPerNode
    ? requestedPlaylistMode === "every-video"
      ? Math.min(DEFAULT_MAX_PLAYLIST_VIDEOS, playlistVideos.length)
      : Math.min(
          DEFAULT_MAX_PLAYLIST_VIDEOS,
          playlistVideos.length,
          maxNodes ?? DEFAULT_MAX_PLAYLIST_VIDEOS
        )
    : Math.min(DEFAULT_MAX_PLAYLIST_VIDEOS, playlistVideos.length);
  const cappedVideos = playlistVideos.slice(0, videoLimit);
  const playlistCapped = playlistVideos.length > cappedVideos.length;

  if (playlistCapped) {
    options.onNotice?.(
      `Showing ${cappedVideos.length} of ${playlistVideos.length} playlist videos${
        maxNodes ? " (Max Skills setting)" : ""
      }.`
    );
  }

  let chapters: ChapterMarker[] = rawChapters;
  let autoVideoPlan: {
    studyChapters: ChapterWithSpan[];
    targetNodes: number;
  } | null = null;

  if (youtube && maxNodes === undefined) {
    const extraUserText = youtubeLink
      ? trimmedText
          .replace(youtubeLink.raw, "")
          .replace(/^\s*.*?\d{1,2}(?::\d{2}){1,2}.*$/gm, "")
          .trim()
      : "";
    autoVideoPlan = await planAutoVideoStudy(
      youtube,
      rawChapters,
      extraUserText
    );
    if (autoVideoPlan.studyChapters.length > 0) {
      chapters = autoVideoPlan.studyChapters.map(({ seconds, topic }) => ({
        seconds,
        topic,
      }));
    }
  }

  const totalPlaylistSeconds = playlistVideos.reduce(
    (sum, video) => sum + video.durationSeconds,
    0
  );
  const defaultGroupedPlaylistLimit = Math.max(
    20,
    Math.min(
      120,
      Math.round(totalPlaylistSeconds / 1200) || playlistVideos.length * 2
    )
  );
  const nodeLimit = Math.min(
    MAX_TREE_NODES,
    Math.max(
      1,
      maxNodes ??
        (playlist
          ? defaultGroupedPlaylistLimit
          : autoVideoPlan
            ? autoVideoPlan.targetNodes
            : 20)
    )
  );
  const minLimit =
    !(playlist && oneVideoPerNode) &&
    typeof options.minNodes === "number" &&
    Number.isFinite(options.minNodes) &&
    options.minNodes > 0
      ? Math.min(nodeLimit, Math.max(1, Math.round(options.minNodes)))
      : undefined;

  const documentType =
    options.pdfInput?.documentType ??
    options.documentType ??
    resumeCp?.generationStyle ??
    "concept-roadmap";
  const customInstructions =
    options.pdfInput?.customInstructions ??
    options.customInstructions ??
    resumeCp?.resumePayload.customInstructions ??
    "";

  const allPdfEntries: AdditionalPdfInput[] = options.pdfInput
    ? [
        {
          file: options.pdfInput.file,
          pageNumbers: options.pdfInput.pageNumbers,
          quality: options.pdfInput.quality,
        },
        ...(options.pdfInput.additionalPdfs ?? []),
      ]
    : [];
  const pdfFileNames = allPdfEntries.map((entry) => entry.file.name);
  const sourceFileNames =
    options.sourceFileNames && options.sourceFileNames.length > 0
      ? options.sourceFileNames
      : resumeCp?.resumePayload.sourceFileNames.length
        ? resumeCp.resumePayload.sourceFileNames
        : pdfFileNames;

  const resolvedVideoSourcesForCheckpoint: VideoMetadataSource[] = (() => {
    const map = new Map<string, VideoMetadataSource>();
    for (const v of resumeCp?.resumePayload.videoSources ?? []) {
      map.set(v.videoId, {
        videoId: v.videoId,
        title: v.title ?? "",
        durationSec: v.durationSec ?? 0,
      });
    }
    for (const v of options.videoSources ?? []) {
      map.set(v.videoId, v);
    }
    if (youtube && videoId) {
      map.set(videoId, {
        videoId,
        title: youtube.title,
        durationSec: youtube.durationSeconds ?? 0,
      });
    }
    for (const pv of playlistVideos) {
      if (!map.has(pv.videoId)) {
        map.set(pv.videoId, {
          videoId: pv.videoId,
          title: pv.title,
          durationSec: pv.durationSeconds,
        });
      }
    }
    return Array.from(map.values());
  })();

  const activeProviderModel =
    runtimeCtx.activeProvider.settings.model.trim() ||
    AI_PROVIDER_PRESETS[runtimeCtx.activeProvider.id].defaultModel;

  const activeCheckpoint: GenerationCheckpoint = resumeCp
    ? {
        ...resumeCp,
        providerUsed: {
          providerId: runtimeCtx.activeProvider.id,
          model: activeProviderModel,
        },
        lastError: undefined,
        pausedByUser: false,
      }
    : {
        jobId: `job-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        sourceKind: playlist
          ? oneVideoPerNode
            ? "playlist-every-video"
            : "playlist-concept"
          : "single-pass",
        sourceSummary: playlist
          ? `${playlist.title} (${cappedVideos.length} videos)`
          : youtube
            ? youtube.title
            : sourceFileNames[0] || "Custom Syllabus",
        resumePayload: {
          sourceText: trimmedText,
          customInstructions,
          ...(playlist ? { playlist } : {}),
          ...(playlistVideos.length > 0 ? { playlistVideos: cappedVideos } : {}),
          sourceFileNames,
          videoSources: resolvedVideoSourcesForCheckpoint,
        },
        ...(minLimit !== undefined ? { minSkills: minLimit } : {}),
        maxSkills: playlist && oneVideoPerNode ? cappedVideos.length : nodeLimit,
        autoExpandUnderMin: options.autoExpandUnderMin !== false,
        generationStyle: documentType,
        playlistMode: requestedPlaylistMode,
        fastLocalOutline: Boolean(options.fastLocalOutline),
        outlinePhases: [],
        completedPhaseIndices: [],
        accumulatedSkills: [],
        accumulatedChapters: [],
        completedExpandPasses: 0,
        providerUsed: {
          providerId: runtimeCtx.activeProvider.id,
          model: activeProviderModel,
        },
      };

  const checkpointState = {
    checkpoint: activeCheckpoint,
    onCheckpointSaved: options.onCheckpointSaved,
  };

  if (playlist && oneVideoPerNode) {
    const enriched = await generateEnrichedPlaylistTree(
      playlist,
      cappedVideos,
      options.onNotice,
      runtimeCtx,
      checkpointState
    );
    options.onGenerationStats?.({
      requestedMax: cappedVideos.length,
      generatedCount: enriched.nodes.length,
    });
    return enriched;
  }

  if (
    youtube &&
    videoId &&
    autoVideoPlan &&
    autoVideoPlan.studyChapters.length > 35 &&
    nodeLimit >= autoVideoPlan.studyChapters.length
  ) {
    const selectedChapters = autoVideoPlan.studyChapters.slice(0, nodeLimit);
    const enriched = await generateEnrichedTimestampTree(
      youtube,
      videoId,
      selectedChapters
    );
    options.onGenerationStats?.({
      requestedMax: selectedChapters.length,
      generatedCount: enriched.nodes.length,
    });
    return enriched;
  }

  const youtubeRules = youtube
    ? `

YouTube-specific rules:
- The source is the YouTube video "${youtube.title}" by ${youtube.authorName}.
- Treat that title and channel as the authoritative subject. Do not invent a different topic.
- Set every node's "resourceUrl" to "${youtube.url}".
- A chapter list is provided below as [timestamp in seconds -> topic]. Every node whose topic matches a chapter MUST append that exact timestamp: "${youtube.url}&t=<seconds>".
- Treat chapters as topics, not as a forced sequence. Put the 1-2 intro/overview chapters as root nodes.
- Split the remaining topics into 2-4 parallel branches by concept or algorithm. Only chain strictly sequential topics inside a branch.
- Keep max 3 direct children per node, and list only direct immediate parents in prerequisites.
- Converge related branches into a final review/capstone node. Prefer convergence nodes with 2+ prerequisites.
- Do NOT create one long chain where every node has exactly one parent and one child.
- Never invent a timestamp. If a node has no matching chapter, use the plain video URL.${
        autoVideoPlan && autoVideoPlan.studyChapters.length > 0
          ? `\n- Focus on the ${chapters.length} actual study chapter(s) listed below (ignore non-study intros, sponsors, breaks, or outros).`
          : ""
      }${
        chapters.length === 0
          ? "\n- No chapter timestamps were provided, so do not add &t= to any node."
          : ""
      }`
    : "";

  const useCompactSingleShotPlaylist = cappedVideos.length > 30;
  const playlistVideoLines = useCompactSingleShotPlaylist
    ? compressPlaylistVideosForPrompt(cappedVideos)
    : cappedVideos
        .map(
          (video) =>
            `${video.index}. ${video.title} | videoId=${video.videoId} | duration=${video.durationSeconds}s`
        )
        .join("\n");

  const playlistRules = playlist
    ? oneVideoPerNode
      ? `

YouTube playlist mode: ONE VIDEO PER NODE.
- The playlist is "${playlist.title}" by ${playlist.author}.
- Create exactly ${cappedVideos.length} video nodes, one for every listed video.
- Every video node id MUST begin with "v{index}-" using the exact index from the list (v1-, v2-, v3-, ...). Never merge, skip, or duplicate a video.
- Give each video node a concise summary of what the video likely teaches.
- Scale XP lightly by duration, keeping every video node between 50 and 120 XP.
- Build a branching DAG: chain strictly sequential episodes, branch independent or parallel subtopics, and converge at milestone/capstone nodes.
- Distribute videos evenly across 2-4 balanced parallel topic tracks (roughly 4-8 nodes deep each). Never fan out more than 3 children or chain the whole playlist in one vertical tail.
- List ONLY direct immediate parents in prerequisites, with 1-2 prerequisites per node (max 3 for a capstone).
- Do not invent or change video ids. resourceUrl will be attached deterministically in TypeScript.`
      : `

YouTube playlist mode: GROUPED LECTURES.
- The playlist is "${playlist.title}" by ${playlist.author}.
- The average video is ${Math.round(
          averageDurationSeconds / 60
        )} minutes long.${longLectureMode ? " These are long lectures, so use chapter-level synthesis." : ""}
- Group related videos into coherent skill nodes (or granular chapter sub-skills to satisfy the skill count contract).
- Follow the node count requirement below carefully.
${
  useCompactSingleShotPlaylist
    ? `- TOKEN-DIET MODE: Do NOT repeat videoUrl, videoId, videoTitle, videoStartSec, or videoEndSec. Instead attach "v": [<videoIndex>] and a concise 1-sentence description on each skill.`
    : `- Prefer milestones and capstones that summarize multi-video arcs, setting videoUrl, videoId, videoTitle, videoStartSec, and videoEndSec on nodes.`
}`
    : "";

  const nodeLimitRules =
    playlist && oneVideoPerNode
      ? ""
      : buildRangeConstraintNote(minLimit, nodeLimit);

  const systemPrompt = `${SKILL_TREE_SYSTEM_PROMPT}${youtubeRules}${playlistRules}${nodeLimitRules}${documentTypeRuleAppendix(documentType)}${multiSourceRuleAppendix(sourceFileNames)}`;
  const chapterText =
    chapters.length > 0
      ? `\n\nYouTube chapters (timestamp in seconds -> topic):\n${chapters
          .map((chapter) => `${chapter.seconds} -> ${chapter.topic}`)
          .join("\n")}`
      : youtube
        ? "\n\nNo chapter timestamps were provided."
        : "";
  const playlistText = playlist
    ? `

YouTube playlist metadata (authoritative):
Title: ${playlist.title}
Author: ${playlist.author}
URL: https://www.youtube.com/playlist?list=${playlist.playlistId}
${
  playlistCapped
    ? `Showing ${cappedVideos.length} of ${playlist.videos.length} videos.\n`
    : ""
}Videos (${useCompactSingleShotPlaylist ? "idx|title|durationMin" : "index | title | videoId | durationSeconds"}):
${playlistVideoLines}`
    : "";
  // Token-diet for long (>45m) chaptered single videos: brief chapter titles only,
  // skipping verbose multi-paragraph descriptions when chapters exist.
  const isLongChapteredVideo =
    Boolean(youtube) &&
    chapters.length > 0 &&
    (youtube?.durationSeconds ?? 0) > 45 * 60;
  const descriptionExcerpt = isLongChapteredVideo
    ? ""
    : (youtube?.description.trim().slice(0, 1800) ?? "");
  const metadataText = youtube
    ? `

YouTube video metadata (authoritative):
Title: ${youtube.title}
Channel: ${youtube.authorName}
URL: ${youtube.url}${
        descriptionExcerpt
          ? `\nDescription excerpt:\n${descriptionExcerpt}`
          : ""
      }${chapterText}`
    : playlistText;

  const visionFocusNote =
    options.pdfInput?.mode === "vision-native-pdf"
      ? allPdfEntries.length > 1
        ? `\n\nFocus strictly on selected pages: ${allPdfEntries
            .filter((entry) => entry.pageNumbers.length > 0)
            .map(
              (entry) =>
                `${entry.file.name} (p. ${entry.pageNumbers.slice(0, 5).join(", ")}${
                  entry.pageNumbers.length > 5 ? "…" : ""
                })`
            )
            .join("; ")}.`
        : options.pdfInput.pageNumbers.length > 0
          ? `\n\nFocus strictly on pages ${options.pdfInput.pageNumbers
              .slice(0, 5)
              .join(", ")}${options.pdfInput.pageNumbers.length > 5 ? "…" : ""}.`
          : ""
      : "";

  const textPart = `${trimmedText}${metadataText}${visionFocusNote}`;

  // ------------------------------------------------------------------
  // Multimodal PDF ingestion
  // ------------------------------------------------------------------
  let pdfUserImageParts:
    | { type: "image_url"; image_url: { url: string } }[]
    | undefined;
  let pdfNotice: string | undefined;

  const activeProviderId = runtimeCtx.activeProvider.id;
  const activePdfSettings = runtimeCtx.activeProvider.settings;
  const activePreset = AI_PROVIDER_PRESETS[activeProviderId];
  const activeModel =
    activePdfSettings.model.trim() || activePreset.defaultModel;

  const totalPdfBytes = allPdfEntries.reduce(
    (sum, entry) => sum + entry.file.size,
    0
  );
  const canInlineAllPdfs =
    allPdfEntries.length > 0 &&
    allPdfEntries.every((entry) => isPdfSmallEnoughForInline(entry.file)) &&
    totalPdfBytes <= 18 * 1024 * 1024;

  const isGeminiNativeCandidate =
    Boolean(options.pdfInput) &&
    options.pdfInput?.mode === "vision-native-pdf" &&
    activeProviderId === "gemini" &&
    providerSupportsNativePdf("gemini");

  const usingGeminiNativePdfs =
    isGeminiNativeCandidate && canInlineAllPdfs;
  const geminiInlineExceeded =
    isGeminiNativeCandidate && allPdfEntries.length > 0 && !canInlineAllPdfs;

  // Outline-first chunking runs when Smart Text / multi-doc text exceeds 24k chars
  // (unless Gemini can inline all attached PDFs in native Vision mode), OR when
  // combined PDFs exceed Gemini's 18 MB inline limit.
  const shouldChunkSmartText =
    geminiInlineExceeded ||
    (!usingGeminiNativePdfs &&
      trimmedText.length > 24000 &&
      ((options.pdfInput && options.pdfInput.mode === "smart-text") ||
        Boolean(options.largeDocChunking)));

  if (geminiInlineExceeded) {
    options.onNotice?.(
      "Combined PDF size exceeds Gemini's 18 MB inline limit — falling back to outline-first chunking."
    );
  }

  if (options.pdfInput && !shouldChunkSmartText) {
    const { mode } = options.pdfInput;

    if (mode === "vision-native-pdf") {
      if (usingGeminiNativePdfs) {
        // Native PDF inline parts for Gemini: attached below in geminiParts.
      } else if (
        providerSupportsMultimodal(activeProviderId) &&
        isVisionCapableModel(activeModel)
      ) {
        // Compressed page-image fallback for OpenAI / OpenRouter vision.
        let remainingVisionPages = 12;
        const collectedImages: {
          type: "image_url";
          image_url: { url: string };
        }[] = [];

        for (const pdfEntry of allPdfEntries) {
          if (remainingVisionPages <= 0) break;
          const budget = Math.min(
            remainingVisionPages,
            pdfEntry.pageNumbers.length || remainingVisionPages
          );
          const images = await renderPdfPagesToImages(
            pdfEntry.file,
            pdfEntry.pageNumbers,
            {
              maxPages: budget,
              onProgress: (current, total) => {
                options.onNotice?.(
                  `Rendering ${pdfEntry.file.name} page ${current} of ${total} for vision input…`
                );
              },
            }
          );
          remainingVisionPages -= images.length;
          for (const img of images) {
            collectedImages.push({
              type: "image_url",
              image_url: { url: img.dataUrl },
            });
          }
        }
        if (collectedImages.length > 0) {
          pdfUserImageParts = collectedImages;
        }
      } else {
        // Text-only provider with a scanned/math-heavy PDF: fall back to
        // smart text and surface a non-blocking notice.
        pdfNotice =
          "Your selected provider doesn't support vision/PDF input. Using text extraction instead. For scanned or math-heavy PDFs, switch to Gemini (Vision / Native PDF mode) or use Copy AI Prompt.";
      }
    }
  }

  const geminiParts: GeminiPart[] = [{ text: textPart }];
  // Native video processing is much slower. Only send the video itself when
  // we have no useful description or chapter text to work from.
  if (youtube && chapters.length === 0 && !descriptionExcerpt) {
    geminiParts.push({ fileData: { fileUri: youtube.url } });
  }

  // Attach native PDF inline parts for Gemini in user's chosen order when
  // combined PDFs fit within the 18 MB inline limit.
  if (usingGeminiNativePdfs) {
    for (const pdfEntry of allPdfEntries) {
      const arrayBuffer = await pdfEntry.file.arrayBuffer();
      const base64 = uint8ToBase64(new Uint8Array(arrayBuffer));
      geminiParts.push({
        inlineData: { mimeType: "application/pdf", data: base64 },
      });
    }
  }

  const resolvedVideoSources: VideoMetadataSource[] = (() => {
    const map = new Map<string, VideoMetadataSource>();
    for (const v of options.videoSources ?? []) {
      map.set(v.videoId, v);
    }
    if (youtube && videoId) {
      map.set(videoId, {
        videoId,
        title: youtube.title,
        durationSec: youtube.durationSeconds ?? 0,
      });
    }
    for (const pv of playlistVideos) {
      if (!map.has(pv.videoId)) {
        map.set(pv.videoId, {
          videoId: pv.videoId,
          title: pv.title,
          durationSec: pv.durationSeconds,
        });
      }
    }
    return Array.from(map.values());
  })();

  const singleShotMaxTokens = Math.min(
    65536,
    Math.max(8192, nodeLimit * 180)
  );

  const finalizeAndAutoExpand = async (
    initialTree: SkillTree
  ): Promise<SkillTree> => {
    let workingTree = finalizeMultiSourceTree(
      pruneTreePrerequisites(initialTree),
      sourceFileNames,
      pdfFileNames,
      resolvedVideoSources
    );

    if (
      options.autoExpandUnderMin !== false &&
      minLimit !== undefined &&
      !(playlist && oneVideoPerNode) &&
      workingTree.nodes.length < minLimit
    ) {
      const startingExpandPass = (activeCheckpoint.completedExpandPasses ?? 0) + 1;
      for (
        let pass = startingExpandPass;
        pass <= 2 && workingTree.nodes.length < minLimit;
        pass += 1
      ) {
        const needed = Math.min(
          nodeLimit - workingTree.nodes.length,
          minLimit - workingTree.nodes.length
        );
        if (needed <= 0) break;
        await waitInterPhasePacing(`Expansion Pass ${pass}/2`, runtimeCtx);
        options.onNotice?.(
          `Generated ${workingTree.nodes.length}/${minLimit} skills — expanding remaining ${needed} granular skills across uncovered topics...`
        );
        try {
          const expanded = await expandBlueprintSkills({
            tree: workingTree,
            sourceText: trimmedText,
            addCount: needed,
            maxNodes: nodeLimit,
            sourceFileNames,
            videoSources: resolvedVideoSources,
            documentType,
            customInstructions,
            pdfInput: options.pdfInput,
            runtimeCtx,
          });
          if (expanded.addedCount === 0) break;
          workingTree = pruneTreePrerequisites(expanded.tree);
          activeCheckpoint.accumulatedSkills = workingTree.nodes;
          activeCheckpoint.accumulatedChapters = workingTree.chapters ?? [];
          activeCheckpoint.completedExpandPasses = pass;
          activeCheckpoint.lastError = undefined;
          activeCheckpoint.pausedByUser = false;
          await saveGenerationCheckpoint(activeCheckpoint);
          options.onCheckpointSaved?.({ ...activeCheckpoint });
        } catch (err) {
          if (err instanceof GenerationPausedError) {
            activeCheckpoint.accumulatedSkills = workingTree.nodes;
            activeCheckpoint.accumulatedChapters = workingTree.chapters ?? [];
            activeCheckpoint.lastError = err.message;
            activeCheckpoint.pausedByUser = err.reason === "user-paused";
            await saveGenerationCheckpoint(activeCheckpoint);
            options.onCheckpointSaved?.({ ...activeCheckpoint });
            throw err;
          }
          // Non-fatal single-pass glitches break cleanly with best tree.
          break;
        }
      }
    }

    workingTree = finalizeMultiSourceTree(
      assignDistinctPhaseColors(pruneTreePrerequisites(workingTree)),
      sourceFileNames,
      pdfFileNames,
      resolvedVideoSources
    );

    options.onGenerationStats?.({
      ...(minLimit !== undefined ? { requestedMin: minLimit } : {}),
      requestedMax: nodeLimit,
      generatedCount: workingTree.nodes.length,
    });
    return markCapstoneBoss(workingTree);
  };

  if (playlist && !oneVideoPerNode && cappedVideos.length > 50) {
    const batchedTree = await generateBatchedConceptPlaylistTree(
      playlist,
      cappedVideos,
      {
        minNodes: minLimit,
        maxNodes: nodeLimit,
        documentType,
        customInstructions,
        extraSourceText: options.disableImplicitUrlDetection
          ? undefined
          : trimmedText,
        sourceFileNames,
        videoSources: resolvedVideoSources,
        onNotice: options.onNotice,
        runtimeCtx,
        checkpointState,
      }
    );
    const finalizedBatched = await finalizeAndAutoExpand(batchedTree);
    return finalizedBatched;
  }

  if (shouldChunkSmartText) {
    const primaryPages = options.pdfInput?.pageNumbers ?? [1];
    const primaryQuality = options.pdfInput?.quality ?? "high";
    const chunkedTree = await generateTreeFromLargePdfIfNeeded({
      sourceText: trimmedText,
      pageNumbers: primaryPages,
      chapters: primaryPages.map((p, i) => ({
        title: `Section ${i + 1}`,
        pageNumber: p,
      })),
      quality: primaryQuality,
      documentType,
      maxNodes: nodeLimit,
      minNodes: minLimit,
      customInstructions,
      sourceFileNames,
      forceChunking: geminiInlineExceeded,
      onNotice: options.onNotice,
      onGenerationStats: options.onGenerationStats,
      runtimeCtx,
      checkpointState,
    });
    if (chunkedTree) {
      return finalizeAndAutoExpand(chunkedTree);
    }
  }

  const parsed = await requestStructuredJson(
    {
      systemPrompt,
      userText: textPart,
      userImageParts: pdfUserImageParts,
      geminiParts,
      maxOutputTokens: singleShotMaxTokens,
      temperature: 0.7,
    },
    runtimeCtx,
    "Skill Tree Generation"
  );

  // Surface non-blocking PDF notices (e.g. text-only provider fallback).
  if (pdfNotice) {
    options.onNotice?.(pdfNotice);
  }

  const hydratedSingleShot =
    playlist && useCompactSingleShotPlaylist
      ? hydrateCompactSkillPayload(
          parsed,
          new Map(cappedVideos.map((v) => [v.index, v]))
        )
      : parsed;

  let tree = normalizeSkillTree(hydratedSingleShot);
  if (!tree) {
    throw new Error(
      "The AI returned JSON that is not a valid SkillTree (it needs an id, title, and nodes)."
    );
  }

  // Automatically assign a distinct Phase palette color to every generated
  // Phase Zone so Phase 1, 2, 3, 4 never share the same color.
  if (tree.chapters && tree.chapters.length > 0) {
    tree.chapters = tree.chapters.map((chapter, index) => ({
      ...chapter,
      ...(chapter.colorToken
        ? {}
        : { colorToken: getPhasePaletteToken(index) }),
    }));
  }

  // Single-video generations often collapse into one long chain. Give the
  // model one corrective pass with an explicit branching requirement.
  if (youtube && chapters.length > 0 && isLinearTree(tree)) {
    const repairPrompt = `${systemPrompt}

CORRECTION REQUIRED:
- Your previous tree was one long linear chain.
- Regenerate it with 2-4 parallel branches rooted in the intro/overview topics.
- Only chain strictly sequential topics inside a branch.
- Converge the branches into a capstone with multiple prerequisites.
- Do not give every node exactly one parent and one child.`;

    const repairedParsed = await requestStructuredJson(
      {
        systemPrompt: repairPrompt,
        userText: textPart,
        geminiParts,
        maxOutputTokens: singleShotMaxTokens,
        temperature: 0.7,
      },
      runtimeCtx,
      "Branching Repair"
    );
    const repaired = normalizeSkillTree(repairedParsed);
    if (repaired) tree = repaired;
  }

  if (playlist && oneVideoPerNode) {
    const videoByIndex = new Map(
      cappedVideos.map((video) => [video.index, video])
    );
    const nodeByIndex = new Map<number, SkillNode>();

    for (const treeNode of tree.nodes) {
      const match = treeNode.id.match(/^v(\d+)-/i);
      if (!match) continue;

      const index = Number(match[1]);
      const video = videoByIndex.get(index);
      if (!video) {
        throw new Error(
          "The AI invented a playlist video index. Try generating again."
        );
      }
      if (nodeByIndex.has(index)) {
        throw new Error(
          "The AI created duplicate nodes for the same playlist video. Try generating again."
        );
      }
      nodeByIndex.set(index, treeNode);
    }

    const missingVideos = cappedVideos.filter(
      (video) => !nodeByIndex.has(video.index)
    );
    if (missingVideos.length > 0) {
      throw new Error(
        `The AI skipped ${missingVideos.length} playlist video(s). Try generating again.`
      );
    }

    tree = {
      ...tree,
      title: playlistCapped
        ? `${tree.title} (${cappedVideos.length} of ${playlistVideos.length} videos)`
        : tree.title,
      nodes: tree.nodes.map((treeNode) => {
        const match = treeNode.id.match(/^v(\d+)-/i);
        if (!match) return treeNode;
        const video = videoByIndex.get(Number(match[1]));
        return video
          ? {
              ...treeNode,
              resourceUrl: `https://www.youtube.com/watch?v=${video.videoId}`,
            }
          : treeNode;
      }),
    };
  }

  return finalizeAndAutoExpand(tree);
}

/**
 * Resume an interrupted multi-phase generation job directly from its saved
 * checkpoint (continuing at the first incomplete phase on either the current
 * or switched provider).
 */
export async function resumeGenerationFromCheckpoint(
  checkpoint: GenerationCheckpoint,
  options: Omit<GenerateTreeOptions, "resumeCheckpoint"> = {}
): Promise<SkillTree> {
  const nextIdx = getFirstIncompletePhaseIndex(checkpoint);
  const totalPhases = checkpoint.outlinePhases.length;
  if (totalPhases > 0 && nextIdx < totalPhases) {
    options.onNotice?.(
      `Resuming at Phase ${nextIdx + 1} of ${totalPhases}...`
    );
  }

  const { resumePayload } = checkpoint;
  const scopedPlaylist: ScopedYouTubeGenerationInput | undefined =
    resumePayload.playlist
      ? {
          kind: "playlist",
          playlistId: resumePayload.playlist.playlistId,
          title: resumePayload.playlist.title,
          channelName: resumePayload.playlist.author,
          videos: resumePayload.playlist.videos,
        }
      : undefined;

  return generateSkillTreeFromText(resumePayload.sourceText, {
    ...options,
    resumeCheckpoint: checkpoint,
    minNodes: checkpoint.minSkills,
    maxNodes: checkpoint.maxSkills,
    autoExpandUnderMin: checkpoint.autoExpandUnderMin,
    documentType: checkpoint.generationStyle,
    customInstructions: resumePayload.customInstructions,
    sourceFileNames: resumePayload.sourceFileNames,
    videoSources: resumePayload.videoSources.map((v) => ({
      videoId: v.videoId,
      title: v.title ?? "",
      durationSec: v.durationSec ?? 0,
    })),
    playlistMode: checkpoint.playlistMode,
    fastLocalOutline: checkpoint.fastLocalOutline,
    disableImplicitUrlDetection: Boolean(scopedPlaylist),
    largeDocChunking: checkpoint.sourceKind === "large-doc",
    ...(scopedPlaylist ? { scopedYouTube: scopedPlaylist } : {}),
  });
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

const QUIZ_SYSTEM_PROMPT = `You are a strict technical instructor creating a short "boss fight" quiz for one skill.

Return ONLY a JSON array with exactly 3 question objects. Do not use markdown, code fences, or commentary.

Each question object must have exactly this shape:
{
  "question": "A sharp, conceptual multiple-choice question.",
  "options": ["Option A", "Option B", "Option C", "Option D"],
  "correctIndex": 0,
  "explanation": "One short sentence explaining why the correct answer is right."
}

Rules:
- Exactly 3 questions.
- Exactly 4 distinct options per question.
- correctIndex must be an integer from 0 to 3.
- Questions must test understanding and application, not trivia or wording recall.
- Explanations must be one sentence.
- Do not include any extra keys or text outside the JSON array.`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeQuiz(
  value: unknown,
  expectedCount = 3
): QuizQuestion[] {
  const rawQuestions = Array.isArray(value)
    ? value
    : isRecord(value) && Array.isArray(value.questions)
      ? value.questions
      : [];
  if (rawQuestions.length !== expectedCount) {
    throw new Error(
      `The AI did not return exactly ${expectedCount} quiz questions.`
    );
  }

  return rawQuestions.map((raw, index) => {
    if (!isRecord(raw)) {
      throw new Error(`Quiz question ${index + 1} is malformed.`);
    }

    const question =
      typeof raw.question === "string" ? raw.question.trim() : "";
    const options = Array.isArray(raw.options)
      ? raw.options.filter(
          (option): option is string =>
            typeof option === "string" && option.trim().length > 0
        )
      : [];
    const correctIndex = raw.correctIndex;
    const explanation =
      typeof raw.explanation === "string" ? raw.explanation.trim() : "";

    if (
      !question ||
      options.length !== 4 ||
      typeof correctIndex !== "number" ||
      !Number.isInteger(correctIndex) ||
      correctIndex < 0 ||
      correctIndex > 3 ||
      !explanation
    ) {
      throw new Error(`Quiz question ${index + 1} is invalid.`);
    }

    return {
      question,
      options,
      correctIndex,
      explanation,
    };
  });
}

export async function generateNodeQuiz(
  node: SkillNode,
  treeTitle: string
): Promise<QuizQuestion[]> {
  const nodeContext = [
    `Tree: ${treeTitle}`,
    `Skill: ${node.title}`,
    `Summary: ${node.description || "No summary provided."}`,
    `User notes: ${
      stripNoteFormatting(node.notes).trim() || "No user notes."
    }`,
  ].join("\n");

  const parsed = await requestStructuredJson({
    systemPrompt: QUIZ_SYSTEM_PROMPT,
    userText: nodeContext,
    maxOutputTokens: 2048,
    temperature: 0.8,
  });

  return normalizeQuiz(parsed);
}

const BOSS_QUIZ_SYSTEM_PROMPT = `You are creating a hard Final Boss exam for an entire skill tree.

Return ONLY a JSON array with exactly 5 question objects. Do not use markdown, code fences, or commentary.

Each question must have exactly this shape:
{
  "question": "A hard cross-topic question.",
  "options": ["Option A", "Option B", "Option C", "Option D"],
  "correctIndex": 0,
  "explanation": "One sentence explaining the correct answer."
}

Rules:
- Exactly 5 questions.
- Each question must synthesize ideas from more than one part of the tree.
- Test deep understanding: comparisons, edge cases, output prediction, tradeoffs, or combining concepts.
- Exactly 4 distinct options per question.
- correctIndex must be an integer from 0 to 3.
- Do not ask meta questions about the course or video.
- Do not include any extra keys or text outside the JSON array.`;

export async function generateBossQuiz(
  tree: SkillTree,
  bossNode: SkillNode
): Promise<QuizQuestion[]> {
  const topicList = tree.nodes
    .map(
      (node, index) =>
        `${index + 1}. ${node.title}: ${node.description || "No summary."}`
    )
    .join("\n");

  const parsed = await requestStructuredJson({
    systemPrompt: BOSS_QUIZ_SYSTEM_PROMPT,
    userText: `Final Boss node: ${bossNode.title}
Tree: ${tree.title}

All tree topics:
${topicList}`,
    maxOutputTokens: 4096,
    temperature: 0.7,
  });

  return normalizeQuiz(parsed, 5);
}

export interface PracticeProblem {
  title: string;
  problem: string;
  hint: string;
  solution: string;
}

export interface RecallCard {
  question: string;
  answer: string;
}

const PRACTICE_SYSTEM_PROMPT = `You are an expert tutor creating active-recall practice for one skill.

Return ONLY a JSON object with exactly this shape:
{
  "problems": [
    {
      "title": "Short problem title",
      "problem": "The full hands-on problem statement.",
      "hint": "A nudge that helps without giving away the answer.",
      "solution": "A concise worked solution with the final answer."
    }
  ]
}

Rules:
- Generate exactly 2 problems.
- Make them hands-on: conceptual application, coding, or math.
- Tailor them to the skill title, summary, and user notes.
- Do not repeat the same idea twice.
- The hint must not reveal the full solution.
- The solution must show the key reasoning or steps and the final answer.
- Do not use markdown fences around the JSON.`;

const CARD_JSON_SHAPE = `Return ONLY a JSON object with exactly this shape:
{
  "cards": [
    {
      "question": "A short-answer recall question.",
      "answer": "A concise but complete answer."
    }
  ]
}`;

const VIDEO_RECALL_SYSTEM_PROMPT = `You are an expert tutor creating short active-recall prompts from a video lesson or chapter.

${CARD_JSON_SHAPE}

Rules:
- Generate exactly 3 cards.
- Each card must test a different important idea from the lesson.
- NEVER ask meta or fluff questions such as "What is the objective of this course?", "What is covered in this video?", or "Why is X important?".
- Ask concrete, exam-testable technical questions: syntax, output prediction, exact definitions, comparisons, edge cases, or complexity.
- Prefer questions that require applying or connecting concepts over simple recall.
- Avoid yes/no questions.
- Keep answers concise enough to reveal on screen.
- Do not use markdown fences around the JSON.`;

const NOTES_RECALL_SYSTEM_PROMPT = `You are an expert tutor creating short active-recall prompts using ONLY the learner's own notes.

${CARD_JSON_SHAPE}

Rules:
- Generate exactly 3 cards.
- Use ONLY the provided user notes. Do not bring in outside facts, the skill title, or the summary.
- Each card must test a different idea that is actually present in the notes.
- NEVER ask meta or fluff questions such as "What is the objective of this course?", "What is covered in this video?", or "Why is X important?".
- Ask concrete, exam-testable technical questions: syntax, output prediction, exact definitions, comparisons, edge cases, or complexity.
- Avoid yes/no questions.
- Keep answers concise enough to reveal on screen.
- Do not use markdown fences around the JSON.`;

async function requestNodeJson(
  systemPrompt: string,
  node: SkillNode,
  maxOutputTokens: number
): Promise<unknown> {
  const nodeContext = [
    `Skill: ${node.title}`,
    `Summary: ${node.description || "No summary provided."}`,
    `User notes: ${
      stripNoteFormatting(node.notes).trim() || "No user notes."
    }`,
  ].join("\n");

  return requestStructuredJson({
    systemPrompt,
    userText: nodeContext,
    maxOutputTokens,
    temperature: 0.8,
  });
}

function normalizePracticeProblems(value: unknown): PracticeProblem[] {
  const rawProblems = Array.isArray(value)
    ? value
    : isRecord(value) && Array.isArray(value.problems)
      ? value.problems
      : [];

  if (rawProblems.length !== 2) {
    throw new Error("Gemini did not return exactly 2 practice problems.");
  }

  return rawProblems.map((raw, index) => {
    if (!isRecord(raw)) {
      throw new Error(`Practice problem ${index + 1} is malformed.`);
    }

    const title =
      typeof raw.title === "string" && raw.title.trim()
        ? raw.title.trim()
        : `Problem ${index + 1}`;
    const problem =
      typeof raw.problem === "string" ? raw.problem.trim() : "";
    const hint = typeof raw.hint === "string" ? raw.hint.trim() : "";
    const solution =
      typeof raw.solution === "string" ? raw.solution.trim() : "";

    if (!problem || !hint || !solution) {
      throw new Error(`Practice problem ${index + 1} is incomplete.`);
    }

    return { title, problem, hint, solution };
  });
}

function normalizeRecallCards(value: unknown): RecallCard[] {
  const rawCards = Array.isArray(value)
    ? value
    : isRecord(value) && Array.isArray(value.cards)
      ? value.cards
      : [];

  if (rawCards.length !== 3) {
    throw new Error("Gemini did not return exactly 3 Memory Leaves.");
  }

  return rawCards.map((raw, index) => {
    if (!isRecord(raw)) {
      throw new Error(`Recall card ${index + 1} is malformed.`);
    }

    const question =
      typeof raw.question === "string" ? raw.question.trim() : "";
    const answer = typeof raw.answer === "string" ? raw.answer.trim() : "";

    if (!question || !answer) {
      throw new Error(`Recall card ${index + 1} is incomplete.`);
    }

    return { question, answer };
  });
}

export async function generatePracticeProblems(
  node: SkillNode
): Promise<PracticeProblem[]> {
  const parsed = await requestNodeJson(PRACTICE_SYSTEM_PROMPT, node, 4096);
  return normalizePracticeProblems(parsed);
}

async function fetchNodeTranscript(
  node: SkillNode,
  tree?: SkillTree
): Promise<string> {
  const parsed = parseYouTubeUrl(node.resourceUrl ?? "");
  if (!parsed) return "";

  const start = parsed.startSeconds;
  let end: number | undefined;

  if (tree) {
    const nextStarts = tree.nodes
      .map((candidate) => parseYouTubeUrl(candidate.resourceUrl ?? ""))
      .filter(
        (
          candidate
        ): candidate is {
          videoId: string;
          startSeconds: number;
        } =>
          candidate !== null &&
          candidate.videoId === parsed.videoId &&
          candidate.startSeconds > start
      )
      .map((candidate) => candidate.startSeconds)
      .sort((a, b) => a - b);
    end = nextStarts[0];
  }

  try {
    const response = await fetch(
      `/api/yt-transcript?v=${encodeURIComponent(parsed.videoId)}&start=${start}${
        end !== undefined ? `&end=${end}` : ""
      }`
    );
    if (!response.ok) return "";
    const data = (await response.json()) as {
      text?: string;
      hasCaptions?: boolean;
    };
    return data.hasCaptions && typeof data.text === "string"
      ? data.text.trim()
      : "";
  } catch {
    return "";
  }
}

export type RecallCardMode = "video" | "notes";

export async function generateRecallCards(
  node: SkillNode,
  mode: RecallCardMode = "video",
  tree?: SkillTree
): Promise<RecallCard[]> {
  if (mode === "notes") {
    if (!hasSubstantialNotes(node.notes)) {
      throw new Error(
        "Write at least 40 characters of meaningful notes first."
      );
    }

    const parsed = await requestStructuredJson({
      systemPrompt: NOTES_RECALL_SYSTEM_PROMPT,
      userText: `User notes ONLY:\n${stripNoteFormatting(node.notes).trim()}`,
      maxOutputTokens: 2048,
      temperature: 0.6,
    });
    return normalizeRecallCards(parsed);
  }

  const transcript = await fetchNodeTranscript(node, tree);
  const userText = [
    `Video/chapter title: ${node.title}`,
    `Node summary: ${node.description || "No summary provided."}`,
    `Transcript slice: ${transcript || "No transcript available."}`,
  ].join("\n\n");

  const parsed = await requestStructuredJson({
    systemPrompt: VIDEO_RECALL_SYSTEM_PROMPT,
    userText,
    maxOutputTokens: 2048,
    temperature: 0.7,
  });
  return normalizeRecallCards(parsed);
}

export interface FeynmanFeedback {
  score: number;
  nailed: string[];
  missingOrWrong: string[];
  conciseModelAnswer: string;
}

const FEYNMAN_SYSTEM_PROMPT = `You are a strict but encouraging tutor grading a Feynman explanation.

Return ONLY a JSON object with exactly this shape:
{
  "score": 0,
  "nailed": ["Specific idea the learner explained correctly."],
  "missingOrWrong": ["Specific gap or misconception."],
  "conciseModelAnswer": "A concise 2-4 sentence ideal explanation."
}

Rules:
- score must be an integer from 0 to 10.
- Judge accuracy, clarity, completeness, and whether a beginner could follow it.
- nailed must list only things the learner actually got right.
- missingOrWrong must list concrete missing ideas or misconceptions, not generic criticism.
- conciseModelAnswer must be a correct, beginner-friendly explanation.
- Give 7 or higher only when the explanation shows solid understanding.
- Do not use markdown fences around the JSON.`;

function normalizeFeynmanFeedback(value: unknown): FeynmanFeedback {
  if (!isRecord(value)) {
    throw new Error("The AI returned an invalid Feynman review.");
  }

  const score =
    typeof value.score === "number" && Number.isFinite(value.score)
      ? Math.min(10, Math.max(0, Math.round(value.score)))
      : null;
  const nailed = Array.isArray(value.nailed)
    ? value.nailed.filter(
        (item): item is string =>
          typeof item === "string" && item.trim().length > 0
      )
    : [];
  const missingOrWrong = Array.isArray(value.missingOrWrong)
    ? value.missingOrWrong.filter(
        (item): item is string =>
          typeof item === "string" && item.trim().length > 0
      )
    : [];
  const conciseModelAnswer =
    typeof value.conciseModelAnswer === "string"
      ? value.conciseModelAnswer.trim()
      : "";

  if (score === null || !conciseModelAnswer) {
    throw new Error("The AI returned an incomplete Feynman review.");
  }

  return { score, nailed, missingOrWrong, conciseModelAnswer };
}

export async function generateFeynmanFeedback(
  node: SkillNode,
  explanation: string
): Promise<FeynmanFeedback> {
  const trimmedExplanation = explanation.trim();
  if (!trimmedExplanation) {
    throw new Error("Write your explanation before submitting.");
  }

  const userText = [
    `Skill: ${node.title}`,
    `Summary: ${node.description || "No summary provided."}`,
    `User notes: ${
      stripNoteFormatting(node.notes).trim() || "No user notes."
    }`,
    `Learner explanation:\n${trimmedExplanation}`,
  ].join("\n\n");

  const parsed = await requestStructuredJson({
    systemPrompt: FEYNMAN_SYSTEM_PROMPT,
    userText,
    maxOutputTokens: 2048,
    temperature: 0.5,
  });

  return normalizeFeynmanFeedback(parsed);
}

// ---------------------------------------------------------------------------
// Phase recommendations
// ---------------------------------------------------------------------------
function normalizeSuggestedPhases(
  value: unknown,
  tree: SkillTree
): SkillChapter[] {
  if (!value || typeof value !== "object") return [];
  const record = value as Record<string, unknown>;
  const rawPhases = Array.isArray(record.phases)
    ? record.phases
    : Array.isArray(value)
      ? value
      : [];
  const validNodeIds = new Set(tree.nodes.map((node) => node.id));
  const assigned = new Set<string>();
  const chapters: SkillChapter[] = [];

  rawPhases.forEach((rawPhase, index) => {
    if (!rawPhase || typeof rawPhase !== "object" || Array.isArray(rawPhase)) {
      return;
    }
    const phase = rawPhase as Record<string, unknown>;
    const title = typeof phase.title === "string" ? phase.title.trim() : "";
    if (!title) return;

    const nodeIds = Array.isArray(phase.nodeIds)
      ? phase.nodeIds.filter(
          (id): id is string =>
            typeof id === "string" &&
            validNodeIds.has(id) &&
            !assigned.has(id)
        )
      : [];
    if (nodeIds.length === 0) return;
    for (const id of nodeIds) assigned.add(id);

    const colorToken =
      typeof phase.colorToken === "string" &&
      ALL_PHASE_COLOR_IDS.includes(phase.colorToken)
        ? phase.colorToken
        : PHASE_PALETTE_IDS[index % PHASE_PALETTE_IDS.length];

    chapters.push({
      id: `ai-phase-${index + 1}-${Date.now().toString(36)}`,
      title,
      colorToken,
      nodeIds,
    });
  });

  return chapters;
}

function recommendPhasesLocally(tree: SkillTree): SkillChapter[] {
  const nodeIds = new Set(tree.nodes.map((node) => node.id));
  const parents = new Map<string, string[]>();
  for (const node of tree.nodes) {
    parents.set(
      node.id,
      node.prerequisites.filter((id) => nodeIds.has(id))
    );
  }

  const depth = new Map<string, number>();
  const visiting = new Set<string>();
  const resolveDepth = (nodeId: string): number => {
    const known = depth.get(nodeId);
    if (known !== undefined) return known;
    if (visiting.has(nodeId)) return 0;
    visiting.add(nodeId);
    const value = (parents.get(nodeId) ?? []).reduce(
      (max, parentId) => Math.max(max, resolveDepth(parentId) + 1),
      0
    );
    visiting.delete(nodeId);
    depth.set(nodeId, value);
    return value;
  };
  for (const node of tree.nodes) resolveDepth(node.id);

  const byDepth = new Map<number, string[]>();
  for (const node of tree.nodes) {
    const level = depth.get(node.id) ?? 0;
    const group = byDepth.get(level) ?? [];
    group.push(node.id);
    byDepth.set(level, group);
  }

  const levels = [...byDepth.keys()].sort((a, b) => a - b);
  if (levels.length === 0) return [];
  const bucketSize = Math.max(1, Math.ceil(levels.length / 6));
  const chapters: SkillChapter[] = [];

  for (let index = 0; index < levels.length; index += bucketSize) {
    const bucketLevels = levels.slice(index, index + bucketSize);
    const members = bucketLevels.flatMap((level) => byDepth.get(level) ?? []);
    if (members.length === 0) continue;
    const chapterIndex = chapters.length;
    chapters.push({
      id: `local-phase-${chapterIndex + 1}`,
      title: `Phase ${chapterIndex + 1}`,
      colorToken: PHASE_PALETTE_IDS[chapterIndex % PHASE_PALETTE_IDS.length],
      nodeIds: members,
    });
  }

  return chapters;
}

export async function generateRecommendedPhases(
  tree: SkillTree
): Promise<{ chapters: SkillChapter[]; usedAi: boolean }> {
  const skills = tree.nodes.map((node) => ({
    id: node.id,
    title: node.title,
    description: node.description,
    prerequisites: node.prerequisites,
  }));

  try {
    const response = await requestStructuredJson({
      systemPrompt:
        "You are a curriculum designer. Group the provided skills into 3-7 ordered learning phases. Respect prerequisites: a phase may only contain a skill after its prerequisites appear in an earlier or the same phase. Return JSON only: {\"phases\":[{\"title\":\"Phase 1: Foundations\",\"nodeIds\":[\"skill-id\"],\"colorToken\":\"amber\"}]}. Use only nodeIds from the input. Available colorToken values: " +
        ALL_PHASE_COLOR_IDS.join(", ") +
        ". Choose only the colors that genuinely help distinguish the phases; do not use every color just because it exists.",
      userText: JSON.stringify({ treeTitle: tree.title, skills }),
      temperature: 0.4,
      maxOutputTokens: 2048,
    });
    const chapters = normalizeSuggestedPhases(response, tree);
    if (chapters.length === 0) throw new Error("No phases returned.");
    return { chapters, usedAi: true };
  } catch {
    return { chapters: recommendPhasesLocally(tree), usedAi: false };
  }
}
