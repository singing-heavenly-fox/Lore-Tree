import { describe, expect, it } from "vitest";
import {
  buildLocalDocxTree,
  buildLocalMultiSourceTree,
  buildLocalOutlineTree,
  buildLocalPdfTree,
  buildLocalPlaylistTree,
  rewireTreeTopology,
} from "../localTreeBuilder";
import {
  OUTLINE_SYNTAX_EXAMPLE,
  STARTER_TEMPLATES,
  buildStarterTemplateTree,
} from "../starterTemplates";
import type { ExtractedSourceDoc } from "../docExtractor";

describe("No-AI local tree workflow", () => {
  it("parses Markdown DSL (# Phase, ## Skill, indented sub-quests, and inline tags)", () => {
    const tree = buildLocalOutlineTree({
      title: "DSL Study Plan",
      sourceText: OUTLINE_SYNTAX_EXAMPLE,
    });

    expect(tree.chapters).toHaveLength(2);
    expect(tree.nodes).toHaveLength(3);

    const core = tree.nodes.find((n) => n.title === "Core Concepts");
    const practice = tree.nodes.find((n) => n.title === "Guided Practice");
    const finalReview = tree.nodes.find((n) => n.title === "Final Review");

    expect(core?.xp).toBe(100);
    expect(core?.subQuests?.length).toBe(2);
    expect(practice?.xp).toBe(120);
    expect(practice?.pdfPages).toEqual([4, 9]);
    expect(practice?.prerequisites).toEqual([core!.id]);
    expect(finalReview?.isBoss).toBe(true);
    expect(finalReview?.xp).toBe(250);
    expect(finalReview?.resourceUrl).toBe("https://example.com");
    expect(finalReview?.prerequisites).toEqual([practice!.id]);
  });

  it("builds PDF trees from Level 1/2/3 bookmarks with page ranges and falls back to headings when unbookmarked", () => {
    const bookmarkedDoc: ExtractedSourceDoc = {
      kind: "pdf",
      fileName: "DiscreteMath.pdf",
      pageCount: 20,
      quality: "high",
      estimatedTokens: 1200,
      markdown: "",
      pages: [{ pageNumber: 1, text: "Intro", charCount: 5 }],
      outline: [
        { title: "Logic", pageNumber: 1, level: 1 },
        { title: "Propositions", pageNumber: 2, level: 2 },
        { title: "Truth Tables", pageNumber: 4, level: 3 },
        { title: "Proofs", pageNumber: 8, level: 2 },
        { title: "Graphs", pageNumber: 12, level: 1 },
        { title: "Final Review", pageNumber: 15, level: 2 },
      ],
    };

    const pdfTree = buildLocalPdfTree(bookmarkedDoc);
    expect(pdfTree.chapters).toHaveLength(2);
    expect(pdfTree.nodes).toHaveLength(3);
    expect(pdfTree.nodes[0].pdfPages).toEqual([2, 7]);
    expect(pdfTree.nodes[0].subQuests?.[0].text).toContain("Truth Tables");
    expect(pdfTree.nodes[2].isBoss).toBe(true);

    const heuristicDoc: ExtractedSourceDoc = {
      kind: "pdf",
      fileName: "Homework1.pdf",
      pageCount: 3,
      quality: "math-heavy",
      estimatedTokens: 500,
      markdown: "",
      pages: [
        { pageNumber: 1, text: "Chapter 1: Modular Arithmetic\n1. Solve 3x = 1 mod 7", charCount: 50 },
        { pageNumber: 2, text: "2. Prove Fermat's Little Theorem", charCount: 35 },
      ],
      outline: [],
    };
    const heuristicTree = buildLocalPdfTree(heuristicDoc);
    expect(heuristicTree.nodes.length).toBeGreaterThanOrEqual(2);
    expect(heuristicTree.nodes[0].sourceFile).toBe("Homework1.pdf");
  });

  it("converts Word (.docx) Markdown headings and bullets into Phases, Skills, and Sub-Quests", () => {
    const docxDoc: ExtractedSourceDoc = {
      kind: "docx",
      fileName: "LectureNotes.docx",
      pageCount: 2,
      quality: "high",
      estimatedTokens: 400,
      markdown: [
        "# Week 1",
        "## Arrays",
        "Intro paragraph.",
        "  - Understand memory layout",
        "  - Practice prefix sums",
        "## Hashing",
        "  - Compare hash collisions",
      ].join("\n"),
      pages: [],
      outline: [],
    };

    const tree = buildLocalDocxTree(docxDoc);
    expect(tree.chapters).toHaveLength(1);
    expect(tree.nodes).toHaveLength(2);
    expect(tree.nodes[0].sourceFile).toBe("LectureNotes.docx");
    expect(tree.nodes[0].subQuests).toHaveLength(2);
  });

  it("supports all 4 topology modes and multi-source grouping", () => {
    const doc1: ExtractedSourceDoc = {
      kind: "md",
      fileName: "UnitA.md",
      pageCount: 1,
      quality: "high",
      estimatedTokens: 100,
      markdown: "# Unit A\n## Topic 1\n## Topic 2",
      pages: [],
      outline: [],
    };
    const doc2: ExtractedSourceDoc = {
      kind: "md",
      fileName: "UnitB.md",
      pageCount: 1,
      quality: "high",
      estimatedTokens: 100,
      markdown: "# Unit B\n## Topic 3\n## Topic 4",
      pages: [],
      outline: [],
    };

    const perSource = buildLocalMultiSourceTree({
      docs: [doc1, doc2],
      grouping: "one-phase-per-source",
      topology: "parallel-phases",
    });
    expect(perSource.chapters).toHaveLength(2);
    const phaseRoots = perSource.chapters!.map(
      (ch) => perSource.nodes.find((n) => n.id === ch.nodeIds[0])!
    );
    expect(phaseRoots[0].prerequisites).toEqual([]);
    expect(phaseRoots[1].prerequisites).toEqual([]);

    const open = rewireTreeTopology(perSource, "open-sandbox");
    expect(open.nodes.every((n) => n.prerequisites.length === 0)).toBe(true);

    const seq = rewireTreeTopology(perSource, "sequential");
    expect(seq.nodes.filter((n) => n.prerequisites.length === 0)).toHaveLength(1);
  });

  it("generates all 5 No-AI starter templates and flags capstone playlist items as Boss", () => {
    expect(STARTER_TEMPLATES).toHaveLength(5);
    for (const tpl of STARTER_TEMPLATES) {
      const built = buildStarterTemplateTree(tpl.id);
      expect(built.nodes.length).toBe(tpl.nodeCount);
      expect((built.chapters ?? []).length).toBe(tpl.phaseCount);
    }

    const playlistTree = buildLocalPlaylistTree({
      playlistId: "PLBoss",
      title: "DSA Course",
      videos: [
        { index: 1, videoId: "v1", title: "Arrays Intro", durationSeconds: 600 },
        { index: 2, videoId: "v2", title: "Capstone Project Final Review", durationSeconds: 1800 },
      ],
    });
    expect(playlistTree.nodes[1].isBoss).toBe(true);
  });
});
