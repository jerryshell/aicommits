import { afterEach, describe, expect, test } from "bun:test";
import { generateCommitMessage, generateMessages } from "../src/utils/openai.js";
import type { ValidConfig } from "../src/utils/config-types.js";
import {
  getFallbackModel,
  getProviderHeaders,
  getProviderTimeout,
  getReasoningSettings,
  providerPresets,
  resolveProvider,
  usesAnthropicEndpoint,
} from "../src/utils/providers.js";

const COMMAND_CODE_URL = "https://api.commandcode.ai/provider/v1";
const DIFF = "diff --git a/hello.txt b/hello.txt\nnew file mode 100644\n+hello\n";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  delete process.env.CMD_ZDR;
});

type CapturedRequest = {
  url: string;
  headers: Headers;
  body: Record<string, any>;
};

const mockFetch = (response: unknown, status = 200, headers?: HeadersInit): CapturedRequest[] => {
  const requests: CapturedRequest[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    requests.push({ url, headers: new Headers(init?.headers), body });
    return Response.json(response, { status, headers });
  }) as typeof fetch;
  return requests;
};

const chatCompletionResponse = {
  id: "chatcmpl-test",
  object: "chat.completion",
  created: 1,
  model: "test-model",
  choices: [
    {
      index: 0,
      message: { role: "assistant", content: '{"title":"feat: add hello"}' },
      finish_reason: "stop",
    },
  ],
  usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
};

const anthropicMessageResponse = {
  id: "msg_test",
  type: "message",
  role: "assistant",
  model: "claude-sonnet-4-6",
  content: [{ type: "text", text: '{"title":"feat: add hello"}' }],
  stop_reason: "end_turn",
  stop_sequence: null,
  usage: { input_tokens: 10, output_tokens: 5 },
};

const generate = (baseUrl: string, model: string, maxOutputTokens?: number) =>
  generateCommitMessage({
    baseUrl,
    apiKey: "test-key",
    model,
    locale: "en",
    diff: DIFF,
    completions: 1,
    maxLength: 72,
    type: "conventional",
    timeout: 5000,
    maxOutputTokens,
  });

describe("provider presets", () => {
  test("resolves hosted and local presets without colliding", () => {
    expect(resolveProvider(COMMAND_CODE_URL).id).toBe("commandcode");
    expect(resolveProvider("https://api.commandcode.ai/provider/v1/").id).toBe("commandcode");
    expect(resolveProvider("https://api.openai.com/v1").id).toBe("openai");
    expect(resolveProvider("https://api.anthropic.com/v1").id).toBe("anthropic");
    expect(resolveProvider("https://api.together.xyz/v1").id).toBe("togetherai");
    expect(resolveProvider("https://openrouter.ai/api/v1").id).toBe("openrouter");
    expect(resolveProvider("http://localhost:11434/v1").id).toBe("ollama");
    expect(resolveProvider("http://127.0.0.1:11434/v1").id).toBe("ollama");
    expect(resolveProvider("http://localhost:1234/v1").id).toBe("lmstudio");
    expect(resolveProvider("https://api.example.com/v1").id).toBe("custom");
    expect(resolveProvider(undefined).id).toBe("custom");
  });

  test("marks local presets as keyless", () => {
    for (const id of ["ollama", "lmstudio"]) {
      const preset = providerPresets().find((item) => item.id === id);
      expect(preset?.requiresApiKey).toBe(false);
      expect(preset?.isLocal).toBe(true);
    }
  });

  test("uses provider-specific timeouts", () => {
    expect(getProviderTimeout("https://api.openai.com/v1")).toBe(10_000);
    expect(getProviderTimeout("https://api.together.xyz/v1")).toBe(60_000);
    expect(getProviderTimeout("http://localhost:11434/v1")).toBe(60_000);
    expect(getProviderTimeout("https://api.example.com/v1")).toBe(10_000);
    expect(getProviderTimeout("https://api.openai.com/v1", 45_000)).toBe(45_000);
  });

  test("adds OpenRouter attribution headers", () => {
    expect(getProviderHeaders("https://openrouter.ai/api/v1")).toMatchObject({
      "HTTP-Referer": "https://github.com/jerryshell/aicommits",
      "X-Title": "aicommits",
    });
  });

  test("returns a fallback model only when the current model differs", () => {
    expect(getFallbackModel(COMMAND_CODE_URL, "missing-model")).toBe("deepseek/deepseek-v4-flash");
    expect(getFallbackModel(COMMAND_CODE_URL, "deepseek/deepseek-v4-flash")).toBeUndefined();
    expect(getFallbackModel("https://api.openai.com/v1", "gpt-5.5")).toBeUndefined();
  });

  test("routes Claude models on Command Code to the Anthropic endpoint", () => {
    expect(usesAnthropicEndpoint(COMMAND_CODE_URL, "claude-sonnet-4-6")).toBe(true);
    expect(usesAnthropicEndpoint(COMMAND_CODE_URL, "gpt-5.5")).toBe(false);
    expect(usesAnthropicEndpoint("https://api.openai.com/v1", "claude-sonnet-4-6")).toBe(false);
  });

  test("omits reasoning_effort for Command Code only", () => {
    expect(getReasoningSettings(COMMAND_CODE_URL)).toEqual({});
    expect(getReasoningSettings("https://api.openai.com/v1")).toEqual({
      reasoning: "none",
      providerOptions: { openaiCompatible: { reasoningEffort: "none" } },
    });
    expect(getReasoningSettings("https://api.together.xyz/v1").reasoning).toBe("none");
    expect(getReasoningSettings("https://api.anthropic.com/v1")).toEqual({});
  });

  test("adds the ZDR header for Command Code when CMD_ZDR=1", () => {
    expect(getProviderHeaders(COMMAND_CODE_URL)).toBeUndefined();

    process.env.CMD_ZDR = "1";
    expect(getProviderHeaders(COMMAND_CODE_URL)).toEqual({ "x-cmd-zdr": "1" });
    expect(getProviderHeaders("https://api.openai.com/v1")).toBeUndefined();
  });
});

