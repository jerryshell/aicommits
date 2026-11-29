import { styleText } from "node:util";
import { KnownError } from "./error.js";
import { isInteractive as defaultIsInteractive } from "./headless.js";

export type CommitPromptDependencies = {
  select: (options: any) => Promise<any>;
  text: (options: any) => Promise<any>;
  isCancel: (value: unknown) => boolean;
  isInteractive: () => boolean;
};

const loadPromptDependencies = async (): Promise<CommitPromptDependencies> => {
  const { select, text, isCancel } = await import("@clack/prompts");
  return { select, text, isCancel, isInteractive: defaultIsInteractive };
};

export const getCommitMessage = async (
  messages: string[],
  skipConfirm: boolean,
  copyToClipboard: boolean,
  providedDependencies?: CommitPromptDependencies,
): Promise<string | null> => {
  const { select, text, isCancel, isInteractive } =
    providedDependencies ?? (await loadPromptDependencies());

  // Single message case
  if (messages.length === 1) {
    const [message] = messages;

    if (skipConfirm) {
      if (copyToClipboard) {
        console.log(`\n\x1b[1m${message}\x1b[0m\n`);
      }
      return message;
    }

    if (!isInteractive()) {
      throw new KnownError(
        "Interactive terminal required for commit message confirmation. Use --yes flag to skip confirmation.",
      );
    }

    console.log(`\n\x1b[1m${message}\x1b[0m\n`);
    const action = await select({
      message: copyToClipboard
        ? "Copy this message to the clipboard?"
        : "Commit with this message?",
      options: [
        { label: copyToClipboard ? "Copy" : "Commit", value: "yes" },
        { label: "Edit", value: "edit" },
        { label: "Cancel", value: "no" },
      ],
    });

    if (isCancel(action) || action === "no") {
      return null;
    }
    if (action === "yes") {
      return message;
    }

    const edited = await text({
      message: "Edit commit message:",
      initialValue: message,
      validate: (value: string | undefined) =>
        value?.trim() ? undefined : "Commit message cannot be empty",
    });

    return isCancel(edited) ? null : edited;
  }

  // Multiple messages case
  if (skipConfirm) {
    if (copyToClipboard) {
      console.log(`\n\x1b[1m${messages[0]}\x1b[0m\n`);
    }
    return messages[0];
  }

  if (!isInteractive()) {
    throw new KnownError(
      "Interactive terminal required for commit message selection. Use --yes flag to skip selection and use the first message.",
    );
  }

  const selected = await select({
    message: `${copyToClipboard ? "Select a message to copy" : "Select a commit message"}: ${styleText("dim", "(Ctrl+c to exit)")}`,
    options: messages.map((value) => ({ label: value, value })),
  });

  return isCancel(selected) ? null : (selected as string);
};
