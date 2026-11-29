import { styleText } from "node:util";
import pkg from "../../package.json";
const { version } = pkg;

export class KnownError extends Error {}

type ErrorWithCause = Error & { cause?: unknown };

export const toKnownError = (message: string, cause?: unknown): KnownError => {
  const error = new KnownError(message);
  if (cause !== undefined) {
    (error as ErrorWithCause).cause = cause;
  }
  return error;
};

const getErrorChain = (error: unknown): unknown[] => {
  const chain: unknown[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current; depth += 1) {
    chain.push(current);
    if (typeof current !== "object") break;
    current = (current as ErrorWithCause).cause;
  }
  return chain;
};

const collectErrorText = (error: unknown): string => {
  const messages: string[] = [];
  for (const current of getErrorChain(error)) {
    if (current instanceof Error) messages.push(current.message.toLowerCase());
    if (typeof current !== "object" || current === null) continue;
    const record = current as Record<string, unknown>;
    for (const key of ["responseBody", "data"]) {
      if (typeof record[key] === "string") {
        messages.push((record[key] as string).toLowerCase());
      }
    }
  }
  return messages.join(" ");
};

export const isModelUnavailableError = (error: unknown): boolean => {
  for (const current of getErrorChain(error)) {
    if (typeof current !== "object" || current === null) continue;
    const record = current as Record<string, unknown>;
    if (record.status === 404 || record.statusCode === 404) return true;
  }

  const message = collectErrorText(error);
  return (
    message.includes("unable to access") ||
    (message.includes("model") &&
      (message.includes("not found") ||
        message.includes("does not exist") ||
        message.includes("deprecated") ||
        message.includes("unavailable") ||
        message.includes("not supported") ||
        message.includes("unsupported model")))
  );
};

export const isToolUnsupportedError = (error: unknown): boolean => {
  const message = collectErrorText(error);
  const namesToolParameter =
    message.includes("'tools'") ||
    message.includes('"tools"') ||
    message.includes("tool_choice") ||
    message.includes("tool choice");
  const rejectsToolCalling =
    message.includes("does not support tools") ||
    message.includes("doesn't support tools") ||
    message.includes("tools are not supported") ||
    message.includes("tool calling is not supported") ||
    message.includes("does not support tool calling") ||
    message.includes("function calling is not supported") ||
    message.includes("does not support function calling");
  const rejectsToolParameter =
    namesToolParameter &&
    (message.includes("unsupported parameter") ||
      message.includes("invalid parameter") ||
      message.includes("unknown parameter") ||
      message.includes("not supported"));

  return rejectsToolCalling || rejectsToolParameter;
};

export const isInvalidJsonResponseError = (error: unknown): boolean => {
  const message = collectErrorText(error);
  return (
    message.includes("invalid json response") ||
    message.includes("no object generated") ||
    message.includes("could not parse response")
  );
};

const indent = "    ";

export const handleCliError = (error: unknown) => {
  if (error instanceof Error && !(error instanceof KnownError)) {
    if (error.stack) {
      console.error(styleText("dim", error.stack.split("\n").slice(1).join("\n")));
    }
    console.error(`\n${indent}${styleText("dim", `aicommits v${version}`)}`);
    console.error(`\n${indent}Please open a Bug report with the information above:`);
    console.error(`${indent}https://github.com/jerryshell/aicommits/issues/new/choose`);
  }
};

export const handleCommandError = (error: unknown) => {
  process.stderr.write(`${styleText("red", "✖")} ${(error as Error).message}\n`);
  handleCliError(error);
  process.exit(1);
};
