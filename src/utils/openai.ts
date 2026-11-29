import { APICallError, generateText, NoSuchModelError, Output, RetryError } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { z } from "zod";
import { isInvalidJsonResponseError, isModelUnavailableError, toKnownError } from "./error.js";
import { DEFAULT_MAX_OUTPUT_TOKENS } from "./constants.js";
import type { CommitType, ValidConfig } from "./config-types.js";
import { generatePrompt, generateDescriptionPrompt, languageRule } from "./prompt.js";
import { isHeadless } from "./headless.js";
import {
  DEFAULT_OPENAI_BASE_URL,
  getFallbackModel,
  getProviderHeaders,
  getReasoningSettings,
  resolveProvider,
  usesAnthropicEndpoint,
} from "./providers.js";

const shouldLogDebug = () =>
  Boolean(process.env.DEBUG || process.env.AICOMMITS_DEBUG) && !isHeadless();

const titleSchema = z.object({ title: z.string().min(1) });

const descriptionSchema = z.object({ description: z.string() });

const deduplicateMessages = (array: string[]) => Array.from(new Set(array));

const makeProvider = (baseUrl: string, apiKey: string, headers?: Record<string, string>) => {
  const preset = resolveProvider(baseUrl);
  const requestHeaders = getProviderHeaders(baseUrl, headers);

  // Command Code serves Claude through the Anthropic Messages API only, so a
  // single provider instance has to dispatch per model.
  if (preset.anthropicBaseUrl) {
    const openaiProvider = createOpenAICompatible({
      name: preset.id,
      apiKey: apiKey || undefined,
      baseURL: baseUrl,
      headers: requestHeaders,
      supportsStructuredOutputs: preset.supportsStructuredOutputs,
    });
    const anthropicProvider = createAnthropic({
      apiKey: apiKey || undefined,
      baseURL: preset.anthropicBaseUrl,
      headers: requestHeaders,
    });
    return (model: string) =>
      usesAnthropicEndpoint(baseUrl, model) ? anthropicProvider(model) : openaiProvider(model);
  }

  return baseUrl === DEFAULT_OPENAI_BASE_URL
    ? createOpenAI({ apiKey })
    : createOpenAICompatible({
        name: "custom",
        apiKey: apiKey || undefined,
        baseURL: baseUrl,
        headers: requestHeaders,
      });
};

export { makeProvider };

const createAbortController = (timeout: number) => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);
  return { controller, timeoutId };
};

const shortenCommitMessage = async (
  provider: ReturnType<typeof makeProvider>,
  model: string,
  message: string,
  maxLength: number,
  timeout: number,
  locale: string,
  baseUrl: string,
  maxOutputTokens: number,
) => {
  const { controller, timeoutId } = createAbortController(timeout);
  try {
    const s = `${languageRule(locale)}\nYou are a tool that shortens git commit messages. Given a commit message, make it shorter while preserving the key information and format. The shortened message must be ${maxLength} characters or less. Respond with JSON: {"title": "shortened commit message"}.`;
    const { output } = await generateText({
      model: provider(model),
      output: Output.object({ schema: titleSchema }),
      system: s,
      prompt: message,
      temperature: 0.2,
      maxRetries: 2,
      maxOutputTokens: Math.min(maxOutputTokens, 512),
      ...getReasoningSettings(baseUrl),
      abortSignal: controller.signal,
    });
    return output.title;
  } finally {
    clearTimeout(timeoutId);
  }
};

type GenerateCommitMessageOptions = {
  baseUrl: string;
  apiKey: string;
  model: string;
  locale: string;
  diff: string;
  completions: number;
  maxLength: number;
  type: CommitType;
  timeout: number;
  maxOutputTokens?: number;
  customPrompt?: string;
  headers?: Record<string, string>;
};

