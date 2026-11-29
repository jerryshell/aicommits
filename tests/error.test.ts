import { describe, expect, test } from "bun:test";
import {
  isInvalidJsonResponseError,
  isModelUnavailableError,
  isToolUnsupportedError,
  toKnownError,
} from "../src/utils/error.js";

describe("error classifiers", () => {
  test("recognizes model-unavailable errors through their cause chain", () => {
    const error = Object.assign(new Error("Generation failed"), {
      cause: Object.assign(new Error("Request failed"), { statusCode: 404 }),
    });
    expect(isModelUnavailableError(error)).toBe(true);
  });

  test("recognizes a model reported as unsupported by the endpoint", () => {
    expect(
      isModelUnavailableError(new Error('Model "missing" is not supported on this endpoint')),
    ).toBe(true);
  });

  test("does not treat unrelated API failures as unavailable models", () => {
    const error = Object.assign(new Error("Service unavailable"), { statusCode: 503 });
    expect(isModelUnavailableError(error)).toBe(false);
  });

  test("recognizes rejected tool parameters", () => {
    const error = Object.assign(new Error("Generation failed"), {
      cause: {
        responseBody: JSON.stringify({
          error: { message: "Unsupported parameter: 'tools'" },
        }),
      },
    });
    expect(isToolUnsupportedError(error)).toBe(true);
  });

  test("does not treat unrelated bad requests as tool incompatibility", () => {
    expect(isToolUnsupportedError(new Error("Invalid parameter: temperature"))).toBe(false);
    expect(
      isToolUnsupportedError(new Error("Model called tool 'search' which is not available")),
    ).toBe(false);
  });

  test("recognizes malformed provider JSON through the cause chain", () => {
    const error = Object.assign(new Error("Generation failed"), {
      cause: new Error("Invalid JSON response"),
    });
    expect(isInvalidJsonResponseError(error)).toBe(true);
  });

  test("does not classify unrelated JSON failures as provider responses", () => {
    expect(isInvalidJsonResponseError(new Error("Invalid JSON in config file"))).toBe(false);
  });

  test("preserves the original error as the cause", () => {
    const cause = new Error("upstream failure");
    const error = toKnownError("request failed", cause);
    expect(error.cause).toBe(cause);
  });
});
