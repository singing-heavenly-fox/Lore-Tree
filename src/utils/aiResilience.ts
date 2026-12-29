// Smart 429/503 classification, retry countdown, adaptive pacing, and
// backup provider failover for resilient multi-phase AI generation.

import type { AIProviderId, AIProviderSettings } from "./providers";

export type ProviderErrorKind =
  | "daily_quota"
  | "transient_rate_or_demand"
  | "gateway_timeout"
  | "fatal";

export type ProviderErrorCategory =
  | "daily_quota"
  | "rate_limit"
  | "high_demand"
  | "gateway_timeout"
  | "fatal";

export interface ClassifiedProviderError {
  kind: ProviderErrorKind;
  category?: ProviderErrorCategory;
  status: number;
  retryAfterSec: number | null;
  maxRetries?: number;
  retryScheduleSec?: readonly number[];
  shortLabel?: string;
  userMessage: string;
  rawDetail: string;
}

export type PauseReason =
  | "user-paused"
  | "daily-quota"
  | "gateway-timeout"
  | "transient-exhausted"
  | "network";

export class GenerationPausedError extends Error {
  reason: PauseReason;
  checkpointSaved: boolean;
  providerId?: AIProviderId;
  status?: number;

  constructor(
    message: string,
    options: {
      reason: PauseReason;
      checkpointSaved: boolean;
      providerId?: AIProviderId;
      status?: number;
    }
  ) {
    super(message);
    this.name = "GenerationPausedError";
    this.reason = options.reason;
    this.checkpointSaved = options.checkpointSaved;
    this.providerId = options.providerId;
    this.status = options.status;
  }
}

export interface ProviderSelection {
  id: AIProviderId;
  settings: AIProviderSettings;
}

export interface GenerationRuntimeContext {
  signal?: AbortSignal;
  shouldPause?: () => boolean;
  onStatus?: (message: string) => void;
  activeProvider: ProviderSelection;
  fallbackProvider?: ProviderSelection | null;
  onProviderSwitched?: (info: {
    fromId: AIProviderId;
    toId: AIProviderId;
    toModel: string;
    reason: string;
  }) => void;
  /** Flipped true whenever a transient 429/503 hits so pacing slows gently. */
  hadRateLimitWarning: boolean;
  /** Base inter-phase cooldown in ms (defaults to 2800ms; 4500ms after warning). */
  basePacingMs?: number;
  /** Countdown tick interval in ms (defaults to 1000ms; tests can set smaller). */
  tickIntervalMs?: number;
  /** Optional custom backoff schedule in seconds (defaults to per-error-class schedule). */
  backoffScheduleSec?: number[];
  /** Optional PRNG for deterministic jitter in tests. */
  rng?: () => number;
  /** Optional override for NVIDIA stream first-byte timeout (defaults to 35000ms). */
  firstByteTimeoutMs?: number;
  /** Optional override for NVIDIA stream idle-chunk timeout (defaults to 45000ms). */
  idleChunkTimeoutMs?: number;
}

export const TRANSIENT_BACKOFF_SCHEDULE_SEC = [5, 12, 25, 45] as const;
export const HIGH_DEMAND_BACKOFF_SCHEDULE_SEC = [6, 15, 30] as const;
export const GATEWAY_TIMEOUT_BACKOFF_SCHEDULE_SEC = [5, 12] as const;
export const MAX_TRANSIENT_RETRIES = 4;
export const MAX_HIGH_DEMAND_RETRIES = 3;
export const MAX_GATEWAY_TIMEOUT_RETRIES = 2;
export const DEFAULT_INTER_PHASE_PACING_MS = 2800;
export const ELEVATED_INTER_PHASE_PACING_MS = 4500;

export function parseRetryDelaySeconds(
  rawBody: string,
  retryAfterHeader?: string | null
): number | null {
  const header = retryAfterHeader?.trim();
  if (header) {
    if (/^\d+(?:\.\d+)?$/.test(header)) {
      const sec = Math.ceil(Number(header));
      if (Number.isFinite(sec) && sec > 0) return sec;
    }
    const parsedDate = Date.parse(header);
    if (Number.isFinite(parsedDate)) {
      const delta = Math.ceil((parsedDate - Date.now()) / 1000);
      if (delta > 0) return delta;
    }
  }

  // Gemini error JSON `"retryDelay": "24s"` or `"retryDelay": "12.5s"`
  const jsonDelay = rawBody.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  if (jsonDelay) {
    const sec = Math.ceil(Number(jsonDelay[1]));
    if (Number.isFinite(sec) && sec > 0) return sec;
  }

  // Prose: "Please retry in 23.4s" or "try again in 15 seconds"
  const proseDelay = rawBody.match(
    /(?:retry|try again)\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*(?:s|sec|seconds?)\b/i
  );
  if (proseDelay) {
    const sec = Math.ceil(Number(proseDelay[1]));
    if (Number.isFinite(sec) && sec > 0) return sec;
  }

  return null;
}