describe("Command Code wire format", () => {
  test("sends json_schema without reasoning_effort", async () => {
    const requests = mockFetch(chatCompletionResponse);

    const result = await generate(COMMAND_CODE_URL, "deepseek/deepseek-v4-flash");

    expect(result.messages).toEqual(["feat: add hello"]);
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe(`${COMMAND_CODE_URL}/chat/completions`);
    expect(requests[0].headers.get("authorization")).toBe("Bearer test-key");
    expect(requests[0].body.reasoning_effort).toBeUndefined();
    expect(requests[0].body.max_tokens).toBe(2048);
    expect(requests[0].body.response_format.type).toBe("json_schema");
    expect(requests[0].body.response_format.json_schema.schema).toMatchObject({
      type: "object",
      required: ["title"],
    });
  });

  test("routes Claude models to /messages with the Anthropic shape", async () => {
    const requests = mockFetch(anthropicMessageResponse);

    const result = await generate(COMMAND_CODE_URL, "claude-sonnet-4-6");

    expect(result.messages).toEqual(["feat: add hello"]);
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe(`${COMMAND_CODE_URL}/messages`);
    expect(requests[0].headers.get("x-api-key")).toBe("test-key");
    expect(requests[0].headers.get("anthropic-version")).toBeTruthy();
    expect(requests[0].body.model).toBe("claude-sonnet-4-6");
    expect(requests[0].body.reasoning_effort).toBeUndefined();
    expect(requests[0].body.max_tokens).toBe(2048);
  });

  test("honors a custom max-output-tokens value", async () => {
    const requests = mockFetch(chatCompletionResponse);

    await generate(COMMAND_CODE_URL, "deepseek/deepseek-v4-flash", 512);

    expect(requests[0].body.max_tokens).toBe(512);
  });

  test("falls back to the preset model when the selected model is unavailable", async () => {
    let calls = 0;
    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      calls += 1;
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
      if (body.model === "missing-model") {
        return Response.json({ error: { message: "model not found" } }, { status: 404 });
      }
      return Response.json(chatCompletionResponse);
    }) as typeof fetch;

    const config = {
      locale: "en",
      type: "conventional",
      generate: 1,
      "max-length": 72,
      "max-output-tokens": 2048,
    } as ValidConfig;

    const messages = await generateMessages(config, {
      model: "missing-model",
      baseUrl: COMMAND_CODE_URL,
      apiKey: "test-key",
      diff: DIFF,
      timeout: 5000,
    });

    expect(messages).toEqual(["feat: add hello"]);
    expect(calls).toBe(2);
  });

  test("omits auth and reasoning_effort for local models without a key", async () => {
    const requests = mockFetch(chatCompletionResponse);

    await generateCommitMessage({
      baseUrl: "http://localhost:11434/v1",
      apiKey: "",
      model: "llama3.2:latest",
      locale: "en",
      diff: DIFF,
      completions: 1,
      maxLength: 72,
      type: "conventional",
      timeout: 5000,
    });

    expect(requests[0].headers.get("authorization")).toBeNull();
    expect(requests[0].body.reasoning_effort).toBeUndefined();
    expect(requests[0].body.max_tokens).toBe(2048);
  });

  test("passes max-output-tokens from config through generateMessages", async () => {
    const requests = mockFetch(chatCompletionResponse);
    const config = {
      locale: "en",
      type: "conventional",
      generate: 1,
      "max-length": 72,
      "max-output-tokens": 1234,
    } as ValidConfig;

    await generateMessages(config, {
      model: "deepseek/deepseek-v4-flash",
      baseUrl: COMMAND_CODE_URL,
      apiKey: "test-key",
      diff: DIFF,
      timeout: 5000,
    });

    expect(requests[0].body.max_tokens).toBe(1234);
  });

  test("sends the ZDR header when CMD_ZDR=1", async () => {
    process.env.CMD_ZDR = "1";
    const requests = mockFetch(chatCompletionResponse);

    await generate(COMMAND_CODE_URL, "deepseek/deepseek-v4-flash");

    expect(requests[0].headers.get("x-cmd-zdr")).toBe("1");
  });

  test("surfaces the upstream error message", async () => {
    mockFetch(
      {
        error: {
          message: "MODEL_NOT_IN_PLAN: Claude Sonnet 4.6 available in Pro and above plans",
        },
      },
      403,
    );

    await expect(generate(COMMAND_CODE_URL, "claude-sonnet-4-6")).rejects.toThrow(
      "Provider request failed (403): MODEL_NOT_IN_PLAN: Claude Sonnet 4.6 available in Pro and above plans",
    );
  });
});

describe("generic OpenAI-compatible endpoints", () => {
  test("keep the previous reasoning_effort and json_object behavior", async () => {
    const requests = mockFetch(chatCompletionResponse);

    await generate("https://api.example.com/v1", "my-model");

    expect(requests[0].body.reasoning_effort).toBe("none");
    expect(requests[0].body.response_format).toEqual({ type: "json_object" });
  });
});
