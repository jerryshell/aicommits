// Provider presets. Most endpoints are plain OpenAI-compatible and need no
// special handling; presets only exist where the wire protocol differs.

export type ProviderId = "commandcode" | "openai" | "custom";

export type ProviderPreset = {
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
};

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
  },
  {
    id: "openai",
    label: "OpenAI",
    hint: "api.openai.com",
    baseUrl: "https://api.openai.com/v1",
    supportsReasoningEffort: true,
  },
];

const CUSTOM_PROVIDER: ProviderPreset = {
  id: "custom",
  label: "Custom",
  hint: "Any OpenAI-compatible endpoint (Groq, xAI, Together, Ollama, vLLM, ...)",
  baseUrl: "",
  supportsReasoningEffort: true,
};

export const providerPresets = (): ProviderPreset[] => [...PROVIDER_PRESETS, CUSTOM_PROVIDER];

export const getProviderPreset = (id: string): ProviderPreset | undefined =>
  providerPresets().find((preset) => preset.id === id);

const hostOf = (url: string): string | null => {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
};

// Resolve by hostname so trailing slashes, paths, and custom proxies of the
// same provider still get the right wire protocol.
export const resolveProvider = (baseUrl?: string): ProviderPreset => {
  const host = baseUrl ? hostOf(baseUrl) : null;
  if (!host) return CUSTOM_PROVIDER;
  return PROVIDER_PRESETS.find((preset) => hostOf(preset.baseUrl) === host) ?? CUSTOM_PROVIDER;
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

// Command Code accepts x-cmd-zdr: 1 for zero data retention. Mirrors CMD_ZDR.
export const getProviderHeaders = (
  baseUrl: string,
  headers?: Record<string, string>,
): Record<string, string> | undefined => {
  if (resolveProvider(baseUrl).id !== "commandcode" || process.env.CMD_ZDR !== "1") {
    return headers;
  }
  return { ...headers, "x-cmd-zdr": "1" };
};
