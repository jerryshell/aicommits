import path from "path";
import fs from "fs/promises";
import { execa, execaNode } from "execa";
import { createFixture as createFixtureBase, type FileTree, type FsFixture } from "fs-fixture";

const aicommitsPath = path.resolve("./dist/cli.mjs");

type ExecaTestOptions = {
  cwd?: string;
  reject?: boolean;
  env?: NodeJS.ProcessEnv;
};

const createAicommits = (fixture: FsFixture) => {
  const homeEnv = {
    HOME: fixture.path, // Linux
    USERPROFILE: fixture.path, // Windows
  };

  return (args?: string[], options?: ExecaTestOptions) =>
    execaNode(aicommitsPath, args, {
      cwd: fixture.path,
      ...options,
      extendEnv: false,
      env: {
        ...homeEnv,
        ...options?.env,
      },

      // Block tsx nodeOptions
      nodeOptions: [],
    });
};

export const createGit = async (cwd: string) => {
  const git = (command: string, args?: string[], options?: ExecaTestOptions) =>
    execa("git", [command, ...(args || [])], {
      cwd,
      ...options,
    });

  await git("init", [
    // In case of different default branch name
    "--initial-branch=master",
  ]);

  await git("config", ["user.name", "name"]);
  await git("config", ["user.email", "email"]);

  return git;
};

export const createFixture = async (source?: string | FileTree) => {
  const fixture = await createFixtureBase(source);
  const aicommits = createAicommits(fixture);

  return {
    fixture,
    aicommits,
  };
};

export const files = Object.freeze({
  ".aicommits": `OPENAI_API_KEY=${process.env.OPENAI_API_KEY}`,
  "data.json": Array.from({ length: 10 }, (_, i) => `${i}. Lorem ipsum dolor sit amet`).join("\n"),
});

// Fixtures live in ./fixtures (fictional diffs, see fixtures/README.md)
export const getDiff = async (diffName: string): Promise<string> =>
  fs.readFile(new URL(`fixtures/${diffName}`, import.meta.url), "utf8");
