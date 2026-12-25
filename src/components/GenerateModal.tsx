// Modal for building a new tree from syllabus text, a PDF, or Gemini
import {
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Copy,
  FileText,
  Loader2,
  Settings,
  Sparkles,
  Upload,
  Video,
  X,
} from "lucide-react";
import type { SkillTree } from "../types/tree";
import { copyTextToClipboard } from "../utils/clipboard";
import {
  buildAiPrompt,
  findYouTubeUrl,
  generateSkillTreeFromText,
  getCleanYouTubeUrl,
  isOnlyYouTubeUrl,
  loadYouTubeApiKey,
  saveYouTubeApiKey,
  type GenerationStats,
} from "../utils/aiGenerator";
import { loadAIConfig, saveAIConfig } from "../utils/storage";
import {
  AI_PROVIDER_ORDER,
  AI_PROVIDER_PRESETS,
  type AIConfig,
  type AIProviderId,
  type AIProviderSettings,
} from "../utils/providers";
import {
  isOnlyYouTubePlaylistUrl,
  parseYouTubePlaylistUrl,
} from "../utils/youtube";

interface GenerateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onTreeGenerated: (tree: SkillTree, stats?: GenerationStats) => void;
}

export default function GenerateModal({
  isOpen,
  onClose,
  onTreeGenerated,
}: GenerateModalProps) {
  const [sourceText, setSourceText] = useState("");
  const [pdfName, setPdfName] = useState("");
  const [pdfBusy, setPdfBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [savedConfig, setSavedConfig] = useState<AIConfig>(() =>
    loadAIConfig()
  );
  const [providerDraft, setProviderDraft] = useState<AIProviderId>(
    savedConfig.activeProvider
  );
  const [providerDrafts, setProviderDrafts] = useState<
    Record<AIProviderId, AIProviderSettings>
  >(savedConfig.providers);
  const [youtubeApiKeyDraft, setYoutubeApiKeyDraft] = useState(() =>
    loadYouTubeApiKey()
  );
  const [maxSkills, setMaxSkills] = useState(20);
  const [autoMode, setAutoMode] = useState<"off" | "auto">("off");
  const [sourceNotice, setSourceNotice] = useState("");
  const [playlistInfo, setPlaylistInfo] = useState<{
    source: string;
    count: number;
    truncatedAt15: boolean;
    debugErrors: string[];
  } | null>(null);
  const [rssDebugOpen, setRssDebugOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const draftPreset = AI_PROVIDER_PRESETS[providerDraft];
  const draftSettings = providerDrafts[providerDraft];
  const activePreset = AI_PROVIDER_PRESETS[savedConfig.activeProvider];
  const activeSettings = savedConfig.providers[savedConfig.activeProvider];
  const activeModel =
    activeSettings.model.trim() || activePreset.defaultModel || "not set";
  const activeApiKey = activeSettings.apiKey.trim();
  const detectedPlaylist = parseYouTubePlaylistUrl(sourceText);
  const detectedYouTubeUrl = detectedPlaylist
    ? null
    : getCleanYouTubeUrl(sourceText);
  const showAutoOption = Boolean(detectedPlaylist || detectedYouTubeUrl);
  const isAutoSelected = showAutoOption && autoMode === "auto";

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

  const handlePdfUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setPdfBusy(true);
    setError("");
    try {
      const { extractPdfText } = await import("../utils/pdf");
      const text = await extractPdfText(file);
      if (!text.trim()) {
        throw new Error("No selectable text was found in that PDF.");
      }
      setSourceText((prev) =>
        prev.trim() ? `${prev.trim()}\n\n${text}` : text
      );
      setPdfName(file.name);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not read that PDF."
      );
    } finally {
      setPdfBusy(false);
    }
  };

  const handleSourcePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = event.clipboardData.getData("text");
    const target = event.currentTarget;
    const start = target.selectionStart ?? sourceText.length;
    const end = target.selectionEnd ?? start;

    const insertPasted = (value: string) => {
      event.preventDefault();
      updateSourceText(
        `${sourceText.slice(0, start)}${value}${sourceText.slice(end)}`
      );
      setError("");
    };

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

  const handleCopyPrompt = async () => {
    if (!sourceText.trim()) return;
    try {
      await copyTextToClipboard(
        buildAiPrompt(sourceText, isAutoSelected ? undefined : maxSkills)
      );
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setError("Could not copy the prompt to the clipboard.");
    }
  };

  const handleGenerate = async () => {
    setError("");
    setSourceNotice("");
    setPlaylistInfo(null);
    setRssDebugOpen(false);
    setGenerating(true);
    let stats: GenerationStats | undefined;
    try {
      const tree = await generateSkillTreeFromText(sourceText, {
        maxNodes: isAutoSelected ? undefined : maxSkills,
        onNotice: (message) =>
          setSourceNotice((previous) =>
            previous ? `${previous} ${message}` : message
          ),
        onPlaylistInfo: setPlaylistInfo,
        onGenerationStats: (value) => {
          stats = value;
        },
      });
      onTreeGenerated(tree, stats);
      updateSourceText("");
      setPdfName("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not generate the tree."
      );
    } finally {
      setGenerating(false);
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-[60]">
      <div
        className="absolute inset-0 bg-rpg-bg/70 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[620px] max-w-[calc(100vw-2rem)] max-h-[85vh] rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl flex flex-col max-md:left-0 max-md:top-0 max-md:h-[100dvh] max-md:max-h-none max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-none max-md:border-0">
        <div className="p-4 border-b border-rpg-border flex items-center justify-between">
          <h2 className="text-sm font-bold text-rpg-text tracking-tight flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-rpg-accent" />
            Generate New Tree
          </h2>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setSettingsOpen((open) => !open)}
              title="AI provider settings"
              className={`w-7 h-7 rounded-lg flex items-center justify-center transition ${
                settingsOpen
                  ? "bg-rpg-accent/15 text-rpg-accent"
                  : "text-rpg-text-dimmed hover:text-rpg-text hover:bg-rpg-panel-hover"
              }`}
            >
              <Settings className="h-4 w-4" />
            </button>
            <button
              onClick={onClose}
              className="w-7 h-7 rounded-lg hover:bg-rpg-panel-hover flex items-center justify-center text-rpg-text-dimmed hover:text-rpg-text transition"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {settingsOpen && (
            <div className="rounded-xl border border-rpg-accent/30 bg-rpg-accent/5 p-3.5 space-y-3">
              <div className="space-y-2">
                <label className="text-[11px] font-bold text-rpg-text uppercase tracking-wider">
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
                  <p className="text-[9px] text-rpg-text-dimmed font-mono truncate">
                    {draftPreset.baseUrl}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <label className="text-[11px] font-bold text-rpg-text uppercase tracking-wider">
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
                <label className="text-[11px] font-bold text-rpg-text uppercase tracking-wider">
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
                  <label className="text-[11px] font-bold text-rpg-text uppercase tracking-wider">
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
                <label className="text-[11px] font-bold text-rpg-text uppercase tracking-wider">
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
                <p className="text-[10px] text-rpg-text-dimmed leading-relaxed">
                  Each provider is stored separately in this browser&apos;s
                  localStorage. Never bundled into the app.
                </p>
                <button
                  onClick={handleSaveSettings}
                  className="shrink-0 px-3.5 py-2 rounded-xl border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent text-[11px] font-medium hover:bg-rpg-accent/20 transition"
                >
                  Save
                </button>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-rpg-text-dimmed uppercase tracking-wider">
                Source material
              </span>
              <span className="text-[10px] text-rpg-text-dimmed">
                syllabus, playlist, or PDF text
              </span>
            </div>
            <textarea
              value={sourceText}
              onChange={(e) => {
                updateSourceText(e.target.value);
                setError("");
              }}
              onPaste={handleSourcePaste}
              className="w-full min-h-[180px] p-3.5 rounded-xl border border-rpg-border bg-rpg-panel/40 text-rpg-text text-sm focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
              placeholder={
                "Paste a syllabus, course outline, or YouTube playlist list here...\n\nExample:\n1. Relational Databases\n2. SQL Queries\n3. Joins & Aggregations"
              }
            />
            {detectedPlaylist ? (
              <div className="flex items-center gap-1.5 text-[10px] text-rpg-accent">
                <Video className="h-3.5 w-3.5" />
                YouTube playlist detected · videos and chapter timestamps will
                be fetched before generation.
              </div>
            ) : detectedYouTubeUrl ? (
              <div className="flex items-center gap-1.5 text-[10px] text-rpg-accent">
                <Video className="h-3.5 w-3.5" />
                YouTube link detected · its real title and channel will be
                fetched before generation.
              </div>
            ) : null}
          </div>

          <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 px-3.5 py-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <label
                  htmlFor="max-skills-slider"
                  className="text-[11px] font-bold text-rpg-text uppercase tracking-wider"
                >
                  Max Skills
                </label>
                <p className="text-[10px] text-rpg-text-dimmed mt-0.5">
                  {detectedPlaylist
                    ? isAutoSelected
                      ? "Auto uses the full playlist (up to 350). Drag slider to cap."
                      : `Capped at up to ${maxSkills} skills from the playlist.`
                    : detectedYouTubeUrl
                      ? isAutoSelected
                        ? "Auto inspects study timestamps before generating (up to 350)."
                        : "Set max skills (5–350), or choose Auto to size from timestamps."
                      : "Select max skills (5–350) for text or PDF."}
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
                    className={`min-h-[30px] max-md:min-h-[44px] px-2.5 rounded-lg border text-[11px] font-bold transition ${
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
                  <span className="min-w-[2.5rem] text-right font-mono text-xs font-bold text-rpg-accent">
                    {maxSkills}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="font-mono text-[10px] text-rpg-text-dimmed shrink-0">
                5
              </span>
              <input
                id="max-skills-slider"
                type="range"
                min={5}
                max={350}
                step={5}
                value={maxSkills}
                onChange={(event) => {
                  setMaxSkills(Number(event.target.value));
                  if (autoMode === "auto") {
                    setAutoMode("off");
                  }
                }}
                aria-label="Max skills"
                style={{ accentColor: "var(--color-rpg-accent)" }}
                className={`h-1.5 max-md:h-6 min-w-0 flex-1 cursor-pointer transition-opacity ${
                  isAutoSelected ? "opacity-55 hover:opacity-100" : ""
                }`}
              />
              <span className="font-mono text-[10px] text-rpg-text-dimmed shrink-0">
                350
              </span>
            </div>
          </div>

          {playlistInfo && (
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-rpg-text-dimmed">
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
            <div className="flex items-start gap-2 px-3 py-2 rounded-lg border border-rpg-warning/40 bg-rpg-warning/10 text-[10px] text-rpg-warning">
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
                      className="text-[9px] font-bold underline underline-offset-2 hover:text-rpg-text transition"
                    >
                      Why?
                    </button>
                    {rssDebugOpen && (
                      <ul className="space-y-0.5 text-[9px] leading-relaxed">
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

          {sourceNotice && (
            <div className="flex items-start gap-2 px-3 py-2 rounded-lg border border-rpg-warning/40 bg-rpg-warning/10 text-[10px] text-rpg-warning">
              <span className="font-bold shrink-0">Note:</span>
              <span>{sourceNotice}</span>
            </div>
          )}

          <div className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-rpg-text">
                  <FileText className="h-3.5 w-3.5 text-rpg-accent" />
                  Upload a PDF
                </div>
                <p className="text-[10px] text-rpg-text-dimmed truncate mt-0.5">
                  {pdfBusy
                    ? "Extracting text..."
                    : pdfName
                      ? pdfName
                      : "Text is extracted in your browser and appended above."}
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf"
                onChange={handlePdfUpload}
                className="hidden"
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={pdfBusy}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rpg-border bg-rpg-panel/60 text-[11px] font-medium text-rpg-text hover:bg-rpg-panel-hover transition disabled:opacity-40"
              >
                {pdfBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                Choose PDF
              </button>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 px-3 py-2 rounded-lg border border-red/40 bg-red/10 text-red-400 text-xs">
              <span className="font-bold shrink-0">Error:</span> {error}
            </div>
          )}

          {!activeApiKey && savedConfig.activeProvider !== "custom" && (
            <p className="text-[10px] text-rpg-text-dimmed">
              Add a {activePreset.label} API key with the gear icon to generate
              automatically, or copy the AI prompt and run it yourself.
            </p>
          )}
        </div>

        <div className="p-4 border-t border-rpg-border flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <button
              onClick={handleCopyPrompt}
              disabled={!sourceText.trim()}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[11px] font-medium text-rpg-text hover:bg-rpg-panel-hover transition disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {copied ? (
                <Check className="h-4 w-4 text-rpg-success" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              {copied ? "Prompt Copied" : "Copy AI Prompt"}
            </button>

            <span
              className="flex items-center gap-1 rounded-full border border-rpg-border bg-rpg-panel/50 px-2 py-1 text-[9px] text-rpg-text-dimmed max-w-[300px]"
              title={`Using ${activePreset.label} · ${activeModel}`}
            >
              <Sparkles className="h-3 w-3 shrink-0 text-rpg-accent" />
              <span className="truncate">
                Using: {activePreset.label} · {activeModel}
              </span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[11px] font-medium text-rpg-text hover:bg-rpg-panel-hover transition"
            >
              Cancel
            </button>
            <button
              onClick={handleGenerate}
              disabled={
                !sourceText.trim() ||
                generating ||
                (!activeApiKey && savedConfig.activeProvider !== "custom")
              }
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[11px] font-medium text-rpg-accent hover:bg-rpg-accent/20 disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              {generating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              {generating ? "Generating..." : "Generate with AI"}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
