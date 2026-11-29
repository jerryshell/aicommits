import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { getCommitMessage, type CommitPromptDependencies } from "../src/utils/commit-helpers.js";
import { KnownError } from "../src/utils/error.js";

const cancel = Symbol("cancel");
const originalLog = console.log;

beforeAll(() => {
  console.log = () => {};
});

afterAll(() => {
  console.log = originalLog;
});

const createPrompts = (answers: unknown[], interactive = true) => {
  const selectCalls: unknown[] = [];
  const textCalls: unknown[] = [];
  const queue = [...answers];

  const dependencies: CommitPromptDependencies = {
    isInteractive: () => interactive,
    isCancel: (value) => value === cancel,
    select: async (options) => {
      selectCalls.push(options);
      return queue.shift();
    },
    text: async (options) => {
      textCalls.push(options);
      return queue.shift();
    },
  };

  return { dependencies, selectCalls, textCalls };
};

describe("commit message confirmation", () => {
  test("accepts a generated message", async () => {
    const prompts = createPrompts(["yes"]);

    const result = await getCommitMessage(
      ["fix: preserve the generated message"],
      false,
      false,
      prompts.dependencies,
    );

    expect(result).toBe("fix: preserve the generated message");
    expect(prompts.selectCalls).toHaveLength(1);
    expect(prompts.textCalls).toHaveLength(0);
  });

  test("edits the whole message inline", async () => {
    const prompts = createPrompts(["edit", "fix: use the edited message"]);

    const result = await getCommitMessage(
      ["fix: use the generated message\n\nKeep this explanation intact."],
      false,
      false,
      prompts.dependencies,
    );

    expect(result).toBe("fix: use the edited message");
    expect(prompts.textCalls).toHaveLength(1);
  });

  test("cancels when No is selected", async () => {
    const prompts = createPrompts(["no"]);

    const result = await getCommitMessage(
      ["fix: cancel this commit"],
      false,
      false,
      prompts.dependencies,
    );

    expect(result).toBeNull();
  });

  test("selects among generated messages", async () => {
    const prompts = createPrompts(["fix: use the second message"]);

    const result = await getCommitMessage(
      ["fix: use the first message", "fix: use the second message"],
      false,
      false,
      prompts.dependencies,
    );

    expect(result).toBe("fix: use the second message");
    expect(prompts.selectCalls).toHaveLength(1);
  });

  test("returns the first message with --yes", async () => {
    const prompts = createPrompts([]);

    const result = await getCommitMessage(
      ["fix: first message", "fix: second message"],
      true,
      false,
      prompts.dependencies,
    );

    expect(result).toBe("fix: first message");
    expect(prompts.selectCalls).toHaveLength(0);
  });

  test("requires an interactive terminal without --yes", async () => {
    const prompts = createPrompts([], false);

    await expect(
      getCommitMessage(["fix: message"], false, false, prompts.dependencies),
    ).rejects.toBeInstanceOf(KnownError);
  });
});
