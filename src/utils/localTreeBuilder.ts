// Zero-quota instant local SkillTree builder (< 200ms).
//
// Converts YouTube playlists, chaptered single videos, or structured
// Markdown / numbered outlines into a multi-phase branching DAG Blueprint
// without calling any external AI provider.

import type { SkillChapter, SkillNode, SkillTree } from "../types/tree";
import {
  assignDistinctPhaseColors,
  breakLinearChainsIntoParallelBranches,
} from "./blueprintHelpers";
import { pruneTreePrerequisites } from "./layout";
import { getPhasePaletteToken } from "./phaseColors";
import { normalizeSkillTree } from "./tree";
import type { ChapterMarker, PlaylistVideo } from "./aiGenerator";
import type { ExtractedSourceDoc } from "./docExtractor";
import type { CheckpointOutlinePhase } from "./generationCheckpoint";

export type LocalTopologyMode =
  | "smart-branching"
  | "parallel-phases"
  | "sequential"
  | "open-sandbox";

export type MultiSourceGroupingMode =
  | "one-phase-per-source"
  | "merge-by-topics";

const BOSS_TITLE_PATTERN =
  /\b(?:capstone|final\s+project|final\s+review|final\s+exam|mock\s+test|boss|grand\s+project|comprehensive\s+review)\b/i;

/**
 * Re-wire prerequisites across an entire SkillTree according to the chosen
 * topology mode (used by both local generation and Blueprint Preview).
 */
export function rewireTreeTopology(
  tree: SkillTree,
  mode: LocalTopologyMode
): SkillTree {
  const nodes = tree.nodes.map((n) => ({ ...n, prerequisites: [] as string[] }));
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const chapters = tree.chapters ?? [];

  if (mode === "open-sandbox") {
    return pruneTreePrerequisites({ ...tree, nodes, edges: [] });
  }

  if (mode === "sequential") {
    const orderedIds: string[] = [];
    const seen = new Set<string>();
    for (const ch of chapters) {
      for (const id of ch.nodeIds) {
        if (nodeById.has(id) && !seen.has(id)) {
          orderedIds.push(id);
          seen.add(id);
        }
      }
    }
    for (const n of nodes) {
      if (!seen.has(n.id)) orderedIds.push(n.id);
    }
    for (let i = 1; i < orderedIds.length; i += 1) {
      const target = nodeById.get(orderedIds[i]);
      if (target) target.prerequisites = [orderedIds[i - 1]];
    }
    return pruneTreePrerequisites({ ...tree, nodes, edges: [] });
  }

  // smart-branching OR parallel-phases
  const groups: string[][] = [];
  const seen = new Set<string>();
  for (const ch of chapters) {
    const ids = ch.nodeIds.filter((id) => nodeById.has(id));
    if (ids.length > 0) {
      groups.push(ids);
      ids.forEach((id) => seen.add(id));
    }
  }
  const rest = nodes.filter((n) => !seen.has(n.id)).map((n) => n.id);
  if (rest.length > 0) groups.push(rest);

  let prevPhaseAnchor: string | null = null;
  for (let gIdx = 0; gIdx < groups.length; gIdx += 1) {
    const ids = groups[gIdx];
    for (let i = 0; i < ids.length; i += 1) {
      const node = nodeById.get(ids[i]);
      if (!node) continue;
      if (i === 0) {
        node.prerequisites =
          mode === "smart-branching" && prevPhaseAnchor
            ? [prevPhaseAnchor]
            : [];
      } else {
        const parentPos = Math.floor((i - 1) / 3) * 3;
        const parentId = ids[parentPos] ?? ids[0];
        if (parentId && parentId !== node.id) {
          node.prerequisites = [parentId];
        }
      }
    }
    prevPhaseAnchor = ids[0] ?? prevPhaseAnchor;
  }

  return pruneTreePrerequisites({ ...tree, nodes, edges: [] });
}

