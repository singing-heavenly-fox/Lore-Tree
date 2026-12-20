// Tiny zero-asset RPG sound synthesizer using the Web Audio API
import {
  DEFAULT_SOUND_PACK_ID,
  isSoundPackId,
} from "../data/soundPacks";

const MUTE_STORAGE_KEY = "loretree-sound-muted";

let audioContext: AudioContext | null = null;
let sharedMasterBus: { input: GainNode; analyser: AnalyserNode } | null =
  null;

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
  if (muted) stopSoundscape();
}

export function getSharedAudioContext(): AudioContext | null {
  return getAudioContext();
}

/**
 * Shared read-only analyser for music + ambience. The signal still reaches
 * the destination unchanged; an AnalyserNode only taps a copy.
 */
export function getSharedAnalyser(): AnalyserNode | null {
  if (sharedMasterBus) return sharedMasterBus.analyser;
  const context = getAudioContext();
  if (!context) return null;
  return ensureSharedMasterBus(context).analyser;
}

function ensureSharedMasterBus(context: AudioContext): {
  input: GainNode;
  analyser: AnalyserNode;
} {
  if (!sharedMasterBus) {
    const input = context.createGain();
    const analyser = context.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.8;
    input.connect(analyser);
    analyser.connect(context.destination);
    sharedMasterBus = { input, analyser };
  }
  return sharedMasterBus;
}

