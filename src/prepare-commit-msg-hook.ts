import fs from "fs/promises";
import { styleText } from "node:util";
import { intro, outro, spinner } from "@clack/prompts";
import { getStagedDiff } from "./utils/git.js";
import { getConfig, getGenerateParams } from "./utils/config-runtime.js";
import { generateMessages } from "./utils/openai.js";
import { summarizeDiff } from "./utils/diff-summary.js";
import { MAX_DIFF_LENGTH } from "./utils/constants.js";
import { KnownError, handleCommandError } from "./utils/error.js";
import { isHeadless } from "./utils/headless.js";

const [messageFilePath, commitSource] = process.argv.slice(2);

export default () =>
  (async () => {
    if (!messageFilePath) {
      throw new KnownError(
        'Commit message file path is missing. This file should be called from the "prepare-commit-msg" git hook',
      );
    }

    // If a commit message is passed in, ignore
    if (commitSource) {
      return;
    }

    // The diff is empty when every staged file is excluded.
    const staged = await getStagedDiff();
    if (!staged) {
      return;
    }

    const headless = isHeadless();
    if (!headless) {
      intro(styleText(["bgCyan", "black"], " aicommits "));
    }

    const config = await getConfig({});

    const params = getGenerateParams(config);
    if (!params) {
      throw new KnownError("Invalid provider configuration. Run `aicommits setup` to reconfigure.");
    }

    const { model, baseUrl, apiKey, timeout } = params;

    const s = headless ? null : spinner();
    s?.start("The AI is analyzing your changes");
    let messages: string[];
    const diffToUse =
      staged.diff.length > MAX_DIFF_LENGTH ? summarizeDiff(staged.diff) : staged.diff;
    try {
      messages = await generateMessages(config, {
        model,
        baseUrl,
        apiKey,
        diff: diffToUse,
        timeout,
      });
    } finally {
      s?.stop("Changes analyzed");
    }

    /**
     * When `--no-edit` is passed in, the base commit message is empty,
     * and comments passed with # are ignored.
     *
     * `--no-edit` is not visible in argv, so the base message content is the only signal.
     */
    const baseMessage = await fs.readFile(messageFilePath, "utf8");
    const supportsComments = baseMessage !== "";
    const hasMultipleMessages = messages.length > 1;

    let instructions = "";

    if (supportsComments) {
      instructions = `# 🤖 AI generated commit${hasMultipleMessages ? "s" : ""}\n`;
    }

    if (hasMultipleMessages) {
      if (supportsComments) {
        instructions += "# Select one of the following messages by uncommenting:\n";
      }
      instructions += `\n${messages.map((message) => `# ${message}`).join("\n")}`;
    } else {
      if (supportsComments) {
        instructions += "# Edit the message below and commit:\n";
      }
      instructions += `\n${messages[0]}\n`;
    }

    const currentContent = await fs.readFile(messageFilePath, "utf8");
    const newContent = instructions + "\n" + currentContent;
    await fs.writeFile(messageFilePath, newContent);

    if (!headless) {
      outro(`${styleText("green", "✔")} Saved commit message!`);
    }
  })().catch(handleCommandError);
