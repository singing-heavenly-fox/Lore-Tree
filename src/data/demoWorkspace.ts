// First-visit demo workspace.
//
// Only ever seeded when this browser has no LoreTree data at all, so an
// existing library, profile, or backup is never touched. The demo is fully
// removable through the first-visit banner or the Guidebook.
import type { SkillNode, SkillTree, UserProgress } from "../types/tree";
import { sampleTree } from "./sampleTree";
import {
  loadProfile,
  saveProfile,
  saveProgressMap,
  saveTreeLibrary,
  type Profile,
  type ProgressMap,
  type TreeLibrary,
} from "../utils/storage";

export const DEMO_META_STORAGE_KEY = "loretree-demo-meta";
export const DEMO_BANNER_STORAGE_KEY = "loretree-demo-banner-dismissed";

const DAY_MS = 24 * 60 * 60 * 1000;

// Any of these prefixes means the browser already belongs to a LoreTree user.
// Small UI preference keys (sound, layout, minimap, FX) are intentionally not
// listed: they are written on first paint and must never block demo seeding.
const OWNED_KEY_PREFIXES = [
  "skill-tree",
  "ai-provider-settings",
  "gemini-",
  "youtube-data-api-key",
  "loretree-demo-",
];

export interface DemoMeta {
  treeIds: string[];
  seededLifetimeXp: number;
  seededSpendableXp: number;
  seededAt: number;
}

const SEEDED_LIFETIME_XP = 0;
const SEEDED_SPENDABLE_XP = 0;

// Demo completed nodes are pre-marked as rewarded so toggling them cannot
// farm XP. The demo starts at level 1 instead of handing out a high level.
const DEMO_REWARDED_NODE_IDS = [
  "sql-select",
  "sql-where",
  "sql-order-limit",
  "python-basics",
];

const SQL_TREE_ID = "sql-foundations";

function recallCard(
  id: string,
  front: string,
  back: string,
  createdAt: number
) {
  return { id, front, back, source: "manual" as const, createdAt };
}