export function getSharedMasterInput(context: AudioContext): GainNode {
  return ensureSharedMasterBus(context).input;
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

// --- Musical SFX engine (pack-aware, shared Web Audio context) ---
export type SfxEvent =
  | "tap"
  | "complete"
  | "levelUp"
  | "bossWin"
  | "timerDone"
  | "error";

type PackVoice =
  | "marimba"
  | "rhodes"
  | "glass"
  | "kalimba"
  | "harp"
  | "bell"
  | "celesta";

interface PackConfig {
  root: number;
  scale: number[];
  voice: PackVoice;
  filter: number;
  gain: number;
}

const PACK_CONFIG: Record<string, PackConfig> = {
  "classic-rpg": {
    root: 261.63,
    scale: [0, 2, 4, 5, 7, 9, 11],
    voice: "marimba",
    filter: 4200,
    gain: 0.035,
  },
  "lofi-rhodes": {
    root: 220,
    scale: [0, 4, 7, 11, 14],
    voice: "rhodes",
    filter: 2600,
    gain: 0.03,
  },
  "cyber-terminal": {
    root: 329.63,
    scale: [0, 3, 5, 7, 10, 12],
    voice: "glass",
    filter: 5200,
    gain: 0.022,
  },
  "bamboo-zen": {
    root: 293.66,
    scale: [0, 2, 4, 7, 9],
    voice: "kalimba",
    filter: 3400,
    gain: 0.03,
  },
  "crystal-harp": {
    root: 392,
    scale: [0, 2, 4, 6, 7, 9, 11],
    voice: "harp",
    filter: 6200,
    gain: 0.022,
  },
  "cathedral-bell": {
    root: 196,
    scale: [0, 7, 12, 19, 24],
    voice: "bell",
    filter: 2400,
    gain: 0.03,
  },
  "celestial-starlight": {
    root: 523.25,
    scale: [0, 4, 7, 11, 14],
    voice: "celesta",
    filter: 5200,
    gain: 0.02,
  },
};

const EVENT_PATTERNS: Record<
  SfxEvent,
  { degree: number; time: number; duration: number; octave?: number }[]
> = {
  tap: [{ degree: 0, time: 0, duration: 0.1 }],
  complete: [
    { degree: 0, time: 0, duration: 0.16 },
    { degree: 2, time: 0.09, duration: 0.2 },
    { degree: 4, time: 0.19, duration: 0.32 },
  ],
  levelUp: [
    { degree: 0, time: 0, duration: 0.2 },
    { degree: 2, time: 0.1, duration: 0.2 },
    { degree: 4, time: 0.2, duration: 0.24 },
    { degree: 7, time: 0.32, duration: 0.55 },
  ],
  bossWin: [
    { degree: 0, time: 0, duration: 0.24 },
    { degree: 4, time: 0.12, duration: 0.24 },
    { degree: 7, time: 0.24, duration: 0.3 },
    { degree: 11, time: 0.4, duration: 0.65 },
  ],
  timerDone: [
    { degree: 7, time: 0, duration: 0.3 },
    { degree: 4, time: 0.18, duration: 0.35 },
    { degree: 0, time: 0.38, duration: 0.7 },
  ],
  error: [
    { degree: 0, time: 0, duration: 0.14, octave: -1 },
    { degree: 0, time: 0.16, duration: 0.22, octave: -1 },
  ],
};

let equippedSoundPack = DEFAULT_SOUND_PACK_ID;

export function setEquippedSoundPack(id: string): void {
  equippedSoundPack = isSoundPackId(id)
    ? id
    : DEFAULT_SOUND_PACK_ID;
}

export function getEquippedSoundPack(): string {
  return equippedSoundPack;
}

interface SfxBus {
  input: GainNode;
  reverbSend: GainNode;
}

let sfxBus: SfxBus | null = null;

function ensureSfxBus(context: AudioContext): SfxBus {
  if (sfxBus) return sfxBus;

  const input = context.createGain();
  input.gain.value = 0.7;

  const warmth = context.createBiquadFilter();
  warmth.type = "lowpass";
  warmth.frequency.value = 7800;
  warmth.Q.value = 0.4;

  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -20;
  compressor.knee.value = 22;
  compressor.ratio.value = 6;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.24;

  const reverbSend = context.createGain();
  reverbSend.gain.value = 0.16;

  const convolver = context.createConvolver();
  convolver.buffer = createReverbImpulse(context);

  input.connect(warmth).connect(compressor).connect(context.destination);
  reverbSend.connect(convolver).connect(input);

  sfxBus = { input, reverbSend };
  return sfxBus;
}

function synthSfxVoice(
  context: AudioContext,
  bus: SfxBus,
  options: {
    frequency: number;
    time: number;
    duration: number;
    type: OscillatorType;
    gain: number;
    filter: number;
    pan: number;
    fmRatio?: number;
    fmIndex?: number;
    detune?: number;
  }
): void {
  const now = context.currentTime + options.time;
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  const filter = context.createBiquadFilter();
  const panner = context.createStereoPanner();

  oscillator.type = options.type;
  oscillator.frequency.setValueAtTime(
    options.frequency * (1 + (Math.random() * 2 - 1) * 0.015),
    now
  );
  oscillator.detune.value = options.detune ?? 0;

  filter.type = "lowpass";
  filter.frequency.value = options.filter;
  filter.Q.value = 0.5;
  panner.pan.value = Math.min(
    0.85,
    Math.max(-0.85, options.pan + (Math.random() * 2 - 1) * 0.12)
  );

  if (options.fmRatio && options.fmIndex) {
    const modulator = context.createOscillator();
    const modGain = context.createGain();
    modulator.frequency.value = options.frequency * options.fmRatio;
    modGain.gain.value = options.frequency * options.fmIndex;
    modulator.connect(modGain).connect(oscillator.frequency);
    modulator.start(now);
    modulator.stop(now + options.duration + 0.1);
  }

  envelope.gain.setValueAtTime(0.0001, now);
  envelope.gain.exponentialRampToValueAtTime(
    Math.max(0.001, options.gain),
    now + 0.008
  );
  envelope.gain.exponentialRampToValueAtTime(
    0.0001,
    now + Math.max(0.06, options.duration)
  );

  oscillator.connect(filter).connect(envelope).connect(panner);
  panner.connect(bus.input);
  const send = context.createGain();
  send.gain.value = 0.16;
  panner.connect(send).connect(bus.reverbSend);

  oscillator.start(now);
  oscillator.stop(now + Math.max(0.08, options.duration) + 0.08);
}

function playPackEvent(event: SfxEvent, packId = equippedSoundPack): void {
  if (isSoundMuted()) return;
  const context = getAudioContext();
  if (!context) return;
  const bus = ensureSfxBus(context);
  const config = PACK_CONFIG[packId] ?? PACK_CONFIG[DEFAULT_SOUND_PACK_ID];
  const pattern = EVENT_PATTERNS[event];

  pattern.forEach((step, index) => {
    const scaleDegree =
      config.scale[
        Math.abs(step.degree) % config.scale.length
      ] +
      Math.floor(Math.abs(step.degree) / config.scale.length) * 12;
    const frequency =
      config.root *
      Math.pow(2, (step.degree < 0 ? -12 : scaleDegree) / 12) *
      Math.pow(2, step.octave ?? 0);

    const pan = pattern.length > 1 ? (index / (pattern.length - 1)) * 1.2 - 0.6 : 0;
    const base = {
      frequency,
      time: step.time,
      duration: step.duration,
      filter: config.filter,
      pan,
      gain: config.gain,
    };

    if (config.voice === "marimba") {
      synthSfxVoice(context, bus, {
        ...base,
        type: "triangle",
        fmRatio: 4,
        fmIndex: 0.06,
      });
    } else if (config.voice === "rhodes") {
      synthSfxVoice(context, bus, {
        ...base,
        type: "sine",
        fmRatio: 2.01,
        fmIndex: 0.1,
      });
      synthSfxVoice(context, bus, {
        ...base,
        type: "sine",
        gain: config.gain * 0.45,
        detune: 6,
        duration: step.duration * 1.15,
      });
    } else if (config.voice === "glass") {
      synthSfxVoice(context, bus, {
        ...base,
        type: "sine",
        fmRatio: 3.5,
        fmIndex: 0.18,
      });
    } else if (config.voice === "kalimba") {
      synthSfxVoice(context, bus, {
        ...base,
        type: "triangle",
        fmRatio: 5,
        fmIndex: 0.05,
      });
    } else if (config.voice === "harp") {
      synthSfxVoice(context, bus, {
        ...base,
        type: "sine",
        fmRatio: 2,
        fmIndex: 0.04,
        duration: step.duration * 1.3,
      });
      synthSfxVoice(context, bus, {
        ...base,
        type: "sine",
        frequency: frequency * 2,
        gain: config.gain * 0.25,
        pan: -pan,
      });
    } else if (config.voice === "bell") {
      synthSfxVoice(context, bus, {
        ...base,
        type: "sine",
        fmRatio: 3.5,
        fmIndex: 0.3,
        duration: step.duration * 1.5,
      });
      synthSfxVoice(context, bus, {
        ...base,
        type: "sine",
        frequency: frequency * 2.4,
        gain: config.gain * 0.22,
        pan: -pan,
        duration: step.duration * 1.2,
      });
    } else {
      synthSfxVoice(context, bus, {
        ...base,
        type: "sine",
        fmRatio: 4,
        fmIndex: 0.1,
      });
      synthSfxVoice(context, bus, {
        ...base,
        type: "triangle",
        frequency: frequency * 2,
        gain: config.gain * 0.2,
        pan: -pan,
        duration: step.duration * 1.1,
      });
    }
  });
}

export function playSoundPackEvent(packId: string, event: SfxEvent): void {
  playPackEvent(event, packId);
}

export function playSoundPackShowcase(packId: string): void {
  playPackEvent("tap", packId);
  window.setTimeout(() => playPackEvent("complete", packId), 420);
  window.setTimeout(() => playPackEvent("levelUp", packId), 900);
}

export function playTick(): void {
  playPackEvent("tap");
}

export function playComplete(): void {
  playPackEvent("complete");
}

export function playLevelUp(): void {
  playPackEvent("levelUp");
}

export function playVictory(): void {
  playPackEvent("bossWin");
}

export function playRealmConquered(): void {
  playPackEvent("levelUp");
}

export function playTimerDone(): void {
  playPackEvent("timerDone");
}

export function playError(): void {
  playPackEvent("error");
}

// --- Procedural stereo ambient soundscapes (zero audio assets) ---
export const SOUNDSCAPES = [
  { id: "rain", label: "Cozy Rain" },
  { id: "velvet", label: "Velvet Brown" },
  { id: "pad", label: "Sanctuary Pad" },
  { id: "fire", label: "Night Hearth" },
] as const;

export type SoundscapeId = (typeof SOUNDSCAPES)[number]["id"];

export interface SoundscapePrefs {
  activeLayers: SoundscapeId[];
  layerVolumes: Record<SoundscapeId, number>;
  masterVolume: number;
  musicVolume: number;
  autoPlayWithTimer: boolean;
}

export const SOUNDSCAPE_IDS: SoundscapeId[] = SOUNDSCAPES.map(
  (item) => item.id
);

export const DEFAULT_SOUNDSCAPE_PREFS: SoundscapePrefs = {
  activeLayers: ["rain"],
  layerVolumes: { rain: 0.7, velvet: 0.6, pad: 0.5, fire: 0.6 },
  masterVolume: 0.45,
  musicVolume: 0.45,
  autoPlayWithTimer: true,
};

const SOUNDSCAPE_PREFS_KEY = "loretree-soundscape-prefs";

export function loadSoundscapePrefs(): SoundscapePrefs {
  try {
    const raw = localStorage.getItem(SOUNDSCAPE_PREFS_KEY);
    if (!raw) return DEFAULT_SOUNDSCAPE_PREFS;
    const parsed = JSON.parse(raw) as Partial<SoundscapePrefs>;
    const activeLayers = Array.isArray(parsed.activeLayers)
      ? ([...new Set(parsed.activeLayers)].filter((id): id is SoundscapeId =>
          SOUNDSCAPE_IDS.includes(id as SoundscapeId)
        ) as SoundscapeId[])
      : DEFAULT_SOUNDSCAPE_PREFS.activeLayers;
    const volumes = (parsed.layerVolumes ?? {}) as Partial<
      Record<SoundscapeId, number>
    >;
    const layerVolumes = Object.fromEntries(
      SOUNDSCAPE_IDS.map((id) => {
        const value = volumes[id];
        return [
          id,
          typeof value === "number" && Number.isFinite(value)
            ? Math.min(1, Math.max(0, value))
            : DEFAULT_SOUNDSCAPE_PREFS.layerVolumes[id],
        ];
      })
    ) as Record<SoundscapeId, number>;

    return {
      activeLayers,
      layerVolumes,
      masterVolume:
        typeof parsed.masterVolume === "number" &&
        Number.isFinite(parsed.masterVolume)
          ? Math.min(1, Math.max(0, parsed.masterVolume))
          : DEFAULT_SOUNDSCAPE_PREFS.masterVolume,
      musicVolume:
        typeof parsed.musicVolume === "number" &&
        Number.isFinite(parsed.musicVolume)
          ? Math.min(1, Math.max(0, parsed.musicVolume))
          : DEFAULT_SOUNDSCAPE_PREFS.musicVolume,
      autoPlayWithTimer: parsed.autoPlayWithTimer !== false,
    };
  } catch {
    return DEFAULT_SOUNDSCAPE_PREFS;
  }
}

export function saveSoundscapePrefs(prefs: SoundscapePrefs): void {
  try {
    localStorage.setItem(SOUNDSCAPE_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Preferences are optional.
  }
}

interface SoundscapeLayer {
  gain: GainNode;
  sources: AudioScheduledSourceNode[];
  timers: number[];
  stopped: boolean;
}

let soundscapeMaster: GainNode | null = null;
let soundscapeReverbSend: GainNode | null = null;
const soundscapeLayers = new Map<SoundscapeId, SoundscapeLayer>();

const noiseBufferCache = new Map<string, AudioBuffer>();

function createStereoNoiseBuffer(
  context: AudioContext,
  seconds: number,
  variant: "pink" | "brown"
): AudioBuffer {
  const cacheKey = `${context.sampleRate}:${seconds}:${variant}`;
  const cached = noiseBufferCache.get(cacheKey);
  if (cached) return cached;

  const sampleRate = context.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * seconds));
  const fade = Math.min(length, Math.floor(sampleRate * 0.5));
  const rawLength = length + fade;
  const buffer = context.createBuffer(2, length, sampleRate);

  for (let channel = 0; channel < 2; channel += 1) {
    const raw = new Float32Array(rawLength);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    let brown = 0;

    for (let index = 0; index < rawLength; index += 1) {
      const white = Math.random() * 2 - 1;
      if (variant === "pink") {
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        raw[index] =
          (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
      } else {
        brown = (brown + 0.02 * white) / 1.02;
        raw[index] = brown * 3.5;
      }
    }

    const data = buffer.getChannelData(channel);
    for (let index = 0; index < length; index += 1) {
      if (index < fade) {
        const mix = index / fade;
        data[index] = raw[index] * mix + raw[length + index] * (1 - mix);
      } else {
        data[index] = raw[index];
      }
    }
  }

  noiseBufferCache.set(cacheKey, buffer);
  return buffer;
}

let reverbImpulseCache: AudioBuffer | null = null;

function createReverbImpulse(context: AudioContext): AudioBuffer {
  if (reverbImpulseCache) return reverbImpulseCache;

  const seconds = 2.8;
  const decay = 2.4;
  const length = Math.floor(context.sampleRate * seconds);
  const buffer = context.createBuffer(2, length, context.sampleRate);

  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let index = 0; index < length; index += 1) {
      data[index] =
        (Math.random() * 2 - 1) * Math.pow(1 - index / length, decay);
    }
  }
  reverbImpulseCache = buffer;
  return buffer;
}

