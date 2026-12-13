// Catches render/lazy-chunk errors so the app never goes fully black.
import { Component, type ErrorInfo, type ReactNode } from "react";

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  error: Error | null;
}

export default class AppErrorBoundary extends Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("LoreTree crashed:", error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="flex min-h-screen items-center justify-center bg-rpg-bg p-6 text-rpg-text">
        <div className="w-full max-w-lg rounded-2xl border border-red/30 bg-rpg-panel p-6 shadow-2xl">
          <h1 className="text-lg font-bold">Something went wrong</h1>
          <p className="mt-2 text-sm leading-relaxed text-rpg-text-dimmed">
            LoreTree hit an unexpected error. Your saved trees, notes, and XP are
            safe.
          </p>
          <pre className="mt-3 max-h-40 overflow-auto rounded-lg border border-rpg-border bg-rpg-bg p-3 text-[10px] leading-relaxed text-red-300">
            {this.state.error.message}
          </pre>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              onClick={() => this.setState({ error: null })}
              className="rounded-lg border border-rpg-border bg-rpg-panel/60 px-3 py-2 text-[11px] font-bold text-rpg-text transition hover:bg-rpg-panel-hover"
            >
              Try again
            </button>
            <button
              onClick={() => window.location.reload()}
              className="rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 px-3 py-2 text-[11px] font-bold text-rpg-accent transition hover:bg-rpg-accent/20"
            >
              Reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}
