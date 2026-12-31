// The LoreTree Armory: tabbed cosmetic and consumable shop
import {
  memo,
  startTransition,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import {
  AudioLines,
  Bell,
  Check,
  Coins,
  Crown,
  Frame,
  Gem,
  Layers,
  Leaf,
  Link2,
  Lock,
  Moon,
  Music2,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Store,
  Sun,
  Swords,
  Terminal,
  Volume2,
  X,
  Zap,
} from "lucide-react";
import type { Profile } from "../utils/storage";
import { getTheme, getThemeMode } from "../utils/themes";
import { getEdgeStyle, getFrameStyle } from "../utils/cosmetics";
import { PHASE_PALETTE, getPhaseColor } from "../utils/phaseColors";
import { getPattern } from "../utils/patterns";
import { getLevel } from "../utils/profile";
import SigilIcon from "./SigilIcon";
import GeometricPatternLayer from "./GeometricPatternLayer";
import {
  ATMOSPHERE_ITEMS,
  CONSUMABLE_ITEMS,
  EDGE_ITEMS,
  FRAME_ITEMS,
  RARITY_STYLES,
  SIGIL_ITEMS,
  SOUND_PACK_ITEMS,
  MUSIC_TRACK_ITEMS,
  THEME_ITEMS,
  TITLE_ITEMS,
  sortShopItems,
  type ShopItem,
  type ShopItemKind,
} from "../data/shopCatalog";
import {
  isSoundMuted,
  playSoundPackEvent,
  playSoundPackShowcase,
  setSoundMuted,
} from "../utils/soundFx";

// Music is loaded only when a preview actually plays.
let musicEnginePromise: Promise<typeof import("../utils/musicEngine")> | null =
  null;
const loadMusicEngine = () =>
  (musicEnginePromise ??= import("../utils/musicEngine"));

// Reuse one formatter instead of creating one per toLocaleString() call.
const NUMBER_FORMAT = new Intl.NumberFormat();

type ShopTab =
  | "themes"
  | "atmosphere"
  | "tree-styles"
  | "titles"
  | "sound-packs"
  | "music"
  | "consumables";

interface ShopModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: Profile;
  onBuyItem: (kind: ShopItemKind, id: string, cost: number) => void;
  onEquipItem: (kind: ShopItemKind, id: string) => void;
  onUseConsumable: (id: string) => void;
  rustyCount: number;
  embedded?: boolean;
  initialTab?: ShopTab;
}

const SORTED_THEMES = sortShopItems(THEME_ITEMS);
const DAYLIGHT_THEMES = SORTED_THEMES.filter(
  (item) => getThemeMode(getTheme(item.id)) === "light"
);
const DARK_THEMES = SORTED_THEMES.filter(
  (item) => getThemeMode(getTheme(item.id)) === "dark"
);
const THEME_MODE_FILTERS = [
  { id: "all", label: "All" },
  { id: "light", label: "Daylight" },
  { id: "dark", label: "Nightfall" },
] as const;
type ThemeModeFilter = (typeof THEME_MODE_FILTERS)[number]["id"];
const SORTED_ATMOSPHERE = sortShopItems(ATMOSPHERE_ITEMS);
const SORTED_FRAMES = sortShopItems(FRAME_ITEMS);
const SORTED_EDGES = sortShopItems(EDGE_ITEMS);
const SORTED_TITLES = sortShopItems(TITLE_ITEMS);
const SORTED_SIGILS = sortShopItems(SIGIL_ITEMS);
const SORTED_SOUND_PACKS = sortShopItems(SOUND_PACK_ITEMS);
const SORTED_MUSIC_TRACKS = sortShopItems(MUSIC_TRACK_ITEMS);
const SORTED_CONSUMABLES = sortShopItems(CONSUMABLE_ITEMS);

function ThemeSwatches({ themeId }: { themeId: string }) {
  const theme = getTheme(themeId);
  const [accent, success] = theme.swatches;

  return (
    <div className="mt-2 flex items-center gap-2">
      <span
        className="h-2.5 w-12 shrink-0 rounded-full border border-white/10"
        style={{ background: `linear-gradient(90deg, ${accent}, ${success})` }}
      />
      {[accent, success].map((color) => (
        <span
          key={color}
          title={color}
          className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/15"
          style={{ backgroundColor: color }}
        />
      ))}
      <span className="truncate font-mono text-[9px] text-rpg-text-dimmed">
        {accent} · {success}
      </span>
    </div>
  );
}

const TABS: { id: ShopTab; label: string; icon: ReactNode }[] = [
  { id: "themes", label: "Themes", icon: <Palette className="h-3.5 w-3.5" /> },
  {
    id: "atmosphere",
    label: "Atmosphere",
    icon: <Layers className="h-3.5 w-3.5" />,
  },
  {
    id: "tree-styles",
    label: "Tree Styles",
    icon: <Swords className="h-3.5 w-3.5" />,
  },
  {
    id: "titles",
    label: "Titles & Sigils",
    icon: <Crown className="h-3.5 w-3.5" />,
  },
  {
    id: "sound-packs",
    label: "Sound Packs",
    icon: <Music2 className="h-3.5 w-3.5" />,
  },
  {
    id: "music",
    label: "Music",
    icon: <AudioLines className="h-3.5 w-3.5" />,
  },
  {
    id: "consumables",
    label: "Consumables",
    icon: <Zap className="h-3.5 w-3.5" />,
  },
];

interface ShopItemCardProps {
  item: ShopItem;
  kind: ShopItemKind;
  owned: boolean;
  equipped: boolean;
  canAfford: boolean;
  previewing: boolean;
  canPreview: boolean;
  consumableCount?: number;
  canUse?: boolean;
  onPreview: (kind: ShopItemKind, id: string) => void;
  onBuy: (kind: ShopItemKind, id: string, cost: number) => void;
  onEquip: (kind: ShopItemKind, id: string) => void;
  onUse: (id: string) => void;
}

