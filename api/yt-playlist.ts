// Vercel serverless function: YouTube playlist metadata.
// Order: YouTube Data API v3 (when ?key= is passed) -> HTML -> RSS.
import {
  fetchPlaylist,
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
  const playlistId = requestUrl.searchParams.get("list")?.trim() ?? "";
  const dataApiKey = requestUrl.searchParams.get("key")?.trim() ?? "";
  const rawLimit = Number(requestUrl.searchParams.get("limit") ?? "500");
  const maxVideos =
    Number.isFinite(rawLimit) && rawLimit > 0
      ? Math.min(500, Math.floor(rawLimit))
      : 500;

  if (!/^[A-Za-z0-9_-]+$/.test(playlistId)) {
    sendJson(response, 400, { error: "Missing or invalid playlist id." });
    return;
  }

  try {
    const result = await fetchPlaylist(playlistId, dataApiKey, maxVideos);
    sendJson(response, result.status, result.body);
  } catch (error) {
    sendJson(response, 502, {
      error:
        error instanceof Error
          ? error.message
          : "Could not fetch YouTube playlist.",
    });
  }
}
