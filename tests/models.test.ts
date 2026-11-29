import fs from "fs/promises";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { fetchModels, orderModels } from "../src/models.js";

const originalFetch = globalThis.fetch;
let originalHome: string | undefined;
let originalXdgCache: string | undefined;
let tempDir: string;

beforeEach(async () => {
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "aicommits-models-"));
  originalHome = process.env.HOME;
  originalXdgCache = process.env.XDG_CACHE_HOME;
  process.env.HOME = tempDir;
  process.env.XDG_CACHE_HOME = path.join(tempDir, "cache");
});

afterEach(async () => {
  globalThis.fetch = originalFetch;
  if (originalHome === undefined) delete process.env.HOME;
  else process.env.HOME = originalHome;
  if (originalXdgCache === undefined) delete process.env.XDG_CACHE_HOME;
  else process.env.XDG_CACHE_HOME = originalXdgCache;
  await fs.rm(tempDir, { recursive: true, force: true });
});

describe("provider model lists", () => {
  test("puts available default models first", () => {
    expect(orderModels(["a", "b", "c"], ["c", "missing"])).toEqual(["c", "a", "b"]);
  });

  test("uses Anthropic headers and keeps type=model entries", async () => {
    let requestedUrl = "";
    let headers = new Headers();
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      requestedUrl = typeof input === "string" ? input : input.toString();
      headers = new Headers(init?.headers);
      return Response.json({
        data: [{ id: "claude-sonnet-4-6", type: "model" }],
      });
    }) as typeof fetch;

    const result = await fetchModels("https://api.anthropic.com/v1", "sk-ant-test");

    expect(requestedUrl).toBe("https://api.anthropic.com/v1/models");
    expect(headers.get("x-api-key")).toBe("sk-ant-test");
    expect(headers.get("anthropic-version")).toBe("2023-06-01");
    expect(headers.get("authorization")).toBeNull();
    expect(result.models).toEqual(["claude-sonnet-4-6"]);
  });

  test("uses the Together serverless model path and filters vision models", async () => {
    let requestedUrl = "";
    globalThis.fetch = (async (input: string | URL | Request) => {
      requestedUrl = typeof input === "string" ? input : input.toString();
      return Response.json({
        data: [
          { id: "deepseek-ai/DeepSeek-V4.1-Flash-1017", type: "chat" },
          { id: "example/vision-model", type: "chat" },
        ],
      });
    }) as typeof fetch;

    const result = await fetchModels("https://api.together.xyz/v1", "together-key");

    expect(requestedUrl).toBe("https://api.together.xyz/v1/models?serverless=true");
    expect(result.models).toEqual(["deepseek-ai/DeepSeek-V4.1-Flash-1017"]);
  });

  test("does not require or send an API key for local providers", async () => {
    let headers = new Headers();
    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      headers = new Headers(init?.headers);
      return Response.json({ data: [{ id: "llama3.2:latest" }] });
    }) as typeof fetch;

    const result = await fetchModels("http://localhost:11434/v1", "");

    expect(headers.get("authorization")).toBeNull();
    expect(result.models).toEqual(["llama3.2:latest"]);
  });
});
