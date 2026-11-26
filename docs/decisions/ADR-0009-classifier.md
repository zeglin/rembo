# ADR-0009: Auto-capture gate on the session's own model

- Status: accepted (2026-11-17, maintainer decision); replaces "deferred"
  (2026-10-20)
- Research: docs/research/platform.md §k

## Context

On 2026-10-20 the classifier was deferred: capture was to come from the
`remember` tool and, later, a native auto-memory bridge. In use, the
maintainer did not want to depend on the model remembering to save
(2026-11-16). A gate on TypeSafe's Jev through OpenRouter was researched and
ruled out the same day: conversation text must not go in clear text to
additional third parties.

## Decision

A per-turn gate in the plugin module (`plugin/hooks/mod.ts`), through the
session's own API client:

- `prompt.submit` keeps the user's text; `turn.complete` (main loop only,
  `reason: 'answer'`) starts the gate without making the turn wait.
- One tool-less call, `$.model.complete({ model: 'haiku', effort: 'low' })`,
  gets the rules, the session snapshot (so it does not repeat what memory
  already says), the assistant's previous reply (what a short "ok" agrees to)
  and the turn. It answers one JSON object: verdict `yes | maybe | no` and,
  for `yes`, the entry (type, scope, title, summary, body).
- Only `yes` is saved, through `rembo remember` (so the secret guard and the
  normal sync apply), tagged `auto`, in the folder's project scope; `global`
  only for a preference. Every verdict is one line in
  `~/.rembo/logs/rembo.log` (verdict, title, token counts, the first 80
  characters of the prompt).
- Skipped: subagent turns, turns in which the model called `remember`
  itself, turns nobody typed, interrupted or failed turns, `/rembo off`.
- On in interactive sessions; `REMBO_AUTO=off` turns it off. Scripted runs
  (`claude -p`) capture only with `REMBO_AUTO=on`, and there the turn waits
  for the gate, because the process exits when the turn ends.

No percentage threshold: Anthropic's API returns no token probabilities, and
in a trial the model's self-reported 0-10 scores only mirrored its verdict
(yes 8-9, maybe 4-6, no 0-1). The threshold is the wording of the rules.

Not a subagent: a subagent is started by the main model (the dependence this
removes) and carries the agent prompt and tools (about 41k tokens and 65 s
for one call in the trial, against about 1.5k tokens for the gate).

Other providers researched on 2026-10-20 (Jev, OpenRouter, offline
heuristics) stay unbuilt; any of them would send text to a new recipient.

## Consequences

- No conversation text leaves the machine except to the model provider the
  session already talks to. Each judged turn is one more small request on the
  user's plan (`query_source` `plugin_model_complete`).
- The gate sees one turn, not the session: a fact that only emerges over
  several turns is missed, apart from the previous reply it is given.
- Text from web pages and tools can sit in the assistant's reply, so a
  hostile page can try to have itself saved. The rules tell the gate to treat
  the turn as data; entries are tagged `auto` and shown as fenced reference
  data like every other entry (THREAT-MODEL.md). This lowers the risk and
  does not remove it.
- It depends on the module (early-access surface): without mods, or outside
  the tested Claude Code range, there is no auto-capture and `remember`
  still works.
- Open before a public release: whether it should be opt-in by default, and
  a stored setting next to the environment variable.
