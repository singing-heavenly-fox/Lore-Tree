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
  Copy,
  ExternalLink,
  Eye,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  Video,
  X,
} from "lucide-react";
import type { SkillTree } from "../types/tree";
import AttachedYouTubeCard from "./AttachedYouTubeCard";
import BlueprintReviewPanel from "./BlueprintReviewPanel";
import { copyTextToClipboard } from "../utils/clipboard";
import {
  buildAiPrompt,
  expandBlueprintSkills,
  findYouTubeUrl,
  generateSkillTreeFromText,
  getCleanYouTubeUrl,
  isOnlyYouTubeUrl,
  loadYouTubeApiKey,
  saveYouTubeApiKey,
  type GenerationStats,
  type PdfProcessingMode,
  type PdfDocumentType,
  type ScopedYouTubeGenerationInput,
  type VideoMetadataSource,
} from "../utils/aiGenerator";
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
  AI_PROVIDER_ORDER,
  AI_PROVIDER_PRESETS,
  type AIConfig,
  type AIProviderId,
  type AIProviderSettings,
  providerSupportsMultimodal,
} from "../utils/providers";
import {
  assignDistinctPhaseColors,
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
  const [youtubeUrlDraft, setYoutubeUrlDraft] = useState("");
  const [youtubeAddBusy, setYoutubeAddBusy] = useState(false);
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
  const [youtubeApiKeyDraft, setYoutubeApiKeyDraft] = useState(() =>
    loadYouTubeApiKey(),
  );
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
  const singleAttachedYouTube =
    attachedSources.length === 1 && youtubeItems.length === 1
      ? youtubeItems[0]
      : null;

  const showAutoOption =
    (!hasAttachedSources && Boolean(detectedPlaylist || detectedYouTubeUrl)) ||
    Boolean(singleAttachedYouTube);
  const isAutoSelected = showAutoOption && autoMode === "auto";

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

  const queueSummary = useMemo(
    () => computeCombinedQueueSummary(attachedSources),
    [attachedSources],
  );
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
    setPendingCombinedYouTube(null);
    try {
      const extracted = await extractYouTubeSource(rawUrl, {
        preferredKind,
        apiKey: youtubeApiKeyDraft.trim() || undefined,
        descriptionHint: stripFromSourceText ? sourceText : "",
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
        setSourceNotice(
          `Attached playlist "${extracted.title}" (${extracted.videos!.length} videos).`,
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load YouTube video or playlist details.",
      );
    } finally {
      setYoutubeAddBusy(false);
    }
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
    setProviderDrafts((previous) => ({
      ...previous,
      [nextProvider]: {
        ...previous[nextProvider],
        model: previous[nextProvider].model || preset.defaultModel,
        baseUrl:
          previous[nextProvider].baseUrl ||
          (nextProvider === "custom" ? "" : preset.baseUrl),
      },
    }));
  };

  const handleSaveSettings = () => {
    const nextConfig: AIConfig = {
      activeProvider: providerDraft,
      providers: providerDrafts,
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
    if (!singleAttachedYouTube) return undefined;
    const { youtube, manualNotes } = singleAttachedYouTube;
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

    const scopedChapters = getSelectedYouTubeChapters(singleAttachedYouTube).map(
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

  const handleGenerate = async () => {
    setError("");
    setSourceNotice("");
    setGuardrailHint("");
    setPlaylistInfo(null);
    setRssDebugOpen(false);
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
        ...(scopedYouTube ? { scopedYouTube } : {}),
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
        onNotice: (message) =>
          setSourceNotice((previous) =>
            previous ? `${previous} ${message}` : message,
          ),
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
      setError(
        err instanceof Error ? err.message : "Could not generate the tree.",
      );
    } finally {
      setGenerating(false);
    }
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
  };

  const handleClose = () => {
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
      <div className="relative z-10 flex max-h-[84vh] w-full max-w-2xl flex-col rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl max-md:h-[100dvh] max-md:max-h-none max-md:max-w-none max-md:rounded-none max-md:border-0">
        <div className="p-4 border-b border-rpg-border flex items-center justify-between">
          <h2 className="text-xl font-bold text-rpg-text tracking-tight flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-rpg-accent" />
            {blueprintDraft ? "Blueprint Preview" : "Generate New Tree"}
          </h2>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setSettingsOpen((open) => !open)}
              title="AI provider settings"
              className={`w-7 h-7 max-md:w-11 max-md:h-11 rounded-lg flex items-center justify-center transition ${
                settingsOpen
                  ? "bg-rpg-accent/15 text-rpg-accent"
                  : "text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover"
              }`}
            >
              <Settings className="h-4 w-4" />
            </button>
            <button
              onClick={handleClose}
              className="w-7 h-7 max-md:w-11 max-md:h-11 rounded-lg hover:bg-rpg-panel-hover flex items-center justify-center text-rpg-text-dimmed hover:text-rpg-text transition"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div
          className="relative p-5 space-y-4 overflow-y-auto flex-1"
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
            <div className="rounded-xl border border-rpg-accent/30 bg-rpg-accent/5 p-3.5 space-y-3">
              <div className="space-y-2">
                <label className="text-[13px] font-semibold text-rpg-text uppercase tracking-wider">
                  Provider
                </label>
                <select
                  value={providerDraft}
                  onChange={(event) =>
                    handleProviderChange(event.target.value as AIProviderId)
                  }
                  style={{ colorScheme: "dark" }}
                  className="w-full p-3 rounded-xl border border-rpg-border bg-rpg-panel/60 text-rpg-text text-sm focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
                >
                  {AI_PROVIDER_ORDER.map((providerId) => (
                    <option key={providerId} value={providerId}>
                      {AI_PROVIDER_PRESETS[providerId].label}
                    </option>
                  ))}
                </select>
                {providerDraft !== "custom" && (
                  <p className="text-[13px] text-rpg-text-dimmed font-mono truncate">
                    {draftPreset.baseUrl}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <label className="text-[13px] font-semibold text-rpg-text uppercase tracking-wider">
                  {draftPreset.label} API key{" "}
                  {!draftPreset.requiresApiKey && (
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
                  placeholder={
                    providerDraft === "custom"
                      ? "Optional for local Ollama"
                      : providerDraft === "gemini"
                        ? "AIza..."
                        : "sk-..."
                  }
                  className="w-full p-3 rounded-xl border border-rpg-border bg-rpg-panel/60 text-rpg-text text-sm font-mono focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
                />
              </div>

              <div className="space-y-2">
                <label className="text-[13px] font-semibold text-rpg-text uppercase tracking-wider">
                  Model
                </label>
                <input
                  value={draftSettings.model}
                  onChange={(event) =>
                    updateProviderDraft({ model: event.target.value })
                  }
                  placeholder={draftPreset.defaultModel || "e.g. llama3.2"}
                  className="w-full p-3 rounded-xl border border-rpg-border bg-rpg-panel/60 text-rpg-text text-sm font-mono focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
                />
              </div>

              {providerDraft === "custom" && (
                <div className="space-y-2">
                  <label className="text-[13px] font-semibold text-rpg-text uppercase tracking-wider">
                    Base URL
                  </label>
                  <input
                    value={draftSettings.baseUrl}
                    onChange={(event) =>
                      updateProviderDraft({ baseUrl: event.target.value })
                    }
                    placeholder="http://localhost:11434/v1"
                    className="w-full p-3 rounded-xl border border-rpg-border bg-rpg-panel/60 text-rpg-text text-sm font-mono focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
                  />
                </div>
              )}

              <div className="space-y-2">
                <label className="text-[13px] font-semibold text-rpg-text uppercase tracking-wider">
                  YouTube Data API key{" "}
                  <span className="font-normal text-rpg-text-dimmed">
                    (optional)
                  </span>
                </label>
                <input
                  type="password"
                  value={youtubeApiKeyDraft}
                  onChange={(e) => setYoutubeApiKeyDraft(e.target.value)}
                  placeholder="Falls back to your Gemini key"
                  className="w-full p-3 rounded-xl border border-rpg-border bg-rpg-panel/60 text-rpg-text text-sm font-mono focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <p className="text-[13px] text-rpg-text-dimmed leading-relaxed">
                  Each provider is stored separately in this browser&apos;s
                  localStorage. Never bundled into the app.
                </p>
                <button
                  onClick={handleSaveSettings}
                  className="shrink-0 px-4 py-2.5 rounded-xl border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent text-sm font-semibold hover:bg-rpg-accent/20 transition"
                >
                  Save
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
              onExpandBlueprint={handleExpandBlueprint}
              onChangeInstructions={(nextText) => {
                updateSourceText(nextText);
                setError("");
              }}
              onRegenerate={handleGenerate}
            />
          ) : (
            <>
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-rpg-text uppercase tracking-wider">
                    {hasAttachedSources
                      ? "Custom Instructions"
                      : "Source Material"}
                  </span>
                  <span className="text-[13px] text-rpg-text-dimmed">
                    {hasAttachedSources
                      ? "optional custom focus"
                      : "syllabus, playlist, or documents"}
                  </span>
                </div>

                {/* Quick Instruction Chips + Saved Presets */}
                <div className="space-y-2">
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
                          onClick={() => handleApplyInstructionChip(chip.text)}
                          aria-pressed={active}
                          className={`rounded-lg border px-2.5 py-1.5 text-[13px] font-medium transition max-md:min-h-[44px] ${
                            active
                              ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                              : "border-rpg-border bg-rpg-panel/60 text-rpg-text-dimmed hover:bg-rpg-panel-hover hover:text-rpg-text"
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
                              : "border-rpg-border bg-rpg-panel/60 text-rpg-text-dimmed"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              handleApplyInstructionChip(preset.text)
                            }
                            aria-pressed={active}
                            title={preset.text}
                            className="px-2.5 py-1.5 hover:text-rpg-text max-md:min-h-[44px]"
                          >
                            {preset.label}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCustomPreset(preset.id)}
                            aria-label={`Delete preset ${preset.label}`}
                            title="Delete saved preset"
                            className="pr-2 pl-0.5 py-1.5 text-rpg-text-dimmed hover:text-rpg-text max-md:min-h-[44px] max-md:min-w-[32px]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </span>
                      );
                    })}

                    <button
                      type="button"
                      onClick={handleOpenSavePreset}
                      disabled={!sourceText.trim()}
                      className="inline-flex items-center gap-1 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 px-2.5 py-1.5 text-[13px] font-semibold text-rpg-accent transition hover:bg-rpg-accent/20 disabled:cursor-not-allowed disabled:opacity-40 max-md:min-h-[44px]"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5 shrink-0" />
                      Save Custom Preset
                    </button>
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
                </div>

                <textarea
                  value={sourceText}
                  onChange={(e) => {
                    updateSourceText(e.target.value);
                    setError("");
                  }}
                  onPaste={handleSourcePaste}
                  className={`w-full ${
                    hasAttachedSources ? "min-h-[84px]" : "min-h-[120px]"
                  } p-3 rounded-xl border border-rpg-border bg-rpg-panel/40 text-rpg-text text-sm focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition`}
                  placeholder={
                    hasAttachedSources
                      ? "Focus on recurrence relations and skip proofs...\n\nBuild the curriculum in the attached queue order."
                      : "Paste a syllabus, course outline, or YouTube playlist list here...\n\nExample:\n1. Relational Databases\n2. SQL Queries\n3. Joins & Aggregations"
                  }
                />
                {hasAttachedSources && (
                  <p className="text-[13px] text-rpg-text-dimmed">
                    Attached sources are ordered below; this text guides what
                    the AI extracts from them.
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

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={ACCEPTED_FILE_TYPES}
            onChange={handleFilesUpload}
            className="hidden"
          />

          {hasAttachedSources ? (
            <div className="space-y-3">
              {/* Queue Header + Quick Add Files & Add YouTube Link Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13px] font-semibold text-rpg-text uppercase tracking-wider">
                  Attached Sources ({attachedSources.length})
                </span>
                <button
                  type="button"
                  disabled={extractBusy || youtubeAddBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 px-3 py-2 text-[13px] font-semibold text-rpg-accent transition hover:bg-rpg-accent/20 disabled:opacity-40 max-md:min-h-[44px]"
                >
                  {extractBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  Add More Files
                </button>
              </div>

              {/* Inline + Add YouTube Video or Playlist Bar (mix with docs or multiple links) */}
              <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[200px] flex-1">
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
                      aria-label="Add YouTube Video or Playlist URL"
                      placeholder="Paste YouTube video or playlist URL to add to queue..."
                      className="w-full rounded-lg border border-rpg-border bg-rpg-bg/75 py-2 pr-3 pl-9 text-sm text-rpg-text focus:border-rpg-accent/60 focus:outline-none focus:ring-1 focus:ring-rpg-accent transition max-md:min-h-[44px]"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={youtubeAddBusy || !youtubeUrlDraft.trim()}
                    onClick={() => void handleSubmitYouTubeBar()}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 px-3.5 py-2 text-[13px] font-semibold text-rpg-accent transition hover:bg-rpg-accent/20 disabled:cursor-not-allowed disabled:opacity-40 max-md:min-h-[44px]"
                  >
                    {youtubeAddBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    Add YouTube
                  </button>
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

              {extractBusy && (
                <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-3 space-y-1.5">
                  <div className="flex items-center gap-2 text-[13px] text-rpg-text">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-rpg-accent" />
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

              {/* Unified Vertical Queue (Files + YouTube Videos/Playlists) */}
              <div className="space-y-3">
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
                        handleSetYouTubeTimeRange(item.id, startSec, endSec)
                      }
                      onTogglePlaylistVideo={(vid) =>
                        handleTogglePlaylistVideo(item.id, vid)
                      }
                      onSelectAllVideos={() =>
                        handleSelectAllPlaylistVideos(item.id)
                      }
                      onClearVideos={() => handleClearPlaylistVideos(item.id)}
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
                      onOpenInNewTab={() => handleOpenFileInNewTab(item)}
                      onMoveUp={() => handleMoveItem(index, "up")}
                      onMoveDown={() => handleMoveItem(index, "down")}
                      onRemove={() => handleRemoveItem(item.id)}
                      onTogglePage={(page) => toggleItemPage(item.id, page)}
                      onSetRange={(from, to) =>
                        setItemPageRange(item.id, from, to)
                      }
                    />
                  ),
                )}
              </div>

              {/* PDF Processing Mode (when >= 1 PDF is attached) */}
              {hasPdfFiles && (
                <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 px-3.5 py-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-rpg-text uppercase tracking-wider">
                      PDF Processing Mode
                    </span>
                    {anyPdfAutoVision && pdfModeChoice === null ? (
                      <span className="text-[13px] text-rpg-accent flex items-center gap-1">
                        <Sparkles className="h-3 w-3" />
                        Auto-selected for math/scanned PDF
                      </span>
                    ) : null}
                  </div>
                  <div className="inline-flex items-center rounded-lg border border-rpg-border bg-rpg-panel/50">
                    <button
                      type="button"
                      onClick={() => setPdfModeChoice("smart-text")}
                      disabled={extractBusy}
                      aria-pressed={effectivePdfMode === "smart-text"}
                      className={`px-3 py-2 rounded-l-md text-[13px] font-semibold transition max-md:min-h-[44px] ${
                        effectivePdfMode === "smart-text"
                          ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                          : "border-transparent text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover"
                      }`}
                    >
                      Smart Text
                    </button>
                    <button
                      type="button"
                      onClick={() => setPdfModeChoice("vision-native-pdf")}
                      disabled={extractBusy || !providerSupportsVision}
                      aria-pressed={effectivePdfMode === "vision-native-pdf"}
                      className={`px-3 py-2 rounded-r-md text-[13px] font-semibold transition max-md:min-h-[44px] ${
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
                <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                  <span className="font-semibold text-rpg-text">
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
                    {` · ~${queueSummary.totalEstimatedTokens.toLocaleString()} tokens estimated`}
                  </span>
                </div>
                {generationGuardrail.isLargeUpload && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rpg-warning/40 bg-rpg-warning/10 px-3 py-2 text-[13px] text-rpg-warning">
                    <div className="flex min-w-0 flex-1 items-start gap-2">
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{generationGuardrail.message}</span>
                    </div>
                    {pdfItems.some((item) => item.document.outline.length > 0) && (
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
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Upload PDF, Word, or Text Dropzone Card */}
              <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-3.5 flex flex-col justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[13px] font-semibold text-rpg-text">
                    <FileText className="h-3.5 w-3.5 shrink-0 text-rpg-accent" />
                    Upload PDF, Word, or Text
                  </div>
                  <p className="text-[13px] text-rpg-text-dimmed mt-1 leading-relaxed">
                    Drag {ACCEPTED_FILE_EXTENSIONS} files onto the modal or
                    pick files.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <button
                    type="button"
                    disabled={extractBusy}
                    onClick={() => fileInputRef.current?.click()}
                    className="flex w-full items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-rpg-border bg-rpg-panel/60 text-sm font-semibold text-rpg-text hover:bg-rpg-panel-hover transition disabled:opacity-40 max-md:min-h-[44px]"
                  >
                    {extractBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    Choose Files
                  </button>
                  {extractBusy && (
                    <div className="flex items-center gap-2 text-[13px] text-rpg-text">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-rpg-accent" />
                      <span className="truncate">
                        Reading {extractProgress.fileName || "file"}
                        {extractProgress.total > 0
                          ? ` (${extractProgress.current}/${extractProgress.total})`
                          : "…"}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* + Add YouTube Video or Playlist Card */}
              <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-3.5 flex flex-col justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[13px] font-semibold text-rpg-text">
                    <Video className="h-3.5 w-3.5 shrink-0 text-rpg-accent" />
                    + Add YouTube Video or Playlist
                  </div>
                  <p className="text-[13px] text-rpg-text-dimmed mt-1 leading-relaxed">
                    Fetch chapters, durations, or attach multiple links with
                    docs.
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-1.5">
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
                      placeholder="https://youtube.com/watch?v=... or playlist"
                      className="min-w-0 flex-1 rounded-lg border border-rpg-border bg-rpg-bg/75 px-3 py-2 text-sm text-rpg-text focus:border-rpg-accent/60 focus:outline-none focus:ring-1 focus:ring-rpg-accent transition max-md:min-h-[44px]"
                    />
                    <button
                      type="button"
                      disabled={youtubeAddBusy || !youtubeUrlDraft.trim()}
                      onClick={() => void handleSubmitYouTubeBar()}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rpg-accent/40 bg-rpg-accent/15 px-3 py-2 text-sm font-semibold text-rpg-accent transition hover:bg-rpg-accent/25 disabled:cursor-not-allowed disabled:opacity-40 max-md:min-h-[44px]"
                    >
                      {youtubeAddBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Plus className="h-4 w-4" />
                      )}
                      Add
                    </button>
                  </div>

                  {pendingCombinedYouTube?.isAmbiguous && (
                    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-rpg-accent/35 bg-rpg-accent/5 p-2 text-[13px]">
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
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Document & Video Generation Style Presets */}
          {(hasAttachedSources ||
            Boolean(detectedPlaylist || detectedYouTubeUrl)) && (
            <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 px-3.5 py-3 space-y-2.5">
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-rpg-text uppercase tracking-wider">
                <Sparkles className="h-3 w-3 text-rpg-accent" />
                Generation Style
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  ...(hasAttachedYouTube ||
                  (!hasAttachedSources &&
                    Boolean(detectedPlaylist || detectedYouTubeUrl))
                    ? [
                        { id: "course-roadmap", label: "Course Roadmap" },
                        { id: "code-along", label: "Code-Along Project" },
                        { id: "fast-digest", label: "Fast Concept Digest" },
                      ]
                    : []),
                  ...(hasAttachedFiles || !hasAttachedYouTube
                    ? [
                        { id: "concept-roadmap", label: "Concept Roadmap" },
                        { id: "problem-set", label: "Problem Set / Homework" },
                        { id: "exam-cram", label: "Exam Cram Guide" },
                        { id: "textbook-chapters", label: "Textbook Chapters" },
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
                    className={`px-3.5 py-2.5 rounded border text-[13px] font-semibold transition max-md:min-h-[44px] ${
                      documentType === preset.id
                        ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                        : "border-rpg-border bg-rpg-panel/60 text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <p className="text-[13px] text-rpg-text-dimmed leading-relaxed">
                {documentTypeStyleHint(documentType)}
              </p>
            </div>
          )}

          <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 px-3.5 py-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[13px] font-semibold text-rpg-text uppercase tracking-wider">
                  Skill Count Range (Min – Max)
                </span>
                <p className="text-[13px] text-rpg-text-dimmed mt-0.5">
                  {detectedPlaylist && !hasAttachedSources
                    ? isAutoSelected
                      ? "Auto uses the full playlist (up to 350). Adjust presets or sliders to cap."
                      : `Playlist range: ${minSkills}–${maxSkills} skills.`
                    : detectedYouTubeUrl && !hasAttachedSources
                      ? isAutoSelected
                        ? "Auto inspects study timestamps before generating (up to 350)."
                        : `Enforces ${minSkills}–${maxSkills} atomic skills, or pick Auto for timestamps.`
                      : singleAttachedYouTube && isAutoSelected
                        ? "Auto sizes skill count from the selected YouTube chapters/videos."
                        : `Enforces at least ${minSkills} and up to ${maxSkills} skills (5–350).`}
                </p>
              </div>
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

            {/* Quick Granularity Presets */}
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
                        : "border-rpg-border bg-rpg-panel/60 text-rpg-text-dimmed hover:bg-rpg-panel-hover hover:text-rpg-text"
                    }`}
                  >
                    {preset.label}{" "}
                    <span className="font-mono opacity-80">
                      ({preset.min}–{preset.max})
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Recommended Hint for Attached Docs */}
            {recommendedRange && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rpg-accent/30 bg-rpg-accent/5 px-3 py-2 text-[13px]">
                <span className="text-rpg-text-dimmed">
                  Detected{" "}
                  <strong className="text-rpg-text">
                    {queueSummary.docCount > 0
                      ? `${queueSummary.totalUnitsCount.toLocaleString()} ${queueSummary.unitLabel}`
                      : `${queueSummary.selectedYouTubeUnits} video item${queueSummary.selectedYouTubeUnits === 1 ? "" : "s"}`}
                  </strong>
                  {queueSummary.selectedWatchSeconds > 0
                    ? ` · ${formatWatchDuration(queueSummary.selectedWatchSeconds)} watch time`
                    : ""}{" "}
                  across {queueSummary.fileCount} source
                  {queueSummary.fileCount === 1 ? "" : "s"} — recommended:{" "}
                  <strong className="font-mono text-rpg-accent">
                    {recommendedRange.min}–{recommendedRange.max} skills
                  </strong>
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
                  Apply Recommended
                </button>
              </div>
            )}

            {/* Synchronized Min & Max Sliders + Numeric Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5">
              <div className="space-y-1.5 rounded-lg border border-rpg-border/70 bg-rpg-bg/50 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="min-skills-input"
                    className="text-[13px] font-semibold text-rpg-text"
                  >
                    Minimum Skills
                  </label>
                  <SkillCountNumberInput
                    id="min-skills-input"
                    label="Minimum skills"
                    value={minSkills}
                    onCommit={(val) => updateSkillRange(val, maxSkills, "min")}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[13px] text-rpg-text-dimmed shrink-0">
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
                    className={`h-1.5 max-md:h-6 min-w-0 flex-1 cursor-pointer transition-opacity ${
                      isAutoSelected ? "opacity-55 hover:opacity-100" : ""
                    }`}
                  />
                  <span className="font-mono text-[13px] text-rpg-text-dimmed shrink-0">
                    350
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 rounded-lg border border-rpg-border/70 bg-rpg-bg/50 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="max-skills-input"
                    className="text-[13px] font-semibold text-rpg-text"
                  >
                    Maximum Skills
                  </label>
                  <SkillCountNumberInput
                    id="max-skills-input"
                    label="Maximum skills"
                    value={maxSkills}
                    onCommit={(val) => updateSkillRange(minSkills, val, "max")}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[13px] text-rpg-text-dimmed shrink-0">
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
                    className={`h-1.5 max-md:h-6 min-w-0 flex-1 cursor-pointer transition-opacity ${
                      isAutoSelected ? "opacity-55 hover:opacity-100" : ""
                    }`}
                  />
                  <span className="font-mono text-[13px] text-rpg-text-dimmed shrink-0">
                    350
                  </span>
                </div>
              </div>
            </div>

            {!isAutoSelected && (
              <label className="flex items-center gap-2 text-[13px] text-rpg-text-dimmed cursor-pointer select-none pt-0.5">
                <input
                  type="checkbox"
                  checked={autoExpandMin}
                  onChange={(event) =>
                    toggleAutoExpandPreference(event.target.checked)
                  }
                  style={{ accentColor: "var(--color-rpg-accent)" }}
                  className="h-4 w-4 shrink-0"
                />
                <span>
                  <strong className="font-medium text-rpg-text">
                    Auto-expand if under minimum
                  </strong>{" "}
                  — runs up to 2 targeted passes if initial blueprint has fewer
                  than {minSkills} skills.
                </span>
              </label>
            )}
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

          {!activeApiKey && savedConfig.activeProvider !== "custom" && (
            <p className="text-[13px] text-rpg-text-dimmed">
              Add a {activePreset.label} API key with the gear icon to generate
              automatically, or copy the AI prompt and run it yourself.
            </p>
          )}
            </>
          )}

          {sourceNotice && (
            <div className="flex items-start gap-2 px-3 py-2 rounded-lg border border-rpg-warning/40 bg-rpg-warning/10 text-sm text-rpg-warning">
              <span className="font-bold shrink-0">Note:</span>
              <span>{sourceNotice}</span>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 px-3 py-2 rounded-lg border border-red/40 bg-red/10 text-red-400 text-sm">
              <span className="font-bold shrink-0">Error:</span> {error}
            </div>
          )}
        </div>

        <div className="p-4 border-t border-rpg-border flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {blueprintDraft ? (
              <button
                type="button"
                onClick={() => setBlueprintDraft(null)}
                disabled={generating || expandingBlueprint}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-sm font-semibold text-rpg-text hover:bg-rpg-panel-hover transition disabled:opacity-40 max-md:min-h-[44px]"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to Edit
              </button>
            ) : (
              <button
                onClick={handleCopyPrompt}
                disabled={!effectiveSource.trim()}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-sm font-semibold text-rpg-text hover:bg-rpg-panel-hover transition disabled:opacity-40 disabled:cursor-not-allowed max-md:min-h-[44px]"
              >
                {copied ? (
                  <Check className="h-4 w-4 text-rpg-success" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                {copied ? "Prompt Copied" : "Copy AI Prompt"}
              </button>
            )}

            <span
              className="flex items-center gap-1 rounded-full border border-rpg-border bg-rpg-panel/50 px-2.5 py-2 text-[13px] text-rpg-text-dimmed max-w-[300px]"
              title={`Using ${activePreset.label} · ${activeModel}`}
            >
              <Sparkles className="h-3 w-3 shrink-0 text-rpg-accent" />
              <span className="truncate">
                Using: {activePreset.label} · {activeModel}
              </span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleClose}
              className="px-4 py-2.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-sm font-semibold text-rpg-text hover:bg-rpg-panel-hover transition max-md:min-h-[44px]"
            >
              Cancel
            </button>
            {blueprintDraft ? (
              <>
                <button
                  type="button"
                  onClick={handleGenerate}
                  disabled={generating || expandingBlueprint}
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-rpg-border bg-rpg-panel/50 text-sm font-semibold text-rpg-text hover:bg-rpg-panel-hover transition disabled:opacity-40 max-md:min-h-[44px]"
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
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/15 text-sm font-semibold text-rpg-accent hover:bg-rpg-accent/25 disabled:opacity-40 disabled:cursor-not-allowed transition max-md:min-h-[44px]"
                >
                  <Check className="h-4 w-4" />
                  Create Skill Tree
                </button>
              </>
            ) : (
              <button
                onClick={handleGenerate}
                disabled={
                  !effectiveSource.trim() ||
                  generating ||
                  (!activeApiKey && savedConfig.activeProvider !== "custom")
                }
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-sm font-semibold text-rpg-accent hover:bg-rpg-accent/20 disabled:opacity-40 disabled:cursor-not-allowed transition max-md:min-h-[44px]"
              >
                {generating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {generating ? "Generating..." : "Generate with AI"}
              </button>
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
