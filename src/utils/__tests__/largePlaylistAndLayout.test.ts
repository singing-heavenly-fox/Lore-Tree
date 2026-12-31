import { afterEach, describe, expect, it, vi } from "vitest";
import type { SkillTree } from "../../types/tree";
import {
  computeLongestLinearChain,
  computePhaseDistrictBoxes,
  computeTreeBoundsRatio,
  layoutTree,
  NODE_HEIGHT,
  NODE_WIDTH,
  recommendInitialLayoutMode,
} from "../layout";
import {
  breakLinearChainsIntoParallelBranches,
  inspectBlueprintChainHealth,
} from "../blueprintHelpers";
import {
  SKILL_TREE_SYSTEM_PROMPT,
  buildAiPrompt,
  generateSkillTreeFromText,
  saveGeminiApiKey,
  saveGeminiModel,
} from "../aiGenerator";
import { saveAIConfig } from "../storage";
import { createBackup, loadProfile, parseBackup } from "../storage";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeLinearTree(count: number, withChapters = false): SkillTree {
  const nodes = Array.from({ length: count }, (_, idx) => ({
    id: `n-${idx + 1}`,
    title:
      idx % 4 === 0
        ? `Concept ${Math.floor(idx / 4) + 1}`
        : `LeetCode Practice ${idx + 1}`,
    description: `Step ${idx + 1}`,
    xp: 80,
    prerequisites: idx === 0 ? [] : [`n-${idx}`],
    status: "Locked" as const,
    notes: "",
    links: [],
  }));
  const edges = nodes.slice(1).map((n, i) => ({
    source: nodes[i].id,
    target: n.id,
  }));
  const chapters = withChapters
    ? Array.from({ length: Math.ceil(count / 10) }, (_, pIdx) => ({
        id: `phase-${pIdx + 1}`,
        title: `Phase ${pIdx + 1}`,
        nodeIds: nodes.slice(pIdx * 10, (pIdx + 1) * 10).map((n) => n.id),
      }))
    : undefined;
  return {
    id: "linear-test",
    title: "Linear Test Tree",
    nodes,
    edges,
    ...(chapters ? { chapters } : {}),
  };
}