function ensureSoundscapeGraph(context: AudioContext): void {
  if (soundscapeMaster) return;

  soundscapeMaster = context.createGain();
  soundscapeMaster.gain.value = 0.0001;
  soundscapeMaster.connect(getSharedMasterInput(context));

  const convolver = context.createConvolver();
  convolver.buffer = createReverbImpulse(context);

  soundscapeReverbSend = context.createGain();
  soundscapeReverbSend.gain.value = 0.22;
  soundscapeReverbSend.connect(convolver).connect(soundscapeMaster);
}

function scheduleDroplet(
  context: AudioContext,
  layer: SoundscapeLayer,
  destination: AudioNode,
  kind: "rain" | "fire"
): void {
  if (layer.stopped) return;

  const delay =
    kind === "rain"
      ? 900 + Math.random() * 3200
      : 1800 + Math.random() * 5200;

  const timer = window.setTimeout(() => {
    if (layer.stopped) return;
    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const panner = context.createStereoPanner();

    oscillator.type = kind === "rain" ? "sine" : "triangle";
    oscillator.frequency.value =
      kind === "rain"
        ? 900 + Math.random() * 1300
        : 180 + Math.random() * 520;
    panner.pan.value = Math.random() * 1.6 - 0.8;

    const peak = kind === "rain" ? 0.05 : 0.08;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      now + (kind === "rain" ? 0.2 : 0.12)
    );

    oscillator.connect(gain).connect(panner).connect(destination);
    oscillator.start(now);
    oscillator.stop(now + 0.25);

    scheduleDroplet(context, layer, destination, kind);
  }, delay);

  layer.timers.push(timer);
}

