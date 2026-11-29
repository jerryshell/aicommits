import { styleText } from "node:util";
import pkg from "../../package.json";
const { version } = pkg;

export class KnownError extends Error {}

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