function buildSqlTree(now: number): SkillTree {
  const nodes: SkillNode[] = [
    {
      id: "sql-select",
      title: "SELECT & FROM",
      description:
        "Read columns from a table, alias results, and remove duplicates with DISTINCT.",
      xp: 100,
      prerequisites: [],
      status: "Completed",
      notes: "",
      links: ["https://sqlbolt.com/lesson/select_queries_introduction"],
      resourceUrl: "https://sqlbolt.com/lesson/select_queries_introduction",
      mastered: true,
      lastReviewedAt: now - 2 * DAY_MS,
      reviewStage: 1,
      subQuests: [
        { id: "sql-select-sq1", text: "Write 5 SELECT queries", done: true },
        { id: "sql-select-sq2", text: "Practice column aliases", done: true },
      ],
      recallCards: [
        recallCard(
          "sql-card-select-1",
          "Which clause runs first: SELECT or FROM?",
          "FROM runs first — the database builds the row set before SELECT picks columns.",
          now - 6 * DAY_MS
        ),
        recallCard(
          "sql-card-select-2",
          "What does SELECT DISTINCT do?",
          "It removes duplicate rows from the result set, based on every selected column.",
          now - 6 * DAY_MS
        ),
      ],
    },
    {
      id: "sql-where",
      title: "WHERE & Operators",
      description:
        "Filter rows with comparisons, BETWEEN, IN, LIKE, and null checks.",
      xp: 120,
      prerequisites: ["sql-select"],
      status: "Completed",
      notes: "",
      links: [],
      lastReviewedAt: now - 1 * DAY_MS,
      reviewStage: 1,
      subQuests: [
        { id: "sql-where-sq1", text: "Filter with AND / OR", done: true },
        { id: "sql-where-sq2", text: "Practice IS NULL", done: true },
      ],
      recallCards: [
        recallCard(
          "sql-card-where-1",
          "Why does `WHERE name = NULL` return nothing?",
          "NULL is unknown, so use `IS NULL` or `IS NOT NULL` instead of `=`.",
          now - 4 * DAY_MS
        ),
      ],
    },
    {
      id: "sql-order-limit",
      title: "ORDER BY & LIMIT",
      description:
        "Sort results with multiple keys and page through rows with LIMIT/OFFSET.",
      xp: 120,
      prerequisites: ["sql-where"],
      status: "Completed",
      notes: "",
      links: [],
      lastReviewedAt: now - 12 * DAY_MS,
      reviewStage: 0,
      recallCards: [
        recallCard(
          "sql-card-order-1",
          "How do you sort by two columns?",
          "`ORDER BY team ASC, score DESC` — later keys break ties in earlier keys.",
          now - 12 * DAY_MS
        ),
      ],
    },
    {
      id: "sql-joins",
      title: "JOINs",
      description:
        "Combine tables with INNER, LEFT, RIGHT, and FULL joins without duplicating rows.",
      xp: 140,
      prerequisites: ["sql-order-limit"],
      status: "Available",
      notes: "",
      links: [],
    },
    {
      id: "sql-aggregate",
      title: "GROUP BY & Aggregates",
      description:
        "Summarize data with COUNT, SUM, AVG, MIN, MAX, HAVING, and grouping keys.",
      xp: 150,
      prerequisites: ["sql-joins"],
      status: "Locked",
      notes: "",
      links: [],
    },
    {
      id: "sql-subqueries",
      title: "Subqueries & CTEs",
      description:
        "Break complex questions into readable steps with subqueries and WITH clauses.",
      xp: 150,
      prerequisites: ["sql-aggregate"],
      status: "Locked",
      notes: "",
      links: [],
    },
    {
      id: "sql-window",
      title: "Window Functions",
      description:
        "Rank, running totals, and comparisons with OVER, PARTITION BY, and frame clauses.",
      xp: 180,
      prerequisites: ["sql-subqueries"],
      status: "Locked",
      notes: "",
      links: [],
    },
    {
      id: "sql-capstone",
      title: "Analytics Capstone",
      description:
        "Final boss. Answer a real product-analytics brief end to end with clean SQL.",
      xp: 320,
      prerequisites: ["sql-window"],
      status: "Locked",
      notes: "",
      links: [],
      isBoss: true,
    },
  ];

  return {
    id: SQL_TREE_ID,
    title: "SQL Foundations",
    nodes,
    edges: [
      { source: "sql-select", target: "sql-where" },
      { source: "sql-where", target: "sql-order-limit" },
      { source: "sql-order-limit", target: "sql-joins" },
      { source: "sql-joins", target: "sql-aggregate" },
      { source: "sql-aggregate", target: "sql-subqueries" },
      { source: "sql-subqueries", target: "sql-window" },
      { source: "sql-window", target: "sql-capstone" },
    ],
    mapPosition: { x: 940, y: 650 },
  };
}

const SQL_WHERE_NOTES = `## WHERE cheat sheet

- Comparisons: \`=\`, \`<>\`, \`>\`, \`>=\`, \`<\`, \`<=\`
- Ranges: \`BETWEEN 10 AND 20\`
- Lists: \`IN ('draft', 'published')\`
- Text: \`LIKE 'A%'\` (case sensitivity depends on the database)
- Missing values: \`IS NULL\` / \`IS NOT NULL\`

**Logical evaluation order**

\`\`\`text
FROM → WHERE → GROUP BY → HAVING → SELECT → ORDER BY → LIMIT
\`\`\`

> [!TIP]
> Filter as early as possible. A tight WHERE clause means fewer rows for every later step.`;

const SQL_JOIN_NOTES = `## Joins in one minute

A **JOIN** combines rows from two tables using a matching key.

\`\`\`sql
SELECT o.id, c.name
FROM orders o
JOIN customers c ON c.id = o.customer_id;
\`\`\`

| Join | Keeps |
| --- | --- |
| INNER | Matches in both tables |
| LEFT | Every row from the left table |
| FULL | Every row from both sides |

> [!NOTE]
> Join on indexed keys and watch for duplicate matches. One customer with three orders produces three rows.`;