const DAILY_QUOTA_PATTERNS = [
  /requests?_per_day/i,
  /\bper_?day\b/i,
  /\bdaily\b.*\b(?:limit|quota)\b/i,
  /\bquota_?exceeded\b/i,
  /\binsufficient_?quota\b/i,
  /exceeded your current quota/i,
  /plan and billing/i,
  /credits?\s+(?:exhausted|depleted|insufficient|required)/i,
  /"limit"\s*:\s*0\b/i,
  /\blimit:\s*0\b/i,
  /free_tier_requests.*PerDay/i,
  /GenerateRequestsPerDayPerProject/i,
];

export function classifyProviderError(
  status: number,
  rawBody: string,
  providerLabel: string,
  retryAfterHeader?: string | null
): ClassifiedProviderError {
  const retryAfterSec = parseRetryDelaySeconds(rawBody, retryAfterHeader);
  const compactDetail = rawBody.replace(/\s+/g, " ").trim().slice(0, 220);

  if (status === 402) {
    return {
      kind: "daily_quota",
      category: "daily_quota",
      status,
      retryAfterSec: null,
      maxRetries: 0,
      shortLabel: `${providerLabel} credits depleted (402)`,
      rawDetail: compactDetail,
      userMessage: `${providerLabel} account credits are depleted (HTTP 402). Progress is saved — switch providers or use Instant Local (0 AI Quota).`,
    };
  }

  const matchesDailyQuota = DAILY_QUOTA_PATTERNS.some((re) => re.test(rawBody));
  if ((status === 429 || status === 403) && matchesDailyQuota) {
    return {
      kind: "daily_quota",
      category: "daily_quota",
      status,
      retryAfterSec,
      maxRetries: 0,
      shortLabel: `${providerLabel} daily quota exhausted (${status})`,
      rawDetail: compactDetail,
      userMessage: `${providerLabel} daily quota or free-tier limit is exhausted (HTTP ${status}). Your completed phases are saved — switch providers/models to finish, or build the rest locally.`,
    };
  }

  if (status === 503 || status === 529) {
    return {
      kind: "transient_rate_or_demand",
      category: "high_demand",
      status,
      retryAfterSec,
      maxRetries: MAX_HIGH_DEMAND_RETRIES,
      retryScheduleSec: HIGH_DEMAND_BACKOFF_SCHEDULE_SEC,
      shortLabel: `Model overloaded (${status})`,
      rawDetail: compactDetail,
      userMessage: `${providerLabel} is experiencing high demand (${status}).`,
    };
  }

  if (status === 504 || status === 502 || status === 500) {
    const shortLabel =
      status === 504
        ? `${providerLabel} gateway timeout (504)`
        : status === 502
          ? `${providerLabel} bad gateway (502)`
          : `${providerLabel} server error (500)`;
    const explanation =
      status === 504
        ? "the hosted model took too long to respond"
        : status === 502
          ? "upstream gateway returned a bad response"
          : "the provider hit an internal server error";
    return {
      kind: "gateway_timeout",
      category: "gateway_timeout",
      status,
      retryAfterSec,
      maxRetries: MAX_GATEWAY_TIMEOUT_RETRIES,
      retryScheduleSec: GATEWAY_TIMEOUT_BACKOFF_SCHEDULE_SEC,
      shortLabel,
      rawDetail: compactDetail,
      userMessage: `${shortLabel} — ${explanation}.`,
    };
  }

  if (status === 429) {
    return {
      kind: "transient_rate_or_demand",
      category: "rate_limit",
      status,
      retryAfterSec,
      maxRetries: MAX_TRANSIENT_RETRIES,
      retryScheduleSec: TRANSIENT_BACKOFF_SCHEDULE_SEC,
      shortLabel: `${providerLabel} rate limit (429)`,
      rawDetail: compactDetail,
      userMessage: `${providerLabel} per-minute rate limit reached (429).`,
    };
  }

  return {
    kind: "fatal",
    category: "fatal",
    status,
    retryAfterSec,
    maxRetries: 0,
    shortLabel: `${providerLabel} HTTP ${status}`,
    rawDetail: compactDetail,
    userMessage: `${providerLabel} request failed (${status}). ${
      compactDetail || "Check your provider settings and API key."
    }`,
  };
}

