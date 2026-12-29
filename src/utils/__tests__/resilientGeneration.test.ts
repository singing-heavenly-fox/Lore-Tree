import { afterEach, describe, expect, it, vi } from "vitest";
import {
  classifyProviderError,
  compressPlaylistVideosForPrompt,
  computeRetryDelayMs,
  estimateCompressedPlaylistTokens,
  generateSkillTreeFromText,
  GenerationPausedError,
  hydrateCompactSkillPayload,
  parseRetryDelaySeconds,
  resumeGenerationFromCheckpoint,
} from "../aiGenerator";
import {
  applyLocalPhaseOutlineToCheckpoint,
  buildPartialBlueprintFromCheckpoint,
  clearGenerationCheckpoint,
  loadGenerationCheckpoint,
  summarizeCheckpointStatus,
} from "../generationCheckpoint";
import {
  buildLocalOutlineTree,
  buildLocalPlaylistTree,
} from "../localTreeBuilder";
import { computeLongestLinearChain } from "../layout";
import { createBackup, loadProfile, saveAIConfig } from "../storage";
import { createDefaultAIConfig } from "../providers";

function jsonResponse(payload: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function makePlaylistVideos(count: number) {
  const topics = ["Arrays", "Trees", "Graphs", "DP", "Binary Search"];
  return Array.from({ length: count }, (_, i) => ({
    index: i + 1,
    videoId: `vid${String(i + 1).padStart(8, "0")}`,
    title:
      i % 4 === 0
        ? `${topics[Math.floor(i / 25) % topics.length]}: Core Intuition #${i + 1}`
        : `${topics[Math.floor(i / 25) % topics.length]} LeetCode #${i + 1}`,
    durationSeconds: 600 + ((i % 5) * 180),
  }));
}

describe("resilientGeneration", () => {
  const originalFetch = globalThis.fetch;

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    await clearGenerationCheckpoint();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("classifies daily quota 429/402 separately from transient 503/RPM 429 and extracts retry delays", () => {
    const daily = classifyProviderError(
      429,
      JSON.stringify({
        error: {
          message: "Quota exceeded for metric: GenerateRequestsPerDayPerProject",
          details: [{ quotaId: "GenerateRequestsPerDay" }],
        },
      }),
      "Gemini"
    );
    expect(daily.kind).toBe("daily_quota");

    const zeroLimit = classifyProviderError(
      429,
      "RESOURCE_EXHAUSTED: limit: 0 free_tier_requests",
      "Gemini"
    );
    expect(zeroLimit.kind).toBe("daily_quota");

    const depleted = classifyProviderError(402, "Insufficient credits", "OpenRouter");
    expect(depleted.kind).toBe("daily_quota");

    const demand503 = classifyProviderError(
      503,
      JSON.stringify({ error: { message: "The model is overloaded. retryDelay: \"14s\"" } }),
      "Gemini",
      "19"
    );
    expect(demand503.kind).toBe("transient_rate_or_demand");
    expect(demand503.retryAfterSec).toBe(19);

    expect(parseRetryDelaySeconds('{"retryDelay": "24s"}')).toBe(24);
    expect(parseRetryDelaySeconds("Please retry in 11.2s")).toBe(12);
    expect(computeRetryDelayMs(0, 14)).toBe(14000);
    const jittered = computeRetryDelayMs(1, null, [5, 12, 25, 45], () => 0.5);
    expect(jittered).toBe(12000);
  });

  it("retries 503 with countdown and pauses immediately on PerDay 429 without wasting retries", async () => {
    const cfg = createDefaultAIConfig();
    cfg.activeProvider = "gemini";
    cfg.providers.gemini.apiKey = "gem-key";
    saveAIConfig(cfg);

    let callIndex = 0;
    const notices: string[] = [];
    globalThis.fetch = vi.fn(async () => {
      callIndex += 1;
      if (callIndex === 1) {
        return new Response("Model overloaded (503)", { status: 503 });
      }
      return jsonResponse({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    id: "test-tree",
                    title: "Recovered Tree",
                    nodes: [
                      {
                        id: "intro",
                        title: "Intro",
                        description: "Start",
                        xp: 100,
                        prerequisites: [],
                        status: "Locked",
                        notes: "",
                        links: [],
                        resourceUrl: "",
                      },
                    ],
                    edges: [],
                  }),
                },
              ],
            },
          },
        ],
      });
    }) as unknown as typeof fetch;

    const tree = await generateSkillTreeFromText("1. Intro", {
      maxNodes: 10,
      backoffScheduleSec: [0.05, 0.05, 0.05, 0.05],
      tickIntervalMs: 10,
      onNotice: (m) => notices.push(m),
    });
    expect(tree.nodes).toHaveLength(1);
    expect(callIndex).toBe(2);
    expect(notices.some((n) => /retrying in/i.test(n))).toBe(true);

    // Now test immediate pause on daily PerDay 429 (must fail on 1st call, 0 retries)
    let dailyCalls = 0;
    globalThis.fetch = vi.fn(async () => {
      dailyCalls += 1;
      return new Response(
        'Quota exceeded: GenerateRequestsPerDay limit: 0',
        { status: 429 }
      );
    }) as unknown as typeof fetch;

    await expect(
      generateSkillTreeFromText("1. Intro", {
        maxNodes: 10,
        backoffScheduleSec: [0.05, 0.05, 0.05, 0.05],
      })
    ).rejects.toBeInstanceOf(GenerationPausedError);
    expect(dailyCalls).toBe(1);
  });

  it("checkpoints completed phases across daily 429 interruption and resumes cleanly from the incomplete phase", async () => {
    const cfg = createDefaultAIConfig();
    cfg.activeProvider = "gemini";
    cfg.providers.gemini.apiKey = "gem-key";
    cfg.providers.groq.apiKey = "groq-key";
    saveAIConfig(cfg);

    const videos = makePlaylistVideos(100);
    let passCalls = 0;

    globalThis.fetch = vi.fn(async (_url, init) => {
      passCalls += 1;
      const bodyStr = String(init?.body ?? "");
      if (bodyStr.includes("videoIndexes")) {
        return jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      phases: [
                        { title: "Phase One", videoIndexes: videos.slice(0, 40).map((v) => v.index) },
                        { title: "Phase Two", videoIndexes: videos.slice(40, 80).map((v) => v.index) },
                        { title: "Phase Three", videoIndexes: videos.slice(80).map((v) => v.index) },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        });
      }

      // Phase 1 succeeds
      if (bodyStr.includes('Phase 1/3')) {
        return jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      id: "p1",
                      title: "P1",
                      nodes: [
                        { id: "s1", title: "Arrays Foundation", description: "Core", xp: 90, prerequisites: [], v: [1] },
                        { id: "s2", title: "Arrays Practice", description: "Solve", xp: 95, prerequisites: ["s1"], v: [2] },
                      ],
                      edges: [],
                    }),
                  },
                ],
              },
            },
          ],
        });
      }

      // Phase 2 hits daily quota exhaustion
      if (bodyStr.includes('Phase 2/3') && String(_url).includes("generativelanguage")) {
        return new Response("Quota exceeded: requests_per_day", { status: 429 });
      }

      // Switched provider (Groq) finishes Phase 2 & Phase 3!
      if (bodyStr.includes("Phase 2/3")) {
        return jsonResponse({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  id: "p2",
                  title: "P2",
                  nodes: [
                    { id: "s3", title: "Trees Foundation", description: "BST", xp: 100, prerequisites: [], v: [41] },
                  ],
                  edges: [],
                }),
              },
            },
          ],
        });
      }

      return jsonResponse({
        choices: [
          {
            message: {
              content: JSON.stringify({
                id: "p3",
                title: "P3",
                nodes: [
                  { id: "s4", title: "Dynamic Programming Capstone", description: "Memo", xp: 120, prerequisites: [], v: [81] },
                ],
                edges: [],
              }),
            },
          },
        ],
      });
    }) as unknown as typeof fetch;

    await expect(
      generateSkillTreeFromText("100 video playlist", {
        playlistMode: "concept-roadmap",
        maxNodes: 24,
        minNodes: 4,
        autoExpandUnderMin: false,
        disableImplicitUrlDetection: true,
        scopedYouTube: {
          kind: "playlist",
          playlistId: "PL100Check",
          title: "DSA 100",
          channelName: "Mentor",
          videos,
        },
      })
    ).rejects.toBeInstanceOf(GenerationPausedError);

    // Verify checkpoint survived and contains Phase 1 skills + outline
    const loaded = await loadGenerationCheckpoint();
    expect(loaded).not.toBeNull();
    expect(loaded!.outlinePhases).toHaveLength(3);
    expect(loaded!.completedPhaseIndices).toEqual([0]);
    expect(loaded!.accumulatedSkills.length).toBe(2);
    expect(summarizeCheckpointStatus(loaded!)).toContain("1 of 3 phases completed");
    expect(summarizeCheckpointStatus(loaded!)).toContain("2 skills ready");

    // Partial blueprint preview works immediately with Phase 1 skills
    const partial = buildPartialBlueprintFromCheckpoint(loaded!);
    expect(partial.nodes.length).toBe(2);
    expect(partial.nodes[0].videoId).toBe(videos[0].videoId);

    // Switch provider to Groq and resume — Pass 1 and Phase 1 are skipped!
    const callsBeforeResume = passCalls;
    const resumedTree = await resumeGenerationFromCheckpoint(loaded!, {
      providerOverride: {
        id: "groq",
        settings: cfg.providers.groq,
      },
    });
    // Only Phase 2 and Phase 3 calls were sent (2 calls total)
    expect(passCalls - callsBeforeResume).toBe(2);
    expect(resumedTree.nodes.map((n) => n.title)).toEqual(
      expect.arrayContaining([
        "Arrays Foundation",
        "Arrays Practice",
        "Trees Foundation",
        "Dynamic Programming Capstone",
      ])
    );
  });

  it("automatically fails over to configured backup provider mid-job and omits keys from backups", async () => {
    const cfg = createDefaultAIConfig();
    cfg.activeProvider = "gemini";
    cfg.providers.gemini.apiKey = "secret-gem-key";
    cfg.providers.groq.apiKey = "secret-groq-key";
    cfg.fallbackProvider = "groq";
    saveAIConfig(cfg);

    // Verify API keys and fallback config never leak into .loretree.json backup
    const backup = createBackup(
      { trees: [], activeTreeId: null },
      {},
      {},
      loadProfile()
    );
    expect(JSON.stringify(backup)).not.toContain("secret-gem-key");
    expect(JSON.stringify(backup)).not.toContain("secret-groq-key");

    const switchEvents: string[] = [];
    globalThis.fetch = vi.fn(async (url) => {
      if (String(url).includes("generativelanguage")) {
        return new Response("Quota exceeded: daily limit: 0", { status: 429 });
      }
      return jsonResponse({
        choices: [
          {
            message: {
              content: JSON.stringify({
                id: "failover-tree",
                title: "Failover Success",
                nodes: [
                  {
                    id: "n1",
                    title: "Recovered Node",
                    description: "Built on backup",
                    xp: 100,
                    prerequisites: [],
                    status: "Locked",
                    notes: "",
                    links: [],
                    resourceUrl: "",
                  },
                ],
                edges: [],
              }),
            },
          },
        ],
      });
    }) as unknown as typeof fetch;

    const tree = await generateSkillTreeFromText("1. Topic", {
      maxNodes: 10,
      onProviderSwitched: (info) => switchEvents.push(`${info.fromId}->${info.toId}`),
    });
    expect(tree.nodes[0].title).toBe("Recovered Node");
    expect(switchEvents).toEqual(["gemini->groq"]);
  });

  it("compresses large playlists with idx|title|min token diet (>50% smaller) and hydrates full metadata locally", () => {
    const videos = makePlaylistVideos(250);
    const verbose = videos
      .map(
        (v) =>
          `${v.index}. ${v.title} | videoId=${v.videoId} | videoUrl=https://www.youtube.com/watch?v=${v.videoId} | durationSeconds=${v.durationSeconds}`
      )
      .join("\n");
    const compressed = compressPlaylistVideosForPrompt(videos);

    expect(compressed).toContain(`1|${videos[0].title}|10m`);
    expect(compressed).not.toContain("https://www.youtube.com");
    expect(compressed.length).toBeLessThan(verbose.length * 0.45);
    expect(estimateCompressedPlaylistTokens(videos)).toBeLessThan(
      Math.ceil(verbose.length / 4) * 0.45
    );

    const byIndex = new Map(videos.map((v) => [v.index, v]));
    const hydrated = hydrateCompactSkillPayload(
      {
        id: "t1",
        title: "Compact",
        nodes: [{ id: "n1", title: "Skill 42", description: "Test", v: [42] }],
      },
      byIndex
    ) as { nodes: Array<Record<string, unknown>> };

    const node = hydrated.nodes[0];
    expect(node.v).toBeUndefined();
    expect(node.videoId).toBe(videos[41].videoId);
    expect(node.videoUrl).toBe(`https://www.youtube.com/watch?v=${videos[41].videoId}`);
    expect(node.videoTitle).toBe(videos[41].title);
    expect(node.videoStartSec).toBe(0);
    expect(node.videoEndSec).toBe(videos[41].durationSeconds);
  });

  it("builds a 320-video playlist locally in < 200ms as a multi-phase branching DAG without linear chains", () => {
    const videos = makePlaylistVideos(320);
    const t0 = performance.now();
    const localTree = buildLocalPlaylistTree({
      playlistId: "PL320Local",
      title: "320 DSA Zero Quota",
      author: "Mentor",
      videos,
    });
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(200);
    expect(localTree.nodes).toHaveLength(320);
    expect((localTree.chapters ?? []).length).toBeGreaterThanOrEqual(8);
    expect(localTree.nodes[0].videoUrl).toContain(videos[0].videoId);

    const longest = computeLongestLinearChain(localTree);
    expect(longest.length).toBeLessThanOrEqual(8);

    const outlineTree = buildLocalOutlineTree({
      title: "Algorithms",
      sourceText: "## Phase 1\n1. Arrays\n2. Hashing\n3. Two Pointers\n4. Sliding Window",
    });
    expect(outlineTree.nodes).toHaveLength(4);
    expect(outlineTree.chapters).toHaveLength(1);
  });

  it("resumes a 503-interrupted playlist job on the same provider without re-running completed phases", async () => {
    const cfg = createDefaultAIConfig();
    cfg.activeProvider = "gemini";
    cfg.providers.gemini.apiKey = "gem-key";
    saveAIConfig(cfg);

    const videos = makePlaylistVideos(60);
    let failPhase2 = true;
    const requestedPhases: string[] = [];

    globalThis.fetch = vi.fn(async (_url, init) => {
      const bodyStr = String(init?.body ?? "");
      if (bodyStr.includes("videoIndexes")) {
        requestedPhases.push("outline");
        return jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      phases: [
                        { title: "Part 1", videoIndexes: videos.slice(0, 30).map((v) => v.index) },
                        { title: "Part 2", videoIndexes: videos.slice(30).map((v) => v.index) },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        });
      }

      if (bodyStr.includes("Phase 1/2")) {
        requestedPhases.push("phase-1");
        return jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      id: "p1",
                      title: "P1",
                      nodes: [
                        { id: "n1", title: "Module 1 Intro", description: "Start", xp: 80, prerequisites: [], v: [1] },
                      ],
                      edges: [],
                    }),
                  },
                ],
              },
            },
          ],
        });
      }

      requestedPhases.push("phase-2");
      if (failPhase2) {
        return new Response("High demand", { status: 503 });
      }
      return jsonResponse({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    id: "p2",
                    title: "P2",
                    nodes: [
                      { id: "n2", title: "Module 2 Graph", description: "BFS", xp: 100, prerequisites: [], v: [31] },
                    ],
                    edges: [],
                  }),
                },
              ],
            },
          },
        ],
      });
    }) as unknown as typeof fetch;

    await expect(
      generateSkillTreeFromText("60 video playlist", {
        playlistMode: "concept-roadmap",
        maxNodes: 10,
        autoExpandUnderMin: false,
        backoffScheduleSec: [0.02, 0.02, 0.02, 0.02],
        tickIntervalMs: 5,
        disableImplicitUrlDetection: true,
        scopedYouTube: {
          kind: "playlist",
          playlistId: "PL60Same",
          title: "DSA 60",
          channelName: "Mentor",
          videos,
        },
      })
    ).rejects.toBeInstanceOf(GenerationPausedError);

    expect(requestedPhases).toEqual([
      "outline",
      "phase-1",
      "phase-2",
      "phase-2",
      "phase-2",
      "phase-2",
    ]);

    const cp = await loadGenerationCheckpoint();
    expect(cp).not.toBeNull();
    expect(cp!.completedPhaseIndices).toEqual([0]);

    // Same provider recovers Phase 2 without re-running outline or Phase 1
    failPhase2 = false;
    requestedPhases.length = 0;
    const finished = await resumeGenerationFromCheckpoint(cp!);
    expect(requestedPhases).toEqual(["phase-2"]);
    expect(finished.nodes.map((n) => n.title)).toEqual([
      "Module 1 Intro",
      "Module 2 Graph",
    ]);
  });

  it("classifies 504/502/500 as gateway timeout (never rate limit) and caps retries at 2 before failover/pause", async () => {
    const gw504 = classifyProviderError(504, "Gateway Timeout", "NVIDIA NIM");
    expect(gw504.kind).toBe("gateway_timeout");
    expect(gw504.maxRetries).toBe(2);
    expect(gw504.userMessage.toLowerCase()).toContain("gateway timeout (504)");
    expect(gw504.userMessage.toLowerCase()).not.toContain("rate limit");

    const cfg = createDefaultAIConfig();
    cfg.activeProvider = "nvidia";
    cfg.providers.nvidia = {
      apiKey: "nvapi-key",
      model: "moonshotai/kimi-k3.1-pro",
      baseUrl: "https://integrate.api.nvidia.com/v1",
    };
    saveAIConfig(cfg);

    let nvidiaCalls = 0;
    const notices: string[] = [];
    globalThis.fetch = vi.fn(async () => {
      nvidiaCalls += 1;
      return new Response("504 Gateway Time-out", { status: 504 });
    }) as typeof fetch;

    await expect(
      generateSkillTreeFromText("1. Topic", {
        maxNodes: 8,
        backoffScheduleSec: [0.02, 0.02],
        tickIntervalMs: 5,
        onNotice: (m) => notices.push(m),
      })
    ).rejects.toMatchObject({ reason: "gateway-timeout" });

    // Initial attempt + 2 retries = 3 calls total (never 5).
    expect(nvidiaCalls).toBe(3);
    expect(notices.some((n) => /gateway timeout \(504\)/i.test(n))).toBe(true);
    expect(notices.some((n) => /rate limit/i.test(n))).toBe(false);
  });

  it("handles 337-video playlists with ultra-minimal outline prompt and auto local Phase Outline fallback on 504", async () => {
    const cfg = createDefaultAIConfig();
    cfg.activeProvider = "gemini";
    cfg.providers.gemini.apiKey = "gem-key";
    saveAIConfig(cfg);

    const longTitleVideos = Array.from({ length: 337 }, (_, i) => ({
      index: i + 1,
      videoId: `vid${String(i + 1).padStart(8, "0")}`,
      title: `Dynamic Programming & Graph Algorithms Lecture #${i + 1} Extra Verbose Subtitle For Testing Truncation`,
      durationSeconds: 1800,
    }));

    const outlineRequests: Array<{ userText: string; maxOutputTokens: number }> = [];
    let phaseCalls = 0;

    globalThis.fetch = vi.fn(async (_url, init) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        contents?: Array<{ parts?: Array<{ text?: string }> }>;
        generationConfig?: { maxOutputTokens?: number };
      };
      const userText = body.contents?.[0]?.parts?.[0]?.text ?? "";

      if (userText.includes("idx|shortTitle")) {
        outlineRequests.push({
          userText,
          maxOutputTokens: body.generationConfig?.maxOutputTokens ?? 0,
        });
        return new Response("504 Gateway Time-out", { status: 504 });
      }

      phaseCalls += 1;
      const firstIdxMatch = userText.match(/^(\d+)\|/m);
      const firstIdx = firstIdxMatch ? Number(firstIdxMatch[1]) : 1;
      return jsonResponse({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    id: `p-${phaseCalls}`,
                    title: `Phase ${phaseCalls}`,
                    nodes: [
                      {
                        id: `s-${firstIdx}`,
                        title: `Core Skill ${firstIdx}`,
                        description: "Concise skill",
                        xp: 90,
                        prerequisites: [],
                        v: [firstIdx],
                      },
                    ],
                    edges: [],
                  }),
                },
              ],
            },
          },
        ],
      });
    }) as typeof fetch;

    const notices: string[] = [];
    const tree = await generateSkillTreeFromText("337 videos", {
      playlistMode: "concept-roadmap",
      minNodes: 6,
      maxNodes: 20,
      autoExpandUnderMin: false,
      backoffScheduleSec: [0.02, 0.02],
      tickIntervalMs: 5,
      disableImplicitUrlDetection: true,
      onNotice: (m) => notices.push(m),
      scopedYouTube: {
        kind: "playlist",
        playlistId: "PL337Huge",
        title: "Huge 337 Course",
        channelName: "Prof",
        videos: longTitleVideos,
      },
    });

    // Pass 1 used ultra-minimal idx|shortTitle without durations and capped maxOutputTokens <= 2048
    expect(outlineRequests.length).toBeGreaterThanOrEqual(1);
    expect(outlineRequests[0].maxOutputTokens).toBeLessThanOrEqual(2048);
    expect(outlineRequests[0].userText).not.toContain("|30m");

    // Fell back automatically to Local Phase Outline and completed Pass 2 batches cleanly
    expect(
      notices.some((n) => /switched automatically to Local Phase Outline/i.test(n))
    ).toBe(true);
    expect(phaseCalls).toBeGreaterThanOrEqual(10);
    expect(tree.nodes.length).toBeGreaterThanOrEqual(10);

    // Also verify applyLocalPhaseOutlineToCheckpoint helper populates missing phases in <20ms
    const cp = await loadGenerationCheckpoint();
    if (cp) {
      const bareCp = { ...cp, outlinePhases: [] };
      const updated = await applyLocalPhaseOutlineToCheckpoint(bareCp, 30);
      expect(updated?.outlinePhases.length).toBeGreaterThanOrEqual(10);
    }
  });
});
