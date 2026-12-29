// Modal for building a new tree from syllabus text, a YouTube URL, or
// attached documents (.pdf, .docx, .md, .txt).
//
// When files are attached, the SOURCE MATERIAL textarea becomes an optional
// "Custom Focus / Instructions" field and extracted text stays out of it.
// Attached sources are ordered in curriculum progression order, scoped by page
// range (for PDFs), and fed to the AI through `effectiveSource`.
import {
  Suspense,
  lazy,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookmarkPlus,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Eye,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  Video,
  X,
  Zap,
} from "lucide-react";
import type { SkillTree } from "../types/tree";
import AttachedYouTubeCard from "./AttachedYouTubeCard";
import BlueprintReviewPanel from "./BlueprintReviewPanel";
import { copyTextToClipboard } from "../utils/clipboard";
import {
  buildAiPrompt,
  estimateCompressedPlaylistTokens,
  expandBlueprintSkills,
  fetchProviderModels,
  findYouTubeUrl,
  generateSkillTreeFromText,
  GenerationPausedError,
  getCleanYouTubeUrl,
  isOnlyYouTubeUrl,
  loadYouTubeApiKey,
  resumeGenerationFromCheckpoint,
  saveYouTubeApiKey,
  testProviderConnection,
  type ConnectionTestResult,
  type GenerationStats,
  type PdfProcessingMode,
  type PdfDocumentType,
  type ScopedYouTubeGenerationInput,
  type VideoMetadataSource,
} from "../utils/aiGenerator";
import {
  applyLocalPhaseOutlineToCheckpoint,
  buildPartialBlueprintFromCheckpoint,
  clearGenerationCheckpoint,
  getFirstIncompletePhaseIndex,
  loadGenerationCheckpoint,
  summarizeCheckpointStatus,
  type GenerationCheckpoint,
} from "../utils/generationCheckpoint";
import {
  buildLocalMultiSourceTree,
  buildLocalOutlineTree,
  buildLocalPlaylistTree,
  buildLocalVideoChaptersTree,
} from "../utils/localTreeBuilder";
import {
  OUTLINE_SYNTAX_EXAMPLE,
  STARTER_TEMPLATES,
  buildStarterTemplateTree,
  type StarterTemplateMeta,
} from "../utils/starterTemplates";
import { MAX_TREE_NODES } from "../utils/tree";
import { loadAIConfig, saveAIConfig } from "../utils/storage";
import { storePdfBlob } from "../utils/pdfBlobStore";
import { createManagedBlobRegistry } from "../utils/pdfPreviewHelpers";
import {
  buildCombinedSourceText,
  computeCombinedQueueSummary,
  createAttachedYouTubeItem,
  formatWatchDuration,
  getItemEstimatedTokens,
  getProviderLimitWarning,
  getQueueItemDisplayName,
  getSelectedPagesSorted,
  getSelectedYouTubeChapters,
  isYouTubeQueueItem,
  moveAttachedItem,
  recommendSkillRangeForUnifiedQueue,
  removeAttachedItem,
  type AttachedSourceItem,
  type AttachedYouTubeItem,
  type UnifiedQueueItem,
} from "../utils/sourceQueue";
import type { SourceDocKind } from "../utils/docExtractor";
import {
  AI_PROVIDER_GROUPS,
  AI_PROVIDER_ORDER,
  AI_PROVIDER_PRESETS,
  type AIConfig,
  type AIProviderId,
  type AIProviderSettings,
  isProviderConfigured,
  providerSupportsMultimodal,
} from "../utils/providers";
import {
  assignDistinctPhaseColors,
  breakLinearChainsIntoParallelBranches,
  cycleChapterColorToken,
  evaluateGenerationGuardrail,
  keepOnlySelectedChapterPages,
  removeBlueprintNode,
  renameBlueprintTree,
} from "../utils/blueprintHelpers";
import {
  BUILT_IN_INSTRUCTION_CHIPS,
  DEFAULT_MAX_SKILLS,
  DEFAULT_MIN_SKILLS,
  MAX_SKILL_COUNT_LIMIT,
  MIN_SKILL_COUNT_LIMIT,
  SKILL_GRANULARITY_PRESETS,
  addCustomInstructionPreset,
  clampSkillRange,
  derivePresetLabel,
  isInstructionSnippetActive,
  loadGeneratorPrefs,
  removeCustomInstructionPreset,
  saveGeneratorRangePrefs,
  toggleInstructionSnippet,
  type GeneratorPrefs,
} from "../utils/generatorPrefs";
import {
  isOnlyYouTubePlaylistUrl,
  parseYouTubePlaylistUrl,
} from "../utils/youtube";
import {
  DEFAULT_MAX_PLAYLIST_VIDEOS,
  extractYouTubeSource,
  parseYouTubeSourceUrl,
  type ParsedYouTubeSourceUrl,
} from "../utils/youtubeExtractor";

const PdfPreviewModal = lazy(() => import("./PdfPreviewModal"));
const VideoPreviewModal = lazy(() => import("./VideoPreviewModal"));

const ACCEPTED_FILE_EXTENSIONS = ".pdf,.docx,.md,.txt";
const ACCEPTED_FILE_TYPES =
  ".pdf,.docx,.md,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/markdown,text/plain";

interface GenerateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onTreeGenerated: (tree: SkillTree, stats?: GenerationStats) => void;
}

type QualityBadgeTone = "success" | "warning";