function buildSoundscapeLayer(
  context: AudioContext,
  id: SoundscapeId
): SoundscapeLayer {
  const gain = context.createGain();
  gain.gain.value = 0.0001;
  if (soundscapeMaster) gain.connect(soundscapeMaster);
  if (soundscapeReverbSend) gain.connect(soundscapeReverbSend);

  const layer: SoundscapeLayer = {
    gain,
    sources: [],
    timers: [],
    stopped: false,
  };

  const addNoise = (
    variant: "pink" | "brown",
    destination: AudioNode
  ) => {
    const source = context.createBufferSource();
    source.buffer = createStereoNoiseBuffer(context, 12, variant);
    source.loop = true;
    source.connect(destination);
    source.start();
    layer.sources.push(source);
    return source;
  };

  const addLfo = (
    frequency: number,
    depth: number,
    destination: AudioParam
  ) => {
    const lfo = context.createOscillator();
    lfo.frequency.value = frequency;
    const lfoGain = context.createGain();
    lfoGain.gain.value = depth;
    lfo.connect(lfoGain).connect(destination);
    lfo.start();
    layer.sources.push(lfo);
  };

  if (id === "rain") {
    const bedFilter = context.createBiquadFilter();
    bedFilter.type = "lowpass";
    bedFilter.frequency.value = 520;
    bedFilter.Q.value = 0.5;
    const bedGain = context.createGain();
    bedGain.gain.value = 0.55;
    bedFilter.connect(bedGain).connect(gain);
    addNoise("pink", bedFilter);

    const patterFilter = context.createBiquadFilter();
    patterFilter.type = "bandpass";
    patterFilter.frequency.value = 1200;
    patterFilter.Q.value = 0.8;
    const patterGain = context.createGain();
    patterGain.gain.value = 0.18;
    patterFilter.connect(patterGain).connect(gain);
    addNoise("pink", patterFilter);
    addLfo(0.07, 120, patterFilter.frequency);

    scheduleDroplet(context, layer, gain, "rain");
  } else if (id === "velvet") {
    const filterA = context.createBiquadFilter();
    filterA.type = "lowpass";
    filterA.frequency.value = 340;
    filterA.Q.value = 0.65;
    const filterB = context.createBiquadFilter();
    filterB.type = "lowpass";
    filterB.frequency.value = 340;
    filterB.Q.value = 0.65;
    const shelf = context.createBiquadFilter();
    shelf.type = "lowshelf";
    shelf.frequency.value = 200;
    shelf.gain.value = 3;
    const velvetGain = context.createGain();
    velvetGain.gain.value = 0.55;

    filterA.connect(filterB).connect(shelf).connect(velvetGain).connect(gain);
    addNoise("brown", filterA);
    addLfo(0.05, 18, filterA.frequency);
  } else if (id === "pad") {
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 460;
    filter.Q.value = 0.4;
    const padGain = context.createGain();
    padGain.gain.value = 0.3;
    filter.connect(padGain).connect(gain);

    const chords = [
      [65.41, 98, 146.83, 164.81, 246.94], // Cmaj9
      [110, 164.81, 261.63, 392, 493.88], // Am9
    ];
    let chordIndex = 0;
    const voices: { oscillator: OscillatorNode; note: number }[] = [];

    chords[0].forEach((frequency, note) => {
      for (const side of [-1, 1]) {
        const oscillator = context.createOscillator();
        oscillator.type = note % 2 === 0 ? "triangle" : "sine";
        oscillator.frequency.value = frequency;
        oscillator.detune.value = side * 5;
        const panner = context.createStereoPanner();
        panner.pan.value = side * 0.6;
        const voiceGain = context.createGain();
        voiceGain.gain.value = 0.08;
        oscillator.connect(voiceGain).connect(panner).connect(filter);
        oscillator.start();
        layer.sources.push(oscillator);
        voices.push({ oscillator, note });
      }
    });

    addLfo(0.03, 90, filter.frequency);

    const chordTimer = window.setInterval(() => {
      if (layer.stopped) return;
      chordIndex = (chordIndex + 1) % chords.length;
      const now = context.currentTime;
      for (const voice of voices) {
        voice.oscillator.frequency.setTargetAtTime(
          chords[chordIndex][voice.note],
          now,
          3
        );
      }
    }, 18000);
    layer.timers.push(chordTimer);
  } else {
    const rumbleFilter = context.createBiquadFilter();
    rumbleFilter.type = "lowpass";
    rumbleFilter.frequency.value = 180;
    const rumbleGain = context.createGain();
    rumbleGain.gain.value = 0.6;
    rumbleFilter.connect(rumbleGain).connect(gain);
    addNoise("brown", rumbleFilter);
    addLfo(0.2, 0.18, rumbleGain.gain);

    const lowTone = context.createOscillator();
    lowTone.frequency.value = 70;
    const lowGain = context.createGain();
    lowGain.gain.value = 0.12;
    lowTone.connect(lowGain).connect(gain);
    lowTone.start();
    layer.sources.push(lowTone);

    scheduleDroplet(context, layer, gain, "fire");
  }

  return layer;
}

