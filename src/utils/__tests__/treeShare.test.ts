import { describe, expect, it } from "vitest";
import type { SkillTree } from "../../types/tree";
import {
  buildTreeShareUrl,
  decodeTreeShare,
  encodeTreeShare,
  parseTreeShareHash,
  sanitizeTreeForShare,
  stripTreeNotes,
} from "../treeShare";

const tree: SkillTree = {
  id: "tree-1",
  title: "Shared Tree",
  nodes: [
    {
      id: "a",
      title: "Root",
      description: "first",
      xp: 10,
      prerequisites: [],
      status: "Available",
      notes: "private notes",
      links: ["https://example.com"],
    },
    {
      id: "b",
      title: "Child",
      description: "",
      xp: 20,
      prerequisites: ["a"],
      status: "Locked",
      notes: "",
      links: [],
    },
  ],
  edges: [{ source: "a", target: "b" }],
  chapters: [{ id: "ch1", title: "Phase 1", nodeIds: ["a"] }],
};

describe("tree share links", () => {
  it("round-trips a tree through the compressed hash", () => {
    const decoded = decodeTreeShare(encodeTreeShare(tree));
    expect(decoded?.id).toBe("tree-1");
    expect(decoded?.nodes).toHaveLength(2);
    expect(decoded?.nodes[0]?.notes).toBe("private notes");
    expect(decoded?.edges).toEqual([{ source: "a", target: "b" }]);
    expect(decoded?.chapters?.[0]?.title).toBe("Phase 1");
  });

  it("builds and parses the #import-tree= hash", () => {
    const { url, fitsUrl } = buildTreeShareUrl(tree, "https://lore.example/");
    expect(fitsUrl).toBe(true);
    expect(url.startsWith("https://lore.example/#import-tree=")).toBe(true);
    const parsed = parseTreeShareHash(url.slice(url.indexOf("#")));
    expect(parsed?.title).toBe("Shared Tree");
  });

  it("ignores unrelated or corrupt hashes", () => {
    expect(parseTreeShareHash("#something-else")).toBeNull();
    expect(parseTreeShareHash("#import-tree=not-a-real-payload")).toBeNull();
    expect(decodeTreeShare("garbage")).toBeNull();
  });

  it("flags trees that are too large for a safe URL", () => {
    let seed = 1;
    const noisy = Array.from({ length: 60000 }, () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return String.fromCharCode(33 + (seed % 90));
    }).join("");
    const huge: SkillTree = {
      ...tree,
      nodes: tree.nodes.map((node) => ({ ...node, notes: noisy })),
    };
    expect(buildTreeShareUrl(huge, "https://lore.example/").fitsUrl).toBe(false);
  });

  it("strips notes for the structure-only fallback", () => {
    const stripped = stripTreeNotes(tree);
    expect(stripped.nodes.every((node) => node.notes === "")).toBe(true);
    expect(stripped.nodes[0]?.title).toBe("Root");
  });

  it("whitelists tree fields so stray secrets never leak", () => {
    const withSecret = {
      ...tree,
      githubToken: "ghp_secret",
      apiKey: "sk-secret",
    } as SkillTree & { githubToken: string; apiKey: string };
    const sanitized = sanitizeTreeForShare(withSecret) as Record<
      string,
      unknown
    >;
    expect(sanitized.githubToken).toBeUndefined();
    expect(sanitized.apiKey).toBeUndefined();
    expect(sanitized.title).toBe("Shared Tree");
  });
});
