// In-app guidebook: a searchable reference for every LoreTree feature.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  BookOpen,
  ChevronRight,
  Compass,
  ListChecks,
  Map as MapIcon,
  Search,
  Shield,
  Smartphone,
  Sparkles,
  Store,
  Timer,
  Trophy,
  UserRound,
  X,
  Zap,
} from "lucide-react";
import type { ReactNode } from "react";
import { APP_VERSION } from "../data/version";

interface GuideEntry {
  name: string;
  description: string;
  keys?: string;
}

interface GuideSection {
  id: string;
  title: string;
  icon: ReactNode;
  blurb: string;
  entries: GuideEntry[];
}

const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: "start",
    title: "Getting Started",
    icon: <Compass className="h-4 w-4" />,
    blurb: "The essentials to know before touching anything else.",
    entries: [
      {
        name: "New Tree",
        description:
          "The + New Tree button in the top bar opens the tree creator. Describe what you want to learn, add an AI provider key if you have one, or start from an empty tree and add skills by hand.",
      },
      {
        name: "Trees",
        description:
          "Your skill trees are simply called Trees. They live in the library switcher at the top left and in the World Tree. A Tree holds skills (nodes), connections (edges), notes, and Memory Leaves.",
      },
      {
        name: "New names",
        description:
          "Older screens used different words: Realm is now Tree, World Atlas/World Map is now World Tree, Lorebook is now Grimoire, Armory is now Forge, Relic is now Seed, and Recall Cards are now Memory Leaves. Your saved data is unchanged.",
      },
      {
        name: "Sample trees",
        description:
          "New browsers start with two demo trees so the World Tree, Grimoire, and Forge are not empty. You can clear them from the banner at the bottom or from this guidebook.",
      },
      {
        name: "Import & restore",
        description:
          "The ⋯ menu imports a single tree JSON, a full .loretree.json backup, or legacy progress data. Restoring a backup replaces the current library, so download a backup first.",
      },
    ],
  },
  {
    id: "realms",
    title: "Trees & World Tree",
    icon: <MapIcon className="h-4 w-4" />,
    blurb: "Move between trees and see progress at a glance.",
    entries: [
      {
        name: "World Tree",
        description:
          "The World Tree button (or its mobile tab) shows every tree as a landmark. Each landmark shows completion, XP, and rusty skills. Click a tree to enter it.",
      },
      {
        name: "Tree switcher",
        description:
          "The dropdown in the top bar lists all trees. Pick one to make it active, or delete a tree from the list (this cannot be undone without a backup).",
      },
      {
        name: "Tree bounty",
        description:
          "Complete every skill in a tree to claim its completion bonus. The trophy pill in the top bar appears when the bounty is ready.",
      },
      {
        name: "Prestige",
        description:
          "After a tree is complete you can Prestige it. Notes, links, sub-quests, and Memory Leaves stay; completion and mastery flags reset so the tree can be rebuilt at a higher prestige level.",
      },
      {
        name: "Renaming & moving",
        description:
          "In the World Tree you can rename a tree and drag its landmark to a new spot. Positions are saved with the tree.",
      },
    ],
  },
  {
    id: "skills",
    title: "Skills & Nodes",
    icon: <ListChecks className="h-4 w-4" />,
    blurb: "Everything you can do on the canvas.",
    entries: [
      {
        name: "Opening a skill",
        description:
          "Click a node to open its drawer. Up to five drawers can stay open; extra nodes minimize into the floating orb or the bottom-right tray.",
      },
      {
        name: "Marking progress",
        description:
          "A skill unlocks when all of its prerequisites are complete. Use Mark Complete in the drawer or the node context menu. Completed skills can be uncompleted without losing notes.",
      },
      {
        name: "Add Skill / Add Child",
        description:
          "The Add Skill button opens the skill editor for a new node. Right-click a node for the context menu, which can add a child skill already connected to it. On touch, open the node drawer for the same actions.",
      },
      {
        name: "Connecting nodes",
        description:
          "Drag from one node's handle to another to create a connection. Deleting a connection removes the prerequisite link as well.",
      },
      {
        name: "Boss nodes",
        description:
          "Any node can be toggled into a Boss node. Boss nodes get a crown treatment, and passing their challenge quiz pays a seed in addition to XP.",
      },
      {
        name: "Auto-layout",
        description:
          "Auto-Layout arranges the tree into clean ranks and removes redundant transitive prerequisites. Manual positions are kept until you run it.",
      },
    ],
  },
  {
    id: "lorebook",
    title: "Grimoire & Notes",
    icon: <BookOpen className="h-4 w-4" />,
    blurb: "Your written memory of every skill.",
    entries: [
      {
        name: "Opening the Grimoire",
        description:
          "The Grimoire button on the canvas (or the Grimoire tab on mobile) collects notes, links, and Memory Leaves for the active tree.",
      },
      {
        name: "Markdown notes",
        description:
          "Notes support Markdown: headings, lists, bold/italic, tables, code fences, callouts such as > [!TIP], task lists, and timestamp links that jump to a video moment.",
      },
      {
        name: "Live preview",
        description:
          "Switch between editing and preview at any time. The formatting help button next to the notes toolbar is a quick reminder of the syntax while you write.",
      },
      {
        name: "Links & resources",
        description:
          "Each skill can store reference links and one video/resource URL. Resource URLs open from the node drawer and are included when you export notes.",
      },
      {
        name: "Compile Cheat Sheet",
        description:
          "The ⋯ menu exports the active tree's notes as Markdown, ready to print or paste into another tool.",
      },
    ],
  },
  {
    id: "recall",
    title: "Memory Leaves & Review",
    icon: <Zap className="h-4 w-4" />,
    blurb: "Spaced repetition, cram sessions, and mastery.",
    entries: [
      {
        name: "Memory Leaves",
        description:
          "Add a front/back Memory Leaf to any skill from the node drawer or Grimoire. Memory Leaves can come from notes, a video, or your own writing, and can be edited or deleted later.",
      },
      {
        name: "Cram mode",
        description:
          "The Grimoire can flip through Memory Leaves as a focused cram session. Finishing a session grants a small daily XP reward.",
      },
      {
        name: "Rusty skills",
        description:
          "Completed skills become rusty when their review interval expires. The World Tree, top bar, and Forge show rusty counts; reviewing the skill or forging it again refreshes its review stage.",
      },
      {
        name: "Challenge / Quiz",
        description:
          "The quiz button in a node challenges you on that skill. Passing marks it as mastered and pays bonus XP. Boss nodes use the same flow with a bigger reward.",
      },
      {
        name: "Feynman check",
        description:
          "Explain a concept in plain language to pass the Feynman check. It rewards XP for the act of teaching it back.",
      },
    ],
  },
  {
    id: "focus",
    title: "Focus Timer & Audio",
    icon: <Timer className="h-4 w-4" />,
    blurb: "Deep work with a timer that follows you.",
    entries: [
      {
        name: "Focus timer",
        description:
          "Start a 25-minute timer from a node's context menu or the drawer. The timer pill in the top bar reopens it, and the mobile orb keeps it reachable while you move around.",
      },
      {
        name: "Soundscape",
        description:
          "The audio controls layer rain, fire, and other ambience. Preferences are remembered, and the soundscape can auto-start with a focus timer.",
      },
      {
        name: "Music",
        description:
          "Owned music tracks play from the canvas audio panel. Volume and track choice are saved between sessions.",
      },
    ],
  },
  {
    id: "armory",
    title: "Forge & Cosmetics",
    icon: <Store className="h-4 w-4" />,
    blurb: "Spend XP on the look of your workspace.",
    entries: [
      {
        name: "Spendable XP",
        description:
          "Earning skills fills both lifetime XP (your level) and spendable XP (your wallet). The gem pill in the top bar shows the wallet balance.",
      },
      {
        name: "Tabs",
        description:
          "The Forge has themes, atmosphere patterns, tree styles (frames and edges), titles, sigils, sound packs, music, and consumables. Equip anything you own at any time.",
      },
      {
        name: "Themes & patterns",
        description:
          "Themes recolor the entire interface; patterns change the canvas backdrop. Every theme uses the same readable layout, so switching never hides a feature.",
      },
      {
        name: "Consumables",
        description:
          "Double XP elixirs multiply XP for a limited time. Grand Whetstones refresh rusty skills in bulk.",
      },
    ],
  },
  {
    id: "progress",
    title: "Progress & Rewards",
    icon: <Trophy className="h-4 w-4" />,
    blurb: "Levels, daily quests, streaks, and seeds.",
    entries: [
      {
        name: "XP & levels",
        description:
          "Every completed skill grants its XP. Lifetime XP sets your level and rank; spendable XP is what you can spend in the Forge.",
      },
      {
        name: "Daily quests & chest",
        description:
          "Each day asks for focus minutes, completed skills, and memory activity. Finish all three to unlock the daily chest bonus.",
      },
      {
        name: "Streaks & shields",
        description:
          "Consecutive study days build a streak. Streak shields can protect missed days, and the profile shows your activity heatmap.",
      },
      {
        name: "Seeds",
        description:
          "Passing a boss node's challenge awards a seed. Seeds are permanent trophies shown in your profile, and prestige trees can earn higher-level ones.",
      },
    ],
  },
  {
    id: "data",
    title: "Data & Safety",
    icon: <Shield className="h-4 w-4" />,
    blurb: "Backups, restores, and resets.",
    entries: [
      {
        name: "Download backup",
        description:
          "The ⋯ menu downloads a .loretree.json file containing your trees, progress, notes, resource URLs, and profile. API keys are never included.",
      },
      {
        name: "Restore backup",
        description:
          "Import a .loretree.json from the ⋯ menu or the Profile screen. Old backups are accepted and missing newer fields get sensible defaults.",
      },
      {
        name: "Export notes",
        description:
          "Compile Cheat Sheet exports Markdown notes for the active tree. It is a great way to move your notes into another app.",
      },
      {
        name: "Reset options",
        description:
          "Reset this tree's progress clears completion for the active tree only. Hard Reset in the Profile screen erases everything and asks you to type a confirmation phrase.",
      },
      {
        name: "Demo data",
        description:
          "The demo trees are ordinary trees. Clear Demo Data removes them and the seeded demo XP; any tree you created yourself stays untouched.",
      },
    ],
  },
  {
    id: "mobile",
    title: "Mobile & Layout",
    icon: <Smartphone className="h-4 w-4" />,
    blurb: "The same features on a small screen.",
    entries: [
      {
        name: "Bottom navigation",
        description:
          "On mobile the bottom bar switches between Skills, World Tree, Grimoire, Forge, and Profile. The map/feed toggle sits inside the Skills tab.",
      },
      {
        name: "Minimized nodes",
        description:
          "Minimized node drawers collapse into a draggable floating orb. Tap the orb to restore the last node, or hold it to peek through it while dragging.",
      },
      {
        name: "Touch gestures",
        description:
          "Pinch to zoom and drag the canvas to pan. Open a node and use its drawer actions on touch. Every control is sized for touch.",
      },
    ],
  },
  {
    id: "profile",
    title: "Profile & Settings",
    icon: <UserRound className="h-4 w-4" />,
    blurb: "Your character sheet and account-free settings.",
    entries: [
      {
        name: "Profile",
        description:
          "Shows level, rank, title, sigil, equipped cosmetics, streak, activity heatmap, seeds, daily quests, and backup/reset tools.",
      },
      {
        name: "Theme & sound",
        description:
          "Equip themes and patterns from the Forge. Sound effects can be muted from the top bar; soundscape and music have their own controls on the canvas.",
      },
      {
        name: "Changelog",
        description: `Click the version pill (v${APP_VERSION}) in the top bar, or open it from the ⋯ menu, to read what changed. The changelog never pops up on its own.`,
      },
    ],
  },
];