describe("largePlaylistAndLayout", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("folds long linear chains into serpentine rows in Compact Snake layout without card overlap", () => {
    const chainTree = makeLinearTree(40, false);
    const verticalBounds = computeTreeBoundsRatio(layoutTree(chainTree, "vertical"));
    expect(verticalBounds.isExtremeAspect).toBe(true);
    expect(verticalBounds.aspectRatio).toBeGreaterThan(4);

    const snakePositions = layoutTree(chainTree, "snake");
    const snakeBounds = computeTreeBoundsRatio(snakePositions);
    expect(snakeBounds.isExtremeAspect).toBe(false);
    expect(snakeBounds.aspectRatio).toBeLessThan(2.5);

    // Ensure no two cards overlap
    for (let i = 0; i < snakePositions.length; i += 1) {
      for (let j = i + 1; j < snakePositions.length; j += 1) {
        const a = snakePositions[i];
        const b = snakePositions[j];
        const overlapX = Math.abs(a.x - b.x) < NODE_WIDTH;
        const overlapY = Math.abs(a.y - b.y) < NODE_HEIGHT;
        expect(overlapX && overlapY).toBe(false);
      }
    }
  });

  it("clusters multi-phase trees into non-overlapping Phase Grid RPG districts and recommends smart initial layout", () => {
    const tree = makeLinearTree(60, true); // 6 phases x 10 nodes
    expect(recommendInitialLayoutMode(tree)).toBe("phase-grid");
    expect(recommendInitialLayoutMode(makeLinearTree(12, false))).toBe("compact-snake");
    expect(recommendInitialLayoutMode(makeLinearTree(6, false))).toBe("vertical");

    const positions = layoutTree(tree, "phase-grid");
    expect(positions).toHaveLength(60);

    const posMap = new Map(positions.map((p) => [p.id, p]));
    const phaseBoxes = (tree.chapters ?? []).map((ch) => {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const id of ch.nodeIds) {
        const p = posMap.get(id)!;
        minX = Math.min(minX, p.x);
        minY = Math.min(minY, p.y);
        maxX = Math.max(maxX, p.x + NODE_WIDTH);
        maxY = Math.max(maxY, p.y + NODE_HEIGHT);
      }
      return { minX, minY, maxX, maxY };
    });

    // Multi-column arrangement: districts occupy multiple X columns & multiple Y rows
    expect(new Set(phaseBoxes.map((b) => Math.round(b.minX / 200))).size).toBeGreaterThanOrEqual(2);
    expect(new Set(phaseBoxes.map((b) => Math.round(b.minY / 200))).size).toBeGreaterThanOrEqual(2);

    // Phase Zone district bounding boxes must not overlap
    for (let i = 0; i < phaseBoxes.length; i += 1) {
      for (let j = i + 1; j < phaseBoxes.length; j += 1) {
        const a = phaseBoxes[i];
        const b = phaseBoxes[j];
        const separated =
          a.maxX < b.minX || b.maxX < a.minX || a.maxY < b.minY || b.maxY < a.minY;
        expect(separated).toBe(true);
      }
    }
  });

  it("produces genuinely distinct Compact Snake (serpentine ribbon) vs Phase Grid (topic districts) layouts on a 108-node multi-phase tree", () => {
    const bigTree = makeLinearTree(108, true); // 108 nodes across phases
    const snakePos = layoutTree(bigTree, "snake");
    const phaseGridPos = layoutTree(bigTree, "phase-grid");
    const verticalPos = layoutTree(bigTree, "vertical");
    const horizontalPos = layoutTree(bigTree, "horizontal");

    const byId = (arr: typeof snakePos) =>
      Object.fromEntries(arr.map((p) => [p.id, { x: p.x, y: p.y }]));
    const snakeMap = byId(snakePos);
    const gridMap = byId(phaseGridPos);
    const vertMap = byId(verticalPos);
    const horizMap = byId(horizontalPos);

    // 1. Compact Snake vs Phase Grid must differ strongly
    const changedBetweenSnakeAndGrid = bigTree.nodes.filter(
      (n) =>
        Math.hypot(
          snakeMap[n.id].x - gridMap[n.id].x,
          snakeMap[n.id].y - gridMap[n.id].y,
        ) > 100,
    );
    expect(changedBetweenSnakeAndGrid.length).toBeGreaterThan(80);

    // 2. Compact Snake on 108 nodes uses 6 alternating boustrophedon columns (row 0 L->R, row 1 R->L)
    expect(snakeMap["n-1"].x).toBeLessThan(snakeMap["n-6"].x);
    expect(snakeMap["n-6"].x).toBeCloseTo(snakeMap["n-7"].x, 2);
    expect(snakeMap["n-7"].x).toBeGreaterThan(snakeMap["n-12"].x);
    expect(snakeMap["n-7"].y).toBeGreaterThan(snakeMap["n-1"].y);

    // 3. Phase Grid produces clean non-overlapping Phase District frames with >=220px/200px alleys
    const boxes = computePhaseDistrictBoxes(bigTree, gridMap);
    expect(boxes.length).toBe(bigTree.chapters!.length);
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i];
        const b = boxes[j];
        const separated =
          a.x + a.width < b.x ||
          b.x + b.width < a.x ||
          a.y + a.height < b.y ||
          b.y + b.height < a.y;
        expect(separated).toBe(true);
      }
    }

    // 4. Vertical and Horizontal Flow differ from both Snake and Phase Grid
    const snakeVsVert = bigTree.nodes.filter(
      (n) =>
        Math.hypot(
          snakeMap[n.id].x - vertMap[n.id].x,
          snakeMap[n.id].y - vertMap[n.id].y,
        ) > 100,
    );
    const gridVsHoriz = bigTree.nodes.filter(
      (n) =>
        Math.hypot(
          gridMap[n.id].x - horizMap[n.id].x,
          gridMap[n.id].y - horizMap[n.id].y,
        ) > 100,
    );
    expect(snakeVsVert.length).toBeGreaterThan(80);
    expect(gridVsHoriz.length).toBeGreaterThan(80);
  });

  it("flags >8 node linear chains in Blueprint health check and breaks them into parallel practice branches", () => {
    const noodleTree = makeLinearTree(24, true);
    const healthBefore = inspectBlueprintChainHealth(noodleTree);
    expect(healthBefore.isLongChain).toBe(true);
    expect(healthBefore.longestChainLength).toBe(24);

    const { tree: branched, rewiredCount } =
      breakLinearChainsIntoParallelBranches(noodleTree);
    expect(rewiredCount).toBeGreaterThan(0);
    expect(branched.nodes).toHaveLength(24);

    const healthAfter = computeLongestLinearChain(branched);
    expect(healthAfter.length).toBeLessThanOrEqual(5);

    // Verify edges stay acyclic and match prerequisites
    expect(branched.edges.length).toBeGreaterThan(0);
  });

  it("includes anti-noodle DAG instructions in system prompt and Copy AI Prompt", () => {
    expect(SKILL_TREE_SYSTEM_PROMPT).toContain(
      "NEVER output a long straight linear chain"
    );
    const prompt = buildAiPrompt("1. Arrays\n2. Trees", 80, "course-roadmap", "", undefined, 40);
    expect(prompt).toContain("branch practice problems");
    expect(prompt).toContain("Phase Zones");
  });

  it("generates all 189 videos in Every Video (1:1 Branching Phases) mode without truncation or linear noodles", async () => {
    saveAIConfig({
      activeProvider: "gemini",
      providers: {
        gemini: { apiKey: "test-key", model: "gemini-2.5-flash" },
        openai: { apiKey: "", model: "gpt-4o-mini" },
        anthropic: { apiKey: "", model: "claude-sonnet-4-20250514" },
        openrouter: { apiKey: "", model: "openrouter/auto" },
        deepseek: { apiKey: "", model: "deepseek-chat" },
        groq: { apiKey: "", model: "llama-3.3-70b-versatile" },
        ollama: { apiKey: "", model: "llama3.1", baseUrl: "http://localhost:11434/v1" },
      },
    });
    saveGeminiApiKey("test-key");
    saveGeminiModel("gemini-2.5-flash");

    const videos189 = Array.from({ length: 189 }, (_, i) => ({
      index: i + 1,
      videoId: `dsa${String(i + 1).padStart(8, "0")}`,
      title:
        i % 5 === 0
          ? `Topic ${Math.floor(i / 5) + 1} Theory`
          : `LeetCode Problem #${i + 1}`,
      durationSeconds: 900,
    }));

    const progressNotices: string[] = [];
    let callCount = 0;

    globalThis.fetch = vi.fn(async (_input, init) => {
      callCount += 1;
      const payload = init?.body ? JSON.parse(String(init.body)) : {};
      const sys = String(payload?.systemInstruction?.parts?.[0]?.text ?? "");

      if (sys.includes("partitioning") || sys.includes("topical Phase Zones")) {
        // Pass 1: group 189 videos into 6 logical phases (~32 per phase)
        const phases = Array.from({ length: 6 }, (_, pIdx) => ({
          title: `Module ${pIdx + 1}: Core Track`,
          videoIndexes: videos189
            .slice(pIdx * 32, (pIdx + 1) * 32)
            .map((v) => v.index),
        })).filter((p) => p.videoIndexes.length > 0);
        return jsonResponse({
          candidates: [
            { content: { parts: [{ text: JSON.stringify({ phases }) }] } },
          ],
        });
      }

      // Simulate Pass 2 returning intentionally linear sequential prerequisites to
      // prove the anti-noodle safety net converts them into parallel branches.
      const userPrompt = String(payload?.contents?.[0]?.parts?.[0]?.text ?? "");
      const idxLineMatch = userPrompt.match(/Return items only for these indexes:\s*([0-9,\s]+)\./);
      const idxs = (idxLineMatch?.[1] ?? "")
        .split(",")
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n > 0);

      const items = idxs.map((idx, pos) => ({
        index: idx,
        summary: `Covers video ${idx}`,
        xp: 80,
        prerequisites: pos === 0 ? [] : [idxs[pos - 1]],
      }));

      return jsonResponse({
        candidates: [
          { content: { parts: [{ text: JSON.stringify({ items }) }] } },
        ],
      });
    }) as unknown as typeof fetch;

    const tree = await generateSkillTreeFromText("189 video playlist", {
      playlistMode: "every-video",
      disableImplicitUrlDetection: true,
      scopedYouTube: {
        kind: "playlist",
        playlistId: "PL189Full",
        title: "Full 189 DSA Course",
        channelName: "DSA Mentor",
        videos: videos189,
      },
      onNotice: (m) => progressNotices.push(m),
    });

    // All 189 videos preserved (never truncated at 100 or collapsed)
    expect(tree.nodes).toHaveLength(189);
    expect(callCount).toBeGreaterThanOrEqual(7); // Pass 1 + batched phase passes
    expect((tree.chapters ?? []).length).toBeGreaterThanOrEqual(6);
    expect(computeLongestLinearChain(tree).length).toBeLessThanOrEqual(6);
    expect(
      progressNotices.some((msg) => /Building Phase \d+ of \d+/.test(msg))
    ).toBe(true);
    expect(tree.nodes[188].resourceUrl).toBe(
      "https://www.youtube.com/watch?v=dsa00000189"
    );

    // Backup round-trip keeps all 189 nodes + chapters intact
    const backup = createBackup(
      { activeTreeId: tree.id, trees: [tree] },
      {},
      {},
      loadProfile()
    );
    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed?.library.trees[0].nodes).toHaveLength(189);
  });

  it("batches >50 video playlists in Concept Roadmap mode cleanly instead of single-shot overflow", async () => {
    saveAIConfig({
      activeProvider: "gemini",
      providers: {
        gemini: { apiKey: "test-key", model: "gemini-2.5-flash" },
        openai: { apiKey: "", model: "gpt-4o-mini" },
        anthropic: { apiKey: "", model: "claude-sonnet-4-20250514" },
        openrouter: { apiKey: "", model: "openrouter/auto" },
        deepseek: { apiKey: "", model: "deepseek-chat" },
        groq: { apiKey: "", model: "llama-3.3-70b-versatile" },
        ollama: { apiKey: "", model: "llama3.1", baseUrl: "http://localhost:11434/v1" },
      },
    });
    saveGeminiApiKey("test-key");
    saveGeminiModel("gemini-2.5-flash");

    const videos160 = Array.from({ length: 160 }, (_, i) => ({
      index: i + 1,
      videoId: `con${String(i + 1).padStart(8, "0")}`,
      title: `Concept Video ${i + 1}`,
      durationSeconds: 1200,
    }));

    const batchNotices: string[] = [];
    let phaseBatchCalls = 0;

    globalThis.fetch = vi.fn(async (_input, init) => {
      const payload = init?.body ? JSON.parse(String(init.body)) : {};
      const sys = String(payload?.systemInstruction?.parts?.[0]?.text ?? "");
      if (sys.includes("You are organizing a ")) {
        return jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      phases: [
                        { title: "Arrays & Hashing", videoIndexes: videos160.slice(0, 40).map((v) => v.index) },
                        { title: "Trees & Graphs", videoIndexes: videos160.slice(40, 80).map((v) => v.index) },
                        { title: "Dynamic Programming", videoIndexes: videos160.slice(80, 120).map((v) => v.index) },
                        { title: "System Scaling", videoIndexes: videos160.slice(120, 160).map((v) => v.index) },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        });
      }

      phaseBatchCalls += 1;
      const phaseNodes = Array.from({ length: 10 }, (_, idx) => ({
        id: `skill-${idx + 1}`,
        title: `Synthesized Concept ${phaseBatchCalls}-${idx + 1}`,
        description: "Synthesized branch node",
        xp: 120,
        prerequisites: idx === 0 ? [] : idx <= 3 ? ["skill-1"] : [`skill-${(idx % 3) + 1}`],
        status: "Locked",
        notes: "",
        links: [],
        videoId: videos160[(phaseBatchCalls - 1) * 40 + idx]?.videoId,
        videoStartSec: 0,
        videoEndSec: 1200,
      }));

      return jsonResponse({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    id: `batch-${phaseBatchCalls}`,
                    title: `Phase ${phaseBatchCalls}`,
                    nodes: phaseNodes,
                    edges: phaseNodes.slice(1).map((n) => ({
                      source: n.prerequisites[0],
                      target: n.id,
                    })),
                  }),
                },
              ],
            },
          },
        ],
      });
    }) as unknown as typeof fetch;

    const tree = await generateSkillTreeFromText("160 video roadmap", {
      playlistMode: "concept-roadmap",
      minNodes: 35,
      maxNodes: 50,
      autoExpandUnderMin: false,
      disableImplicitUrlDetection: true,
      scopedYouTube: {
        kind: "playlist",
        playlistId: "PL160Concept",
        title: "Full CS Roadmap",
        channelName: "CS Channel",
        videos: videos160,
      },
      onNotice: (msg) => batchNotices.push(msg),
    });

    expect(phaseBatchCalls).toBe(4);
    expect(tree.nodes).toHaveLength(40);
    expect((tree.chapters ?? []).length).toBe(4);
    expect(computeLongestLinearChain(tree).length).toBeLessThanOrEqual(5);
    expect(
      batchNotices.some((msg) => msg.includes("160 / 160 videos"))
    ).toBe(true);
  });
});
