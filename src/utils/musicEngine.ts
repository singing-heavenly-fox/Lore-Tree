// Lookahead-scheduled procedural study music (zero external assets).
import { getSharedAudioContext, getSharedMasterInput } from "./soundFx";
import {
  DEFAULT_MUSIC_TRACK_ID,
  isMusicTrackId,
} from "../data/musicTracks";

interface Arrangement {
  stepsPerBar: number;
  swing?: number;
  pad?: { style: "block" | "strum" | "swell"; gain?: number };
  bass?: { pattern: number[]; gain?: number };
  lead?: {
    pattern: number[];
    duration?: number;
    octave?: number;
    gain?: number;
  };
  arp?: { pattern: number[]; octave?: number; gain?: number };
  percussion?: { step: number; kind: "kick" | "rim" | "hat" }[];
}

interface VoiceSet {
  pad?: "strings" | "choir" | "glass" | "warm" | "organ";
  lead?:
    | "rhodes"
    | "pluck"
    | "flute"
    | "celesta"
    | "bell"
    | "koto"
    | "piano"
    | "glass";
  bass?: "sub" | "wood" | "analog" | "cello";
}

interface TrackConfig {
  bpm: number;
  voices?: VoiceSet;
  arrangement?: Arrangement;
  chords: number[][];
  scale: number[];
  padWave: OscillatorType;
  leadWave: OscillatorType;
  bassWave: OscillatorType;
  padGain: number;
  leadGain: number;
  bassGain: number;
  percussion: "lofi" | "wood" | "synth" | "none";
  melody: number[];
}

const midiToFreq = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

