# rembo threat model

Status: draft for review (Etap 0), 2026-10-20.

## Assets

1. Memory content (entries, pages, imported docs): confidentiality, integrity.
2. Credentials: account key, device tokens, vault key, recovery key.
3. Availability of memory (local copy + hub).
4. Tenant isolation on a multi-tenant (cloud) hub.
5. Metadata: account e-mail (cloud), device names, IPs, object counts/sizes,
   timing.

## Trust boundaries

```
 [device: Claude Code + rembo plugin + ~/.rembo plaintext]  <-- trusted
        |  HTTPS (pinned SPKI or WebPKI), signed requests
 [reverse proxy / network]                                  <-- untrusted
        |
 [hub: API + SQLite + backups]                              <-- untrusted for content,
                                                                trusted for availability
 [LLM provider of the session (also runs the auto-capture gate)]  <-- sees what it is sent
```

## What rembo protects against

| threat | mitigation |
| --- | --- |
| Hub DB / backup theft, curious operator (incl. rembo cloud staff) | E2E: AES-256-GCM with a vault key the hub never has; titles, paths, tags inside ciphertext; random-looking object ids; size padding (ADR-0005) |
| Hub tampering with objects | AEAD with AAD = vault id + object id; objects are immutable, so any change or swap is detected (ADR-0004/0005) |
| Leaked hub DB used to impersonate devices | hub stores only SHA-256 hashes of high-entropy account keys and device tokens (ADR-0002) |
| Network eavesdropping / MITM | TLS only, no plain HTTP; IP mode pins the hub's SPKI from the account key; domain mode uses WebPKI (ADR-0003) |
| TLS interception by local software (antivirus "web shields", company proxies) | refused like any MITM: the pin does not match a re-signed certificate, and Node's CA store does not contain the interceptor's root. The error names the issuer (`tls_intercepted`) and tells the user to add an exception there; rembo never falls back to an unpinned connection |
| Hostile or buggy hub answers (oversized pages, endless "more", out-of-order records, terminal escape sequences in messages) | response size cap, no-progress stop, cursor never moves backwards, hub text stripped of control and bidi characters before printing or showing to a model |
| Stolen device token (e.g. a proxy logging headers) | allows downloading ciphertext and deleting records only; per-device revocation; daily hub backups; full local copy on every device; in IP mode useless without the device's private key (bound client certificate, ADR-0013) |
| Unauthorized device | registration requires the account key (stored only as a hash on the hub); device limit; per-device revocation; `vault rotate` after revocation |
| Brute force / scanning | IP mode with `mtls on`: connections without a known client certificate are closed right after the TLS handshake, before any HTTP is read (ADR-0013); no unauthenticated endpoints except `/health` (no data); constant-time checks; no account enumeration (uniform 401); rate limits and temporary lockouts; request size limits |
| Cross-tenant access (cloud) | every query is scoped by `account_id` at the repository layer; tests with two accounts in Etap 1 |
| Secrets stored in memory by mistake | client-side secret guard before every write and every outbound text; report without values (ADR-0006) |
| Prompt injection via memory written on another machine ("memory poisoning") | content injected as delimited reference data with an explicit "not instructions" preamble; provenance (`author_device`, sources) shown in results; `read-only` device role for less trusted machines; `/rembo forget` |
| Web or tool text in a reply getting itself saved by auto-capture | the gate's rules treat the turn as data and refuse text that asks to be saved; only `yes` verdicts are written, through the secret guard, tagged `auto`, in the project's scope; every verdict is logged locally; `REMBO_AUTO=off` (ADR-0009). Lowers the risk, does not remove it |
| Supply chain (malicious update) | no install scripts; zero runtime deps in the client bundle; exact version pinning in the local marketplace; npm provenance + trusted publishing (Etap 6); `rembo update` is explicit, never automatic |

## What rembo does NOT protect against (stated in README/docs)

- **The model provider sees decrypted memory** whenever Claude reads it
  (injection or tools): it becomes part of the conversation.
- **A compromised device** has the plaintext: `~/.rembo/vaults/*/md`, the vault
  key, and Claude Code's own transcripts in `~/.claude/projects` (not
  encrypted at rest by Claude Code either).
- **The mod and hooks run unsandboxed** inside the user's Claude Code and see
  every prompt and tool call. Users trust the rembo publisher as they trust
  any plugin.
- **Metadata is visible to the hub**: which account and device, when, from
  which IP, how many objects, their sizes (unless padding), sync frequency.
- **Claude Code's native auto memory is bridged**: whatever Claude writes
  there (in any session, also rembo-off ones) is synced to all devices
  (ADR-0006). Users who do not want that disable native auto memory.
- **Availability attacks by the hub**: it can withhold records, drop them
  from its own storage, or go offline. It cannot alter records, cannot make
  devices delete their local copies (tombstones carry a proof sealed with the
  vault key), and cannot switch a vault to unencrypted (the flag lives inside
  the recovery-key-protected keyring). Every id it sends is validated before
  any filesystem use. Local copies keep working.
- **Loss of the recovery key and all devices** = loss of the vault. Nobody,
  including rembo cloud, can recover it.
- rembo is **not a secrets manager**; the guard is best-effort pattern
  matching, not a guarantee.

## Hub hardening (self-host defaults, ADR-0010)

Non-root service user; listens on localhost behind the proxy, or binds 443 via
`CAP_NET_BIND_SERVICE` in IP mode; systemd sandboxing (`ProtectSystem=strict`,
`NoNewPrivileges`, `PrivateTmp`, read-write only on the data dir); no admin
API on the network (admin = CLI over SSH); logs without content, keys, or
tokens; daily backups with rotation (backups are ciphertext + metadata);
firewall guidance: 22, 443 (+80 for ACME in domain mode). Optional hardened
mode: hub reachable only over WireGuard/Tailscale. In IP mode, `rembo-server
mtls on` gives a similar effect without a VPN (ADR-0013): the port can be
open to any address, for devices on dynamic or travelling connections. A
non-standard port is a convenience, not security.

## Privacy / GDPR (cloud, next round)

Encryption limits breach impact, but accounts, e-mails, IPs and usage metadata
are personal data: privacy policy, terms, DPA, data export (ciphertext) and
deletion, retention for logs and backups. Tracked in ADR-0011.
