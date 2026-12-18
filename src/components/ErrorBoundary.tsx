// Crash-proof boundary with safe backup export and non-destructive recovery.
import { Component, type ErrorInfo, type ReactNode } from "react";
import {
  createBackup,
  getRecoverySnapshot,
  loadWorkspaceFromLocalStorage,
  readWorkspaceFromDb,
  type PersistedWorkspace,
} from "../utils/storage";
import { copyTextToClipboard } from "../utils/clipboard";
import { downloadTextFile } from "../utils/download";
import { getDateKey } from "../utils/profile";
import { APP_VERSION } from "../data/version";

const UI_RESET_KEYS = [
  "loretree-study-layout",
  "loretree-notes-prefs",
  "loretree-minimap-prefs",
  "loretree-soundscape-prefs",
  "loretree-visual-prefs",
  "loretree-fx-enabled",
  "loretree-sound-muted",
  "loretree-session-intro",
];

const SAFE_COLORS = {
  bg: "#0b0f19",
  panel: "#111827",
  border: "#253045",
  text: "#e2e8f0",
  dim: "#94a3b8",
  accent: "#22d3ee",
  warning: "#fbbf24",
  danger: "#f87171",
};

interface ErrorBoundaryProps {
  children: ReactNode;
  /** Short context shown above the error, e.g. "The skill canvas". */
  label?: string;
  /** Fill the available pane instead of the whole viewport. */
  compact?: boolean;
  /** Optional recovery callback that runs when Try Again is pressed. */
  onRetry?: () => void;
}

interface ErrorBoundaryState {
  error: Error | null;
  errorInfo: ErrorInfo | null;
  detailsOpen: boolean;
  status: string;
  busy: boolean;
}

