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
  percussion?: { step: number; kind: "kick" | "rim" | "hat" | "snare" }[];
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

// Every scheduled source is tracked so switching/stopping music can silence
// notes that are still ringing (long pad swells especially).
const activeSources = new Set<AudioScheduledSourceNode>();

function trackSource(node: AudioScheduledSourceNode): void {
  activeSources.add(node);
  node.addEventListener("ended", () => activeSources.delete(node));
}

function stopScheduledSources(delay = 0.08): void {
  const context = getSharedAudioContext();
  if (!context) return;
  const when = context.currentTime + delay;
  for (const source of activeSources) {
    try {
      source.stop(when);
    } catch {
      // Source already stopped; nothing to do.
    }
  }
  activeSources.clear();
}

const TRACKS: Record<string, TrackConfig> = {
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
  "velvet-engine": {
    bpm: 84,
    voices: { pad: "warm", lead: "rhodes", bass: "wood" },
    chords: [
      [55, 58, 62, 65, 69],
      [48, 52, 55, 58, 62],
      [45, 48, 52, 55, 62],
      [50, 53, 57, 60, 64],
    ],
    scale: [0, 2, 3, 5, 7, 9, 10],
    padWave: "sine",
    leadWave: "sine",
    bassWave: "triangle",
    padGain: 0.034,
    leadGain: 0.042,
    bassGain: 0.048,
    percussion: "lofi",
    melody: [-1, 4, 6, 0, -1, 1, -1, 2, -1, 1, 0, 6, 4, -1, -1, -1],
    arrangement: {
      stepsPerBar: 16,
      swing: 0.15,
      pad: { style: "strum", gain: 0.03 },
      bass: { pattern: [0, 3, 5, 7, 10, 12, 14], gain: 0.046 },
      lead: { pattern: [-1, 4, 6, 0, -1, 1, -1, 2, -1, 1, 0, 6, 4, -1, -1, -1], duration: 0.65 },
      arp: { pattern: [0, 6], octave: 1, gain: 0.018 },
      percussion: [
        { step: 0, kind: "kick" },
        { step: 2, kind: "hat" },
        { step: 4, kind: "snare" },
        { step: 6, kind: "hat" },
        { step: 7, kind: "kick" },
        { step: 9, kind: "rim" },
        { step: 10, kind: "kick" },
        { step: 12, kind: "snare" },
        { step: 14, kind: "hat" },
      ],
    },
  },
  "glass-current": {
    bpm: 164,
    voices: { pad: "warm", lead: "rhodes", bass: "wood" },
    chords: [
      [52, 55, 59, 62, 66],
      [48, 52, 55, 59, 62],
      [45, 52, 55, 59, 60],
      [47, 54, 57, 62, 64],
    ],
    scale: [0, 2, 3, 5, 7, 8, 10],
    padWave: "triangle",
    leadWave: "sine",
    bassWave: "sine",
    padGain: 0.03,
    leadGain: 0.042,
    bassGain: 0.05,
    percussion: "lofi",
    melody: [4, -1, -1, 2, -1, 1, -1, 0, -1, -1, 6, -1, 0, -1, 2, -1],
    arrangement: {
      stepsPerBar: 16,
      swing: 0,
      pad: { style: "strum", gain: 0.028 },
      bass: { pattern: [0, 10], gain: 0.048 },
      lead: { pattern: [4, -1, -1, 2, -1, 1, -1, 0, -1, -1, 6, -1, 0, -1, 2, -1], duration: 0.6 },
      arp: { pattern: [0, 2, 4, 6, 8, 10, 12, 14], octave: 2, gain: 0.015 },
      percussion: [
        { step: 0, kind: "kick" },
        { step: 2, kind: "hat" },
        { step: 4, kind: "snare" },
        { step: 6, kind: "hat" },
        { step: 8, kind: "hat" },
        { step: 10, kind: "kick" },
        { step: 12, kind: "snare" },
        { step: 14, kind: "hat" },
      ],
    },
  },
  "clockwork-library": {
    bpm: 110,
    voices: { pad: "warm", lead: "rhodes", bass: "wood" },
    chords: [
      [50, 53, 57, 62],
      [46, 50, 53, 57],
      [43, 46, 50, 53],
      [45, 49, 52, 55],
    ],
    scale: [0, 2, 3, 5, 7, 8, 11],
    padWave: "sine",
    leadWave: "sine",
    bassWave: "triangle",
    padGain: 0.03,
    leadGain: 0.042,
    bassGain: 0.046,
    percussion: "lofi",
    melody: [4, -1, -1, 2, -1, 1, -1, 0, -1, 2, 4, -1, 6, 4, 2, 0],
    arrangement: {
      stepsPerBar: 10,
      swing: 0,
      pad: { style: "strum", gain: 0.028 },
      bass: { pattern: [0, 6], gain: 0.044 },
      lead: { pattern: [4, -1, -1, 2, -1, 1, -1, 0, -1, -1], duration: 0.65 },
      arp: { pattern: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], octave: 1, gain: 0.015 },
      percussion: [
        { step: 0, kind: "kick" },
        { step: 2, kind: "hat" },
        { step: 3, kind: "rim" },
        { step: 4, kind: "hat" },
        { step: 6, kind: "kick" },
        { step: 8, kind: "rim" },
        { step: 9, kind: "hat" },
      ],
    },
  },
  "obsidian-highway": {
    bpm: 108,
    voices: { pad: "warm", lead: "rhodes", bass: "wood" },
    chords: [
      [53, 56, 60, 67],
      [49, 53, 56, 63],
      [44, 48, 51, 55],
      [51, 55, 58, 65],
    ],
    scale: [0, 2, 3, 5, 7, 8, 10],
    padWave: "sawtooth",
    leadWave: "sawtooth",
    bassWave: "sawtooth",
    padGain: 0.02,
    leadGain: 0.03,
    bassGain: 0.036,
    percussion: "lofi",
    melody: [4, -1, -1, 3, 2, -1, 1, -1, 0, -1, -1, 1, 2, -1, 6, -1],
    arrangement: {
      stepsPerBar: 16,
      swing: 0,
      pad: { style: "strum", gain: 0.018 },
      bass: { pattern: [0, 2, 4, 6, 8, 10, 12, 14], gain: 0.034 },
      lead: { pattern: [4, -1, -1, 3, 2, -1, 1, -1, 0, -1, -1, 1, 2, -1, 6, -1], duration: 0.7 },
      arp: { pattern: [0, 2, 4, 6, 8, 10, 12, 14], octave: 1, gain: 0.014 },
      percussion: [
        { step: 0, kind: "kick" },
        { step: 2, kind: "hat" },
        { step: 4, kind: "kick" },
        { step: 4, kind: "snare" },
        { step: 6, kind: "hat" },
        { step: 8, kind: "kick" },
        { step: 10, kind: "hat" },
        { step: 12, kind: "kick" },
        { step: 12, kind: "snare" },
        { step: 14, kind: "kick" },
        { step: 14, kind: "hat" },
      ],
    },
  },
  "orbital-drift": {
    bpm: 120,
    voices: { pad: "warm", lead: "rhodes", bass: "wood" },
    chords: [
      [47, 54, 57, 62, 64],
      [43, 50, 54, 59, 62],
      [40, 47, 50, 55, 59],
      [45, 52, 56, 61, 64],
    ],
    scale: [0, 2, 3, 5, 7, 9, 10],
    padWave: "sine",
    leadWave: "sine",
    bassWave: "sawtooth",
    padGain: 0.032,
    leadGain: 0.038,
    bassGain: 0.036,
    percussion: "lofi",
    melody: [4, -1, -1, 2, -1, -1, 3, -1, 0, -1, -1, 2, -1, -1, 4, -1],
    arrangement: {
      stepsPerBar: 16,
      swing: 0,
      pad: { style: "strum", gain: 0.03 },
      bass: { pattern: [0, 4, 10, 14], gain: 0.034 },
      lead: { pattern: [4, -1, -1, 2, -1, -1, 3, -1, 0, -1, -1, 2, -1, -1, 4, -1], duration: 0.85 },
      arp: { pattern: [0, 2, 4, 6, 8, 10, 12, 14], octave: 1, gain: 0.017 },
      percussion: [
        { step: 0, kind: "kick" },
        { step: 2, kind: "hat" },
        { step: 4, kind: "kick" },
        { step: 6, kind: "hat" },
        { step: 8, kind: "kick" },
        { step: 10, kind: "hat" },
        { step: 12, kind: "kick" },
        { step: 12, kind: "rim" },
        { step: 14, kind: "hat" },
        { step: 15, kind: "hat" },
      ],
    },
  },
  "silicon-teahouse": {
    bpm: 88,
    voices: { pad: "warm", lead: "rhodes", bass: "wood" },
    chords: [
      [52, 55, 59, 66],
      [48, 55, 59, 64],
      [47, 54, 59, 64],
      [52, 55, 59, 64],
    ],
    scale: [0, 2, 3, 7, 8],
    padWave: "sine",
    leadWave: "triangle",
    bassWave: "triangle",
    padGain: 0.03,
    leadGain: 0.042,
    bassGain: 0.046,
    percussion: "lofi",
    melody: [0, -1, 1, 2, -1, 3, -1, 2, 1, -1, 0, -1, -1, -1, 3, -1],
    arrangement: {
      stepsPerBar: 16,
      swing: 0.11,
      pad: { style: "strum", gain: 0.028 },
      bass: { pattern: [0, 3, 5, 7, 10, 12], gain: 0.044 },
      lead: { pattern: [0, -1, 1, 2, -1, 3, -1, 2, 1, -1, 0, -1, -1, -1, 3, -1], duration: 0.45 },
      arp: { pattern: [2, 6, 10, 14], octave: 2, gain: 0.015 },
      percussion: [
        { step: 0, kind: "kick" },
        { step: 2, kind: "hat" },
        { step: 3, kind: "kick" },
        { step: 4, kind: "rim" },
        { step: 6, kind: "hat" },
        { step: 8, kind: "hat" },
        { step: 10, kind: "kick" },
        { step: 12, kind: "snare" },
        { step: 14, kind: "hat" },
        { step: 15, kind: "rim" },
      ],
    },
  },
  "bamboo-rain": {
    bpm: 116,
    voices: { pad: "warm", lead: "rhodes", bass: "wood" },
    chords: [
      [54, 57, 61, 64],
      [50, 54, 57, 61],
      [52, 57, 59, 64],
      [49, 52, 57, 59],
    ],
    scale: [0, 3, 5, 7, 10],
    padWave: "sine",
    leadWave: "triangle",
    bassWave: "sine",
    padGain: 0.028,
    leadGain: 0.042,
    bassGain: 0.05,
    percussion: "lofi",
    melody: [0, -1, 1, 2, -1, 3, -1, 1, -1, 2, -1, 0, -1, 4, -1, -1],
    arrangement: {
      stepsPerBar: 16,
      swing: 0.09,
      pad: { style: "strum", gain: 0.026 },
      bass: { pattern: [0, 3, 6, 10], gain: 0.048 },
      lead: { pattern: [0, -1, 1, 2, -1, 3, -1, 1, -1, 2, -1, 0, -1, 4, -1, -1], duration: 0.4 },
      arp: { pattern: [1, 3, 5, 7, 9, 11, 13], octave: 2, gain: 0.015 },
      percussion: [
        { step: 0, kind: "kick" },
        { step: 2, kind: "rim" },
        { step: 3, kind: "hat" },
        { step: 4, kind: "kick" },
        { step: 5, kind: "rim" },
        { step: 6, kind: "hat" },
        { step: 8, kind: "kick" },
        { step: 9, kind: "rim" },
        { step: 11, kind: "hat" },
        { step: 12, kind: "kick" },
        { step: 13, kind: "rim" },
        { step: 14, kind: "hat" },
      ],
    },
  },
  "polyrhythm-garden": {
    bpm: 98,
    voices: { pad: "warm", lead: "rhodes", bass: "wood" },
    chords: [
      [45, 52, 57, 59, 61],
      [47, 54, 57, 63, 64],
      [42, 49, 52, 57, 59],
      [40, 47, 52, 56, 59],
    ],
    scale: [0, 2, 4, 6, 7, 9, 11],
    padWave: "sine",
    leadWave: "triangle",
    bassWave: "triangle",
    padGain: 0.032,
    leadGain: 0.04,
    bassGain: 0.046,
    percussion: "lofi",
    melody: [4, -1, 0, 1, -1, 2, -1, 4, 3, -1, 2, -1, 1, -1, 0, -1],
    arrangement: {
      stepsPerBar: 16,
      swing: 0.04,
      pad: { style: "strum", gain: 0.03 },
      bass: { pattern: [0, 6, 12], gain: 0.044 },
      lead: { pattern: [4, -1, 0, 1, -1, 2, -1, 4, 3, -1, 2, -1, 1, -1, 0, -1], duration: 0.55 },
      arp: { pattern: [0, 3, 6, 9, 12, 15], octave: 2, gain: 0.016 },
      percussion: [
        { step: 0, kind: "kick" },
        { step: 2, kind: "hat" },
        { step: 4, kind: "rim" },
        { step: 7, kind: "kick" },
        { step: 9, kind: "hat" },
        { step: 10, kind: "kick" },
        { step: 12, kind: "rim" },
        { step: 14, kind: "hat" },
      ],
    },
  },
  "subway-at-3am": {
    bpm: 122,
    voices: { pad: "warm", lead: "rhodes", bass: "wood" },
    chords: [
      [48, 51, 55, 58],
      [44, 48, 51, 55],
      [41, 44, 48, 51],
      [43, 46, 50, 53],
    ],
    scale: [0, 2, 3, 5, 7, 8, 10],
    padWave: "sawtooth",
    leadWave: "sine",
    bassWave: "triangle",
    padGain: 0.022,
    leadGain: 0.036,
    bassGain: 0.048,
    percussion: "lofi",
    melody: [-1, -1, 4, -1, -1, 2, -1, -1, -1, -1, 1, -1, 0, -1, -1, -1],
    arrangement: {
      stepsPerBar: 16,
      swing: 0,
      pad: { style: "strum", gain: 0.02 },
      bass: { pattern: [0, 2, 5, 6, 8, 10, 12, 14], gain: 0.046 },
      lead: { pattern: [-1, -1, 4, -1, -1, 2, -1, -1, -1, -1, 1, -1, 0, -1, -1, -1], duration: 0.7 },
      arp: { pattern: [2, 9], octave: 1, gain: 0.018 },
      percussion: [
        { step: 0, kind: "kick" },
        { step: 2, kind: "hat" },
        { step: 3, kind: "rim" },
        { step: 4, kind: "kick" },
        { step: 6, kind: "hat" },
        { step: 8, kind: "kick" },
        { step: 9, kind: "rim" },
        { step: 10, kind: "hat" },
        { step: 12, kind: "kick" },
        { step: 14, kind: "hat" },
        { step: 15, kind: "rim" },
      ],
    },
  },
  "overclock": {
    bpm: 134,
    voices: { pad: "warm", lead: "rhodes", bass: "wood" },
    chords: [
      [52, 55, 59, 64],
      [52, 53, 59, 62],
      [53, 57, 60, 64],
      [47, 51, 54, 59],
    ],
    scale: [0, 1, 3, 5, 7, 8, 10],
    padWave: "square",
    leadWave: "sawtooth",
    bassWave: "sawtooth",
    padGain: 0.022,
    leadGain: 0.032,
    bassGain: 0.036,
    percussion: "lofi",
    melody: [0, -1, 2, -1, 4, -1, 5, 4, -1, 3, 2, -1, 1, -1, 0, -1],
    arrangement: {
      stepsPerBar: 16,
      swing: 0,
      pad: { style: "strum", gain: 0.02 },
      bass: { pattern: [0, 3, 5, 7, 10, 13, 14], gain: 0.034 },
      lead: { pattern: [0, -1, 2, -1, 4, -1, 5, 4, -1, 3, 2, -1, 1, -1, 0, -1], duration: 0.45 },
      arp: { pattern: [0, 2, 4, 6, 8, 10, 12, 14], octave: 2, gain: 0.014 },
      percussion: [
        { step: 0, kind: "kick" },
        { step: 2, kind: "hat" },
        { step: 3, kind: "kick" },
        { step: 4, kind: "snare" },
        { step: 6, kind: "hat" },
        { step: 8, kind: "hat" },
        { step: 10, kind: "kick" },
        { step: 12, kind: "snare" },
        { step: 13, kind: "kick" },
        { step: 14, kind: "hat" },
      ],
    },
  },
  "arcade-alchemist": {
    bpm: 126,
    voices: { pad: "warm", lead: "rhodes", bass: "wood" },
    chords: [
      [45, 52, 57, 60],
      [41, 48, 53, 57],
      [50, 53, 57, 62],
      [52, 56, 59, 64],
    ],
    scale: [0, 2, 3, 5, 7, 8, 10],
    padWave: "square",
    leadWave: "square",
    bassWave: "triangle",
    padGain: 0.018,
    leadGain: 0.028,
    bassGain: 0.045,
    percussion: "lofi",
    melody: [0, -1, 2, 4, -1, 3, 2, 1, 0, -1, 5, 0, -1, 2, 1, 0],
    arrangement: {
      stepsPerBar: 16,
      swing: 0,
      pad: { style: "strum", gain: 0.016 },
      bass: { pattern: [0, 4, 10, 12], gain: 0.042 },
      lead: { pattern: [0, -1, 2, 4, -1, 3, 2, 1, 0, -1, 5, 0, -1, 2, 1, 0], duration: 0.4 },
      arp: { pattern: [0, 2, 4, 6, 8, 10, 12, 14], octave: 1, gain: 0.014 },
      percussion: [
        { step: 0, kind: "kick" },
        { step: 2, kind: "hat" },
        { step: 4, kind: "snare" },
        { step: 6, kind: "hat" },
        { step: 8, kind: "kick" },
        { step: 9, kind: "hat" },
        { step: 10, kind: "kick" },
        { step: 12, kind: "snare" },
        { step: 14, kind: "hat" },
      ],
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
let mixScale = 1;
// Step -> pattern index lookups, rebuilt when a track starts.
let bassStepIndex = new Map<number, number>();
let arpStepIndex = new Map<number, number>();

// The hand-mixed tracks have very different perceived loudness. Estimate each
// track's average mix energy and lift quiet ones toward a shared reference
// (never attenuate, so the loudest tracks stay untouched).
const LOUDNESS_REFERENCE = 0.22;

function estimateLoudness(track: TrackConfig): number {
  const arrangement = track.arrangement;
  if (!arrangement) {
    const duty =
      track.melody.filter((degree) => degree >= 0).length /
      Math.max(1, track.melody.length);
    return track.padGain + track.bassGain * 1.2 + track.leadGain * duty + 0.025;
  }

  const steps = Math.max(1, arrangement.stepsPerBar);
  let energy = arrangement.pad ? (arrangement.pad.gain ?? track.padGain) : 0;
  if (arrangement.bass) {
    energy +=
      (arrangement.bass.gain ?? track.bassGain) *
      (arrangement.bass.pattern.length / steps);
  }
  if (arrangement.lead) {
    const hits = arrangement.lead.pattern.filter((degree) => degree >= 0).length;
    energy +=
      (arrangement.lead.gain ?? track.leadGain) *
      (hits / Math.max(1, arrangement.lead.pattern.length));
  }
  if (arrangement.arp) {
    energy +=
      (arrangement.arp.gain ?? track.leadGain * 0.5) *
      (arrangement.arp.pattern.length / steps);
  }
  for (const hit of arrangement.percussion ?? []) {
    const peak =
      hit.kind === "kick"
        ? 0.12
        : hit.kind === "snare"
          ? 0.05
          : hit.kind === "rim"
            ? 0.03
            : 0.012;
    energy += (peak * 0.6) / steps;
  }
  return energy;
}

function trackMixScale(track: TrackConfig): number {
  // Tracks without an arrangement (Midnight Study) already define the target.
  if (!track.arrangement) return 1;
  const scale = LOUDNESS_REFERENCE / Math.max(0.0001, estimateLoudness(track));
  return Math.min(2.2, Math.max(1, scale));
}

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
    trackSource(modulator);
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

  trackSource(oscillator);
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

let snareNoise: AudioBuffer | null = null;

function getSnareNoise(context: AudioContext): AudioBuffer {
  if (snareNoise && snareNoise.sampleRate === context.sampleRate) {
    return snareNoise;
  }
  const length = Math.floor(context.sampleRate * 0.18);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < length; index += 1) {
    data[index] =
      (Math.random() * 2 - 1) * Math.pow(1 - index / length, 2.2);
  }
  snareNoise = buffer;
  return buffer;
}

function schedulePercussion(
  context: AudioContext,
  graph: MusicGraph,
  time: number,
  kind: "kick" | "rim" | "hat" | "snare",
  level = 1
): void {
  if (kind === "kick") {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(95, time);
    oscillator.frequency.exponentialRampToValueAtTime(42, time + 0.14);
    gain.gain.setValueAtTime(0.12 * level, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.2);
    oscillator.connect(gain).connect(graph.input);
    trackSource(oscillator);
    oscillator.start(time);
    oscillator.stop(time + 0.22);
    return;
  }

  if (kind === "snare") {
    const noise = context.createBufferSource();
    noise.buffer = getSnareNoise(context);
    const noiseFilter = context.createBiquadFilter();
    noiseFilter.type = "highpass";
    noiseFilter.frequency.value = 1400;
    const noiseGain = context.createGain();
    noiseGain.gain.setValueAtTime(0.05 * level, time);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);
    noise.connect(noiseFilter).connect(noiseGain).connect(graph.input);
    trackSource(noise);
    noise.start(time);
    noise.stop(time + 0.2);

    const body = context.createOscillator();
    const bodyGain = context.createGain();
    body.type = "triangle";
    body.frequency.setValueAtTime(220, time);
    body.frequency.exponentialRampToValueAtTime(140, time + 0.08);
    bodyGain.gain.setValueAtTime(0.035 * level, time);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.1);
    body.connect(bodyGain).connect(graph.input);
    trackSource(body);
    body.start(time);
    body.stop(time + 0.12);
    return;
  }

  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = kind === "rim" ? "triangle" : "sine";
  oscillator.frequency.value = kind === "rim" ? 1100 : 6200;
  gain.gain.setValueAtTime((kind === "rim" ? 0.03 : 0.012) * level, time);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.06);
  oscillator.connect(gain).connect(graph.input);
  trackSource(oscillator);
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
          ((arrangement.pad?.gain ?? config.padGain) * mixScale) /
            Math.max(1, chord.length * 0.55),
          (index / Math.max(1, chord.length - 1)) * 1.2 - 0.6
        );
      });
    }

    if (arrangement.bass && bassStepIndex.has(position)) {
      const bassIndex = bassStepIndex.get(position) ?? 0;
      playInstrument(
        context,
        graph,
        "bass",
        config.voices?.bass,
        chord[0] - 12 + (bassIndex % 2 === 1 ? 7 : 0),
        time,
        beat * 0.8,
        (arrangement.bass.gain ?? config.bassGain) * mixScale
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
          (arrangement.lead.gain ?? config.leadGain) * mixScale,
          Math.sin(position * 0.7) * 0.35
        );
      }
    }

    if (arrangement.arp && arpStepIndex.has(position)) {
      const arpIndex = arpStepIndex.get(position) ?? 0;
      playInstrument(
        context,
        graph,
        "lead",
        config.voices?.lead,
        chord[arpIndex % chord.length] + 12 * (arrangement.arp.octave ?? 2),
        time,
        beat * 0.35,
        (arrangement.arp.gain ?? config.leadGain * 0.5) * mixScale,
        arpIndex % 2 === 0 ? -0.45 : 0.45
      );
    }

    for (const hit of arrangement.percussion ?? []) {
      if (hit.step === position) {
        schedulePercussion(context, graph, time, hit.kind, mixScale);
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
        gain: (config.padGain * mixScale) / Math.max(1, chord.length * 0.55),
        pan: (index / Math.max(1, chord.length - 1)) * 1.2 - 0.6,
        filter: 1400,
      });
    });

    playVoice(context, graph, {
      frequency: midiToFreq(chord[0] - 12),
      time: beatTime,
      duration: (60 / config.bpm) * 1.8,
      type: config.bassWave,
      gain: config.bassGain * mixScale,
      filter: 520,
    });
  }

  if (barStep === 4 || barStep === 12) {
    playVoice(context, graph, {
      frequency: midiToFreq(chord[0] - 12),
      time: beatTime,
      duration: (60 / config.bpm) * 0.8,
      type: config.bassWave,
      gain: config.bassGain * 0.7 * mixScale,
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
      gain: config.leadGain * mixScale,
      pan: Math.sin(step * 0.7) * 0.35,
      filter: 3800,
      fmRatio: config.leadWave === "sine" ? 2 : undefined,
      fmIndex: config.leadWave === "sine" ? 0.05 : undefined,
    });
  }

  if (config.percussion !== "none") {
    if (barStep === 0 || barStep === 8) {
      schedulePercussion(context, graph, beatTime, "kick", mixScale);
    }
    if (barStep === 4 || barStep === 12) {
      schedulePercussion(context, graph, beatTime, "rim", mixScale);
    }
    if (
      (config.percussion === "lofi" || config.percussion === "synth") &&
      barStep % 2 === 1
    ) {
      schedulePercussion(context, graph, beatTime, "hat", mixScale);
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
    haltScheduler();
    // Kill notes still ringing from the previous track before the new one
    // starts, otherwise long pad swells bleed over the new mix.
    stopScheduledSources(0.05);
    graph.input.gain.cancelScheduledValues(now);
    graph.input.gain.setTargetAtTime(0.0001, now, 0.05);
  }

  activeTrack = nextTrack;
  config = TRACKS[nextTrack] ?? TRACKS[DEFAULT_MUSIC_TRACK_ID];
  mixScale = trackMixScale(config);
  bassStepIndex = new Map(
    (config.arrangement?.bass?.pattern ?? []).map((position, index) => [
      position,
      index,
    ])
  );
  arpStepIndex = new Map(
    (config.arrangement?.arp?.pattern ?? []).map((position, index) => [
      position,
      index,
    ])
  );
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
  // Stop every scheduled note (not just the master fade) so nothing keeps
  // playing after the track is dismissed.
  stopScheduledSources(0.08);
  musicGraph.input.gain.cancelScheduledValues(now);
  musicGraph.input.gain.setTargetAtTime(0.0001, now, 0.06);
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