const TRACKS: Record<string, TrackConfig> = {
  "velvet-nocturne": {
    bpm: 72,
    voices: { pad: "warm", lead: "rhodes", bass: "wood" },
    chords: [
      [50, 53, 57, 60, 64],
      [46, 50, 53, 56, 60],
      [43, 46, 50, 53, 57],
      [45, 57, 61, 64, 67],
    ],
    scale: [0, 2, 3, 5, 7, 8, 10],
    padWave: "sine",
    leadWave: "sine",
    bassWave: "triangle",
    padGain: 0.034,
    leadGain: 0.045,
    bassGain: 0.045,
    percussion: "lofi",
    melody: [0, 2, 4, 6, 4, 2, 0, -1, 5, 4, 2, 0, -1, 4, 2, 0],
    arrangement: {
      stepsPerBar: 12,
      swing: 0.12,
      pad: { style: "strum", gain: 0.03 },
      bass: { pattern: [0, 4, 8], gain: 0.042 },
      lead: { pattern: [0, -1, 2, -1, 4, -1, -1, 5, -1, 4, -1, -1], duration: 0.8 },
      arp: { pattern: [3, 7, 11], octave: 2, gain: 0.016 },
      percussion: [
        { step: 0, kind: "kick" },
        { step: 4, kind: "rim" },
        { step: 10, kind: "rim" },
      ],
    },
  },
  "lumen-orchestra": {
    bpm: 66,
    voices: { pad: "strings", lead: "piano", bass: "cello" },
    chords: [
      [48, 52, 55, 59],
      [45, 48, 52, 55],
      [41, 45, 48, 52],
      [43, 47, 50, 55],
    ],
    scale: [0, 2, 4, 5, 7, 9, 11],
    padWave: "triangle",
    leadWave: "sine",
    bassWave: "sine",
    padGain: 0.04,
    leadGain: 0.04,
    bassGain: 0.03,
    percussion: "none",
    melody: [0, 2, 4, 7, 4, 2, 5, 4, 2, 0, 4, 7, 9, 7, 4, 2],
    arrangement: {
      stepsPerBar: 16,
      pad: { style: "swell", gain: 0.034 },
      bass: { pattern: [0], gain: 0.028 },
      lead: { pattern: [-1, -1, 0, -1, -1, -1, 4, -1, -1, -1, 7, -1, -1, -1, 4, -1], duration: 1.8 },
      arp: { pattern: [0, 8], octave: 2, gain: 0.014 },
    },
  },
  "rainy-window": {
    bpm: 76,
    voices: { pad: "warm", lead: "rhodes", bass: "wood" },
    chords: [
      [41, 45, 48, 52],
      [40, 44, 47, 52],
      [38, 41, 45, 50],
      [36, 40, 43, 48],
    ],
    scale: [0, 2, 4, 5, 7, 9, 11],
    padWave: "sine",
    leadWave: "sine",
    bassWave: "triangle",
    padGain: 0.03,
    leadGain: 0.042,
    bassGain: 0.04,
    percussion: "lofi",
    melody: [0, 2, 4, 2, 5, 4, 2, 0, 4, 2, 0, -1, 2, 4, 5, 4],
    arrangement: {
      stepsPerBar: 16,
      swing: 0.18,
      pad: { style: "block", gain: 0.026 },
      bass: { pattern: [0, 4, 8, 12], gain: 0.038 },
      lead: { pattern: [0, -1, 2, -1, 4, -1, 2, -1, 5, -1, 4, -1, 2, -1, 0, -1], duration: 0.65 },
      arp: { pattern: [3, 7, 11, 15], octave: 2, gain: 0.014 },
      percussion: [
        { step: 0, kind: "kick" },
        { step: 8, kind: "kick" },
        { step: 4, kind: "rim" },
        { step: 12, kind: "rim" },
        { step: 6, kind: "hat" },
        { step: 14, kind: "hat" },
      ],
    },
  },
  "solar-temple": {
    bpm: 60,
    voices: { pad: "choir", lead: "flute", bass: "sub" },
    chords: [
      [50, 57, 62],
      [47, 54, 59],
      [43, 50, 55],
      [45, 52, 57],
    ],
    scale: [0, 2, 4, 7, 9],
    padWave: "sine",
    leadWave: "triangle",
    bassWave: "triangle",
    padGain: 0.032,
    leadGain: 0.038,
    bassGain: 0.035,
    percussion: "wood",
    melody: [0, 2, 4, 2, 5, 4, 2, 0, 4, 5, 7, 5, 4, 2, 0, -1],
    arrangement: {
      stepsPerBar: 8,
      pad: { style: "swell", gain: 0.03 },
      bass: { pattern: [0], gain: 0.03 },
      lead: { pattern: [-1, 0, -1, -1, -1, 2, -1, -1], duration: 1.6 },
      arp: { pattern: [2, 6], octave: 2, gain: 0.014 },
      percussion: [
        { step: 0, kind: "rim" },
        { step: 4, kind: "rim" },
      ],
    },
  },
  "midnight-lofi": {
    bpm: 74,
    chords: [
      [50, 53, 57, 60, 64],
      [55, 59, 65, 64, 69],
      [48, 52, 55, 59, 62],
      [45, 57, 61, 64, 67],
    ],
    scale: [0, 2, 3, 5, 7, 9, 10],
    padWave: "sine",
    leadWave: "sine",
    bassWave: "triangle",
    padGain: 0.035,
    leadGain: 0.05,
    bassGain: 0.05,
    percussion: "lofi",
    melody: [0, 2, 4, -1, 2, 5, -1, 4, 6, 4, 2, -1, 0, 2, -1, -1],
  },
  "cozy-tavern": {
    bpm: 86,
    voices: { pad: "warm", lead: "pluck", bass: "wood" },
    chords: [
      [55, 59, 62],
      [48, 52, 55],
      [50, 54, 57],
      [52, 55, 59],
    ],
    scale: [0, 2, 4, 5, 7, 9, 11],
    padWave: "sine",
    leadWave: "triangle",
    bassWave: "triangle",
    padGain: 0.028,
    leadGain: 0.045,
    bassGain: 0.05,
    percussion: "wood",
    melody: [0, 2, 4, 2, 5, 4, 2, 0, 4, 2, 0, -1, 2, 4, 5, 4],
    arrangement: {
      stepsPerBar: 12,
      pad: { style: "strum", gain: 0.026 },
      bass: { pattern: [0, 6], gain: 0.045 },
      lead: { pattern: [0, -1, 2, -1, 4, -1, -1, 2, -1, 0, -1, -1], duration: 0.9 },
      arp: { pattern: [2, 4, 8, 10], octave: 1, gain: 0.022 },
      percussion: [
        { step: 0, kind: "rim" },
        { step: 6, kind: "rim" },
        { step: 3, kind: "hat" },
        { step: 9, kind: "hat" },
      ],
    },
  },
  "neon-drift": {
    bpm: 82,
    voices: { pad: "glass", lead: "glass", bass: "analog" },
    chords: [
      [57, 60, 64],
      [53, 57, 60],
      [48, 52, 55],
      [55, 59, 62],
    ],
    scale: [0, 2, 3, 5, 7, 8, 10],
    padWave: "sawtooth",
    leadWave: "sine",
    bassWave: "sawtooth",
    padGain: 0.018,
    leadGain: 0.035,
    bassGain: 0.04,
    percussion: "synth",
    melody: [0, 2, 4, 7, 4, 2, 5, 4, 2, 0, -1, 4, 7, 9, 7, 4],
    arrangement: {
      stepsPerBar: 16,
      pad: { style: "block", gain: 0.016 },
      bass: { pattern: [0, 2, 4, 6, 8, 10, 12, 14], gain: 0.038 },
      lead: { pattern: [0, -1, -1, 2, -1, 4, -1, -1, 5, -1, 4, -1, 2, -1, -1, -1], duration: 0.55 },
      arp: { pattern: [1, 3, 5, 7, 9, 11, 13, 15], octave: 2, gain: 0.016 },
      percussion: [
        { step: 0, kind: "kick" },
        { step: 8, kind: "kick" },
        { step: 4, kind: "rim" },
        { step: 12, kind: "rim" },
        { step: 2, kind: "hat" },
        { step: 6, kind: "hat" },
        { step: 10, kind: "hat" },
        { step: 14, kind: "hat" },
      ],
    },
  },
  "kyoto-garden": {
    bpm: 68,
    voices: { pad: "glass", lead: "koto", bass: "wood" },
    chords: [
      [50, 57, 62],
      [53, 60, 65],
      [55, 62, 67],
      [57, 64, 69],
    ],
    scale: [0, 2, 4, 7, 9],
    padWave: "sine",
    leadWave: "triangle",
    bassWave: "triangle",
    padGain: 0.026,
    leadGain: 0.04,
    bassGain: 0.04,
    percussion: "wood",
    melody: [0, 2, 4, 2, 5, 4, 2, 0, 4, 2, 0, -1, 2, 4, 5, 4],
    arrangement: {
      stepsPerBar: 16,
      pad: { style: "swell", gain: 0.024 },
      bass: { pattern: [0], gain: 0.032 },
      lead: { pattern: [0, -1, -1, 2, -1, -1, 4, -1, -1, -1, 2, -1, 5, -1, -1, -1], duration: 1.1 },
      arp: { pattern: [1, 5, 9, 13], octave: 2, gain: 0.018 },
      percussion: [
        { step: 0, kind: "rim" },
        { step: 4, kind: "rim" },
        { step: 8, kind: "rim" },
        { step: 12, kind: "rim" },
      ],
    },
  },
  "overworld-piano": {
    bpm: 64,
    voices: { pad: "strings", lead: "piano", bass: "sub" },
    chords: [
      [48, 52, 55, 59],
      [45, 48, 52, 55],
      [41, 45, 48, 52],
      [43, 47, 50, 55],
    ],
    scale: [0, 2, 4, 5, 7, 9, 11],
    padWave: "sine",
    leadWave: "sine",
    bassWave: "sine",
    padGain: 0.03,
    leadGain: 0.04,
    bassGain: 0.035,
    percussion: "none",
    melody: [-1, -1, 0, -1, 2, -1, 4, -1, -1, 2, -1, 0, -1, -1, 4, -1],
    arrangement: {
      stepsPerBar: 16,
      pad: { style: "swell", gain: 0.028 },
      bass: { pattern: [0, 8], gain: 0.03 },
      lead: { pattern: [-1, -1, 0, -1, -1, 2, -1, -1, -1, 4, -1, -1, 2, -1, -1, -1], duration: 1.4 },
      arp: { pattern: [1, 4, 7, 10, 13], octave: 1, gain: 0.016 },
    },
  },
  "astral-observatory": {
    bpm: 70,
    voices: { pad: "glass", lead: "celesta", bass: "sub" },
    chords: [
      [48, 52, 55, 59, 62],
      [52, 55, 59, 62],
      [53, 57, 60, 64],
      [55, 59, 62, 64],
    ],
    scale: [0, 2, 4, 5, 7, 9, 11],
    padWave: "sine",
    leadWave: "sine",
    bassWave: "sine",
    padGain: 0.03,
    leadGain: 0.035,
    bassGain: 0.03,
    percussion: "none",
    melody: [0, 4, 7, 11, 14, 11, 7, 4, 2, 5, 9, 12, 9, 5, 2, -1],
    arrangement: {
      stepsPerBar: 16,
      pad: { style: "swell", gain: 0.03 },
      bass: { pattern: [0], gain: 0.025 },
      lead: { pattern: [0, -1, -1, -1, 4, -1, -1, -1, 7, -1, -1, -1, 4, -1, -1, -1], duration: 1.6 },
      arp: { pattern: [2, 6, 10, 14], octave: 2, gain: 0.018 },
    },
  },
  "archmage-sanctum": {
    bpm: 78,
    voices: { pad: "warm", lead: "piano", bass: "cello" },
    chords: [
      [45, 48, 52, 57],
      [41, 45, 48, 53],
      [50, 53, 57, 62],
      [40, 44, 47, 52],
    ],
    scale: [0, 2, 3, 5, 7, 8, 10],
    padWave: "triangle",
    leadWave: "sine",
    bassWave: "triangle",
    padGain: 0.03,
    leadGain: 0.045,
    bassGain: 0.045,
    percussion: "none",
    melody: [0, 2, 3, 4, 3, 2, 0, -1, 4, 3, 2, 0, 2, 3, -1, -1],
    arrangement: {
      stepsPerBar: 16,
      pad: { style: "block", gain: 0.028 },
      bass: { pattern: [0, 8], gain: 0.04 },
      lead: { pattern: [0, 2, 3, 4, 3, 2, 0, -1, 0, 2, 3, 4, 3, 2, -1, -1], duration: 0.7 },
      arp: { pattern: [4, 12], octave: 2, gain: 0.014 },
    },
  },
};

