// Modal for building a new tree from syllabus text, a PDF, or Gemini
import {
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
} from "react";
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
  DEFAULT_GEMINI_MODEL,
  findYouTubeUrl,
  generateSkillTreeFromText,
  getCleanYouTubeUrl,
  isOnlyYouTubeUrl,
  loadGeminiApiKey,
  loadGeminiModel,
  loadYouTubeApiKey,
  saveGeminiApiKey,
  saveGeminiModel,
  saveYouTubeApiKey,
} from "../utils/aiGenerator";
import { extractPdfText } from "../utils/pdf";

interface GenerateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onTreeGenerated: (tree: SkillTree) => void;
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
  const [apiKey, setApiKey] = useState(() => loadGeminiApiKey());
  const [apiKeyDraft, setApiKeyDraft] = useState(() => loadGeminiApiKey());
  const [model, setModel] = useState(() => loadGeminiModel());
  const [modelDraft, setModelDraft] = useState(() => loadGeminiModel());
  const [youtubeApiKeyDraft, setYoutubeApiKeyDraft] = useState(() =>
    loadYouTubeApiKey()
  );
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handlePdfUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setPdfBusy(true);
    setError("");
    try {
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
    if (!isOnlyYouTubeUrl(pasted)) return;

    const link = findYouTubeUrl(pasted);
    if (!link) return;

    event.preventDefault();
    const target = event.currentTarget;
    const start = target.selectionStart ?? sourceText.length;
    const end = target.selectionEnd ?? start;
    setSourceText(
      `${sourceText.slice(0, start)}${link.clean}${sourceText.slice(end)}`
    );
    setError("");
  };

  const handleSaveSettings = () => {
    saveGeminiApiKey(apiKeyDraft);
    saveGeminiModel(modelDraft);
    saveYouTubeApiKey(youtubeApiKeyDraft);
    setApiKey(apiKeyDraft.trim());
    setModel(modelDraft.trim() || DEFAULT_GEMINI_MODEL);
    setSettingsOpen(false);
  };

  const handleCopyPrompt = async () => {
    if (!sourceText.trim()) return;
    try {
      await copyTextToClipboard(buildAiPrompt(sourceText));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setError("Could not copy the prompt to the clipboard.");
    }
  };

  const handleGenerate = async () => {
    setError("");
    setGenerating(true);
    try {
      const tree = await generateSkillTreeFromText(sourceText, apiKey, model);
      onTreeGenerated(tree);
      setSourceText("");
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

  return (
    <div className="fixed inset-0 z-50">
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[620px] max-w-[calc(100vw-2rem)] max-h-[85vh] rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl flex flex-col">
        <div className="p-4 border-b border-rpg-border flex items-center justify-between">
          <h2 className="text-sm font-bold text-rpg-text tracking-tight flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-rpg-accent" />
            Generate New Tree
          </h2>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setSettingsOpen((open) => !open)}
              title="Gemini API settings"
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
                  Gemini API key
                </label>
                <input
                  type="password"
                  value={apiKeyDraft}
                  onChange={(e) => setApiKeyDraft(e.target.value)}
                  placeholder="AIza..."
                  className="w-full p-3 rounded-xl border border-rpg-border bg-rpg-panel/60 text-rpg-text text-sm font-mono focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[11px] font-bold text-rpg-text uppercase tracking-wider">
                  Model
                </label>
                <input
                  value={modelDraft}
                  onChange={(e) => setModelDraft(e.target.value)}
                  placeholder={DEFAULT_GEMINI_MODEL}
                  className="w-full p-3 rounded-xl border border-rpg-border bg-rpg-panel/60 text-rpg-text text-sm font-mono focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
                />
              </div>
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
                  Stored only in this browser&apos;s localStorage. Never
                  bundled into the app.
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
                setSourceText(e.target.value);
                setError("");
              }}
              onPaste={handleSourcePaste}
              className="w-full min-h-[180px] p-3.5 rounded-xl border border-rpg-border bg-rpg-panel/40 text-rpg-text text-sm focus:outline-none focus:border-rpg-accent/60 focus:ring-1 focus:ring-rpg-accent transition"
              placeholder={
                "Paste a syllabus, course outline, or YouTube playlist list here...\n\nExample:\n1. Relational Databases\n2. SQL Queries\n3. Joins & Aggregations"
              }
            />
            {getCleanYouTubeUrl(sourceText) && (
              <div className="flex items-center gap-1.5 text-[10px] text-rpg-accent">
                <Video className="h-3.5 w-3.5" />
                YouTube link detected · its real title and channel will be
                fetched before generation.
              </div>
            )}
          </div>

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

          {!apiKey && (
            <p className="text-[10px] text-rpg-text-dimmed">
              Add a Gemini API key with the gear icon to generate automatically,
              or copy the AI prompt and run it yourself.
            </p>
          )}
        </div>

        <div className="p-4 border-t border-rpg-border flex items-center justify-between gap-2">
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

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-rpg-border bg-rpg-panel/50 text-[11px] font-medium text-rpg-text hover:bg-rpg-panel-hover transition"
            >
              Cancel
            </button>
            <button
              onClick={handleGenerate}
              disabled={!sourceText.trim() || !apiKey || generating}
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
    </div>
  );
}
