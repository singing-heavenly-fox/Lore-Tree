import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

const execFileAsync = promisify(execFile);

interface YouTubeChapter {
  timeLabel: string;
  seconds: number;
  topic: string;
}

function timestampToSeconds(value: string): number {
  const parts = value.split(":").map((part) => Number(part));
  if (
    parts.length < 2 ||
    parts.length > 3 ||
    parts.some((part) => !Number.isFinite(part) || part < 0)
  ) {
    return 0;
  }
  return Math.max(
    0,
    Math.floor(parts.reduce((total, part) => total * 60 + part, 0))
  );
}

function parseChapters(description: string): YouTubeChapter[] {
  const chapters: YouTubeChapter[] = [];

  for (const line of description.split(/\r?\n/)) {
    const leading = line.match(
      /^\s*(?:[-*•]\s*|\d+[.)]\s*)?[[(]?(\d{1,2}(?::\d{2}){1,2})[\])]?(?=$|[\s\-–—:.)|])(?:\s*[-–—]\s*[[(]?\d{1,2}(?::\d{2}){1,2}[\])]?)?\s*[-–—:.)|]?\s*(.+?)\s*$/
    );
    if (leading) {
      const topic = leading[2]
        .replace(/^[-–—:.)|\s]+/, "")
        .replace(/[-–—:|\s]+$/, "")
        .trim();
      if (topic && /[\p{L}\p{N}]/u.test(topic)) {
        chapters.push({
          timeLabel: leading[1],
          seconds: timestampToSeconds(leading[1]),
          topic,
        });
        continue;
      }
    }

    const trailing = line.match(
      /^\s*(?:[-*•]\s*|\d+[.)]\s*)?(.+?)\s*(?:[-–—:.)|]\s*[[(]?|[[(])(\d{1,2}(?::\d{2}){1,2})[\])]?\s*$/
    );
    if (trailing) {
      const topic = trailing[1]
        .replace(/^[-–—:.)|\s]+/, "")
        .replace(/[-–—:|\s]+$/, "")
        .trim();
      if (topic && /[\p{L}\p{N}]/u.test(topic)) {
        chapters.push({
          timeLabel: trailing[2],
          seconds: timestampToSeconds(trailing[2]),
          topic,
        });
      }
    }
  }

  return chapters.sort((a, b) => a.seconds - b.seconds);
}

function extractBalancedJson(source: string, start: number): string | null {
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = start; index < source.length; index += 1) {
    const char = source[index];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
    } else if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }

  return null;
}

function extractPlayerResponse(
  html: string
): Record<string, unknown> | null {
  const markerIndex = html.indexOf("ytInitialPlayerResponse");
  if (markerIndex === -1) return null;

  const objectStart = html.indexOf("{", markerIndex);
  if (objectStart === -1) return null;

  const json = extractBalancedJson(html, objectStart);
  if (!json) return null;

  try {
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function collectObjectsWithKey(
  value: unknown,
  key: string,
  found: Record<string, unknown>[]
): void {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) collectObjectsWithKey(item, key, found);
    return;
  }

  const record = value as Record<string, unknown>;
  const match = record[key];
  if (match && typeof match === "object" && !Array.isArray(match)) {
    found.push(match as Record<string, unknown>);
  }
  for (const child of Object.values(record)) {
    collectObjectsWithKey(child, key, found);
  }
}

function readYouTubeText(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const record = value as Record<string, unknown>;
  if (typeof record.simpleText === "string") return record.simpleText;
  if (Array.isArray(record.runs)) {
    return record.runs
      .map((run) => {
        if (!run || typeof run !== "object") return "";
        const text = (run as Record<string, unknown>).text;
        return typeof text === "string" ? text : "";
      })
      .join("");
  }
  return "";
}

