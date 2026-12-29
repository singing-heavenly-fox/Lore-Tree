// Centralized AI Provider Registry and multi-provider vault types.
//
// Add new providers by adding one entry to `AI_PROVIDER_REGISTRY` — UI lists,
// capability badges, adapters, failover dropdowns, and test-connection tools
// all read from this single source of truth.

export type AIProviderId =
  | "gemini"
  | "nvidia"
  | "groq"
  | "cerebras"
  | "openrouter"
  | "mistral"
  | "openai"
  | "anthropic"
  | "deepseek"
  | "xai"
  | "ollama"
  | "custom";

export type AIProviderProtocol =
  | "gemini"
  | "openai-compatible"
  | "anthropic";

export type BrowserCorsMode =
  | "direct"
  | "proxy-recommended"
  | "anthropic-header";

export type AIProviderGroupId = "cloud-free" | "cloud-payg" | "local-custom";

export interface AIModelPreset {
  id: string;
  label: string;
  hint?: string;
}

export interface AIProviderSettings {
  apiKey: string;
  model: string;
  baseUrl: string;
  proxyUrl?: string;
}

export interface AIProviderPreset {
  id: AIProviderId;
  label: string;
  group: AIProviderGroupId;
  protocol: AIProviderProtocol;
  baseUrl: string;
  defaultBaseUrl: string;
  defaultModel: string;
  apiKeyRequired: boolean;
  /** Alias preserved for existing callers. */
  requiresApiKey: boolean;
  apiKeyPlaceholder: string;
  docsUrl: string;
  presetModels: AIModelPreset[];
  supportsLiveModelFetch: boolean;
  browserCorsMode: BrowserCorsMode;
  /** Whether the provider can accept image inputs (vision/multimodal). */
  supportsMultimodal: boolean;
  /** Whether the provider can accept native PDF inline parts (Gemini). */
  supportsNativePdf: boolean;
}

export interface AIConfig {
  activeProvider: AIProviderId;
  /** Saved per-provider configurations (key, model, baseUrl, proxyUrl). */
  providers: Record<AIProviderId, AIProviderSettings>;
  /** Synchronized alias exposing `configs` for callers expecting the vault map. */
  configs?: Record<AIProviderId, AIProviderSettings>;
  /** Optional backup provider for automatic failover on 429/503 exhaustion. */
  fallbackProvider?: AIProviderId | null;
  /** Optional model override when failing over to `fallbackProvider`. */
  fallbackModel?: string;
}

export const AI_PROVIDER_GROUPS: Array<{
  id: AIProviderGroupId;
  label: string;
  providerIds: AIProviderId[];
}> = [
  {
    id: "cloud-free",
    label: "Cloud (Free Tiers / Fast)",
    providerIds: ["gemini", "nvidia", "groq", "cerebras", "openrouter", "mistral"],
  },
  {
    id: "cloud-payg",
    label: "Cloud (Frontier / Pay-as-you-go)",
    providerIds: ["openai", "anthropic", "deepseek", "xai"],
  },
  {
    id: "local-custom",
    label: "Local & Custom",
    providerIds: ["ollama", "custom"],
  },
];

export const AI_PROVIDER_ORDER: AIProviderId[] = AI_PROVIDER_GROUPS.flatMap(
  (g) => g.providerIds
);

