// Vercel serverless function: YouTube video title, channel, description, chapters.
import {
  fetchVideoMeta,
  getRequestUrl,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from "./_lib/youtube";

export default async function handler(
  request: ApiRequest,
  response: ApiResponse
): Promise<void> {
  const requestUrl = getRequestUrl(request);
  const videoId = requestUrl.searchParams.get("v")?.trim() ?? "";

  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
    sendJson(response, 400, { error: "Missing or invalid video id." });
    return;
  }

  try {
    const meta = await fetchVideoMeta(videoId);
    sendJson(response, 200, meta);
  } catch (error) {
    sendJson(response, 502, {
      error:
        error instanceof Error
          ? error.message
          : "Could not fetch YouTube metadata.",
    });
  }
}
