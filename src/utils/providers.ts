// AI provider presets and shared configuration types
export type AIProviderId =
  | "gemini"
  | "openrouter"
  | "groq"
  | "openai"
  | "custom";

export interface AIProviderSettings {
  apiKey: string;
  model: string;
  baseUrl: string;
}

export interface AIProviderPreset {
  id: AIProviderId;
  label: string;
  baseUrl: string;
  defaultModel: string;
  requiresApiKey: boolean;
  /** Whether the provider can accept image inputs (vision/multimodal). */
  supportsMultimodal: boolean;
  /** Whether the provider can accept native PDF inline parts (Gemini). */
  supportsNativePdf: boolean;
}

export interface AIConfig {
  activeProvider: AIProviderId;
  providers: Record<AIProviderId, AIProviderSettings>;
}

export const AI_PROVIDER_ORDER: AIProviderId[] = [
  "gemini",
  "openrouter",
  "groq",
  "openai",
  "custom",
];

export const AI_PROVIDER_PRESETS: Record<AIProviderId, AIProviderPreset> = {
  gemini: {
    id: "gemini",
    label: "Gemini",
    baseUrl: "https://generativelanguage.googleapis.com",
    defaultModel: "gemini-3.5-flash-lite",
    requiresApiKey: true,
    supportsMultimodal: true,
    supportsNativePdf: true,
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "openrouter/auto",
    requiresApiKey: true,
    supportsMultimodal: true,
    supportsNativePdf: false,
  },
  groq: {
    id: "groq",
    label: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "llama-3.3-70b-versatile",
    requiresApiKey: true,
    supportsMultimodal: true,
    supportsNativePdf: false,
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    requiresApiKey: true,
    supportsMultimodal: true,
    supportsNativePdf: false,
  },
  custom: {
    id: "custom",
    label: "Custom (OpenAI-Compatible)",
    baseUrl: "",
    defaultModel: "",
    requiresApiKey: false,
    supportsMultimodal: false,
    supportsNativePdf: false,
  },
};

/** Model name patterns that indicate vision/multimodal capability. */
const VISION_MODEL_PATTERNS = [
  // Gemini: all current generations are multimodal.
  /gemini/i,
  // OpenAI vision models.
  /gpt-4o/i,
  /gpt-4-turbo/i,
  /gpt-4-vision/i,
  // Groq vision models.
  /llama-3\.2-vision/i,
  /llama-3\.2-11b-vision/i,
  /llama-3\.2-90b-vision/i,
  // Common OpenRouter vision model hints.
  /-vision/i,
  /-vl$/i,
];

/** Heuristic: does this model name look vision-capable? */
export function isVisionCapableModel(model: string): boolean {
  const name = model.trim();
  if (!name) return false;
  return VISION_MODEL_PATTERNS.some((pattern) => pattern.test(name));
}

/** Does this provider support multimodal (image/PDF) inputs? */
export function providerSupportsMultimodal(providerId: AIProviderId): boolean {
  return AI_PROVIDER_PRESETS[providerId]?.supportsMultimodal ?? false;
}

/** Does this provider support native PDF inline parts (Gemini)? */
export function providerSupportsNativePdf(providerId: AIProviderId): boolean {
  return AI_PROVIDER_PRESETS[providerId]?.supportsNativePdf ?? false;
}

export const DEFAULT_PROVIDER_ID: AIProviderId = "gemini";

export function isAIProviderId(value: unknown): value is AIProviderId {
  return (
    typeof value === "string" &&
    AI_PROVIDER_ORDER.includes(value as AIProviderId)
  );
}

export function createDefaultAIConfig(): AIConfig {
  const providers = {} as Record<AIProviderId, AIProviderSettings>;
  for (const providerId of AI_PROVIDER_ORDER) {
    const preset = AI_PROVIDER_PRESETS[providerId];
    providers[providerId] = {
      apiKey: "",
      model: preset.defaultModel,
      baseUrl: preset.id === "custom" ? "" : preset.baseUrl,
    };
  }
  return { activeProvider: DEFAULT_PROVIDER_ID, providers };
}
