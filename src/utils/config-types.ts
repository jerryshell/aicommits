import { KnownError } from "./error.js";
import { DEFAULT_MAX_OUTPUT_TOKENS } from "./constants.js";
import { normalizeLocale } from "./locales.js";

const commitTypes = [
  "plain",
  "conventional",
  "conventional+body",
  "gitmoji",
  "subject+body",
] as const;

export type CommitType = (typeof commitTypes)[number];

export const withDescription = (type: CommitType, includeDescription: boolean): CommitType => {
  if (!includeDescription) return type;
  return type === "conventional" || type === "conventional+body"
    ? "conventional+body"
    : "subject+body";
};

const { hasOwnProperty } = Object.prototype;
export const hasOwn = (object: unknown, key: PropertyKey) => hasOwnProperty.call(object, key);

const parseAssert = (name: string, condition: boolean, message: string) => {
  if (!condition) {
    throw new KnownError(`Invalid config property ${name}: ${message}`);
  }
};

const configParsers = {
  OPENAI_API_KEY(key?: string) {
    return key;
  },
  OPENAI_BASE_URL(key?: string) {
    return key;
  },
  OPENAI_MODEL(key?: string) {
    return key || "";
  },
  locale(locale?: string) {
    if (!locale) {
      return "en";
    }
    const normalized = normalizeLocale(locale);
    parseAssert(
      "locale",
      Boolean(normalized),
      "Must be a valid locale such as en, zh-CN, or pt-BR.",
    );
    return normalized;
  },
  generate(count?: string) {
    if (!count) {
      return 1;
    }
    parseAssert("generate", /^\d+$/.test(count), "Must be an integer");
    const parsed = Number(count);
    parseAssert("generate", parsed > 0, "Must be greater than 0");
    parseAssert("generate", parsed <= 5, "Must be less or equal to 5");
    return parsed;
  },
  type(type?: string) {
    if (!type) {
      return "plain";
    }
    parseAssert("type", commitTypes.includes(type as CommitType), "Invalid commit type");
    return type as CommitType;
  },
  proxy(url?: string) {
    if (!url || url.length === 0) {
      return undefined;
    }
    throw new KnownError('The "proxy" config property is deprecated and no longer supported.');
  },
  timeout(timeout?: string) {
    if (!timeout) {
      return undefined;
    }

    parseAssert("timeout", /^\d+$/.test(timeout), "Must be an integer");

    const parsed = Number(timeout);
    parseAssert("timeout", parsed >= 500, "Must be greater than 500ms");

    return parsed;
  },
  "max-length"(maxLength?: string) {
    if (!maxLength) {
      return 72;
    }
    parseAssert("max-length", /^\d+$/.test(maxLength), "Must be an integer");
    const parsed = Number(maxLength);
    parseAssert("max-length", parsed >= 20, "Must be greater than 20 characters");
    return parsed;
  },
  "max-output-tokens"(maxOutputTokens?: string) {
    if (!maxOutputTokens) {
      return DEFAULT_MAX_OUTPUT_TOKENS;
    }
    parseAssert("max-output-tokens", /^\d+$/.test(maxOutputTokens), "Must be an integer");
    const parsed = Number(maxOutputTokens);
    parseAssert("max-output-tokens", parsed >= 1, "Must be greater than 0");
    return parsed;
  },
} as const;

type ConfigKeys = keyof typeof configParsers;

type RawConfig = {
  [key in ConfigKeys]?: string;
};

export type ValidConfig = {
  [Key in ConfigKeys]: ReturnType<(typeof configParsers)[Key]>;
} & {
  OPENAI_API_KEY: string | undefined;
  OPENAI_BASE_URL: string | undefined;
  OPENAI_MODEL: string;
  model: string;
  timeout: number | undefined;
};

export { configParsers, type ConfigKeys, type RawConfig };
