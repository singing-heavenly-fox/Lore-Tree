// Shared persistent focus-timer state and helpers
export interface FocusTimerState {
  nodeId: string;
  treeId: string;
  durationMinutes: number;
  secondsLeft: number;
  isRunning: boolean;
}

export function formatTimerClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(
    2,
    "0"
  )}`;
}

let audioContext: AudioContext | null = null;

/** Call from a user gesture (Start) so the completion chime can play later. */
export function primeFocusAudio(): void {
  if (typeof window === "undefined") return;
  if (!audioContext) {
    const AudioContextClass = window.AudioContext;
    if (!AudioContextClass) return;
    audioContext = new AudioContextClass();
  }
  void audioContext.resume();
}

export function playFocusChime(): void {
  const context = audioContext;
  if (!context) return;
  if (context.state === "suspended") void context.resume();

  const now = context.currentTime;
  [523.25, 659.25, 783.99].forEach((frequency, index) => {
    const start = now + index * 0.16;
    const oscillator = context.createOscillator();
    const gain = context.createGain();

    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.08, start + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.9);

    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + 1);
  });
}
