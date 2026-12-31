import { memo } from "react";
import {
  LAYOUT_MODE_OPTIONS,
  type LayoutMode,
} from "../utils/layout";
import type { CardDensityMode } from "../utils/visualPrefs";

interface VisualLayoutPickerProps {
  activeMode: LayoutMode;
  cardDensity: CardDensityMode;
  onSelectLayout: (mode: LayoutMode) => void;
  onChangeCardDensity: (density: CardDensityMode) => void;
  mobile?: boolean;
}

function LayoutMiniDiagram({ mode }: { mode: LayoutMode }) {
  switch (mode) {
    case "phase-grid":
      return (
        <svg viewBox="0 0 28 20" className="h-5 w-7 shrink-0" fill="none">
          <rect
            x="1.5"
            y="1.5"
            width="11"
            height="7.5"
            rx="1.5"
            stroke="currentColor"
            strokeWidth="1.1"
            strokeDasharray="2 1"
          />
          <rect
            x="15.5"
            y="1.5"
            width="11"
            height="7.5"
            rx="1.5"
            stroke="currentColor"
            strokeWidth="1.1"
            strokeDasharray="2 1"
          />
          <rect
            x="1.5"
            y="11"
            width="11"
            height="7.5"
            rx="1.5"
            stroke="currentColor"
            strokeWidth="1.1"
            strokeDasharray="2 1"
          />
          <rect
            x="15.5"
            y="11"
            width="11"
            height="7.5"
            rx="1.5"
            stroke="currentColor"
            strokeWidth="1.1"
            strokeDasharray="2 1"
          />
          <circle cx="5" cy="5.2" r="1.1" fill="currentColor" />
          <circle cx="9" cy="5.2" r="1.1" fill="currentColor" />
          <circle cx="19" cy="5.2" r="1.1" fill="currentColor" />
          <circle cx="23" cy="5.2" r="1.1" fill="currentColor" />
          <circle cx="7" cy="14.7" r="1.1" fill="currentColor" />
          <circle cx="21" cy="14.7" r="1.1" fill="currentColor" />
        </svg>
      );
    case "vertical":
      return (
        <svg viewBox="0 0 28 20" className="h-5 w-7 shrink-0" fill="none">
          <path
            d="M14 4 L7 10 M14 4 L21 10 M7 10 L4 16 M7 10 L11 16 M21 10 L21 16"
            stroke="currentColor"
            strokeWidth="1.15"
            opacity="0.7"
          />
          <rect x="11.5" y="1.5" width="5" height="3.2" rx="1" fill="currentColor" />
          <rect x="4.5" y="8.5" width="5" height="3.2" rx="1" fill="currentColor" />
          <rect x="18.5" y="8.5" width="5" height="3.2" rx="1" fill="currentColor" />
          <rect x="1.5" y="15" width="4.5" height="3" rx="0.8" fill="currentColor" />
          <rect x="9" y="15" width="4.5" height="3" rx="0.8" fill="currentColor" />
          <rect x="18.5" y="15" width="5" height="3" rx="0.8" fill="currentColor" />
        </svg>
      );
    case "horizontal":
      return (
        <svg viewBox="0 0 28 20" className="h-5 w-7 shrink-0" fill="none">
          <path
            d="M5 10 L13 5 M5 10 L13 15 M15 5 L23 4 M15 5 L23 10 M15 15 L23 16"
            stroke="currentColor"
            strokeWidth="1.15"
            opacity="0.7"
          />
          <rect x="1.5" y="8" width="4.5" height="4" rx="1" fill="currentColor" />
          <rect x="11" y="3" width="4.5" height="4" rx="1" fill="currentColor" />
          <rect x="11" y="13" width="4.5" height="4" rx="1" fill="currentColor" />
          <rect x="21.5" y="2" width="4.5" height="3.5" rx="0.8" fill="currentColor" />
          <rect x="21.5" y="8.2" width="4.5" height="3.5" rx="0.8" fill="currentColor" />
          <rect x="21.5" y="14.5" width="4.5" height="3.5" rx="0.8" fill="currentColor" />
        </svg>
      );
    case "compact-snake":
      return (
        <svg viewBox="0 0 28 20" className="h-5 w-7 shrink-0" fill="none">
          <path
            d="M4 4 H23 V10 H5 V16 H24"
            stroke="currentColor"
            strokeWidth="1.35"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.65"
          />
          <circle cx="4" cy="4" r="1.7" fill="currentColor" />
          <circle cx="13.5" cy="4" r="1.7" fill="currentColor" />
          <circle cx="23" cy="4" r="1.7" fill="currentColor" />
          <circle cx="19" cy="10" r="1.7" fill="currentColor" />
          <circle cx="9.5" cy="10" r="1.7" fill="currentColor" />
          <circle cx="5" cy="16" r="1.7" fill="currentColor" />
          <circle cx="14.5" cy="16" r="1.7" fill="currentColor" />
          <circle cx="24" cy="16" r="1.7" fill="currentColor" />
        </svg>
      );
    case "canopy-tree":
      return (
        <svg viewBox="0 0 28 20" className="h-5 w-7 shrink-0" fill="none">
          <path
            d="M14 18 V12 M14 13 Q7 11 5 6 M14 13 Q21 11 23 6 M14 12 V4"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            opacity="0.7"
          />
          <circle cx="14" cy="17.2" r="1.6" fill="currentColor" />
          <circle cx="5" cy="6" r="2.1" fill="currentColor" />
          <circle cx="14" cy="3.5" r="2.1" fill="currentColor" />
          <circle cx="23" cy="6" r="2.1" fill="currentColor" />
          <circle cx="9" cy="9.5" r="1.3" fill="currentColor" opacity="0.8" />
          <circle cx="19" cy="9.5" r="1.3" fill="currentColor" opacity="0.8" />
        </svg>
      );
    case "radial-compass":
      return (
        <svg viewBox="0 0 28 20" className="h-5 w-7 shrink-0" fill="none">
          <circle
            cx="14"
            cy="10"
            r="7.2"
            stroke="currentColor"
            strokeWidth="0.9"
            strokeDasharray="1.8 1.5"
            opacity="0.6"
          />
          <path
            d="M14 3 V17 M7 10 H21"
            stroke="currentColor"
            strokeWidth="1"
            opacity="0.55"
          />
          <circle cx="14" cy="10" r="2.2" fill="currentColor" />
          <circle cx="14" cy="2.8" r="1.6" fill="currentColor" />
          <circle cx="21.5" cy="10" r="1.6" fill="currentColor" />
          <circle cx="14" cy="17.2" r="1.6" fill="currentColor" />
          <circle cx="6.5" cy="10" r="1.6" fill="currentColor" />
        </svg>
      );
    case "journey-trail":
      return (
        <svg viewBox="0 0 28 20" className="h-5 w-7 shrink-0" fill="none">
          <path
            d="M3 6 Q8.5 2 14 6 T24 8 C26 11 22 14 14 14 T4 15"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            opacity="0.65"
          />
          <circle cx="3.5" cy="5.8" r="1.7" fill="currentColor" />
          <circle cx="11" cy="4.8" r="1.7" fill="currentColor" />
          <circle cx="18.5" cy="6.8" r="1.7" fill="currentColor" />
          <circle cx="22.5" cy="12.5" r="1.7" fill="currentColor" />
          <circle cx="14" cy="14" r="1.7" fill="currentColor" />
          <circle cx="4.8" cy="15.2" r="1.7" fill="currentColor" />
        </svg>
      );
    case "rpg-constellation":
      return (
        <svg viewBox="0 0 28 20" className="h-5 w-7 shrink-0" fill="none">
          <path
            d="M14 10 L5 4 M14 10 L23 4 M14 10 L24 15 M14 10 L5 16 M8.5 6.5 L4 8.5 M19.5 6.5 L21.5 10"
            stroke="currentColor"
            strokeWidth="1.15"
            opacity="0.68"
          />
          <circle cx="14" cy="10" r="2.1" fill="currentColor" />
          <circle cx="5" cy="4" r="1.5" fill="currentColor" />
          <circle cx="23" cy="4" r="1.5" fill="currentColor" />
          <circle cx="24" cy="15" r="1.5" fill="currentColor" />
          <circle cx="5" cy="16" r="1.5" fill="currentColor" />
          <circle cx="4" cy="8.5" r="1.1" fill="currentColor" />
          <circle cx="21.5" cy="10" r="1.1" fill="currentColor" />
        </svg>
      );
  }
}