export const AI_PROVIDER_REGISTRY: Record<AIProviderId, AIProviderPreset> = {
  gemini: {
    id: "gemini",
    label: "Gemini",
    group: "cloud-free",
    protocol: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com",
    defaultBaseUrl: "https://generativelanguage.googleapis.com",
    defaultModel: "gemini-3.5-flash-lite",
    apiKeyRequired: true,
    requiresApiKey: true,
    apiKeyPlaceholder: "AIza...",
    docsUrl: "https://aistudio.google.com/apikey",
    presetModels: [
      { id: "gemini-3.5-flash-lite", label: "gemini-3.5-flash-lite", hint: "Fast Free Tier" },
      { id: "gemini-2.5-flash", label: "gemini-2.5-flash", hint: "1M ctx · Balanced" },
      { id: "gemini-2.5-pro", label: "gemini-2.5-pro", hint: "1M ctx · Deep" },
    ],
    supportsLiveModelFetch: false,
    browserCorsMode: "direct",
    supportsMultimodal: true,
    supportsNativePdf: true,
  },
  nvidia: {
    id: "nvidia",
    label: "NVIDIA NIM",
    group: "cloud-free",
    protocol: "openai-compatible",
    baseUrl: "https://integrate.api.nvidia.com/v1",
    defaultBaseUrl: "https://integrate.api.nvidia.com/v1",
    defaultModel: "moonshotai/kimi-k3.1-pro",
    apiKeyRequired: true,
    requiresApiKey: true,
    apiKeyPlaceholder: "nvapi-...",
    docsUrl: "https://build.nvidia.com/explore/discover",
    presetModels: [
      {
        id: "meta/llama-3.1-8b-instruct",
        label: "meta/llama-3.1-8b-instruct",
        hint: "Fast Sanity Check",
      },
      {
        id: "openai/gpt-oss-20b",
        label: "openai/gpt-oss-20b",
        hint: "20B Fast",
      },
      {
        id: "nvidia/nemotron-3.5-lightning-30b-a3b",
        label: "nvidia/nemotron-3.5-lightning-30b-a3b",
        hint: "30B Fast",
      },
      {
        id: "nvidia/nemotron-3.5-super-vl-120b-a12b",
        label: "nvidia/nemotron-3.5-super-vl-120b-a12b",
        hint: "120B VL",
      },
      { id: "moonshotai/kimi-k3.1-pro", label: "moonshotai/kimi-k3.1-pro", hint: "1M ctx" },
      {
        id: "nvidia/nemotron-3-ultra-550b-a55b",
        label: "nvidia/nemotron-3-ultra-550b-a55b",
        hint: "1M ctx · 550B",
      },
      {
        id: "deepseek-ai/deepseek-v4.1-flash",
        label: "deepseek-ai/deepseek-v4.1-flash",
        hint: "Fast Flash",
      },
    ],
    supportsLiveModelFetch: true,
    browserCorsMode: "proxy-recommended",
    supportsMultimodal: true,
    supportsNativePdf: false,
  },
  groq: {
    id: "groq",
    label: "Groq",
    group: "cloud-free",
    protocol: "openai-compatible",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "llama-3.3-70b-versatile",
    apiKeyRequired: true,
    requiresApiKey: true,
    apiKeyPlaceholder: "gsk_...",
    docsUrl: "https://console.groq.com/keys",
    presetModels: [
      { id: "llama-3.3-70b-versatile", label: "llama-3.3-70b-versatile", hint: "128K ctx · Fast" },
      { id: "llama-3.1-8b-instant", label: "llama-3.1-8b-instant", hint: "Instant" },
      { id: "openai/gpt-oss-120b", label: "openai/gpt-oss-120b", hint: "120B" },
    ],
    supportsLiveModelFetch: true,
    browserCorsMode: "direct",
    supportsMultimodal: true,
    supportsNativePdf: false,
  },
  cerebras: {
    id: "cerebras",
    label: "Cerebras",
    group: "cloud-free",
    protocol: "openai-compatible",
    baseUrl: "https://api.cerebras.ai/v1",
    defaultBaseUrl: "https://api.cerebras.ai/v1",
    defaultModel: "qwen-3.8-27b",
    apiKeyRequired: true,
    requiresApiKey: true,
    apiKeyPlaceholder: "csk-...",
    docsUrl: "https://cloud.cerebras.ai/",
    presetModels: [
      { id: "qwen-3.8-27b", label: "qwen-3.8-27b", hint: "Fast 27B" },
      { id: "gpt-oss-120b", label: "gpt-oss-120b", hint: "120B Reasoning" },
    ],
    supportsLiveModelFetch: true,
    browserCorsMode: "direct",
    supportsMultimodal: false,
    supportsNativePdf: false,
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    group: "cloud-free",
    protocol: "openai-compatible",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "openrouter/auto",
    apiKeyRequired: true,
    requiresApiKey: true,
    apiKeyPlaceholder: "sk-or-...",
    docsUrl: "https://openrouter.ai/keys",
    presetModels: [
      { id: "openrouter/auto", label: "openrouter/auto", hint: "Smart Router" },
      { id: "google/gemini-2.5-flash", label: "google/gemini-2.5-flash", hint: "1M ctx" },
      { id: "deepseek/deepseek-chat", label: "deepseek/deepseek-chat", hint: "Economical" },
    ],
    supportsLiveModelFetch: true,
    browserCorsMode: "direct",
    supportsMultimodal: true,
    supportsNativePdf: false,
  },
  mistral: {
    id: "mistral",
    label: "Mistral AI",
    group: "cloud-free",
    protocol: "openai-compatible",
    baseUrl: "https://api.mistral.ai/v1",
    defaultBaseUrl: "https://api.mistral.ai/v1",
    defaultModel: "mistral-small-latest",
    apiKeyRequired: true,
    requiresApiKey: true,
    apiKeyPlaceholder: "mistral-...",
    docsUrl: "https://console.mistral.ai/api-keys",
    presetModels: [
      { id: "mistral-small-latest", label: "mistral-small-latest", hint: "Fast Free Tier" },
      { id: "mistral-medium-latest", label: "mistral-medium-latest", hint: "Balanced" },
      { id: "mistral-large-latest", label: "mistral-large-latest", hint: "Flagship" },
    ],
    supportsLiveModelFetch: true,
    browserCorsMode: "direct",
    supportsMultimodal: true,
    supportsNativePdf: false,
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    group: "cloud-payg",
    protocol: "openai-compatible",
    baseUrl: "https://api.openai.com/v1",
    defaultBaseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    apiKeyRequired: true,
    requiresApiKey: true,
    apiKeyPlaceholder: "sk-...",
    docsUrl: "https://platform.openai.com/api-keys",
    presetModels: [
      { id: "gpt-4o-mini", label: "gpt-4o-mini", hint: "Fast & Economical" },
      { id: "gpt-4o", label: "gpt-4o", hint: "Flagship Vision" },
      { id: "o4-mini", label: "o4-mini", hint: "Reasoning" },
    ],
    supportsLiveModelFetch: true,
    browserCorsMode: "direct",
    supportsMultimodal: true,
    supportsNativePdf: false,
  },
  anthropic: {
    id: "anthropic",
    label: "Anthropic (Claude)",
    group: "cloud-payg",
    protocol: "anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    defaultModel: "claude-sonnet-5-6",
    apiKeyRequired: true,
    requiresApiKey: true,
    apiKeyPlaceholder: "sk-ant-...",
    docsUrl: "https://console.anthropic.com/settings/keys",
    presetModels: [
      { id: "claude-haiku-5-5", label: "claude-haiku-5-5", hint: "Fast" },
      { id: "claude-sonnet-5-6", label: "claude-sonnet-5-6", hint: "Balanced" },
      { id: "claude-opus-5-6", label: "claude-opus-5-6", hint: "Deep Reasoning" },
    ],
    supportsLiveModelFetch: false,
    browserCorsMode: "anthropic-header",
    supportsMultimodal: true,
    supportsNativePdf: false,
  },
  deepseek: {
    id: "deepseek",
    label: "DeepSeek",
    group: "cloud-payg",
    protocol: "openai-compatible",
    baseUrl: "https://api.deepseek.com",
    defaultBaseUrl: "https://api.deepseek.com",
    defaultModel: "deepseek-flash",
    apiKeyRequired: true,
    requiresApiKey: true,
    apiKeyPlaceholder: "sk-...",
    docsUrl: "https://platform.deepseek.com/api_keys",
    presetModels: [
      { id: "deepseek-flash", label: "deepseek-flash", hint: "Fast & Low Cost" },
      { id: "deepseek-v4-pro", label: "deepseek-v4-pro", hint: "Pro Reasoning" },
    ],
    supportsLiveModelFetch: true,
    browserCorsMode: "direct",
    supportsMultimodal: false,
    supportsNativePdf: false,
  },
  xai: {
    id: "xai",
    label: "xAI (Grok)",
    group: "cloud-payg",
    protocol: "openai-compatible",
    baseUrl: "https://api.x.ai/v1",
    defaultBaseUrl: "https://api.x.ai/v1",
    defaultModel: "grok-4.1-fast",
    apiKeyRequired: true,
    requiresApiKey: true,
    apiKeyPlaceholder: "xai-...",
    docsUrl: "https://console.x.ai/",
    presetModels: [
      { id: "grok-4.1-fast", label: "grok-4.1-fast", hint: "2M ctx · Fast" },
      { id: "grok-4.7", label: "grok-4.7", hint: "Flagship" },
    ],
    supportsLiveModelFetch: true,
    browserCorsMode: "direct",
    supportsMultimodal: true,
    supportsNativePdf: false,
  },
  ollama: {
    id: "ollama",
    label: "Ollama / Local",
    group: "local-custom",
    protocol: "openai-compatible",
    baseUrl: "http://localhost:11434/v1",
    defaultBaseUrl: "http://localhost:11434/v1",
    defaultModel: "llama3.2",
    apiKeyRequired: false,
    requiresApiKey: false,
    apiKeyPlaceholder: "Optional (blank for local Ollama)",
    docsUrl: "https://ollama.com/library",
    presetModels: [
      { id: "llama3.2", label: "llama3.2", hint: "Local Fast" },
      { id: "qwen2.5:14b", label: "qwen2.5:14b", hint: "Strong JSON" },
      { id: "deepseek-r1:14b", label: "deepseek-r1:14b", hint: "Reasoning" },
    ],
    supportsLiveModelFetch: true,
    browserCorsMode: "direct",
    supportsMultimodal: false,
    supportsNativePdf: false,
  },
  custom: {
    id: "custom",
    label: "Custom (OpenAI-Compatible)",
    group: "local-custom",
    protocol: "openai-compatible",
    baseUrl: "",
    defaultBaseUrl: "",
    defaultModel: "",
    apiKeyRequired: false,
    requiresApiKey: false,
    apiKeyPlaceholder: "Optional Bearer token",
    docsUrl: "",
    presetModels: [],
    supportsLiveModelFetch: true,
    browserCorsMode: "direct",
    supportsMultimodal: false,
    supportsNativePdf: false,
  },
};

