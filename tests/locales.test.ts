import { describe, expect, test } from "bun:test";
import {
  detectSystemLocale,
  describeLocale,
  isValidLocale,
  localeOptions,
  normalizeLocale,
  SUPPORTED_LOCALES,
} from "../src/utils/locales.js";

describe("locale handling", () => {
  test("normalizes underscores, case, and encoding suffixes", () => {
    expect(normalizeLocale("zh_CN.UTF-8")).toBe("zh-CN");
    expect(normalizeLocale("pt_br")).toBe("pt-BR");
    expect(normalizeLocale("en_US@euro")).toBe("en-US");
    expect(normalizeLocale("sr-Latn-RS")).toBe("sr-Latn-RS");
    expect(normalizeLocale("es-419")).toBe("es-419");
  });

  test("rejects invalid locale codes", () => {
    expect(normalizeLocale("C")).toBe("");
    expect(normalizeLocale("POSIX")).toBe("");
    expect(normalizeLocale("en_US.UTF-8")).toBe("en-US");
    expect(normalizeLocale("!!!")).toBe("");
    expect(isValidLocale("not a locale")).toBe(false);
  });

  test("describes supported and regional locales", () => {
    expect(describeLocale("zh-CN")).toBe("Chinese (locale code: zh-CN)");
    expect(describeLocale("zh_TW")).toBe("Traditional Chinese (locale code: zh-TW)");
    expect(describeLocale("zh-HK")).toBe("Traditional Chinese (locale code: zh-HK)");
    expect(describeLocale("pt_BR")).toBe("Portuguese (locale code: pt-BR)");
    expect(describeLocale("xx")).toBe("locale code xx");
  });

  test("lists every supported locale with a native label", () => {
    const options = localeOptions();
    expect(options).toHaveLength(SUPPORTED_LOCALES.length);
    expect(options[0]).toEqual({ value: "en", label: "English", hint: "en" });
    expect(options.some((option) => option.value === "zh-CN")).toBe(true);
  });

  test("detects a valid system locale", () => {
    expect(isValidLocale(detectSystemLocale())).toBe(true);
  });
});