const PRACTICE_TITLE_PATTERN =
  /(?:leetcode|\blc\b\s*#?\d*|\bproblem\b|\bexercise\b|\bpractice\b|\bchallenge\b|\bsolution\b|\bquestion\b|\bquiz\b|\bcontest\b|\bhw\b|\bhomework\b|\bq\.?\s*\d+\b|#\d+)/i;

const TOPIC_BUCKETS: Array<{ title: string; pattern: RegExp }> = [
  {
    title: "Setup & Foundations",
    pattern:
      /\b(?:intro|introduction|setup|install|overview|basics|fundamentals|getting started|environment|complexity|big\s*o)\b/i,
  },
  {
    title: "Arrays, Strings & Hashing",
    pattern:
      /\b(?:array|string|hash(?:ing|map|set)?|matrix|grid|prefix\s*sum|kadane)\b/i,
  },
  {
    title: "Two Pointers & Sliding Window",
    pattern: /\b(?:two\s*pointer|sliding\s*window|subarray|substring)\b/i,
  },
  {
    title: "Stacks & Queues",
    pattern: /\b(?:stack|queue|deque|monotonic|priority\s*queue|parenthes)\b/i,
  },
  {
    title: "Binary Search & Sorting",
    pattern:
      /\b(?:binary\s*search|sort(?:ing)?|merge\s*sort|quick\s*sort|cyclic\s*sort)\b/i,
  },
  {
    title: "Linked Lists",
    pattern: /\b(?:linked\s*list|fast\s*(?:&|and)\s*slow|cycle\s*detection|lru)\b/i,
  },
  {
    title: "Trees & Binary Search Trees",
    pattern:
      /\b(?:binary\s*tree|\bbst\b|tree\s*traversal|segment\s*tree|fenwick|avl|dfs|bfs)\b/i,
  },
  {
    title: "Heaps & Tries",
    pattern: /\b(?:heap|min\s*heap|max\s*heap|trie|prefix\s*tree)\b/i,
  },
  {
    title: "Recursion & Backtracking",
    pattern:
      /\b(?:recursion|recursive|backtrack|permutation|combination|subset|n[- ]?queens|sudoku)\b/i,
  },
  {
    title: "Graphs & Shortest Paths",
    pattern:
      /\b(?:graph|dijkstra|bellman|floyd|topological|union\s*find|disjoint|kruskal|prim|mst|scc|bipartite|shortest\s*path)\b/i,
  },
  {
    title: "Dynamic Programming",
    pattern:
      /\b(?:dp|dynamic\s*programming|memoization|tabulation|knapsack|lcs|lis|coin\s*change|state\s*transition)\b/i,
  },
  {
    title: "Greedy & Intervals",
    pattern: /\b(?:greedy|interval|merge\s*interval|scheduling|huffman)\b/i,
  },
  {
    title: "Bit Manipulation & Math",
    pattern:
      /\b(?:bit\s*manip|bitwise|xor|modular|prime|sieve|gcd|combinatorics|number\s*theory|math)\b/i,
  },
  {
    title: "SQL & Databases",
    pattern:
      /\b(?:sql|database|query|join|index|normalization|acid|postgres|mongodb|schema)\b/i,
  },
  {
    title: "System Design & Architecture",
    pattern:
      /\b(?:system\s*design|load\s*balanc|cach(?:e|ing)|sharding|microservice|kafka|concurrency|thread|distributed)\b/i,
  },
  {
    title: "Frontend & Web UI",
    pattern:
      /\b(?:html|css|react|dom|component|hook|state|typescript|javascript|tailwind|next\.?js|vue)\b/i,
  },
  {
    title: "Backend & APIs",
    pattern:
      /\b(?:api|rest|graphql|express|node\.?js|auth|jwt|oauth|server|docker|kubernetes)\b/i,
  },
  {
    title: "AI & Machine Learning",
    pattern:
      /\b(?:neural|transformer|attention|gradient|regression|classification|pytorch|tensorflow|llm|rag|embedding)\b/i,
  },
];

function slugifyId(text: string): string {
  return (
    text
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "skill"
  );
}

function durationXp(durationSec: number): number {
  const min = Math.max(0, durationSec) / 60;
  return Math.min(120, Math.max(50, 55 + Math.round(min * 1.4)));
}

function extractExplicitPrefix(title: string): string | null {
  const bracketed = title.match(/^\[([^\]]{2,32})\]/);
  if (bracketed) return bracketed[1].trim();

  const colonMatch = title.match(
    /^([A-Za-z0-9 &/+]{2,28}):\s+.+/
  );
  if (colonMatch) {
    const prefix = colonMatch[1].trim();
    if (!/^(?:day|episode|ep|lec|lecture|video|vid|part|l|v)\s*#?\d+$/i.test(prefix)) {
      return prefix;
    }
  }

  const moduleMatch = title.match(
    /^((?:Module|Unit|Section|Week|Chapter)\s*\d+)/i
  );
  if (moduleMatch) return moduleMatch[1].trim();

  return null;
}

function classifyTopicTitle(title: string): string | null {
  const explicit = extractExplicitPrefix(title);
  if (explicit) return explicit;

  for (const bucket of TOPIC_BUCKETS) {
    if (bucket.pattern.test(title)) {
      return bucket.title;
    }
  }
  return null;
}

interface LocalVideoCluster {
  id: string;
  title: string;
  videos: PlaylistVideo[];
}

