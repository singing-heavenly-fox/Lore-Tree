import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  extractYouTubeSource,
  parseChaptersFromDescription,
  parseYouTubeSourceUrl,
} from "../youtubeExtractor";
import {
  buildCombinedSourceText,
  computeCombinedQueueSummary,
  createAttachedYouTubeItem,
  formatWatchDuration,
  getYouTubeSelectedWatchSeconds,
  moveAttachedItem,
  recommendSkillRangeForUnifiedQueue,
  type AttachedSourceItem,
  type UnifiedQueueItem,
} from "../sourceQueue";
import {
  buildAiPrompt,
  generateSkillTreeFromText,
  saveGeminiApiKey,
  saveGeminiModel,
} from "../aiGenerator";
import { formatVideoChipLabel } from "../blueprintHelpers";
import {
  createBackup,
  loadProfile,
  parseBackup,
  saveAIConfig,
} from "../storage";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("parseYouTubeSourceUrl", () => {
  it("parses watch, youtu.be, shorts, live, and playlist URLs", () => {
    expect(
      parseYouTubeSourceUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")
    ).toMatchObject({
      kind: "video",
      videoId: "dQw4w9WgXcQ",
      playlistId: null,
      startSec: 0,
      isAmbiguous: false,
    });

    expect(
      parseYouTubeSourceUrl("https://youtu.be/abcDEF12345?t=90s")
    ).toMatchObject({
      kind: "video",
      videoId: "abcDEF12345",
      playlistId: null,
      startSec: 90,
      isAmbiguous: false,
    });

    expect(
      parseYouTubeSourceUrl("https://youtube.com/shorts/xyz_9876543")
    ).toMatchObject({
      kind: "video",
      videoId: "xyz_9876543",
      playlistId: null,
    });

    expect(
      parseYouTubeSourceUrl("https://www.youtube.com/live/liveID12345?t=1m15s")
    ).toMatchObject({
      kind: "video",
      videoId: "liveID12345",
      startSec: 75,
    });

    expect(
      parseYouTubeSourceUrl(
        "https://www.youtube.com/playlist?list=PL8dPuuaLjXtNlUrzyH5r6jN9ulIgZBpdo"
      )
    ).toMatchObject({
      kind: "playlist",
      videoId: null,
      playlistId: "PL8dPuuaLjXtNlUrzyH5r6jN9ulIgZBpdo",
      isAmbiguous: false,
    });
  });

  it("returns both IDs when a link combines v= video ID, list= playlist ID, and t= timestamp", () => {
    const combined = parseYouTubeSourceUrl(
      "https://www.youtube.com/watch?v=VideoID1234&list=PLPlaylist99&t=90s"
    );
    expect(combined).toEqual({
      videoId: "VideoID1234",
      playlistId: "PLPlaylist99",
      startSec: 90,
      kind: "both",
      isAmbiguous: true,
      singleVideoUrl: "https://www.youtube.com/watch?v=VideoID1234&t=90",
      playlistUrl: "https://www.youtube.com/playlist?list=PLPlaylist99",
      normalizedUrl: "https://www.youtube.com/watch?v=VideoID1234&t=90",
    });

    const shortCombined = parseYouTubeSourceUrl(
      "https://youtu.be/VideoID1234?list=PLShortList&t=1h2m3s"
    );
    expect(shortCombined?.isAmbiguous).toBe(true);
    expect(shortCombined?.playlistId).toBe("PLShortList");
    expect(shortCombined?.startSec).toBe(3723);
  });

  it("returns null for unrelated URLs or plain text", () => {
    expect(parseYouTubeSourceUrl("https://example.com/watch?v=123")).toBeNull();
    expect(parseYouTubeSourceUrl("Chapter 1: Dynamic Programming")).toBeNull();
  });
});