interface GuidebookModalProps {
  isOpen: boolean;
  onClose: () => void;
  demoActive?: boolean;
  onClearDemoData?: () => void;
}

export default function GuidebookModal({
  isOpen,
  onClose,
  demoActive = false,
  onClearDemoData,
}: GuidebookModalProps) {
  const [query, setQuery] = useState("");
  const [activeId, setActiveId] = useState(GUIDE_SECTIONS[0].id);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    const timer = window.setTimeout(() => searchRef.current?.focus(), 60);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.clearTimeout(timer);
    };
  }, [isOpen, onClose]);

  const normalizedQuery = query.trim().toLowerCase();

  const filteredSections = useMemo(() => {
    if (!normalizedQuery) return GUIDE_SECTIONS;
    return GUIDE_SECTIONS.map((section) => {
      const entries = section.entries.filter((entry) =>
        `${entry.name} ${entry.description} ${section.title}`
          .toLowerCase()
          .includes(normalizedQuery)
      );
      return { ...section, entries };
    }).filter((section) => section.entries.length > 0);
  }, [normalizedQuery]);

  const activeSection =
    filteredSections.find((section) => section.id === activeId) ??
    filteredSections[0];

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-rpg-bg/75 p-3 backdrop-blur-sm md:p-6">
      <div className="absolute inset-0" onClick={onClose} />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="LoreTree Guidebook"
        className="relative flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-rpg-border bg-rpg-panel shadow-2xl max-md:h-[100dvh] max-md:max-w-none max-md:rounded-none max-md:border-0"
      >
        <div className="flex shrink-0 items-center gap-3 border-b border-rpg-border px-4 py-3 sm:px-5">
          <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rpg-accent/50 bg-rpg-accent/10 text-rpg-accent">
            <BookOpen className="h-5 w-5" />
            <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-rpg-accent">
              <span className="absolute inset-0 animate-ping rounded-full bg-rpg-accent opacity-70 motion-reduce:animate-none" />
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-bold text-rpg-text">Guidebook</h2>
            <p className="truncate text-xs text-rpg-text-dimmed">
              Every feature, one page away · no memory required
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close guidebook"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-rpg-text-dimmed transition hover:bg-rpg-panel-hover hover:text-rpg-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="shrink-0 border-b border-rpg-border px-4 py-3 sm:px-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-rpg-text-dimmed" />
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search features, buttons, or concepts…"
              className="w-full rounded-xl border border-rpg-border bg-rpg-bg/60 py-2.5 pl-9 pr-9 text-sm text-rpg-text transition placeholder:text-rpg-text-dimmed focus:border-rpg-accent/60 focus:outline-none focus:ring-1 focus:ring-rpg-accent"
            />
            {query && (
              <button
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-rpg-text-dimmed hover:text-rpg-text"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col md:grid md:grid-cols-[230px_1fr]">
          <nav
            aria-label="Guidebook sections"
            className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-rpg-border p-2 md:flex-col md:overflow-y-auto md:border-b-0 md:border-r md:p-2.5"
          >
            {GUIDE_SECTIONS.map((section) => {
              const isActive = activeSection?.id === section.id;
              return (
                <button
                  key={section.id}
                  onClick={() => {
                    setActiveId(section.id);
                    setQuery("");
                  }}
                  className={`flex shrink-0 items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-bold transition md:w-full ${
                    isActive
                      ? "border border-rpg-accent/40 bg-rpg-accent/10 text-rpg-accent"
                      : "border border-transparent text-rpg-text-dimmed hover:bg-rpg-panel-hover hover:text-rpg-text"
                  }`}
                >
                  <span className="shrink-0">{section.icon}</span>
                  <span className="whitespace-nowrap md:whitespace-normal">
                    {section.title}
                  </span>
                  <ChevronRight className="ml-auto hidden h-3 w-3 shrink-0 opacity-50 md:block" />
                </button>
              );
            })}
          </nav>

          <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
            {activeSection ? (
              <div className="space-y-3">
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-rpg-border bg-rpg-panel-hover text-rpg-accent">
                    {activeSection.icon}
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-rpg-text">
                      {activeSection.title}
                    </h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-rpg-text-dimmed">
                      {activeSection.blurb}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  {activeSection.entries.map((entry) => (
                    <article
                      key={entry.name}
                      className="rounded-xl border border-rpg-border bg-rpg-panel/40 p-3"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-sm font-bold text-rpg-text">
                          {entry.name}
                        </h4>
                        {entry.keys && (
                          <kbd className="rounded border border-rpg-border bg-rpg-bg px-1.5 py-0.5 font-mono text-[10px] text-rpg-text-dimmed">
                            {entry.keys}
                          </kbd>
                        )}
                      </div>
                      <p className="mt-1 text-sm leading-relaxed text-rpg-text-dimmed">
                        {entry.description}
                      </p>
                    </article>
                  ))}
                </div>

                {activeSection.id === "data" && demoActive && onClearDemoData && (
                  <button
                    onClick={() => {
                      onClearDemoData();
                      onClose();
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-rpg-warning/40 bg-rpg-warning/10 px-3 py-2.5 text-xs font-bold text-rpg-warning transition hover:bg-rpg-warning/20"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Clear Demo Data
                  </button>
                )}
              </div>
            ) : (
              <div className="flex h-full min-h-[200px] flex-col items-center justify-center gap-2 text-center">
                <Search className="h-8 w-8 text-rpg-text-dimmed" />
                <p className="text-xs font-bold text-rpg-text">
                  No matches for “{query.trim()}”
                </p>
                <p className="text-xs text-rpg-text-dimmed">
                  Try “backup”, “rusty”, “timer”, or “theme”.
                </p>
                <button
                  onClick={() => setQuery("")}
                  className="mt-1 rounded-lg border border-rpg-border bg-rpg-panel/50 px-3 py-1.5 text-xs font-bold text-rpg-text transition hover:bg-rpg-panel-hover"
                >
                  Clear search
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rpg-border px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:pb-3">
          <p className="text-[11px] text-rpg-text-dimmed">
            Tip: press <kbd className="font-mono">Esc</kbd> to close.
          </p>
          <button
            onClick={onClose}
            className="rounded-xl border border-rpg-accent/40 bg-rpg-accent/10 px-4 py-2 text-xs font-bold text-rpg-accent transition hover:bg-rpg-accent/20"
          >
            Got it
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
