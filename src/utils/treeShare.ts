// Single-tree share links: a compressed tree in the URL hash.
//
// Only the tree itself is encoded. Profile data, XP balances, theme unlocks,
// AI provider settings and API keys are never part of a share payload.
import {
  compressToEncodedURIComponent,
  decompressFromEncodedURIComponent,
} from "lz-string";
import type { SkillTree } from "../types/tree";
import { normalizeSkillTree } from "./tree";

export const TREE_SHARE_HASH_PREFIX = "#import-tree=";
/** Conservative URL budget so the link opens reliably on every device. */
export const TREE_SHARE_URL_LIMIT = 1800;

interface TreeSharePayload {
  format: "loretree-tree-share";
  version: 1;
  tree: SkillTree;
}

/**
 * Whitelist the tree fields we share. Anything unexpected on the object is
 * dropped, which keeps secrets from ever leaking through a future field.
 */
export function sanitizeTreeForShare(tree: SkillTree): SkillTree {
  return {
    id: tree.id,
    title: tree.title,
    nodes: tree.nodes,
    edges: tree.edges,
    ...(tree.chapters ? { chapters: tree.chapters } : {}),
    ...(tree.layoutMode ? { layoutMode: tree.layoutMode } : {}),
    ...(tree.prestigeLevel ? { prestigeLevel: tree.prestigeLevel } : {}),
    ...(tree.mapPosition ? { mapPosition: tree.mapPosition } : {}),
    ...(tree.nodePositions ? { nodePositions: tree.nodePositions } : {}),
  };
}

export function encodeTreeShare(tree: SkillTree): string {
  const payload: TreeSharePayload = {
    format: "loretree-tree-share",
    version: 1,
    tree: sanitizeTreeForShare(tree),
  };
  return compressToEncodedURIComponent(JSON.stringify(payload));
}

export function decodeTreeShare(encoded: string): SkillTree | null {
  try {
    const json = decompressFromEncodedURIComponent(encoded);
    if (!json) return null;
    const parsed = JSON.parse(json) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    if (record.format !== "loretree-tree-share") return null;
    return normalizeSkillTree(record.tree);
  } catch {
    return null;
  }
}

export function buildTreeShareUrl(
  tree: SkillTree,
  baseUrl: string
): { url: string; fitsUrl: boolean } {
  const encoded = encodeTreeShare(tree);
  const url = `${baseUrl.split("#")[0]}${TREE_SHARE_HASH_PREFIX}${encoded}`;
  return { url, fitsUrl: url.length <= TREE_SHARE_URL_LIMIT };
}

export function parseTreeShareHash(hash: string): SkillTree | null {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!raw.startsWith("import-tree=")) return null;
  return decodeTreeShare(raw.slice("import-tree=".length));
}

/** Fallback for trees too large to share: keep structure, drop notes. */
export function stripTreeNotes(tree: SkillTree): SkillTree {
  return {
    ...tree,
    nodes: tree.nodes.map((node) => ({ ...node, notes: "" })),
  };
}