function clusterPlaylistVideos(
  videos: PlaylistVideo[],
  maxPerPhaseOverride?: number
): LocalVideoCluster[] {
  if (videos.length === 0) return [];
  const targetMaxPerPhase =
    maxPerPhaseOverride && maxPerPhaseOverride >= 8
      ? maxPerPhaseOverride
      : videos.length > 150
        ? 25
        : 22;

  // Group contiguous runs or semantic topic buckets while keeping playlist
  // progression natural.
  const tagged = videos.map((v) => ({
    video: v,
    topic: classifyTopicTitle(v.title),
  }));

  const recognizedRatio =
    tagged.filter((t) => t.topic !== null).length / Math.max(1, tagged.length);

  const rawClusters: Array<{ title: string; videos: PlaylistVideo[] }> = [];

  if (recognizedRatio >= 0.35) {
    let currentTopic: string | null = null;
    for (const entry of tagged) {
      const resolvedTopic: string = entry.topic ?? currentTopic ?? "Core Track";
      if (
        rawClusters.length > 0 &&
        rawClusters[rawClusters.length - 1].title === resolvedTopic
      ) {
        rawClusters[rawClusters.length - 1].videos.push(entry.video);
      } else {
        rawClusters.push({ title: resolvedTopic, videos: [entry.video] });
      }
      currentTopic = resolvedTopic;
    }

    // Merge tiny consecutive singletons (< 4 videos) unless few clusters exist
    const merged: Array<{ title: string; videos: PlaylistVideo[] }> = [];
    for (const cluster of rawClusters) {
      if (
        merged.length > 0 &&
        cluster.videos.length <= 2 &&
        merged[merged.length - 1].videos.length + cluster.videos.length <=
          targetMaxPerPhase
      ) {
        merged[merged.length - 1].videos.push(...cluster.videos);
      } else {
        merged.push({ title: cluster.title, videos: [...cluster.videos] });
      }
    }
    rawClusters.length = 0;
    rawClusters.push(...merged);
  } else {
    // Generic titles ("Lecture 1", "Day 4", etc.): balanced 18–24 video chapters.
    const chunkSize = Math.min(24, Math.max(18, Math.ceil(videos.length / Math.max(1, Math.round(videos.length / 20)))));
    for (let i = 0; i < videos.length; i += chunkSize) {
      const slice = videos.slice(i, i + chunkSize);
      rawClusters.push({
        title: `Module ${rawClusters.length + 1} (Videos ${slice[0].index}–${slice[slice.length - 1].index})`,
        videos: slice,
      });
    }
  }

  // Split any oversized cluster into balanced parts so Phase Grid stays tidy.
  const finalClusters: LocalVideoCluster[] = [];
  for (const cluster of rawClusters) {
    if (cluster.videos.length <= targetMaxPerPhase) {
      finalClusters.push({
        id: `phase-${finalClusters.length + 1}`,
        title: cluster.title,
        videos: cluster.videos,
      });
      continue;
    }
    const parts = Math.ceil(cluster.videos.length / targetMaxPerPhase);
    const perPart = Math.ceil(cluster.videos.length / parts);
    for (let i = 0; i < parts; i += 1) {
      const slice = cluster.videos.slice(i * perPart, (i + 1) * perPart);
      if (slice.length === 0) continue;
      finalClusters.push({
        id: `phase-${finalClusters.length + 1}`,
        title: parts > 1 ? `${cluster.title} (${i + 1}/${parts})` : cluster.title,
        videos: slice,
      });
    }
  }

  return finalClusters;
}

/**
 * Partition a playlist into topical colored Phase Zones locally in < 20ms.
 * Used both as an instant Pass 1/2 alternative for 100+ video playlists
 * and as automatic fallback when an AI outline pass hits 504 / timeout.
 */
export function buildLocalPhaseOutline(
  videos: PlaylistVideo[],
  maxVideosPerPhase = 30
): CheckpointOutlinePhase[] {
  const clusters = clusterPlaylistVideos(videos, maxVideosPerPhase);
  return clusters.map((cluster, idx) => {
    const indexes = cluster.videos.map((v) => v.index);
    const range =
      indexes.length > 0
        ? `${indexes[0]}–${indexes[indexes.length - 1]}`
        : undefined;
    return {
      id: cluster.id,
      title: cluster.title,
      colorToken: getPhasePaletteToken(idx),
      videoIndexes: indexes,
      ...(range ? { videoRangeLabel: range } : {}),
    };
  });
}

/**
 * Build a multi-phase branching DAG locally from a YouTube playlist with
 * zero AI calls (< 200ms even on 300–500 videos).
 */