describe("parseChaptersFromDescription", () => {
  it("parses MM:SS and HH:MM:SS formats, sorts, deduplicates, and computes exact endSec", () => {
    const description = `
Check notes at https://example.com/12:30/docs
Office hours at 10:30am tomorrow

[05:15] Setup
0:00 Intro
(12:30) - Joins
05:15 Duplicate Setup Should Skip
Functions and Scope - 21:00
1:04:12 Dynamic Programming
`;

    const chapters = parseChaptersFromDescription(description, 4200);
    expect(chapters).toEqual([
      { title: "Intro", startSec: 0, endSec: 315 },
      { title: "Setup", startSec: 315, endSec: 750 },
      { title: "Joins", startSec: 750, endSec: 1260 },
      { title: "Functions and Scope", startSec: 1260, endSec: 3852 },
      { title: "Dynamic Programming", startSec: 3852, endSec: 4200 },
    ]);
  });

  it("falls back to startSec as endSec on last chapter when total duration is unknown", () => {
    const chapters = parseChaptersFromDescription("0:00 Start\n10:00 Part 2");
    expect(chapters).toEqual([
      { title: "Start", startSec: 0, endSec: 600 },
      { title: "Part 2", startSec: 600, endSec: 600 },
    ]);
  });
});

describe("extractYouTubeSource", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("prefers local dev middleware for video chapters and transcript fallback", async () => {
    // Case A: middleware returns chapters directly
    globalThis.fetch = vi.fn(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/yt-meta")) {
        return jsonResponse({
          title: "Graph Algorithms",
          author: "CS Lectures",
          durationSeconds: 1800,
          description: "",
          chapters: [
            { seconds: 0, topic: "BFS" },
            { seconds: 900, topic: "DFS" },
          ],
        });
      }
      return new Response("Not found", { status: 404 });
    }) as unknown as typeof fetch;

    const withChapters = await extractYouTubeSource(
      "https://www.youtube.com/watch?v=GraphVid123"
    );
    expect(withChapters).toMatchObject({
      kind: "video",
      id: "GraphVid123",
      title: "Graph Algorithms",
      channelName: "CS Lectures",
      totalDurationSec: 1800,
      quality: "chapters",
      chapters: [
        { title: "BFS", startSec: 0, endSec: 900 },
        { title: "DFS", startSec: 900, endSec: 1800 },
      ],
    });

    // Case B: middleware returns no chapters -> fetches /api/yt-transcript cleanly
    globalThis.fetch = vi.fn(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/yt-meta")) {
        return jsonResponse({
          title: "Quick Overview",
          author: "Lecturer",
          durationSeconds: 400,
          description: "Overview talk",
          chapters: [],
        });
      }
      if (url.startsWith("/api/yt-transcript")) {
        return jsonResponse({
          text: "Today we cover greedy choice properties.",
          hasCaptions: true,
        });
      }
      return new Response("Not found", { status: 404 });
    }) as unknown as typeof fetch;

    const withTranscript = await extractYouTubeSource(
      "https://youtu.be/GraphVid123"
    );
    expect(withTranscript.quality).toBe("transcript");
    expect(withTranscript.transcriptText).toBe(
      "Today we cover greedy choice properties."
    );
  });

  it("paginates full 189-video YouTube Data API v3 playlists past 100 videos with 50-ID batching, progress, skipped unavailable tracking, and abort", async () => {
    localStorage.setItem("youtube-data-api-key", "yt-api-secret");

    const videosApiBatches: number[] = [];
    const progressEvents: Array<{ phase: string; fetched: number; total: number | null }> = [];

    globalThis.fetch = vi.fn(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/")) {
        return new Response("<html>not json</html>", { status: 404 });
      }
      if (url.includes("/youtube/v3/playlists")) {
        return jsonResponse({
          items: [
            {
              snippet: {
                title: "Full DSA 189 Course",
                channelTitle: "Algorithms Academy",
              },
            },
          ],
        });
      }
      if (url.includes("/youtube/v3/playlistItems")) {
        const parsed = new URL(url);
        const token = parsed.searchParams.get("pageToken") ?? "";
        const pageIndex = token ? Number(token.replace("PAGE_", "")) : 0;
        const start = pageIndex * 50;
        const count = Math.min(50, 189 - start);
        const nextToken =
          start + count < 189 ? `PAGE_${pageIndex + 1}` : undefined;

        return jsonResponse({
          ...(nextToken ? { nextPageToken: nextToken } : {}),
          pageInfo: { totalResults: 189 },
          items: Array.from({ length: count }, (_, idx) => {
            const num = start + idx + 1;
            const id = `vid${String(num).padStart(8, "0")}`;
            const isPrivate = num === 10 || num === 105;
            const isDeleted = num === 150;
            return {
              contentDetails: { videoId: id },
              snippet: {
                title: isPrivate
                  ? "Private video"
                  : isDeleted
                    ? "Deleted video"
                    : `DSA Lecture ${num}`,
                videoOwnerChannelTitle: "Algorithms Academy",
              },
            };
          }),
        });
      }
      if (url.includes("/youtube/v3/videos")) {
        const parsed = new URL(url);
        const ids = (parsed.searchParams.get("id") ?? "")
          .split(",")
          .filter(Boolean);
        videosApiBatches.push(ids.length);
        return jsonResponse({
          items: ids.map((id) => ({
            id,
            snippet: { description: `Notes for ${id}` },
            contentDetails: { duration: "PT12M0S" },
          })),
        });
      }
      return new Response("Not found", { status: 404 });
    }) as unknown as typeof fetch;

    const playlist = await extractYouTubeSource(
      "https://www.youtube.com/watch?v=vid00000001&list=PLFullDSA189",
      {
        preferredKind: "playlist",
        onProgress: (p) => progressEvents.push(p),
      }
    );

    expect(playlist.kind).toBe("playlist");
    expect(playlist.quality).toBe("playlist");
    expect(playlist.title).toBe("Full DSA 189 Course");
    // 189 total - 3 unavailable (2 private + 1 deleted) = 186 available videos
    expect(playlist.videos).toHaveLength(186);
    expect(playlist.skippedUnavailableCount).toBe(3);
    expect(playlist.totalPlaylistResults).toBe(189);
    // Strict 50-ID batching: 50, 50, 50, 36
    expect(videosApiBatches.every((size) => size <= 50)).toBe(true);
    expect(videosApiBatches.reduce((sum, n) => sum + n, 0)).toBe(186);
    expect(progressEvents.some((p) => p.phase === "listing" && p.total === 189)).toBe(true);
    expect(progressEvents.some((p) => p.phase === "details" && p.fetched === 186)).toBe(true);
    expect(playlist.videos?.[0]).toMatchObject({
      videoId: "vid00000001",
      title: "DSA Lecture 1",
      durationSec: 720,
      selected: true,
    });
    expect(playlist.videos?.[playlist.videos.length - 1]).toMatchObject({
      videoId: "vid00000189",
      title: "DSA Lecture 189",
    });

    // Respects AbortSignal cleanly
    const controller = new AbortController();
    controller.abort();
    await expect(
      extractYouTubeSource("https://www.youtube.com/playlist?list=PLFullDSA189", {
        signal: controller.signal,
      })
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  it("falls back cleanly to zero-key public oEmbed on static deployments and respects preferredKind='video'", async () => {
    globalThis.fetch = vi.fn(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/")) {
        throw new Error("Static deploy: no /api routes");
      }
      if (url.startsWith("https://noembed.com/embed")) {
        return jsonResponse({
          title: "SQL Indexing Deep Dive",
          author_name: "DB Channel",
        });
      }
      return new Response("Not found", { status: 404 });
    }) as unknown as typeof fetch;

    const singleFromCombined = await extractYouTubeSource(
      "https://www.youtube.com/watch?v=SqlVid12345&list=PLDbCourse&t=90s",
      { preferredKind: "video" }
    );

    expect(singleFromCombined).toEqual({
      kind: "video",
      id: "SqlVid12345",
      title: "SQL Indexing Deep Dive",
      channelName: "DB Channel",
      thumbnailUrl: "https://i.ytimg.com/vi/SqlVid12345/hqdefault.jpg",
      totalDurationSec: 0,
      chapters: [],
      quality: "title-only",
    });

    const playlistFromOEmbed = await extractYouTubeSource(
      "https://www.youtube.com/playlist?list=PLDbCourse"
    );
    expect(playlistFromOEmbed.kind).toBe("playlist");
    expect(playlistFromOEmbed.quality).toBe("playlist");
    expect(playlistFromOEmbed.title).toBe("SQL Indexing Deep Dive");
  });

  it("combines 2 YouTube sources + 1 PDF in a unified queue, scopes videos/chapters, and generates mixed trees cleanly", async () => {
    const ytChapters = createAttachedYouTubeItem(
      "yt-1",
      "https://www.youtube.com/watch?v=VideoAlpha1",
      {
        kind: "video",
        id: "VideoAlpha1",
        title: "Graphs & Trees Lecture",
        channelName: "MIT OCW",
        thumbnailUrl: "https://i.ytimg.com/vi/VideoAlpha1/hqdefault.jpg",
        totalDurationSec: 3600,
        quality: "chapters",
        chapters: [
          { title: "Intro", startSec: 0, endSec: 600 },
          { title: "BFS Traversal", startSec: 600, endSec: 1800 },
          { title: "Dijkstra Shortest Path", startSec: 1800, endSec: 3600 },
        ],
      }
    );
    // Uncheck Intro chapter (0s) and verify duration updates dynamically
    ytChapters.selectedChapterStarts.delete(0);
    expect(getYouTubeSelectedWatchSeconds(ytChapters)).toBe(3000);
    expect(formatWatchDuration(3000)).toBe("50m");

    const ytPlaylist = createAttachedYouTubeItem(
      "yt-2",
      "https://www.youtube.com/playlist?list=PLAlgorithms",
      {
        kind: "playlist",
        id: "PLAlgorithms",
        title: "DP Practice Series",
        channelName: "Algo Channel",
        thumbnailUrl: "",
        totalDurationSec: 7200,
        chapters: [],
        quality: "playlist",
        videos: [
          {
            videoId: "introVid001",
            title: "Channel Trailer (Intro)",
            durationSec: 600,
            thumbnailUrl: "",
            selected: false, // unchecked!
          },
          {
            videoId: "dpKnapsack2",
            title: "0/1 Knapsack Explained",
            durationSec: 1800,
            thumbnailUrl: "",
            selected: true,
          },
          {
            videoId: "dpLcsVideo3",
            title: "Longest Common Subsequence",
            durationSec: 2400,
            thumbnailUrl: "",
            selected: true,
          },
        ],
      }
    );
    expect(getYouTubeSelectedWatchSeconds(ytPlaylist)).toBe(4200); // 1h 10m

    const pdfFile = new File(["%PDF-syllabus"], "CourseSyllabus.pdf", {
      type: "application/pdf",
    });
    const pdfItem: AttachedSourceItem = {
      id: "doc-1",
      file: pdfFile,
      document: {
        kind: "pdf",
        fileName: "CourseSyllabus.pdf",
        pageCount: 2,
        outline: [{ title: "Module 1", pageNumber: 1 }],
        pages: [
          { pageNumber: 1, text: "Module 1: Asymptotic notation.", charCount: 30 },
          { pageNumber: 2, text: "Module 2: Graph shortest paths.", charCount: 31 },
        ],
        quality: "high",
        estimatedTokens: 20,
        markdown: "Module 1\n\nModule 2",
      },
      selectedPages: new Set([1, 2]),
    };

    // Reorder: PDF first, then Video, then Playlist
    let queue: UnifiedQueueItem[] = [ytChapters, ytPlaylist, pdfItem];
    queue = moveAttachedItem(queue, 2, "up");
    queue = moveAttachedItem(queue, 1, "up");
    expect(queue.map((q) => q.id)).toEqual(["doc-1", "yt-1", "yt-2"]);

    const summary = computeCombinedQueueSummary(queue);
    expect(summary.fileCount).toBe(3);
    expect(summary.docCount).toBe(1);
    expect(summary.youtubeCount).toBe(2);
    expect(summary.selectedWatchSeconds).toBe(7200); // 50m + 70m = 2h
    expect(formatWatchDuration(summary.selectedWatchSeconds)).toBe("2h");

    const rangeBefore = recommendSkillRangeForUnifiedQueue(queue);
    expect(rangeBefore).not.toBeNull();

    // Also test manual pasted chapters on a title-only video item
    const titleOnlyVideo = createAttachedYouTubeItem(
      "yt-manual",
      "https://youtu.be/ManualVid99",
      {
        kind: "video",
        id: "ManualVid99",
        title: "Offline Talk",
        channelName: "Conf",
        thumbnailUrl: "",
        totalDurationSec: 0,
        chapters: [],
        quality: "title-only",
      }
    );
    titleOnlyVideo.manualNotes = "0:00 Warmup\n12:00 Core Proof";
    const combinedText = buildCombinedSourceText([...queue, titleOnlyVideo]);
    expect(combinedText).toContain("=== SOURCE 1: CourseSyllabus.pdf (Pages 1-2) ===");
    expect(combinedText).toContain(
      "=== VIDEO 1: Graphs & Trees Lecture (00:00–1:00:00) ==="
    );
    expect(combinedText).toContain("=== PLAYLIST 1: DP Practice Series ===");
    expect(combinedText).not.toContain("Channel Trailer (Intro)");
    expect(combinedText).toContain("[10:00–30:00] BFS Traversal");
    expect(combinedText).toContain("dpKnapsack2");
    expect(combinedText).toContain("12:00 Core Proof");

    // Verify mixed-queue generation ignores implicit single-URL override and emits merged tree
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

    let geminiRequestCalls = 0;
    globalThis.fetch = vi.fn(async (input) => {
      const url = String(input);
      if (url.includes("generativelanguage.googleapis.com")) {
        geminiRequestCalls += 1;
        return jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      id: "mixed-curriculum",
                      title: "Graphs & DP Curriculum",
                      nodes: [
                        {
                          id: "asymptotics",
                          title: "Asymptotic Bounds",
                          description: "Big-O from syllabus",
                          xp: 100,
                          prerequisites: [],
                          status: "Locked",
                          notes: "",
                          links: [],
                          resourceUrl: "",
                          sourceFile: "CourseSyllabus.pdf",
                          pdfPages: [1, 1],
                        },
                        {
                          id: "bfs",
                          title: "BFS Traversal",
                          description: "Breadth-first search",
                          xp: 150,
                          prerequisites: ["asymptotics"],
                          status: "Locked",
                          notes: "",
                          links: [],
                          resourceUrl: "https://www.youtube.com/watch?v=VideoAlpha1&t=600",
                        },
                      ],
                      edges: [{ source: "asymptotics", target: "bfs" }],
                      chapters: [
                        { id: "c1", title: "Syllabus Foundations", nodeIds: ["asymptotics"] },
                        { id: "c2", title: "Video Lectures", nodeIds: ["bfs"] },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        });
      }
      throw new Error(`Unexpected external fetch: ${url}`);
    }) as unknown as typeof fetch;

    const mixedTree = await generateSkillTreeFromText(
      buildCombinedSourceText(queue),
      {
        minNodes: 2,
        maxNodes: 15,
        autoExpandUnderMin: false,
        disableImplicitUrlDetection: true,
        sourceFileNames: [
          "CourseSyllabus.pdf",
          "YouTube: Graphs & Trees Lecture",
          "Playlist: DP Practice Series",
        ],
      }
    );

    expect(geminiRequestCalls).toBe(1);
    expect(mixedTree.nodes.find((n) => n.id === "bfs")?.resourceUrl).toBe(
      "https://www.youtube.com/watch?v=VideoAlpha1&t=600"
    );
    expect(mixedTree.nodes.find((n) => n.id === "asymptotics")?.sourceFile).toBe(
      "CourseSyllabus.pdf"
    );
  });

  it("includes video-specific preset rules and min-max skill range in Copy AI Prompt", () => {
    const roadmapPrompt = buildAiPrompt(
      "=== VIDEO 1: Java Full Course (00:00–4:00:00) ===\n[00:00–20:00] Variables",
      60,
      "course-roadmap",
      "",
      ["Java Full Course"],
      40
    );
    expect(roadmapPrompt).toContain("AT LEAST 40");
    expect(roadmapPrompt).toContain("AT MOST 60");
    expect(roadmapPrompt.toLowerCase()).toContain("phase");

    const codeAlongPrompt = buildAiPrompt(
      "=== VIDEO 1: Java Full Course (00:00–4:00:00) ===",
      50,
      "code-along",
      "",
      ["Java Full Course"],
      30
    );
    expect(codeAlongPrompt.toLowerCase()).toContain("implementation");

    const digestPrompt = buildAiPrompt(
      "=== VIDEO 1: Java Full Course (00:00–4:00:00) ===",
      30,
      "fast-digest",
      "",
      ["Java Full Course"],
      15
    );
    expect(digestPrompt.toLowerCase()).toContain("high-yield");
  });

  it("enforces minSkills 40-60 on long chaptered video via auto-expansion, assigns distinct phase colors, clamps timestamps, and formats video pills", async () => {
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

    const longVideo = createAttachedYouTubeItem(
      "yt-long",
      "https://www.youtube.com/watch?v=JavaFull4Hr",
      {
        kind: "video",
        id: "JavaFull4Hr",
        title: "Java Full Course",
        channelName: "Code Academy",
        thumbnailUrl: "https://i.ytimg.com/vi/JavaFull4Hr/hqdefault.jpg",
        totalDurationSec: 14400, // 4 hours
        quality: "chapters",
        chapters: [
          { title: "Basics & Types", startSec: 0, endSec: 3600 },
          { title: "OOP & Interfaces", startSec: 3600, endSec: 7200 },
          { title: "Collections & Streams", startSec: 7200, endSec: 10800 },
          { title: "Concurrency", startSec: 10800, endSec: 14400 },
        ],
      }
    );

    const requestBodies: Array<Record<string, unknown>> = [];
    let callCount = 0;

    globalThis.fetch = vi.fn(async (_input, init) => {
      callCount += 1;
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      requestBodies.push(body);

      if (callCount === 1) {
        const initialNodes = Array.from({ length: 25 }, (_, i) => ({
          id: `java-skill-${i + 1}`,
          title: `Java Topic ${i + 1}`,
          description: `Covers step ${i + 1}`,
          xp: 100,
          prerequisites: i > 0 ? [`java-skill-${i}`] : [],
          status: "Locked",
          notes: "",
          links: [],
          resourceUrl: "",
          videoId: "JavaFull4Hr",
          videoTitle: "Java Full Course",
          videoStartSec: i === 0 ? 860 : i * 400,
          videoEndSec: i === 0 ? 99999 : i * 400 + 350, // i===0 intentionally exceeds 14400s
        }));

        return jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      id: "java-course-tree",
                      title: "Java Full Course",
                      nodes: initialNodes,
                      edges: initialNodes.slice(1).map((n, idx) => ({
                        source: initialNodes[idx].id,
                        target: n.id,
                      })),
                      chapters: [
                        { id: "p1", title: "Basics & Types", nodeIds: initialNodes.slice(0, 7).map((n) => n.id) },
                        { id: "p2", title: "OOP & Interfaces", nodeIds: initialNodes.slice(7, 13).map((n) => n.id) },
                        { id: "p3", title: "Collections & Streams", nodeIds: initialNodes.slice(13, 19).map((n) => n.id) },
                        { id: "p4", title: "Concurrency", nodeIds: initialNodes.slice(19).map((n) => n.id) },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        });
      }

      // Expansion pass returns 18 additional skills with valid phaseId mappings
      const extraNodes = Array.from({ length: 18 }, (_, i) => ({
        id: `java-extra-${i + 1}`,
        title: `Java Practice ${i + 1}`,
        description: `Hands-on exercise ${i + 1}`,
        xp: 120,
        prerequisites: [i % 2 === 0 ? "java-skill-1" : "java-skill-14"],
        phaseId: ["p1", "p2", "p3", "p4"][i % 4],
        videoId: "JavaFull4Hr",
        videoStartSec: 860 + i * 300,
        videoEndSec: 1690 + i * 300,
      }));

      return jsonResponse({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({ nodes: extraNodes }),
                },
              ],
            },
          },
        ],
      });
    }) as unknown as typeof fetch;

    const tree = await generateSkillTreeFromText(buildCombinedSourceText([longVideo]), {
      minNodes: 40,
      maxNodes: 60,
      autoExpandUnderMin: true,
      documentType: "course-roadmap",
      disableImplicitUrlDetection: true,
      videoSources: [
        {
          videoId: "JavaFull4Hr",
          title: "Java Full Course",
          url: "https://www.youtube.com/watch?v=JavaFull4Hr",
          durationSec: 14400,
        },
      ],
    });

    // Verified deficit auto-expansion reached >= 40 unique skills without exceeding 60
    expect(callCount).toBe(2);
    expect(tree.nodes.length).toBeGreaterThanOrEqual(40);
    expect(tree.nodes.length).toBeLessThanOrEqual(60);

    // Dynamic maxOutputTokens scaled cleanly for maxNodes=60
    const genConfig = requestBodies[0]?.generationConfig as
      | { maxOutputTokens?: number }
      | undefined;
    expect(genConfig?.maxOutputTokens).toBeGreaterThanOrEqual(60 * 180);

    // Distinct Phase colors assigned automatically
    const phaseColors = new Set(
      (tree.chapters ?? []).map((c) => c.colorToken).filter(Boolean)
    );
    expect(phaseColors.size).toBe((tree.chapters ?? []).length);

    // Defensively clamped video timestamps & computed URL
    const firstNode = tree.nodes.find((n) => n.id === "java-skill-1")!;
    expect(firstNode.videoStartSec).toBe(860);
    expect(firstNode.videoEndSec).toBe(14400);
    expect(firstNode.videoUrl).toBe("https://www.youtube.com/watch?v=JavaFull4Hr&t=860");
    expect(firstNode.resourceUrl).toBe("https://www.youtube.com/watch?v=JavaFull4Hr&t=860");

    // Compact bottom-footer video pill formatting (14:20–28:10)
    const pill = formatVideoChipLabel({
      id: "n",
      title: "Streams",
      description: "",
      xp: 100,
      prerequisites: [],
      status: "Locked",
      notes: "",
      links: [],
      videoTitle: "Java Full Course",
      videoStartSec: 860,
      videoEndSec: 1690,
    });
    expect(pill).not.toBeNull();
    expect(pill?.label).toBe("Java Full Course · 14:20–28:10");
  });

  it("generates from a Playlist + PDF combo with valid timestamps, distinct phases, and v1 backup round-trip", async () => {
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

    const playlistItem = createAttachedYouTubeItem(
      "yt-pl",
      "https://www.youtube.com/playlist?list=PLSysDesign",
      {
        kind: "playlist",
        id: "PLSysDesign",
        title: "Systems Design Series",
        channelName: "Arch Lab",
        thumbnailUrl: "",
        totalDurationSec: 3600,
        chapters: [],
        quality: "playlist",
        videos: [
          {
            videoId: "SysVid001",
            title: "Caching Fundamentals",
            durationSec: 1200,
            thumbnailUrl: "",
            selected: true,
          },
          {
            videoId: "SysVid002",
            title: "Consistent Hashing",
            durationSec: 1800,
            thumbnailUrl: "",
            selected: true,
          },
        ],
      }
    );

    const syllabusPdf: AttachedSourceItem = {
      id: "pdf-sys",
      file: new File(["%PDF"], "SystemsSyllabus.pdf", { type: "application/pdf" }),
      document: {
        kind: "pdf",
        fileName: "SystemsSyllabus.pdf",
        pageCount: 2,
        outline: [],
        pages: [
          { pageNumber: 1, text: "Week 1: Caching and eviction", charCount: 28 },
          { pageNumber: 2, text: "Week 2: Partitioning and hashing", charCount: 32 },
        ],
        quality: "high",
        estimatedTokens: 20,
        markdown: "Week 1\n\nWeek 2",
      },
      selectedPages: new Set([1, 2]),
    };

    const combined = buildCombinedSourceText([playlistItem, syllabusPdf]);
    expect(combined).toContain("=== PLAYLIST 1: Systems Design Series ===");
    expect(combined).toContain("=== SOURCE 2: SystemsSyllabus.pdf (Pages 1-2) ===");

    globalThis.fetch = vi.fn(async () =>
      jsonResponse({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    id: "sys-design-combo",
                    title: "Systems Design Roadmap",
                    nodes: [
                      {
                        id: "cache-basics",
                        title: "LRU Cache Eviction",
                        description: "Cache fundamentals from PDF and lecture",
                        xp: 100,
                        prerequisites: [],
                        sourceFile: "SystemsSyllabus.pdf",
                        pdfPages: [1, 1],
                        videoId: "SysVid001",
                        videoTitle: "Caching Fundamentals",
                        videoStartSec: 120,
                        videoEndSec: 540,
                      },
                      {
                        id: "consistent-hash",
                        title: "Consistent Hashing Rings",
                        description: "Virtual nodes and key distribution",
                        xp: 150,
                        prerequisites: ["cache-basics"],
                        videoId: "SysVid002",
                        videoTitle: "Consistent Hashing",
                        videoStartSec: 60,
                        videoEndSec: 2500, // exceeds 1800s duration -> clamped
                      },
                    ],
                    edges: [{ source: "cache-basics", target: "consistent-hash" }],
                    chapters: [
                      { id: "ph-1", title: "Caching", nodeIds: ["cache-basics"] },
                      { id: "ph-2", title: "Partitioning", nodeIds: ["consistent-hash"] },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      })
    ) as unknown as typeof fetch;

    const tree = await generateSkillTreeFromText(combined, {
      minNodes: 2,
      maxNodes: 20,
      autoExpandUnderMin: false,
      documentType: "course-roadmap",
      disableImplicitUrlDetection: true,
      sourceFileNames: ["Playlist: Systems Design Series", "SystemsSyllabus.pdf"],
      videoSources: [
        {
          videoId: "SysVid001",
          title: "Caching Fundamentals",
          url: "https://www.youtube.com/watch?v=SysVid001",
          durationSec: 1200,
        },
        {
          videoId: "SysVid002",
          title: "Consistent Hashing",
          url: "https://www.youtube.com/watch?v=SysVid002",
          durationSec: 1800,
        },
      ],
    });

    const chapters = tree.chapters ?? [];
    expect(chapters.length).toBe(2);
    expect(chapters[0].colorToken).toBeTruthy();
    expect(chapters[1].colorToken).toBeTruthy();
    expect(chapters[0].colorToken).not.toBe(chapters[1].colorToken);

    const hashNode = tree.nodes.find((n) => n.id === "consistent-hash")!;
    expect(hashNode.videoStartSec).toBe(60);
    expect(hashNode.videoEndSec).toBe(1800);
    expect(hashNode.videoUrl).toBe("https://www.youtube.com/watch?v=SysVid002&t=60");

    // Verify .loretree.json v1 backup preserves optional video citation fields cleanly
    const backup = createBackup(
      { activeTreeId: tree.id, trees: [tree] },
      {},
      {},
      loadProfile()
    );
    const restored = parseBackup(JSON.stringify(backup));
    expect(restored).not.toBeNull();
    const restoredNode = restored!.library.trees[0].nodes.find(
      (n) => n.id === "consistent-hash"
    )!;
    expect(restoredNode.videoId).toBe("SysVid002");
    expect(restoredNode.videoTitle).toBe("Consistent Hashing");
    expect(restoredNode.videoStartSec).toBe(60);
    expect(restoredNode.videoEndSec).toBe(1800);
    expect(restoredNode.videoUrl).toBe("https://www.youtube.com/watch?v=SysVid002&t=60");
  });
});