export default function GenerateModal({
  isOpen,
  onClose,
  onTreeGenerated,
}: GenerateModalProps) {
  const [sourceText, setSourceText] = useState("");
  const [extractBusy, setExtractBusy] = useState(false);
  const [extractProgress, setExtractProgress] = useState({
    fileName: "",
    current: 0,
    total: 0,
  });
  const [attachedSources, setAttachedSources] = useState<UnifiedQueueItem[]>(
    [],
  );
  const [pdfModeChoice, setPdfModeChoice] =
    useState<PdfProcessingMode | null>(null);
  const [documentType, setDocumentType] = useState<PdfDocumentType>(
    "concept-roadmap",
  );
  const [previewItemId, setPreviewItemId] = useState<string | null>(null);
  const [previewYouTubeId, setPreviewYouTubeId] = useState<string | null>(null);
  const [activeSourceTab, setActiveSourceTab] = useState<
    "files" | "youtube" | "text" | "templates"
  >("files");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [youtubeUrlDraft, setYoutubeUrlDraft] = useState("");
  const [youtubeAddBusy, setYoutubeAddBusy] = useState(false);
  const [youtubeFetchStatus, setYoutubeFetchStatus] = useState("");
  const [maxPlaylistVideos, setMaxPlaylistVideos] = useState<number>(
    DEFAULT_MAX_PLAYLIST_VIDEOS,
  );
  const [playlistMode, setPlaylistMode] = useState<
    "concept-roadmap" | "every-video"
  >("concept-roadmap");
  const youtubeAbortRef = useRef<AbortController | null>(null);
  const [pendingCombinedYouTube, setPendingCombinedYouTube] =
    useState<ParsedYouTubeSourceUrl | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [savedConfig, setSavedConfig] = useState<AIConfig>(() =>
    loadAIConfig(),
  );
  const [providerDraft, setProviderDraft] = useState<AIProviderId>(
    savedConfig.activeProvider,
  );
  const [providerDrafts, setProviderDrafts] = useState<
    Record<AIProviderId, AIProviderSettings>
  >(savedConfig.providers);
  const [fallbackProviderDraft, setFallbackProviderDraft] = useState<
    AIProviderId | ""
  >(savedConfig.fallbackProvider ?? "");
  const [fallbackModelDraft, setFallbackModelDraft] = useState<string>(
    savedConfig.fallbackModel ?? "",
  );
  const [youtubeApiKeyDraft, setYoutubeApiKeyDraft] = useState(() =>
    loadYouTubeApiKey(),
  );
  const [savedCheckpoint, setSavedCheckpoint] =
    useState<GenerationCheckpoint | null>(null);
  const [switchProviderId, setSwitchProviderId] = useState<AIProviderId>(() => {
    const alternate = AI_PROVIDER_ORDER.find(
      (id) =>
        id !== savedConfig.activeProvider &&
        isProviderConfigured(id, savedConfig.providers[id]),
    );
    return alternate ?? savedConfig.activeProvider;
  });
  const [switchModelDraft, setSwitchModelDraft] = useState<string>("");
  const [providerMenuOpen, setProviderMenuOpen] = useState(false);
  const [baseUrlOpen, setBaseUrlOpen] = useState(false);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [fetchedModels, setFetchedModels] = useState<string[]>([]);
  const [fetchModelsError, setFetchModelsError] = useState("");
  const [modelFilterDraft, setModelFilterDraft] = useState("");
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionTestResult, setConnectionTestResult] =
    useState<ConnectionTestResult | null>(null);
  const providerMenuRef = useRef<HTMLDivElement>(null);
  const genAbortRef = useRef<AbortController | null>(null);
  const pauseRequestedRef = useRef(false);
  const [generatorPrefs, setGeneratorPrefs] = useState<GeneratorPrefs>(() =>
    loadGeneratorPrefs(),
  );
  const [minSkills, setMinSkills] = useState<number>(
    () => loadGeneratorPrefs().minSkills ?? DEFAULT_MIN_SKILLS,
  );
  const [maxSkills, setMaxSkills] = useState<number>(
    () => loadGeneratorPrefs().maxSkills ?? DEFAULT_MAX_SKILLS,
  );
  const [autoExpandMin, setAutoExpandMin] = useState<boolean>(
    () => loadGeneratorPrefs().autoExpandMin ?? true,
  );
  const [fastLocalOutline, setFastLocalOutline] = useState<boolean>(
    () => loadGeneratorPrefs().fastLocalOutline ?? false,
  );
  const [autoMode, setAutoMode] = useState<"off" | "auto">("off");
  const [youtubeImportChoice, setYoutubeImportChoice] = useState<
    "playlist" | "video"
  >("playlist");
  const [sourceNotice, setSourceNotice] = useState("");
  const [playlistInfo, setPlaylistInfo] = useState<{
    source: string;
    count: number;
    truncatedAt15: boolean;
    debugErrors: string[];
  } | null>(null);
  const [rssDebugOpen, setRssDebugOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [expandingBlueprint, setExpandingBlueprint] = useState(false);
  const [blueprintDraft, setBlueprintDraft] = useState<{
    tree: SkillTree;
    originalTitle: string;
    stats?: GenerationStats;
  } | null>(null);
  const [presetSaveOpen, setPresetSaveOpen] = useState(false);
  const [presetLabelDraft, setPresetLabelDraft] = useState("");
  const [guardrailHint, setGuardrailHint] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const nextItemCounterRef = useRef(0);

  const draftPreset = AI_PROVIDER_PRESETS[providerDraft];
  const draftSettings = providerDrafts[providerDraft];
  const activePreset = AI_PROVIDER_PRESETS[savedConfig.activeProvider];
  const activeSettings = savedConfig.providers[savedConfig.activeProvider];
  const activeModel =
    activeSettings.model.trim() || activePreset.defaultModel || "not set";
  const activeApiKey = activeSettings.apiKey.trim();
  const parsedYouTubeSource = useMemo(
    () => parseYouTubeSourceUrl(sourceText),
    [sourceText],
  );
  const rawDetectedPlaylist = parseYouTubePlaylistUrl(sourceText);
  const treatAmbiguousAsVideo =
    Boolean(parsedYouTubeSource?.isAmbiguous) &&
    youtubeImportChoice === "video";
  const detectedPlaylist = treatAmbiguousAsVideo ? null : rawDetectedPlaylist;
  const detectedYouTubeUrl = detectedPlaylist
    ? null
    : parsedYouTubeSource?.singleVideoUrl ?? getCleanYouTubeUrl(sourceText);

  const docItems = useMemo(
    () =>
      attachedSources.filter(
        (item): item is AttachedSourceItem => !isYouTubeQueueItem(item),
      ),
    [attachedSources],
  );
  const youtubeItems = useMemo(
    () => attachedSources.filter(isYouTubeQueueItem),
    [attachedSources],
  );
  const hasAttachedSources = attachedSources.length > 0;
  const hasAttachedFiles = docItems.length > 0;
  const hasAttachedYouTube = youtubeItems.length > 0;
  const attachedPlaylistItem = useMemo(
    () => youtubeItems.find((item) => item.youtube.kind === "playlist") ?? null,
    [youtubeItems],
  );
  const hasPlaylistSource =
    Boolean(attachedPlaylistItem) ||
    (!hasAttachedSources && Boolean(detectedPlaylist));
  const singleAttachedYouTube =
    attachedSources.length === 1 && youtubeItems.length === 1
      ? youtubeItems[0]
      : null;

  const showAutoOption =
    (!hasAttachedSources && Boolean(detectedPlaylist || detectedYouTubeUrl)) ||
    Boolean(singleAttachedYouTube);
  const isAutoSelected =
    (showAutoOption && autoMode === "auto") ||
    (hasPlaylistSource && playlistMode === "every-video");

  const activeProviderId = savedConfig.activeProvider;
  const pdfItems = docItems.filter((item) => item.document.kind === "pdf");
  const hasPdfFiles = pdfItems.length > 0;
  const providerSupportsVision = providerSupportsMultimodal(activeProviderId);
  const anyPdfAutoVision =
    pdfItems.some(
      (item) =>
        item.document.quality === "math-heavy" ||
        item.document.quality === "scanned-low-text",
    ) && providerSupportsVision;

  const effectivePdfMode: PdfProcessingMode =
    pdfModeChoice ?? (anyPdfAutoVision ? "vision-native-pdf" : "smart-text");

  useEffect(() => {
    if (!providerMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        providerMenuRef.current &&
        !providerMenuRef.current.contains(event.target as Node)
      ) {
        setProviderMenuOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setProviderMenuOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKey);
    };
  }, [providerMenuOpen]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    void loadGenerationCheckpoint().then((cp) => {
      if (!cancelled) {
        setSavedCheckpoint(cp);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const queueSummary = useMemo(
    () => computeCombinedQueueSummary(attachedSources),
    [attachedSources],
  );
  const compressedPlaylistStats = useMemo(() => {
    const selectedVideos = youtubeItems
      .filter((item) => item.youtube.kind === "playlist")
      .flatMap((item) =>
        (item.youtube.videos ?? [])
          .filter((v) => v.selected)
          .map((v, idx) => ({
            index: idx + 1,
            title: v.title,
            durationSec: v.durationSec,
          })),
      );
    if (selectedVideos.length <= 30) return null;
    const rawTokens = youtubeItems
      .filter((item) => item.youtube.kind === "playlist")
      .reduce((sum, item) => sum + getItemEstimatedTokens(item), 0);
    const compressedTokens = estimateCompressedPlaylistTokens(selectedVideos);
    return {
      videoCount: selectedVideos.length,
      rawTokens,
      compressedTokens,
    };
  }, [youtubeItems]);
  const providerLimitWarning = hasAttachedSources
    ? getProviderLimitWarning(
        queueSummary,
        activeProviderId,
        hasPdfFiles && effectivePdfMode === "vision-native-pdf",
      )
    : null;

  const combinedSourceText = useMemo(
    () => buildCombinedSourceText(attachedSources),
    [attachedSources],
  );

  const generationGuardrail = useMemo(
    () =>
      hasAttachedSources
        ? evaluateGenerationGuardrail(
            combinedSourceText.length,
            queueSummary,
            activeProviderId,
            hasPdfFiles && effectivePdfMode === "vision-native-pdf",
          )
        : {
            isLargeUpload: false,
            usesTwoPassChunking: false,
            geminiInlineFallback: false,
            message: "",
          },
    [
      activeProviderId,
      combinedSourceText.length,
      effectivePdfMode,
      hasAttachedSources,
      hasPdfFiles,
      queueSummary,
    ],
  );

  const resolvedTextSource = useMemo(() => {
    if (
      !hasAttachedSources &&
      parsedYouTubeSource?.isAmbiguous &&
      youtubeImportChoice === "video" &&
      parsedYouTubeSource.singleVideoUrl
    ) {
      return sourceText.replace(
        /(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com)\/[^\s<>"'`]+/i,
        parsedYouTubeSource.singleVideoUrl,
      );
    }
    return sourceText;
  }, [hasAttachedSources, parsedYouTubeSource, sourceText, youtubeImportChoice]);

  const effectiveSource = hasAttachedSources
    ? [sourceText.trim(), combinedSourceText].filter(Boolean).join("\n\n")
    : resolvedTextSource;

  const newTabBlobRegistryRef = useRef(createManagedBlobRegistry());

  const revokeNewTabBlobUrl = () => {
    newTabBlobRegistryRef.current.revoke();
  };

  useEffect(() => {
    const registry = newTabBlobRegistryRef.current;
    return () => {
      registry.revoke();
    };
  }, [docItems.length]);

  const handleOpenFileInNewTab = (item: AttachedSourceItem) => {
    const url = newTabBlobRegistryRef.current.create(item.file, 60_000);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    anchor.click();
  };

  const updateSourceText = (nextText: string) => {
    const nextPlaylist = parseYouTubePlaylistUrl(nextText);
    const nextVideo = nextPlaylist ? null : getCleanYouTubeUrl(nextText);

    if (
      nextPlaylist &&
      (!detectedPlaylist ||
        detectedPlaylist.playlistId !== nextPlaylist.playlistId)
    ) {
      setAutoMode("auto");
    } else if (!nextPlaylist && (detectedPlaylist || !nextVideo)) {
      setAutoMode("off");
    }

    setSourceText(nextText);
  };

  const setItemPageRange = (itemId: string, from: number, to: number) => {
    setAttachedSources((prev) =>
      prev.map((item) => {
        if (item.id !== itemId || isYouTubeQueueItem(item)) return item;
        const total = item.document.pageCount;
        const f = Math.max(1, Math.min(from, total));
        const t = Math.max(f, Math.min(to, total));
        const pages = new Set<number>();
        for (let p = f; p <= t; p += 1) pages.add(p);
        return { ...item, selectedPages: pages };
      }),
    );
  };

  const toggleItemPage = (itemId: string, pageNumber: number) => {
    setAttachedSources((prev) =>
      prev.map((item) => {
        if (item.id !== itemId || isYouTubeQueueItem(item)) return item;
        const next = new Set(item.selectedPages);
        if (next.has(pageNumber)) next.delete(pageNumber);
        else next.add(pageNumber);
        return { ...item, selectedPages: next };
      }),
    );
  };

  const updateYouTubeItem = (
    itemId: string,
    updater: (item: AttachedYouTubeItem) => AttachedYouTubeItem,
  ) => {
    setAttachedSources((prev) =>
      prev.map((item) =>
        item.id === itemId && isYouTubeQueueItem(item) ? updater(item) : item,
      ),
    );
  };

  const handleToggleYouTubeChapter = (itemId: string, startSec: number) => {
    updateYouTubeItem(itemId, (yt) => {
      const next = new Set(yt.selectedChapterStarts);
      if (next.has(startSec)) next.delete(startSec);
      else next.add(startSec);
      return { ...yt, selectedChapterStarts: next };
    });
  };

  const handleSelectAllYouTubeChapters = (itemId: string) => {
    updateYouTubeItem(itemId, (yt) => ({
      ...yt,
      selectedChapterStarts: new Set(
        yt.youtube.chapters.map((ch) => ch.startSec),
      ),
      startTimeSec: 0,
      endTimeSec: Math.max(0, yt.youtube.totalDurationSec),
    }));
  };

  const handleClearYouTubeChapters = (itemId: string) => {
    updateYouTubeItem(itemId, (yt) => ({
      ...yt,
      selectedChapterStarts: new Set(),
    }));
  };

  const handleSetYouTubeTimeRange = (
    itemId: string,
    startSec: number,
    endSec: number,
  ) => {
    updateYouTubeItem(itemId, (yt) => ({
      ...yt,
      startTimeSec: Math.max(0, Math.floor(startSec)),
      endTimeSec: Math.max(0, Math.floor(endSec)),
    }));
  };

  const handleTogglePlaylistVideo = (itemId: string, videoId: string) => {
    updateYouTubeItem(itemId, (yt) => ({
      ...yt,
      youtube: {
        ...yt.youtube,
        videos: (yt.youtube.videos ?? []).map((v) =>
          v.videoId === videoId ? { ...v, selected: !v.selected } : v,
        ),
      },
    }));
  };

  const handleSelectAllPlaylistVideos = (itemId: string) => {
    updateYouTubeItem(itemId, (yt) => ({
      ...yt,
      youtube: {
        ...yt.youtube,
        videos: (yt.youtube.videos ?? []).map((v) => ({
          ...v,
          selected: true,
        })),
      },
    }));
  };

  const handleClearPlaylistVideos = (itemId: string) => {
    updateYouTubeItem(itemId, (yt) => ({
      ...yt,
      youtube: {
        ...yt.youtube,
        videos: (yt.youtube.videos ?? []).map((v) => ({
          ...v,
          selected: false,
        })),
      },
    }));
  };

  const handleChangeYouTubeManualNotes = (itemId: string, notes: string) => {
    updateYouTubeItem(itemId, (yt) => ({
      ...yt,
      manualNotes: notes,
    }));
  };

  const attachYouTubeUrl = async (
    rawUrl: string,
    preferredKind?: "video" | "playlist",
    stripFromSourceText = false,
  ) => {
    setError("");
    setYoutubeAddBusy(true);
    setYoutubeFetchStatus("Connecting to YouTube...");
    setPendingCombinedYouTube(null);
    youtubeAbortRef.current?.abort();
    const abortController = new AbortController();
    youtubeAbortRef.current = abortController;
    try {
      const extracted = await extractYouTubeSource(rawUrl, {
        preferredKind,
        apiKey: youtubeApiKeyDraft.trim() || undefined,
        descriptionHint: stripFromSourceText ? sourceText : "",
        maxVideos: maxPlaylistVideos,
        signal: abortController.signal,
        onProgress: (progress) => {
          const totalPart = progress.total ? ` / ${progress.total}` : "";
          const skipPart =
            progress.skippedUnavailable > 0
              ? ` (${progress.skippedUnavailable} skipped)`
              : "";
          setYoutubeFetchStatus(
            progress.phase === "listing"
              ? `Fetching playlist: ${progress.fetched}${totalPart} videos${skipPart}...`
              : `Loading durations: ${progress.fetched}${totalPart} videos...`,
          );
        },
      });
      nextItemCounterRef.current += 1;
      const newItem = createAttachedYouTubeItem(
        `yt-${Date.now()}-${nextItemCounterRef.current}`,
        rawUrl.trim(),
        extracted,
      );
      setAttachedSources((prev) => [...prev, newItem]);
      if (!stripFromSourceText) {
        setYoutubeUrlDraft("");
      } else {
        const cleanedText = sourceText
          .replace(
            /(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com)\/[^\s<>"'`]+/gi,
            "",
          )
          .trim();
        updateSourceText(cleanedText);
      }
      if (extracted.kind === "playlist" && (extracted.videos?.length ?? 0) > 0) {
        const skippedMsg =
          (extracted.skippedUnavailableCount ?? 0) > 0
            ? ` (${extracted.skippedUnavailableCount} private/deleted skipped)`
            : "";
        setSourceNotice(
          `Attached playlist "${extracted.title}" (${extracted.videos!.length} videos${skippedMsg}).`,
        );
      }
    } catch (err) {
      if (
        (err instanceof DOMException && err.name === "AbortError") ||
        (err instanceof Error && err.name === "AbortError")
      ) {
        setSourceNotice("Playlist fetch cancelled.");
      } else {
        setError(
          err instanceof Error
            ? err.message
            : "Could not load YouTube video or playlist details.",
        );
      }
    } finally {
      if (youtubeAbortRef.current === abortController) {
        youtubeAbortRef.current = null;
      }
      setYoutubeAddBusy(false);
      setYoutubeFetchStatus("");
    }
  };

  const handleCancelYouTubeFetch = () => {
    youtubeAbortRef.current?.abort();
  };

  const handleSubmitYouTubeBar = async () => {
    const trimmed = youtubeUrlDraft.trim();
    if (!trimmed) {
      setError("Paste a YouTube video or playlist URL first.");
      return;
    }
    const parsed = parseYouTubeSourceUrl(trimmed);
    if (!parsed) {
      setError("That doesn't look like a valid YouTube video or playlist URL.");
      return;
    }
    if (parsed.isAmbiguous) {
      setError("");
      setPendingCombinedYouTube(parsed);
      return;
    }
    await attachYouTubeUrl(
      trimmed,
      parsed.kind === "playlist" ? "playlist" : "video",
    );
  };

  const handleMoveItem = (index: number, direction: "up" | "down") => {
    setAttachedSources((prev) => moveAttachedItem(prev, index, direction));
  };

  const handleRemoveItem = (id: string) => {
    if (previewItemId === id) {
      setPreviewItemId(null);
    }
    if (previewYouTubeId === id) {
      setPreviewYouTubeId(null);
    }
    setAttachedSources((prev) => {
      const next = removeAttachedItem(prev, id);
      if (
        !next.some(
          (item) => !isYouTubeQueueItem(item) && item.document.kind === "pdf",
        )
      ) {
        setPdfModeChoice(null);
      }
      return next;
    });
    setError("");
  };

  const attachSourceFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setExtractBusy(true);
    setExtractProgress({ fileName: "", current: 0, total: 0 });
    setError("");

    const added: AttachedSourceItem[] = [];
    const errors: string[] = [];

    try {
      const { extractSourceDocument } = await import("../utils/docExtractor");

      for (const file of files) {
        setExtractProgress({ fileName: file.name, current: 0, total: 0 });
        try {
          const document = await extractSourceDocument(file, {
            onProgress: (current, total) =>
              setExtractProgress({ fileName: file.name, current, total }),
          });
          nextItemCounterRef.current += 1;
          added.push({
            id: `src-${Date.now()}-${nextItemCounterRef.current}`,
            file,
            document,
            selectedPages: new Set(
              document.pages.map((page) => page.pageNumber),
            ),
          });
        } catch (err) {
          errors.push(
            err instanceof Error
              ? err.message
              : `Could not read "${file.name}".`,
          );
        }
      }

      if (added.length > 0) {
        setAttachedSources((prev) => [...prev, ...added]);
      }
      if (errors.length > 0) {
        setError(errors.join(" "));
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load document extractor.",
      );
    } finally {
      setExtractBusy(false);
      setExtractProgress({ fileName: "", current: 0, total: 0 });
    }
  };

  const handleFilesUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files ? Array.from(event.target.files) : [];
    event.target.value = "";
    if (files.length === 0) return;
    await attachSourceFiles(files);
  };

  const handleDrop = async (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const files = Array.from(event.dataTransfer.files ?? []);
    if (files.length === 0) return;
    await attachSourceFiles(files);
  };

  const handleSourcePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = event.clipboardData.getData("text");
    const target = event.currentTarget;
    const start = target.selectionStart ?? sourceText.length;
    const end = target.selectionEnd ?? start;

    const insertPasted = (value: string) => {
      event.preventDefault();
      updateSourceText(
        `${sourceText.slice(0, start)}${value}${sourceText.slice(end)}`,
      );
      setError("");
    };

    const pastedParsed = parseYouTubeSourceUrl(pasted);
    if (pastedParsed?.isAmbiguous) {
      // Preserve both video and playlist IDs when pasting a combined link so
      // the user can click Import Single Video or Import Full Playlist.
      const isOnlyCombinedUrl =
        pasted
          .trim()
          .replace(
            /(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com)\/[^\s<>"'`]+/i,
            "",
          )
          .trim().length === 0;
      if (isOnlyCombinedUrl) {
        insertPasted(pasted.trim());
        return;
      }
    }

    if (isOnlyYouTubePlaylistUrl(pasted)) {
      const playlist = parseYouTubePlaylistUrl(pasted);
      if (playlist) {
        insertPasted(playlist.cleanUrl);
        return;
      }
    }

    if (!isOnlyYouTubeUrl(pasted)) return;
    const link = findYouTubeUrl(pasted);
    if (!link) return;
    insertPasted(link.clean);
  };

  const updateProviderDraft = (patch: Partial<AIProviderSettings>) => {
    setConnectionTestResult(null);
    setProviderDrafts((previous) => ({
      ...previous,
      [providerDraft]: {
        ...previous[providerDraft],
        ...patch,
      },
    }));
  };

  const handleProviderChange = (nextProvider: AIProviderId) => {
    const preset = AI_PROVIDER_PRESETS[nextProvider];
    setProviderDraft(nextProvider);
    setProviderMenuOpen(false);
    setBaseUrlOpen(false);
    setFetchedModels([]);
    setFetchModelsError("");
    setModelFilterDraft("");
    setConnectionTestResult(null);
    setProviderDrafts((previous) => ({
      ...previous,
      [nextProvider]: {
        ...previous[nextProvider],
        model: previous[nextProvider].model || preset.defaultModel,
        baseUrl:
          previous[nextProvider].baseUrl ||
          preset.defaultBaseUrl,
      },
    }));
  };

  const handleFetchModels = async () => {
    if (fetchingModels) return;
    setFetchingModels(true);
    setFetchModelsError("");
    setModelFilterDraft("");
    try {
      const models = await fetchProviderModels(providerDraft, draftSettings);
      setFetchedModels(models);
      if (models.length === 0) {
        setFetchModelsError("Provider returned an empty model list.");
      }
    } catch (err) {
      setFetchModelsError(
        err instanceof Error ? err.message : "Could not fetch model list.",
      );
    } finally {
      setFetchingModels(false);
    }
  };

  const handleTestConnection = async () => {
    if (testingConnection) return;
    setTestingConnection(true);
    setConnectionTestResult(null);
    try {
      const result = await testProviderConnection(providerDraft, draftSettings);
      setConnectionTestResult(result);
    } finally {
      setTestingConnection(false);
    }
  };

  const handleSaveSettings = () => {
    const normalizedFallback =
      fallbackProviderDraft && fallbackProviderDraft !== providerDraft
        ? fallbackProviderDraft
        : null;
    const nextConfig: AIConfig = {
      activeProvider: providerDraft,
      providers: providerDrafts,
      configs: providerDrafts,
      fallbackProvider: normalizedFallback,
      fallbackModel: normalizedFallback ? fallbackModelDraft.trim() : "",
    };
    saveAIConfig(nextConfig);
    setSavedConfig(nextConfig);
    saveYouTubeApiKey(youtubeApiKeyDraft);
    setSettingsOpen(false);
  };

  const recommendedRange = useMemo(
    () =>
      hasAttachedSources
        ? recommendSkillRangeForUnifiedQueue(attachedSources)
        : null,
    [attachedSources, hasAttachedSources],
  );

  const updateSkillRange = (
    nextMin: number,
    nextMax: number,
    changed: "min" | "max" = "max",
  ) => {
    const clamped = clampSkillRange(nextMin, nextMax, changed);
    setMinSkills(clamped.minSkills);
    setMaxSkills(clamped.maxSkills);
    if (autoMode === "auto") {
      setAutoMode("off");
    }
    const nextPrefs = saveGeneratorRangePrefs({
      minSkills: clamped.minSkills,
      maxSkills: clamped.maxSkills,
      autoExpandMin,
    });
    setGeneratorPrefs(nextPrefs);
  };

  const toggleAutoExpandPreference = (nextEnabled: boolean) => {
    setAutoExpandMin(nextEnabled);
    const nextPrefs = saveGeneratorRangePrefs({
      minSkills,
      maxSkills,
      autoExpandMin: nextEnabled,
      fastLocalOutline,
    });
    setGeneratorPrefs(nextPrefs);
  };

  const toggleFastLocalOutlinePreference = (nextEnabled: boolean) => {
    setFastLocalOutline(nextEnabled);
    const nextPrefs = saveGeneratorRangePrefs({
      minSkills,
      maxSkills,
      autoExpandMin,
      fastLocalOutline: nextEnabled,
    });
    setGeneratorPrefs(nextPrefs);
  };

  const handleCopyPrompt = async () => {
    if (!effectiveSource.trim()) return;
    const sourceLabels = attachedSources.map(getQueueItemDisplayName);
    const hasYouTubeContext =
      hasAttachedYouTube ||
      Boolean(detectedPlaylist || detectedYouTubeUrl);
    try {
      await copyTextToClipboard(
        buildAiPrompt(
          effectiveSource,
          isAutoSelected ? undefined : maxSkills,
          hasAttachedSources || hasYouTubeContext ? documentType : undefined,
          hasAttachedSources ? sourceText.trim() : undefined,
          hasAttachedSources ? sourceLabels : undefined,
          isAutoSelected ? undefined : minSkills,
        ),
      );
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setError("Could not copy the prompt to the clipboard.");
    }
  };

  const handleApplyInstructionChip = (snippet: string) => {
    const next = toggleInstructionSnippet(sourceText, snippet);
    updateSourceText(next);
    setError("");
  };

  const handleOpenSavePreset = () => {
    if (!sourceText.trim()) return;
    setPresetLabelDraft(derivePresetLabel(sourceText));
    setPresetSaveOpen(true);
  };

  const handleConfirmSavePreset = () => {
    const { prefs, added } = addCustomInstructionPreset(
      presetLabelDraft,
      sourceText,
    );
    setGeneratorPrefs(prefs);
    setPresetSaveOpen(false);
    setPresetLabelDraft("");
    if (added) {
      setSourceNotice(`Saved preset "${added.label}".`);
    }
  };

  const handleDeleteCustomPreset = (id: string) => {
    const next = removeCustomInstructionPreset(id);
    setGeneratorPrefs(next);
  };

  const handleKeepSelectedChapters = () => {
    const result = keepOnlySelectedChapterPages(docItems);
    if (!result.hasChapters) {
      setGuardrailHint(
        "No outline chapters were detected in these PDFs — adjust From/To pages on any card above to narrow scope.",
      );
      return;
    }
    if (result.pagesRemoved > 0) {
      const updatedById = new Map(result.items.map((item) => [item.id, item]));
      setAttachedSources((prev) =>
        prev.map((entry) => updatedById.get(entry.id) ?? entry),
      );
      setGuardrailHint(
        `Scoped PDFs to selected chapters (removed ${result.pagesRemoved} page${result.pagesRemoved === 1 ? "" : "s"}).`,
      );
    } else {
      setGuardrailHint(
        "All outline chapters are currently checked — uncheck unwanted chapters in any PDF card above first, then click again.",
      );
    }
  };

  const buildScopedYouTubeOption = (): ScopedYouTubeGenerationInput | undefined => {
    const targetYouTubeItem =
      singleAttachedYouTube ??
      (youtubeItems.length === 1 && attachedPlaylistItem
        ? attachedPlaylistItem
        : null);
    if (!targetYouTubeItem) return undefined;
    const { youtube, manualNotes } = targetYouTubeItem;
    if (youtube.kind === "playlist") {
      const selectedVideos = (youtube.videos ?? []).filter((v) => v.selected);
      if (selectedVideos.length === 0) return undefined;
      return {
        kind: "playlist",
        playlistId: youtube.id,
        title: youtube.title,
        channelName: youtube.channelName,
        videos: selectedVideos.map((v, idx) => ({
          index: idx + 1,
          videoId: v.videoId,
          title: v.title,
          durationSeconds: v.durationSec,
        })),
      };
    }

    const scopedChapters = getSelectedYouTubeChapters(targetYouTubeItem).map(
      (ch) => ({ seconds: ch.startSec, topic: ch.title }),
    );
    return {
      kind: "video",
      videoId: youtube.id,
      url: `https://www.youtube.com/watch?v=${youtube.id}`,
      title: youtube.title,
      channelName: youtube.channelName,
      durationSec: youtube.totalDurationSec,
      chapters: scopedChapters,
      description:
        manualNotes.trim() ||
        youtube.transcriptText?.trim() ||
        youtube.description?.trim() ||
        "",
    };
  };

  const buildVideoSourcesList = (): VideoMetadataSource[] => {
    const collected: VideoMetadataSource[] = [];
    for (const ytItem of youtubeItems) {
      if (ytItem.youtube.kind === "playlist") {
        for (const v of ytItem.youtube.videos ?? []) {
          if (!v.selected) continue;
          collected.push({
            videoId: v.videoId,
            title: v.title,
            durationSec: v.durationSec,
          });
        }
      } else {
        collected.push({
          videoId: ytItem.youtube.id,
          title: ytItem.youtube.title,
          durationSec: ytItem.youtube.totalDurationSec,
        });
      }
    }
    return collected;
  };

  const handleGenerationNotice = (message: string) => {
    setSourceNotice((previous) => {
      if (
        /^(?:Pass \d+\/\d+|Building Phase \d+|Generated \d+\/\d+|Pacing \d+s|.*retrying in \d+s|.*seamlessly continuing|Resuming at Phase|Analyzing section \d+|Synthesizing final)/i.test(
          message,
        )
      ) {
        return message;
      }
      return previous &&
        !/^(?:Pass \d+\/\d+|Building Phase \d+|Generated \d+\/\d+|Pacing \d+s|.*retrying in \d+s|.*seamlessly continuing|Resuming at Phase|Analyzing section \d+|Synthesizing final)/i.test(
          previous,
        )
        ? `${previous} ${message}`
        : message;
    });
  };

  const handlePauseGeneration = () => {
    pauseRequestedRef.current = true;
    genAbortRef.current?.abort();
  };

  const handleGenerate = async () => {
    setError("");
    setSourceNotice("");
    setGuardrailHint("");
    setPlaylistInfo(null);
    setRssDebugOpen(false);
    pauseRequestedRef.current = false;
    genAbortRef.current?.abort();
    const controller = new AbortController();
    genAbortRef.current = controller;
    setGenerating(true);
    let stats: GenerationStats | undefined;
    try {
      const primaryPdf = pdfItems[0];
      const extraPdfs = pdfItems.slice(1).map((item) => ({
        file: item.file,
        pageNumbers: getSelectedPagesSorted(item),
        quality: item.document.quality,
      }));
      const sourceLabels = attachedSources.map(getQueueItemDisplayName);
      const scopedYouTube = buildScopedYouTubeOption();
      const videoSources = buildVideoSourcesList();
      const isMixedOrMultiQueue =
        hasAttachedSources &&
        (attachedSources.length > 1 || (!scopedYouTube && hasAttachedYouTube));

      const tree = await generateSkillTreeFromText(effectiveSource, {
        minNodes: isAutoSelected ? undefined : minSkills,
        maxNodes: isAutoSelected ? undefined : maxSkills,
        autoExpandUnderMin: isAutoSelected ? false : autoExpandMin,
        documentType,
        customInstructions: hasAttachedSources ? "" : sourceText.trim(),
        largeDocChunking: hasAttachedFiles,
        signal: controller.signal,
        shouldPause: () => pauseRequestedRef.current,
        onCheckpointSaved: (cp) => setSavedCheckpoint(cp),
        onProviderSwitched: (info) => {
          setSourceNotice(
            `${AI_PROVIDER_PRESETS[info.fromId].label} busy — seamlessly continuing via ${AI_PROVIDER_PRESETS[info.toId].label} (${info.toModel})...`,
          );
        },
        ...(scopedYouTube ? { scopedYouTube } : {}),
        ...(hasPlaylistSource ? { playlistMode } : {}),
        ...(fastLocalOutline ? { fastLocalOutline: true } : {}),
        ...(videoSources.length > 0 ? { videoSources } : {}),
        ...(isMixedOrMultiQueue ? { disableImplicitUrlDetection: true } : {}),
        ...(sourceLabels.length > 0 ? { sourceFileNames: sourceLabels } : {}),
        pdfInput: primaryPdf
          ? {
              file: primaryPdf.file,
              mode: effectivePdfMode,
              pageNumbers: getSelectedPagesSorted(primaryPdf),
              quality: primaryPdf.document.quality,
              documentType,
              customInstructions: sourceText.trim(),
              ...(extraPdfs.length > 0 ? { additionalPdfs: extraPdfs } : {}),
            }
          : undefined,
        onNotice: handleGenerationNotice,
        onPlaylistInfo: setPlaylistInfo,
        onGenerationStats: (value) => {
          stats = value;
        },
      });
      const coloredTree = assignDistinctPhaseColors(tree);
      setBlueprintDraft({
        tree: coloredTree,
        originalTitle: coloredTree.title,
        stats: stats ?? {
          ...(isAutoSelected ? {} : { requestedMin: minSkills }),
          requestedMax: isAutoSelected ? coloredTree.nodes.length : maxSkills,
          generatedCount: coloredTree.nodes.length,
        },
      });
    } catch (err) {
      const latestCp = await loadGenerationCheckpoint();
      if (latestCp) setSavedCheckpoint(latestCp);
      if (
        err instanceof GenerationPausedError &&
        err.reason === "user-paused"
      ) {
        setSourceNotice(err.message);
      } else {
        setError(
          err instanceof Error ? err.message : "Could not generate the tree.",
        );
      }
    } finally {
      if (genAbortRef.current === controller) {
        genAbortRef.current = null;
      }
      pauseRequestedRef.current = false;
      setGenerating(false);
    }
  };

  const handleResumeCheckpoint = async (useSwitchedProvider = false) => {
    if (!savedCheckpoint || generating) return;
    setError("");
    setSourceNotice("");
    pauseRequestedRef.current = false;
    genAbortRef.current?.abort();
    const controller = new AbortController();
    genAbortRef.current = controller;
    setGenerating(true);
    let stats: GenerationStats | undefined;

    const targetProviderId = useSwitchedProvider
      ? switchProviderId
      : savedConfig.activeProvider;
    const baseSettings = savedConfig.providers[targetProviderId];
    const overrideModel = useSwitchedProvider
      ? switchModelDraft.trim() ||
        baseSettings.model.trim() ||
        AI_PROVIDER_PRESETS[targetProviderId].defaultModel
      : baseSettings.model.trim() ||
        AI_PROVIDER_PRESETS[targetProviderId].defaultModel;

    try {
      const primaryPdf = pdfItems[0];
      const extraPdfs = pdfItems.slice(1).map((item) => ({
        file: item.file,
        pageNumbers: getSelectedPagesSorted(item),
        quality: item.document.quality,
      }));
      const tree = await resumeGenerationFromCheckpoint(savedCheckpoint, {
        signal: controller.signal,
        shouldPause: () => pauseRequestedRef.current,
        onCheckpointSaved: (cp) => setSavedCheckpoint(cp),
        providerOverride: {
          id: targetProviderId,
          settings: {
            ...baseSettings,
            model: overrideModel,
          },
        },
        onProviderSwitched: (info) => {
          setSourceNotice(
            `${AI_PROVIDER_PRESETS[info.fromId].label} busy — seamlessly continuing via ${AI_PROVIDER_PRESETS[info.toId].label} (${info.toModel})...`,
          );
        },
        pdfInput: primaryPdf
          ? {
              file: primaryPdf.file,
              mode: effectivePdfMode,
              pageNumbers: getSelectedPagesSorted(primaryPdf),
              quality: primaryPdf.document.quality,
              documentType: savedCheckpoint.generationStyle,
              customInstructions: savedCheckpoint.resumePayload.customInstructions,
              ...(extraPdfs.length > 0 ? { additionalPdfs: extraPdfs } : {}),
            }
          : undefined,
        onNotice: handleGenerationNotice,
        onGenerationStats: (value) => {
          stats = value;
        },
      });
      const coloredTree = assignDistinctPhaseColors(tree);
      setBlueprintDraft({
        tree: coloredTree,
        originalTitle: coloredTree.title,
        stats: stats ?? {
          ...(savedCheckpoint.minSkills
            ? { requestedMin: savedCheckpoint.minSkills }
            : {}),
          requestedMax: savedCheckpoint.maxSkills,
          generatedCount: coloredTree.nodes.length,
        },
      });
    } catch (err) {
      const latestCp = await loadGenerationCheckpoint();
      if (latestCp) setSavedCheckpoint(latestCp);
      if (
        err instanceof GenerationPausedError &&
        err.reason === "user-paused"
      ) {
        setSourceNotice(err.message);
      } else {
        setError(
          err instanceof Error
            ? err.message
            : "Could not resume the saved job.",
        );
      }
    } finally {
      if (genAbortRef.current === controller) {
        genAbortRef.current = null;
      }
      pauseRequestedRef.current = false;
      setGenerating(false);
    }
  };

  const handleUseLocalOutlineAndResume = async () => {
    if (!savedCheckpoint || generating) return;
    const updated = await applyLocalPhaseOutlineToCheckpoint(savedCheckpoint);
    if (!updated) return;
    setSavedCheckpoint(updated);
    setError("");
    setSourceNotice(
      `Local Phase Outline created (${updated.outlinePhases.length} phases) — resuming generation...`,
    );
    pauseRequestedRef.current = false;
    genAbortRef.current?.abort();
    const controller = new AbortController();
    genAbortRef.current = controller;
    setGenerating(true);
    let stats: GenerationStats | undefined;

    const targetProviderId = savedConfig.activeProvider;
    const baseSettings = savedConfig.providers[targetProviderId];
    const overrideModel =
      baseSettings.model.trim() ||
      AI_PROVIDER_PRESETS[targetProviderId].defaultModel;

    try {
      const tree = await resumeGenerationFromCheckpoint(updated, {
        signal: controller.signal,
        shouldPause: () => pauseRequestedRef.current,
        onCheckpointSaved: (cp) => setSavedCheckpoint(cp),
        providerOverride: {
          id: targetProviderId,
          settings: {
            ...baseSettings,
            model: overrideModel,
          },
        },
        onNotice: handleGenerationNotice,
        onGenerationStats: (value) => {
          stats = value;
        },
      });
      const coloredTree = assignDistinctPhaseColors(tree);
      setBlueprintDraft({
        tree: coloredTree,
        originalTitle: coloredTree.title,
        stats: stats ?? {
          ...(updated.minSkills ? { requestedMin: updated.minSkills } : {}),
          requestedMax: updated.maxSkills,
          generatedCount: coloredTree.nodes.length,
        },
      });
    } catch (err) {
      const latestCp = await loadGenerationCheckpoint();
      if (latestCp) setSavedCheckpoint(latestCp);
      if (
        err instanceof GenerationPausedError &&
        err.reason === "user-paused"
      ) {
        setSourceNotice(err.message);
      } else {
        setError(
          err instanceof Error
            ? err.message
            : "Could not resume with Local Phase Outline.",
        );
      }
    } finally {
      if (genAbortRef.current === controller) {
        genAbortRef.current = null;
      }
      pauseRequestedRef.current = false;
      setGenerating(false);
    }
  };

  const handlePreviewPartialCheckpoint = () => {
    if (!savedCheckpoint || savedCheckpoint.accumulatedSkills.length === 0) {
      return;
    }
    const partialTree = buildPartialBlueprintFromCheckpoint(savedCheckpoint);
    setError("");
    setBlueprintDraft({
      tree: partialTree,
      originalTitle: partialTree.title,
      stats: {
        ...(savedCheckpoint.minSkills
          ? { requestedMin: savedCheckpoint.minSkills }
          : {}),
        requestedMax: savedCheckpoint.maxSkills,
        generatedCount: partialTree.nodes.length,
      },
    });
  };

  const handleDiscardCheckpoint = async () => {
    await clearGenerationCheckpoint();
    setSavedCheckpoint(null);
    setError("");
    setSourceNotice("");
  };

  const handleLoadStarterTemplate = (templateId: StarterTemplateMeta["id"]) => {
    setError("");
    const templateTree = buildStarterTemplateTree(templateId);
    setBlueprintDraft({
      tree: templateTree,
      originalTitle: templateTree.title,
      stats: {
        requestedMax: templateTree.nodes.length,
        generatedCount: templateTree.nodes.length,
      },
    });
    setSourceNotice(
      `Loaded "${templateTree.title}" template in Blueprint Workshop (0 AI quota used).`,
    );
  };

  const handleBuildLocally = () => {
    setError("");
    setGuardrailHint("");

    const docs = docItems.map((item) => item.document);
    const playlists: Array<{
      playlistId: string;
      title: string;
      author?: string;
      videos: Array<{
        index: number;
        videoId: string;
        title: string;
        durationSeconds: number;
      }>;
    }> = [];

    if (attachedPlaylistItem?.youtube) {
      const selectedVideos = (attachedPlaylistItem.youtube.videos ?? [])
        .filter((v) => v.selected)
        .map((v, i) => ({
          index: i + 1,
          videoId: v.videoId,
          title: v.title,
          durationSeconds: v.durationSec,
        }));
      if (selectedVideos.length > 0) {
        playlists.push({
          playlistId: attachedPlaylistItem.youtube.id,
          title: attachedPlaylistItem.youtube.title,
          author: attachedPlaylistItem.youtube.channelName,
          videos: selectedVideos,
        });
      }
    } else if (savedCheckpoint?.resumePayload.playlist) {
      const pl = savedCheckpoint.resumePayload.playlist;
      if (pl.videos.length > 0) {
        playlists.push({
          playlistId: pl.playlistId,
          title: pl.title,
          author: pl.author,
          videos: pl.videos,
        });
      }
    }

    const chapteredVideos = youtubeItems
      .filter((item) => item.youtube.kind === "video")
      .map((item) => ({
        videoId: item.youtube.id,
        title: item.youtube.title,
        channelName: item.youtube.channelName,
        durationSec: item.youtube.totalDurationSec,
        chapters: getSelectedYouTubeChapters(item).map((ch) => ({
          seconds: ch.startSec,
          topic: ch.title,
        })),
      }))
      .filter((v) => v.chapters.length > 0);

    const outlineText =
      effectiveSource.trim() ||
      savedCheckpoint?.resumePayload.sourceText.trim() ||
      "";

    if (
      docs.length === 0 &&
      playlists.length === 0 &&
      chapteredVideos.length === 0 &&
      !outlineText
    ) {
      setError(
        "Attach a PDF/DOCX/YouTube source, paste an outline, or pick a Template first.",
      );
      return;
    }

    let localTree: SkillTree;
    if (docs.length > 0 || playlists.length > 0 || chapteredVideos.length > 0) {
      localTree = buildLocalMultiSourceTree({
        docs,
        playlists,
        videos: chapteredVideos,
        sourceText: outlineText,
        title: attachedSources[0]
          ? getQueueItemDisplayName(attachedSources[0])
          : undefined,
      });
    } else {
      localTree = buildLocalOutlineTree({
        sourceText: outlineText,
      });
    }

    // Keep unused helper references satisfied if needed
    void buildLocalPlaylistTree;
    void buildLocalVideoChaptersTree;

    const colored = assignDistinctPhaseColors(localTree);
    setBlueprintDraft({
      tree: colored,
      originalTitle: colored.title,
      stats: {
        requestedMax: colored.nodes.length,
        generatedCount: colored.nodes.length,
      },
    });
    setSourceNotice(
      `Built ${colored.nodes.length} skills locally in Blueprint Preview (0 AI quota used).`,
    );
  };

  const handleExpandBlueprint = async (addCount: number) => {
    if (!blueprintDraft || expandingBlueprint || generating) return;
    setError("");
    setExpandingBlueprint(true);
    try {
      const primaryPdf = pdfItems[0];
      const extraPdfs = pdfItems.slice(1).map((item) => ({
        file: item.file,
        pageNumbers: getSelectedPagesSorted(item),
        quality: item.document.quality,
      }));
      const sourceLabels = attachedSources.map(getQueueItemDisplayName);
      const videoSources = buildVideoSourcesList();
      const targetCap = Math.min(
        MAX_TREE_NODES,
        blueprintDraft.stats?.requestedMax ??
          (isAutoSelected ? MAX_TREE_NODES : maxSkills),
      );
      const result = await expandBlueprintSkills({
        tree: blueprintDraft.tree,
        sourceText: effectiveSource,
        addCount,
        maxNodes: targetCap,
        sourceFileNames: sourceLabels,
        ...(videoSources.length > 0 ? { videoSources } : {}),
        documentType,
        customInstructions: hasAttachedSources ? sourceText.trim() : "",
        pdfInput: primaryPdf
          ? {
              file: primaryPdf.file,
              mode: effectivePdfMode,
              pageNumbers: getSelectedPagesSorted(primaryPdf),
              quality: primaryPdf.document.quality,
              documentType,
              customInstructions: sourceText.trim(),
              ...(extraPdfs.length > 0 ? { additionalPdfs: extraPdfs } : {}),
            }
          : undefined,
      });

      if (result.addedCount > 0) {
        const nextTree = assignDistinctPhaseColors(result.tree);
        setBlueprintDraft((prev) =>
          prev
            ? {
                ...prev,
                tree: nextTree,
                stats: prev.stats
                  ? { ...prev.stats, generatedCount: nextTree.nodes.length }
                  : undefined,
              }
            : prev,
        );
        setSourceNotice(
          `Added ${result.addedCount} granular skill${result.addedCount === 1 ? "" : "s"} (${nextTree.nodes.length} total).`,
        );
      } else {
        setSourceNotice(
          "No additional distinct concepts found within current source text.",
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not expand blueprint skills.",
      );
    } finally {
      setExpandingBlueprint(false);
    }
  };

  const handleCommitBlueprint = () => {
    if (!blueprintDraft) return;
    const finalTree: SkillTree = {
      ...blueprintDraft.tree,
      title:
        blueprintDraft.tree.title.trim() ||
        blueprintDraft.originalTitle ||
        "Untitled Skill Tree",
    };
    const finalStats: GenerationStats | undefined = blueprintDraft.stats
      ? {
          ...blueprintDraft.stats,
          generatedCount: finalTree.nodes.length,
        }
      : undefined;

    onTreeGenerated(finalTree, finalStats);
    // Persist every attached PDF blob (keyed by treeId::fileName) so NodeDrawer
    // can re-open the exact matching PDF and jump to cited pages offline.
    for (const pdfItem of pdfItems) {
      void storePdfBlob(finalTree.id, pdfItem.file, pdfItem.file.name).catch(
        () => {
          // Best-effort offline cache.
        },
      );
    }
    revokeNewTabBlobUrl();
    void clearGenerationCheckpoint();
    setSavedCheckpoint(null);
    setBlueprintDraft(null);
    setPreviewItemId(null);
    setPreviewYouTubeId(null);
    updateSourceText("");
    setAttachedSources([]);
    setYoutubeUrlDraft("");
    setPendingCombinedYouTube(null);
    setPdfModeChoice(null);
    setPresetSaveOpen(false);
    setGuardrailHint("");
    setActiveSourceTab("files");
    setAdvancedOpen(false);
  };

  const handleClose = () => {
    youtubeAbortRef.current?.abort();
    if (generating) {
      pauseRequestedRef.current = true;
      genAbortRef.current?.abort();
    }
    setPreviewItemId(null);
    setPreviewYouTubeId(null);
    setBlueprintDraft(null);
    setPendingCombinedYouTube(null);
    setPresetSaveOpen(false);
    onClose();
  };

  if (!isOpen) return null;

  const previewItem =
    docItems.find((item) => item.id === previewItemId) ?? null;
  const previewYouTubeItem =
    youtubeItems.find((item) => item.id === previewYouTubeId) ?? null;
  const previewSelected = previewItem
    ? getSelectedPagesSorted(previewItem)
    : [];
  const previewRangeFrom = previewSelected.length ? previewSelected[0] : null;
  const previewRangeTo = previewSelected.length
    ? previewSelected[previewSelected.length - 1]
    : null;

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 max-md:p-0">
      <div
        className="absolute inset-0 bg-rpg-bg/70 backdrop-blur-sm"
        onClick={handleClose}
      />
      <div className="relative z-10 flex w-[94vw] max-w-4xl max-h-[88vh] flex-col overflow-hidden rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl max-md:h-[100dvh] max-md:w-full max-md:max-h-none max-md:max-w-none max-md:rounded-none max-md:border-0">
        <div className="shrink-0 px-5 py-4 border-b border-rpg-border flex items-center justify-between gap-2">
          <h2 className="text-xl font-bold text-rpg-text tracking-tight flex items-center gap-1.5 shrink-0">
            <Sparkles className="h-4 w-4 text-rpg-accent" />
            {blueprintDraft ? "Blueprint Preview" : "Generate New Tree"}
          </h2>
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => setSettingsOpen((open) => !open)}
              title={`Using ${activePreset.label} · ${activeModel || "default"} (click for AI Settings)`}
              className="inline-flex items-center gap-1.5 rounded-full border border-rpg-border bg-rpg-bg/60 px-2.5 py-1 text-[12px] font-medium text-rpg-text-dimmed hover:text-rpg-text hover:border-rpg-border-hover transition max-w-[240px] max-md:max-w-[150px] max-md:min-h-[44px] min-w-0"
            >
              <Sparkles className="h-3 w-3 shrink-0 text-rpg-accent" />
              <span className="truncate">
                Using: {activePreset.label} · {activeModel || "default"}
              </span>
            </button>
            <button
              onClick={() => setSettingsOpen((open) => !open)}
              title="AI provider settings"
              className={`w-8 h-8 max-md:w-11 max-md:h-11 rounded-lg flex items-center justify-center shrink-0 transition ${
                settingsOpen
                  ? "bg-rpg-accent/15 text-rpg-accent"
                  : "text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover"
              }`}
            >
              <Settings className="h-4 w-4" />
            </button>
            <button
              onClick={handleClose}
              aria-label="Close modal"
              className="w-8 h-8 max-md:w-11 max-md:h-11 rounded-lg hover:bg-rpg-panel-hover flex items-center justify-center shrink-0 text-rpg-text-dimmed hover:text-rpg-text transition"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div
          className="relative min-h-0 flex-1 overflow-y-auto p-5 space-y-4"
          onDragOver={(event) => {
            event.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={(event) => {
            event.preventDefault();
            setIsDragging(false);
          }}
          onDrop={handleDrop}
        >
          {isDragging && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center rounded-2xl border-2 border-rpg-accent/60 bg-rpg-bg/90 backdrop-blur-sm shadow-[0_0_30px_var(--color-rpg-accent-glow)]">
              <Plus className="h-8 w-8 text-rpg-accent" />
              <p className="text-sm font-bold text-rpg-text">
                Drop PDF, Word, or text files here
              </p>
            </div>
          )}

          {settingsOpen && (
            <div className="rounded-xl border border-rpg-accent/30 bg-rpg-accent/5 p-4 space-y-3.5">
              {/* Grouped Theme-Matched Provider Dropdown */}
              <div className="space-y-1.5" ref={providerMenuRef}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-rpg-text uppercase tracking-wider">
                    AI Provider
                  </span>
                  {draftPreset.docsUrl && (
                    <a
                      href={draftPreset.docsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[13px] font-semibold text-rpg-accent hover:underline"
                    >
                      Get API Key
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setProviderMenuOpen((open) => !open)}
                    aria-expanded={providerMenuOpen}
                    aria-haspopup="listbox"
                    className="w-full flex items-center justify-between gap-2 p-3 rounded-xl border border-rpg-border bg-rpg-panel text-rpg-text text-sm hover:border-rpg-border-hover focus:outline-none focus:border-rpg-accent/60 transition max-md:min-h-[44px]"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          isProviderConfigured(providerDraft, draftSettings)
                            ? "bg-rpg-success"
                            : "bg-rpg-border"
                        }`}
                      />
                      <span className="font-semibold truncate">
                        {draftPreset.label}
                      </span>
                      {isProviderConfigured(providerDraft, draftSettings) && (
                        <span className="text-[12px] text-rpg-success font-medium shrink-0">
                          (Configured)
                        </span>
                      )}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-rpg-text-dimmed transition-transform ${
                        providerMenuOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {providerMenuOpen && (
                    <div
                      role="listbox"
                      aria-label="Select AI Provider"
                      className="absolute left-0 right-0 z-30 mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-rpg-border bg-rpg-panel p-1.5 shadow-2xl space-y-2"
                    >
                      {AI_PROVIDER_GROUPS.map((group) => (
                        <div key={group.id} className="space-y-0.5">
                          <div className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                            {group.label}
                          </div>
                          {group.providerIds.map((pid) => {
                            const entry = AI_PROVIDER_PRESETS[pid];
                            const configured = isProviderConfigured(
                              pid,
                              providerDrafts[pid],
                            );
                            const selected = pid === providerDraft;
                            return (
                              <button
                                key={pid}
                                type="button"
                                role="option"
                                aria-selected={selected}
                                onClick={() => handleProviderChange(pid)}
                                className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition max-md:min-h-[44px] ${
                                  selected
                                    ? "bg-rpg-accent/15 text-rpg-accent font-semibold"
                                    : "text-rpg-text hover:bg-rpg-panel-hover"
                                }`}
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <span
                                    className={`h-2 w-2 shrink-0 rounded-full ${
                                      configured
                                        ? "bg-rpg-success"
                                        : "bg-rpg-border"
                                    }`}
                                  />
                                  <span className="truncate">{entry.label}</span>
                                </span>
                                <span className="text-[12px] text-rpg-text-dimmed shrink-0">
                                  {configured
                                    ? "(Configured)"
                                    : entry.apiKeyRequired
                                      ? "Key needed"
                                      : "Local"}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {providerDraft === "nvidia" && (
                  <p className="text-[13px] text-rpg-text-dimmed leading-relaxed">
                    In local dev (<code className="font-mono">npm run dev</code>
                    ), NVIDIA NIM routes automatically via{" "}
                    <code className="font-mono">/api/nvidia-nim</code> with zero
                    CORS errors. On static hosts, enter a custom CORS proxy URL
                    below.
                  </p>
                )}
              </div>

              {/* API Key */}
              <div className="space-y-1.5">
                <label className="text-[13px] font-semibold text-rpg-text uppercase tracking-wider">
                  {draftPreset.label} API Key{" "}
                  {!draftPreset.apiKeyRequired && (
                    <span className="font-normal text-rpg-text-dimmed">
                      (optional)
                    </span>
                  )}
                </label>
                <input
                  type="password"
                  value={draftSettings.apiKey}
                  onChange={(event) =>
                    updateProviderDraft({ apiKey: event.target.value })
                  }
                  placeholder={draftPreset.apiKeyPlaceholder}
                  className="w-full p-2.5 rounded-xl border border-rpg-border bg-rpg-panel/60 text-rpg-text text-sm font-mono focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition max-md:min-h-[44px]"
                />
              </div>

              {/* Model Combobox + Presets + Live Fetch Models */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[13px] font-semibold text-rpg-text uppercase tracking-wider">
                    Model
                  </label>
                  {draftPreset.supportsLiveModelFetch && (
                    <button
                      type="button"
                      disabled={fetchingModels}
                      onClick={() => void handleFetchModels()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rpg-border bg-rpg-panel px-2.5 py-1 text-[13px] font-semibold text-rpg-text hover:bg-rpg-panel-hover disabled:opacity-45 transition max-md:min-h-[44px]"
                    >
                      {fetchingModels ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      {fetchingModels ? "Fetching..." : "Fetch Models"}
                    </button>
                  )}
                </div>

                <input
                  value={draftSettings.model}
                  onChange={(event) =>
                    updateProviderDraft({ model: event.target.value })
                  }
                  placeholder={draftPreset.defaultModel || "e.g. llama3.2"}
                  className="w-full p-2.5 rounded-xl border border-rpg-border bg-rpg-panel/60 text-rpg-text text-sm font-mono focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition max-md:min-h-[44px]"
                />

                {draftPreset.presetModels.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {draftPreset.presetModels.map((presetModel) => {
                      const active =
                        draftSettings.model.trim() === presetModel.id;
                      return (
                        <button
                          key={presetModel.id}
                          type="button"
                          onClick={() =>
                            updateProviderDraft({ model: presetModel.id })
                          }
                          aria-pressed={active}
                          className={`rounded-lg border px-2.5 py-1 text-[12px] font-medium transition max-md:min-h-[44px] ${
                            active
                              ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                              : "border-rpg-border bg-rpg-panel/60 text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover"
                          }`}
                        >
                          <span className="font-mono">{presetModel.label}</span>
                          {presetModel.hint && (
                            <span className="ml-1.5 opacity-75">
                              · {presetModel.hint}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {fetchModelsError && (
                  <p className="text-[13px] text-rpg-warning leading-relaxed">
                    {fetchModelsError}
                  </p>
                )}

                {fetchedModels.length > 0 && (
                  <div className="rounded-xl border border-rpg-border bg-rpg-bg/65 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={modelFilterDraft}
                        onChange={(event) =>
                          setModelFilterDraft(event.target.value)
                        }
                        placeholder={`Filter ${fetchedModels.length} live models...`}
                        aria-label="Filter fetched models"
                        className="min-w-0 flex-1 rounded-lg border border-rpg-border bg-rpg-panel px-2.5 py-1 text-[13px] font-mono text-rpg-text focus:border-rpg-accent/60 focus:outline-none max-md:min-h-[44px]"
                      />
                      <button
                        type="button"
                        onClick={() => setFetchedModels([])}
                        className="text-[12px] text-rpg-text-dimmed hover:text-rpg-text px-2 py-1"
                      >
                        Close
                      </button>
                    </div>
                    <div className="max-h-40 overflow-y-auto space-y-0.5 pr-1">
                      {fetchedModels
                        .filter(
                          (id) =>
                            !modelFilterDraft.trim() ||
                            id
                              .toLowerCase()
                              .includes(modelFilterDraft.trim().toLowerCase()),
                        )
                        .slice(0, 80)
                        .map((id) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => {
                              updateProviderDraft({ model: id });
                              setFetchedModels([]);
                            }}
                            className={`w-full text-left rounded-md px-2 py-1.5 text-[12px] font-mono truncate transition max-md:min-h-[44px] ${
                              draftSettings.model.trim() === id
                                ? "bg-rpg-accent/15 text-rpg-accent font-semibold"
                                : "text-rpg-text hover:bg-rpg-panel-hover"
                            }`}
                          >
                            {id}
                          </button>
                        ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Collapsible Base URL / Proxy Override */}
              {(() => {
                const forceExpanded =
                  providerDraft === "custom" || providerDraft === "ollama";
                const showEndpointFields = forceExpanded || baseUrlOpen;
                return (
                  <div className="rounded-xl border border-rpg-border/70 bg-rpg-panel/50 overflow-hidden">
                    {!forceExpanded && (
                      <button
                        type="button"
                        onClick={() => setBaseUrlOpen((open) => !open)}
                        aria-expanded={showEndpointFields}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-[13px] font-medium text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover/60 transition max-md:min-h-[44px]"
                      >
                        <span>Base URL / Proxy Override</span>
                        <span className="flex items-center gap-1.5 font-mono text-[12px] truncate max-w-[240px]">
                          <span className="truncate">
                            {draftSettings.proxyUrl?.trim() ||
                              draftSettings.baseUrl ||
                              draftPreset.defaultBaseUrl}
                          </span>
                          <ChevronDown
                            className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                              showEndpointFields ? "rotate-180" : ""
                            }`}
                          />
                        </span>
                      </button>
                    )}

                    {showEndpointFields && (
                      <div className="p-3 space-y-2.5 border-t border-rpg-border/50">
                        <div className="space-y-1">
                          <label className="text-[12px] font-semibold text-rpg-text uppercase tracking-wider">
                            Base URL
                          </label>
                          <input
                            value={draftSettings.baseUrl}
                            onChange={(event) =>
                              updateProviderDraft({
                                baseUrl: event.target.value,
                              })
                            }
                            placeholder={
                              draftPreset.defaultBaseUrl ||
                              "http://localhost:11434/v1"
                            }
                            className="w-full p-2.5 rounded-lg border border-rpg-border bg-rpg-bg/70 text-rpg-text text-[13px] font-mono focus:outline-none focus:border-rpg-accent/60 transition max-md:min-h-[44px]"
                          />
                        </div>

                        {draftPreset.protocol !== "gemini" && (
                          <div className="space-y-1">
                            <label className="text-[12px] font-semibold text-rpg-text uppercase tracking-wider">
                              CORS Proxy URL (Optional)
                            </label>
                            <input
                              value={draftSettings.proxyUrl ?? ""}
                              onChange={(event) =>
                                updateProviderDraft({
                                  proxyUrl: event.target.value,
                                })
                              }
                              placeholder="https://your-cors-proxy.example.com/v1"
                              className="w-full p-2.5 rounded-lg border border-rpg-border bg-rpg-bg/70 text-rpg-text text-[13px] font-mono focus:outline-none focus:border-rpg-accent/60 transition max-md:min-h-[44px]"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* YouTube Data API Key */}
              <div className="space-y-1.5">
                <label className="text-[13px] font-semibold text-rpg-text uppercase tracking-wider">
                  YouTube Data API Key{" "}
                  <span className="font-normal text-rpg-text-dimmed">
                    (optional)
                  </span>
                </label>
                <input
                  type="password"
                  value={youtubeApiKeyDraft}
                  onChange={(e) => setYoutubeApiKeyDraft(e.target.value)}
                  placeholder="Falls back to your Gemini key"
                  className="w-full p-2.5 rounded-xl border border-rpg-border bg-rpg-panel/60 text-rpg-text text-sm font-mono focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition max-md:min-h-[44px]"
                />
              </div>

              {/* Optional Backup Failover Provider */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-rpg-border/60">
                <div className="space-y-1.5">
                  <label
                    htmlFor="fallback-provider-select"
                    className="text-[13px] font-semibold text-rpg-text uppercase tracking-wider"
                  >
                    Backup Failover Provider (Optional)
                  </label>
                  <select
                    id="fallback-provider-select"
                    value={fallbackProviderDraft}
                    onChange={(event) => {
                      const next = event.target.value as AIProviderId | "";
                      setFallbackProviderDraft(next);
                      if (next) {
                        setFallbackModelDraft(
                          providerDrafts[next].model.trim() ||
                            AI_PROVIDER_PRESETS[next].defaultModel,
                        );
                      } else {
                        setFallbackModelDraft("");
                      }
                    }}
                    style={{
                      backgroundColor: "var(--color-rpg-panel)",
                      color: "var(--color-rpg-text)",
                    }}
                    className="w-full p-2.5 rounded-xl border border-rpg-border bg-rpg-panel text-rpg-text text-sm focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition max-md:min-h-[44px]"
                  >
                    <option
                      value=""
                      style={{
                        backgroundColor: "var(--color-rpg-panel)",
                        color: "var(--color-rpg-text)",
                      }}
                    >
                      None (Pause on exhaustion)
                    </option>
                    {AI_PROVIDER_ORDER.filter(
                      (id) =>
                        id !== providerDraft &&
                        isProviderConfigured(id, providerDrafts[id]),
                    ).length > 0 && (
                      <optgroup label="Configured Ready Providers">
                        {AI_PROVIDER_ORDER.filter(
                          (id) =>
                            id !== providerDraft &&
                            isProviderConfigured(id, providerDrafts[id]),
                        ).map((id) => (
                          <option
                            key={`ready-${id}`}
                            value={id}
                            style={{
                              backgroundColor: "var(--color-rpg-panel)",
                              color: "var(--color-rpg-text)",
                            }}
                          >
                            ● {AI_PROVIDER_PRESETS[id].label} (Ready)
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {AI_PROVIDER_ORDER.filter(
                      (id) =>
                        id !== providerDraft &&
                        !isProviderConfigured(id, providerDrafts[id]),
                    ).length > 0 && (
                      <optgroup label="Other Providers (Needs Key)">
                        {AI_PROVIDER_ORDER.filter(
                          (id) =>
                            id !== providerDraft &&
                            !isProviderConfigured(id, providerDrafts[id]),
                        ).map((id) => (
                          <option
                            key={`unconf-${id}`}
                            value={id}
                            style={{
                              backgroundColor: "var(--color-rpg-panel)",
                              color: "var(--color-rpg-text)",
                            }}
                          >
                            {AI_PROVIDER_PRESETS[id].label} (Needs key)
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="fallback-model-input"
                    className="text-[13px] font-semibold text-rpg-text uppercase tracking-wider"
                  >
                    Backup Model Override
                  </label>
                  <input
                    id="fallback-model-input"
                    value={fallbackModelDraft}
                    disabled={!fallbackProviderDraft}
                    onChange={(event) =>
                      setFallbackModelDraft(event.target.value)
                    }
                    placeholder={
                      fallbackProviderDraft
                        ? AI_PROVIDER_PRESETS[fallbackProviderDraft]
                            .defaultModel || "Model name"
                        : "Select a backup provider first"
                    }
                    className="w-full p-2.5 rounded-xl border border-rpg-border bg-rpg-panel/60 text-rpg-text text-sm font-mono focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition disabled:opacity-45 max-md:min-h-[44px]"
                  />
                </div>
              </div>

              {/* Test Connection + Save Footer */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <button
                    type="button"
                    disabled={testingConnection}
                    onClick={() => void handleTestConnection()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rpg-border bg-rpg-panel px-3.5 py-2 text-[13px] font-semibold text-rpg-text hover:bg-rpg-panel-hover disabled:opacity-45 transition max-md:min-h-[44px]"
                  >
                    {testingConnection ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Zap className="h-3.5 w-3.5 text-rpg-accent" />
                    )}
                    {testingConnection ? "Testing..." : "Test Connection"}
                  </button>

                  {connectionTestResult && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-semibold ${
                        connectionTestResult.ok
                          ? "border-rpg-success/45 bg-rpg-success/10 text-rpg-success"
                          : "border-rpg-warning/45 bg-rpg-warning/10 text-rpg-warning"
                      }`}
                    >
                      {connectionTestResult.ok && (
                        <Check className="h-3 w-3 shrink-0" />
                      )}
                      {connectionTestResult.label}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 ml-auto">
                  <p className="hidden sm:block text-[12px] text-rpg-text-dimmed">
                    Keys stay local in this browser.
                  </p>
                  <button
                    type="button"
                    onClick={handleSaveSettings}
                    className="shrink-0 px-4 py-2 rounded-xl border border-rpg-accent/40 bg-rpg-accent/15 text-rpg-accent text-sm font-semibold hover:bg-rpg-accent/25 transition max-md:min-h-[44px]"
                  >
                    Save Settings
                  </button>
                </div>
              </div>
            </div>
          )}

          {!blueprintDraft && savedCheckpoint && (
            <div
              className={`rounded-xl border p-4 space-y-3 ${
                savedCheckpoint.lastError && !savedCheckpoint.pausedByUser
                  ? "border-rpg-warning/45 bg-rpg-warning/10"
                  : "border-rpg-accent/40 bg-rpg-accent/5"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1 min-w-0">
                  <div className="text-sm font-bold text-rpg-text">
                    {summarizeCheckpointStatus(savedCheckpoint)}
                  </div>
                  {savedCheckpoint.lastError && (
                    <p className="text-[13px] text-rpg-warning leading-relaxed">
                      {savedCheckpoint.lastError}
                    </p>
                  )}
                </div>
                <span className="shrink-0 rounded-full border border-rpg-border bg-rpg-panel px-2.5 py-1 text-[12px] font-mono text-rpg-text-dimmed">
                  Last:{" "}
                  {AI_PROVIDER_PRESETS[savedCheckpoint.providerUsed.providerId]
                    .label}{" "}
                  · {savedCheckpoint.providerUsed.model}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => void handleResumeCheckpoint(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rpg-accent/45 bg-rpg-accent/15 px-3.5 py-2 text-[13px] font-semibold text-rpg-accent hover:bg-rpg-accent/25 disabled:opacity-40 transition max-md:min-h-[44px]"
                >
                  <Play className="h-3.5 w-3.5" />
                  {(() => {
                    const nextIdx =
                      getFirstIncompletePhaseIndex(savedCheckpoint);
                    const total = savedCheckpoint.outlinePhases.length;
                    return total > 0 && nextIdx < total
                      ? `Resume Remaining (Phase ${nextIdx + 1}–${total})`
                      : "Resume Remaining";
                  })()}
                </button>

                {savedCheckpoint.accumulatedSkills.length > 0 && (
                  <button
                    type="button"
                    disabled={generating}
                    onClick={handlePreviewPartialCheckpoint}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rpg-border bg-rpg-panel px-3.5 py-2 text-[13px] font-semibold text-rpg-text hover:bg-rpg-panel-hover disabled:opacity-40 transition max-md:min-h-[44px]"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Preview Partial Blueprint (
                    {savedCheckpoint.accumulatedSkills.length} skills)
                  </button>
                )}

                {(savedCheckpoint.resumePayload.playlist ||
                  (savedCheckpoint.resumePayload.playlistVideos?.length ?? 0) >
                    0) &&
                  savedCheckpoint.outlinePhases.length === 0 && (
                    <button
                      type="button"
                      disabled={generating}
                      onClick={() => void handleUseLocalOutlineAndResume()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-panel px-3.5 py-2 text-[13px] font-semibold text-rpg-accent hover:bg-rpg-panel-hover disabled:opacity-40 transition max-md:min-h-[44px]"
                    >
                      <Zap className="h-3.5 w-3.5" />
                      Use Local Phase Outline
                    </button>
                  )}

                <button
                  type="button"
                  disabled={generating}
                  onClick={handleBuildLocally}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rpg-border bg-rpg-panel px-3.5 py-2 text-[13px] font-semibold text-rpg-text hover:bg-rpg-panel-hover disabled:opacity-40 transition max-md:min-h-[44px]"
                >
                  <Zap className="h-3.5 w-3.5 text-rpg-accent" />
                  Instant Local (0 AI Quota)
                </button>

                <button
                  type="button"
                  disabled={generating}
                  onClick={() => void handleDiscardCheckpoint()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red/35 bg-red/10 px-3 py-2 text-[13px] font-semibold text-red-400 hover:bg-red/20 disabled:opacity-40 transition max-md:min-h-[44px]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Discard Draft
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-rpg-border/60">
                <span className="text-[13px] font-semibold text-rpg-text">
                  Switch Provider / Model &amp; Resume:
                </span>
                <select
                  aria-label="Select alternate provider to resume"
                  value={switchProviderId}
                  disabled={generating}
                  onChange={(event) => {
                    const nextId = event.target.value as AIProviderId;
                    setSwitchProviderId(nextId);
                    setSwitchModelDraft(
                      savedConfig.providers[nextId].model.trim() ||
                        AI_PROVIDER_PRESETS[nextId].defaultModel,
                    );
                  }}
                  style={{
                    backgroundColor: "var(--color-rpg-panel)",
                    color: "var(--color-rpg-text)",
                  }}
                  className="rounded-lg border border-rpg-border bg-rpg-panel px-2.5 py-1.5 text-[13px] text-rpg-text focus:border-rpg-accent/60 focus:outline-none max-md:min-h-[44px]"
                >
                  {AI_PROVIDER_GROUPS.map((group) => (
                    <optgroup key={group.id} label={group.label}>
                      {group.providerIds.map((id) => {
                        const ready = isProviderConfigured(
                          id,
                          savedConfig.providers[id],
                        );
                        const modelLabel =
                          savedConfig.providers[id].model.trim() ||
                          AI_PROVIDER_PRESETS[id].defaultModel;
                        return (
                          <option
                            key={id}
                            value={id}
                            style={{
                              backgroundColor: "var(--color-rpg-panel)",
                              color: "var(--color-rpg-text)",
                            }}
                          >
                            {ready ? "● " : ""}
                            {AI_PROVIDER_PRESETS[id].label} ·{" "}
                            {modelLabel || "custom"}
                            {ready ? "" : " (needs key)"}
                          </option>
                        );
                      })}
                    </optgroup>
                  ))}
                </select>
                <input
                  type="text"
                  value={switchModelDraft}
                  disabled={generating}
                  onChange={(event) => setSwitchModelDraft(event.target.value)}
                  placeholder={
                    savedConfig.providers[switchProviderId].model.trim() ||
                    AI_PROVIDER_PRESETS[switchProviderId].defaultModel ||
                    "Model override"
                  }
                  aria-label="Alternate model name"
                  className="min-w-[160px] flex-1 rounded-lg border border-rpg-border bg-rpg-bg/75 px-2.5 py-1.5 text-[13px] font-mono text-rpg-text focus:border-rpg-accent/60 focus:outline-none max-md:min-h-[44px]"
                />
                <button
                  type="button"
                  disabled={
                    generating ||
                    !isProviderConfigured(
                      switchProviderId,
                      savedConfig.providers[switchProviderId],
                    )
                  }
                  onClick={() => void handleResumeCheckpoint(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/15 px-3 py-1.5 text-[13px] font-semibold text-rpg-accent hover:bg-rpg-accent/25 disabled:opacity-40 transition max-md:min-h-[44px]"
                >
                  <Play className="h-3.5 w-3.5" />
                  Switch &amp; Resume
                </button>
              </div>
            </div>
          )}

          {blueprintDraft ? (
            <BlueprintReviewPanel
              tree={blueprintDraft.tree}
              stats={blueprintDraft.stats}
              targetMin={isAutoSelected ? undefined : minSkills}
              targetMax={
                isAutoSelected
                  ? MAX_TREE_NODES
                  : (blueprintDraft.stats?.requestedMax ?? maxSkills)
              }
              customInstructions={sourceText}
              regenerating={generating}
              expanding={expandingBlueprint}
              onRenameTree={(nextTitle) =>
                setBlueprintDraft((prev) =>
                  prev
                    ? { ...prev, tree: renameBlueprintTree(prev.tree, nextTitle) }
                    : prev,
                )
              }
              onCycleChapterColor={(chapterId) =>
                setBlueprintDraft((prev) =>
                  prev
                    ? {
                        ...prev,
                        tree: cycleChapterColorToken(prev.tree, chapterId),
                      }
                    : prev,
                )
              }
              onRemoveNode={(nodeId) =>
                setBlueprintDraft((prev) =>
                  prev
                    ? { ...prev, tree: removeBlueprintNode(prev.tree, nodeId) }
                    : prev,
                )
              }
              onBreakLinearChains={() =>
                setBlueprintDraft((prev) => {
                  if (!prev) return prev;
                  const result = breakLinearChainsIntoParallelBranches(
                    prev.tree,
                  );
                  return { ...prev, tree: result.tree };
                })
              }
              onExpandBlueprint={handleExpandBlueprint}
              onChangeInstructions={(nextText) => {
                updateSourceText(nextText);
                setError("");
              }}
              onRegenerate={handleGenerate}
              onUpdateTree={(nextTree) =>
                setBlueprintDraft((prev) =>
                  prev ? { ...prev, tree: nextTree } : prev,
                )
              }
            />
          ) : (
            <div className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={ACCEPTED_FILE_TYPES}
                onChange={handleFilesUpload}
                className="hidden"
              />

              <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-5 items-start">
                {/* LEFT COLUMN: 1. Source Material */}
                <section className="space-y-3 min-w-0 overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-rpg-text uppercase tracking-wider">
                      1. Source Material
                    </span>
                    <span className="text-[13px] text-rpg-text-dimmed">
                      Mix files, videos &amp; text freely
                    </span>
                  </div>

                  {/* 4-Tab Segmented Switcher */}
                  <div
                    role="tablist"
                    aria-label="Source material composer"
                    className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-xl border border-rpg-border bg-rpg-bg/65 p-1"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeSourceTab === "files"}
                      onClick={() => setActiveSourceTab("files")}
                      className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[13px] font-semibold transition max-md:min-h-[44px] ${
                        activeSourceTab === "files"
                          ? "bg-rpg-panel text-rpg-accent shadow-sm border border-rpg-accent/40"
                          : "border border-transparent text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel/40"
                      }`}
                    >
                      <FileText className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        {docItems.length > 0
                          ? `Files (${docItems.length})`
                          : "Files"}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeSourceTab === "youtube"}
                      onClick={() => setActiveSourceTab("youtube")}
                      className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[13px] font-semibold transition max-md:min-h-[44px] ${
                        activeSourceTab === "youtube"
                          ? "bg-rpg-panel text-rpg-accent shadow-sm border border-rpg-accent/40"
                          : "border border-transparent text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel/40"
                      }`}
                    >
                      <Video className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        {youtubeItems.length > 0
                          ? `YouTube (${youtubeItems.length})`
                          : "YouTube"}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeSourceTab === "text"}
                      onClick={() => setActiveSourceTab("text")}
                      className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[13px] font-semibold transition max-md:min-h-[44px] ${
                        activeSourceTab === "text"
                          ? "bg-rpg-panel text-rpg-accent shadow-sm border border-rpg-accent/40"
                          : "border border-transparent text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel/40"
                      }`}
                    >
                      <span className="truncate">Paste Text</span>
                      {sourceText.trim().length > 0 && (
                        <span
                          title="Text / custom instructions active"
                          className="h-2 w-2 shrink-0 rounded-full bg-rpg-success"
                        />
                      )}
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeSourceTab === "templates"}
                      onClick={() => setActiveSourceTab("templates")}
                      className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[13px] font-semibold transition max-md:min-h-[44px] ${
                        activeSourceTab === "templates"
                          ? "bg-rpg-panel text-rpg-accent shadow-sm border border-rpg-accent/40"
                          : "border border-transparent text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel/40"
                      }`}
                    >
                      <Sparkles className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">Templates</span>
                    </button>
                  </div>

                  {/* Active Source Tab Panel */}
                  {activeSourceTab === "files" && (
                    <div className="min-h-[152px] rounded-xl border border-dashed border-rpg-border bg-rpg-panel/40 p-5 flex flex-col items-center justify-center text-center gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center justify-center gap-1.5 text-[14px] font-semibold text-rpg-text">
                          <Upload className="h-4 w-4 text-rpg-accent" />
                          <span>
                            {docItems.length > 0
                              ? "Add more study documents"
                              : "Upload PDF, Word, or Text"}
                          </span>
                        </div>
                        <p className="text-[13px] text-rpg-text-dimmed leading-relaxed">
                          Drag {ACCEPTED_FILE_EXTENSIONS} files onto this
                          window or choose files from your device.
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={extractBusy}
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/15 px-4 py-2 text-[13px] font-semibold text-rpg-accent transition hover:bg-rpg-accent/25 disabled:opacity-40 max-md:min-h-[44px]"
                      >
                        {extractBusy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Plus className="h-4 w-4" />
                        )}
                        {docItems.length > 0 ? "Add More Files" : "Choose Files"}
                      </button>

                      {extractBusy && (
                        <div className="w-full max-w-sm space-y-1.5 text-left">
                          <div className="flex items-center gap-2 text-[13px] text-rpg-text">
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-rpg-accent shrink-0" />
                            <span className="truncate">
                              Reading {extractProgress.fileName || "file"}
                              {extractProgress.total > 0
                                ? ` (page ${extractProgress.current} of ${extractProgress.total})`
                                : "…"}
                            </span>
                          </div>
                          {extractProgress.total > 0 && (
                            <div className="h-1.5 rounded-full bg-rpg-border overflow-hidden">
                              <div
                                className="h-full bg-rpg-accent transition-all duration-300"
                                style={{
                                  width: `${Math.round(
                                    (extractProgress.current /
                                      Math.max(1, extractProgress.total)) *
                                      100,
                                  )}%`,
                                }}
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {activeSourceTab === "youtube" && (
                    <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-4 space-y-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 text-[14px] font-semibold text-rpg-text">
                          <Video className="h-4 w-4 text-rpg-accent shrink-0" />
                          <span>Add YouTube Video or Playlist</span>
                        </div>
                        <p className="text-[13px] text-rpg-text-dimmed leading-relaxed">
                          Fetches chapters, durations, and full playlists (up to{" "}
                          {maxPlaylistVideos} videos). Attach multiple links or
                          combine with documents.
                        </p>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                        <div className="relative min-w-0 flex-1">
                          <Video className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-rpg-accent" />
                          <input
                            type="url"
                            value={youtubeUrlDraft}
                            disabled={youtubeAddBusy}
                            onChange={(event) => {
                              setYoutubeUrlDraft(event.target.value);
                              setPendingCombinedYouTube(null);
                            }}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") {
                                event.preventDefault();
                                void handleSubmitYouTubeBar();
                              }
                            }}
                            aria-label="YouTube video or playlist URL"
                            placeholder="https://youtube.com/watch?v=... or playlist?list=..."
                            className="w-full rounded-lg border border-rpg-border bg-rpg-bg/75 py-2 pr-3 pl-9 text-sm text-rpg-text focus:border-rpg-accent/60 focus:outline-none focus:ring-1 focus:ring-rpg-accent transition max-md:min-h-[44px]"
                          />
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={youtubeAddBusy || !youtubeUrlDraft.trim()}
                            onClick={() => void handleSubmitYouTubeBar()}
                            className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/15 px-4 py-2 text-[13px] font-semibold text-rpg-accent transition hover:bg-rpg-accent/25 disabled:cursor-not-allowed disabled:opacity-40 max-md:min-h-[44px]"
                          >
                            {youtubeAddBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Plus className="h-3.5 w-3.5" />
                            )}
                            Add
                          </button>
                          {youtubeAddBusy && (
                            <button
                              type="button"
                              onClick={handleCancelYouTubeFetch}
                              className="inline-flex items-center justify-center gap-1 rounded-lg border border-red/40 bg-red/10 px-3 py-2 text-[13px] font-semibold text-red-400 transition hover:bg-red/20 max-md:min-h-[44px]"
                            >
                              <X className="h-3.5 w-3.5" />
                              Cancel
                            </button>
                          )}
                        </div>
                      </div>

                      {youtubeAddBusy && youtubeFetchStatus && (
                        <div className="flex items-center gap-2 text-[13px] text-rpg-accent">
                          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                          <span className="truncate">{youtubeFetchStatus}</span>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-rpg-text-dimmed pt-0.5">
                        <label
                          htmlFor="max-playlist-videos-tab"
                          className="flex items-center gap-2"
                        >
                          <span>Max playlist videos:</span>
                          <select
                            id="max-playlist-videos-tab"
                            value={maxPlaylistVideos}
                            disabled={youtubeAddBusy}
                            onChange={(event) =>
                              setMaxPlaylistVideos(Number(event.target.value))
                            }
                            style={{
                              backgroundColor: "var(--color-rpg-panel)",
                              color: "var(--color-rpg-text)",
                            }}
                            className="rounded-lg border border-rpg-border bg-rpg-panel px-2.5 py-1.5 text-[13px] text-rpg-text focus:border-rpg-accent/60 focus:outline-none"
                          >
                            <option
                              value={500}
                              style={{
                                backgroundColor: "var(--color-rpg-panel)",
                                color: "var(--color-rpg-text)",
                              }}
                            >
                              All (up to 500)
                            </option>
                            <option
                              value={350}
                              style={{
                                backgroundColor: "var(--color-rpg-panel)",
                                color: "var(--color-rpg-text)",
                              }}
                            >
                              350
                            </option>
                            <option
                              value={200}
                              style={{
                                backgroundColor: "var(--color-rpg-panel)",
                                color: "var(--color-rpg-text)",
                              }}
                            >
                              200
                            </option>
                            <option
                              value={100}
                              style={{
                                backgroundColor: "var(--color-rpg-panel)",
                                color: "var(--color-rpg-text)",
                              }}
                            >
                              100
                            </option>
                          </select>
                        </label>
                      </div>

                      {pendingCombinedYouTube?.isAmbiguous && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rpg-accent/35 bg-rpg-accent/5 px-3 py-2 text-[13px]">
                          <span className="text-rpg-text-dimmed">
                            This URL has both a video and playlist:
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={youtubeAddBusy}
                              onClick={() =>
                                void attachYouTubeUrl(
                                  pendingCombinedYouTube.singleVideoUrl ??
                                    youtubeUrlDraft,
                                  "video",
                                )
                              }
                              className="rounded-md border border-rpg-accent/40 bg-rpg-accent/15 px-2.5 py-1 text-[13px] font-semibold text-rpg-accent hover:bg-rpg-accent/25 max-md:min-h-[44px]"
                            >
                              Import Single Video
                            </button>
                            <button
                              type="button"
                              disabled={youtubeAddBusy}
                              onClick={() =>
                                void attachYouTubeUrl(
                                  pendingCombinedYouTube.playlistUrl ??
                                    youtubeUrlDraft,
                                  "playlist",
                                )
                              }
                              className="rounded-md border border-rpg-accent/40 bg-rpg-accent/15 px-2.5 py-1 text-[13px] font-semibold text-rpg-accent hover:bg-rpg-accent/25 max-md:min-h-[44px]"
                            >
                              Import Full Playlist
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {activeSourceTab === "templates" && (
                    <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-3.5 space-y-2.5">
                      <div className="space-y-0.5">
                        <span className="text-[13px] font-semibold text-rpg-text">
                          No-AI Starter Templates
                        </span>
                        <p className="text-[12px] text-rpg-text-dimmed">
                          Launch straight into the editable Blueprint Workshop
                          with zero uploads and zero AI calls.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 gap-2">
                        {STARTER_TEMPLATES.map((tpl) => (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => handleLoadStarterTemplate(tpl.id)}
                            className="flex items-center justify-between gap-3 rounded-xl border border-rpg-border bg-rpg-bg/70 p-3 text-left transition hover:border-rpg-accent/50 hover:bg-rpg-panel-hover max-md:min-h-[44px]"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="text-[13px] font-semibold text-rpg-text">
                                {tpl.label}
                              </div>
                              <div className="text-[12px] text-rpg-text-dimmed truncate">
                                {tpl.subtitle}
                              </div>
                            </div>
                            <span className="shrink-0 rounded-full border border-rpg-border bg-rpg-panel px-2.5 py-0.5 text-[12px] font-mono text-rpg-text-dimmed">
                              {tpl.phaseCount}P · {tpl.nodeCount}N
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeSourceTab === "text" && (
                    <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[13px] font-semibold text-rpg-text">
                          {hasAttachedSources
                            ? "Custom AI Instructions (Optional Focus)"
                            : "Syllabus, Outline, or Notes"}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {!hasAttachedSources && (
                            <button
                              type="button"
                              onClick={() => {
                                updateSourceText(OUTLINE_SYNTAX_EXAMPLE);
                                setError("");
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-rpg-border bg-rpg-bg/70 px-2.5 py-1 text-[12px] font-semibold text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover transition max-md:min-h-[44px]"
                            >
                              Insert Outline Syntax Example
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={handleOpenSavePreset}
                            disabled={!sourceText.trim()}
                            className="inline-flex items-center gap-1 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 px-2.5 py-1 text-[13px] font-semibold text-rpg-accent transition hover:bg-rpg-accent/20 disabled:cursor-not-allowed disabled:opacity-40 max-md:min-h-[44px]"
                          >
                            <BookmarkPlus className="h-3.5 w-3.5 shrink-0" />
                            Save Custom Preset
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {BUILT_IN_INSTRUCTION_CHIPS.map((chip) => {
                          const active = isInstructionSnippetActive(
                            sourceText,
                            chip.text,
                          );
                          return (
                            <button
                              key={chip.id}
                              type="button"
                              onClick={() =>
                                handleApplyInstructionChip(chip.text)
                              }
                              aria-pressed={active}
                              className={`rounded-lg border px-2.5 py-1 text-[13px] font-medium transition max-md:min-h-[44px] ${
                                active
                                  ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                                  : "border-rpg-border bg-rpg-bg/50 text-rpg-text-dimmed hover:bg-rpg-panel-hover hover:text-rpg-text"
                              }`}
                            >
                              {chip.label}
                            </button>
                          );
                        })}

                        {generatorPrefs.presets.map((preset) => {
                          const active = isInstructionSnippetActive(
                            sourceText,
                            preset.text,
                          );
                          return (
                            <span
                              key={preset.id}
                              className={`inline-flex items-center rounded-lg border text-[13px] font-medium transition ${
                                active
                                  ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                                  : "border-rpg-border bg-rpg-bg/50 text-rpg-text-dimmed"
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  handleApplyInstructionChip(preset.text)
                                }
                                aria-pressed={active}
                                title={preset.text}
                                className="px-2.5 py-1 hover:text-rpg-text max-md:min-h-[44px]"
                              >
                                {preset.label}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleDeleteCustomPreset(preset.id)
                                }
                                aria-label={`Delete preset ${preset.label}`}
                                title="Delete saved preset"
                                className="pr-2 pl-0.5 py-1 text-rpg-text-dimmed hover:text-rpg-text max-md:min-h-[44px] max-md:min-w-[32px]"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </span>
                          );
                        })}
                      </div>

                      {presetSaveOpen && (
                        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-rpg-accent/35 bg-rpg-accent/5 p-2.5">
                          <input
                            type="text"
                            value={presetLabelDraft}
                            onChange={(event) =>
                              setPresetLabelDraft(event.target.value)
                            }
                            placeholder="Preset name..."
                            aria-label="Custom preset name"
                            className="min-w-[160px] flex-1 rounded-lg border border-rpg-border bg-rpg-bg/80 px-3 py-1.5 text-sm text-rpg-text focus:border-rpg-accent/60 focus:outline-none max-md:min-h-[44px]"
                          />
                          <button
                            type="button"
                            onClick={handleConfirmSavePreset}
                            className="rounded-lg border border-rpg-accent/40 bg-rpg-accent/15 px-3 py-1.5 text-[13px] font-semibold text-rpg-accent hover:bg-rpg-accent/25 max-md:min-h-[44px]"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPresetSaveOpen(false);
                              setPresetLabelDraft("");
                            }}
                            className="rounded-lg border border-rpg-border bg-rpg-panel/60 px-3 py-1.5 text-[13px] text-rpg-text-dimmed hover:text-rpg-text max-md:min-h-[44px]"
                          >
                            Cancel
                          </button>
                        </div>
                      )}

                      <textarea
                        value={sourceText}
                        onChange={(e) => {
                          updateSourceText(e.target.value);
                          setError("");
                        }}
                        onPaste={handleSourcePaste}
                        className="w-full min-h-[164px] p-3.5 rounded-xl border border-rpg-border bg-rpg-bg/65 text-rpg-text text-sm leading-relaxed focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
                        placeholder={
                          hasAttachedSources
                            ? "Focus on recurrence relations and skip proofs...\n\nBuild the curriculum in the attached queue order."
                            : "Paste a syllabus, course outline, or YouTube URL here...\n\nExample:\n1. Relational Databases\n2. SQL Queries\n3. Joins & Aggregations"
                        }
                      />

                      {hasAttachedSources && (
                        <p className="text-[13px] text-rpg-text-dimmed">
                          Attached sources are queued below; this text guides
                          what the AI extracts from them.
                        </p>
                      )}

                      {!hasAttachedSources && parsedYouTubeSource?.isAmbiguous && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rpg-accent/35 bg-rpg-accent/5 px-3 py-2 text-[13px]">
                          <span className="text-rpg-text-dimmed">
                            Link has both a video and playlist:
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setYoutubeImportChoice("video")}
                              aria-pressed={youtubeImportChoice === "video"}
                              className={`rounded-md border px-2.5 py-1 text-[13px] font-semibold transition max-md:min-h-[44px] ${
                                youtubeImportChoice === "video"
                                  ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                                  : "border-rpg-border bg-rpg-panel/60 text-rpg-text-dimmed hover:text-rpg-text"
                              }`}
                            >
                              Import Single Video
                            </button>
                            <button
                              type="button"
                              onClick={() => setYoutubeImportChoice("playlist")}
                              aria-pressed={youtubeImportChoice === "playlist"}
                              className={`rounded-md border px-2.5 py-1 text-[13px] font-semibold transition max-md:min-h-[44px] ${
                                youtubeImportChoice === "playlist"
                                  ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                                  : "border-rpg-border bg-rpg-panel/60 text-rpg-text-dimmed hover:text-rpg-text"
                              }`}
                            >
                              Import Full Playlist
                            </button>
                            <button
                              type="button"
                              disabled={youtubeAddBusy}
                              onClick={() =>
                                attachYouTubeUrl(
                                  sourceText,
                                  youtubeImportChoice,
                                  true,
                                )
                              }
                              className="rounded-md border border-rpg-accent/40 bg-rpg-accent/15 px-2.5 py-1 text-[13px] font-semibold text-rpg-accent transition hover:bg-rpg-accent/25 disabled:opacity-40 max-md:min-h-[44px]"
                            >
                              {youtubeAddBusy
                                ? "Attaching..."
                                : "Attach as YouTube Card"}
                            </button>
                          </div>
                        </div>
                      )}

                      {!hasAttachedSources &&
                      !parsedYouTubeSource?.isAmbiguous &&
                      (detectedPlaylist || detectedYouTubeUrl) ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rpg-accent/35 bg-rpg-accent/5 px-3 py-2 text-[13px]">
                          <span className="flex items-center gap-1.5 text-rpg-accent">
                            <Video className="h-3.5 w-3.5 shrink-0" />
                            {detectedPlaylist
                              ? "YouTube playlist detected in text"
                              : "YouTube video detected in text"}
                          </span>
                          <button
                            type="button"
                            disabled={youtubeAddBusy}
                            onClick={() =>
                              attachYouTubeUrl(
                                detectedPlaylist
                                  ? detectedPlaylist.cleanUrl
                                  : detectedYouTubeUrl!,
                                detectedPlaylist ? "playlist" : "video",
                                true,
                              )
                            }
                            className="rounded-md border border-rpg-accent/40 bg-rpg-accent/15 px-2.5 py-1 text-[13px] font-semibold text-rpg-accent transition hover:bg-rpg-accent/25 disabled:opacity-40 max-md:min-h-[44px]"
                          >
                            {youtubeAddBusy
                              ? "Attaching..."
                              : "Attach as YouTube Card"}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  )}

                  {/* Unified Attached Sources Queue */}
                  {hasAttachedSources && (
                    <div className="space-y-3 pt-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[13px] font-semibold text-rpg-text uppercase tracking-wider">
                          Attached Sources ({attachedSources.length})
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={extractBusy || youtubeAddBusy}
                            onClick={() => fileInputRef.current?.click()}
                            className="flex items-center gap-1 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 px-2.5 py-1.5 text-[13px] font-semibold text-rpg-accent transition hover:bg-rpg-accent/20 disabled:opacity-40 max-md:min-h-[44px]"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Add Files
                          </button>
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        {attachedSources.map((item, index) =>
                          isYouTubeQueueItem(item) ? (
                            <AttachedYouTubeCard
                              key={item.id}
                              item={item}
                              index={index}
                              totalCount={attachedSources.length}
                              busy={extractBusy || youtubeAddBusy}
                              onPreview={() => setPreviewYouTubeId(item.id)}
                              onMoveUp={() => handleMoveItem(index, "up")}
                              onMoveDown={() => handleMoveItem(index, "down")}
                              onRemove={() => handleRemoveItem(item.id)}
                              onToggleChapter={(startSec) =>
                                handleToggleYouTubeChapter(item.id, startSec)
                              }
                              onSelectAllChapters={() =>
                                handleSelectAllYouTubeChapters(item.id)
                              }
                              onClearChapters={() =>
                                handleClearYouTubeChapters(item.id)
                              }
                              onSetTimeRange={(startSec, endSec) =>
                                handleSetYouTubeTimeRange(
                                  item.id,
                                  startSec,
                                  endSec,
                                )
                              }
                              onTogglePlaylistVideo={(vid) =>
                                handleTogglePlaylistVideo(item.id, vid)
                              }
                              onSelectAllVideos={() =>
                                handleSelectAllPlaylistVideos(item.id)
                              }
                              onClearVideos={() =>
                                handleClearPlaylistVideos(item.id)
                              }
                              onChangeManualNotes={(notes) =>
                                handleChangeYouTubeManualNotes(item.id, notes)
                              }
                            />
                          ) : (
                            <AttachedSourceCard
                              key={item.id}
                              item={item}
                              index={index}
                              totalCount={attachedSources.length}
                              busy={extractBusy || youtubeAddBusy}
                              onPreview={() => setPreviewItemId(item.id)}
                              onOpenInNewTab={() =>
                                handleOpenFileInNewTab(item)
                              }
                              onMoveUp={() => handleMoveItem(index, "up")}
                              onMoveDown={() => handleMoveItem(index, "down")}
                              onRemove={() => handleRemoveItem(item.id)}
                              onTogglePage={(page) =>
                                toggleItemPage(item.id, page)
                              }
                              onSetRange={(from, to) =>
                                setItemPageRange(item.id, from, to)
                              }
                            />
                          ),
                        )}
                      </div>

                      {hasPdfFiles && (
                        <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[13px] font-semibold text-rpg-text">
                              PDF Mode
                            </span>
                            {anyPdfAutoVision && pdfModeChoice === null && (
                              <span className="ml-2 text-[13px] text-rpg-accent inline-flex items-center gap-1">
                                <Sparkles className="h-3 w-3" />
                                Auto Vision
                              </span>
                            )}
                          </div>
                          <div className="inline-flex items-center rounded-lg border border-rpg-border bg-rpg-panel/50">
                            <button
                              type="button"
                              onClick={() => setPdfModeChoice("smart-text")}
                              disabled={extractBusy}
                              aria-pressed={effectivePdfMode === "smart-text"}
                              className={`px-3 py-1.5 rounded-l-md text-[13px] font-semibold transition max-md:min-h-[44px] ${
                                effectivePdfMode === "smart-text"
                                  ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                                  : "border-transparent text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover"
                              }`}
                            >
                              Smart Text
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPdfModeChoice("vision-native-pdf")
                              }
                              disabled={extractBusy || !providerSupportsVision}
                              aria-pressed={
                                effectivePdfMode === "vision-native-pdf"
                              }
                              className={`px-3 py-1.5 rounded-r-md text-[13px] font-semibold transition max-md:min-h-[44px] ${
                                effectivePdfMode === "vision-native-pdf"
                                  ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                                  : "border-transparent text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover"
                              } ${
                                !providerSupportsVision
                                  ? "opacity-50 cursor-not-allowed"
                                  : ""
                              }`}
                              title={
                                providerSupportsVision
                                  ? "Vision / Native PDF (Best for Math, Diagrams & Scans)"
                                  : "Vision input not supported by your selected provider"
                              }
                            >
                              Vision / Native PDF
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Combined Summary Footer Bar + Guardrail */}
                      <div className="rounded-xl border border-rpg-border bg-rpg-bg/70 px-3.5 py-2.5 space-y-2">
                        <div className="text-[13px] font-semibold text-rpg-text">
                          {queueSummary.fileCount} source
                          {queueSummary.fileCount === 1 ? "" : "s"} attached
                          {queueSummary.docCount > 0
                            ? ` · ${queueSummary.totalUnitsCount.toLocaleString()} ${queueSummary.unitLabel}`
                            : ""}
                          {queueSummary.youtubeCount > 0
                            ? ` · ${queueSummary.selectedYouTubeUnits} video topic${queueSummary.selectedYouTubeUnits === 1 ? "" : "s"}${
                                queueSummary.selectedWatchSeconds > 0
                                  ? ` (${formatWatchDuration(queueSummary.selectedWatchSeconds)})`
                                  : ""
                              }`
                            : ""}
                          {compressedPlaylistStats
                            ? ` · ~${compressedPlaylistStats.compressedTokens.toLocaleString()} compressed playlist tokens (saved ~${Math.max(0, compressedPlaylistStats.rawTokens - compressedPlaylistStats.compressedTokens).toLocaleString()} vs verbose)`
                            : ` · ~${queueSummary.totalEstimatedTokens.toLocaleString()} tokens`}
                        </div>
                        {generationGuardrail.isLargeUpload && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rpg-warning/40 bg-rpg-warning/10 px-3 py-2 text-[13px] text-rpg-warning">
                            <div className="flex min-w-0 flex-1 items-start gap-2">
                              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                              <span>{generationGuardrail.message}</span>
                            </div>
                            {pdfItems.some(
                              (item) => item.document.outline.length > 0,
                            ) && (
                              <button
                                type="button"
                                onClick={handleKeepSelectedChapters}
                                className="shrink-0 rounded-md border border-rpg-warning/50 bg-rpg-bg/70 px-2.5 py-1 text-[13px] font-semibold text-rpg-warning transition hover:bg-rpg-warning/20 max-md:min-h-[44px]"
                              >
                                Keep Only Selected Chapters
                              </button>
                            )}
                          </div>
                        )}
                        {guardrailHint && (
                          <p className="text-[13px] text-rpg-text-dimmed">
                            {guardrailHint}
                          </p>
                        )}
                        {providerLimitWarning &&
                          !generationGuardrail.geminiInlineFallback && (
                            <div className="flex items-start gap-2 rounded-lg border border-rpg-warning/40 bg-rpg-warning/10 px-3 py-2 text-[13px] text-rpg-warning">
                              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                              <span>{providerLimitWarning}</span>
                            </div>
                          )}
                      </div>
                    </div>
                  )}
                </section>

                {/* RIGHT COLUMN: 2. Tree Structure & Size */}
                <section className="space-y-3 min-w-0 overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-rpg-text uppercase tracking-wider">
                      2. Tree Structure &amp; Size
                    </span>
                  </div>

                  {/* Generation Style Selector (2x2 pill grid + playlist mode) */}
                  <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-3.5 space-y-2.5 min-w-0 overflow-hidden">
                    <div className="flex items-center gap-1.5 text-[13px] font-semibold text-rpg-text uppercase tracking-wider">
                      <Sparkles className="h-3.5 w-3.5 text-rpg-accent" />
                      Generation Style
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {[
                        ...(hasAttachedYouTube ||
                        (!hasAttachedSources &&
                          Boolean(detectedPlaylist || detectedYouTubeUrl))
                          ? [
                              { id: "course-roadmap", label: "Course Roadmap" },
                              { id: "code-along", label: "Code-Along Project" },
                              {
                                id: "fast-digest",
                                label: "Fast Concept Digest",
                              },
                            ]
                          : []),
                        ...(hasAttachedFiles ||
                        (!hasAttachedYouTube &&
                          (hasAttachedSources ||
                            (!detectedPlaylist && !detectedYouTubeUrl)))
                          ? [
                              {
                                id: "concept-roadmap",
                                label: "Concept Roadmap",
                              },
                              {
                                id: "problem-set",
                                label: "Problem Set / Homework",
                              },
                              { id: "exam-cram", label: "Exam Cram Guide" },
                              {
                                id: "textbook-chapters",
                                label: "Textbook Chapters",
                              },
                            ]
                          : []),
                      ].map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            setDocumentType(preset.id as PdfDocumentType)
                          }
                          aria-pressed={documentType === preset.id}
                          className={`rounded-lg border px-3 py-2 text-left text-[13px] font-semibold transition max-md:min-h-[44px] ${
                            documentType === preset.id
                              ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                              : "border-rpg-border bg-rpg-bg/50 text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover"
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                    <p className="text-[13px] text-rpg-text-dimmed leading-relaxed">
                      {documentTypeStyleHint(documentType)}
                    </p>

                    {hasPlaylistSource && (
                      <div className="border-t border-rpg-border/60 pt-2.5 space-y-2">
                        <div className="text-[13px] font-semibold uppercase tracking-wider text-rpg-text">
                          Playlist Structure Mode
                        </div>
                        <div className="grid grid-cols-1 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPlaylistMode("concept-roadmap")}
                            aria-pressed={playlistMode === "concept-roadmap"}
                            className={`rounded-lg border px-3 py-2 text-left text-[13px] font-semibold transition max-md:min-h-[44px] ${
                              playlistMode === "concept-roadmap"
                                ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                                : "border-rpg-border bg-rpg-bg/50 text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover"
                            }`}
                          >
                            Concept Roadmap (AI-Curated)
                          </button>
                          <button
                            type="button"
                            onClick={() => setPlaylistMode("every-video")}
                            aria-pressed={playlistMode === "every-video"}
                            className={`rounded-lg border px-3 py-2 text-left text-[13px] font-semibold transition max-md:min-h-[44px] ${
                              playlistMode === "every-video"
                                ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                                : "border-rpg-border bg-rpg-bg/50 text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover"
                            }`}
                          >
                            Every Video (1:1 Branching Phases)
                          </button>
                        </div>
                        <p className="text-[13px] text-rpg-text-dimmed leading-relaxed">
                          {playlistMode === "every-video"
                            ? "Guarantees 100% of selected playlist videos become nodes across colored Phase Zones with branching concept→practice edges."
                            : "Synthesizes topics across phases into your chosen Min–Max Skills range (batched cleanly for >50-video playlists)."}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Skill Count Range (Min – Max) */}
                  <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-3.5 space-y-3 min-w-0 overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-rpg-text uppercase tracking-wider">
                        Skill Count Range
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        {showAutoOption && (
                          <button
                            type="button"
                            onClick={() =>
                              setAutoMode(isAutoSelected ? "off" : "auto")
                            }
                            aria-pressed={isAutoSelected}
                            className={`min-h-[30px] max-md:min-h-[44px] px-2.5 rounded-lg border text-[13px] font-semibold transition ${
                              isAutoSelected
                                ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                                : "border-rpg-border bg-rpg-panel/60 text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover"
                            }`}
                          >
                            {detectedPlaylist
                              ? "Auto (Full Playlist)"
                              : "Auto (Timestamps)"}
                          </button>
                        )}
                        {!isAutoSelected && (
                          <span className="rounded-md border border-rpg-accent/35 bg-rpg-accent/10 px-2 py-0.5 font-mono text-[13px] font-bold tabular-nums text-rpg-accent">
                            {minSkills}–{maxSkills}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Preset Pills */}
                    <div className="flex flex-wrap gap-1.5">
                      {SKILL_GRANULARITY_PRESETS.map((preset) => {
                        const isActive =
                          !isAutoSelected &&
                          minSkills === preset.min &&
                          maxSkills === preset.max;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() =>
                              updateSkillRange(preset.min, preset.max, "max")
                            }
                            aria-pressed={isActive}
                            className={`rounded-lg border px-2.5 py-1.5 text-[13px] font-semibold transition max-md:min-h-[44px] ${
                              isActive
                                ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                                : "border-rpg-border bg-rpg-bg/50 text-rpg-text-dimmed hover:bg-rpg-panel-hover hover:text-rpg-text"
                            }`}
                          >
                            {preset.label}{" "}
                            <span className="font-mono opacity-80">
                              {preset.min}–{preset.max}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {recommendedRange && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rpg-accent/30 bg-rpg-accent/5 px-3 py-2 text-[13px]">
                        <span className="text-rpg-text-dimmed">
                          Recommended:{" "}
                          <strong className="font-mono text-rpg-accent">
                            {recommendedRange.min}–{recommendedRange.max}
                          </strong>{" "}
                          skills
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateSkillRange(
                              recommendedRange.min,
                              recommendedRange.max,
                              "max",
                            )
                          }
                          className="shrink-0 rounded-md border border-rpg-accent/40 bg-rpg-accent/15 px-2.5 py-1 text-[13px] font-semibold text-rpg-accent transition hover:bg-rpg-accent/25 max-md:min-h-[44px]"
                        >
                          Apply
                        </button>
                      </div>
                    )}

                    {/* Synchronized Min & Max Sliders + Numeric Inputs */}
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5 min-w-0">
                      <div className="space-y-1.5 rounded-lg border border-rpg-border/70 bg-rpg-bg/50 p-2.5 min-w-0 overflow-hidden">
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <label
                            htmlFor="min-skills-input"
                            className="text-[13px] font-semibold text-rpg-text shrink-0"
                          >
                            Min Skills
                          </label>
                          <SkillCountNumberInput
                            id="min-skills-input"
                            label="Minimum skills"
                            value={minSkills}
                            onCommit={(val) =>
                              updateSkillRange(val, maxSkills, "min")
                            }
                          />
                        </div>
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono text-[12px] text-rpg-text-dimmed shrink-0">
                            5
                          </span>
                          <input
                            id="min-skills-slider"
                            type="range"
                            min={MIN_SKILL_COUNT_LIMIT}
                            max={MAX_SKILL_COUNT_LIMIT}
                            step={5}
                            value={minSkills}
                            onChange={(event) =>
                              updateSkillRange(
                                Number(event.target.value),
                                maxSkills,
                                "min",
                              )
                            }
                            aria-label="Minimum skills slider"
                            style={{ accentColor: "var(--color-rpg-accent)" }}
                            className={`h-1.5 max-md:h-6 min-w-0 w-full flex-1 cursor-pointer transition-opacity ${
                              isAutoSelected ? "opacity-55 hover:opacity-100" : ""
                            }`}
                          />
                          <span className="font-mono text-[12px] text-rpg-text-dimmed shrink-0">
                            350
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1.5 rounded-lg border border-rpg-border/70 bg-rpg-bg/50 p-2.5 min-w-0 overflow-hidden">
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <label
                            htmlFor="max-skills-input"
                            className="text-[13px] font-semibold text-rpg-text shrink-0"
                          >
                            Max Skills
                          </label>
                          <SkillCountNumberInput
                            id="max-skills-input"
                            label="Maximum skills"
                            value={maxSkills}
                            onCommit={(val) =>
                              updateSkillRange(minSkills, val, "max")
                            }
                          />
                        </div>
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono text-[12px] text-rpg-text-dimmed shrink-0">
                            5
                          </span>
                          <input
                            id="max-skills-slider"
                            type="range"
                            min={MIN_SKILL_COUNT_LIMIT}
                            max={MAX_SKILL_COUNT_LIMIT}
                            step={5}
                            value={maxSkills}
                            onChange={(event) =>
                              updateSkillRange(
                                minSkills,
                                Number(event.target.value),
                                "max",
                              )
                            }
                            aria-label="Maximum skills slider"
                            style={{ accentColor: "var(--color-rpg-accent)" }}
                            className={`h-1.5 max-md:h-6 min-w-0 w-full flex-1 cursor-pointer transition-opacity ${
                              isAutoSelected ? "opacity-55 hover:opacity-100" : ""
                            }`}
                          />
                          <span className="font-mono text-[12px] text-rpg-text-dimmed shrink-0">
                            350
                          </span>
                        </div>
                      </div>
                    </div>

                    <p className="text-[13px] text-rpg-text-dimmed">
                      {detectedPlaylist && !hasAttachedSources
                        ? isAutoSelected
                          ? "Auto uses the full playlist (up to 350)."
                          : `Playlist target: ${minSkills}–${maxSkills} skills.`
                        : detectedYouTubeUrl && !hasAttachedSources
                          ? isAutoSelected
                            ? "Auto inspects study timestamps first (up to 350)."
                            : `Target: ${minSkills}–${maxSkills} atomic skills.`
                          : singleAttachedYouTube && isAutoSelected
                            ? "Auto sizes skills from selected YouTube items."
                            : `Enforces ${minSkills}–${maxSkills} skills across 5–350 range.`}
                    </p>
                  </div>

                  {/* Collapsible Advanced Options */}
                  <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 overflow-hidden min-w-0">
                    <button
                      type="button"
                      onClick={() => setAdvancedOpen((open) => !open)}
                      aria-expanded={advancedOpen}
                      className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-rpg-panel-hover/60 transition max-md:min-h-[44px] min-w-0"
                    >
                      <span className="text-[13px] font-semibold text-rpg-text shrink-0">
                        Advanced Options
                      </span>
                      <span className="flex items-center gap-1.5 text-[13px] text-rpg-text-dimmed min-w-0">
                        <span className="truncate">
                          Auto-expand {autoExpandMin ? "ON" : "OFF"} · Max{" "}
                          {maxPlaylistVideos}
                          {fastLocalOutline ? " · Fast outline" : ""}
                        </span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 transition-transform duration-150 ${
                            advancedOpen ? "rotate-180" : ""
                          }`}
                        />
                      </span>
                    </button>

                    {advancedOpen && (
                      <div className="border-t border-rpg-border/60 px-3.5 py-3 space-y-3 bg-rpg-bg/35">
                        <label className="flex items-start gap-2.5 text-[13px] text-rpg-text-dimmed cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={autoExpandMin}
                            disabled={isAutoSelected}
                            onChange={(event) =>
                              toggleAutoExpandPreference(event.target.checked)
                            }
                            style={{ accentColor: "var(--color-rpg-accent)" }}
                            className="mt-0.5 h-4 w-4 shrink-0"
                          />
                          <span>
                            <strong className="font-medium text-rpg-text">
                              Auto-expand if under minimum
                            </strong>{" "}
                            — runs up to 2 targeted expansion passes when the
                            first draft is under {minSkills} skills.
                          </span>
                        </label>

                        <label className="flex items-start gap-2.5 text-[13px] text-rpg-text-dimmed cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={fastLocalOutline}
                            onChange={(event) =>
                              toggleFastLocalOutlinePreference(
                                event.target.checked,
                              )
                            }
                            style={{ accentColor: "var(--color-rpg-accent)" }}
                            className="mt-0.5 h-4 w-4 shrink-0"
                          />
                          <span>
                            <strong className="font-medium text-rpg-text">
                              Fast Local Phase Outline
                            </strong>{" "}
                            — groups 100+ video playlists into colored phases
                            locally in &lt;20ms before AI batching.
                          </span>
                        </label>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                          <label
                            htmlFor="max-playlist-videos-adv"
                            className="font-medium text-rpg-text"
                          >
                            Max playlist videos
                          </label>
                          <select
                            id="max-playlist-videos-adv"
                            value={maxPlaylistVideos}
                            disabled={youtubeAddBusy}
                            onChange={(event) =>
                              setMaxPlaylistVideos(Number(event.target.value))
                            }
                            style={{
                              backgroundColor: "var(--color-rpg-panel)",
                              color: "var(--color-rpg-text)",
                            }}
                            className="rounded-lg border border-rpg-border bg-rpg-panel px-2.5 py-1.5 text-[13px] text-rpg-text focus:border-rpg-accent/60 focus:outline-none"
                          >
                            <option
                              value={500}
                              style={{
                                backgroundColor: "var(--color-rpg-panel)",
                                color: "var(--color-rpg-text)",
                              }}
                            >
                              All (up to 500)
                            </option>
                            <option
                              value={350}
                              style={{
                                backgroundColor: "var(--color-rpg-panel)",
                                color: "var(--color-rpg-text)",
                              }}
                            >
                              350
                            </option>
                            <option
                              value={200}
                              style={{
                                backgroundColor: "var(--color-rpg-panel)",
                                color: "var(--color-rpg-text)",
                              }}
                            >
                              200
                            </option>
                            <option
                              value={100}
                              style={{
                                backgroundColor: "var(--color-rpg-panel)",
                                color: "var(--color-rpg-text)",
                              }}
                            >
                              100
                            </option>
                          </select>
                        </div>

                        {activeSourceTab !== "text" && (
                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-rpg-border/50 text-[13px]">
                            <span className="text-rpg-text-dimmed">
                              {sourceText.trim()
                                ? "Custom AI focus instructions active"
                                : "Want custom focus or presets?"}
                            </span>
                            <button
                              type="button"
                              onClick={() => setActiveSourceTab("text")}
                              className="shrink-0 font-semibold text-rpg-accent hover:underline"
                            >
                              {sourceText.trim()
                                ? "Edit Instructions"
                                : "Add Instructions"}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </section>
              </div>

              {playlistInfo && (
                <div className="flex flex-wrap items-center gap-1.5 text-sm text-rpg-text-dimmed">
                  <Video className="h-3.5 w-3.5 text-rpg-accent" />
                  Fetched {playlistInfo.count} videos via{" "}
                  <span className="font-mono font-bold text-rpg-text">
                    {playlistInfo.source}
                  </span>
                </div>
              )}

              {playlistInfo &&
                (playlistInfo.truncatedAt15 ||
                  (playlistInfo.count <= 15 &&
                    playlistInfo.debugErrors.length > 0)) && (
                  <div className="flex items-start gap-2 px-3 py-2 rounded-lg border border-rpg-warning/40 bg-rpg-warning/10 text-sm text-rpg-warning">
                    <span className="font-bold shrink-0">Warning:</span>
                    <div className="min-w-0 space-y-1">
                      <p>
                        {playlistInfo.truncatedAt15
                          ? "Only about 15 videos were available from YouTube's RSS fallback, and durations may be missing. Add a YouTube Data API key or run the local dev server for the full playlist."
                          : `Only ${playlistInfo.count} videos were found and the fetcher reported errors. Open Why? for the exact details.`}
                      </p>
                      {playlistInfo.debugErrors.length > 0 && (
                        <>
                          <button
                            onClick={() => setRssDebugOpen((open) => !open)}
                            className="text-sm font-bold underline underline-offset-2 hover:text-rpg-text transition"
                          >
                            Why?
                          </button>
                          {rssDebugOpen && (
                            <ul className="space-y-0.5 text-sm leading-relaxed">
                              {playlistInfo.debugErrors.map((entry, index) => (
                                <li
                                  key={`${entry}-${index}`}
                                  className="font-mono break-words"
                                >
                                  • {entry}
                                </li>
                              ))}
                            </ul>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}

              {activePreset.apiKeyRequired && !activeApiKey && (
                <p className="text-[13px] text-rpg-text-dimmed">
                  Add a {activePreset.label} API key with the gear icon to
                  generate automatically, or copy the AI prompt and run it
                  yourself.
                </p>
              )}
            </div>
          )}

          {sourceNotice && (
            <div
              className={`flex items-start gap-2 px-3 py-2.5 rounded-lg border text-sm ${
                generating
                  ? "border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent"
                  : "border-rpg-warning/40 bg-rpg-warning/10 text-rpg-warning"
              }`}
            >
              {generating ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin mt-0.5" />
              ) : (
                <span className="font-bold shrink-0">Note:</span>
              )}
              <span>{sourceNotice}</span>
            </div>
          )}

          {error && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-lg border border-red/40 bg-red/10 text-red-400 text-sm">
              <div className="min-w-0 flex-1">
                <span className="font-bold mr-1">Error:</span>
                <span>{error}</span>
              </div>
              {!blueprintDraft && !savedCheckpoint && effectiveSource.trim() && (
                <button
                  type="button"
                  onClick={handleBuildLocally}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-rpg-accent/40 bg-rpg-panel px-2.5 py-1 text-[13px] font-semibold text-rpg-accent hover:bg-rpg-panel-hover max-md:min-h-[44px]"
                >
                  <Zap className="h-3.5 w-3.5" />
                  Build Locally (0 Quota)
                </button>
              )}
            </div>
          )}
        </div>

        <div className="shrink-0 px-5 py-3.5 border-t border-rpg-border flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {blueprintDraft ? (
              <button
                type="button"
                onClick={() => setBlueprintDraft(null)}
                disabled={generating || expandingBlueprint}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-sm font-semibold text-rpg-text hover:bg-rpg-panel-hover transition disabled:opacity-40 whitespace-nowrap shrink-0 max-md:min-h-[44px]"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to Edit
              </button>
            ) : (
              <>
                <button
                  onClick={handleCopyPrompt}
                  disabled={!effectiveSource.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-sm font-semibold text-rpg-text hover:bg-rpg-panel-hover transition disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 max-md:min-h-[44px]"
                >
                  {copied ? (
                    <Check className="h-4 w-4 text-rpg-success" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                  {copied ? "Prompt Copied" : "Copy AI Prompt"}
                </button>
                {!generating && (
                  <button
                    type="button"
                    onClick={handleBuildLocally}
                    disabled={!effectiveSource.trim()}
                    title="Build a multi-phase branching tree immediately on your device with 0 AI API calls"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-sm font-semibold text-rpg-text hover:bg-rpg-panel-hover disabled:opacity-40 disabled:cursor-not-allowed transition whitespace-nowrap shrink-0 max-md:min-h-[44px]"
                  >
                    <Zap className="h-4 w-4 text-rpg-accent" />
                    Instant Local (0 Quota)
                  </button>
                )}
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 ml-auto shrink-0">
            {blueprintDraft ? (
              <>
                <button
                  onClick={handleClose}
                  className="px-4 py-2.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-sm font-semibold text-rpg-text hover:bg-rpg-panel-hover transition whitespace-nowrap shrink-0 max-md:min-h-[44px]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleGenerate}
                  disabled={generating || expandingBlueprint}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-sm font-semibold text-rpg-text hover:bg-rpg-panel-hover transition disabled:opacity-40 whitespace-nowrap shrink-0 max-md:min-h-[44px]"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${generating ? "animate-spin" : ""}`}
                  />
                  {generating ? "Regenerating..." : "Regenerate"}
                </button>
                <button
                  type="button"
                  onClick={handleCommitBlueprint}
                  disabled={
                    generating ||
                    expandingBlueprint ||
                    blueprintDraft.tree.nodes.length === 0
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/15 text-sm font-semibold text-rpg-accent hover:bg-rpg-accent/25 disabled:opacity-40 disabled:cursor-not-allowed transition whitespace-nowrap shrink-0 max-md:min-h-[44px]"
                >
                  <Check className="h-4 w-4" />
                  Create Skill Tree
                </button>
              </>
            ) : generating ? (
              <>
                <button
                  type="button"
                  onClick={handlePauseGeneration}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-rpg-warning/45 bg-rpg-warning/10 text-sm font-semibold text-rpg-warning hover:bg-rpg-warning/20 transition whitespace-nowrap shrink-0 max-md:min-h-[44px]"
                >
                  <Pause className="h-4 w-4" />
                  Pause
                </button>
                <button
                  onClick={handleClose}
                  className="px-4 py-2.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-sm font-semibold text-rpg-text hover:bg-rpg-panel-hover transition whitespace-nowrap shrink-0 max-md:min-h-[44px]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-sm font-semibold text-rpg-accent opacity-60 cursor-not-allowed whitespace-nowrap shrink-0 max-md:min-h-[44px]"
                >
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating...
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={handleClose}
                  className="px-4 py-2.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-sm font-semibold text-rpg-text hover:bg-rpg-panel-hover transition whitespace-nowrap shrink-0 max-md:min-h-[44px]"
                >
                  Cancel
                </button>
                <button
                  onClick={handleGenerate}
                  disabled={
                    !effectiveSource.trim() ||
                    !isProviderConfigured(
                      savedConfig.activeProvider,
                      activeSettings,
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-sm font-semibold text-rpg-accent hover:bg-rpg-accent/20 disabled:opacity-40 disabled:cursor-not-allowed transition whitespace-nowrap shrink-0 max-md:min-h-[44px]"
                >
                  <Sparkles className="h-4 w-4" />
                  Generate with AI
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {previewItem && (
        <Suspense fallback={null}>
          <PdfPreviewModal
            key={previewItem.id}
            file={previewItem.file}
            kind={previewItem.document.kind}
            totalPages={previewItem.document.pageCount}
            pages={previewItem.document.pages}
            markdown={previewItem.document.markdown}
            previewHtml={previewItem.document.previewHtml}
            rangeFrom={previewRangeFrom}
            rangeTo={previewRangeTo}
            onSetRange={
              previewItem.document.kind === "pdf"
                ? (from, to) => setItemPageRange(previewItem.id, from, to)
                : undefined
            }
            onOpenInNewTab={
              previewItem.document.kind !== "docx"
                ? () => handleOpenFileInNewTab(previewItem)
                : undefined
            }
            onClose={() => setPreviewItemId(null)}
          />
        </Suspense>
      )}
      {previewYouTubeItem && (
        <Suspense fallback={null}>
          <VideoPreviewModal
            key={previewYouTubeItem.id}
            item={previewYouTubeItem}
            onSetTimeRange={(startSec, endSec) =>
              handleSetYouTubeTimeRange(previewYouTubeItem.id, startSec, endSec)
            }
            onToggleChapter={(startSec) =>
              handleToggleYouTubeChapter(previewYouTubeItem.id, startSec)
            }
            onTogglePlaylistVideo={(videoId) =>
              handleTogglePlaylistVideo(previewYouTubeItem.id, videoId)
            }
            onChangeManualNotes={(notes) =>
              handleChangeYouTubeManualNotes(previewYouTubeItem.id, notes)
            }
            onClose={() => setPreviewYouTubeId(null)}
          />
        </Suspense>
      )}
    </div>,
    document.body,
  );
}

interface AttachedSourceCardProps {
  item: AttachedSourceItem;
  index: number;
  totalCount: number;
  busy: boolean;
  onPreview: () => void;
  onOpenInNewTab: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
  onTogglePage: (pageNumber: number) => void;
  onSetRange: (from: number, to: number) => void;
}

function SourceKindBadge({ kind }: { kind: SourceDocKind }) {
  const Icon =
    kind === "docx"
      ? FileSpreadsheet
      : kind === "md"
        ? FileCode2
        : FileText;
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-rpg-accent/40 bg-rpg-accent/10 px-2 py-0.5 font-mono text-[13px] font-bold uppercase text-rpg-accent shrink-0">
      <Icon className="h-3.5 w-3.5 shrink-0" />
      {kind.toUpperCase()}
    </span>
  );
}

function AttachedSourceCard({
  item,
  index,
  totalCount,
  busy,
  onPreview,
  onOpenInNewTab,
  onMoveUp,
  onMoveDown,
  onRemove,
  onTogglePage,
  onSetRange,
}: AttachedSourceCardProps) {
  const { file, document: doc, selectedPages } = item;
  const isPdf = doc.kind === "pdf";
  const totalPages = doc.pageCount;
  const selectedArray = getSelectedPagesSorted(item);
  const rangeFrom = selectedArray.length ? selectedArray[0] : null;
  const rangeTo = selectedArray.length
    ? selectedArray[selectedArray.length - 1]
    : null;
  const isAllPages = totalPages > 0 && selectedArray.length === totalPages;
  const estimatedTokens = getItemEstimatedTokens(item);

  const badgeConfig: Record<
    string,
    { label: string; variant: QualityBadgeTone; note?: string }
  > = {
    high: {
      label: "Clean Text",
      variant: "success",
    },
    "math-heavy": {
      label: "Math / Equations",
      variant: "warning",
    },
    "scanned-low-text": {
      label: "Scanned / Image PDF",
      variant: "warning",
      note: "Vision recommended",
    },
  };
  const badge = badgeConfig[doc.quality] ?? badgeConfig.high;
  const badgeStyle = {
    borderColor: `var(--color-rpg-${badge.variant})`,
    color: `var(--color-rpg-${badge.variant})`,
    backgroundColor: `color-mix(in srgb, var(--color-rpg-${badge.variant}) 12%, transparent)`,
  };

  const outline = doc.outline;
  const selectedChapterCount = outline.filter((entry) =>
    selectedPages.has(entry.pageNumber),
  ).length;

  return (
    <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-3.5 space-y-3">
      {/* Header Row: Kind Badge, Title, Order & Remove Buttons */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <SourceKindBadge kind={doc.kind} />
          <div className="min-w-0 flex-1">
            <div
              className="text-sm font-bold text-rpg-text truncate"
              title={file.name}
            >
              {index + 1}. {file.name}
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-rpg-text-dimmed mt-0.5">
              <span>
                {totalPages} {isPdf ? "page" : "section"}
                {totalPages === 1 ? "" : "s"}
              </span>
              <span>{formatFileSize(file.size)}</span>
              <span>~{estimatedTokens.toLocaleString()} tokens</span>
              <span
                className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[13px] font-semibold"
                style={badgeStyle}
              >
                {badge.label}
                {badge.note ? ` · ${badge.note}` : ""}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onMoveUp}
            disabled={busy || index === 0}
            aria-label={`Move ${file.name} up`}
            title="Move up"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-rpg-border bg-rpg-panel/60 text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text disabled:opacity-35 max-md:min-h-[44px] max-md:min-w-[44px]"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onMoveDown}
            disabled={busy || index === totalCount - 1}
            aria-label={`Move ${file.name} down`}
            title="Move down"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-rpg-border bg-rpg-panel/60 text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text disabled:opacity-35 max-md:min-h-[44px] max-md:min-w-[44px]"
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onRemove}
            disabled={busy}
            aria-label={`Remove ${file.name}`}
            title="Remove file"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-rpg-border bg-rpg-panel/60 text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text disabled:opacity-40 max-md:min-h-[44px] max-md:min-w-[44px]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Per-file Page Range (PDFs only) */}
      {isPdf && (
        <div className="space-y-2 border-t border-rpg-border/60 pt-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-rpg-text uppercase tracking-wider">
              Page Range
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSetRange(1, totalPages)}
                disabled={isAllPages || busy}
                className={`px-2.5 py-1.5 rounded border text-[13px] font-semibold transition max-md:min-h-[44px] ${
                  isAllPages
                    ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                    : "border-rpg-border bg-rpg-panel/60 text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover"
                }`}
              >
                All Pages
              </button>
              <button
                type="button"
                onClick={() => onSetRange(1, Math.min(15, totalPages))}
                disabled={busy}
                className={`px-2.5 py-1.5 rounded border text-[13px] font-semibold transition max-md:min-h-[44px] ${
                  selectedArray.length > 0 &&
                  selectedArray.length === Math.min(15, totalPages) &&
                  selectedArray[0] === 1 &&
                  selectedArray[selectedArray.length - 1] ===
                    Math.min(15, totalPages)
                    ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                    : "border-rpg-border bg-rpg-panel/60 text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover"
                }`}
              >
                First 15
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[13px] text-rpg-text-dimmed">From</span>
            <input
              type="number"
              min={1}
              max={totalPages}
              value={rangeFrom ?? ""}
              onChange={(event) =>
                onSetRange(Number(event.target.value), rangeTo ?? totalPages)
              }
              disabled={busy}
              className="w-[52px] p-1.5 rounded border border-rpg-border bg-rpg-panel/60 text-[13px] text-rpg-text font-mono focus:outline-none focus:border-rpg-accent/60 transition disabled:opacity-50 max-md:min-h-[44px]"
            />
            <span className="text-[13px] text-rpg-text-dimmed">to</span>
            <input
              type="number"
              min={1}
              max={totalPages}
              value={rangeTo ?? ""}
              onChange={(event) =>
                onSetRange(rangeFrom ?? 1, Number(event.target.value))
              }
              disabled={busy}
              className="w-[52px] p-1.5 rounded border border-rpg-border bg-rpg-panel/60 text-[13px] text-rpg-text font-mono focus:outline-none focus:border-rpg-accent/60 transition disabled:opacity-50 max-md:min-h-[44px]"
            />
          </div>
        </div>
      )}

      {/* Chapters / Headings Outline */}
      {isPdf && outline.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold text-rpg-text uppercase tracking-wider">
              Chapters
            </span>
            <span className="text-[13px] text-rpg-text-dimmed">
              {selectedChapterCount}/{outline.length}
            </span>
          </div>
          <div className="max-h-[110px] overflow-y-auto space-y-1 border border-rpg-border rounded-lg p-2 bg-rpg-panel/20">
            {outline.map((entry) => (
              <label
                key={`${entry.pageNumber}-${entry.title}`}
                className="flex items-center gap-2 cursor-pointer select-none"
                onClick={(event) => {
                  if (
                    event.target instanceof HTMLInputElement &&
                    event.target.type === "checkbox"
                  ) {
                    return;
                  }
                  onTogglePage(entry.pageNumber);
                }}
              >
                <input
                  type="checkbox"
                  checked={selectedPages.has(entry.pageNumber)}
                  onChange={() => onTogglePage(entry.pageNumber)}
                  style={{ accentColor: "var(--color-rpg-accent)" }}
                  className="h-3.5 w-3.5 shrink-0"
                />
                <span className="text-[13px] text-rpg-text truncate">
                  {entry.title}
                </span>
                <span className="ml-auto text-[13px] text-rpg-text-dimmed font-mono">
                  p.{entry.pageNumber}
                </span>
              </label>
            ))}
          </div>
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
          <Eye className="h-4 w-4 shrink-0" />
          {isPdf ? "Preview PDF" : "Preview Doc"}
        </button>
        {doc.kind !== "docx" && (
          <button
            type="button"
            onClick={onOpenInNewTab}
            disabled={busy}
            title="Open file in new tab"
            aria-label={`Open ${file.name} in new tab`}
            className="flex items-center justify-center rounded-lg border border-rpg-border bg-rpg-panel/60 px-3 py-2 text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text disabled:opacity-40 max-md:min-h-[44px] max-md:min-w-[44px]"
          >
            <ExternalLink className="h-4 w-4 shrink-0" />
          </button>
        )}
      </div>
    </div>
  );
}

function SkillCountNumberInput({
  id,
  label,
  value,
  onCommit,
}: {
  id: string;
  label: string;
  value: number;
  onCommit: (nextValue: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  const commitDraft = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed) {
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed)) {
        onCommit(parsed);
      }
    }
    setEditing(false);
  };

  return (
    <input
      id={id}
      type="number"
      aria-label={label}
      min={MIN_SKILL_COUNT_LIMIT}
      max={MAX_SKILL_COUNT_LIMIT}
      value={editing ? draft : String(value)}
      onFocus={() => {
        setDraft(String(value));
        setEditing(true);
      }}
      onChange={(event) => {
        const nextRaw = event.target.value;
        setDraft(nextRaw);
        const parsed = Number(nextRaw);
        if (
          nextRaw.trim() !== "" &&
          Number.isFinite(parsed) &&
          parsed >= MIN_SKILL_COUNT_LIMIT &&
          parsed <= MAX_SKILL_COUNT_LIMIT
        ) {
          onCommit(parsed);
        }
      }}
      onBlur={() => commitDraft(draft)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          commitDraft(draft);
          event.currentTarget.blur();
        }
      }}
      className="w-[72px] rounded-md border border-rpg-border bg-rpg-panel px-2 py-1 text-right font-mono text-[13px] font-bold tabular-nums text-rpg-accent focus:border-rpg-accent/60 focus:outline-none max-md:min-h-[44px]"
    />
  );
}

function formatFileSize(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

function documentTypeStyleHint(documentType: PdfDocumentType): string {
  switch (documentType) {
    case "course-roadmap":
      return "Maps video chapters or playlist modules into distinct colored Phase Zones.";
    case "code-along":
      return "Splits lectures into hands-on implementation milestones and sub-quests.";
    case "fast-digest":
      return "High-yield concepts with starter Memory Leaves for rapid review.";
    case "problem-set":
      return "Groups skills by problem technique with worked-step sub-quests.";
    case "exam-cram":
      return "High-yield concepts plus starter Memory Leaves for active recall.";
    case "textbook-chapters":
      return "Maps each chapter into a Phase Zone grouping.";
    case "concept-roadmap":
    default:
      return "Builds a prerequisite skill DAG from foundation to capstone.";
  }
}
