# rembo plugin for Claude Code

rembo gives every Claude Code session on every machine you use the same
memory. Facts you or Claude save in one session (paths, commands, decisions,
preferences, infrastructure) are available in all others, end-to-end
encrypted on the way through your own hub.

This folder is installed by `rembo setup` (or `rembo install`); do not add it
by hand. It contains:

- an MCP server `rembo` with the tools `search`, `read`, `list`, `remember`
  and `forget`;
- a SessionStart hook that adds a bounded memory snapshot (from the local
  copy, no network) and starts a background sync, and a SessionEnd hook that
  starts a sync;
- a small hooks module (mod) with the `/rembo on | off | status | sync |
  search | forget` command and a "💪 Rembo: Rembo Mode On/Off" row above the
  prompt;
- auto-capture in the same module: after each turn of an interactive
  session, one small request to the session's own model provider (Haiku, no
  tools) judges whether the turn holds a durable fact, and saves it tagged
  `auto` when it does. Nothing goes to any other service. Every verdict is a
  line in `~/.rembo/logs/rembo.log`.

Turn rembo off for one session with `/rembo off`, at launch with
`REMBO=off claude`, or by default with `rembo off`. Turn only auto-capture
off with `REMBO_AUTO=off`; `REMBO_AUTO=on` turns it on for scripted runs
(`claude -p`). Remove the plugin with `rembo uninstall`.

Project, documentation and license (MIT): https://github.com/zeglin/rembo