export function buildLocalPlaylistTree(params: {
  playlistId: string;
  title: string;
  author?: string;
  videos: PlaylistVideo[];
}): SkillTree {
  const { playlistId, title, videos } = params;
  const clusters = clusterPlaylistVideos(videos);
  const allNodes: SkillNode[] = [];
  const chapters: SkillChapter[] = [];
  let prevPhaseAnchorId: string | null = null;

  clusters.forEach((cluster, pIdx) => {
    const phaseNodeIds: string[] = [];
    const phaseNodes: SkillNode[] = cluster.videos.map((v) => {
      const id = `v${v.index}-${slugifyId(v.title)}`;
      const url = `https://www.youtube.com/watch?v=${v.videoId}`;
      const isPractice = PRACTICE_TITLE_PATTERN.test(v.title);
      phaseNodeIds.push(id);
      return {
        id,
        title: v.title,
        description: `${
          isPractice ? "Practice & apply" : "Core lesson"
        } from ${cluster.title}${params.author ? ` (${params.author})` : ""}.`,
        xp: durationXp(v.durationSeconds),
        prerequisites: [],
        status: "Locked",
        notes: "",
        links: [],
        resourceUrl: url,
        videoUrl: url,
        videoId: v.videoId,
        videoTitle: v.title,
        videoStartSec: 0,
        ...(BOSS_TITLE_PATTERN.test(v.title) ? { isBoss: true } : {}),
        ...(v.durationSeconds > 0 ? { videoEndSec: v.durationSeconds } : {}),
      };
    });

    // Branch practice items in parallel (up to 3 siblings per concept anchor)
    let activeConceptId: string | null = null;
    let practiceCountOnConcept = 0;

    for (let i = 0; i < phaseNodes.length; i += 1) {
      const node = phaseNodes[i];
      const video = cluster.videos[i];
      const isPractice = PRACTICE_TITLE_PATTERN.test(video.title);

      if (i === 0) {
        if (prevPhaseAnchorId) {
          node.prerequisites = [prevPhaseAnchorId];
        }
        activeConceptId = node.id;
        practiceCountOnConcept = 0;
        continue;
      }

      if (!isPractice) {
        const parentId = activeConceptId ?? phaseNodes[i - 1].id;
        node.prerequisites = [parentId];
        activeConceptId = node.id;
        practiceCountOnConcept = 0;
      } else {
        // Fan 2-4 practice items in parallel under activeConceptId before stepping
        if (!activeConceptId || practiceCountOnConcept >= 3) {
          const anchorIdx = Math.max(0, i - 1);
          activeConceptId = phaseNodes[anchorIdx].id;
          practiceCountOnConcept = 0;
        }
        node.prerequisites = [activeConceptId];
        practiceCountOnConcept += 1;
      }
    }

    // Ensure no chain > 5 inside this cluster
    const broken = breakLinearChainsIntoParallelBranches(
      {
        id: `${playlistId}-${cluster.id}`,
        title: cluster.title,
        nodes: phaseNodes,
        edges: [],
      },
      5
    );

    const externalRootPrereqs =
      prevPhaseAnchorId && phaseNodes[0] ? [prevPhaseAnchorId] : [];
    const adjustedNodes = broken.tree.nodes.map((node, idx) =>
      idx === 0 && externalRootPrereqs.length > 0 && node.prerequisites.length === 0
        ? { ...node, prerequisites: externalRootPrereqs }
        : node
    );

    allNodes.push(...adjustedNodes);
    chapters.push({
      id: cluster.id,
      title: cluster.title,
      colorToken: getPhasePaletteToken(pIdx),
      nodeIds: adjustedNodes.map((n) => n.id),
    });

    const conceptTail =
      [...adjustedNodes]
        .reverse()
        .find((n) => !PRACTICE_TITLE_PATTERN.test(n.title)) ??
      adjustedNodes[adjustedNodes.length - 1];
    prevPhaseAnchorId = conceptTail?.id ?? prevPhaseAnchorId;
  });

  if (allNodes.length > 0) {
    allNodes[0] = { ...allNodes[0], prerequisites: [] };
  }

  const rebuilt = pruneTreePrerequisites({
    id: `local-playlist-${playlistId || slugifyId(title)}`,
    title: `${title} (Local Plan)`,
    nodes: allNodes,
    edges: [],
    chapters,
  });

  return assignDistinctPhaseColors(rebuilt);
}

/**
 * Build a multi-phase branching DAG locally from a chaptered single video.
 */
export function buildLocalVideoChaptersTree(params: {
  videoId: string;
  title: string;
  channelName?: string;
  durationSec?: number;
  chapters: ChapterMarker[];
}): SkillTree {
  const sorted = [...params.chapters].sort((a, b) => a.seconds - b.seconds);
  if (sorted.length === 0) {
    return buildLocalOutlineTree({
      title: params.title,
      sourceText: `1. ${params.title}`,
      videoId: params.videoId,
      durationSec: params.durationSec,
    });
  }

  const groupSize = sorted.length > 24 ? 6 : Math.max(3, Math.ceil(sorted.length / 4));
  const nodes: SkillNode[] = [];
  const treeChapters: SkillChapter[] = [];
  let prevAnchorId: string | null = null;

  for (let start = 0; start < sorted.length; start += groupSize) {
    const slice = sorted.slice(start, start + groupSize);
    const phaseIdx = treeChapters.length;
    const phaseId = `phase-${phaseIdx + 1}`;
    const phaseNodeIds: string[] = [];

    slice.forEach((ch, idx) => {
      const globalIdx = start + idx;
      const nextCh = sorted[globalIdx + 1];
      const endSec = nextCh
        ? nextCh.seconds
        : params.durationSec && params.durationSec > ch.seconds
          ? params.durationSec
          : undefined;
      const watchUrl = `https://www.youtube.com/watch?v=${params.videoId}${
        ch.seconds > 0 ? `&t=${ch.seconds}` : ""
      }`;
      const id = `ch-${globalIdx + 1}-${slugifyId(ch.topic)}`;
      phaseNodeIds.push(id);

      const prereqs: string[] = [];
      if (idx === 0) {
        if (prevAnchorId) prereqs.push(prevAnchorId);
      } else {
        // Fan sub-chapters off the phase's opening chapter in 2-3 wide branches
        const branchParentIdx = Math.floor((idx - 1) / 3) * 3;
        prereqs.push(phaseNodeIds[branchParentIdx] ?? phaseNodeIds[0]);
      }

      nodes.push({
        id,
        title: ch.topic,
        description: `Video segment from "${params.title}"${
          params.channelName ? ` by ${params.channelName}` : ""
        }.`,
        xp: endSec
          ? durationXp(Math.max(120, endSec - ch.seconds))
          : 80,
        prerequisites: prereqs,
        status: "Locked",
        notes: "",
        links: [],
        resourceUrl: watchUrl,
        videoUrl: watchUrl,
        videoId: params.videoId,
        videoTitle: params.title,
        videoStartSec: ch.seconds,
        ...(endSec !== undefined ? { videoEndSec: endSec } : {}),
      });
    });

    treeChapters.push({
      id: phaseId,
      title: slice[0].topic.slice(0, 32),
      colorToken: getPhasePaletteToken(phaseIdx),
      nodeIds: phaseNodeIds,
    });
    prevAnchorId = phaseNodeIds[0] ?? prevAnchorId;
  }

  return assignDistinctPhaseColors(
    pruneTreePrerequisites({
      id: `local-video-${params.videoId}`,
      title: `${params.title} (Local Plan)`,
      nodes,
      edges: [],
      chapters: treeChapters,
    })
  );
}

