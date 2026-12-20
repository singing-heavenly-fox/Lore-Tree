// Phone-first skill feed with collapsible quest sections.
import { useDeferredValue, useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ListChecks,
  Lock,
  Map as MapIcon,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trophy,
  Zap,
} from "lucide-react";
import type { SkillTree } from "../types/tree";
import { isNodeRusty } from "../utils/review";

interface MobileQuestFeedProps {
  tree: SkillTree;
  onOpenNode: (nodeId: string) => void;
  onNewTree: () => void;
  onShowMap: () => void;
  onQuickReview?: () => void;
  quickReviewCount?: number;
  realmBounty: number;
  realmBountyClaimed: boolean;
  realmComplete: boolean;
  onClaimRealmBounty: () => void;
  activeNodeId?: string | null;
  activeNodeMinimized?: boolean;
}

type SectionId = "available" | "rusty" | "completed" | "locked";

const NUMBER_FORMAT = new Intl.NumberFormat();

interface SectionConfig {
  id: SectionId;
  label: string;
  hint: string;
  icon: typeof Sparkles;
  accent: string;
}

const SECTIONS: SectionConfig[] = [
  {
    id: "available",
    label: "Available Now",
    hint: "Ready to learn",
    icon: Sparkles,
    accent: "text-rpg-accent",
  },
  {
    id: "rusty",
    label: "Rusty",
    hint: "Needs reforge",
    icon: RotateCcw,
    accent: "text-amber-300",
  },
  {
    id: "completed",
    label: "Completed",
    hint: "Mastered skills",
    icon: CheckCircle2,
    accent: "text-rpg-success",
  },
  {
    id: "locked",
    label: "Locked",
    hint: "Finish prerequisites",
    icon: Lock,
    accent: "text-rpg-text-dimmed",
  },
];

function sectionFor(
  node: SkillTree["nodes"][number]
): SectionId {
  if (isNodeRusty(node)) return "rusty";
  if (node.status === "Available") return "available";
  if (node.status === "Completed") return "completed";
  return "locked";
}

