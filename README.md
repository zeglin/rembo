# rembo

Shared, end-to-end encrypted memory for every Claude Code session on every
machine you use.

> **Status: pre-release (0.1.1), in a first real trial.** The core, the
> self-hosted hub, the `rembo` CLI and the Claude Code plugin work and are
> tested. On npm as [`rembo`](https://www.npmjs.com/package/rembo) and
> [`rembo-server`](https://www.npmjs.com/package/rembo-server). Site:
> <https://rembo.dev>. Progress: [docs/PROGRESS.md](docs/PROGRESS.md).

## What it does

- A fact remembered in one Claude Code session is available in every other
  session, on every machine connected to the same vault.
- Auto-capture: after each turn, a small model on the session's own provider
  judges whether the turn holds a durable fact and saves it tagged `auto`,
  so memory does not depend on anyone remembering to save
  (`REMBO_AUTO=off` turns it off).
- The hub stores only ciphertext. Entries are encrypted on your machine
  (AES-256-GCM, `node:crypto` only); the vault key is unlocked by a recovery
  key that never leaves your hands.
- Every machine keeps a full local copy as plain markdown, so memory works
  offline and survives losing the hub.
- Self-host the hub (`rembo-server`, Node.js + SQLite) on your own server;
  a hosted "rembo cloud" may follow later.

- Memory is a ladder, so a session loads little and reads deeper on demand:
  an index with one line per project, a page per project (overview and
  entry list), then single entries.

## Install

**Hub** (a Linux server with systemd, x64 or ARM; Node.js is installed by
the script under `/opt/rembo`). On the server:

```
curl -fsSLO https://raw.githubusercontent.com/zeglin/rembo/main/scripts/install-hub.sh
curl -fsSL https://registry.npmjs.org/rembo-server/-/rembo-server-0.1.1.tgz | tar xz
sudo sh install-hub.sh <public-address> <port> package/dist/cli.js
sudo rembo-server key create --url https://<public-address>:<port>
```

To use a build of your own instead, run `npm install && npm run build` and
pass `packages/server/dist/cli.js` to the script.

Open `<port>`/tcp in the host and cloud firewalls. The printed account key
is a secret; it carries the hub address and the certificate pin.

Once every machine is set up (`sudo rembo-server device list`, column
`cert`), `sudo rembo-server mtls on` and a hub restart make the hub drop any
connection without a known device certificate, so the port can stay open
to any address (ADR-0013).

**Each machine** (Node.js 22.12 or newer, Claude Code installed):

```
npm install -g rembo
rembo setup <account-key>             # first machine: prints the recovery key
rembo setup <account-key> --recovery-file <file>   # every other machine
rembo doctor
```

Without a global install: `npx rembo@latest setup <account-key>`.

**Antivirus HTTPS scanning** (a "web shield" or similar) re-signs TLS with its
own root. It breaks the hub connection (client certificates are dropped):
add an exception for the hub address. It can also break Claude Code itself
(`UNABLE_TO_VERIFY_LEAF_SIGNATURE`): add exceptions for `*.anthropic.com`,
`*.claude.ai` and `*.claude.com`, or export the antivirus root certificate
to a PEM file and set `NODE_EXTRA_CA_CERTS` to it before starting `claude`.

## Repository layout

| path | contents |
| --- | --- |
| `packages/core` | shared logic: crypto, entries, sync, search, secret guard |
| `packages/server` | `rembo-server`, the hub |
| `packages/rembo` | `rembo`, the CLI (and the Claude Code plugin) |
| `docs/` | architecture, threat model, decisions (ADRs), progress |

## Development

Node.js 24.16 or newer:

```
npm install
npm test
npm run typecheck
npm run build
```

Security issues: hello@rembo.dev. See [docs/THREAT-MODEL.md](docs/THREAT-MODEL.md).

## License

MIT, see [LICENSE](LICENSE).