function parseInlineSkillTags(rawLine: string): {
  title: string;
  xp?: number;
  isBoss?: boolean;
  prereqNames: string[];
  pdfPages?: [number, number];
  resourceUrl?: string;
} {
  let working = rawLine.trim();
  let xp: number | undefined;
  let isBoss = false;
  let pdfPages: [number, number] | undefined;
  let resourceUrl: string | undefined;
  const prereqNames: string[] = [];

  working = working.replace(/\[boss\]/gi, () => {
    isBoss = true;
    return "";
  });

  working = working.replace(/\[(\d+)\s*xp\]/gi, (_m, val: string) => {
    const n = Number(val);
    if (Number.isFinite(n) && n > 0) xp = Math.min(1000, Math.max(10, Math.round(n)));
    return "";
  });

  working = working.replace(/\[p\.?\s*(\d+)(?:\s*[-–—]\s*(\d+))?\]/gi, (_m, start: string, end?: string) => {
    const s = Math.max(1, Number(start));
    const e = end ? Math.max(s, Number(end)) : s;
    pdfPages = [s, e];
    return "";
  });

  working = working.replace(/\[url:\s*([^\]]+)\]/gi, (_m, url: string) => {
    const clean = url.trim();
    if (/^https?:\/\//i.test(clean)) resourceUrl = clean;
    return "";
  });

  working = working.replace(/\(req:\s*([^)]+)\)/gi, (_m, list: string) => {
    for (const item of list.split(",")) {
      const clean = item.trim();
      if (clean) prereqNames.push(clean);
    }
    return "";
  });

  const title = working.replace(/\s+/g, " ").trim();
  return { title: title || rawLine.trim(), xp, isBoss, prereqNames, pdfPages, resourceUrl };
}

/**
 * Build a branching DAG locally from Markdown headings, indented sub-quests,
 * inline tags (`[boss]`, `[150xp]`, `(req: A, B)`, `[p. 4-9]`, `[url: ...]`),
 * and `=== SOURCE ... ===` boundaries with zero API calls.
 */