export function classifyTimeoutError(
  providerLabel: string,
  phase: "first-byte" | "idle-chunk",
  timeoutSec: number
): ClassifiedProviderError {
  const detail =
    phase === "first-byte"
      ? `no response received within ${timeoutSec}s`
      : `stream stalled for ${timeoutSec}s mid-response`;
  return {
    kind: "gateway_timeout",
    category: "gateway_timeout",
    status: 504,
    retryAfterSec: null,
    maxRetries: MAX_GATEWAY_TIMEOUT_RETRIES,
    retryScheduleSec: GATEWAY_TIMEOUT_BACKOFF_SCHEDULE_SEC,
    shortLabel: `${providerLabel} gateway timeout (504)`,
    rawDetail: detail,
    userMessage: `${providerLabel} gateway timeout (504) — ${detail}.`,
  };
}

export function computeRetryDelayMs(
  attemptIndex: number,
  serverDelaySec: number | null,
  scheduleSec: readonly number[] = TRANSIENT_BACKOFF_SCHEDULE_SEC,
  rng: () => number = Math.random,
  minDelaySec = 2
): number {
  if (serverDelaySec !== null && serverDelaySec > 0) {
    const clampedSec = Math.min(90, Math.max(minDelaySec, serverDelaySec));
    return Math.round(clampedSec * 1000);
  }
  const baseSec =
    scheduleSec[Math.min(attemptIndex, scheduleSec.length - 1)] ?? 45;
  const jitterFactor = 0.85 + rng() * 0.3; // +-15% jitter
  return Math.max(200, Math.round(baseSec * 1000 * jitterFactor));
}

export function isPauseRequested(ctx?: GenerationRuntimeContext): boolean {
  return Boolean(ctx?.shouldPause?.() || ctx?.signal?.aborted);
}

export function throwIfPaused(
  ctx: GenerationRuntimeContext | undefined,
  checkpointSaved: boolean
): void {
  if (isPauseRequested(ctx)) {
    throw new GenerationPausedError(
      "Generation paused. Your completed progress is saved — resume anytime.",
      {
        reason: "user-paused",
        checkpointSaved,
        providerId: ctx?.activeProvider.id,
      }
    );
  }
}

export async function runInterruptibleCountdown(
  totalMs: number,
  buildMessage: (secondsLeft: number) => string,
  ctx?: GenerationRuntimeContext
): Promise<void> {
  if (totalMs <= 0) {
    throwIfPaused(ctx, true);
    return;
  }

  const start = Date.now();
  const end = start + totalMs;
  const stepMs = Math.min(250, Math.max(25, ctx?.tickIntervalMs ?? 250));
  let lastReportedSec = -1;

  while (true) {
    throwIfPaused(ctx, true);
    const remainingMs = end - Date.now();
    if (remainingMs <= 0) break;

    const remainingSec = Math.max(1, Math.ceil(remainingMs / 1000));
    if (remainingSec !== lastReportedSec) {
      lastReportedSec = remainingSec;
      ctx?.onStatus?.(buildMessage(remainingSec));
    }

    const waitMs = Math.min(stepMs, remainingMs);
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, waitMs);
      const onAbort = () => {
        clearTimeout(timer);
        resolve();
      };
      ctx?.signal?.addEventListener("abort", onAbort, { once: true });
    });
  }

  throwIfPaused(ctx, true);
}

export async function waitInterPhasePacing(
  phaseLabel: string,
  ctx?: GenerationRuntimeContext
): Promise<void> {
  if (!ctx) return;
  const configuredBase = ctx.basePacingMs ?? DEFAULT_INTER_PHASE_PACING_MS;
  const delayMs =
    configuredBase <= 0
      ? 0
      : ctx.hadRateLimitWarning
        ? Math.max(configuredBase, ELEVATED_INTER_PHASE_PACING_MS)
        : configuredBase;

  if (delayMs <= 0) {
    throwIfPaused(ctx, true);
    return;
  }

  await runInterruptibleCountdown(
    delayMs,
    (sec) => `Pacing ${sec}s before ${phaseLabel} to avoid rate limits...`,
    ctx
  );
}