function decodeJsStringLiteral(value: string): string {
  let result = "";

  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (char !== "\\") {
      result += char;
      continue;
    }

    const next = value[index + 1];
    if (next === undefined) {
      result += "\\";
      break;
    }
    index += 1;

    if (next === "x") {
      const hex = value.slice(index + 1, index + 3);
      if (/^[0-9a-f]{2}$/i.test(hex)) {
        result += String.fromCharCode(parseInt(hex, 16));
        index += 2;
      } else {
        result += "\\x";
      }
    } else if (next === "u") {
      const hex = value.slice(index + 1, index + 5);
      if (/^[0-9a-f]{4}$/i.test(hex)) {
        result += String.fromCharCode(parseInt(hex, 16));
        index += 4;
      } else {
        result += "\\u";
      }
    } else if (next === "n") {
      result += "\n";
    } else if (next === "r") {
      result += "\r";
    } else if (next === "t") {
      result += "\t";
    } else if (next === "b") {
      result += "\b";
    } else if (next === "f") {
      result += "\f";
    } else {
      result += next;
    }
  }

  return result;
}

function extractInitialData(
  html: string
): Record<string, unknown> | null {
  const marker = html.match(
    /(?:var\s+ytInitialData|window\[["']ytInitialData["']\])\s*=\s*/
  );
  if (!marker || marker.index === undefined) return null;

  let cursor = marker.index + marker[0].length;
  while (cursor < html.length && /\s/.test(html[cursor])) cursor += 1;

  let json: string | null = null;

  if (html[cursor] === "{") {
    json = extractBalancedJson(html, cursor);
  } else if (html[cursor] === "'" || html[cursor] === '"') {
    const quote = html[cursor];
    const stringStart = cursor + 1;
    let stringEnd = stringStart;
    let escaped = false;

    for (; stringEnd < html.length; stringEnd += 1) {
      const char = html[stringEnd];
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === quote) {
        break;
      }
    }

    if (stringEnd < html.length) {
      json = decodeJsStringLiteral(
        html.slice(stringStart, stringEnd)
      );
    }
  }

  if (!json) return null;

  try {
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function parsePlaylistVideoRenderer(
  renderer: Record<string, unknown>
): { videoId: string; title: string; durationSeconds: number } | null {
  const videoId =
    typeof renderer.videoId === "string" ? renderer.videoId : "";
  if (!videoId) return null;

  const lengthSeconds =
    typeof renderer.lengthSeconds === "string"
      ? Number(renderer.lengthSeconds)
      : typeof renderer.lengthSeconds === "number"
        ? renderer.lengthSeconds
        : 0;

  return {
    videoId,
    title: readYouTubeText(renderer.title) || "Untitled video",
    durationSeconds:
      Number.isFinite(lengthSeconds) && lengthSeconds > 0
        ? Math.floor(lengthSeconds)
        : timestampToSeconds(readYouTubeText(renderer.lengthText)),
  };
}

function parseIsoDuration(value: string): number {
  const match = value.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!match) return 0;
  return (
    (Number(match[1]) || 0) * 3600 +
    (Number(match[2]) || 0) * 60 +
    (Number(match[3]) || 0)
  );
}

function findContinuationToken(value: unknown): string | null {
  const commands: Record<string, unknown>[] = [];
  collectObjectsWithKey(value, "continuationCommand", commands);
  for (const command of commands) {
    if (typeof command.token === "string" && command.token) {
      return command.token;
    }
  }
  return null;
}

function parsePlaylistData(initialData: Record<string, unknown>): {
  playlistTitle: string;
  author: string;
  videos: {
    videoId: string;
    title: string;
    durationSeconds: number;
  }[];
} {
  const metadataObjects: Record<string, unknown>[] = [];
  collectObjectsWithKey(
    initialData,
    "playlistMetadataRenderer",
    metadataObjects
  );
  const playlistTitle =
    typeof metadataObjects[0]?.title === "string"
      ? metadataObjects[0].title
      : "YouTube playlist";

  const ownerObjects: Record<string, unknown>[] = [];
  collectObjectsWithKey(initialData, "ownerText", ownerObjects);
  const author = readYouTubeText(ownerObjects[0]) || "Unknown channel";

  const renderers: Record<string, unknown>[] = [];
  collectObjectsWithKey(initialData, "playlistVideoRenderer", renderers);

  const videos = renderers
    .map(parsePlaylistVideoRenderer)
    .filter(
      (
        video
      ): video is {
        videoId: string;
        title: string;
        durationSeconds: number;
      } => video !== null
    );

  return { playlistTitle, author, videos };
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_match, code: string) =>
      String.fromCharCode(Number(code))
    );
}

function youtubeMetaPlugin(): Plugin {
  return {
    name: "loretree-youtube-meta",
    configureServer(server) {
      server.middlewares.use("/api/yt-meta", async (request, response) => {
        const requestUrl = new URL(
          request.url ?? "",
          "http://localhost"
        );
        const videoId = requestUrl.searchParams.get("v")?.trim() ?? "";

        response.setHeader("Content-Type", "application/json");
        response.setHeader("Cache-Control", "no-store");

        if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
          response.statusCode = 400;
          response.end(JSON.stringify({ error: "Missing or invalid video id." }));
          return;
        }

        try {
          const youtubeResponse = await fetch(
            `https://www.youtube.com/watch?v=${videoId}`,
            {
              headers: {
                "User-Agent":
                  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
                "Accept-Language": "en-US,en;q=0.9",
              },
            }
          );

          if (!youtubeResponse.ok) {
            throw new Error(
              `YouTube responded with ${youtubeResponse.status}.`
            );
          }

          const html = await youtubeResponse.text();
          const playerResponse = extractPlayerResponse(html);
          const videoDetails = playerResponse?.videoDetails as
            | Record<string, unknown>
            | undefined;

          const title =
            typeof videoDetails?.title === "string"
              ? videoDetails.title
              : "";
          const author =
            typeof videoDetails?.author === "string"
              ? videoDetails.author
              : "";
          const description =
            typeof videoDetails?.shortDescription === "string"
              ? videoDetails.shortDescription
              : "";
          const rawLengthSeconds =
            typeof videoDetails?.lengthSeconds === "string"
              ? Number(videoDetails.lengthSeconds)
              : typeof videoDetails?.lengthSeconds === "number"
                ? videoDetails.lengthSeconds
                : 0;
          const durationSeconds =
            Number.isFinite(rawLengthSeconds) && rawLengthSeconds > 0
              ? Math.floor(rawLengthSeconds)
              : 0;

          if (!title && !description) {
            throw new Error("Could not read video details from YouTube.");
          }

          response.statusCode = 200;
          response.end(
            JSON.stringify({
              videoId,
              title,
              author,
              description,
              durationSeconds,
              chapters: parseChapters(description),
            })
          );
        } catch (error) {
          response.statusCode = 502;
          response.end(
            JSON.stringify({
              error:
                error instanceof Error
                  ? error.message
                  : "Could not fetch YouTube metadata.",
            })
          );
        }
      });

      server.middlewares.use(
        "/api/yt-transcript",
        async (request, response) => {
          const requestUrl = new URL(
            request.url ?? "",
            "http://localhost"
          );
          const videoId =
            requestUrl.searchParams.get("v")?.trim() ?? "";
          const startValue = requestUrl.searchParams.get("start");
          const endValue = requestUrl.searchParams.get("end");
          const startParam = startValue === null ? NaN : Number(startValue);
          const endParam = endValue === null ? NaN : Number(endValue);
          const start = Number.isFinite(startParam)
            ? Math.max(0, startParam)
            : undefined;
          const end = Number.isFinite(endParam)
            ? Math.max(0, endParam)
            : undefined;

          response.setHeader("Content-Type", "application/json");
          response.setHeader("Cache-Control", "no-store");

          if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
            response.statusCode = 200;
            response.end(
              JSON.stringify({ text: "", hasCaptions: false })
            );
            return;
          }

          try {
            const watchResponse = await fetch(
              `https://www.youtube.com/watch?v=${videoId}&hl=en`,
              {
                headers: {
                  "User-Agent":
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
                  "Accept-Language": "en-US,en;q=0.9",
                  Cookie: "CONSENT=YES+cb; SOCS=CAI;",
                },
              }
            );
            if (!watchResponse.ok) throw new Error("watch page failed");

            const html = await watchResponse.text();
            const playerResponse = extractPlayerResponse(html);
            const captions = playerResponse?.captions as
              | Record<string, unknown>
              | undefined;
            const trackList = captions?.playerCaptionsTracklistRenderer as
              | Record<string, unknown>
              | undefined;
            const tracks = Array.isArray(trackList?.captionTracks)
              ? (trackList.captionTracks as Record<string, unknown>[])
              : [];

            const track =
              tracks.find((candidate) =>
                /^en/i.test(
                  typeof candidate.languageCode === "string"
                    ? candidate.languageCode
                    : ""
                )
              ) ?? tracks[0];

            if (!track || typeof track.baseUrl !== "string") {
              throw new Error("no caption track");
            }

            const captionUrl = new URL(track.baseUrl);
            captionUrl.searchParams.set("fmt", "json3");

            const captionResponse = await fetch(captionUrl.toString());
            if (!captionResponse.ok) throw new Error("caption fetch failed");

            const captionData = (await captionResponse.json()) as {
              events?: {
                tStartMs?: number;
                dDurationMs?: number;
                segs?: { utf8?: string }[];
              }[];
            };

            const lines: string[] = [];
            for (const event of captionData.events ?? []) {
              const eventStartMs = event.tStartMs ?? 0;
              if (start !== undefined && eventStartMs < start * 1000) {
                continue;
              }
              if (end !== undefined && eventStartMs > end * 1000) {
                continue;
              }

              const text = (event.segs ?? [])
                .map((segment) => segment.utf8 ?? "")
                .join("")
                .replace(/\s+/g, " ")
                .trim();
              if (text) lines.push(text);
            }

            response.statusCode = 200;
            response.end(
              JSON.stringify({
                text: lines.join("\n").slice(0, 6000),
                hasCaptions: true,
              })
            );
          } catch {
            response.statusCode = 200;
            response.end(
              JSON.stringify({ text: "", hasCaptions: false })
            );
          }
        }
      );

      server.middlewares.use(
        "/api/yt-playlist",
        async (request, response) => {
          const requestUrl = new URL(
            request.url ?? "",
            "http://localhost"
          );
          const playlistId =
            requestUrl.searchParams.get("list")?.trim() ?? "";
          const dataApiKey =
            requestUrl.searchParams.get("key")?.trim() ?? "";
          const rawLimit = Number(requestUrl.searchParams.get("limit") ?? "500");
          const maxPlaylistLimit =
            Number.isFinite(rawLimit) && rawLimit > 0
              ? Math.min(500, Math.floor(rawLimit))
              : 500;
          let skippedUnavailableCount = 0;
          let totalResultsFromApi = 0;

          response.setHeader("Content-Type", "application/json");
          response.setHeader("Cache-Control", "no-store");

          if (!/^[A-Za-z0-9_-]+$/.test(playlistId)) {
            response.statusCode = 400;
            response.end(
              JSON.stringify({ error: "Missing or invalid playlist id." })
            );
            return;
          }

          const debugErrors: string[] = [];
          const desktopUserAgent =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
          const watchUrl = `https://www.youtube.com/playlist?list=${playlistId}`;

          let playlistTitle = "YouTube playlist";
          let author = "Unknown channel";
          let videos: {
            videoId: string;
            title: string;
            durationSeconds: number;
          }[] = [];
          let source: "html" | "yt-dlp" | "youtube-api" | "rss" = "rss";

          const seenVideoIds = new Set<string>();
          const isUnavailableTitle = (title: string) => {
            const normalized = title.trim().toLowerCase();
            return (
              normalized === "private video" ||
              normalized === "deleted video" ||
              normalized === "[private video]" ||
              normalized === "[deleted video]"
            );
          };

          const addVideos = (
            items: {
              videoId: string;
              title: string;
              durationSeconds: number;
            }[]
          ) => {
            for (const item of items) {
              if (!item.videoId || isUnavailableTitle(item.title)) {
                skippedUnavailableCount += 1;
                continue;
              }
              if (seenVideoIds.has(item.videoId)) continue;
              seenVideoIds.add(item.videoId);
              videos.push(item);
            }
          };

          // Primary: the public playlist HTML page + InnerTube continuations.
          try {
            const htmlResponse = await fetch(watchUrl, {
              headers: {
                "User-Agent": desktopUserAgent,
                "Accept-Language": "en-US,en;q=0.9",
                Cookie: "CONSENT=YES+cb; SOCS=CAI;",
              },
            });

            if (!htmlResponse.ok) {
              throw new Error(
                `Playlist page responded with ${htmlResponse.status}.`
              );
            }

            const html = await htmlResponse.text();
            const initialData = extractInitialData(html);
            if (!initialData) {
              throw new Error(
                "Could not extract ytInitialData from the playlist page."
              );
            }

            const parsed = parsePlaylistData(initialData);
            playlistTitle = parsed.playlistTitle;
            author = parsed.author;
            addVideos(parsed.videos);

            if (videos.length === 0) {
              throw new Error(
                "Playlist page contained no playlistVideoRenderer entries."
              );
            }

            source = "html";

            const apiKey = html.match(
              /"INNERTUBE_API_KEY"\s*:\s*"([^"]+)"/
            )?.[1];
            const clientVersion = html.match(
              /"INNERTUBE_CLIENT_VERSION"\s*:\s*"([^"]+)"/
            )?.[1];
            let continuationToken = findContinuationToken(initialData);
            let pageCount = 0;

            while (
              continuationToken &&
              apiKey &&
              clientVersion &&
              videos.length < maxPlaylistLimit &&
              pageCount < 20
            ) {
              try {
                const continuationResponse = await fetch(
                  `https://www.youtube.com/youtubei/v1/browse?key=${encodeURIComponent(
                    apiKey
                  )}`,
                  {
                    method: "POST",
                    headers: {
                      "User-Agent": desktopUserAgent,
                      "Content-Type": "application/json",
                      "Accept-Language": "en-US,en;q=0.9",
                    },
                    body: JSON.stringify({
                      context: {
                        client: {
                          clientName: "WEB",
                          clientVersion,
                        },
                      },
                      continuation: continuationToken,
                    }),
                  }
                );

                if (!continuationResponse.ok) {
                  debugErrors.push(
                    `HTML continuation: responded with ${continuationResponse.status}.`
                  );
                  break;
                }

                const continuationData =
                  (await continuationResponse.json()) as Record<
                    string,
                    unknown
                  >;
                const renderers: Record<string, unknown>[] = [];
                collectObjectsWithKey(
                  continuationData,
                  "playlistVideoRenderer",
                  renderers
                );
                addVideos(
                  renderers
                    .map(parsePlaylistVideoRenderer)
                    .filter(
                      (
                        video
                      ): video is {
                        videoId: string;
                        title: string;
                        durationSeconds: number;
                      } => video !== null
                    )
                );

                continuationToken =
                  findContinuationToken(continuationData);
                pageCount += 1;
              } catch (error) {
                debugErrors.push(
                  `HTML continuation: ${
                    error instanceof Error ? error.message : "failed"
                  }`
                );
                break;
              }
            }
          } catch (error) {
            debugErrors.push(
              `HTML: ${error instanceof Error ? error.message : "failed"}`
            );
          }

          // Fallback 1: optional local yt-dlp.
          if (videos.length === 0) {
            try {
              const { stdout } = await execFileAsync(
                "yt-dlp",
                [
                  "--flat-playlist",
                  "--dump-single-json",
                  "--no-warnings",
                  watchUrl,
                ],
                {
                  shell: true,
                  timeout: 15000,
                  maxBuffer: 20 * 1024 * 1024,
                }
              );
              const data = JSON.parse(stdout) as {
                title?: string;
                uploader?: string;
                channel?: string;
                entries?: {
                  id?: string;
                  title?: string;
                  duration?: number;
                }[];
              };
              const entries = (data.entries ?? [])
                .map((entry) => ({
                  videoId: entry.id ?? "",
                  title: entry.title?.trim() || "Untitled video",
                  durationSeconds: Math.round(entry.duration || 0),
                }))
                .filter((entry) => entry.videoId);

              if (entries.length > 0) {
                playlistTitle = data.title ?? playlistTitle;
                author =
                  data.uploader ?? data.channel ?? author;
                addVideos(entries);
                source = "yt-dlp";
              }
            } catch (error) {
              const code = (error as NodeJS.ErrnoException).code;
              const message =
                error instanceof Error ? error.message : "failed";
              const notInstalled =
                code === "ENOENT" ||
                /not recognized|not found|no such file/i.test(message);
              if (!notInstalled) {
                debugErrors.push(`yt-dlp: ${message}`);
              }
            }
          }

          // Fallback 2: YouTube Data API v3 when a key is provided.
          if (videos.length === 0 && dataApiKey) {
            try {
              const collected: { videoId: string; title: string }[] = [];
              let channelTitle = "";
              let pageToken = "";

              for (let page = 0; page < 20; page += 1) {
                const itemsResponse = await fetch(
                  `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&maxResults=50&playlistId=${encodeURIComponent(
                    playlistId
                  )}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}&key=${encodeURIComponent(
                    dataApiKey
                  )}`
                );
                if (!itemsResponse.ok) {
                  throw new Error(
                    `YouTube Data API responded with ${itemsResponse.status}.`
                  );
                }

                const itemsData = (await itemsResponse.json()) as {
                  nextPageToken?: string;
                  pageInfo?: { totalResults?: number };
                  items?: {
                    snippet?: {
                      title?: string;
                      channelTitle?: string;
                      resourceId?: { videoId?: string };
                    };
                    contentDetails?: { videoId?: string };
                  }[];
                };

                if (
                  !totalResultsFromApi &&
                  typeof itemsData.pageInfo?.totalResults === "number" &&
                  Number.isFinite(itemsData.pageInfo.totalResults)
                ) {
                  totalResultsFromApi = Math.max(
                    0,
                    Math.floor(itemsData.pageInfo.totalResults)
                  );
                }

                if (!channelTitle) {
                  channelTitle =
                    itemsData.items?.[0]?.snippet?.channelTitle ?? "";
                }

                for (const item of itemsData.items ?? []) {
                  if (collected.length >= maxPlaylistLimit) break;
                  const videoId =
                    item.contentDetails?.videoId ??
                    item.snippet?.resourceId?.videoId ??
                    "";
                  const title =
                    item.snippet?.title?.trim() || "Untitled video";
                  if (!videoId || isUnavailableTitle(title)) {
                    skippedUnavailableCount += 1;
                    continue;
                  }
                  collected.push({ videoId, title });
                }

                pageToken = itemsData.nextPageToken ?? "";
                if (!pageToken || collected.length >= maxPlaylistLimit) break;
              }

              if (collected.length === 0) {
                throw new Error("YouTube Data API returned no videos.");
              }

              const durationById = new Map<string, number>();
              const videoIds = [
                ...new Set(collected.map((item) => item.videoId)),
              ].slice(0, maxPlaylistLimit);

              for (let index = 0; index < videoIds.length; index += 50) {
                const chunk = videoIds.slice(index, index + 50);
                const durationsResponse = await fetch(
                  `https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${encodeURIComponent(
                    chunk.join(",")
                  )}&key=${encodeURIComponent(dataApiKey)}`
                );
                if (!durationsResponse.ok) continue;

                const durationsData = (await durationsResponse.json()) as {
                  items?: {
                    id?: string;
                    contentDetails?: { duration?: string };
                  }[];
                };
                for (const item of durationsData.items ?? []) {
                  if (item.id && item.contentDetails?.duration) {
                    durationById.set(
                      item.id,
                      parseIsoDuration(item.contentDetails.duration)
                    );
                  }
                }
              }

              playlistTitle = "YouTube Playlist";
              author = channelTitle || author;
              addVideos(
                collected.map((item) => ({
                  ...item,
                  durationSeconds: durationById.get(item.videoId) ?? 0,
                }))
              );
              source = "youtube-api";
            } catch (error) {
              debugErrors.push(
                `YouTube API: ${
                  error instanceof Error ? error.message : "failed"
                }`
              );
            }
          }

          // Last resort: the public RSS feed (normally only 15 entries).
          if (videos.length === 0) {
            try {
              const feedResponse = await fetch(
                `https://www.youtube.com/feeds/videos.xml?playlist_id=${playlistId}`,
                {
                  headers: { "User-Agent": desktopUserAgent },
                }
              );
              if (!feedResponse.ok) {
                throw new Error(
                  `RSS feed responded with ${feedResponse.status}.`
                );
              }

              const xml = await feedResponse.text();
              const entries = [
                ...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g),
              ];
              const rssVideos = entries
                .map((entry) => {
                  const body = entry[1];
                  const videoId =
                    body
                      .match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1]
                      ?.trim() ?? "";
                  if (!videoId) return null;
                  const title =
                    body.match(/<title>([^<]*)<\/title>/)?.[1] ?? "";
                  return {
                    videoId,
                    title:
                      decodeXmlEntities(title) || "Untitled video",
                    durationSeconds: 0,
                  };
                })
                .filter(
                  (
                    video
                  ): video is {
                    videoId: string;
                    title: string;
                    durationSeconds: number;
                  } => video !== null
                );

              if (rssVideos.length === 0) {
                throw new Error("RSS feed contained no video entries.");
              }

              const feedTitle = xml.match(
                /<title>([^<]*)<\/title>/
              )?.[1];
              const feedAuthor = xml.match(
                /<author>[\s\S]*?<name>([^<]*)<\/name>/
              )?.[1];

              playlistTitle = decodeXmlEntities(
                feedTitle ?? playlistTitle
              );
              author = decodeXmlEntities(feedAuthor ?? author);
              addVideos(rssVideos);
              source = "rss";
            } catch (error) {
              debugErrors.push(
                `RSS: ${
                  error instanceof Error ? error.message : "failed"
                }`
              );
            }
          }

          videos = videos.slice(0, maxPlaylistLimit);
          const truncatedAt15 = source === "rss";

          if (videos.length === 0) {
            response.statusCode = 502;
            response.end(
              JSON.stringify({
                error:
                  debugErrors.join(" | ") ||
                  "Could not fetch YouTube playlist.",
                source,
                totalCount: 0,
                truncatedAt15,
                skippedUnavailableCount,
                debugErrors,
              })
            );
            return;
          }

          response.statusCode = 200;
          response.end(
            JSON.stringify({
              source,
              playlistTitle,
              author,
              totalCount: videos.length,
              totalPlaylistResults: totalResultsFromApi || videos.length,
              skippedUnavailableCount,
              truncatedAt15,
              debugErrors,
              videos: videos.map((video, index) => ({
                index: index + 1,
                ...video,
              })),
            })
          );
        }
      );
    },
  };
}

