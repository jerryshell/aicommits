import { styleText } from "node:util";
import { execa } from "execa";
import { copyToClipboard as copyMessage } from "../utils/clipboard.js";
import { intro, outro, spinner } from "@clack/prompts";
import { assertGitRepo, getStagedDiff, getDetectedMessage } from "../utils/git.js";
import { getConfig, getGenerateParams } from "../utils/config-runtime.js";
import { withDescription } from "../utils/config-types.js";
import { generateMessages } from "../utils/openai.js";
import { KnownError, handleCommandError } from "../utils/error.js";

import { getCommitMessage } from "../utils/commit-helpers.js";
import { isHeadless } from "../utils/headless.js";
import { MAX_DIFF_LENGTH } from "../utils/constants.js";
import { summarizeDiff } from "../utils/diff-summary.js";

// Condense huge diffs to a per-file skeleton before the model call.
const prepareDiff = (diff: string) => (diff.length > MAX_DIFF_LENGTH ? summarizeDiff(diff) : diff);

export default async (
  generate: number | undefined,
  excludeFiles: string[],
  stageAll: boolean,
  commitType: string | undefined,
  skipConfirm: boolean,
  copyToClipboard: boolean,
  noVerify: boolean,
  includeDescription: boolean,
  customPrompt: string | undefined,
  rawArgv: string[],
) =>
  (async () => {
    const headless = isHeadless();

    if (!headless) {
      intro(styleText(["bgCyan", "black"], " aicommits "));
    }

    await assertGitRepo();

    if (stageAll) {
      await execa("git", ["add", "--update"]);
    }

    const staged = await getStagedDiff(excludeFiles);

    if (!staged) {
      throw new KnownError(
        "No staged changes found. Stage your changes manually, or automatically stage all changes with the `--all` flag.",
      );
    }

    if (!headless) {
      const detectingFiles = spinner();
      if (staged.files.length <= 10) {
        detectingFiles.start("Detecting staged files");
        detectingFiles.stop(
          `📁 ${getDetectedMessage(staged.files)}:\n${staged.files
            .map((file) => `     ${file}`)
            .join("\n")}`,
        );
      } else {
        detectingFiles.start("Detecting staged files");
        detectingFiles.stop(`📁 ${getDetectedMessage(staged.files)}`);
      }
    }

    const config = await getConfig({
      generate: generate?.toString(),
      type: commitType?.toString(),
    });
    config.type = withDescription(config.type, includeDescription);

    const params = getGenerateParams(config);
    if (!params) {
      if (!headless) {
        console.log("Welcome to aicommits! Let's set up your AI provider.");
        console.log("Run `aicommits setup` to configure your provider.");
        outro("Setup required. Please run: aicommits setup");
        return;
      } else {
        throw new KnownError(
          "No configuration found. Run `aicommits setup` in an interactive terminal, or set environment variables (OPENAI_API_KEY, etc.)",
        );
      }
    }

    const { model, baseUrl, apiKey, timeout } = params;
    config.model = model;

    const diffToUse = prepareDiff(staged.diff);

    const attemptGeneration = async (): Promise<string[]> => {
      const s = headless ? null : spinner();
      if (s) {
        s.start(
          `🔍 Analyzing changes in ${staged.files.length} file${
            staged.files.length === 1 ? "" : "s"
          }`,
        );
      }
      const startTime = Date.now();
      try {
        return await generateMessages(config, {
          model: config.model!,
          baseUrl,
          apiKey,
          diff: diffToUse,
          timeout,
          customPrompt,
        });
      } finally {
        if (s) {
          const duration = Date.now() - startTime;
          s.stop(`✅ Changes analyzed in ${(duration / 1000).toFixed(1)}s`);
        }
      }
    };

    const messages = await attemptGeneration();

    if (messages.length === 0) {
      throw new KnownError("No commit messages were generated. Try again.");
    }

    // Headless mode: output to stdout and exit
    if (headless) {
      const message = messages[0];
      console.log(message);
      return;
    }

    // Interactive mode: handle commit message selection and confirmation
    const message = await getCommitMessage(messages, skipConfirm, copyToClipboard);
    if (!message) {
      outro("Commit cancelled");
      return;
    }

    // Handle clipboard mode (early return)
    if (copyToClipboard) {
      const success = await copyMessage(message);
      if (success) {
        outro(`${styleText("green", "✔")} Message copied to clipboard`);
      } else {
        outro(`${styleText("red", "✘")} Could not copy message to clipboard`);
      }
      return;
    }

    // Commit the message with timeout (use multiple -m for multi-line messages)
    try {
      const commitArgs = message.includes("\n\n")
        ? ["-m", message.split(/\n\n/)[0], "-m", message.slice(message.indexOf("\n\n") + 2)]
        : ["-m", message];
      if (noVerify) {
        commitArgs.push("--no-verify");
      }
      await execa("git", ["commit", ...commitArgs, ...rawArgv], {
        stdio: "inherit",
        cleanup: true,
        timeout: 10000,
      });
      outro(`${styleText("green", "✔")} Successfully committed!`);
    } catch (error: any) {
      if (error.timedOut) {
        const success = await copyMessage(message);
        if (success) {
          outro(
            `${styleText("yellow", "⚠")} Commit timed out after 10 seconds. Message copied to clipboard.`,
          );
        } else {
          outro(
            `${styleText("yellow", "⚠")} Commit timed out after 10 seconds. Could not copy to clipboard.`,
          );
        }
        return;
      }
      if (error.exitCode !== undefined) {
        outro(`${styleText("red", "✘")} Commit failed. This may be due to pre-commit hooks.`);
        console.error(
          `  ${styleText("dim", "Use")} --no-verify ${styleText("dim", "to bypass pre-commit hooks")}`,
        );
        process.exit(1);
      }
      throw error;
    }
  })().catch(handleCommandError);
