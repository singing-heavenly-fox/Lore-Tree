// Vercel serverless function: YouTube captions for a time range.
import {
  fetchTranscript,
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
  const startValue = requestUrl.searchParams.get("start");
  const endValue = requestUrl.searchParams.get("end");
  const startParam = startValue === null ? NaN : Number(startValue);
  const endParam = endValue === null ? NaN : Number(endValue);
  const start = Number.isFinite(startParam) ? Math.max(0, startParam) : undefined;
  const end = Number.isFinite(endParam) ? Math.max(0, endParam) : undefined;

  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
    sendJson(response, 200, { text: "", hasCaptions: false });
    return;
  }

  try {
    const result = await fetchTranscript(videoId, start, end);
    sendJson(response, 200, result);
  } catch {
    sendJson(response, 200, { text: "", hasCaptions: false });
  }
}