export const generateCommitMessage = async ({
  baseUrl,
  apiKey,
  model,
  locale,
  diff,
  completions,
  maxLength,
  type,
  timeout,
  maxOutputTokens = DEFAULT_MAX_OUTPUT_TOKENS,
  customPrompt,
  headers,
}: GenerateCommitMessageOptions) => {
  if (shouldLogDebug()) {
    console.log("Diff being sent to AI:");
    console.log(diff);
  }

  try {
    const provider = makeProvider(baseUrl, apiKey, headers);
    const { controller, timeoutId } = createAbortController(timeout);

    const promises = Array.from({ length: completions }, () =>
      generateText({
        model: provider(model),
        output: Output.object({ schema: titleSchema }),
        system: generatePrompt(locale, maxLength, type, customPrompt),
        prompt: `${languageRule(locale)}\n\n${diff}`,
        temperature: 0.4,
        maxRetries: 2,
        maxOutputTokens,
        ...getReasoningSettings(baseUrl),
        abortSignal: controller.signal,
      }),
    );
    const results = await (async () => {
      try {
        return await Promise.all(promises);
      } finally {
        clearTimeout(timeoutId);
      }
    })();
    let messages = deduplicateMessages(results.map((r) => r.output.title));

    const MAX_SHORTEN_RETRIES = 3;
    for (let retry = 0; retry < MAX_SHORTEN_RETRIES; retry++) {
      let needsShortening = false;
      // Sequential on purpose: each round shortens the previous round's output.
      // oxlint-disable-next-line eslint/no-await-in-loop
      const shortenedMessages = await Promise.all(
        messages.map(async (msg) => {
          if (msg.length <= maxLength) return msg;
          needsShortening = true;
          try {
            return await shortenCommitMessage(
              provider,
              model,
              msg,
              maxLength,
              timeout,
              locale,
              baseUrl,
              maxOutputTokens,
            );
          } catch {
            return msg;
          }
        }),
      );
      messages = deduplicateMessages(shortenedMessages);
      if (!needsShortening) break;
    }

    const usage = {
      prompt_tokens: results.reduce((sum, r) => sum + (r.usage?.inputTokens || 0), 0),
      completion_tokens: results.reduce((sum, r) => sum + (r.usage?.outputTokens || 0), 0),
      total_tokens: results.reduce((sum, r) => sum + (r.usage?.totalTokens || 0), 0),
    };
    return { messages, usage };
  } catch (error) {
    handleGenerateError(error, model, timeout);
  }
};

type GenerateCommitDescriptionOptions = {
  baseUrl: string;
  apiKey: string;
  model: string;
  locale: string;
  title: string;
  diff: string;
  timeout: number;
  maxLength: number;
  maxOutputTokens?: number;
  customPrompt?: string;
  headers?: Record<string, string>;
};

const wrapLine = (line: string, maxLength: number): string => {
  const bulletMatch = /^([-*]\s)/.exec(line);
  const indent = bulletMatch ? "  " : "";
  const continuationMax = maxLength - indent.length;

  if (line.length <= maxLength) return line;

  const parts: string[] = [];
  let rest = line;
  let isFirst = true;

  while (rest.length > (isFirst ? maxLength : continuationMax)) {
    const maxThisLine = isFirst ? maxLength : continuationMax;
    const chunk = rest.slice(0, maxThisLine);
    const lastSpace = chunk.lastIndexOf(" ");
    const splitAt = lastSpace > 0 ? lastSpace + 1 : maxThisLine;
    const segment = rest.slice(0, splitAt).trim();
    parts.push(isFirst ? segment : indent + segment);
    rest = rest.slice(splitAt).trim();
    isFirst = false;
  }
  if (rest.length > 0) {
    parts.push(isFirst ? rest : indent + rest);
  }
  return parts.join("\n");
};

export const generateCommitDescription = async ({
  baseUrl,
  apiKey,
  model,
  locale,
  title,
  diff,
  timeout,
  maxLength,
  maxOutputTokens = DEFAULT_MAX_OUTPUT_TOKENS,
  customPrompt,
  headers,
}: GenerateCommitDescriptionOptions) => {
  if (shouldLogDebug()) {
    console.log("Title and diff for description:");
    console.log({ title, diffLength: diff.length });
  }

  const provider = makeProvider(baseUrl, apiKey, headers);
  const { controller, timeoutId } = createAbortController(timeout);

  try {
    const result = await generateText({
      model: provider(model),
      output: Output.object({ schema: descriptionSchema }),
      system: generateDescriptionPrompt(locale, maxLength, customPrompt),
      prompt:
        languageRule(locale) + "\n\nCommit message title:\n" + title + "\n\nCode diff:\n" + diff,
      temperature: 0.4,
      maxRetries: 2,
      maxOutputTokens,
      ...getReasoningSettings(baseUrl),
      abortSignal: controller.signal,
    });
    clearTimeout(timeoutId);
    let description = result.output.description;
    description = description
      .split("\n")
      .map((line) => wrapLine(line, maxLength))
      .join("\n");
    return { description, usage: result.usage };
  } catch (error) {
    clearTimeout(timeoutId);
    handleGenerateError(error, model, timeout);
  }
};

const messageFrom = (value: unknown): string | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const body = value as { error?: { message?: unknown }; message?: unknown };
  const message = body.error?.message ?? body.message;
  return typeof message === "string" && message.length > 0 ? message : undefined;
};