interface MusicGraph {
  input: GainNode;
  reverbSend: GainNode;
}

let musicGraph: MusicGraph | null = null;
let schedulerTimer: number | null = null;
let nextNoteTime = 0;
let step = 0;
let loopCount = 0;
let activeTrack: string | null = null;
let musicPlaying = false;
let musicVolume = 0.45;
let config: TrackConfig = TRACKS[DEFAULT_MUSIC_TRACK_ID];

function createImpulse(context: AudioContext): AudioBuffer {
  const length = Math.floor(context.sampleRate * 2.4);
  const buffer = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let index = 0; index < length; index += 1) {
      data[index] =
        (Math.random() * 2 - 1) * Math.pow(1 - index / length, 2.2);
    }
  }
  return buffer;
}

function ensureGraph(context: AudioContext): MusicGraph {
  if (musicGraph) return musicGraph;

  const input = context.createGain();
  input.gain.value = 0.0001;

  const warmth = context.createBiquadFilter();
  warmth.type = "lowpass";
  warmth.frequency.value = 5600;
  warmth.Q.value = 0.4;

  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -22;
  compressor.knee.value = 24;
  compressor.ratio.value = 5;
  compressor.attack.value = 0.006;
  compressor.release.value = 0.3;

  const convolver = context.createConvolver();
  convolver.buffer = createImpulse(context);

  const reverbSend = context.createGain();
  reverbSend.gain.value = 0.24;

  input.connect(warmth).connect(compressor).connect(getSharedMasterInput(context));
  reverbSend.connect(convolver).connect(input);

  musicGraph = { input, reverbSend };
  return musicGraph;
}