function disposeSoundscapeLayer(
  id: SoundscapeId,
  layer: SoundscapeLayer
): void {
  layer.stopped = true;
  soundscapeLayers.delete(id);
  for (const timer of layer.timers) window.clearTimeout(timer);

  const context = getAudioContext();
  if (!context) return;
  const now = context.currentTime;
  layer.gain.gain.cancelScheduledValues(now);
  layer.gain.gain.setTargetAtTime(0.0001, now, 0.2);
  for (const source of layer.sources) {
    try {
      source.stop(now + 1.3);
    } catch {
      // Already stopped.
    }
  }
  window.setTimeout(() => {
    try {
      layer.gain.disconnect();
    } catch {
      // Already disconnected.
    }
  }, 1500);
}

export function syncSoundscape(
  prefs: SoundscapePrefs,
  playing: boolean
): void {
  if (!playing || isSoundMuted() || prefs.activeLayers.length === 0) {
    stopSoundscape();
    return;
  }

  const context = getAudioContext();
  if (!context) return;
  ensureSoundscapeGraph(context);

  const now = context.currentTime;
  soundscapeMaster?.gain.setTargetAtTime(
    Math.max(0.0001, prefs.masterVolume),
    now,
    0.25
  );

  for (const id of prefs.activeLayers) {
    let layer = soundscapeLayers.get(id);
    if (!layer) {
      layer = buildSoundscapeLayer(context, id);
      soundscapeLayers.set(id, layer);
    }
    layer.gain.gain.setTargetAtTime(
      Math.max(0.0001, prefs.layerVolumes[id] ?? 0.6),
      now,
      0.22
    );
  }

  for (const [id, layer] of [...soundscapeLayers.entries()]) {
    if (!prefs.activeLayers.includes(id)) {
      disposeSoundscapeLayer(id, layer);
    }
  }
}

