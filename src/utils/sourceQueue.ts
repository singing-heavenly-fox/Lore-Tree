// Unified multi-file & YouTube queue helpers for GenerateModal
// (PDF, DOCX, MD, TXT, YouTube Videos, and YouTube Playlists).
import type { ExtractedSourceDoc } from "./docExtractor";
import type { AIProviderId } from "./providers";
import { formatRangeTimestamp } from "./videoPreviewHelpers";
import {
  parseChaptersFromDescription,
  type ExtractedYoutubeSource,
} from "./youtubeExtractor";

export interface AttachedSourceItem {
  id: string;
  file: File;
  document: ExtractedSourceDoc;
  selectedPages: Set<number>;
}

export interface AttachedYouTubeItem {
  id: string;
  kind: "youtube";
  sourceUrl: string;
  youtube: ExtractedYoutubeSource;
  /** For video items with chapters: selected chapter startSec markers. */
  selectedChapterStarts: Set<number>;
  /** Start/end window in seconds for video scoping (0..totalDurationSec). */
  startTimeSec: number;
  endTimeSec: number;
  /** Optional user-pasted chapters or transcript (zero-key helper). */
  manualNotes: string;
}

export type UnifiedQueueItem = AttachedSourceItem | AttachedYouTubeItem;

export function isYouTubeQueueItem(
  item: UnifiedQueueItem
): item is AttachedYouTubeItem {
  return "kind" in item && item.kind === "youtube";
}

export function formatWatchDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;

  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  if (minutes > 0) {
    return seconds > 0 && minutes < 10 ? `${minutes}m ${seconds}s` : `${minutes}m`;
  }
  return seconds > 0 ? `${seconds}s` : "0m";
}

export function createAttachedYouTubeItem(
  id: string,
  sourceUrl: string,
  youtube: ExtractedYoutubeSource
): AttachedYouTubeItem {
  const safeChapters = youtube.chapters ?? [];
  return {
    id,
    kind: "youtube",
    sourceUrl,
    youtube,
    selectedChapterStarts: new Set(safeChapters.map((ch) => ch.startSec)),
    startTimeSec: 0,
    endTimeSec: Math.max(0, youtube.totalDurationSec),
    manualNotes: "",
  };
}

export function getSelectedPagesSorted(item: AttachedSourceItem): number[] {
  return Array.from(item.selectedPages).sort((a, b) => a - b);
}

/** Selected chapters for a YouTube video item (sorted chronologically). */
export function getSelectedYouTubeChapters(item: AttachedYouTubeItem) {
  const { youtube, selectedChapterStarts, startTimeSec, endTimeSec, manualNotes } =
    item;
  if (youtube.kind !== "video") return [];

  const baseChapters = youtube.chapters ?? [];
  const parsedManual =
    baseChapters.length === 0 && manualNotes.trim()
      ? parseChaptersFromDescription(manualNotes, youtube.totalDurationSec)
      : [];
  const sourceChapters =
    baseChapters.length > 0 ? baseChapters : parsedManual;

  const hasEndCap = endTimeSec > startTimeSec && endTimeSec > 0;
  return sourceChapters.filter((ch) => {
    if (baseChapters.length > 0 && !selectedChapterStarts.has(ch.startSec)) {
      return false;
    }
    if (ch.startSec < startTimeSec) return false;
    if (hasEndCap && ch.startSec > endTimeSec) return false;
    return true;
  });
}

/** Effective selected watch seconds for an attached YouTube item. */
export function getYouTubeSelectedWatchSeconds(
  item: AttachedYouTubeItem
): number {
  const { youtube, startTimeSec, endTimeSec } = item;
  if (youtube.kind === "playlist") {
    return (youtube.videos ?? [])
      .filter((v) => v.selected)
      .reduce((sum, v) => sum + Math.max(0, v.durationSec), 0);
  }

  if (youtube.chapters.length > 0) {
    const selected = getSelectedYouTubeChapters(item);
    if (selected.length === 0) return 0;
    const sum = selected.reduce(
      (acc, ch) => acc + Math.max(0, ch.endSec - ch.startSec),
      0
    );
    if (sum > 0) return sum;
  }

  if (youtube.totalDurationSec > 0) {
    const effectiveEnd =
      endTimeSec > startTimeSec
        ? Math.min(endTimeSec, youtube.totalDurationSec)
        : youtube.totalDurationSec;
    return Math.max(0, effectiveEnd - Math.max(0, startTimeSec));
  }

  return 0;
}

