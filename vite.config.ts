import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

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
      /^\s*(?:[-*•]\s*)?\[?(\d{1,2}(?::\d{2}){1,2})\]?\s*[-–—:.)|]?\s*(.+?)\s*$/
    );
    if (leading) {
      const topic = leading[2].replace(/^[-–—:.)|\s]+/, "").trim();
      if (topic) {
        chapters.push({
          timeLabel: leading[1],
          seconds: timestampToSeconds(leading[1]),
          topic,
        });
        continue;
      }
    }

    const trailing = line.match(
      /^\s*(.+?)\s*[-–—:.)|]\s*\[?(\d{1,2}(?::\d{2}){1,2})\]?\s*$/
    );
    if (trailing) {
      const topic = trailing[1].replace(/^[-–—:.)|\s]+/, "").trim();
      if (topic) {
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
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), youtubeMetaPlugin()],
  devtools: false,
});
