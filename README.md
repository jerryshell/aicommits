# @jerryshell/aicommits

AI-powered git commit message generator. Fork of [nutlope/aicommits](https://github.com/nutlope/aicommits).

## Features and changes

- **Structured output**: Uses Zod schemas + `Output.object()` to enforce JSON responses, eliminating parsing fragility from free-text LLM output.
- **Bounded output**: `max-output-tokens` (default 2048) leaves room for reasoning models to finish instead of relying on provider defaults; override it with `aicommits config set max-output-tokens=4096`.
- **Reasoning disabled where supported**: Providers that accept it receive `reasoning_effort: "none"`, skipping thinking tokens; Command Code omits the field because its models reject unsupported values.
- **Large-diff summarization**: Diffs over 30 KB are condensed locally into a per-file skeleton (stat + key declarations) instead of sending truncated raw diff text, cutting tokens ~10× on big commits. Small diffs are sent verbatim.
- **Interactive editing**: After generation, use the arrow keys to choose `Yes`, `Edit`, or `No`; `Edit` lets you revise the message before committing.
- **Bun for dev, Node for prod**: Dev tooling uses Bun (faster builds, oxfmt, oxlint). Production binary targets Node.

## Install

```bash
npm add -g @jerryshell/aicommits
```

## Quick start

```bash
aicommits setup   # configure your API endpoint and key, pick a model
aicommits         # generate a commit message from staged changes
# tip: `aic` works too (same thing, shorter)
```

## Development

```bash
git clone https://github.com/jerryshell/aicommits.git
cd aicommits
bun install
bun run build
bun link
bun run verify   # format check, lint, typecheck, and tests
```

## Commands

| Command            | Description                                 |
| ------------------ | ------------------------------------------- |
| `aicommits`        | Generate commit message from staged changes |
| `aicommits setup`  | Configure API endpoint and key              |
| `aicommits model`  | Select or change AI model                   |
| `aicommits pr`     | Generate PR from branch diff                |
| `aicommits config` | View/edit config                            |
| `aicommits hook`   | Install git hooks                           |

## Flags

| Flag                    | Description                                                                     |
| ----------------------- | ------------------------------------------------------------------------------- |
| `-g, --generate <n>`    | Number of messages to generate                                                  |
| `-t, --type <format>`   | Format: `plain`, `conventional`, `conventional+body`, `gitmoji`, `subject+body` |
| `-a, --all`             | Auto-stage all tracked changes                                                  |
| `-y, --yes`             | Skip confirmation                                                               |
| `-c, --clipboard`       | Copy message to clipboard instead of committing                                 |
| `-n, --no-verify`       | Bypass pre-commit hooks                                                         |
| `--description`         | Include a generated commit body (plain/conventional gain a body)                |
| `-p, --prompt <text>`   | Custom prompt for the LLM                                                       |
| `-x, --exclude <files>` | Files to exclude from AI analysis                                               |

## Providers

Any OpenAI-compatible endpoint works. `aicommits setup` offers presets for **Command Code**, **OpenAI**, **Anthropic**, **Together AI**, **Groq**, **xAI**, **OpenRouter**, **Ollama**, and **LM Studio**, then prefills the endpoint, model list, and request timeout. Ollama and LM Studio need no API key. Pick **Custom** to use any other OpenAI-compatible endpoint (vLLM, a proxy, etc.).

Hosted providers default to a 10-second request timeout; Command Code, Together AI, and local models get 60 seconds. Override it with `aicommits config set timeout=30000`.

### Command Code

[Command Code](https://commandcode.ai) exposes OpenAI Chat Completions and Anthropic Messages behind one key. During setup, choose **Command Code** and paste an API key from [Studio](https://commandcode.ai/studio/):

```bash
aicommits setup
# Provider: Command Code
# Endpoint: https://api.commandcode.ai/provider/v1
# API key:  <your key>
```

The adapter handles Command Code's wire-protocol differences automatically:

- Claude models (`claude-*`) go to `/provider/v1/messages`; every other model uses `/provider/v1/chat/completions`.
- Structured output uses `response_format: json_schema`, because Command Code rejects `{"type":"json_object"}` upstream.
- `reasoning_effort` is omitted: Command Code rejects `"none"` and rejects any value on models that cannot disable thinking.
- `CMD_ZDR=1` sends `x-cmd-zdr: 1` to enforce zero data retention.

Other endpoints use their preset behavior; custom URLs keep the generic OpenAI-compatible behavior.