export function buildLocalOutlineTree(params: {
  title?: string;
  sourceText: string;
  videoId?: string;
  durationSec?: number;
  topology?: LocalTopologyMode;
}): SkillTree {
  interface DraftSkill {
    title: string;
    description: string;
    subQuests: string[];
    xp?: number;
    isBoss?: boolean;
    prereqNames: string[];
    pdfPages?: [number, number];
    resourceUrl?: string;
  }
  const phases: Array<{ title: string; skills: DraftSkill[] }> = [];
  let activePhase: { title: string; skills: DraftSkill[] } = {
    title: "Core Curriculum",
    skills: [],
  };
  let activeSkill: DraftSkill | null = null;
  let hasExplicitH2 = false;

  const rawLines = params.sourceText.split(/\r?\n/);
  for (const rawLine of rawLines) {
    if (!rawLine.trim()) continue;
    const indent = rawLine.match(/^(\s*)/)?.[1].length ?? 0;
    const trimmed = rawLine.trim();

    if (/^---\s*Page\s+\d+\s*---$/i.test(trimmed)) continue;

    const sourceBanner = trimmed.match(
      /^===\s*(?:SOURCE|VIDEO|PLAYLIST)\s+\d+:\s*(.+?)\s*===$/i
    );
    if (sourceBanner) {
      if (activePhase.skills.length > 0) phases.push(activePhase);
      activePhase = { title: sourceBanner[1].trim(), skills: [] };
      activeSkill = null;
      continue;
    }

    const h1 = trimmed.match(/^#\s+(.+)$/);
    if (h1) {
      if (activePhase.skills.length > 0) phases.push(activePhase);
      activePhase = { title: h1[1].trim(), skills: [] };
      activeSkill = null;
      continue;
    }

    const hasH1 = rawLines.some((l) => /^#\s+/.test(l.trim()));
    const h2 = trimmed.match(/^#{2,3}\s+(.+)$/);
    if (h2) {
      if (!hasH1) {
        if (activePhase.skills.length > 0) phases.push(activePhase);
        activePhase = { title: h2[1].trim(), skills: [] };
        activeSkill = null;
        continue;
      }
      hasExplicitH2 = true;
      const parsed = parseInlineSkillTags(h2[1]);
      activeSkill = {
        ...parsed,
        description: "",
        subQuests: [],
      };
      activePhase.skills.push(activeSkill);
      continue;
    }

    const bulletMatch = trimmed.match(/^(?:\d+(?:\.\d+)*[.):-]|\*|-|•)\s+(.+)$/);
    if (bulletMatch) {
      if (indent >= 2 && activeSkill) {
        if (activeSkill.subQuests.length < 10) {
          activeSkill.subQuests.push(bulletMatch[1].trim());
        }
        continue;
      }
      if (!hasExplicitH2 || !activeSkill) {
        const parsed = parseInlineSkillTags(bulletMatch[1]);
        activeSkill = {
          ...parsed,
          description: "",
          subQuests: [],
        };
        activePhase.skills.push(activeSkill);
        continue;
      }
      if (activeSkill.subQuests.length < 10) {
        activeSkill.subQuests.push(bulletMatch[1].trim());
      }
      continue;
    }

    if (activeSkill) {
      activeSkill.description = activeSkill.description
        ? `${activeSkill.description} ${trimmed}`
        : trimmed;
    } else {
      const parsed = parseInlineSkillTags(trimmed);
      if (parsed.title.length >= 2 && parsed.title.length <= 160) {
        activeSkill = {
          ...parsed,
          description: "",
          subQuests: [],
        };
        activePhase.skills.push(activeSkill);
      }
    }
  }
  if (activePhase.skills.length > 0) phases.push(activePhase);

  if (phases.length === 0) {
    phases.push({
      title: "Module 1",
      skills: [
        {
          title: params.title?.trim() || "Foundational Concept",
          description: "",
          subQuests: [],
          prereqNames: [],
        },
      ],
    });
  }

  const nodes: SkillNode[] = [];
  const chapters: SkillChapter[] = [];
  const seenIds = new Set<string>();
  const idByTitleLower = new Map<string, string>();
  const prereqRequests = new Map<string, string[]>();

  phases.forEach((phase, pIdx) => {
    const phaseNodeIds: string[] = [];
    phase.skills.forEach((skill) => {
      const baseId = slugifyId(skill.title);
      let id = baseId;
      let suffix = 2;
      while (seenIds.has(id)) {
        id = `${baseId}-${suffix}`;
        suffix += 1;
      }
      seenIds.add(id);
      phaseNodeIds.push(id);
      idByTitleLower.set(skill.title.toLowerCase(), id);
      if (skill.prereqNames.length > 0) {
        prereqRequests.set(id, skill.prereqNames);
      }

      const watchUrl =
        skill.resourceUrl ??
        (params.videoId ? `https://www.youtube.com/watch?v=${params.videoId}` : "");
      nodes.push({
        id,
        title: skill.title,
        description: skill.description || `Core topic under ${phase.title}.`,
        xp: skill.xp ?? (skill.isBoss ? 250 : 100),
        prerequisites: [],
        status: "Locked",
        notes: skill.description || "",
        links: [],
        resourceUrl: watchUrl,
        ...(skill.isBoss || BOSS_TITLE_PATTERN.test(skill.title)
          ? { isBoss: true }
          : {}),
        ...(skill.pdfPages ? { pdfPages: skill.pdfPages } : {}),
        ...(skill.subQuests.length > 0
          ? {
              subQuests: skill.subQuests.map((sqTitle, sqIdx) => ({
                id: `${id}-sq-${sqIdx + 1}`,
                text: sqTitle,
                done: false,
              })),
            }
          : {}),
        ...(params.videoId
          ? {
              videoId: params.videoId,
              videoUrl: watchUrl,
              videoTitle: params.title,
            }
          : {}),
      });
    });

    chapters.push({
      id: `phase-${pIdx + 1}`,
      title: phase.title,
      colorToken: getPhasePaletteToken(pIdx),
      nodeIds: phaseNodeIds,
    });
  });

  const rawTree: SkillTree = {
    id: `local-outline-${Date.now()}`,
    title: params.title?.trim() || `${phases[0].title} Study Plan`,
    nodes,
    edges: [],
    chapters,
  };

  const wired = rewireTreeTopology(
    rawTree,
    params.topology ?? "smart-branching"
  );

  // Overlay explicit `(req: Skill A, Skill B)` prerequisite links cleanly.
  if (prereqRequests.size > 0) {
    const nodeMap = new Map(wired.nodes.map((n) => [n.id, n]));
    for (const [nodeId, names] of prereqRequests.entries()) {
      const target = nodeMap.get(nodeId);
      if (!target) continue;
      const resolved = names
        .map((name) => idByTitleLower.get(name.toLowerCase()))
        .filter((id): id is string => Boolean(id && id !== nodeId));
      if (resolved.length > 0) {
        target.prerequisites = Array.from(new Set(resolved));
      }
    }
  }

  const normalized = normalizeSkillTree(wired) ?? wired;
  return assignDistinctPhaseColors(pruneTreePrerequisites(normalized));
}

/**
 * Build a local SkillTree from a PDF `ExtractedSourceDoc`.
 * Uses Level-1/2/3 bookmarks when available; otherwise applies heading and
 * numbered-problem heuristics with exact page citations.
 */
export function buildLocalPdfTree(
  doc: ExtractedSourceDoc,
  topology: LocalTopologyMode = "smart-branching"
): SkillTree {
  const baseTitle = doc.fileName.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim();
  const hasRichOutline = doc.outline.length >= 2;

  if (hasRichOutline) {
    const chapters: SkillChapter[] = [];
    const nodes: SkillNode[] = [];
    const seenIds = new Set<string>();
    let activeChapter: SkillChapter | null = null;
    let activeSkill: SkillNode | null = null;

    const sorted = [...doc.outline];
    sorted.forEach((entry, idx) => {
      const level = entry.level ?? 1;
      const nextSameOrHigher = sorted
        .slice(idx + 1)
        .find((other) => (other.level ?? 1) <= Math.max(2, level));
      const startPage = Math.max(1, entry.pageNumber);
      const endPage = nextSameOrHigher
        ? Math.max(startPage, nextSameOrHigher.pageNumber - 1)
        : Math.max(startPage, doc.pageCount);

      if (level <= 1) {
        activeChapter = {
          id: `phase-${chapters.length + 1}`,
          title: entry.title,
          colorToken: getPhasePaletteToken(chapters.length),
          nodeIds: [],
        };
        chapters.push(activeChapter);
        activeSkill = null;
        return;
      }

      if (level === 2) {
        if (!activeChapter) {
          activeChapter = {
            id: `phase-${chapters.length + 1}`,
            title: baseTitle || "Document",
            colorToken: getPhasePaletteToken(chapters.length),
            nodeIds: [],
          };
          chapters.push(activeChapter);
        }
        const baseId = slugifyId(entry.title);
        let id = baseId;
        let suffix = 2;
        while (seenIds.has(id)) {
          id = `${baseId}-${suffix}`;
          suffix += 1;
        }
        seenIds.add(id);
        activeSkill = {
          id,
          title: entry.title,
          description: `PDF section (p. ${startPage}${endPage > startPage ? `–${endPage}` : ""}) from ${doc.fileName}.`,
          xp: BOSS_TITLE_PATTERN.test(entry.title) ? 200 : 100,
          prerequisites: [],
          status: "Locked",
          notes: "",
          links: [],
          resourceUrl: "",
          sourceFile: doc.fileName,
          pdfPages: [startPage, endPage],
          ...(BOSS_TITLE_PATTERN.test(entry.title) ? { isBoss: true } : {}),
        };
        nodes.push(activeSkill);
        activeChapter.nodeIds.push(id);
        return;
      }

      // Level 3+: Sub-Quest on the active skill (capped at 8)
      if (activeSkill) {
        const list = activeSkill.subQuests ?? [];
        if (list.length < 8) {
          list.push({
            id: `${activeSkill.id}-sq-${list.length + 1}`,
            text: `${entry.title} (p. ${startPage})`,
            done: false,
          });
          activeSkill.subQuests = list;
        }
      }
    });

    // If the outline only had Level-1 entries, promote them to Skill Nodes cleanly.
    if (nodes.length === 0) {
      sorted.forEach((entry, idx) => {
        const next = sorted[idx + 1];
        const startPage = Math.max(1, entry.pageNumber);
        const endPage = next
          ? Math.max(startPage, next.pageNumber - 1)
          : Math.max(startPage, doc.pageCount);
        const id = `sec-${idx + 1}-${slugifyId(entry.title)}`;
        nodes.push({
          id,
          title: entry.title,
          description: `PDF section (p. ${startPage}${endPage > startPage ? `–${endPage}` : ""}) from ${doc.fileName}.`,
          xp: 100,
          prerequisites: [],
          status: "Locked",
          notes: "",
          links: [],
          resourceUrl: "",
          sourceFile: doc.fileName,
          pdfPages: [startPage, endPage],
        });
      });
      chapters.length = 0;
      const chunkSize = Math.max(3, Math.ceil(nodes.length / Math.max(1, Math.ceil(nodes.length / 8))));
      for (let i = 0; i < nodes.length; i += chunkSize) {
        const slice = nodes.slice(i, i + chunkSize);
        chapters.push({
          id: `phase-${chapters.length + 1}`,
          title: slice[0].title.slice(0, 32),
          colorToken: getPhasePaletteToken(chapters.length),
          nodeIds: slice.map((n) => n.id),
        });
      }
    }

    const cleanChapters = chapters.filter((c) => c.nodeIds.length > 0);
    return assignDistinctPhaseColors(
      rewireTreeTopology(
        {
          id: `local-pdf-${slugifyId(baseTitle)}-${Date.now()}`,
          title: baseTitle || doc.fileName,
          nodes,
          edges: [],
          chapters: cleanChapters,
        },
        topology
      )
    );
  }

  // Fallback heuristic: detect headings and numbered problems across extracted pages.
  const headingLines: string[] = [];
  for (const page of doc.pages) {
    for (const raw of page.text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      if (/^#{1,3}\s+/.test(line)) {
        headingLines.push(`${line} [p. ${page.pageNumber}]`);
      } else if (
        /^(?:chapter|unit|module|section|part)\s+\d+/i.test(line)
      ) {
        headingLines.push(`# ${line}`);
      } else if (/^\d+\.\d+\s+[A-Z]/.test(line) && line.length <= 90) {
        headingLines.push(`## ${line} [p. ${page.pageNumber}]`);
      } else if (
        /^(?:\d{1,3}\.|Q\d+\.|Problem\s+\d+:?)\s+\S/i.test(line) &&
        line.length <= 120
      ) {
        headingLines.push(`## ${line.slice(0, 80)} [p. ${page.pageNumber}]`);
      }
    }
  }

  const fallbackText =
    headingLines.length >= 2
      ? headingLines.join("\n")
      : doc.pages
          .map((p) => `## Page ${p.pageNumber} Summary [p. ${p.pageNumber}]`)
          .join("\n");

  const built = buildLocalOutlineTree({
    title: baseTitle || doc.fileName,
    sourceText: fallbackText,
    topology,
  });
  return {
    ...built,
    nodes: built.nodes.map((n) => ({ ...n, sourceFile: doc.fileName })),
  };
}

/**
 * Build a local SkillTree from a Word (.docx) `ExtractedSourceDoc`.
 * Maps H1 -> Phase, H2 -> Skill, H3 / bullet lists -> Sub-Quests (<= 8).
 */
export function buildLocalDocxTree(
  doc: ExtractedSourceDoc,
  topology: LocalTopologyMode = "smart-branching"
): SkillTree {
  const baseTitle = doc.fileName
    .replace(/\.(?:docx|md|txt)$/i, "")
    .replace(/[_-]+/g, " ")
    .trim();
  const built = buildLocalOutlineTree({
    title: baseTitle || doc.fileName,
    sourceText: doc.markdown || doc.pages.map((p) => p.text).join("\n\n"),
    topology,
  });
  return {
    ...built,
    nodes: built.nodes.map((n) => ({ ...n, sourceFile: doc.fileName })),
  };
}

/**
 * Unified multi-source No-AI tree builder supporting PDFs, Word docs,
 * Markdown/text outlines, single YouTube videos, YouTube playlists, and mixed queues.
 */
export function buildLocalMultiSourceTree(params: {
  docs?: ExtractedSourceDoc[];
  playlists?: Array<{
    playlistId: string;
    title: string;
    author?: string;
    videos: PlaylistVideo[];
  }>;
  videos?: Array<{
    videoId: string;
    title: string;
    channelName?: string;
    durationSec?: number;
    chapters: ChapterMarker[];
  }>;
  sourceText?: string;
  topology?: LocalTopologyMode;
  grouping?: MultiSourceGroupingMode;
  title?: string;
}): SkillTree {
  const topology = params.topology ?? "smart-branching";
  const grouping = params.grouping ?? "one-phase-per-source";
  const parts: SkillTree[] = [];

  for (const doc of params.docs ?? []) {
    parts.push(
      doc.kind === "pdf"
        ? buildLocalPdfTree(doc, topology)
        : buildLocalDocxTree(doc, topology)
    );
  }
  for (const pl of params.playlists ?? []) {
    if (pl.videos.length > 0) {
      parts.push(
        rewireTreeTopology(
          buildLocalPlaylistTree({
            playlistId: pl.playlistId,
            title: pl.title,
            author: pl.author,
            videos: pl.videos,
          }),
          topology
        )
      );
    }
  }
  for (const vid of params.videos ?? []) {
    parts.push(
      rewireTreeTopology(
        buildLocalVideoChaptersTree(vid),
        topology
      )
    );
  }
  if (parts.length === 0 && params.sourceText?.trim()) {
    return buildLocalOutlineTree({
      title: params.title,
      sourceText: params.sourceText,
      topology,
    });
  }
  if (parts.length === 1) {
    return parts[0];
  }

  // Merge multiple sources into one SkillTree cleanly.
  const mergedNodes: SkillNode[] = [];
  const mergedChapters: SkillChapter[] = [];
  const seenIds = new Set<string>();

  parts.forEach((part, sIdx) => {
    const idMap = new Map<string, string>();
    const partNodes: SkillNode[] = part.nodes.map((node) => {
      let id = `s${sIdx + 1}-${node.id}`;
      let suffix = 2;
      while (seenIds.has(id)) {
        id = `s${sIdx + 1}-${node.id}-${suffix}`;
        suffix += 1;
      }
      seenIds.add(id);
      idMap.set(node.id, id);
      return { ...node, id, prerequisites: [] };
    });
    mergedNodes.push(...partNodes);

    if (grouping === "one-phase-per-source") {
      mergedChapters.push({
        id: `phase-${mergedChapters.length + 1}`,
        title: part.title.replace(/\s*\(Local Plan\)$/i, "").slice(0, 42),
        colorToken: getPhasePaletteToken(mergedChapters.length),
        nodeIds: partNodes.map((n) => n.id),
      });
    } else {
      for (const ch of part.chapters ?? []) {
        const mappedIds = ch.nodeIds
          .map((oldId) => idMap.get(oldId))
          .filter((id): id is string => Boolean(id));
        if (mappedIds.length > 0) {
          mergedChapters.push({
            id: `phase-${mergedChapters.length + 1}`,
            title: ch.title,
            colorToken: getPhasePaletteToken(mergedChapters.length),
            nodeIds: mappedIds,
          });
        }
      }
    }
  });

  return assignDistinctPhaseColors(
    rewireTreeTopology(
      {
        id: `local-multi-${Date.now()}`,
        title:
          params.title?.trim() ||
          `${parts[0].title.replace(/\s*\(Local Plan\)$/i, "")} + ${parts.length - 1} more`,
        nodes: mergedNodes,
        edges: [],
        chapters: mergedChapters,
      },
      topology
    )
  );
}
