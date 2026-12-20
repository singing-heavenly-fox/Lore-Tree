import { describe, expect, it } from "vitest";
import { createBackup, parseBackup } from "../storage";

const minimalTree = {
  id: "tree-1",
  title: "Test Tree",
  nodes: [
    { id: "a", title: "Root" },
    { id: "b", title: "Child", prerequisites: ["a", "ghost"] },
  ],
};

function parseMinimal(extra: Record<string, unknown> = {}) {
  return parseBackup(
    JSON.stringify({ library: { trees: [minimalTree] }, ...extra })
  );
}

describe("parseBackup", () => {
  it("parses an older v1 backup that is missing optional fields", () => {
    const backup = parseMinimal();
    expect(backup).not.toBeNull();
    expect(backup?.version).toBe(1);
    expect(backup?.library.activeTreeId).toBe("tree-1");
    expect(backup?.progressByTree).toEqual({});
    expect(backup?.resourceUrls).toEqual({});
    expect(backup?.profile.activeTheme).toBe("default");
  });

  it("normalizes nodes and drops prerequisites that point at missing nodes", () => {
    const tree = parseMinimal()?.library.trees[0];
    expect(tree?.nodes).toHaveLength(2);
    expect(tree?.nodes[1]?.prerequisites).toEqual(["a"]);
    expect(tree?.edges).toContainEqual({ source: "a", target: "b" });
  });

  it("returns null for corrupt JSON instead of throwing (safe pre-import abort)", () => {
    expect(() => parseBackup("{ definitely not json")).not.toThrow();
    expect(parseBackup("{ definitely not json")).toBeNull();
  });

  it("rejects payloads that are not LoreTree backups", () => {
    expect(parseBackup("[]")).toBeNull();
    expect(parseBackup(JSON.stringify({ library: { trees: [] } }))).toBeNull();
    expect(
      parseBackup(
        JSON.stringify({ library: { trees: [{ id: "", title: "" }] } })
      )
    ).toBeNull();
  });

  it("keeps unknown profile fields and round-trips exported backups", () => {
    const parsed = parseMinimal({
      profile: { lifetimeXp: 123, futureFlag: true },
    });
    expect(parsed?.profile.lifetimeXp).toBe(123);
    expect(
      (parsed?.profile as unknown as Record<string, unknown>)?.futureFlag
    ).toBe(true);

    const exported = createBackup(
      parsed!.library,
      {
        "tree-1": {
          completed: ["a"],
          xp: 42,
          notes: { a: "hi" },
          links: {},
          timeSpentMs: 1000,
        },
      },
      { a: "https://example.com" },
      parsed!.profile
    );
    const round = parseBackup(JSON.stringify(exported));
    expect(round?.progressByTree["tree-1"]?.xp).toBe(42);
    expect(round?.resourceUrls.a).toBe("https://example.com");
    expect(round?.library.trees[0]?.id).toBe("tree-1");
  });
});
