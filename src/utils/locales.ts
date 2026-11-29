type SupportedLocale = {
  code: string;
  /** English name used in prompts. */
  name: string;
  /** Native label shown in setup. */
  label: string;
};

export const SUPPORTED_LOCALES: SupportedLocale[] = [
  { code: "en", name: "English", label: "English" },
  { code: "zh-CN", name: "Chinese", label: "简体中文" },
  { code: "zh-TW", name: "Traditional Chinese", label: "繁體中文" },
  { code: "ja", name: "Japanese", label: "日本語" },
  { code: "ko", name: "Korean", label: "한국어" },
  { code: "de", name: "German", label: "Deutsch" },
  { code: "fr", name: "French", label: "Français" },
  { code: "es", name: "Spanish", label: "Español" },
  { code: "pt", name: "Portuguese", label: "Português" },
  { code: "it", name: "Italian", label: "Italiano" },
  { code: "nl", name: "Dutch", label: "Nederlands" },
  { code: "pl", name: "Polish", label: "Polski" },
  { code: "ru", name: "Russian", label: "Русский" },
  { code: "sv", name: "Swedish", label: "Svenska" },
  { code: "tr", name: "Turkish", label: "Türkçe" },
  { code: "cs", name: "Czech", label: "Čeština" },
  { code: "sk", name: "Slovak", label: "Slovenčina" },
  { code: "uk", name: "Ukrainian", label: "Українська" },
];

const LANGUAGE_PATTERN = /^[a-z]{2,3}$/i;
const SUBTAG_PATTERN = /^[a-z0-9]{2,8}$/i;

const normalizeSubtag = (tag: string, index: number): string => {
  const lower = tag.toLowerCase();
  if (index === 0 && lower.length === 4) {
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }
  if (lower.length === 2 || /^\d{3}$/.test(lower)) {
    return lower.toUpperCase();
  }
  return lower;
};

// Accept config values and environment forms such as zh_CN.UTF-8.
export const normalizeLocale = (input: string): string => {
  const cleaned = input
    .trim()
    .replace(/[.@].*$/, "")
    .replace(/_/g, "-");
  if (!cleaned) return "";

  const [language, ...subtags] = cleaned.split("-").filter(Boolean);
  if (!language || !LANGUAGE_PATTERN.test(language)) return "";
  if (subtags.some((tag) => !SUBTAG_PATTERN.test(tag))) return "";

  return [language.toLowerCase(), ...subtags.map((tag, index) => normalizeSubtag(tag, index))].join(
    "-",
  );
};

export const isValidLocale = (input: string): boolean => normalizeLocale(input) !== "";

export const isEnglishLocale = (input: string): boolean => {
  const code = normalizeLocale(input);
  return code === "en" || code.startsWith("en-");
};

const supportedCodeFor = (code: string): string => {
  const exact = SUPPORTED_LOCALES.find(
    (locale) => locale.code.toLowerCase() === code.toLowerCase(),
  );
  if (exact) return exact.code;

  const primary = code.split("-")[0]?.toLowerCase() ?? "";
  if (primary === "zh") {
    return /-(tw|hk|mo)\b|hant/i.test(code) ? "zh-TW" : "zh-CN";
  }

  const match = SUPPORTED_LOCALES.find(
    (locale) => locale.code.split("-")[0]?.toLowerCase() === primary,
  );
  return match?.code ?? "";
};

export const describeLocale = (input: string): string => {
  const code = normalizeLocale(input) || input.trim();
  if (!code) return `locale code ${input}`;

  const exact = SUPPORTED_LOCALES.find(
    (locale) => locale.code.toLowerCase() === code.toLowerCase(),
  );
  if (exact) return `${exact.name} (locale code: ${exact.code})`;

  const primary = code.split("-")[0]?.toLowerCase() ?? "";
  if (primary === "zh") {
    return /-(tw|hk|mo)\b|hant/i.test(code)
      ? `Traditional Chinese (locale code: ${code})`
      : `Chinese (locale code: ${code})`;
  }

  const match = SUPPORTED_LOCALES.find(
    (locale) => locale.code.split("-")[0]?.toLowerCase() === primary,
  );
  return match ? `${match.name} (locale code: ${code})` : `locale code ${code}`;
};

export const localeOptions = () =>
  SUPPORTED_LOCALES.map(({ code, label }) => ({ value: code, label, hint: code }));

export const detectSystemLocale = (): string => {
  const candidates = [
    (() => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().locale;
      } catch {
        return "";
      }
    })(),
    process.env.LC_ALL,
    process.env.LC_MESSAGES,
    process.env.LANG,
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    const normalized = normalizeLocale(candidate);
    if (!normalized) continue;
    const supported = supportedCodeFor(normalized);
    if (supported) return supported;
  }

  return "en";
};
