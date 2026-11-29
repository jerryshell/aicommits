import { afterEach, describe, expect, test } from "bun:test";
import { generateCommitMessage } from "../src/utils/openai.js";
import {
  getProviderHeaders,
  getReasoningSettings,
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

const generate = (baseUrl: string, model: string) =>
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
  });

describe("provider presets", () => {
  test("resolves Command Code by hostname", () => {
    expect(resolveProvider(COMMAND_CODE_URL).id).toBe("commandcode");
    expect(resolveProvider("https://api.commandcode.ai/provider/v1/").id).toBe("commandcode");
    expect(resolveProvider("https://api.openai.com/v1").id).toBe("openai");
    expect(resolveProvider("https://api.together.xyz/v1").id).toBe("custom");
    expect(resolveProvider(undefined).id).toBe("custom");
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
    expect(requests[0].body.max_tokens).toBeGreaterThan(0);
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