function VisualLayoutPicker({
  activeMode,
  cardDensity,
  onSelectLayout,
  onChangeCardDensity,
  mobile = false,
}: VisualLayoutPickerProps) {
  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 gap-1.5">
        {LAYOUT_MODE_OPTIONS.map((opt) => {
          const isActive = activeMode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onSelectLayout(opt.id)}
              className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition ${
                mobile ? "min-h-[44px]" : "min-h-[40px]"
              } ${
                isActive
                  ? "border-rpg-accent bg-rpg-accent/15 text-rpg-accent shadow-sm"
                  : "border-rpg-border bg-rpg-panel/60 text-rpg-text-dimmed hover:border-rpg-border-hover hover:bg-rpg-panel-hover hover:text-rpg-text"
              }`}
            >
              <LayoutMiniDiagram mode={opt.id} />
              <span className="min-w-0 flex-1 truncate text-[10px] font-bold leading-tight">
                {mobile ? opt.shortLabel : opt.label}
              </span>
            </button>
          );
        })}
      </div>

      <div className="border-t border-rpg-border/60 pt-2">
        <div className="mb-1 text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
          Card Density
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              ["full", "Full Cards"],
              ["compact", "Compact Nodes"],
            ] as const
          ).map(([id, label]) => {
            const selected = cardDensity === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChangeCardDensity(id)}
                className={`rounded-lg border px-2 py-1.5 text-center text-[10px] font-bold transition ${
                  mobile ? "min-h-[44px]" : "min-h-[34px]"
                } ${
                  selected
                    ? "border-rpg-accent bg-rpg-accent/15 text-rpg-accent"
                    : "border-rpg-border bg-rpg-panel/60 text-rpg-text-dimmed hover:border-rpg-border-hover hover:text-rpg-text"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default memo(VisualLayoutPicker);
