// Tiny zero-asset RPG sound synthesizer using the Web Audio API
const MUTE_STORAGE_KEY = "loretree-sound-muted";

let audioContext: AudioContext | null = null;

export function isSoundMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function setSoundMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_STORAGE_KEY, String(muted));
  } catch {
    // Ignore storage failures.
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioContext) {
    const AudioContextClass = window.AudioContext;
    if (!AudioContextClass) return null;
    audioContext = new AudioContextClass();
  }
  if (audioContext.state === "suspended") {
    void audioContext.resume();
  }
  return audioContext;
}

function playTone(
  frequency: number,
  delaySeconds: number,
  durationSeconds: number,
  type: OscillatorType = "sine",
  volume = 0.03
): void {
  const context = getAudioContext();
  if (!context || isSoundMuted()) return;

  const start = context.currentTime + delaySeconds;
  const oscillator = context.createOscillator();
  const gain = context.createGain();

  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(
    0.0001,
    start + Math.max(0.05, durationSeconds)
  );

  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + Math.max(0.06, durationSeconds) + 0.02);
}

export function playTick(): void {
  playTone(880, 0, 0.05, "triangle", 0.02);
}

export function playComplete(): void {
  playTone(523.25, 0, 0.12, "sine", 0.03);
  playTone(783.99, 0.1, 0.18, "sine", 0.028);
}

export function playLevelUp(): void {
  [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
    playTone(frequency, index * 0.09, 0.18, "triangle", 0.026);
  });
}

export function playVictory(): void {
  [392, 523.25, 659.25, 783.99].forEach((frequency, index) => {
    playTone(frequency, index * 0.12, 0.28, "sine", 0.03);
  });
}

export function playRealmConquered(): void {
  const melody = [523.25, 659.25, 783.99, 1046.5, 1318.51];
  melody.forEach((frequency, index) => {
    playTone(frequency, index * 0.14, 0.4, "triangle", 0.032);
  });
  playTone(261.63, 0.1, 0.7, "sine", 0.02);
  playTone(392, 0.24, 0.7, "sine", 0.02);
  playTone(523.25, 0.38, 0.8, "sine", 0.022);
}