function playVoice(
  context: AudioContext,
  graph: MusicGraph,
  options: {
    frequency: number;
    time: number;
    duration: number;
    type: OscillatorType;
    gain: number;
    pan?: number;
    fmRatio?: number;
    fmIndex?: number;
    filter?: number;
    attack?: number;
    detune?: number;
  }
): void {
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  const filter = context.createBiquadFilter();
  const panner = context.createStereoPanner();

  oscillator.type = options.type;
  oscillator.frequency.value = options.frequency;
  oscillator.detune.value =
    (options.detune ?? 0) + (Math.random() * 2 - 1) * 4;
  panner.pan.value = options.pan ?? 0;

  filter.type = "lowpass";
  filter.frequency.value = options.filter ?? 4200;
  filter.Q.value = 0.5;

  if (options.fmRatio && options.fmIndex) {
    const modulator = context.createOscillator();
    const modGain = context.createGain();
    modulator.frequency.value = options.frequency * options.fmRatio;
    modGain.gain.value = options.frequency * options.fmIndex;
    modulator.connect(modGain).connect(oscillator.frequency);
    modulator.start(options.time);
    modulator.stop(options.time + options.duration + 0.1);
  }

  const humanized = options.gain * (0.88 + Math.random() * 0.24);
  const attack = options.attack ?? 0.015;
  envelope.gain.setValueAtTime(0.0001, options.time);
  envelope.gain.exponentialRampToValueAtTime(
    Math.max(0.001, humanized),
    options.time + attack
  );
  envelope.gain.exponentialRampToValueAtTime(
    0.0001,
    options.time + Math.max(0.08, options.duration)
  );

  oscillator.connect(filter).connect(envelope).connect(panner);
  panner.connect(graph.input);
  const send = context.createGain();
  send.gain.value = 0.2;
  panner.connect(send).connect(graph.reverbSend);

  oscillator.start(options.time);
  oscillator.stop(options.time + Math.max(0.1, options.duration) + 0.08);
}

