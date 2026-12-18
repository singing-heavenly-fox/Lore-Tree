// Dependency-path tracing for the skill graph.
//
// Returns the ancestor chain (root -> target) and the immediate next unlocks
// (target -> direct children). Cycle-safe and memoized per nodes array.
import type { SkillEdge, SkillNode } from "../types/tree";

export interface PathTrace {
  ancestorNodeIds: Set<string>;
  ancestorEdgeIds: Set<string>;
  nextUnlockNodeIds: Set<string>;
  nextUnlockEdgeIds: Set<string>;
  /** Ancestors plus the focused node. */
  pathNodeIds: Set<string>;
}

export function edgeTraceId(source: string, target: string): string {
  return `${source}->${target}`;
}

interface CacheEntry {
  edgesRef: SkillEdge[];
  byTarget: Map<string, PathTrace>;
}

const CACHE = new WeakMap<SkillNode[], CacheEntry>();

function buildPathTrace(
  targetNodeId: string,
  nodes: SkillNode[],
  edges: SkillEdge[]
): PathTrace {
  const nodeIds = new Set(nodes.map((node) => node.id));
  const parents = new Map<string, Set<string>>();
  const children = new Map<string, Set<string>>();

  const addRelation = (source: string, target: string) => {
    if (!nodeIds.has(source) || !nodeIds.has(target) || source === target) {
      return;
    }
    const parentSet = parents.get(target) ?? new Set<string>();
    parentSet.add(source);
    parents.set(target, parentSet);
    const childSet = children.get(source) ?? new Set<string>();
    childSet.add(target);
    children.set(source, childSet);
  };

  for (const node of nodes) {
    for (const prerequisite of node.prerequisites) {
      addRelation(prerequisite, node.id);
    }
  }
  for (const edge of edges) {
    addRelation(edge.source, edge.target);
  }

  const ancestorNodeIds = new Set<string>();
  const stack = [...(parents.get(targetNodeId) ?? [])];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || ancestorNodeIds.has(current)) continue;
    if (current === targetNodeId) continue;
    ancestorNodeIds.add(current);
    for (const parent of parents.get(current) ?? []) {
      stack.push(parent);
    }
  }

  const pathNodeIds = new Set(ancestorNodeIds);
  pathNodeIds.add(targetNodeId);

  const ancestorEdgeIds = new Set<string>();
  for (const [child, parentSet] of parents) {
    if (!pathNodeIds.has(child)) continue;
    for (const parent of parentSet) {
      if (pathNodeIds.has(parent)) {
        ancestorEdgeIds.add(edgeTraceId(parent, child));
      }
    }
  }

  const nextUnlockNodeIds = new Set(children.get(targetNodeId) ?? []);
  const nextUnlockEdgeIds = new Set<string>();
  for (const child of nextUnlockNodeIds) {
    nextUnlockEdgeIds.add(edgeTraceId(targetNodeId, child));
  }

  return {
    ancestorNodeIds,
    ancestorEdgeIds,
    nextUnlockNodeIds,
    nextUnlockEdgeIds,
    pathNodeIds,
  };
}

export function computePathTrace(
  targetNodeId: string,
  nodes: SkillNode[],
  edges: SkillEdge[]
): PathTrace {
  let entry = CACHE.get(nodes);
  if (!entry || entry.edgesRef !== edges) {
    entry = { edgesRef: edges, byTarget: new Map() };
    CACHE.set(nodes, entry);
  }

  const cached = entry.byTarget.get(targetNodeId);
  if (cached) return cached;

  const trace = buildPathTrace(targetNodeId, nodes, edges);
  entry.byTarget.set(targetNodeId, trace);
  return trace;
}
