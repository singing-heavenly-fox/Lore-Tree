// Standalone Audio widget: study music + ambient soundscape mixer.
import { memo, useState } from "react";
import {
  ArrowRight,
  AudioLines,
  Headphones,
  Lock,
  Music2,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Volume2,
  X,
} from "lucide-react";
import PortalPopover from "./notes/PortalPopover";
import AudioSpectrumBars from "./AudioSpectrumBars";
import {
  SOUNDSCAPES,
  type SoundscapeId,
  type SoundscapePrefs,
} from "../utils/soundFx";
import type { MusicTrackDefinition } from "../data/musicTracks";

interface SoundscapeControlProps {
  prefs: SoundscapePrefs;
  onChange: (next: SoundscapePrefs) => void;
  active: boolean;
  onToggle: () => void;
  compact?: boolean;
  musicTracks?: MusicTrackDefinition[];
  ownedMusicTracks?: string[];
  equippedMusicTrack?: string;
  musicPlaying?: boolean;
  onToggleMusic?: () => void;
  onSelectMusicTrack?: (id: string) => void;
  onMusicVolumeChange?: (volume: number) => void;
  onUnlockMusic?: () => void;
  fxEnabled?: boolean;
}

function SoundscapeControl({
  prefs,
  onChange,
  active,
  onToggle,
  compact = false,
  musicTracks = [],
  ownedMusicTracks = [],
  equippedMusicTrack = "",
  musicPlaying = false,
  onToggleMusic,
  onSelectMusicTrack,
  onMusicVolumeChange,
  onUnlockMusic,
  fxEnabled = true,
}: SoundscapeControlProps) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [tab, setTab] = useState<"music" | "ambience">("music");
  const [lockedTrack, setLockedTrack] = useState<MusicTrackDefinition | null>(
    null
  );

  const toggleLayer = (id: SoundscapeId) => {
    const enabled = prefs.activeLayers.includes(id);
    const activeLayers = enabled
      ? prefs.activeLayers.filter((layer) => layer !== id)
      : [...prefs.activeLayers, id];
    onChange({ ...prefs, activeLayers });
    if (!enabled && !active) onToggle();
  };

  const applyPreset = (layers: SoundscapeId[]) => {
    onChange({ ...prefs, activeLayers: layers });
    if (!active && layers.length > 0) onToggle();
  };

  const owned = ownedMusicTracks;
  const equippedIndex = Math.max(0, owned.indexOf(equippedMusicTrack));
  const audioActive = active || musicPlaying;
  const cycleTrack = (direction: number) => {
    if (owned.length === 0) return;
    const next = owned[(equippedIndex + direction + owned.length) % owned.length];
    onSelectMusicTrack?.(next);
  };

  return (
    <>
      <button
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setAnchor((previous) => (previous ? null : rect));
        }}
        title="Audio"
        aria-label="Audio"
        className={`flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-rpg-border bg-rpg-panel/90 text-rpg-text-dimmed shadow-lg backdrop-blur transition hover:border-rpg-accent/40 hover:text-rpg-text ${
          compact ? "h-8 w-8" : "h-10 px-2.5"
        } ${audioActive ? "border-rpg-accent/50 text-rpg-accent" : ""}`}
      >
        {compact && audioActive ? (
          <AudioSpectrumBars
            active
            fxEnabled={fxEnabled}
            bars={4}
            className="text-rpg-accent"
          />
        ) : (
          <>
            <Headphones className="h-4 w-4" />
            {audioActive && (
              <AudioSpectrumBars
                active
                fxEnabled={fxEnabled}
                className="text-rpg-accent"
              />
            )}
          </>
        )}
      </button>

      {anchor && (
        <PortalPopover
          anchor={anchor}
          onClose={() => setAnchor(null)}
          width={296}
          maxHeight={470}
          align="left"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[10px] font-bold text-rpg-text">
              <AudioLines className="h-3.5 w-3.5 text-rpg-accent" />
              Audio
            </span>
            <span className="flex items-center gap-1.5">
              <AudioSpectrumBars
                active={audioActive}
                fxEnabled={fxEnabled}
                className="h-3 text-rpg-accent"
              />
              <span className="rounded-full border border-rpg-border bg-rpg-panel/50 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                {musicPlaying ? "Music" : active ? "Ambience" : "Idle"}
              </span>
            </span>
          </div>

          <div className="mt-2 flex rounded-lg border border-rpg-border bg-rpg-panel/60 p-0.5">
            <button
              onClick={() => setTab("music")}
              className={`flex-1 rounded-md px-2 py-1 text-[9px] font-bold ${
                tab === "music"
                  ? "bg-rpg-accent/15 text-rpg-accent"
                  : "text-rpg-text-dimmed"
              }`}
            >
              Music
            </button>
            <button
              onClick={() => setTab("ambience")}
              className={`flex-1 rounded-md px-2 py-1 text-[9px] font-bold ${
                tab === "ambience"
                  ? "bg-rpg-accent/15 text-rpg-accent"
                  : "text-rpg-text-dimmed"
              }`}
            >
              Ambience
            </button>
          </div>

          {tab === "music" ? (
            <div className="mt-2">
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => cycleTrack(-1)}
                  aria-label="Previous track"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-rpg-border bg-rpg-panel/40 text-rpg-text-dimmed"
                >
                  <SkipBack className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={onToggleMusic}
                  className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[10px] font-bold text-rpg-accent"
                >
                  {musicPlaying ? (
                    <Pause className="h-3.5 w-3.5" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  {musicPlaying ? "Pause Music" : "Play Music"}
                </button>
                <button
                  onClick={() => cycleTrack(1)}
                  aria-label="Next track"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-rpg-border bg-rpg-panel/40 text-rpg-text-dimmed"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="mt-1.5 space-y-1">
                {musicTracks.map((track) => {
                  const isOwned = owned.includes(track.id);
                  const isEquipped = equippedMusicTrack === track.id;
                  return (
                    <div
                      key={track.id}
                      className={`flex items-center gap-1 rounded-md border px-1.5 py-1 ${
                        isEquipped
                          ? "border-rpg-accent/40 bg-rpg-accent/10"
                          : "border-rpg-border bg-rpg-panel/40"
                      }`}
                    >
                      <button
                        onClick={() =>
                          isOwned
                            ? onSelectMusicTrack?.(track.id)
                            : setLockedTrack(track)
                        }
                        className={`flex min-w-0 flex-1 items-center gap-1.5 text-left text-[9px] font-bold ${
                          isOwned
                            ? isEquipped
                              ? "text-rpg-accent"
                              : "text-rpg-text-dimmed"
                            : "text-rpg-text-dimmed/60"
                        }`}
                      >
                        {isOwned ? (
                          <Music2 className="h-3 w-3 shrink-0" />
                        ) : (
                          <Lock className="h-3 w-3 shrink-0" />
                        )}
                        <span className="truncate">{track.name}</span>
                      </button>
                    </div>
                  );
                })}
              </div>

              {lockedTrack && (
                <div className="mt-2 rounded-lg border border-rpg-warning/40 bg-rpg-panel p-2 shadow-2xl">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1 text-[9px] font-bold text-rpg-warning">
                      <Lock className="h-3 w-3 shrink-0" />
                      <span className="truncate">{lockedTrack.name} is locked</span>
                    </span>
                    <button
                      onClick={() => setLockedTrack(null)}
                      aria-label="Dismiss"
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-rpg-text-dimmed"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                  <p className="mt-1 text-[8px] leading-relaxed text-rpg-text-dimmed">
                    Buy this track from the Shop to unlock it.
                  </p>
                  <button
                    onClick={() => {
                      onUnlockMusic?.();
                      setLockedTrack(null);
                      setAnchor(null);
                    }}
                    className="mt-2 flex w-full items-center justify-center gap-1 rounded-md border border-rpg-accent/40 bg-rpg-accent/10 px-2 py-1.5 text-[9px] font-bold text-rpg-accent transition hover:bg-rpg-accent/20"
                  >
                    Buy from Shop
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
              )}

              <div className="mt-2 flex items-center gap-1.5 border-t border-rpg-border pt-2">
                <Volume2 className="h-3 w-3 shrink-0 text-rpg-text-dimmed" />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={prefs.musicVolume}
                  onChange={(event) =>
                    onMusicVolumeChange?.(Number(event.target.value))
                  }
                  aria-label="Music volume"
                  className="h-1 min-w-0 flex-1 cursor-pointer"
                  style={{ accentColor: "var(--color-rpg-accent)" }}
                />
                <span className="w-7 shrink-0 text-right font-mono text-[8px] text-rpg-text-dimmed">
                  {Math.round(prefs.musicVolume * 100)}%
                </span>
              </div>
            </div>
          ) : (
            <div className="mt-2">
              <button
                onClick={onToggle}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 px-2 py-1.5 text-[10px] font-bold text-rpg-accent transition hover:bg-rpg-accent/20"
              >
                {active ? (
                  <Pause className="h-3.5 w-3.5" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                {active ? "Pause ambience" : "Play ambience"}
              </button>

              <div className="mt-2 space-y-1">
                {SOUNDSCAPES.map((sound) => {
                  const enabled = prefs.activeLayers.includes(sound.id);
                  return (
                    <div
                      key={sound.id}
                      className={`rounded-lg border px-1.5 py-1 ${
                        enabled
                          ? "border-rpg-accent/30 bg-rpg-accent/5"
                          : "border-rpg-border bg-rpg-panel/40"
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => toggleLayer(sound.id)}
                          className={`flex min-w-0 flex-1 items-center gap-1.5 text-left text-[9px] font-bold ${
                            enabled ? "text-rpg-accent" : "text-rpg-text-dimmed"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                              enabled
                                ? "bg-rpg-accent"
                                : "bg-rpg-text-dimmed/50"
                            }`}
                          />
                          <span className="truncate">{sound.label}</span>
                        </button>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.01}
                          value={prefs.layerVolumes[sound.id]}
                          onChange={(event) =>
                            onChange({
                              ...prefs,
                              layerVolumes: {
                                ...prefs.layerVolumes,
                                [sound.id]: Number(event.target.value),
                              },
                            })
                          }
                          disabled={!enabled}
                          aria-label={`${sound.label} level`}
                          className="h-1 w-16 cursor-pointer disabled:opacity-40"
                          style={{ accentColor: "var(--color-rpg-accent)" }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-2 flex flex-wrap gap-1">
                <button
                  onClick={() => applyPreset(["rain", "pad"])}
                  className="rounded-md border border-rpg-border bg-rpg-panel/50 px-1.5 py-1 text-[8px] font-bold text-rpg-text-dimmed transition hover:text-rpg-text"
                >
                  Rain + Pad
                </button>
                <button
                  onClick={() => applyPreset(["velvet"])}
                  className="rounded-md border border-rpg-border bg-rpg-panel/50 px-1.5 py-1 text-[8px] font-bold text-rpg-text-dimmed transition hover:text-rpg-text"
                >
                  Velvet Only
                </button>
              </div>

              <div className="mt-2 flex items-center gap-1.5 border-t border-rpg-border pt-2">
                <Volume2 className="h-3 w-3 shrink-0 text-rpg-text-dimmed" />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={prefs.masterVolume}
                  onChange={(event) =>
                    onChange({
                      ...prefs,
                      masterVolume: Number(event.target.value),
                    })
                  }
                  aria-label="Ambience volume"
                  className="h-1 min-w-0 flex-1 cursor-pointer"
                  style={{ accentColor: "var(--color-rpg-accent)" }}
                />
                <span className="w-7 shrink-0 text-right font-mono text-[8px] text-rpg-text-dimmed">
                  {Math.round(prefs.masterVolume * 100)}%
                </span>
              </div>
            </div>
          )}

          <button
            onClick={() =>
              onChange({
                ...prefs,
                autoPlayWithTimer: !prefs.autoPlayWithTimer,
              })
            }
            className="mt-2 flex w-full items-center justify-between rounded-md border border-rpg-border bg-rpg-panel/40 px-2 py-1.5 text-[9px] font-bold text-rpg-text-dimmed transition hover:text-rpg-text"
          >
            <span className="flex items-center gap-1.5">
              <RotateCcw className="h-3 w-3" />
              Auto-play with Focus Timer
            </span>
            <span
              className={
                prefs.autoPlayWithTimer
                  ? "text-rpg-success"
                  : "text-rpg-text-dimmed"
              }
            >
              {prefs.autoPlayWithTimer ? "ON" : "OFF"}
            </span>
          </button>
        </PortalPopover>
      )}
    </>
  );
}

export default memo(SoundscapeControl);
