# @jerryshell/aicommits

AI-powered git commit messages. Fork of [nutlope/aicommits](https://github.com/nutlope/aicommits).

Requires Node.js 22 or later.

## Install

```bash
npm add -g @jerryshell/aicommits
```

## Quick start

```bash
aicommits setup
git add <files>
aicommits
```

`aic` is the short alias. `setup` lists the provider presets, fetches models when the endpoint supports it, asks for the commit language, and writes the endpoint, key when needed, model, and locale to `~/.aicommits`. Ollama and LM Studio need no key.

## What this fork changes

| Area         | This fork                                                                                                                                                                          | Upstream v5                                                             |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Generation   | Structured-output calls with Zod validation.                                                                                                                                       | Agent loop with file inspection and tool calls.                         |
| Large diffs  | Condensed into a per-file skeleton before the call.                                                                                                                                | Chunked diffs with agent inspection.                                    |
| Providers    | URL-based presets: Command Code, OpenAI, Anthropic, Together AI, Groq, xAI, OpenRouter, Ollama, LM Studio, Custom.                                                                 | Provider config plus Claude Code, Codex, and OpenCode Go subscriptions. |
| Command Code | Claude models use Anthropic Messages. Other models use chat completions with `json_schema`. Requests omit `reasoning_effort`, and `CMD_ZDR=1` adds the zero-data-retention header. | Not included.                                                           |
| Setup        | Asks for the commit language. New installs preselect the system language.                                                                                                          | Language set through config.                                            |
| Tooling      | Bun, oxlint, oxfmt, Fallow.                                                                                                                                                        | pnpm, pkgroll, manten, semantic-release.                                |

This fork does not include upstream's subscription providers, automatic updater, or VS Code extension.

## Commands

| Command            | Purpose                                               |
| ------------------ | ----------------------------------------------------- |
| `aicommits`        | Generate a message from staged changes.               |
| `aicommits setup`  | Choose a provider, endpoint, key, model, and format.  |
| `aicommits model`  | Change the model.                                     |
| `aicommits pr`     | Generate a pull request title and body from the diff. |
| `aicommits config` | Read or write config values.                          |
| `aicommits hook`   | Install or remove the Git hook.                       |
| `aicommits update` | Update the global install.                            |

## Flags

| Flag                    | Purpose                                                                     |
| ----------------------- | --------------------------------------------------------------------------- |
| `-g, --generate <n>`    | Number of messages to generate.                                             |
| `-t, --type <format>`   | `plain`, `conventional`, `conventional+body`, `gitmoji`, or `subject+body`. |
| `--description`         | Add a body to plain or conventional messages.                               |
| `-a, --all`             | Stage tracked changes.                                                      |
| `-y, --yes`             | Skip confirmation.                                                          |
| `-c, --clipboard`       | Copy the result instead of committing.                                      |
| `-n, --no-verify`       | Bypass pre-commit hooks.                                                    |
| `-p, --prompt <text>`   | Add instructions for the model.                                             |
| `-x, --exclude <files>` | Exclude files from the diff.                                                |
| `-v, --version`         | Print the version.                                                          |

Unknown flags pass to `git commit`.

## Configuration

`aicommits config` prints configured values. `aicommits config set key=value` writes them to `~/.aicommits`.

Keys: `OPENAI_BASE_URL`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `type`, `locale`, `max-length`, `max-output-tokens`, `timeout`.

`locale` accepts a language code such as `en`, `zh-CN`, or `pt-BR`.

The base URL selects the provider preset. There is no separate provider key.

## Providers

`aicommits setup` offers presets for Command Code, OpenAI, Anthropic, Together AI, Groq, xAI, OpenRouter, Ollama, LM Studio, and Custom. Preset definitions live in `src/utils/providers.ts`.

Command Code routes Claude models to Anthropic Messages. Other models use chat completions with `response_format: json_schema`. Requests omit `reasoning_effort`, and `CMD_ZDR=1` adds the zero-data-retention header.

## Local install

To run this repository as a global CLI:

```bash
git clone https://github.com/jerryshell/aicommits.git
cd aicommits
bun install
bun run build
bun link
```

`bun link` exposes `aicommits` and `aic` from the clone.

## Development

```bash
bun run verify
```

`verify` runs format check, lint, type check, and tests. Integration tests skip when their API key is missing. `bun run build` writes `dist/cli.mjs`.

## License

MIT