function playInstrument(
  context: AudioContext,
  graph: MusicGraph,
  role: "pad" | "lead" | "bass",
  voice: string | undefined,
  midi: number,
  time: number,
  duration: number,
  gain: number,
  pan = 0
): void {
  const frequency = midiToFreq(midi);
  const base = { frequency, time, duration, gain, pan };

  if (role === "pad") {
    if (voice === "strings") {
      [-7, 0, 7].forEach((detune, index) =>
        playVoice(context, graph, {
          ...base,
          type: "sawtooth",
          gain: gain / 3,
          filter: 1300,
          attack: 0.55,
          detune,
          pan: pan + (index - 1) * 0.3,
          duration: duration * 1.1,
        })
      );
      return;
    }
    if (voice === "choir") {
      [0, 12].forEach((octave, index) =>
        playVoice(context, graph, {
          ...base,
          frequency: frequency * Math.pow(2, octave / 12),
          type: "sine",
          gain: gain / 2,
          filter: 1100,
          attack: 0.8,
          pan: pan + (index === 0 ? -0.35 : 0.35),
        })
      );
      return;
    }
    if (voice === "organ") {
      [0, 12].forEach((octave) =>
        playVoice(context, graph, {
          ...base,
          frequency: frequency * Math.pow(2, octave / 12),
          type: "sine",
          gain: gain / 2,
          attack: 0.08,
          filter: 1800,
        })
      );
      return;
    }
    if (voice === "glass") {
      playVoice(context, graph, {
        ...base,
        type: "sine",
        gain,
        attack: 0.3,
        filter: 2600,
        fmRatio: 3.5,
        fmIndex: 0.08,
      });
      return;
    }
    playVoice(context, graph, {
      ...base,
      type: "triangle",
      gain: gain * 0.7,
      attack: 0.35,
      filter: 1500,
    });
    playVoice(context, graph, {
      ...base,
      type: "sine",
      gain: gain * 0.35,
      attack: 0.4,
      filter: 1200,
      detune: 5,
    });
    return;
  }

  if (role === "bass") {
    if (voice === "wood") {
      playVoice(context, graph, {
        ...base,
        type: "triangle",
        filter: 520,
        attack: 0.006,
        duration: duration * 0.8,
      });
      return;
    }
    if (voice === "analog") {
      playVoice(context, graph, {
        ...base,
        type: "sawtooth",
        filter: 720,
        attack: 0.01,
      });
      return;
    }
    if (voice === "cello") {
      playVoice(context, graph, {
        ...base,
        type: "sawtooth",
        gain: gain * 0.7,
        filter: 900,
        attack: 0.25,
      });
      playVoice(context, graph, {
        ...base,
        type: "triangle",
        gain: gain * 0.4,
        filter: 700,
        attack: 0.3,
        detune: -6,
      });
      return;
    }
    playVoice(context, graph, {
      ...base,
      type: "sine",
      filter: 240,
      attack: 0.02,
      duration: duration * 1.4,
    });
    return;
  }

  if (voice === "rhodes") {
    playVoice(context, graph, {
      ...base,
      type: "sine",
      filter: 3200,
      attack: 0.01,
      fmRatio: 2.01,
      fmIndex: 0.1,
    });
    playVoice(context, graph, {
      ...base,
      type: "sine",
      gain: gain * 0.4,
      detune: 6,
      filter: 2400,
      attack: 0.02,
      duration: duration * 1.1,
    });
    return;
  }
  if (voice === "pluck") {
    playVoice(context, graph, {
      ...base,
      type: "triangle",
      filter: 3600,
      attack: 0.004,
      duration: duration * 0.65,
      fmRatio: 4,
      fmIndex: 0.05,
    });
    return;
  }
  if (voice === "flute") {
    playVoice(context, graph, {
      ...base,
      type: "sine",
      filter: 3000,
      attack: 0.12,
    });
    playVoice(context, graph, {
      ...base,
      type: "triangle",
      frequency: frequency * 2,
      gain: gain * 0.16,
      filter: 3200,
      attack: 0.14,
    });
    return;
  }
  if (voice === "celesta") {
    playVoice(context, graph, {
      ...base,
      type: "sine",
      filter: 5200,
      attack: 0.008,
      fmRatio: 4,
      fmIndex: 0.12,
    });
    return;
  }
  if (voice === "bell") {
    playVoice(context, graph, {
      ...base,
      type: "sine",
      filter: 4200,
      attack: 0.01,
      fmRatio: 3.5,
      fmIndex: 0.3,
      duration: duration * 1.4,
    });
    playVoice(context, graph, {
      ...base,
      type: "sine",
      frequency: frequency * 2.4,
      gain: gain * 0.2,
      filter: 3800,
      attack: 0.01,
    });
    return;
  }
  if (voice === "koto") {
    playVoice(context, graph, {
      ...base,
      type: "triangle",
      filter: 3400,
      attack: 0.004,
      duration: duration * 0.55,
      fmRatio: 5,
      fmIndex: 0.06,
    });
    return;
  }
  if (voice === "glass") {
    playVoice(context, graph, {
      ...base,
      type: "sine",
      filter: 5400,
      attack: 0.006,
      fmRatio: 3.5,
      fmIndex: 0.18,
    });
    return;
  }
  playVoice(context, graph, {
    ...base,
    type: "triangle",
    filter: 3200,
    attack: 0.01,
  });
  playVoice(context, graph, {
    ...base,
    type: "sine",
    gain: gain * 0.4,
    filter: 2800,
    attack: 0.015,
    detune: 5,
  });
}

