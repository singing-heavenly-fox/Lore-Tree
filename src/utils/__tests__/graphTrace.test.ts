import { describe, expect, it } from "vitest";
import { computePathTrace, edgeTraceId } from "../graphTrace";
import type { SkillEdge, SkillNode } from "../../types/tree";

function node(id: string, prerequisites: string[] = []): SkillNode {
  return {
    id,
    title: id,
    description: "",
    xp: 0,
    prerequisites,
    status: "Locked",
    notes: "",
    links: [],
  };
}

describe("computePathTrace", () => {
  it("walks a linear prerequisite chain", () => {
    const nodes = [node("a"), node("b", ["a"]), node("c", ["b"])];
    const trace = computePathTrace("c", nodes, []);
    expect([...trace.ancestorNodeIds].sort()).toEqual(["a", "b"]);
    expect([...trace.pathNodeIds].sort()).toEqual(["a", "b", "c"]);
    expect(trace.ancestorEdgeIds.has(edgeTraceId("a", "b"))).toBe(true);
    expect(trace.ancestorEdgeIds.has(edgeTraceId("b", "c"))).toBe(true);
    expect(trace.nextUnlockNodeIds.size).toBe(0);
  });

  it("collects every branch of a diamond dependency", () => {
    const nodes = [
      node("a"),
      node("b", ["a"]),
      node("c", ["a"]),
      node("d", ["b", "c"]),
    ];
    const trace = computePathTrace("d", nodes, []);
    expect([...trace.ancestorNodeIds].sort()).toEqual(["a", "b", "c"]);
    expect(trace.ancestorEdgeIds.size).toBe(4);
  });

  it("terminates on cyclic prerequisite graphs", () => {
    const nodes = [node("a", ["b"]), node("b", ["a"])];
    const trace = computePathTrace("a", nodes, []);
    expect([...trace.ancestorNodeIds]).toEqual(["b"]);
    expect([...trace.pathNodeIds].sort()).toEqual(["a", "b"]);
  });

  it("reports the immediate next unlocks from edges", () => {
    const nodes = [node("a"), node("b"), node("c"), node("d")];
    const edges: SkillEdge[] = [
      { source: "b", target: "c" },
      { source: "b", target: "d" },
    ];
    const trace = computePathTrace("b", nodes, edges);
    expect([...trace.nextUnlockNodeIds].sort()).toEqual(["c", "d"]);
    expect(trace.nextUnlockEdgeIds.has(edgeTraceId("b", "c"))).toBe(true);
  });

  it("ignores self loops and edges to unknown nodes", () => {
    const nodes = [node("a")];
    const edges: SkillEdge[] = [
      { source: "a", target: "a" },
      { source: "a", target: "ghost" },
    ];
    const trace = computePathTrace("a", nodes, edges);
    expect(trace.ancestorNodeIds.size).toBe(0);
    expect(trace.nextUnlockNodeIds.size).toBe(0);
  });
});