export function getQueueItemDisplayName(item: UnifiedQueueItem): string {
  if (!isYouTubeQueueItem(item)) return item.file.name;
  const label = item.youtube.kind === "playlist" ? "Playlist" : "YouTube";
  return `${label}: ${item.youtube.title}`;
}

export function formatYouTubeItemScopedText(
  item: AttachedYouTubeItem
): string {
  const { youtube, manualNotes } = item;
  if (youtube.kind === "playlist") {
    const selectedVideos = (youtube.videos ?? []).filter((v) => v.selected);
    const header = [
      `YouTube Playlist: ${youtube.title}`,
      `Channel: ${youtube.channelName}`,
      `URL: https://www.youtube.com/playlist?list=${youtube.id}`,
    ];
    if (selectedVideos.length > 0) {
      const lines = selectedVideos.map(
        (v, idx) =>
          `${idx + 1}. ${v.title}${v.durationSec > 0 ? ` [00:00–${formatRangeTimestamp(v.durationSec)}]` : ""} | videoId=${v.videoId} | videoUrl=https://www.youtube.com/watch?v=${v.videoId} | durationSeconds=${v.durationSec}`
      );
      return `${header.join("\n")}\nSelected Videos (${selectedVideos.length}):\n${lines.join("\n")}`;
    }
    return header.join("\n");
  }

  const videoUrl = `https://www.youtube.com/watch?v=${youtube.id}`;
  const selectedChapters = getSelectedYouTubeChapters(item);
  const parts = [
    `YouTube Video: ${youtube.title}`,
    `videoId: ${youtube.id}`,
    `Channel: ${youtube.channelName}`,
    `URL: ${videoUrl}`,
  ];
  if (item.startTimeSec > 0 || (item.endTimeSec > 0 && item.endTimeSec < youtube.totalDurationSec)) {
    const effectiveEnd =
      item.endTimeSec > 0 ? item.endTimeSec : youtube.totalDurationSec;
    parts.push(
      `Time Scope: ${formatRangeTimestamp(item.startTimeSec)}–${formatRangeTimestamp(effectiveEnd)}`
    );
  }
  if (selectedChapters.length > 0) {
    parts.push(
      `Study Chapters:\n${selectedChapters
        .map((ch) => {
          const end = Math.max(ch.startSec, ch.endSec);
          return `[${formatRangeTimestamp(ch.startSec)}–${formatRangeTimestamp(end)}] ${ch.title} (videoId=${youtube.id}, startSec=${ch.startSec}, endSec=${end}, url=${videoUrl}&t=${ch.startSec})`;
        })
        .join("\n")}`
    );
  }
  const transcriptOrNotes = manualNotes.trim() || youtube.transcriptText?.trim() || "";
  if (transcriptOrNotes) {
    parts.push(`Notes / Transcript:\n${transcriptOrNotes}`);
  } else if (youtube.description?.trim() && selectedChapters.length === 0) {
    parts.push(`Description:\n${youtube.description.trim().slice(0, 1800)}`);
  }

  return parts.join("\n\n");
}

export function getItemScopedText(item: UnifiedQueueItem): string {
  if (isYouTubeQueueItem(item)) {
    return formatYouTubeItemScopedText(item);
  }
  if (item.document.kind !== "pdf") {
    return item.document.markdown.trim();
  }
  const parts: string[] = [];
  for (const page of item.document.pages) {
    if (!item.selectedPages.has(page.pageNumber)) continue;
    const text = page.text.trim();
    if (!text) continue;
    parts.push(`--- Page ${page.pageNumber} ---\n${text}`);
  }
  return parts.join("\n\n");
}

export function getItemEstimatedTokens(item: UnifiedQueueItem): number {
  const scoped = getItemScopedText(item);
  return scoped ? Math.ceil(scoped.length / 4) : 0;
}