/** Alias preserved for existing modules & tests. */
export const AI_PROVIDER_PRESETS = AI_PROVIDER_REGISTRY;

/** Model name patterns that indicate vision/multimodal capability. */
const VISION_MODEL_PATTERNS = [
  /gemini/i,
  /gpt-4o/i,
  /gpt-4-turbo/i,
  /gpt-4-vision/i,
  /claude-/i,
  /llama-3\.2.*vision/i,
  /nemotron.*vl/i,
  /grok-4/i,
  /pixtral/i,
  /-vision/i,
  /-vl\b/i,
];

export function isVisionCapableModel(model: string): boolean {
  const name = model.trim();
  if (!name) return false;
  return VISION_MODEL_PATTERNS.some((pattern) => pattern.test(name));
}

export function providerSupportsMultimodal(providerId: AIProviderId): boolean {
  return AI_PROVIDER_REGISTRY[providerId]?.supportsMultimodal ?? false;
}

export function providerSupportsNativePdf(providerId: AIProviderId): boolean {
  return AI_PROVIDER_REGISTRY[providerId]?.supportsNativePdf ?? false;
}

export const DEFAULT_PROVIDER_ID: AIProviderId = "gemini";

export function isAIProviderId(value: unknown): value is AIProviderId {
  return (
    typeof value === "string" &&
    AI_PROVIDER_ORDER.includes(value as AIProviderId)
  );
}

