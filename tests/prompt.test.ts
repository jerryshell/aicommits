import { describe, test, expect } from "bun:test";
import {
  describeCommitLocale,
  generatePrompt,
  generateDescriptionPrompt,
  languageRule,
} from "../src/utils/prompt.js";

describe("locale language rule", () => {
  test("maps locale codes to language names", () => {
    expect(describeCommitLocale("zh")).toBe("Chinese (locale code: zh)");
    expect(describeCommitLocale("pt_BR")).toBe("Portuguese (locale code: pt_BR)");
    expect(describeCommitLocale("xx")).toBe("locale code xx");
  });

  test("languageRule is imperative and keeps conventional prefixes/gitmoji in ASCII", () => {
    const rule = languageRule("zh");
    expect(rule).toContain("Chinese (locale code: zh)");
    expect(rule).toContain("MUST be written entirely in Chinese (locale code: zh)");
    expect(rule).toContain("Do not write the subject or body in any other language");
    expect(rule).toContain("keep that prefix/emoji in ASCII");
  });

  test("English locale does not ask to translate prefixes", () => {
    const rule = languageRule("en-US");
    expect(rule).toContain("English");
    expect(rule).not.toContain("ASCII");
  });

  test("generatePrompt uses the hard rule and drops the contradictory wording", () => {
    const prompt = generatePrompt("zh", 72, "plain");
    expect(prompt).toContain("Chinese (locale code: zh)");
    expect(prompt).not.toContain("Exclude anything unnecessary such as translation");
  });

  test("generateDescriptionPrompt uses the hard rule", () => {
    const prompt = generateDescriptionPrompt("ja", 72);
    expect(prompt).toContain("Japanese (locale code: ja)");
  });

  test("conventional prompt prefers fix for corrected behavior", () => {
    const prompt = generatePrompt("en", 72, "conventional");
    expect(prompt).toContain("Use fix for corrected behavior");
    expect(prompt).toContain("Never mark a commit as breaking");
  });

  test("plain prompt omits the conventional type policy", () => {
    const prompt = generatePrompt("en", 72, "plain");
    expect(prompt).not.toContain("Use fix for corrected behavior");
  });
});