function schedulePercussion(
  context: AudioContext,
  graph: MusicGraph,
  time: number,
  kind: "kick" | "rim" | "hat"
): void {
  if (kind === "kick") {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(95, time);
    oscillator.frequency.exponentialRampToValueAtTime(42, time + 0.14);
    gain.gain.setValueAtTime(0.12, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.2);
    oscillator.connect(gain).connect(graph.input);
    oscillator.start(time);
    oscillator.stop(time + 0.22);
    return;
  }

  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = kind === "rim" ? "triangle" : "sine";
  oscillator.frequency.value = kind === "rim" ? 1100 : 6200;
  gain.gain.setValueAtTime(kind === "rim" ? 0.03 : 0.012, time);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.06);
  oscillator.connect(gain).connect(graph.input);
  oscillator.start(time);
  oscillator.stop(time + 0.08);
}

function scheduleStep(context: AudioContext, beatTime: number): void {
  const graph = ensureGraph(context);
  const arrangement = config.arrangement;

  if (arrangement) {
    const stepsPerBar = arrangement.stepsPerBar;
    const position = step % stepsPerBar;
    const chord =
      config.chords[
        Math.floor(step / stepsPerBar) % config.chords.length
      ];
    const beat = 60 / config.bpm;
    const swingOffset =
      arrangement.swing && position % 2 === 1
        ? arrangement.swing * (beat / 4)
        : 0;
    const time = beatTime + swingOffset;

    if (arrangement.pad && position === 0) {
      const style = arrangement.pad.style;
      chord.forEach((midi, index) => {
        playInstrument(
          context,
          graph,
          "pad",
          config.voices?.pad,
          midi,
          time + (style === "strum" ? index * 0.035 : 0),
          style === "swell" ? beat * 8 : style === "strum" ? beat * 2 : beat * 4,
          (arrangement.pad?.gain ?? config.padGain) /
            Math.max(1, chord.length * 0.55),
          (index / Math.max(1, chord.length - 1)) * 1.2 - 0.6
        );
      });
    }

    if (arrangement.bass?.pattern.includes(position)) {
      const bassIndex = arrangement.bass.pattern.indexOf(position);
      playInstrument(
        context,
        graph,
        "bass",
        config.voices?.bass,
        chord[0] - 12 + (bassIndex % 2 === 1 ? 7 : 0),
        time,
        beat * 0.8,
        arrangement.bass.gain ?? config.bassGain
      );
    }

    if (arrangement.lead) {
      const degree =
        arrangement.lead.pattern[
          position % arrangement.lead.pattern.length
        ];
      if (degree >= 0) {
        playInstrument(
          context,
          graph,
          "lead",
          config.voices?.lead,
          chord[degree % chord.length] +
            12 * (arrangement.lead.octave ?? 0),
          time,
          beat * (arrangement.lead.duration ?? 0.65),
          arrangement.lead.gain ?? config.leadGain,
          Math.sin(position * 0.7) * 0.35
        );
      }
    }

    if (arrangement.arp?.pattern.includes(position)) {
      const arpIndex = arrangement.arp.pattern.indexOf(position);
      playInstrument(
        context,
        graph,
        "lead",
        config.voices?.lead,
        chord[arpIndex % chord.length] + 12 * (arrangement.arp.octave ?? 2),
        time,
        beat * 0.35,
        arrangement.arp.gain ?? config.leadGain * 0.5,
        arpIndex % 2 === 0 ? -0.45 : 0.45
      );
    }

    for (const hit of arrangement.percussion ?? []) {
      if (hit.step === position) {
        schedulePercussion(context, graph, time, hit.kind);
      }
    }
    return;
  }

  const barStep = step % 16;
  const chord = config.chords[Math.floor(step / 16) % config.chords.length];

  if (barStep === 0) {
    chord.forEach((midi, index) => {
      playVoice(context, graph, {
        frequency: midiToFreq(midi),
        time: beatTime,
        duration: (60 / config.bpm) * 4,
        type: config.padWave,
        gain: config.padGain / Math.max(1, chord.length * 0.55),
        pan: (index / Math.max(1, chord.length - 1)) * 1.2 - 0.6,
        filter: 1400,
      });
    });

    playVoice(context, graph, {
      frequency: midiToFreq(chord[0] - 12),
      time: beatTime,
      duration: (60 / config.bpm) * 1.8,
      type: config.bassWave,
      gain: config.bassGain,
      filter: 520,
    });
  }

  if (barStep === 4 || barStep === 12) {
    playVoice(context, graph, {
      frequency: midiToFreq(chord[0] - 12),
      time: beatTime,
      duration: (60 / config.bpm) * 0.8,
      type: config.bassWave,
      gain: config.bassGain * 0.7,
      filter: 520,
    });
  }

  const degree = config.melody[step % config.melody.length];
  if (degree >= 0) {
    const variedDegree =
      loopCount % 2 === 1 && step % 8 === 6 ? degree + 1 : degree;
    const note = chord[variedDegree % chord.length] + 12;
    playVoice(context, graph, {
      frequency: midiToFreq(note),
      time: beatTime,
      duration: (60 / config.bpm) * 0.65,
      type: config.leadWave,
      gain: config.leadGain,
      pan: Math.sin(step * 0.7) * 0.35,
      filter: 3800,
      fmRatio: config.leadWave === "sine" ? 2 : undefined,
      fmIndex: config.leadWave === "sine" ? 0.05 : undefined,
    });
  }

  if (config.percussion !== "none") {
    if (barStep === 0 || barStep === 8) {
      schedulePercussion(context, graph, beatTime, "kick");
    }
    if (barStep === 4 || barStep === 12) {
      schedulePercussion(context, graph, beatTime, "rim");
    }
    if (
      (config.percussion === "lofi" || config.percussion === "synth") &&
      barStep % 2 === 1
    ) {
      schedulePercussion(context, graph, beatTime, "hat");
    }
  }
}

