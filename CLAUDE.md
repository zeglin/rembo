# rembo — notes for Claude Code sessions

- Start by reading `docs/PROGRESS.md` (what is done, what is next, open
  questions). Design: `docs/ARCHITECTURE.md`, `docs/decisions/`,
  `docs/research/platform.md`, `docs/THREAT-MODEL.md`.
- The repo is public from the first commit. Never commit secrets, IP
  addresses, hostnames, or personal/infrastructure data. Such data lives only
  in git-ignored files (`private/`, root `*.txt`); read
  them only when a task needs them and never copy their content anywhere.
  Run `git status` before every commit.
- Code, comments, CLI messages and docs are in English.
- Do not touch the real `~/.claude` configuration, real servers, or publish
  anything (npm, GitHub, DNS) without the maintainer's explicit approval. Test
  with an isolated `CLAUDE_CONFIG_DIR` and Docker.
- Client: zero native modules, minimal dependencies, Node >= 22.
- Update `docs/PROGRESS.md` at the end of every work session. It is public:
  product progress only. Notes about the maintainer's own machines, servers,
  deployments and memory content go to `private/OPS.md`, never into tracked
  files, commit messages or test fixtures.

## Development

- `npm test` (vitest), `npm run typecheck` (tsc, no emit), `npm run build`
  (esbuild bundles into `packages/*/dist`). Node >= 24.16 for development.
- Source imports use explicit `.ts` extensions and erasable TypeScript only
  (no enums, no parameter properties), so Node runs sources directly:
  `node packages/rembo/src/cli.ts --help`.
- Layout: `packages/core` (shared logic), `packages/server` (`rembo-server`),
  `packages/rembo` (`rembo` CLI; `plugin/` is the Claude Code plugin source).
  Integration tests in `test/`.
- Module tests: `claude plugin test packages/rembo/plugin`. `test/claude-e2e.test.ts`
  runs a real `claude` in a throw-away profile (skipped without `claude`,
  or with `REMBO_E2E=0`) against the built `packages/rembo/dist/cli.js`:
  run `npm run build` first; always isolate with `CLAUDE_CONFIG_DIR` plus
  `USERPROFILE`/`HOME` when running `claude` by hand.