export function formatPageRangeLabel(pages: number[]): string {
  if (pages.length === 0) return "none";
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  const ranges: string[] = [];
  let start = sorted[0];
  let end = sorted[0];

  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i] === end + 1) {
      end = sorted[i];
    } else {
      ranges.push(start === end ? `${start}` : `${start}-${end}`);
      start = sorted[i];
      end = sorted[i];
    }
  }
  ranges.push(start === end ? `${start}` : `${start}-${end}`);
  return ranges.join(", ");
}

export function buildCombinedSourceText(items: UnifiedQueueItem[]): string {
  if (items.length === 0) return "";
  if (items.length === 1 && !isYouTubeQueueItem(items[0])) {
    return getItemScopedText(items[0]);
  }
  const sections: string[] = [];
  let videoCounter = 0;
  let playlistCounter = 0;

  items.forEach((item, index) => {
    const text = getItemScopedText(item);
    if (!text) return;
    if (isYouTubeQueueItem(item)) {
      if (item.youtube.kind === "playlist") {
        playlistCounter += 1;
        sections.push(
          `=== PLAYLIST ${playlistCounter}: ${item.youtube.title} ===\n${text}`
        );
      } else {
        videoCounter += 1;
        const endSec =
          item.endTimeSec > 0
            ? item.endTimeSec
            : item.youtube.totalDurationSec;
        const rangeLabel =
          endSec > 0 || item.startTimeSec > 0
            ? ` (${formatRangeTimestamp(item.startTimeSec)}–${formatRangeTimestamp(Math.max(item.startTimeSec, endSec))})`
            : "";
        sections.push(
          `=== VIDEO ${videoCounter}: ${item.youtube.title}${rangeLabel} ===\n${text}`
        );
      }
      return;
    }
    const scopeSuffix =
      item.document.kind === "pdf"
        ? ` (Pages ${formatPageRangeLabel(getSelectedPagesSorted(item))})`
        : "";
    sections.push(
      `=== SOURCE ${index + 1}: ${item.file.name}${scopeSuffix} ===\n${text}`
    );
  });
  return sections.join("\n\n");
}

export function moveAttachedItem<T extends { id: string }>(
  items: T[],
  index: number,
  direction: "up" | "down"
): T[] {
  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (
    index < 0 ||
    index >= items.length ||
    targetIndex < 0 ||
    targetIndex >= items.length
  ) {
    return items;
  }
  const next = [...items];
  const [moved] = next.splice(index, 1);
  next.splice(targetIndex, 0, moved);
  return next;
}

export function removeAttachedItem<T extends { id: string }>(
  items: T[],
  id: string
): T[] {
  return items.filter((item) => item.id !== id);
}

export interface CombinedQueueSummary {
  fileCount: number;
  pdfCount: number;
  docCount: number;
  youtubeCount: number;
  totalUnitsCount: number;
  unitLabel: "pages" | "sections" | "items";
  totalEstimatedTokens: number;
  totalPdfBytes: number;
  selectedWatchSeconds: number;
  selectedYouTubeUnits: number;
}

export function computeCombinedQueueSummary(
  items: UnifiedQueueItem[]
): CombinedQueueSummary {
  let pdfCount = 0;
  let docCount = 0;
  let youtubeCount = 0;
  let totalUnitsCount = 0;
  let totalEstimatedTokens = 0;
  let totalPdfBytes = 0;
  let selectedWatchSeconds = 0;
  let selectedYouTubeUnits = 0;

  for (const item of items) {
    if (isYouTubeQueueItem(item)) {
      youtubeCount += 1;
      selectedWatchSeconds += getYouTubeSelectedWatchSeconds(item);
      if (item.youtube.kind === "playlist") {
        const count = (item.youtube.videos ?? []).filter((v) => v.selected).length;
        selectedYouTubeUnits += Math.max(1, count);
      } else {
        const chCount = getSelectedYouTubeChapters(item).length;
        selectedYouTubeUnits += chCount > 0 ? chCount : 1;
      }
    } else {
      docCount += 1;
      if (item.document.kind === "pdf") {
        pdfCount += 1;
        totalUnitsCount += item.selectedPages.size;
        totalPdfBytes += item.file.size;
      } else {
        totalUnitsCount += item.document.pageCount;
      }
    }
    totalEstimatedTokens += getItemEstimatedTokens(item);
  }

  const unitLabel: CombinedQueueSummary["unitLabel"] =
    pdfCount > 0 ? "pages" : docCount > 0 ? "sections" : "items";

  return {
    fileCount: items.length,
    pdfCount,
    docCount,
    youtubeCount,
    totalUnitsCount:
      docCount > 0 ? totalUnitsCount : selectedYouTubeUnits,
    unitLabel,
    totalEstimatedTokens,
    totalPdfBytes,
    selectedWatchSeconds,
    selectedYouTubeUnits,
  };
}

