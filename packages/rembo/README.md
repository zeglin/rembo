# rembo

One memory for every Claude Code session, on every machine you use.

rembo syncs what Claude Code learns about your work (where things run, how
you deploy, what you decided) between all your machines and project folders.
Notes are encrypted on your machine and travel through a small hub you host
yourself. The hub can't read them.

This is a pre-release. It works and I use it every day, but expect rough
edges. More at <https://rembo.dev>.

## Install

You need Node.js 22.12 or newer, Claude Code, and a hub
([`rembo-server`](https://www.npmjs.com/package/rembo-server)) that gave you
an account key.

```
npm install -g rembo
rembo setup <account-key>
rembo doctor
```

The first machine creates the vault and prints a recovery key. Save it right
away, because every other machine needs it:

```
rembo setup <account-key> --recovery-file <file>
```

Setup installs the Claude Code plugin as well, so after that you just start
`claude`. If you'd rather not install anything globally,
`npx rembo@latest setup <account-key>` does the same, but then there is no
`rembo` command in your shell afterwards.

## What it does

- After each turn, a small model on your own Claude provider (Haiku) decides
  whether something worth keeping was said, and saves it as a short note.
  `REMBO_AUTO=off` turns that off.
- When a session starts, a hook syncs (it waits 3 seconds at most) and gives
  Claude a briefing from the local copy: this project, this machine, your
  preferences, one line per other project.
- Every machine keeps all notes as markdown in `~/.rembo`, so it works
  offline. New notes queue up and sync later.
- Claude gets five tools (`search`, `read`, `list`, `remember`, `forget`);
  you get `/rembo status | sync | search | forget | on | off`.

## From the shell

```
rembo search <words>
rembo read index
rembo remember "Staging deploys run with make deploy-staging" --scope project
rembo forget <id>
rembo device list
rembo off        # default for new sessions; /rembo off for one session
rembo uninstall  # removes the plugin; add --purge to delete ~/.rembo too
```

Every command takes `--json`.

## Security

Entries are encrypted with AES-256-GCM before they leave the machine. The hub
stores ciphertext and sees device names, sync times, IP addresses and padded
sizes, nothing else. What rembo does not protect against is written down in
the [threat model](https://github.com/zeglin/rembo/blob/main/docs/THREAT-MODEL.md).
Security reports: hello@rembo.dev.

## License

MIT. Source and issues: <https://github.com/zeglin/rembo>.