export function isProviderConfigured(
  providerId: AIProviderId,
  settings: AIProviderSettings | undefined
): boolean {
  if (!settings) return false;
  const preset = AI_PROVIDER_REGISTRY[providerId];
  if (!preset) return false;
  if (preset.apiKeyRequired) {
    return settings.apiKey.trim().length > 0;
  }
  const effectiveBase = (settings.proxyUrl?.trim() || settings.baseUrl.trim() || preset.defaultBaseUrl).trim();
  const effectiveModel = (settings.model.trim() || preset.defaultModel).trim();
  return effectiveBase.length > 0 && effectiveModel.length > 0;
}

export function createDefaultAIConfig(): AIConfig {
  const providers = {} as Record<AIProviderId, AIProviderSettings>;
  for (const providerId of AI_PROVIDER_ORDER) {
    const preset = AI_PROVIDER_REGISTRY[providerId];
    providers[providerId] = {
      apiKey: "",
      model: preset.defaultModel,
      baseUrl: preset.defaultBaseUrl,
      proxyUrl: "",
    };
  }
  return {
    activeProvider: DEFAULT_PROVIDER_ID,
    providers,
    configs: providers,
    fallbackProvider: null,
    fallbackModel: "",
  };
}

/**
 * Resolve the effective base URL for API requests.
 * For NVIDIA NIM in Vite dev mode (`npm run dev`), routes transparently
 * through `/api/nvidia-nim/v1` unless the user configured a custom proxy/URL.
 */
export function resolveProviderBaseUrl(
  providerId: AIProviderId,
  settings: AIProviderSettings,
  isDevOverride?: boolean
): string {
  const preset = AI_PROVIDER_REGISTRY[providerId];
  const explicitProxy = settings.proxyUrl?.trim();
  if (explicitProxy) {
    return explicitProxy.replace(/\/+$/, "");
  }

  const customBase = settings.baseUrl?.trim();
  if (
    customBase &&
    customBase.replace(/\/+$/, "") !== preset.defaultBaseUrl.replace(/\/+$/, "")
  ) {
    return customBase.replace(/\/+$/, "");
  }

  const isDev =
    isDevOverride ??
    (typeof import.meta !== "undefined" &&
      Boolean((import.meta as { env?: Record<string, unknown> }).env?.DEV));

  if (providerId === "nvidia" && isDev) {
    return "/api/nvidia-nim/v1";
  }

  return (customBase || preset.defaultBaseUrl).replace(/\/+$/, "");
}
