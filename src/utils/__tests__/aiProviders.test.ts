import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AI_PROVIDER_GROUPS,
  AI_PROVIDER_ORDER,
  AI_PROVIDER_REGISTRY,
  createDefaultAIConfig,
  isProviderConfigured,
  resolveProviderBaseUrl,
} from "../aiProviders";
import {
  fetchProviderModels,
  requestStructuredJson,
  stripThinkingTags,
  testProviderConnection,
} from "../aiGenerator";
import {
  createBackup,
  loadAIConfig,
  loadProfile,
  saveAIConfig,
} from "../storage";

function jsonResponse(
  payload: unknown,
  status = 200,
  headers?: Record<string, string>
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

describe("aiProviders registry, vault & protocol adapters", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("exposes all 12 providers across 3 groups with accurate presets and CORS modes", () => {
    expect(AI_PROVIDER_ORDER).toHaveLength(12);
    expect(AI_PROVIDER_GROUPS.map((g) => g.id)).toEqual([
      "cloud-free",
      "cloud-payg",
      "local-custom",
    ]);

    expect(AI_PROVIDER_REGISTRY.nvidia.defaultBaseUrl).toBe(
      "https://integrate.api.nvidia.com/v1"
    );
    expect(AI_PROVIDER_REGISTRY.nvidia.apiKeyPlaceholder).toBe("nvapi-...");
    expect(AI_PROVIDER_REGISTRY.nvidia.browserCorsMode).toBe("proxy-recommended");
    expect(AI_PROVIDER_REGISTRY.nvidia.presetModels.map((m) => m.id)).toEqual([
      "meta/llama-3.1-8b-instruct",
      "openai/gpt-oss-20b",
      "nvidia/nemotron-3.5-lightning-30b-a3b",
      "nvidia/nemotron-3.5-super-vl-120b-a12b",
      "moonshotai/kimi-k3.1-pro",
      "nvidia/nemotron-3-ultra-550b-a55b",
      "deepseek-ai/deepseek-v4.1-flash",
    ]);

    expect(AI_PROVIDER_REGISTRY.cerebras.defaultBaseUrl).toBe(
      "https://api.cerebras.ai/v1"
    );
    expect(AI_PROVIDER_REGISTRY.cerebras.presetModels.map((m) => m.id)).toEqual([
      "qwen-3.8-27b",
      "gpt-oss-120b",
    ]);

    expect(AI_PROVIDER_REGISTRY.deepseek.defaultBaseUrl).toBe(
      "https://api.deepseek.com"
    );
    expect(AI_PROVIDER_REGISTRY.deepseek.presetModels.map((m) => m.id)).toEqual([
      "deepseek-flash",
      "deepseek-v4-pro",
    ]);

    expect(AI_PROVIDER_REGISTRY.mistral.defaultBaseUrl).toBe(
      "https://api.mistral.ai/v1"
    );
    expect(AI_PROVIDER_REGISTRY.mistral.presetModels.map((m) => m.id)).toEqual([
      "mistral-small-latest",
      "mistral-medium-latest",
      "mistral-large-latest",
    ]);

    expect(AI_PROVIDER_REGISTRY.anthropic.protocol).toBe("anthropic");
    expect(AI_PROVIDER_REGISTRY.anthropic.browserCorsMode).toBe(
      "anthropic-header"
    );
    expect(AI_PROVIDER_REGISTRY.anthropic.presetModels.map((m) => m.id)).toEqual([
      "claude-haiku-5-5",
      "claude-sonnet-5-6",
      "claude-opus-5-6",
    ]);

    expect(AI_PROVIDER_REGISTRY.xai.defaultBaseUrl).toBe("https://api.x.ai/v1");
    expect(AI_PROVIDER_REGISTRY.xai.presetModels.map((m) => m.id)).toEqual([
      "grok-4.1-fast",
      "grok-4.7",
    ]);

    expect(AI_PROVIDER_REGISTRY.ollama.apiKeyRequired).toBe(false);
    expect(AI_PROVIDER_REGISTRY.ollama.defaultBaseUrl).toBe(
      "http://localhost:11434/v1"
    );
    expect(
      isProviderConfigured("ollama", {
        apiKey: "",
        model: "llama3.2",
        baseUrl: "http://localhost:11434/v1",
      })
    ).toBe(true);
  });

  it("migrates legacy single-provider settings non-destructively and isolates keys per provider", () => {
    localStorage.setItem(
      "ai-provider-settings",
      JSON.stringify({
        provider: "openai",
        apiKey: "sk-legacy-openai-key",
        model: "gpt-4o",
        baseUrl: "https://api.openai.com/v1",
      })
    );

    const migrated = loadAIConfig();
    expect(migrated.activeProvider).toBe("openai");
    expect(migrated.providers.openai.apiKey).toBe("sk-legacy-openai-key");
    expect(migrated.providers.openai.model).toBe("gpt-4o");
    expect(migrated.configs?.openai.apiKey).toBe("sk-legacy-openai-key");
    // All 12 providers are populated cleanly with defaults
    expect(migrated.providers.nvidia.model).toBe("moonshotai/kimi-k3.1-pro");
    expect(migrated.providers.ollama.baseUrl).toBe("http://localhost:11434/v1");

    // Switching providers keeps each provider's API key & model intact
    migrated.activeProvider = "nvidia";
    migrated.providers.nvidia = {
      ...migrated.providers.nvidia,
      apiKey: "nvapi-secret-key",
      model: "nvidia/nemotron-3.5-lightning-30b-a3b",
    };
    saveAIConfig(migrated);

    const reloaded = loadAIConfig();
    expect(reloaded.activeProvider).toBe("nvidia");
    expect(reloaded.providers.openai.apiKey).toBe("sk-legacy-openai-key");
    expect(reloaded.providers.nvidia.apiKey).toBe("nvapi-secret-key");
    expect(reloaded.providers.nvidia.model).toBe(
      "nvidia/nemotron-3.5-lightning-30b-a3b"
    );

    // Backups MUST NEVER contain any API keys or proxy URLs
    const backup = createBackup([], {}, {}, loadProfile());
    const serialized = JSON.stringify(backup);
    expect(serialized).not.toContain("sk-legacy-openai-key");
    expect(serialized).not.toContain("nvapi-secret-key");
    expect(serialized).not.toContain("ai-provider-settings");
  });

  it("routes NVIDIA NIM through /api/nvidia-nim/v1 in dev mode, respects proxyUrl, and explains CORS blocks", async () => {
    const nvidiaSettings = {
      apiKey: "nvapi-test",
      model: "moonshotai/kimi-k3.1-pro",
      baseUrl: "https://integrate.api.nvidia.com/v1",
      proxyUrl: "",
    };

    expect(resolveProviderBaseUrl("nvidia", nvidiaSettings, true)).toBe(
      "/api/nvidia-nim/v1"
    );
    expect(resolveProviderBaseUrl("nvidia", nvidiaSettings, false)).toBe(
      "https://integrate.api.nvidia.com/v1"
    );
    expect(
      resolveProviderBaseUrl(
        "nvidia",
        { ...nvidiaSettings, proxyUrl: "https://my-proxy.workers.dev/v1/" },
        true
      )
    ).toBe("https://my-proxy.workers.dev/v1");

    const cfg = createDefaultAIConfig();
    cfg.activeProvider = "nvidia";
    cfg.providers.nvidia = nvidiaSettings;
    saveAIConfig(cfg);

    globalThis.fetch = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }) as typeof fetch;

    await expect(
      requestStructuredJson({
        systemPrompt: "Return JSON",
        userText: "Topic",
      })
    ).rejects.toThrow(/CORS|proxy/i);
  });

  it("strips <think> reasoning tags and handles Anthropic, Cerebras, and Ollama protocol quirks", async () => {
    expect(
      stripThinkingTags(
        "<think>Let me reason carefully about phases...</think>\n```json\n{\"ok\":true,\"count\":2}\n```"
      )
    ).toBe('```json\n{"ok":true,"count":2}\n```');

    const calls: Array<{ url: string; headers: Record<string, string>; body: Record<string, unknown> }> = [];
    globalThis.fetch = vi.fn(async (input, init) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      calls.push({ url, headers, body });

      if (url.endsWith("/messages")) {
        return jsonResponse({
          content: [
            { type: "text", text: "<think>step</think>{\"title\":\"Claude Tree\",\"nodes\":[]}" },
          ],
        });
      }
      return jsonResponse({
        choices: [
          {
            message: {
              content: "<think>reasoning</think>{\"title\":\"OK Tree\",\"nodes\":[]}",
            },
          },
        ],
      });
    }) as typeof fetch;

    // 1. Anthropic Messages API adapter
    const anthCfg = createDefaultAIConfig();
    anthCfg.activeProvider = "anthropic";
    anthCfg.providers.anthropic = {
      apiKey: "sk-ant-test",
      model: "claude-sonnet-5-6",
      baseUrl: "https://api.anthropic.com/v1",
    };
    saveAIConfig(anthCfg);

    const anthRes = (await requestStructuredJson({
      systemPrompt: "System rules",
      userText: "Build tree",
      maxOutputTokens: 2048,
    })) as { title: string };
    expect(anthRes.title).toBe("Claude Tree");
    expect(calls[0].url).toBe("https://api.anthropic.com/v1/messages");
    expect(calls[0].headers["x-api-key"]).toBe("sk-ant-test");
    expect(calls[0].headers["anthropic-version"]).toBe("2023-06-01");
    expect(calls[0].headers["anthropic-dangerous-direct-browser-access"]).toBe("true");

    // 2. Cerebras omits `n` and `response_format`
    const cerCfg = createDefaultAIConfig();
    cerCfg.activeProvider = "cerebras";
    cerCfg.providers.cerebras = {
      apiKey: "csk-test",
      model: "qwen-3.8-27b",
      baseUrl: "https://api.cerebras.ai/v1",
    };
    saveAIConfig(cerCfg);

    const cerRes = (await requestStructuredJson({
      systemPrompt: "System rules",
      userText: "Build tree",
    })) as { title: string };
    expect(cerRes.title).toBe("OK Tree");
    expect(calls[1].url).toBe("https://api.cerebras.ai/v1/chat/completions");
    expect("response_format" in calls[1].body).toBe(false);
    expect("n" in calls[1].body).toBe(false);

    // 3. Ollama omits Authorization header when API key is blank
    const ollCfg = createDefaultAIConfig();
    ollCfg.activeProvider = "ollama";
    ollCfg.providers.ollama = {
      apiKey: "",
      model: "llama3.2",
      baseUrl: "http://localhost:11434/v1",
    };
    saveAIConfig(ollCfg);

    await requestStructuredJson({
      systemPrompt: "System rules",
      userText: "Build tree",
    });
    expect(calls[2].url).toBe("http://localhost:11434/v1/chat/completions");
    expect(calls[2].headers.Authorization).toBeUndefined();
  });

  it("fetches sorted live models and formats testProviderConnection status pills", async () => {
    globalThis.fetch = vi.fn(async (input) => {
      const url = String(input);
      if (url.endsWith("/models")) {
        return jsonResponse({
          data: [
            { id: "nvidia/nemotron-3.5-lightning-30b-a3b" },
            { id: "deepseek-ai/deepseek-v4.1-flash" },
            { id: "deepseek-ai/deepseek-v4.1-flash" },
          ],
        });
      }
      return jsonResponse({ choices: [{ message: { content: "OK" } }] }, 200);
    }) as typeof fetch;

    const nvidiaSettings = {
      apiKey: "nvapi-valid",
      model: "moonshotai/kimi-k3.1-pro",
      baseUrl: "https://integrate.api.nvidia.com/v1",
    };
    const models = await fetchProviderModels("nvidia", nvidiaSettings);
    expect(models).toEqual([
      "deepseek-ai/deepseek-v4.1-flash",
      "nvidia/nemotron-3.5-lightning-30b-a3b",
    ]);

    const okResult = await testProviderConnection("nvidia", nvidiaSettings);
    expect(okResult.ok).toBe(true);
    expect(okResult.label).toMatch(/^Connected \(\d+ms\)$/);

    globalThis.fetch = vi.fn(async () =>
      new Response("Unauthorized", { status: 401 })
    ) as typeof fetch;
    const unauth = await testProviderConnection("nvidia", nvidiaSettings);
    expect(unauth.ok).toBe(false);
    expect(unauth.label).toBe("401 Invalid API Key");

    globalThis.fetch = vi.fn(async () =>
      new Response("Forbidden", { status: 403 })
    ) as typeof fetch;
    const forbidden = await testProviderConnection("nvidia", nvidiaSettings);
    expect(forbidden.ok).toBe(false);
    expect(forbidden.label).toBe(
      "403 Missing Public API permission — check Public API Endpoints entitlement on build.nvidia.com"
    );

    globalThis.fetch = vi.fn(async () =>
      new Response("Gateway timeout", { status: 504 })
    ) as typeof fetch;
    const gw504 = await testProviderConnection("nvidia", nvidiaSettings);
    expect(gw504.ok).toBe(false);
    expect(gw504.label).toContain("504 / Timeout");
    expect(gw504.label).toContain("meta/llama-3.1-8b-instruct");

    globalThis.fetch = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }) as typeof fetch;
    const cors = await testProviderConnection("nvidia", nvidiaSettings);
    expect(cors.ok).toBe(false);
    expect(cors.label).toBe("CORS Blocked (proxy needed)");
  });

  it("streams NVIDIA NIM via SSE without forcing enable_thinking:false on deepseek-v4, detects HTML proxy errors, and triggers watchdog timeout", async () => {
    const sentBodies: Array<Record<string, unknown>> = [];
    globalThis.fetch = vi.fn(async (_url, init) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<
        string,
        unknown
      >;
      sentBodies.push(body);
      const sseStream = [
        'data: {"choices":[{"delta":{"reasoning_content":"Thinking..."}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"<think>hidden</think>{\\"title\\":\\"NIM SSE Tree\\","}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"\\"nodes\\":[]}"}}]}\n\n',
        "data: [DONE]\n\n",
      ].join("");
      return new Response(sseStream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      });
    }) as typeof fetch;

    const cfg = createDefaultAIConfig();
    cfg.activeProvider = "nvidia";
    cfg.providers.nvidia = {
      apiKey: "nvapi-stream",
      model: "deepseek-ai/deepseek-v4.1-flash",
      baseUrl: "https://integrate.api.nvidia.com/v1",
    };
    saveAIConfig(cfg);

    const parsed = (await requestStructuredJson({
      systemPrompt: "Return JSON",
      userText: "Topic",
    })) as { title: string };

    expect(parsed.title).toBe("NIM SSE Tree");
    expect(sentBodies[0].stream).toBe(true);
    expect("chat_template_kwargs" in sentBodies[0]).toBe(false);
    expect("enable_thinking" in sentBodies[0]).toBe(false);

    // HTML response on dev proxy path surfaces a crisp restart hint
    globalThis.fetch = vi.fn(async () =>
      new Response("<!doctype html><html></html>", {
        status: 200,
        headers: { "Content-Type": "text/html" },
      })
    ) as typeof fetch;

    await expect(
      requestStructuredJson({
        systemPrompt: "Return JSON",
        userText: "Topic",
      })
    ).rejects.toThrow(/NVIDIA dev proxy not active/i);

    // Watchdog timeout fires cleanly on stalled NVIDIA NIM fetch
    globalThis.fetch = vi.fn((_url, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    }) as typeof fetch;

    await expect(
      requestStructuredJson(
        { systemPrompt: "Return JSON", userText: "Topic" },
        {
          activeProvider: { id: "nvidia", settings: cfg.providers.nvidia },
          hadRateLimitWarning: false,
          firstByteTimeoutMs: 25,
          idleChunkTimeoutMs: 25,
          backoffScheduleSec: [0.01, 0.01],
          tickIntervalMs: 5,
        }
      )
    ).rejects.toMatchObject({ reason: "gateway-timeout" });
  });
});