function buildDemoProgress(): ProgressMap {
  const sqlProgress: UserProgress = {
    completed: ["sql-select", "sql-where", "sql-order-limit"],
    xp: 340,
    notes: {
      "sql-where": SQL_WHERE_NOTES,
      "sql-joins": SQL_JOIN_NOTES,
    },
    links: {
      "sql-select": ["https://sqlbolt.com/lesson/select_queries_introduction"],
    },
    timeSpentMs: 42 * 60 * 1000,
  };

  const pythonProgress: UserProgress = {
    completed: ["python-basics"],
    xp: 100,
    notes: {
      "python-data":
        "## Quick note\n\nLists are ordered and mutable; dicts map keys to values. Reach for a `set` when you only need membership checks.",
    },
    links: {},
    timeSpentMs: 18 * 60 * 1000,
  };

  return {
    [SQL_TREE_ID]: sqlProgress,
    [sampleTree.id]: pythonProgress,
  };
}

function buildDemoLibrary(now: number): TreeLibrary {
  return {
    trees: [buildSqlTree(now), sampleTree],
    activeTreeId: SQL_TREE_ID,
  };
}

function buildDemoProfile(): Profile {
  const base = loadProfile();
  return {
    ...base,
    lifetimeXp: SEEDED_LIFETIME_XP,
    spendableXp: SEEDED_SPENDABLE_XP,
    rewardedNodeIds: [
      ...new Set([...(base.rewardedNodeIds ?? []), ...DEMO_REWARDED_NODE_IDS]),
    ],
  };
}

export function getDemoMeta(): DemoMeta | null {
  try {
    const raw = localStorage.getItem(DEMO_META_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    const treeIds = Array.isArray(record.treeIds)
      ? record.treeIds.filter((id): id is string => typeof id === "string")
      : [];
    return {
      treeIds,
      seededLifetimeXp:
        typeof record.seededLifetimeXp === "number"
          ? Math.max(0, record.seededLifetimeXp)
          : 0,
      seededSpendableXp:
        typeof record.seededSpendableXp === "number"
          ? Math.max(0, record.seededSpendableXp)
          : 0,
      seededAt:
        typeof record.seededAt === "number" ? record.seededAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function isDemoActive(): boolean {
  return getDemoMeta() !== null;
}

export function isDemoBannerVisible(): boolean {
  if (!isDemoActive()) return false;
  try {
    return localStorage.getItem(DEMO_BANNER_STORAGE_KEY) !== "1";
  } catch {
    return false;
  }
}

export function dismissDemoBanner(): void {
  try {
    localStorage.setItem(DEMO_BANNER_STORAGE_KEY, "1");
  } catch {
    // Dismissal is a convenience; never block the app on storage failures.
  }
}

/** Remove the demo marker and banner state. User trees are untouched. */
export function clearDemoStorage(): void {
  try {
    localStorage.removeItem(DEMO_META_STORAGE_KEY);
    localStorage.removeItem(DEMO_BANNER_STORAGE_KEY);
  } catch {
    // Ignore storage failures.
  }
}

function hasExistingLoreTreeData(): boolean {
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key) continue;
      if (OWNED_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))) {
        return true;
      }
    }
  } catch {
    // If storage cannot be read, do not seed anything.
    return true;
  }
  return false;
}

let checkedThisLoad = false;

/**
 * Seed the demo workspace once per page load, and only for a completely empty
 * browser. Existing users are never migrated, overwritten, or re-seeded.
 */
export function ensureDemoWorkspace(): void {
  if (checkedThisLoad) return;
  checkedThisLoad = true;

  try {
    if (hasExistingLoreTreeData()) return;

    const now = Date.now();
    const library = buildDemoLibrary(now);
    const meta: DemoMeta = {
      treeIds: library.trees.map((tree) => tree.id),
      seededLifetimeXp: SEEDED_LIFETIME_XP,
      seededSpendableXp: SEEDED_SPENDABLE_XP,
      seededAt: now,
    };

    saveTreeLibrary(library);
    saveProgressMap(buildDemoProgress());
    saveProfile(buildDemoProfile());
    localStorage.setItem(DEMO_META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // A failed seed must never block a normal (empty) launch.
  }
}
