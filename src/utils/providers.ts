// Provider presets. Most endpoints are plain OpenAI-compatible; presets add
// defaults, model-list quirks and the Anthropic Messages route where needed.

type ProviderId =
  | "commandcode"
  | "openai"
  | "anthropic"
  | "togetherai"
  | "groq"
  | "xai"
  | "openrouter"
  | "ollama"
  | "lmstudio"
  | "custom";

export type ModelEntry = {
  id?: string;
  name?: string;
  type?: string;
  [key: string]: unknown;
};

type ProviderPreset = {
  id: ProviderId;
  label: string;
  hint: string;
  /** Base URL for OpenAI-compatible (/chat/completions) requests. */
  baseUrl: string;
  /** Anthropic Messages base URL; the AI SDK appends /messages. */
  anthropicBaseUrl?: string;
  /** Model IDs matching this pattern must use the Anthropic Messages shape. */
  anthropicModelPattern?: RegExp;
  /** Send response_format json_schema instead of json_object. */
  supportsStructuredOutputs?: boolean;
  /** Whether the endpoint accepts reasoning_effort. */
  supportsReasoningEffort?: boolean;
  requiresApiKey: boolean;
  isLocal?: boolean;
  defaultTimeout?: number;
  fallbackModel?: string;
  defaultModels?: string[];
  modelsPath?: string;
  modelsHeaders?: (apiKey: string) => Record<string, string>;
  modelsFilter?: (models: ModelEntry[]) => string[];
  cacheModels?: boolean;
  headers?: Record<string, string>;
};

export const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1";

const chatModelIds = (models: ModelEntry[]) =>
  models
    .filter((model) => !model.type || model.type === "chat" || model.type === "language")
    .map((model) => model.id || model.name)
    .filter((id): id is string => Boolean(id));

const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: "commandcode",
    label: "Command Code",
    hint: "Claude, GPT, Gemini and open models on one API",
    baseUrl: "https://api.commandcode.ai/provider/v1",
    anthropicBaseUrl: "https://api.commandcode.ai/provider/v1",
    // Command Code serves Claude only on /v1/messages; everything else is on
    // /v1/chat/completions.
    anthropicModelPattern: /^claude-/i,
    // json_object is rejected upstream; json_schema is forwarded.
    supportsStructuredOutputs: true,
    // "none" is not a valid value, and non-reasoning models reject "off".
    supportsReasoningEffort: false,
    requiresApiKey: true,
    defaultTimeout: 60_000,
    defaultModels: ["deepseek/deepseek-v4-flash"],
    fallbackModel: "deepseek/deepseek-v4-flash",
  },
  {
    id: "openai",
    label: "OpenAI",
    hint: "api.openai.com",
    baseUrl: DEFAULT_OPENAI_BASE_URL,
    supportsReasoningEffort: true,
    requiresApiKey: true,
    defaultTimeout: 10_000,
    defaultModels: ["gpt-5.6-luna", "gpt-5.6-terra", "gpt-5.6-sol"],
  },
  {
    id: "anthropic",
    label: "Anthropic",
    hint: "Claude models with an Anthropic API key",
    baseUrl: "https://api.anthropic.com/v1",
    anthropicBaseUrl: "https://api.anthropic.com/v1",
    anthropicModelPattern: /^claude-/i,
    supportsReasoningEffort: false,
    requiresApiKey: true,
    defaultTimeout: 10_000,
    defaultModels: ["claude-haiku-4-5", "claude-sonnet-5-5"],
    modelsHeaders: (apiKey) => ({
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    }),
    modelsFilter: (models) =>
      models.map((model) => model.id || model.name).filter((id): id is string => Boolean(id)),
  },
  {
    id: "togetherai",
    label: "Together AI",
    hint: "Serverless open models",
    baseUrl: "https://api.together.xyz/v1",
    supportsReasoningEffort: true,
    requiresApiKey: true,
    defaultTimeout: 60_000,
    defaultModels: ["deepseek-ai/DeepSeek-V4.1-Flash-1017", "zai-org/GLM-5.3"],
    modelsPath: "/models?serverless=true",
    modelsFilter: (models) =>
      chatModelIds(models).filter((id) => !id.toLowerCase().includes("vision")),
  },
  {
    id: "groq",
    label: "Groq",
    hint: "Fast inference",
    baseUrl: "https://api.groq.com/openai/v1",
    supportsReasoningEffort: true,
    requiresApiKey: true,
    defaultTimeout: 10_000,
    defaultModels: ["openai/gpt-oss-20b", "openai/gpt-oss-120b"],
  },
  {
    id: "xai",
    label: "xAI",
    hint: "Grok models",
    baseUrl: "https://api.x.ai/v1",
    supportsReasoningEffort: true,
    requiresApiKey: true,
    defaultTimeout: 10_000,
    defaultModels: ["grok-4.5", "grok-4.3"],
    modelsFilter: (models) =>
      chatModelIds(models).filter((id) => {
        const lower = id.toLowerCase();
        return (
          !lower.includes("imagine") &&
          !lower.includes("image") &&
          !lower.includes("video") &&
          !lower.includes("voice")
        );
      }),
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    hint: "One key for many model providers",
    baseUrl: "https://openrouter.ai/api/v1",
    supportsReasoningEffort: true,
    requiresApiKey: true,
    defaultTimeout: 10_000,
    defaultModels: ["openrouter/auto"],
    fallbackModel: "openrouter/auto",
    headers: {
      "HTTP-Referer": "https://github.com/jerryshell/aicommits",
      "X-Title": "aicommits",
    },
  },
  {
    id: "ollama",
    label: "Ollama",
    hint: "Local models, no API key",
    baseUrl: "http://localhost:11434/v1",
    supportsReasoningEffort: false,
    requiresApiKey: false,
    isLocal: true,
    defaultTimeout: 60_000,
    defaultModels: ["qwen3.5:4b", "llama3.2:latest"],
    cacheModels: false,
  },
  {
    id: "lmstudio",
    label: "LM Studio",
    hint: "Local models, no API key",
    baseUrl: "http://localhost:1234/v1",
    supportsReasoningEffort: false,
    requiresApiKey: false,
    isLocal: true,
    defaultTimeout: 60_000,
    defaultModels: ["qwen/qwen3-4b-2507", "qwen/qwen3-8b"],
    cacheModels: false,
  },
];