export default function MobileQuestFeed({
  tree,
  onOpenNode,
  onNewTree,
  onShowMap,
  realmBounty,
  realmBountyClaimed,
  realmComplete,
  onClaimRealmBounty,
  activeNodeId = null,
  activeNodeMinimized = false,
  onQuickReview,
  quickReviewCount = 0,
}: MobileQuestFeedProps) {
  const [query, setQuery] = useState("");
  // Keep typing smooth: filtering runs against the deferred value, so a large
  // tree never blocks the input on mobile.
  const deferredQuery = useDeferredValue(query);
  const [expanded, setExpanded] = useState<Record<SectionId, boolean>>({
    available: true,
    rusty: false,
    completed: false,
    locked: false,
  });

  const statusById = useMemo(
    () => new Map(tree.nodes.map((node) => [node.id, node.status])),
    [tree.nodes]
  );

  const grouped = useMemo(() => {
    const groups: Record<SectionId, SkillTree["nodes"]> = {
      available: [],
      rusty: [],
      completed: [],
      locked: [],
    };
    const search = deferredQuery.trim().toLowerCase();

    for (const node of tree.nodes) {
      if (
        search &&
        !`${node.title} ${node.description}`.toLowerCase().includes(search)
      ) {
        continue;
      }
      groups[sectionFor(node)].push(node);
    }

    return groups;
  }, [tree.nodes, deferredQuery]);

  return (
    <div className="mobile-readable mobile-touch relative flex h-full min-h-0 w-full min-w-0 flex-col bg-rpg-bg">
      <div className="shrink-0 space-y-2 border-b border-rpg-border bg-rpg-panel/80 px-3 py-2 backdrop-blur">
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg border border-rpg-border bg-rpg-panel/60 p-0.5">
            <button
              onClick={onShowMap}
              className="flex items-center gap-1 rounded-md px-3 py-1.5 text-[10px] font-bold text-rpg-text-dimmed transition hover:text-rpg-text"
            >
              <MapIcon className="h-3 w-3" />
              Map
            </button>
            <span className="flex items-center rounded-md bg-rpg-accent/15 px-3 py-1.5 text-[10px] font-bold text-rpg-accent">
              Feed
            </span>
          </div>
          <span className="ml-auto truncate text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
            {tree.nodes.length} skills
          </span>
        </div>

        {onQuickReview && (
          <button
            onClick={onQuickReview}
            className="flex w-full items-center gap-2 rounded-xl border border-rpg-accent/40 bg-rpg-accent/10 px-3 py-2 text-left transition hover:bg-rpg-accent/20"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-rpg-accent/40 bg-rpg-accent/15 text-rpg-accent">
              <Zap className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-bold text-rpg-text">
                Quick Review
              </span>
              <span className="block truncate text-[10px] text-rpg-text-dimmed">
                {quickReviewCount} pending · due leaves + rusty skills
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-rpg-accent" />
          </button>
        )}

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-rpg-text-dimmed" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search skills..."
            className="w-full rounded-lg border border-rpg-border bg-rpg-panel/60 py-2 pl-8 pr-3 text-xs text-rpg-text placeholder:text-rpg-text-dimmed transition focus:border-rpg-accent/60 focus:outline-none focus:ring-1 focus:ring-rpg-accent"
          />
        </div>

        {realmBounty > 0 && (
          <div className="flex items-center gap-2 rounded-lg border border-rpg-border bg-rpg-panel/50 px-2.5 py-1.5">
            <Trophy className="h-3.5 w-3.5 shrink-0 text-rpg-warning" />
            <span className="min-w-0 flex-1 truncate text-[9px] font-bold uppercase tracking-wider text-rpg-text-dimmed">
              Tree Bounty
            </span>
            {realmBountyClaimed ? (
              <span className="shrink-0 text-[9px] font-bold text-rpg-success">
                ✓ Cleared
              </span>
            ) : realmComplete ? (
              <button
                onClick={onClaimRealmBounty}
                className="shrink-0 rounded-md border border-rpg-warning/50 bg-rpg-warning/15 px-2 py-1 text-[9px] font-bold text-rpg-warning shadow-[0_0_14px_var(--color-rpg-warning-glow)]"
              >
                Claim +{NUMBER_FORMAT.format(realmBounty)} XP
              </button>
            ) : (
              <span className="shrink-0 text-[9px] font-bold text-rpg-text-dimmed">
                +{NUMBER_FORMAT.format(realmBounty)} XP
              </span>
            )}
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-3 pb-24">
        {SECTIONS.map((section) => {
          const nodes = grouped[section.id];
          const isOpen = expanded[section.id];
          const Icon = section.icon;

          return (
            <section
              key={section.id}
              className="overflow-hidden rounded-xl border border-rpg-border bg-rpg-panel/50"
            >
              <button
                onClick={() =>
                  setExpanded((previous) => ({
                    ...previous,
                    [section.id]: !previous[section.id],
                  }))
                }
                className="flex min-h-[48px] w-full items-center gap-2 px-3 py-2 text-left"
              >
                <Icon className={`h-4 w-4 shrink-0 ${section.accent}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[11px] font-bold text-rpg-text">
                    {section.label}
                  </span>
                  <span className="block truncate text-[9px] text-rpg-text-dimmed">
                    {section.hint}
                  </span>
                </span>
                <span className="rounded-full border border-rpg-border bg-rpg-panel/70 px-1.5 py-0.5 text-[9px] font-bold text-rpg-text-dimmed">
                  {nodes.length}
                </span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-rpg-text-dimmed transition-transform ${
                    isOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {isOpen && (
                <div className="space-y-1.5 border-t border-rpg-border/70 p-2">
                  {nodes.length === 0 ? (
                    <p className="px-2 py-3 text-[10px] text-rpg-text-dimmed">
                      Nothing here right now.
                    </p>
                  ) : (
                    nodes.map((node) => {
                      const done = node.prerequisites.filter(
                        (id) => statusById.get(id) === "Completed"
                      ).length;
                      const total = node.prerequisites.length;
                      const prerequisiteLabel =
                        total === 0
                          ? "Root skill"
                          : `${done}/${total} prerequisites done`;
                      const isActive = node.id === activeNodeId;

                      return (
                        <button
                          key={node.id}
                          onClick={() => onOpenNode(node.id)}
                          className={`content-auto-row flex min-h-[56px] w-full items-start gap-2 overflow-hidden rounded-lg border p-2.5 text-left transition active:scale-[0.99] ${
                            isActive
                              ? "border-rpg-accent bg-rpg-accent/10 ring-1 ring-rpg-accent/50"
                              : "border-rpg-border/70 bg-rpg-panel/40 hover:border-rpg-accent/40"
                          }`}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="flex min-w-0 items-center gap-1.5">
                              <span className="min-w-0 flex-1 truncate text-[11px] font-bold text-rpg-text">
                                {node.title}
                              </span>
                              {isActive && (
                                <span className="shrink-0 rounded border border-rpg-accent/50 bg-rpg-accent/15 px-1 py-0.5 text-[7px] font-bold uppercase tracking-wider text-rpg-accent">
                                  {activeNodeMinimized ? "Min" : "Open"}
                                </span>
                              )}
                              {node.isBoss && (
                                <span className="shrink-0 rounded border border-rpg-warning/40 bg-rpg-warning/10 px-1 py-0.5 text-[8px] font-bold uppercase text-rpg-warning">
                                  Boss
                                </span>
                              )}
                            </span>
                            <span className="mt-1 block max-w-full truncate text-[9px] text-rpg-text-dimmed">
                              {prerequisiteLabel}
                            </span>
                          </span>
                          <span className="shrink-0 text-right">
                            <span className="block text-[10px] font-bold text-rpg-accent">
                              XP {node.xp}
                            </span>
                            <span
                              className={`mt-1 block text-[8px] font-bold uppercase tracking-wider ${
                                node.status === "Completed"
                                  ? "text-rpg-success"
                                  : node.status === "Available"
                                    ? "text-rpg-accent"
                                    : "text-rpg-text-dimmed"
                              }`}
                            >
                              {node.status}
                            </span>
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </section>
          );
        })}

        {tree.nodes.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-10 text-center">
            <ListChecks className="h-8 w-8 text-rpg-text-dimmed" />
            <p className="text-xs font-bold text-rpg-text">No skills yet</p>
            <p className="max-w-[240px] text-[10px] text-rpg-text-dimmed">
              Create a tree to start your quest feed.
            </p>
          </div>
        )}
      </div>

      <button
        onClick={onNewTree}
        className="absolute bottom-4 right-4 z-10 flex items-center gap-1.5 rounded-xl border border-rpg-accent/40 bg-rpg-panel/95 px-3 py-2.5 text-[11px] font-bold text-rpg-accent shadow-2xl backdrop-blur transition hover:bg-rpg-accent/15"
      >
        <Plus className="h-4 w-4" />
        New Tree
      </button>
    </div>
  );
}
