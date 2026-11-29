import { command } from "cleye";
import { select, text, outro, isCancel, password } from "@clack/prompts";
import { getConfig, setConfigs } from "../utils/config-runtime.js";
import { KnownError, handleCommandError } from "../utils/error.js";
import { isInteractive } from "../utils/headless.js";
import {
  DEFAULT_OPENAI_BASE_URL,
  getProviderPreset,
  providerPresets,
  resolveProvider,
} from "../utils/providers.js";
import { detectSystemLocale, localeOptions, normalizeLocale } from "../utils/locales.js";

export default command(
  {
    name: "setup",
    description: "Configure your AI provider and settings",
    help: {
      description: "Configure your AI provider and settings",
    },
  },
  (_argv) => {
    (async () => {
      if (!isInteractive()) {
        throw new KnownError(
          "Interactive terminal required for setup. Run `aicommits setup` in a terminal.",
        );
      }

      const config = await getConfig();
      const hadProviderConfig = Boolean(config.OPENAI_BASE_URL || config.OPENAI_API_KEY);

      // 1. Provider preset. Supplies defaults and model-list behavior;
      // generation still resolves the wire protocol from the base URL.
      const currentPreset = resolveProvider(config.OPENAI_BASE_URL || DEFAULT_OPENAI_BASE_URL);
      const providerChoice = await select({
        message: "Choose your AI provider:",
        options: providerPresets().map((preset) => ({
          value: preset.id,
          label: preset.label,
          hint: preset.hint,
        })),
        initialValue: currentPreset.id,
      });
      if (isCancel(providerChoice)) {
        outro("Setup cancelled");
        return;
      }
      const preset = getProviderPreset(providerChoice as string) ?? currentPreset;

      // 2. API endpoint. The base URL selects the provider preset.
      const customCurrentUrl =
        currentPreset.id === "custom" && config.OPENAI_BASE_URL
          ? config.OPENAI_BASE_URL
          : undefined;
      const initialBaseUrl = preset.id === "custom" ? customCurrentUrl || "" : preset.baseUrl;

      const baseUrlInput = await text({
        message:
          preset.id === "commandcode"
            ? "Enter your Command Code API endpoint:"
            : preset.id === "custom"
              ? "Enter your OpenAI-compatible API endpoint:"
              : `Enter your ${preset.label} API endpoint:`,
        placeholder: initialBaseUrl || "https://api.example.com/v1",
        initialValue: initialBaseUrl,
        validate: (value) => {
          if (!value) return "Endpoint is required";
          if (!URL.canParse(value)) return "Invalid URL format";
          return;
        },
      });
      if (isCancel(baseUrlInput)) {
        outro("Setup cancelled");
        return;
      }
      const baseUrl = baseUrlInput as string;

      // 3. API key (optional for local endpoints, kept if left empty)
      const apiKeyInput = await password({
        message: config.OPENAI_API_KEY
          ? `Enter your API key (leave empty to keep current: ${config.OPENAI_API_KEY.substring(0, 4)}****):`
          : preset.id === "commandcode"
            ? "Enter your Command Code API key (create one at https://commandcode.ai/studio):"
            : preset.requiresApiKey
              ? `Enter your ${preset.label} API key:`
              : "Enter your API key (optional for local endpoints):",
        validate: (value) => {
          if (!value && !config.OPENAI_API_KEY && preset.requiresApiKey) {
            return "API key is required for this endpoint";
          }
          return;
        },
      });
      if (isCancel(apiKeyInput)) {
        outro("Setup cancelled");
        return;
      }

      config.OPENAI_BASE_URL = baseUrl;
      if (apiKeyInput) {
        config.OPENAI_API_KEY = apiKeyInput as string;
      }

      // 4. Select model interactively
      const { selectModel } = await import("../models.js");
      const selectedModel = await selectModel(
        baseUrl,
        config.OPENAI_API_KEY || "",
        config.OPENAI_MODEL,
      );

      if (selectedModel) {
        config.OPENAI_MODEL = selectedModel;
        console.log(`Model selected: ${selectedModel}`);
      } else {
        outro("Model selection cancelled.");
        return;
      }

      // 5. Commit message language
      const configuredLocale = normalizeLocale(config.locale) || "en";
      const currentLocale =
        configuredLocale !== "en" || hadProviderConfig ? configuredLocale : detectSystemLocale();
      const languageChoices = localeOptions();
      if (!languageChoices.some((choice) => choice.value === currentLocale)) {
        languageChoices.unshift({ value: currentLocale, label: currentLocale, hint: "current" });
      }
      languageChoices.push({ value: "other", label: "Other (enter a locale code)", hint: "" });

      const localeChoice = await select({
        message: "Choose commit message language:",
        options: languageChoices,
        initialValue: currentLocale,
      });
      if (isCancel(localeChoice)) {
        outro("Setup cancelled");
        return;
      }

      if (localeChoice === "other") {
        const localeInput = await text({
          message: "Enter a locale code:",
          placeholder: "zh-CN, pt-BR, ja",
          validate: (value) => {
            if (!value) return "Locale code is required";
            return normalizeLocale(value) ? undefined : "Invalid locale code";
          },
        });
        if (isCancel(localeInput)) {
          outro("Setup cancelled");
          return;
        }
        config.locale = normalizeLocale(localeInput as string);
      } else {
        config.locale = localeChoice as string;
      }

      // 6. Commit message format
      const typeChoice = await select({
        message: "Choose commit message format:",
        options: [
          { value: "plain", label: "Plain - Simple format without structure" },
          { value: "conventional", label: "Conventional - Standard conventional commits" },
          {
            value: "conventional+body",
            label: "Conventional + body - Conventional commit subject and body",
          },
          { value: "gitmoji", label: "Gitmoji - Using emojis for commit types" },
          { value: "subject+body", label: "Subject + body - Git-style subject line and body" },
        ],
        initialValue: config.type,
      });

      if (isCancel(typeChoice)) {
        outro("Setup cancelled");
        return;
      }
      (config as any).type = typeChoice as string;

      // Save all config at once
      const finalUpdates = Object.entries(config).filter(
        ([k, v]) => k !== "model" && v !== undefined && v !== "" && typeof v === "string",
      ) as [string, string][];
      await setConfigs(finalUpdates);

      outro(`✅ Setup complete! You're now using ${baseUrl}.`);
    })().catch(handleCommandError);
  },
);