const ShopItemCard = memo(function ShopItemCard({
  item,
  kind,
  owned,
  equipped,
  canAfford,
  previewing,
  canPreview,
  consumableCount,
  canUse,
  onPreview,
  onBuy,
  onEquip,
  onUse,
}: ShopItemCardProps) {
  const rarity = RARITY_STYLES[item.rarity] ?? RARITY_STYLES.common;
  const isMythic = item.rarity === "mythic";

  return (
    <div
      className={`content-auto-card relative overflow-hidden rounded-2xl border p-4 transition ${rarity.card} ${rarity.glow} ${
        isMythic ? "" : "bg-rpg-panel/40"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h4 className="truncate text-sm font-bold text-rpg-text">
              {item.name}
            </h4>
            {equipped && (
              <span className="shrink-0 rounded border border-rpg-accent/40 bg-rpg-accent/10 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-rpg-accent">
                Equipped
              </span>
            )}
          </div>
          <p className="mt-1 text-[10px] leading-relaxed text-rpg-text-dimmed line-clamp-2">
            {item.description}
          </p>
        </div>
        <span
          className={`shrink-0 rounded border px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider ${rarity.badge}`}
        >
          {rarity.label}
        </span>
      </div>

      {kind === "theme" && <ThemeSwatches themeId={item.id} />}

      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1 text-[10px] font-bold text-rpg-accent">
          <Coins className="h-3 w-3" />
          {item.cost === 0 ? "Free" : NUMBER_FORMAT.format(item.cost)}
          {consumableCount !== undefined && consumableCount > 0 && (
            <span className="ml-1 rounded-full border border-rpg-border bg-rpg-panel/60 px-1.5 py-0.5 text-[8px] text-rpg-text-dimmed">
              ×{consumableCount}
            </span>
          )}
        </span>

        <div className="flex items-center gap-1">
          {canPreview && (
            <button
              onClick={() => onPreview(kind, item.id)}
              className={`px-2 py-1.5 rounded-lg border text-[9px] font-bold transition max-md:min-h-[44px] max-md:px-3 ${
                previewing
                  ? "border-rpg-accent/50 bg-rpg-accent/15 text-rpg-accent"
                  : "border-rpg-border bg-rpg-panel/50 text-rpg-text-dimmed hover:text-rpg-text"
              }`}
            >
              Preview
            </button>
          )}

          {kind === "consumable" && canUse && (
            <button
              onClick={() => onUse(item.id)}
              className="px-2.5 py-1.5 rounded-lg border border-rpg-success/40 bg-rpg-success/10 text-[9px] font-bold text-rpg-success hover:bg-rpg-success/20 transition max-md:min-h-[44px] max-md:px-3"
            >
              {item.id === "double-xp-elixir" ? "Activate" : "Use"}
            </button>
          )}

          {owned ? (
            <button
              onClick={() => onEquip(kind, item.id)}
              disabled={equipped}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rpg-border bg-rpg-panel/60 text-[9px] font-bold text-rpg-text hover:bg-rpg-panel-hover disabled:opacity-40 disabled:cursor-not-allowed transition max-md:min-h-[44px] max-md:px-3"
            >
              {equipped ? (
                <Check className="h-3 w-3" />
              ) : (
                <Crown className="h-3 w-3" />
              )}
              {equipped ? "In Use" : "Equip"}
            </button>
          ) : (
            <button
              onClick={() => onBuy(kind, item.id, item.cost)}
              disabled={!canAfford}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 text-[9px] font-bold text-rpg-accent hover:bg-rpg-accent/20 disabled:opacity-40 disabled:cursor-not-allowed transition max-md:min-h-[44px] max-md:px-3"
            >
              <Lock className="h-3 w-3" />
              Buy
            </button>
          )}
        </div>
      </div>
    </div>
  );
});

function SectionBanner({
  icon,
  title,
  subtitle,
  count,
  accent,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  count: number;
  accent: string;
}) {
  return (
    <div className="mb-3 flex items-center gap-3 rounded-xl border border-rpg-border bg-rpg-panel/40 px-3 py-2">
      <span className={`h-9 w-1 shrink-0 rounded-full ${accent}`} />
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-rpg-border bg-rpg-panel/70 text-rpg-accent">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h3 className="truncate text-[11px] font-bold uppercase tracking-wider text-rpg-text">
            {title}
          </h3>
          <span className="shrink-0 rounded-full border border-rpg-border bg-rpg-panel/70 px-1.5 py-0.5 text-[8px] font-bold text-rpg-text-dimmed">
            {count}
          </span>
        </div>
        <p className="truncate text-[9px] text-rpg-text-dimmed">{subtitle}</p>
      </div>
    </div>
  );
}

function MiniNode({
  frameId,
  label,
  phaseColor,
  compact = false,
  status = "Available",
}: {
  frameId: string;
  label: string;
  phaseColor: string;
  compact?: boolean;
  status?: "Completed" | "Available";
}) {
  const frame = getFrameStyle(frameId);
  const isClipped = Boolean(
    frame.surfaceClipPath && frame.perimeterPolygonPoints
  );
  const borderColor =
    status === "Completed"
      ? `color-mix(in srgb, var(--color-rpg-success) 72%, ${phaseColor})`
      : `color-mix(in srgb, var(--color-rpg-accent) 72%, ${phaseColor})`;

  return (
    <div
      className={`relative w-[108px] shrink-0 ${
        !isClipped ? frame.container : ""
      }`}
      style={{
        borderRadius: frame.style?.borderRadius ?? "0.75rem",
      }}
    >
      {isClipped && frame.perimeterPolygonPoints && (
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 z-20 h-full w-full"
        >
          <polygon
            points={frame.perimeterPolygonPoints}
            fill="none"
            stroke={borderColor}
            strokeWidth="2.2"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
      <div
        className={`relative px-2.5 py-2 text-left ${
          isClipped ? "border-0" : "border"
        }`}
        style={{
          borderRadius: frame.style?.borderRadius ?? "0.75rem",
          backgroundColor: "var(--color-rpg-panel)",
          backgroundImage: `linear-gradient(180deg, color-mix(in srgb, ${phaseColor} 18%, transparent) 0%, transparent 24px)`,
          ...(isClipped
            ? { clipPath: frame.surfaceClipPath }
            : { borderColor }),
        }}
      >
        {frame.doubleBorder && !isClipped && (
          <span
            aria-hidden="true"
            style={{
              borderRadius: "inherit",
              borderColor: `color-mix(in srgb, var(--accent-warm, var(--color-rpg-warning)) 55%, ${phaseColor})`,
            }}
            className="pointer-events-none absolute inset-[2px] border opacity-65"
          />
        )}
        {frame.runes && (
          <span
            aria-hidden="true"
            style={{ color: phaseColor }}
            className="pointer-events-none absolute right-1.5 top-0.5 text-[7px] opacity-75"
          >
            ᚱ
          </span>
        )}
        <div className="flex items-center gap-1">
          <span
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: phaseColor }}
          />
          <div className="min-w-0 flex-1 truncate text-[8.5px] font-bold text-rpg-text">
            {label}
          </div>
        </div>
        {!compact && (
          <div className="mt-1 space-y-0.5">
            <span className="block h-0.5 w-full rounded-full bg-rpg-border" />
            <span className="block h-0.5 w-2/3 rounded-full bg-rpg-border/70" />
          </div>
        )}
        <div className="mt-1 flex items-center justify-between text-[7px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
          <span>XP 100</span>
          <span
            style={{
              color:
                status === "Completed"
                  ? "var(--color-rpg-success)"
                  : "var(--color-rpg-accent)",
            }}
          >
            {status === "Completed" ? "Done" : "Open"}
          </span>
        </div>
      </div>
    </div>
  );
}

function MiniConnector({
  edgeId,
  phaseColor,
}: {
  edgeId: string;
  phaseColor: string;
}) {
  const cosmetic = getEdgeStyle(edgeId);
  const path =
    cosmetic.type === "smoothstep"
      ? "M 4 12 H 28 V 28 H 52"
      : "M 4 12 C 20 12, 36 28, 52 28";
  const flowClass = cosmetic.animated ? "conduit-dash-flow" : undefined;
  const energyClass = cosmetic.flowEnergy ? "conduit-energy-flow" : undefined;
  const blendedStroke = `color-mix(in srgb, ${phaseColor} 58%, var(--color-rpg-accent))`;

  return (
    <svg
      viewBox="0 0 56 40"
      className="h-10 w-14 shrink-0 overflow-visible"
      fill="none"
    >
      {cosmetic.twin ? (
        <>
          <path
            d={path}
            stroke={blendedStroke}
            strokeWidth={cosmetic.width}
            opacity={cosmetic.opacity}
            transform="translate(0 -2)"
          />
          <path
            d={path}
            stroke={blendedStroke}
            strokeWidth={cosmetic.width}
            opacity={cosmetic.opacity * 0.85}
            transform="translate(0 2)"
          />
          <path
            d={path}
            className={energyClass}
            stroke={phaseColor}
            strokeWidth="1.2"
            strokeDasharray="7 82"
            strokeLinecap="round"
          />
        </>
      ) : (
        <path
          d={path}
          className={flowClass}
          stroke={blendedStroke}
          strokeWidth={cosmetic.width}
          strokeDasharray={cosmetic.dash}
          opacity={cosmetic.opacity}
          strokeLinecap="round"
        />
      )}

      {cosmetic.endpointMarkers && (
        <>
          <rect x="2" y="10" width="4" height="4" rx="0.8" fill={blendedStroke} />
          <rect x="50" y="26" width="4" height="4" rx="0.8" fill={blendedStroke} />
        </>
      )}

      {cosmetic.shimmer && (
        <path
          d={path}
          className="conduit-beam-shimmer"
          stroke={phaseColor}
          strokeWidth="1.5"
          strokeDasharray="18 174"
          strokeLinecap="round"
        />
      )}

      {cosmetic.orbs && (
        <>
          <circle r="2" fill={phaseColor}>
            <animateMotion dur="2.4s" repeatCount="indefinite" path={path} />
          </circle>
          <circle r="1.3" fill="var(--color-rpg-success)">
            <animateMotion
              dur="2.4s"
              begin="-1.2s"
              repeatCount="indefinite"
              path={path}
            />
          </circle>
        </>
      )}

      {cosmetic.comet && (
        <g>
          <animateMotion
            dur="2.2s"
            repeatCount="indefinite"
            path={path}
            rotate="auto"
          />
          <line
            x1="-12"
            y1="0"
            x2="-2"
            y2="0"
            stroke={phaseColor}
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity="0.6"
          />
          <circle r="3.4" fill={phaseColor} opacity="0.22" />
          <circle r="1.8" fill={phaseColor} />
          <circle cx="-1.8" r="0.8" fill="var(--color-rpg-success)" />
        </g>
      )}
    </svg>
  );
}

function SoundPackIcon({
  id,
  className,
}: {
  id: string;
  className?: string;
}) {
  if (id === "classic-rpg") return <Swords className={className} />;
  if (id === "lofi-rhodes") return <Music2 className={className} />;
  if (id === "cyber-terminal") return <Terminal className={className} />;
  if (id === "bamboo-zen") return <Leaf className={className} />;
  if (id === "crystal-harp") return <Gem className={className} />;
  if (id === "cathedral-bell") return <Bell className={className} />;
  return <Sparkles className={className} />;
}

const SoundPackCard = memo(function SoundPackCard({
  item,
  owned,
  equipped,
  canAfford,
  onBuy,
  onEquip,
}: {
  item: ShopItem;
  owned: boolean;
  equipped: boolean;
  canAfford: boolean;
  onBuy: (kind: ShopItemKind, id: string, cost: number) => void;
  onEquip: (kind: ShopItemKind, id: string) => void;
}) {
  const [previewing, setPreviewing] = useState(false);
  const timerRef = useRef<number | null>(null);
  const rarity = RARITY_STYLES[item.rarity] ?? RARITY_STYLES.common;
  const isMythic = item.rarity === "mythic";

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    []
  );

  const showcase = () => {
    if (previewing) return;
    setPreviewing(true);
    playSoundPackShowcase(item.id);
    timerRef.current = window.setTimeout(() => setPreviewing(false), 1500);
  };

  return (
    <div
      className={`content-auto-card relative overflow-hidden rounded-2xl border p-3 transition ${
        rarity.card
      } ${rarity.glow} ${
        isMythic ? "mythic-card" : "bg-rpg-panel/40"
      }`}
    >
      <div className="flex items-start gap-2">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent">
          <SoundPackIcon id={item.id} className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h4 className="truncate text-sm font-bold text-rpg-text">
              {item.name}
            </h4>
            {equipped && (
              <span className="shrink-0 rounded border border-rpg-accent/40 bg-rpg-accent/10 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-rpg-accent">
                Equipped
              </span>
            )}
            {owned && !equipped && (
              <span className="shrink-0 rounded border border-rpg-success/40 bg-rpg-success/10 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-rpg-success">
                Owned
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[10px] leading-relaxed text-rpg-text-dimmed line-clamp-2">
            {item.description}
          </p>
        </div>
        <span
          className={`shrink-0 rounded border px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider ${rarity.badge}`}
        >
          {rarity.label}
        </span>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1">
        <button
          onClick={showcase}
          className="flex min-h-[30px] items-center gap-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 px-2 text-[9px] font-bold text-rpg-accent transition hover:bg-rpg-accent/20"
        >
          {previewing ? (
            <span className="sound-eq flex h-3 items-end gap-0.5">
              <span />
              <span />
              <span />
            </span>
          ) : (
            <Play className="h-3 w-3" />
          )}
          Preview
        </button>
        {(
          [
            ["tap", "Tap"],
            ["complete", "Done"],
            ["levelUp", "Level Up"],
          ] as const
        ).map(([event, label]) => (
          <button
            key={event}
            onClick={() => playSoundPackEvent(item.id, event)}
            className="rounded-md border border-rpg-border bg-rpg-panel/50 px-1.5 py-1 text-[8px] font-bold text-rpg-text-dimmed transition hover:text-rpg-text"
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1 text-[10px] font-bold text-rpg-accent">
          <Coins className="h-3 w-3" />
          {item.cost === 0 ? "Free" : NUMBER_FORMAT.format(item.cost)}
        </span>
        {owned ? (
          <button
            onClick={() => onEquip("sound-pack", item.id)}
            disabled={equipped}
            className="flex items-center gap-1 rounded-lg border border-rpg-border bg-rpg-panel/60 px-2.5 py-1.5 text-[9px] font-bold text-rpg-text transition hover:bg-rpg-panel-hover disabled:cursor-not-allowed disabled:opacity-40"
          >
            {equipped ? <Check className="h-3 w-3" /> : <Music2 className="h-3 w-3" />}
            {equipped ? "In Use" : "Equip"}
          </button>
        ) : (
          <button
            onClick={() => {
              onBuy("sound-pack", item.id, item.cost);
              playSoundPackEvent(item.id, "levelUp");
            }}
            disabled={!canAfford}
            className="flex items-center gap-1 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 px-2.5 py-1.5 text-[9px] font-bold text-rpg-accent transition hover:bg-rpg-accent/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Lock className="h-3 w-3" />
            Buy
          </button>
        )}
      </div>
    </div>
  );
});

const MusicTrackCard = memo(function MusicTrackCard({
  item,
  owned,
  equipped,
  canAfford,
  previewing,
  onTogglePreview,
  onStopPreview,
  onBuy,
  onEquip,
}: {
  item: ShopItem;
  owned: boolean;
  equipped: boolean;
  canAfford: boolean;
  previewing: boolean;
  onTogglePreview: (id: string) => void;
  onStopPreview: () => void;
  onBuy: (kind: ShopItemKind, id: string, cost: number) => void;
  onEquip: (kind: ShopItemKind, id: string) => void;
}) {
  const rarity = RARITY_STYLES[item.rarity] ?? RARITY_STYLES.common;

  return (
    <div
      className={`content-auto-card relative overflow-hidden rounded-2xl border p-3 transition ${rarity.card} ${rarity.glow} bg-rpg-panel/40`}
    >
      <div className="flex items-start gap-2">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent">
          <Music2 className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h4 className="truncate text-sm font-bold text-rpg-text">
              {item.name}
            </h4>
            {equipped && (
              <span className="shrink-0 rounded border border-rpg-accent/40 bg-rpg-accent/10 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-rpg-accent">
                Equipped
              </span>
            )}
            {owned && !equipped && (
              <span className="shrink-0 rounded border border-rpg-success/40 bg-rpg-success/10 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-rpg-success">
                Owned
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[10px] leading-relaxed text-rpg-text-dimmed line-clamp-2">
            {item.description}
          </p>
        </div>
        <span
          className={`shrink-0 rounded border px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider ${rarity.badge}`}
        >
          {rarity.label}
        </span>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1">
        <button
          onClick={() => onTogglePreview(item.id)}
          className="flex min-h-[30px] items-center gap-1.5 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 px-2 text-[9px] font-bold text-rpg-accent transition hover:bg-rpg-accent/20"
        >
          {previewing ? (
            <Pause className="h-3 w-3" />
          ) : (
            <Play className="h-3 w-3" />
          )}
          {previewing ? "Stop Preview" : "Preview"}
        </button>
        {previewing && (
          <span className="sound-eq flex h-3 items-end gap-0.5 text-rpg-accent">
            <span />
            <span />
            <span />
          </span>
        )}
      </div>

      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1 text-[10px] font-bold text-rpg-accent">
          <Coins className="h-3 w-3" />
          {item.cost === 0 ? "Free" : NUMBER_FORMAT.format(item.cost)}
        </span>
        {owned ? (
          <button
            onClick={() => {
              onStopPreview();
              onEquip("music-track", item.id);
            }}
            disabled={equipped}
            className="flex items-center gap-1 rounded-lg border border-rpg-border bg-rpg-panel/60 px-2.5 py-1.5 text-[9px] font-bold text-rpg-text transition hover:bg-rpg-panel-hover disabled:cursor-not-allowed disabled:opacity-40"
          >
            {equipped ? (
              <Check className="h-3 w-3" />
            ) : (
              <Music2 className="h-3 w-3" />
            )}
            {equipped ? "In Use" : "Equip & Play"}
          </button>
        ) : (
          <button
            onClick={() => {
              onStopPreview();
              onBuy("music-track", item.id, item.cost);
            }}
            disabled={!canAfford}
            className="flex items-center gap-1 rounded-lg border border-rpg-accent/40 bg-rpg-accent/10 px-2.5 py-1.5 text-[9px] font-bold text-rpg-accent transition hover:bg-rpg-accent/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Lock className="h-3 w-3" />
            Buy
          </button>
        )}
      </div>
    </div>
  );
});

export default function ShopModal({
  isOpen,
  onClose,
  profile,
  onBuyItem,
  onEquipItem,
  onUseConsumable,
  rustyCount,
  embedded = false,
  initialTab = "themes",
}: ShopModalProps) {
  const [activeTab, setActiveTab] = useState<ShopTab>(initialTab);
  const [sfxMuted, setSfxMuted] = useState(isSoundMuted);
  const [previewThemeId, setPreviewThemeId] = useState<string | null>(null);
  const [previewPatternId, setPreviewPatternId] = useState<string | null>(null);
  const [previewFrameId, setPreviewFrameId] = useState<string | null>(null);
  const [previewEdgeId, setPreviewEdgeId] = useState<string | null>(null);
  const [previewTitleId, setPreviewTitleId] = useState<string | null>(null);
  const [previewSigilId, setPreviewSigilId] = useState<string | null>(null);
  const [previewPhaseIdx, setPreviewPhaseIdx] = useState(0);
  const [previewCompact, setPreviewCompact] = useState(false);
  const [themeModeFilter, setThemeModeFilter] =
    useState<ThemeModeFilter>("all");
  const [previewingMusicId, setPreviewingMusicId] = useState<string | null>(
    null
  );
  const previewingMusicRef = useRef<string | null>(null);
  const musicPreviewTimer = useRef<number | null>(null);
  const musicPreviewPrevious = useRef<{
    track: string | null;
    wasPlaying: boolean;
  }>({ track: null, wasPlaying: false });

  // One preview at a time: starting another stops the first, so previews can
  // never stack or keep playing after their timer ends.
  const stopMusicPreview = useCallback((restore = true) => {
    if (previewingMusicRef.current === null) return;
    previewingMusicRef.current = null;
    setPreviewingMusicId(null);
    if (musicPreviewTimer.current !== null) {
      window.clearTimeout(musicPreviewTimer.current);
      musicPreviewTimer.current = null;
    }
    const previous = musicPreviewPrevious.current;
    musicPreviewPrevious.current = { track: null, wasPlaying: false };
    void loadMusicEngine().then((engine) => {
      if (restore && previous.wasPlaying && previous.track) {
        engine.startMusic(previous.track, 0.45);
      } else {
        engine.stopMusic();
      }
    });
  }, []);

  const toggleMusicPreview = useCallback(
    (id: string) => {
      if (previewingMusicRef.current === id) {
        stopMusicPreview();
        return;
      }
      if (previewingMusicRef.current !== null) stopMusicPreview(false);
      previewingMusicRef.current = id;
      setPreviewingMusicId(id);
      void loadMusicEngine().then((engine) => {
        musicPreviewPrevious.current = {
          track: engine.getActiveMusicTrack(),
          wasPlaying: engine.isMusicPlaying(),
        };
        engine.startMusic(id, 0.55);
      });
      musicPreviewTimer.current = window.setTimeout(
        () => stopMusicPreview(),
        12000
      );
    },
    [stopMusicPreview]
  );

  useEffect(() => {
    if (!isOpen) stopMusicPreview();
  }, [isOpen, stopMusicPreview]);

  // Warm the music engine while the user is browsing, so the first preview
  // does not have to wait on a dynamic import.
  useEffect(() => {
    if (activeTab !== "music") return;
    const handle = window.setTimeout(() => {
      void loadMusicEngine();
    }, 400);
    return () => window.clearTimeout(handle);
  }, [activeTab]);

  const framesRef = useRef<HTMLDivElement>(null);
  const edgesRef = useRef<HTMLDivElement>(null);

  const resetPreview = useCallback(() => {
    setPreviewThemeId(null);
    setPreviewPatternId(null);
    setPreviewFrameId(null);
    setPreviewEdgeId(null);
    setPreviewTitleId(null);
    setPreviewSigilId(null);
  }, []);

  const handlePreview = useCallback((kind: ShopItemKind, id: string) => {
    if (kind === "theme") setPreviewThemeId(id);
    else if (kind === "pattern") setPreviewPatternId(id);
    else if (kind === "frame") setPreviewFrameId(id);
    else if (kind === "edge") setPreviewEdgeId(id);
    else if (kind === "title") setPreviewTitleId(id);
    else if (kind === "sigil") setPreviewSigilId(id);
  }, []);

  if (!isOpen) return null;

  const closeShop = () => {
    stopMusicPreview();
    resetPreview();
    onClose();
  };

  const scrollTo = (target: RefObject<HTMLDivElement | null>) => {
    target.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const spendableXp = profile.spendableXp ?? 0;
  const previewTheme = getTheme(previewThemeId ?? profile.activeTheme);
  const previewPattern = getPattern(previewPatternId ?? profile.activePattern);
  const previewFrame = getFrameStyle(previewFrameId ?? profile.equippedFrame);
  const previewTitle =
    TITLE_ITEMS.find((item) => item.id === (previewTitleId ?? profile.equippedTitle))
      ?.name ?? "Novice";
  const previewSigil = previewSigilId ?? profile.equippedSigil;

  const previewingUnequipped =
    (previewThemeId !== null && previewThemeId !== profile.activeTheme) ||
    (previewPatternId !== null && previewPatternId !== profile.activePattern) ||
    (previewFrameId !== null && previewFrameId !== profile.equippedFrame) ||
    (previewEdgeId !== null && previewEdgeId !== profile.equippedEdge) ||
    (previewTitleId !== null && previewTitleId !== profile.equippedTitle) ||
    (previewSigilId !== null && previewSigilId !== profile.equippedSigil);

  const ownedAndEquipped = (
    kind: ShopItemKind,
    id: string
  ): { owned: boolean; equipped: boolean } => {
    if (kind === "theme") {
      return {
        owned: (profile.unlockedThemes ?? []).includes(id),
        equipped: profile.activeTheme === id,
      };
    }
    if (kind === "pattern") {
      return {
        owned: (profile.unlockedPatterns ?? []).includes(id),
        equipped: profile.activePattern === id,
      };
    }
    if (kind === "frame") {
      return {
        owned: (profile.ownedFrames ?? ["classic"]).includes(id),
        equipped: profile.equippedFrame === id,
      };
    }
    if (kind === "edge") {
      return {
        owned: (profile.ownedEdges ?? ["dashed-pulse"]).includes(id),
        equipped: profile.equippedEdge === id,
      };
    }
    if (kind === "title") {
      return {
        owned: (profile.ownedTitles ?? ["novice"]).includes(id),
        equipped: profile.equippedTitle === id,
      };
    }
    if (kind === "sigil") {
      return {
        owned: (profile.ownedSigils ?? ["sapling"]).includes(id),
        equipped: profile.equippedSigil === id,
      };
    }
    if (kind === "sound-pack") {
      return {
        owned: (profile.ownedSoundPacks ?? ["classic-rpg"]).includes(id),
        equipped: (profile.equippedSoundPack ?? "classic-rpg") === id,
      };
    }
    if (kind === "music-track") {
      return {
        owned: (profile.ownedMusicTracks ?? ["midnight-lofi"]).includes(id),
        equipped: (profile.equippedMusicTrack ?? "midnight-lofi") === id,
      };
    }
    return { owned: false, equipped: false };
  };

  const isPreviewing = (kind: ShopItemKind, id: string): boolean => {
    if (kind === "theme") return previewThemeId === id;
    if (kind === "pattern") return previewPatternId === id;
    if (kind === "frame") return previewFrameId === id;
    if (kind === "edge") return previewEdgeId === id;
    if (kind === "title") return previewTitleId === id;
    if (kind === "sigil") return previewSigilId === id;
    return false;
  };

  const canPreview = (kind: ShopItemKind): boolean =>
    kind === "theme" ||
    kind === "pattern" ||
    kind === "frame" ||
    kind === "edge" ||
    kind === "title" ||
    kind === "sigil";

  const renderCards = (
    items: ShopItem[],
    kind: ShopItemKind,
    counts?: Map<string, { consumableCount?: number; canUse?: boolean }>
  ) =>
    items.map((item) => {
      const { owned, equipped } = ownedAndEquipped(kind, item.id);
      const extra = counts?.get(item.id);
      return (
        <ShopItemCard
          key={`${kind}-${item.id}`}
          item={item}
          kind={kind}
          owned={owned}
          equipped={equipped}
          canAfford={spendableXp >= item.cost}
          previewing={isPreviewing(kind, item.id)}
          canPreview={canPreview(kind)}
          consumableCount={extra?.consumableCount}
          canUse={extra?.canUse}
          onPreview={handlePreview}
          onBuy={onBuyItem}
          onEquip={onEquipItem}
          onUse={onUseConsumable}
        />
      );
    });

  const themePreview = (
    <div className="flex items-center gap-3 rounded-xl border border-rpg-border bg-rpg-panel/50 p-3">
      <div
        className="relative w-[190px] shrink-0 rounded-2xl border p-3 max-md:hidden"
        style={{
          ...(previewTheme.variables as CSSProperties),
          borderColor: "var(--color-rpg-accent)",
          background: "var(--color-rpg-panel)",
          boxShadow: "0 0 22px var(--color-rpg-accent-glow)",
        }}
      >
        <div className="text-[11px] font-bold text-rpg-text">
          Sample Skill Node
        </div>
        <div className="mt-1 text-[9px] text-rpg-text-dimmed">
          Live theme preview
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full border border-rpg-border bg-rpg-bg">
          <div
            className="h-full w-2/3 rounded-full"
            style={{
              background:
                "linear-gradient(90deg, var(--color-rpg-accent), var(--color-rpg-success))",
            }}
          />
        </div>
        <div className="mt-2 flex gap-1">
          <span className="h-2 flex-1 rounded-full bg-rpg-accent" />
          <span className="h-2 flex-1 rounded-full bg-rpg-success" />
        </div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
          Previewing
        </div>
        <div className="truncate text-[11px] font-bold text-rpg-text">
          {previewTheme.name}
        </div>
        <div className="mt-2 flex items-center gap-2">
          <span
            className="h-2.5 flex-1 rounded-full border border-rpg-border"
            style={{
              background: `linear-gradient(90deg, ${previewTheme.swatches[0]}, ${previewTheme.swatches[1]})`,
            }}
          />
          {previewTheme.swatches.map((color) => (
            <span
              key={color}
              title={color}
              className="h-2.5 w-2.5 shrink-0 rounded-full border border-rpg-border"
              style={{ backgroundColor: color }}
            />
          ))}
        </div>
        <div className="mt-1 truncate font-mono text-[9px] text-rpg-text-dimmed">
          {previewTheme.swatches[0]} · {previewTheme.swatches[1]}
        </div>
      </div>
    </div>
  );

  const atmospherePreview = (
    <div
      className="relative h-20 overflow-hidden rounded-xl border border-rpg-border bg-rpg-bg"
      style={previewTheme.variables as CSSProperties}
    >
      {Array.from({ length: 14 }).map((_, index) => (
        <span
          key={index}
          className="atmos-dot"
          style={{
            left: `${8 + ((index * 37) % 84)}%`,
            top: `${20 + ((index * 23) % 60)}%`,
            width: `${3 + (index % 4)}px`,
            height: `${3 + (index % 4)}px`,
            backgroundColor:
              index % 2 === 0
                ? "var(--color-rpg-accent)"
                : "var(--color-rpg-success)",
            animationDelay: `${(index % 7) * 0.4}s`,
            animationDuration: `${3.5 + (index % 5) * 0.6}s`,
          }}
        />
      ))}
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-rpg-bg to-transparent p-2">
        <span className="truncate text-[10px] font-bold text-rpg-text">
          {previewPattern.name}
        </span>
        <span className="shrink-0 text-[9px] uppercase tracking-wider text-rpg-text-dimmed">
          Atmosphere
        </span>
      </div>
    </div>
  );

  const previewPhaseSwatches = PHASE_PALETTE.slice(0, 4);
  const activePreviewPhase =
    previewPhaseSwatches[previewPhaseIdx % previewPhaseSwatches.length] ??
    PHASE_PALETTE[0];
  const previewPhaseColor = getPhaseColor(activePreviewPhase.id);

  const treeStylePreview = (
    <div
      className="rounded-xl border border-rpg-border bg-rpg-bg/70 p-3"
      style={previewTheme.variables as CSSProperties}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[9px]">
        <div className="flex items-center gap-1.5">
          <span className="font-bold uppercase tracking-wider text-rpg-text-dimmed">
            Phase Tint:
          </span>
          {previewPhaseSwatches.map((swatch, idx) => {
            const swatchColor = getPhaseColor(swatch.id);
            const selected = idx === previewPhaseIdx;
            return (
              <button
                key={swatch.id}
                type="button"
                onClick={() => setPreviewPhaseIdx(idx)}
                title={`Preview with ${swatch.label} phase tint`}
                className={`h-4 w-4 rounded-full border transition ${
                  selected ? "scale-110 ring-2 ring-rpg-accent" : "opacity-75"
                }`}
                style={{
                  backgroundColor: swatchColor,
                  borderColor: "var(--color-rpg-panel)",
                }}
              />
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => setPreviewCompact((c) => !c)}
          className="rounded-md border border-rpg-border bg-rpg-panel px-2 py-0.5 font-bold text-rpg-text-dimmed transition hover:border-rpg-accent/40 hover:text-rpg-text"
        >
          {previewCompact ? "Compact Nodes" : "Full Cards"}
        </button>
      </div>
      <div className="flex items-center justify-center gap-2 py-1">
        <MiniNode
          frameId={previewFrameId ?? profile.equippedFrame}
          label="Core Concept"
          phaseColor={previewPhaseColor}
          compact={previewCompact}
          status="Completed"
        />
        <MiniConnector
          edgeId={previewEdgeId ?? profile.equippedEdge}
          phaseColor={previewPhaseColor}
        />
        <MiniNode
          frameId={previewFrameId ?? profile.equippedFrame}
          label="Target Skill"
          phaseColor={previewPhaseColor}
          compact={previewCompact}
          status="Available"
        />
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[9px]">
        <span className="truncate font-bold text-rpg-text">
          {FRAME_ITEMS.find(
            (item) => item.id === (previewFrameId ?? profile.equippedFrame)
          )?.name ?? "Classic"}
          <span className="ml-1 font-normal text-rpg-text-dimmed">
            · {previewFrame.shapeLabel}
          </span>
        </span>
        <span className="truncate text-rpg-text-dimmed">
          {EDGE_ITEMS.find(
            (item) => item.id === (previewEdgeId ?? profile.equippedEdge)
          )?.name ??
            ((previewEdgeId ?? profile.equippedEdge) === "solid-beam"
              ? "Comet Trail"
              : "Dashed Pulse")}
        </span>
      </div>
    </div>
  );

  const titlePreview = (
    <div className="flex items-center gap-3 rounded-xl border border-rpg-border bg-rpg-panel/50 p-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent">
        <SigilIcon id={previewSigil} className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
          Previewing
        </div>
        <div className="truncate text-[11px] font-bold text-rpg-text">
          Lv. {getLevel(profile.lifetimeXp)} · {previewTitle}
        </div>
      </div>
      <span className="shrink-0 rounded-full border border-rpg-border bg-rpg-panel/60 px-2 py-0.5 text-[9px] text-rpg-text-dimmed">
        {SIGIL_ITEMS.find((item) => item.id === previewSigil)?.name ?? "Sapling"}
      </span>
    </div>
  );

  const previewStage =
    activeTab === "themes"
      ? themePreview
      : activeTab === "atmosphere"
        ? atmospherePreview
        : activeTab === "tree-styles"
          ? treeStylePreview
          : activeTab === "titles"
            ? titlePreview
            : null;

  const consumableCounts = new Map<
    string,
    { consumableCount?: number; canUse?: boolean }
  >();
  for (const item of CONSUMABLE_ITEMS) {
    const count =
      item.id === "double-xp-elixir"
        ? (profile.consumables?.doubleXpElixirs ?? 0)
        : item.id === "grand-whetstone"
          ? (profile.consumables?.grandWhetstones ?? 0)
          : item.id === "streak-shield"
            ? (profile.streakShields ?? 0)
            : undefined;
    const canUse =
      (item.id === "double-xp-elixir" &&
        (profile.consumables?.doubleXpElixirs ?? 0) > 0) ||
      (item.id === "grand-whetstone" &&
        (profile.consumables?.grandWhetstones ?? 0) > 0 &&
        rustyCount > 0);
    consumableCounts.set(item.id, { consumableCount: count, canUse });
  }

  const card = (
      <div className={embedded ? "mobile-readable mobile-touch sheet-scroll flex h-full min-h-0 w-full flex-col overflow-hidden bg-rpg-panel" : "mobile-readable mobile-touch sheet-scroll relative flex h-[84vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl max-md:h-[100dvh] max-md:max-w-none max-md:rounded-none max-md:border-0"}>
        <div className="relative isolate flex shrink-0 items-center justify-between gap-3 overflow-hidden border-b border-rpg-border px-4 py-3 sm:px-6">
          <GeometricPatternLayer
            variant="low-poly-facets"
            intensity="subtle"
            scale={1.2}
            className="geo-strong -z-10 max-md:hidden"
          />
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent">
              <Store className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold text-rpg-text">
                The LoreTree Forge
              </h2>
              <p className="truncate text-[10px] text-rpg-text-dimmed">
                Cosmetics, titles, and consumables
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="flex items-center gap-1.5 rounded-full border border-rpg-accent/40 bg-rpg-accent/10 px-3 py-1.5 text-[11px] font-bold text-rpg-accent">
              <Gem className="h-3.5 w-3.5" />
              {NUMBER_FORMAT.format(spendableXp)}
            </span>
            {!embedded && (
              <button
                onClick={closeShop}
                aria-label="Close shop"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-rpg-border px-4 py-2 sm:px-6">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => startTransition(() => setActiveTab(tab.id))}
              className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-[10px] font-bold transition ${
                activeTab === tab.id
                  ? "bg-rpg-accent/15 text-rpg-accent"
                  : "text-rpg-text-dimmed hover:bg-rpg-panel-hover hover:text-rpg-text"
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        {previewStage && (
          <div className="shrink-0 border-b border-rpg-border bg-rpg-panel/70 px-4 py-3 sm:px-6">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                Live Preview
              </span>
              {previewingUnequipped && (
                <button
                  onClick={resetPreview}
                  className="flex items-center gap-1 rounded-lg border border-rpg-border bg-rpg-panel/60 px-2 py-1 text-[9px] font-bold text-rpg-text-dimmed transition hover:border-rpg-accent/40 hover:text-rpg-text"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset Preview
                </button>
              )}
            </div>
            {previewStage}
          </div>
        )}

        <div className="forge-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">
          {activeTab === "themes" && (
            <div className="space-y-5">
              <div className="sticky top-0 z-20 -mx-4 flex flex-wrap items-center gap-1.5 border-b border-rpg-border bg-rpg-panel px-4 py-2 shadow-[0_10px_20px_-10px_rgba(0,0,0,0.45)] sm:-mx-5 sm:px-5">
                {THEME_MODE_FILTERS.map((option) => {
                  const count =
                    option.id === "light"
                      ? DAYLIGHT_THEMES.length
                      : option.id === "dark"
                        ? DARK_THEMES.length
                        : DAYLIGHT_THEMES.length + DARK_THEMES.length;
                  const active = themeModeFilter === option.id;
                  return (
                    <button
                      key={option.id}
                      onClick={() =>
                        startTransition(() => setThemeModeFilter(option.id))
                      }
                      className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[9px] font-bold uppercase tracking-wider transition ${
                        active
                          ? "border-rpg-accent bg-rpg-accent text-rpg-bg shadow-sm"
                          : "border-rpg-border bg-rpg-panel text-rpg-text-dimmed hover:border-rpg-border-hover hover:text-rpg-text"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          option.id === "light"
                            ? "bg-amber-400"
                            : option.id === "dark"
                              ? "bg-indigo-400"
                              : "bg-gradient-to-r from-amber-400 to-indigo-400"
                        }`}
                      />
                      {option.label}
                      <span className="opacity-70">{count}</span>
                    </button>
                  );
                })}
              </div>
              {(themeModeFilter === "all" || themeModeFilter === "light") && (
                <div>
                  <div className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                    <Sun className="h-3.5 w-3.5 text-rpg-accent" />
                    Crafted Daylight
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {renderCards(DAYLIGHT_THEMES, "theme")}
                  </div>
                </div>
              )}
              {(themeModeFilter === "all" || themeModeFilter === "dark") && (
                <div>
                  <div className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
                    <Moon className="h-3.5 w-3.5 text-rpg-accent" />
                    Nightfall Collection
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {renderCards(DARK_THEMES, "theme")}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === "atmosphere" && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {renderCards(SORTED_ATMOSPHERE, "pattern")}
            </div>
          )}

          {activeTab === "tree-styles" && (
            <div>
              <div className="mb-4 flex flex-wrap gap-2">
                <button
                  onClick={() => scrollTo(framesRef)}
                  className="flex items-center gap-1.5 rounded-full border border-rpg-accent/40 bg-rpg-accent/10 px-3 py-1.5 text-[10px] font-bold text-rpg-accent transition hover:bg-rpg-accent/20"
                >
                  <Frame className="h-3.5 w-3.5" />
                  Node Frames
                </button>
                <button
                  onClick={() => scrollTo(edgesRef)}
                  className="flex items-center gap-1.5 rounded-full border border-rpg-success/40 bg-rpg-success/10 px-3 py-1.5 text-[10px] font-bold text-rpg-success transition hover:bg-rpg-success/20"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  Connector Animations
                </button>
              </div>

              <div ref={framesRef} className="scroll-mt-2">
                <SectionBanner
                  icon={<Frame className="h-4 w-4" />}
                  title="Node Frames"
                  subtitle="Card borders and silhouette geometry"
                  count={SORTED_FRAMES.length}
                  accent="bg-rpg-accent"
                />
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {renderCards(SORTED_FRAMES, "frame")}
                </div>
              </div>

              <div className="my-5 h-px bg-rpg-border" />

              <div ref={edgesRef} className="scroll-mt-2">
                <SectionBanner
                  icon={<Link2 className="h-4 w-4" />}
                  title="Connector Animations"
                  subtitle="Animated skill path lines between nodes"
                  count={SORTED_EDGES.length}
                  accent="bg-rpg-success"
                />
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {renderCards(SORTED_EDGES, "edge")}
                </div>
              </div>
            </div>
          )}

          {activeTab === "titles" && (
            <div className="space-y-5">
              <div>
                <SectionBanner
                  icon={<Crown className="h-4 w-4" />}
                  title="Titles"
                  subtitle="Names that follow your level in the top bar"
                  count={SORTED_TITLES.length}
                  accent="bg-rpg-warning"
                />
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {renderCards(SORTED_TITLES, "title")}
                </div>
              </div>
              <div className="h-px bg-rpg-border" />
              <div>
                <SectionBanner
                  icon={<Gem className="h-4 w-4" />}
                  title="Avatar Sigils"
                  subtitle="Emblems shown beside your title"
                  count={SORTED_SIGILS.length}
                  accent="bg-rpg-accent"
                />
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {renderCards(SORTED_SIGILS, "sigil")}
                </div>
              </div>
            </div>
          )}

          {activeTab === "sound-packs" && (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rpg-border bg-rpg-panel/50 px-3 py-2">
                <div className="flex items-center gap-2 text-[10px] text-rpg-text-dimmed">
                  <AudioLines className="h-3.5 w-3.5 text-rpg-accent" />
                  Audition each pack before unlocking it.
                  {sfxMuted && (
                    <span className="text-rpg-warning">
                      SFX are muted right now.
                    </span>
                  )}
                </div>
                {sfxMuted && (
                  <button
                    onClick={() => {
                      setSoundMuted(false);
                      setSfxMuted(false);
                    }}
                    className="flex items-center gap-1 rounded-md border border-rpg-success/40 bg-rpg-success/10 px-2 py-1 text-[9px] font-bold text-rpg-success"
                  >
                    <Volume2 className="h-3 w-3" />
                    Unmute
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {SORTED_SOUND_PACKS.map((item) => {
                  const { owned, equipped } = ownedAndEquipped(
                    "sound-pack",
                    item.id
                  );
                  return (
                    <SoundPackCard
                      key={item.id}
                      item={item}
                      owned={owned}
                      equipped={equipped}
                      canAfford={spendableXp >= item.cost}
                      onBuy={onBuyItem}
                      onEquip={onEquipItem}
                    />
                  );
                })}
              </div>
            </>
          )}

          {activeTab === "music" && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {SORTED_MUSIC_TRACKS.map((item) => {
                const { owned, equipped } = ownedAndEquipped(
                  "music-track",
                  item.id
                );
                return (
                  <MusicTrackCard
                    key={item.id}
                    item={item}
                    owned={owned}
                    equipped={equipped}
                    canAfford={spendableXp >= item.cost}
                    previewing={previewingMusicId === item.id}
                    onTogglePreview={toggleMusicPreview}
                    onStopPreview={stopMusicPreview}
                    onBuy={onBuyItem}
                    onEquip={onEquipItem}
                  />
                );
              })}
            </div>
          )}

          {activeTab === "consumables" && (
            <>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {renderCards(
                  SORTED_CONSUMABLES,
                  "consumable",
                  consumableCounts
                )}
              </div>
              {rustyCount === 0 && (
                <p className="mt-3 text-[10px] text-rpg-text-dimmed">
                  Grand Whetstone can only be used when the active tree has rusty
                  nodes.
                </p>
              )}
            </>
          )}
        </div>
      </div>
  );

  if (embedded) return card;

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-rpg-bg/75 p-4 backdrop-blur-sm max-md:p-0 max-md:backdrop-blur-none">
      <div className="absolute inset-0" onClick={closeShop} />
      {card}
    </div>,
    document.body
  );
}
