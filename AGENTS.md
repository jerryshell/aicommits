# Project rules

## Single source of truth

- Source code defines runtime behavior. README and this file describe that behavior and set project policy. They do not duplicate its values.
- Provider names, base URLs, default models, model-list headers, timeouts, and fallback models live in `src/utils/providers.ts`.
- Config keys, parsing, and defaults live in `src/utils/config-types.ts`. Provider-specific timeouts and model defaults live in `src/utils/providers.ts`.
- CLI commands and flags live in `src/cli.ts` and `src/commands/`.
- Build, test, format, and lint commands live in `package.json`.
- Shared numeric limits live in `src/utils/constants.ts`.
- Locale codes, labels, normalization, and system language detection live in `src/utils/locales.ts`.
- Do not copy volatile values into more than one place. When a value changes, update the owner and its tests. Update README only when user-facing behavior changes.
- Delete stale text instead of adding a correction beside it.

## Toolchain

- Use Bun for development. Production output runs on Node.js 22 or newer.
- Run `bun run verify` before every commit. It runs format check, lint, type check, and tests.
- Type check with `bun check`, not `tsc`.
- Lint and format rules live in `.oxlintrc.json` and `.oxfmtrc.json`.
- Dead-code and health rules live in `.fallowrc.json`.
- Keep `execa` at 7.x and `ini` at 6.x. Newer majors break Bun test IPC or require a newer Node.js than this package supports.

## Design invariants

- Title and body generation each use a structured-output call. Keep the Zod schema and `Output.object` validation.
- The CLI condenses large diffs locally. Do not replace this with an agent loop.
- The CLI resolves the provider from the base URL. There is no `provider` config key.
- Provider quirks belong in `src/utils/providers.ts`. Do not add provider branches to commands.
- `bun build` bundles dependencies into `dist/cli.mjs`. Keep runtime dependencies out of `dependencies`.
- CLI flags must not overlap `git commit` flags.
- Unknown CLI flags pass through to `git commit`, except flags handled by aicommits.
- Default output budget and shared limits live in `src/utils/constants.ts`.

## Docs and comments

- README explains the fork's differences from upstream and how to use the CLI. It does not duplicate provider URLs, model lists, or config defaults.
- Comments explain why a decision exists. Do not narrate history or restate the code.
- Delete comments for removed tools, removed config keys, and old behavior.
- Follow unslop for English text: plain words, active voice, one idea per sentence, sentence case headings, no em dashes, no filler, no decorative emojis, no forced lists of three.
- Keep the README short. Put procedure in code or tests when the behavior can be tested.

## Tests

- Add or update a test for every user-visible behavior change.
- Tests run with `bun test --parallel`.
- Integration tests that need an API key skip when the key is missing. Do not make CI depend on secrets.
- CI runs `bun run verify` on pushes to `master` and on pull requests.

## Upstream

- This is a fork. Upstream is `nutlope/aicommits`.
- Backport behavior only when it fits the design invariants. Do not import the subscription providers, agent loop, automatic updater, or VS Code extension without a separate design decision.
- When backporting, keep this fork's CLI commands and flags, URL-based provider resolution, and structured-output generation.
