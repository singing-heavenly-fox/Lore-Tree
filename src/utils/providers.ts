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
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "openrouter/auto",
    requiresApiKey: true,
  },
  groq: {
    id: "groq",
    label: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "llama-3.3-70b-versatile",
    requiresApiKey: true,
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    requiresApiKey: true,
  },
  custom: {
    id: "custom",
    label: "Custom (OpenAI-Compatible)",
    baseUrl: "",
    defaultModel: "",
    requiresApiKey: false,
  },
};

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