const getUpstreamErrorMessage = (error: APICallError): string | undefined => {
  if (!error.responseBody) return undefined;

  try {
    const body = JSON.parse(error.responseBody);
    const message = messageFrom(body);
    if (!message) return undefined;

    // Some gateways embed the upstream JSON response as a string.
    try {
      return messageFrom(JSON.parse(message)) ?? message;
    } catch {
      return message;
    }
  } catch {
    return undefined;
  }
};

const formatWaitTime = (waitSec: number): string =>
  waitSec < 60
    ? `${waitSec}s`
    : waitSec < 3600
      ? `${Math.ceil(waitSec / 60)}m`
      : `${Math.ceil(waitSec / 3600)}h`;

const getRateLimitMessage = (error: APICallError): string => {
  const resetHeader = error.responseHeaders?.["x-ratelimit-reset"];
  if (!resetHeader) return "Rate limit exceeded";

  const waitSec = Math.ceil((parseInt(resetHeader) * 1000 - Date.now()) / 1000);
  return waitSec > 0
    ? `Rate limit exceeded. Retry in ${formatWaitTime(waitSec)}.`
    : "Rate limit exceeded";
};

const throwApiCallError = (error: APICallError): never => {
  if (error.statusCode === 429) {
    throw toKnownError(getRateLimitMessage(error), error);
  }

  const upstreamMessage = getUpstreamErrorMessage(error);
  if (upstreamMessage) {
    throw toKnownError(
      `Provider request failed${error.statusCode ? ` (${error.statusCode})` : ""}: ${upstreamMessage}`,
      error,
    );
  }

  throw toKnownError(
    "Provider failed to process your request. Try running the command again, or switch to a different model with `aicommits model`.",
    error,
  );
};

function handleGenerateError(error: unknown, model: string, timeout: number): never {
  // RetryError wraps the last attempt's error once maxRetries are exhausted
  if (RetryError.isInstance(error)) error = error.lastError;

  if (error instanceof DOMException && error.name === "AbortError") {
    throw toKnownError(
      "Request timed out after " +
        timeout / 1000 +
        " seconds. The API took too long to respond. Try again or use a different model.",
      error,
    );
  }

  if (APICallError.isInstance(error)) {
    throwApiCallError(error);
  }

  if (NoSuchModelError.isInstance(error)) {
    throw toKnownError(`Model "${model}" is not available or has been deprecated.`, error);
  }

  throw error;
}

type GenerateMessagesParams = {
  model: string;
  baseUrl: string;
  apiKey: string;
  diff: string;
  timeout: number;
  customPrompt?: string;
  headers?: Record<string, string>;
};

// Generate one or more messages. Body formats make one title call and one body call.
const generateMessagesOnce = async (
  config: ValidConfig,
  { model, baseUrl, apiKey, diff, timeout, customPrompt, headers }: GenerateMessagesParams,
): Promise<string[]> => {
  if (config.type === "conventional+body" || config.type === "subject+body") {
    const result = await generateCommitMessage({
      baseUrl,
      apiKey,
      model,
      locale: config.locale,
      diff,
      completions: 1,
      maxLength: config["max-length"],
      type: config.type,
      timeout,
      maxOutputTokens: config["max-output-tokens"],
      customPrompt,
      headers,
    });
    const title = result.messages[0];
    const { description } = await generateCommitDescription({
      baseUrl,
      apiKey,
      model,
      locale: config.locale,
      title,
      diff,
      timeout,
      maxLength: config["max-length"],
      maxOutputTokens: config["max-output-tokens"],
      customPrompt,
      headers,
    });
    return [description.trim() ? `${title}\n\n${description.trim()}` : title];
  }
  const result = await generateCommitMessage({
    baseUrl,
    apiKey,
    model,
    locale: config.locale,
    diff,
    completions: config.generate,
    maxLength: config["max-length"],
    type: config.type,
    timeout,
    maxOutputTokens: config["max-output-tokens"],
    customPrompt,
    headers,
  });
  return result.messages;
};

const isFallbackEligible = (error: unknown) =>
  isModelUnavailableError(error) || isInvalidJsonResponseError(error);

// Shared by the main command and the Git hook. When the model is unavailable or
// returns unusable JSON, retry once with the provider fallback model.
export const generateMessages = async (
  config: ValidConfig,
  params: GenerateMessagesParams,
): Promise<string[]> => {
  try {
    return await generateMessagesOnce(config, params);
  } catch (error) {
    const fallbackModel = getFallbackModel(params.baseUrl, params.model);
    if (!fallbackModel || !isFallbackEligible(error)) throw error;
    if (shouldLogDebug()) {
      console.error(`Falling back from ${params.model} to ${fallbackModel}`);
    }
    return generateMessagesOnce(config, { ...params, model: fallbackModel });
  }
};