export default class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    error: null,
    errorInfo: null,
    detailsOpen: false,
    status: "",
    busy: false,
  };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("LoreTree error boundary:", error, info);
    this.setState({ errorInfo: info });
  }

  private handleTryAgain = () => {
    this.props.onRetry?.();
    this.setState({ error: null, errorInfo: null, status: "" });
  };

  private handleReload = () => {
    window.location.reload();
  };

  private handleCopyError = async () => {
    const { error, errorInfo } = this.state;
    if (!error) return;
    const payload = [
      `LoreTree error: ${error.message}`,
      error.stack ? `\nStack:\n${error.stack}` : "",
      errorInfo?.componentStack
        ? `\nComponent stack:${errorInfo.componentStack}`
        : "",
      `\nWhen: ${new Date().toISOString()}`,
      `Version: ${APP_VERSION}`,
    ].join("\n");

    try {
      await copyTextToClipboard(payload);
      this.setState({ status: "Error details copied." });
    } catch {
      this.setState({ status: "Copy failed. Select the details manually." });
    }
  };

  private handleExportBackup = async () => {
    this.setState({ busy: true, status: "" });
    try {
      let workspace: PersistedWorkspace | null = getRecoverySnapshot();
      if (!workspace) {
        const record = await readWorkspaceFromDb();
        workspace = record?.workspace ?? null;
      }
      if (!workspace) workspace = loadWorkspaceFromLocalStorage();

      const hasData =
        workspace.library.trees.length > 0 ||
        Object.keys(workspace.progressByTree).length > 0;
      if (!hasData) {
        this.setState({
          busy: false,
          status: "No recoverable workspace data was found.",
        });
        return;
      }

      const backup = createBackup(
        workspace.library,
        workspace.progressByTree,
        workspace.resourceUrls,
        workspace.profile
      );
      downloadTextFile(
        `loretree-safe-backup-${getDateKey(new Date())}.loretree.json`,
        JSON.stringify(backup, null, 2),
        "application/json"
      );
      this.setState({ busy: false, status: "Safe backup exported." });
    } catch {
      this.setState({
        busy: false,
        status: "Could not export a backup. Try the ⋯ menu after reloading.",
      });
    }
  };

  private handleResetUiPrefs = () => {
    const cleared: string[] = [];
    for (const key of UI_RESET_KEYS) {
      try {
        if (localStorage.getItem(key) !== null) {
          localStorage.removeItem(key);
          cleared.push(key);
        }
      } catch {
        // Ignore storage failures.
      }
    }
    this.setState({
      status:
        cleared.length > 0
          ? `Reset ${cleared.length} UI preference key(s). Your trees, notes, and XP were not touched.`
          : "No optional UI preferences needed resetting.",
    });
  };

  render() {
    const { error, errorInfo, detailsOpen, status, busy } = this.state;
    if (!error) return this.props.children;

    return (
      <div
        className={`flex w-full items-center justify-center p-4 sm:p-6 ${
          this.props.compact ? "min-h-[260px] h-full" : "min-h-screen"
        }`}
        style={{ backgroundColor: `var(--color-rpg-bg, ${SAFE_COLORS.bg})` }}
      >
        <div
          className="w-full max-w-2xl overflow-hidden rounded-2xl border shadow-2xl"
          style={{
            backgroundColor: `var(--color-rpg-panel, ${SAFE_COLORS.panel})`,
            borderColor: `var(--color-rpg-border, ${SAFE_COLORS.border})`,
            color: `var(--color-rpg-text, ${SAFE_COLORS.text})`,
          }}
        >
          <div
            className="flex items-start gap-3 border-b p-4 sm:p-5"
            style={{
              borderColor: `var(--color-rpg-border, ${SAFE_COLORS.border})`,
            }}
          >
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border text-lg font-black"
              style={{
                color: `var(--color-rpg-warning, ${SAFE_COLORS.warning})`,
                borderColor: `color-mix(in srgb, var(--color-rpg-warning, ${SAFE_COLORS.warning}) 40%, transparent)`,
                backgroundColor: `color-mix(in srgb, var(--color-rpg-warning, ${SAFE_COLORS.warning}) 12%, transparent)`,
              }}
              aria-hidden="true"
            >
              !
            </span>
            <div className="min-w-0">
              <h1 className="text-base font-bold">
                {this.props.label
                  ? `${this.props.label} hit an error`
                  : "Something went wrong"}
              </h1>
              <p
                className="mt-1 text-xs leading-relaxed"
                style={{
                  color: `var(--color-rpg-text-dim, ${SAFE_COLORS.dim})`,
                }}
              >
                Your saved trees, notes, and XP are still on disk. Export a safe
                backup before retrying if you want an extra copy.
              </p>
            </div>
          </div>

          <div className="space-y-3 p-4 sm:p-5">
            <p className="break-words text-sm font-semibold" style={{ color: `var(--color-rpg-text, ${SAFE_COLORS.text})` }}>
              {error.message || "An unexpected error occurred."}
            </p>

            <div>
              <button
                onClick={() =>
                  this.setState((previous) => ({
                    detailsOpen: !previous.detailsOpen,
                  }))
                }
                aria-expanded={detailsOpen}
                className="rounded-lg border px-3 py-1.5 text-[11px] font-bold transition"
                style={{
                  borderColor: `var(--color-rpg-border, ${SAFE_COLORS.border})`,
                  color: `var(--color-rpg-text-dim, ${SAFE_COLORS.dim})`,
                }}
              >
                {detailsOpen ? "Hide technical details" : "Show technical details"}
              </button>
              {detailsOpen && (
                <pre
                  className="mt-2 max-h-56 overflow-auto rounded-lg border p-3 text-[10px] leading-relaxed whitespace-pre-wrap break-words"
                  style={{
                    borderColor: `var(--color-rpg-border, ${SAFE_COLORS.border})`,
                    backgroundColor: `var(--color-rpg-bg, ${SAFE_COLORS.bg})`,
                    color: `var(--color-rpg-text-dimmed, ${SAFE_COLORS.dim})`,
                  }}
                >
                  {error.message}
                  {error.stack ? `\n\n${error.stack}` : ""}
                  {errorInfo?.componentStack
                    ? `\n\nComponent stack:${errorInfo.componentStack}`
                    : ""}
                </pre>
              )}
            </div>

            {status && (
              <p
                className="rounded-lg border px-3 py-2 text-[11px] font-bold"
                style={{
                  borderColor: `var(--color-rpg-accent, ${SAFE_COLORS.accent})`,
                  color: `var(--color-rpg-accent, ${SAFE_COLORS.accent})`,
                  backgroundColor: `color-mix(in srgb, var(--color-rpg-accent, ${SAFE_COLORS.accent}) 10%, transparent)`,
                }}
              >
                {status}
              </p>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                onClick={this.handleTryAgain}
                className="rounded-lg border px-3 py-2 text-[11px] font-bold transition"
                style={{
                  borderColor: `var(--color-rpg-accent, ${SAFE_COLORS.accent})`,
                  color: `var(--color-rpg-accent, ${SAFE_COLORS.accent})`,
                  backgroundColor: `color-mix(in srgb, var(--color-rpg-accent, ${SAFE_COLORS.accent}) 12%, transparent)`,
                }}
              >
                Try Again
              </button>
              <button
                onClick={this.handleReload}
                className="rounded-lg border px-3 py-2 text-[11px] font-bold transition"
                style={{
                  borderColor: `var(--color-rpg-border, ${SAFE_COLORS.border})`,
                  color: `var(--color-rpg-text, ${SAFE_COLORS.text})`,
                }}
              >
                Reload App
              </button>
              <button
                onClick={() => void this.handleExportBackup()}
                disabled={busy}
                className="rounded-lg border px-3 py-2 text-[11px] font-bold transition disabled:opacity-50"
                style={{
                  borderColor: `color-mix(in srgb, var(--color-rpg-success, #34d399) 45%, transparent)`,
                  color: `var(--color-rpg-success, #34d399)`,
                  backgroundColor: `color-mix(in srgb, var(--color-rpg-success, #34d399) 10%, transparent)`,
                }}
              >
                {busy ? "Exporting…" : "Export Safe Backup"}
              </button>
              <button
                onClick={() => void this.handleCopyError()}
                className="rounded-lg border px-3 py-2 text-[11px] font-bold transition"
                style={{
                  borderColor: `var(--color-rpg-border, ${SAFE_COLORS.border})`,
                  color: `var(--color-rpg-text-dim, ${SAFE_COLORS.dim})`,
                }}
              >
                Copy Error
              </button>
              <button
                onClick={this.handleResetUiPrefs}
                className="rounded-lg border px-3 py-2 text-[11px] font-bold transition"
                style={{
                  borderColor: `color-mix(in srgb, var(--color-rpg-warning, ${SAFE_COLORS.warning}) 40%, transparent)`,
                  color: `var(--color-rpg-warning, ${SAFE_COLORS.warning})`,
                }}
                title="Clears only optional UI preferences. Trees, notes, and XP are untouched."
              >
                Reset UI Layout Prefs
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
}
