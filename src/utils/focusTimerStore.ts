// Isolated external Focus Timer store driven by useSyncExternalStore.
//
// Ticking every 1 second notifies ONLY leaf components displaying the clock
// (TopBar pill, FocusTimerControl, minimized orb badges) — keeping App and the
// 350-node TreeCanvas completely isolated with ZERO re-renders per second.
import { useSyncExternalStore } from "react";
import { syncFocusTimer, type FocusTimerState } from "./focusTimer";

type Listener = () => void;

export interface FocusTimerCoarseStatus {
  isRunning: boolean;
  nodeId: string | null;
  treeId: string | null;
  durationMinutes: number;
  completed: boolean;
}

let state: FocusTimerState | null = null;
let coarseSnapshot: FocusTimerCoarseStatus = {
  isRunning: false,
  nodeId: null,
  treeId: null,
  durationMinutes: 0,
  completed: false,
};

let tickerId: number | null = null;
const fullListeners = new Set<Listener>();
const coarseListeners = new Set<Listener>();
let visibilityAttached = false;

function computeCoarse(next: FocusTimerState | null): FocusTimerCoarseStatus {
  if (!next) {
    return {
      isRunning: false,
      nodeId: null,
      treeId: null,
      durationMinutes: 0,
      completed: false,
    };
  }
  return {
    isRunning: next.isRunning,
    nodeId: next.nodeId,
    treeId: next.treeId,
    durationMinutes: next.durationMinutes,
    completed: next.isRunning && next.secondsLeft <= 0,
  };
}

function coarseEqual(a: FocusTimerCoarseStatus, b: FocusTimerCoarseStatus): boolean {
  return (
    a.isRunning === b.isRunning &&
    a.nodeId === b.nodeId &&
    a.treeId === b.treeId &&
    a.durationMinutes === b.durationMinutes &&
    a.completed === b.completed
  );
}

function ensureVisibilityListener() {
  if (visibilityAttached || typeof document === "undefined") return;
  visibilityAttached = true;
  document.addEventListener("visibilitychange", () => {
    if (state) {
      setFocusTimerState(syncFocusTimer(state));
    }
  });
}

function ensureTicker(running: boolean) {
  if (typeof window === "undefined") return;
  if (running && tickerId === null) {
    ensureVisibilityListener();
    tickerId = window.setInterval(() => {
      if (state && state.isRunning) {
        setFocusTimerState(syncFocusTimer(state));
      }
    }, 1000);
  } else if (!running && tickerId !== null) {
    window.clearInterval(tickerId);
    tickerId = null;
  }
}

export function setFocusTimerState(
  updater:
    | FocusTimerState
    | null
    | ((prev: FocusTimerState | null) => FocusTimerState | null)
): void {
  const next = typeof updater === "function" ? updater(state) : updater;
  if (next === state) return;
  state = next;
  ensureTicker(Boolean(state?.isRunning));

  for (const listener of fullListeners) listener();

  const nextCoarse = computeCoarse(state);
  if (!coarseEqual(coarseSnapshot, nextCoarse)) {
    coarseSnapshot = nextCoarse;
    for (const listener of coarseListeners) listener();
  }
}

export function getFocusTimerState(): FocusTimerState | null {
  return state;
}

function subscribeFull(listener: Listener): () => void {
  fullListeners.add(listener);
  return () => fullListeners.delete(listener);
}

function subscribeCoarse(listener: Listener): () => void {
  coarseListeners.add(listener);
  return () => coarseListeners.delete(listener);
}

function getCoarseSnapshot(): FocusTimerCoarseStatus {
  return coarseSnapshot;
}

/** Subscribes to per-second updates (leaf timer clocks only). */
export function useFocusTimer(): FocusTimerState | null {
  return useSyncExternalStore(
    subscribeFull,
    getFocusTimerState,
    getFocusTimerState
  );
}

/** Subscribes ONLY to start/pause/resume/reset/completion (0 ticks/sec in App). */
export function useFocusTimerStatus(): FocusTimerCoarseStatus {
  return useSyncExternalStore(
    subscribeCoarse,
    getCoarseSnapshot,
    getCoarseSnapshot
  );
}