export default defineConfig({
  server: {
    proxy: {
      "/api/nvidia-nim": {
        target: "https://integrate.api.nvidia.com",
        changeOrigin: true,
        secure: true,
        timeout: 120000,
        proxyTimeout: 120000,
        rewrite: (path) => path.replace(/^\/api\/nvidia-nim/, ""),
      },
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    youtubeMetaPlugin(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "auto",
      includeAssets: [
        "favicon.svg",
        "favicon-32.png",
        "apple-touch-icon.png",
        "icons.svg",
      ],
      manifest: {
        id: "/",
        name: "LoreTree",
        short_name: "LoreTree",
        description:
          "A local-first, RPG-inspired skill-tree study app.",
        start_url: "/",
        scope: "/",
        display: "standalone",
        orientation: "any",
        theme_color: "#0b0f19",
        background_color: "#0b0f19",
        icons: [
          {
            src: "/icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
          {
            src: "/favicon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any",
          },
        ],
      },
      workbox: {
        globPatterns: [
          "**/*.{js,mjs,css,html,svg,png,ico,json,webmanifest,woff,woff2,ttf}",
        ],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        // External AI and YouTube responses are deliberately never cached.
        runtimeCaching: [],
      },
      devOptions: { enabled: false },
    }),
  ],
  build: {
    rolldownOptions: {
      output: {
        manualChunks: (moduleId: string) => {
          if (!moduleId.includes("node_modules")) return undefined;
          if (moduleId.includes("@xyflow")) return "vendor-reactflow";
          if (
            moduleId.includes("@dagrejs") ||
            moduleId.includes("node_modules/dagre")
          ) {
            return "vendor-layout";
          }
          if (moduleId.includes("lucide-react")) return "vendor-icons";
          if (moduleId.includes("pdfjs-dist")) return "vendor-pdf";
          if (moduleId.includes("mammoth")) return "vendor-docx";
          return undefined;
        },
      },
    },
  },
  devtools: false,
});