/**
 * Dynamic Min–Max recommendation combining attached document units + selected
 * YouTube videos, chapters, and watch duration.
 */
export function recommendSkillRangeForUnifiedQueue(
  items: UnifiedQueueItem[]
): { min: number; max: number } | null {
  if (items.length === 0) return null;
  const summary = computeCombinedQueueSummary(items);

  let docPagesOrSections = 0;
  let ytSkillEstimateMin = 0;
  let ytSkillEstimateMax = 0;

  for (const item of items) {
    if (!isYouTubeQueueItem(item)) {
      docPagesOrSections +=
        item.document.kind === "pdf"
          ? item.selectedPages.size
          : item.document.pageCount;
      continue;
    }

    if (item.youtube.kind === "playlist") {
      const selectedCount = (item.youtube.videos ?? []).filter(
        (v) => v.selected
      ).length;
      const watchMin = getYouTubeSelectedWatchSeconds(item) / 60;
      const base =
        selectedCount > 0
          ? Math.max(selectedCount, Math.round(watchMin / 15))
          : 15;
      ytSkillEstimateMin += Math.max(6, Math.round(base * 0.9));
      ytSkillEstimateMax += Math.max(12, Math.round(base * 1.4));
    } else {
      const chapters = getSelectedYouTubeChapters(item);
      const watchMin = getYouTubeSelectedWatchSeconds(item) / 60;
      if (chapters.length > 0) {
        ytSkillEstimateMin += Math.max(5, Math.round(chapters.length * 0.85));
        ytSkillEstimateMax += Math.max(10, Math.round(chapters.length * 1.4));
      } else if (watchMin > 0) {
        const est = Math.max(6, Math.round(watchMin / 6));
        ytSkillEstimateMin += est;
        ytSkillEstimateMax += Math.round(est * 1.6);
      } else {
        ytSkillEstimateMin += 10;
        ytSkillEstimateMax += 20;
      }
    }
  }

  let docMin = 0;
  let docMax = 0;
  if (docPagesOrSections > 0) {
    docMin =
      Math.round((docPagesOrSections * 1.2 + Math.max(0, summary.docCount - 1) * 5) / 5) * 5;
    docMax =
      Math.round((docPagesOrSections * 2.2 + Math.max(0, summary.docCount - 1) * 10) / 5) * 5;
  }

  const combinedMin = Math.min(300, Math.max(5, Math.round((docMin + ytSkillEstimateMin) / 5) * 5 || 10));
  const combinedMax = Math.min(
    350,
    Math.max(combinedMin + 10, Math.round((docMax + ytSkillEstimateMax) / 5) * 5 || combinedMin + 15)
  );
  return { min: combinedMin, max: combinedMax };
}

export function getProviderLimitWarning(
  summary: CombinedQueueSummary,
  providerId: AIProviderId,
  isVisionMode: boolean
): string | null {
  if (
    isVisionMode &&
    providerId === "gemini" &&
    summary.totalPdfBytes > 18 * 1024 * 1024
  ) {
    return "Combined PDFs exceed Gemini's 18 MB inline limit. Switch to Smart Text or narrow page ranges.";
  }

  const threshold =
    providerId === "groq"
      ? 16_000
      : providerId === "gemini"
        ? 100_000
        : 60_000;

  if (summary.totalEstimatedTokens > threshold) {
    return `Combined size (~${summary.totalEstimatedTokens.toLocaleString()} tokens) approaches ${providerId.toUpperCase()} limits. Smart Text will summarize in chunks, or narrow your scope.`;
  }

  return null;
}