export function stopSoundscape(): void {
  for (const [id, layer] of [...soundscapeLayers.entries()]) {
    disposeSoundscapeLayer(id, layer);
  }
  if (!soundscapeMaster) return;
  const context = getAudioContext();
  if (context) {
    soundscapeMaster.gain.setTargetAtTime(
      0.0001,
      context.currentTime,
      0.2
    );
  }
}

export function isSoundscapePlaying(): boolean {
  return soundscapeLayers.size > 0;
}

// Legacy aliases kept so older callers of the first soundscape API keep working.
export const FOCUS_SOUNDSCAPES = SOUNDSCAPES;
export type FocusSoundscapeId = SoundscapeId;

export function startFocusSoundscape(
  id: FocusSoundscapeId,
  volume = 0.25
): void {
  const mapped: SoundscapeId =
    (id as string) === "brown-noise"
      ? "velvet"
      : (id as string) === "drone"
        ? "pad"
        : id;
  syncSoundscape(
    {
      ...DEFAULT_SOUNDSCAPE_PREFS,
      activeLayers: [mapped],
      masterVolume: volume,
      autoPlayWithTimer: false,
    },
    true
  );
}

export function stopFocusSoundscape(): void {
  stopSoundscape();
}

export function setFocusSoundscapeVolume(volume: number): void {
  if (!soundscapeMaster) return;
  const context = getAudioContext();
  if (!context) return;
  soundscapeMaster.gain.setTargetAtTime(
    Math.max(0.0001, Math.min(1, Math.max(0, volume))),
    context.currentTime,
    0.08
  );
}

export function isFocusSoundscapePlaying(): boolean {
  return isSoundscapePlaying();
}