function scheduler(): void {
  const context = getSharedAudioContext();
  if (!context || !musicPlaying) return;
  const stepDuration = 60 / config.bpm / 4;
  while (nextNoteTime < context.currentTime + 0.12) {
    scheduleStep(context, nextNoteTime);
    nextNoteTime += stepDuration;
    const loopSteps =
      (config.arrangement?.stepsPerBar ?? 16) * config.chords.length;
    step = (step + 1) % loopSteps;
    if (step === 0) loopCount += 1;
  }
}

function beginScheduler(): void {
  const context = getSharedAudioContext();
  if (!context || schedulerTimer !== null) return;
  nextNoteTime = context.currentTime + 0.06;
  schedulerTimer = window.setInterval(scheduler, 25);
}

function haltScheduler(): void {
  if (schedulerTimer !== null) {
    window.clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}

export function startMusic(trackId: string, volume = musicVolume): void {
  const context = getSharedAudioContext();
  if (!context) return;
  const graph = ensureGraph(context);
  const nextTrack = isMusicTrackId(trackId)
    ? trackId
    : DEFAULT_MUSIC_TRACK_ID;
  musicVolume = Math.min(1, Math.max(0, volume));

  if (musicPlaying && activeTrack === nextTrack) {
    setMusicVolume(musicVolume);
    return;
  }

  const now = context.currentTime;
  if (musicPlaying) {
    graph.input.gain.cancelScheduledValues(now);
    graph.input.gain.setTargetAtTime(0.0001, now, 0.2);
    haltScheduler();
  }

  activeTrack = nextTrack;
  config = TRACKS[nextTrack] ?? TRACKS[DEFAULT_MUSIC_TRACK_ID];
  step = 0;
  loopCount = 0;
  musicPlaying = true;
  beginScheduler();

  graph.input.gain.cancelScheduledValues(context.currentTime);
  graph.input.gain.setTargetAtTime(
    Math.max(0.0001, musicVolume),
    context.currentTime,
    0.25
  );
}

export function stopMusic(): void {
  haltScheduler();
  musicPlaying = false;
  const context = getSharedAudioContext();
  if (!context || !musicGraph) return;
  const now = context.currentTime;
  musicGraph.input.gain.cancelScheduledValues(now);
  musicGraph.input.gain.setTargetAtTime(0.0001, now, 0.22);
}

export function setMusicVolume(volume: number): void {
  musicVolume = Math.min(1, Math.max(0, volume));
  const context = getSharedAudioContext();
  if (!context || !musicGraph) return;
  musicGraph.input.gain.setTargetAtTime(
    Math.max(0.0001, musicVolume),
    context.currentTime,
    0.08
  );
}

export function isMusicPlaying(): boolean {
  return musicPlaying;
}

export function getActiveMusicTrack(): string | null {
  return activeTrack;
}

export function getMusicVolume(): number {
  return musicVolume;
}