const CUSTOM_PROVIDER: ProviderPreset = {
  id: "custom",
  label: "Custom",
  hint: "Any OpenAI-compatible endpoint",
  baseUrl: "",
  supportsReasoningEffort: true,
  requiresApiKey: false,
};

export const providerPresets = (): ProviderPreset[] => [...PROVIDER_PRESETS, CUSTOM_PROVIDER];

export const getProviderPreset = (id: string): ProviderPreset | undefined =>
  providerPresets().find((preset) => preset.id === id);

const isLoopbackHost = (hostname: string) =>
  ["localhost", "127.0.0.1", "::1", "[::1]"].includes(hostname.toLowerCase());

const isLoopbackUrl = (url: string): boolean => {
  try {
    return isLoopbackHost(new URL(url).hostname);
  } catch {
    return false;
  }
};

const matchesPreset = (baseUrl: string, preset: ProviderPreset): boolean => {
  if (!preset.baseUrl) return true;
  let candidate: URL;
  let presetUrl: URL;
  try {
    candidate = new URL(baseUrl);
    presetUrl = new URL(preset.baseUrl);
  } catch {
    return false;
  }

  if (candidate.host.toLowerCase() === presetUrl.host.toLowerCase()) {
    return true;
  }

  // Treat localhost and 127.0.0.1 as the same local provider, but only when the
  // ports match so Ollama and LM Studio do not collide.
  return (
    Boolean(preset.isLocal) &&
    candidate.port === presetUrl.port &&
    isLoopbackHost(candidate.hostname) &&
    isLoopbackHost(presetUrl.hostname)
  );
};

// Match host and port so providers on localhost stay distinct.
export const resolveProvider = (baseUrl?: string): ProviderPreset => {
  if (!baseUrl) return CUSTOM_PROVIDER;
  return PROVIDER_PRESETS.find((preset) => matchesPreset(baseUrl, preset)) ?? CUSTOM_PROVIDER;
};

export const usesAnthropicEndpoint = (baseUrl: string, model: string): boolean => {
  const preset = resolveProvider(baseUrl);
  return Boolean(preset.anthropicBaseUrl && preset.anthropicModelPattern?.test(model));
};

const noReasoningProviderOptions = { openaiCompatible: { reasoningEffort: "none" } };

// The AI SDK turns `reasoning: "none"` into `reasoning_effort: "none"` for
// OpenAI-compatible endpoints. Providers that don't accept that field get
// neither the setting nor the provider option.
export const getReasoningSettings = (baseUrl: string) =>
  resolveProvider(baseUrl).supportsReasoningEffort
    ? { reasoning: "none" as const, providerOptions: noReasoningProviderOptions }
    : {};

export const getProviderTimeout = (baseUrl: string, configured?: number): number => {
  if (configured) return configured;
  const preset = resolveProvider(baseUrl);
  if (preset.defaultTimeout) return preset.defaultTimeout;
  return preset.isLocal || isLoopbackUrl(baseUrl) ? 60_000 : 10_000;
};

export const getFallbackModel = (baseUrl: string, model: string): string | undefined => {
  const preset = resolveProvider(baseUrl);
  return preset.fallbackModel && preset.fallbackModel !== model ? preset.fallbackModel : undefined;
};

// Preset headers (e.g. OpenRouter attribution) plus Command Code's ZDR opt-in.
export const getProviderHeaders = (
  baseUrl: string,
  headers?: Record<string, string>,
): Record<string, string> | undefined => {
  const preset = resolveProvider(baseUrl);
  const merged: Record<string, string> = { ...preset.headers, ...headers };
  if (preset.id === "commandcode" && process.env.CMD_ZDR === "1") {
    merged["x-cmd-zdr"] = "1";
  }
  return Object.keys(merged).length > 0 ? merged : undefined;
};
