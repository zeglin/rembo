# ADR-0013: Device certificates (mTLS) in IP mode

- Status: accepted (2026-11-17)
- Date: 2026-11-17
- Revises: ADR-0002 ("mTLS was rejected"), ADR-0003 (IP mode)

## Context

A hub that restricts its port to an allowlist of source IPs locks out
machines whose address changes or that travel. Opening the port to everyone is safe by design (bearer tokens, E2E
encryption), but it exposes the hub's TLS, HTTP and pre-auth code to every
scanner. The maintainer asked for the SSH model instead: whoever does not hold
a key of this account gets nothing to talk to, from any address.

## Decision

In IP mode the hub terminates TLS itself, so it can check client
certificates. Every device gets its own Ed25519 key pair and a self-signed
client certificate. The hub stores only the pin (base64url SHA-256 of the
SPKI), the same pin format as the server certificate (ADR-0003). There is no
CA: a pin is either known or not.

- **Handshake gate** (`rembo-server mtls on`): the hub asks every TLS client
  for a certificate and, with mTLS on, destroys the socket in
  `secureConnection` unless the pin belongs to an active device or to an
  active account key's enrolment identity. This runs before the HTTP parser
  is attached: an unknown client never gets one HTTP byte read.
- **Binding**: once a device has a pin, every request must come over a
  connection that presents it, in addition to the bearer token. A stolen
  token alone (e.g. from logs) is no longer enough, with or without mTLS on.
  A bound pin never changes (no rotation yet; re-run setup instead).
- **Enrolment**: a new device has no certificate the hub knows. Both sides
  derive an "enrolment identity" from the account key secret (HKDF-SHA256,
  info `rembo/v1/mtls-enrol`, used as an Ed25519 seed). `key create` stores
  its pin next to the secret hash. Setup connects with it, registers with
  the account key as before, and sends the pin of its new device
  certificate; the hub binds it only if it sees client certificates on that
  connection (TLS at the hub, not at a proxy). From then on the device uses
  its own certificate. Revoking the account key closes the enrolment path.
- **Existing devices** (set up before this ADR) create a certificate on
  their next `sync` and bind it with `POST /v1/devices/self/cert`, which
  takes the pin from the connection itself (proof of possession).
  `rembo-server mtls on` refuses while active devices have no certificate,
  and lists them. Account keys created before this ADR have no enrolment pin
  and cannot register new devices under mTLS: create a new key.
- Hubs older than this ADR ignore the extra field and the new route; clients
  older than this ADR keep working until the hub turns mTLS on.

Domain mode (behind a TLS-terminating proxy, cloud) is unchanged: the hub
never sees client certificates there, so nothing is bound. This is why
ADR-0002 rejected mTLS; IP mode does not have that problem.

## Consequences

- The hub port can be open to any address. With the same mTLS rule a
  scanner completes at most a TLS handshake and sees the hub's self-signed
  certificate.
- The device private key sits in `~/.rembo/config.json` (owner-only), next to
  the device token; a compromised device was already out of scope
  (THREAT-MODEL).
- Antivirus HTTPS scanning that re-signs the hub connection was already
  refused by the pin; it also cannot forward client certificates.
- Not built: certificate rotation, per-device certificate expiry, a CRL (the
  hub's device table is the revocation list).
