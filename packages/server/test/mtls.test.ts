import { randomBytes, X509Certificate } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { RemboClient } from '../../core/src/client.ts';
import { HubClient, spkiPin, type ClientIdentity } from '../../core/src/http.ts';
import { decodeAccountKey, encodeAccountKey, hashSecret } from '../../core/src/keys.ts';
import { createSelfSignedCert, enrolIdentity, identityPin, newDeviceIdentity } from '../../core/src/x509.ts';
import { startHub, tlsPaths, type RunningHub } from '../src/hub.ts';

// ADR-0013: with mTLS the hub talks only to connections that present a known client certificate.

const UNLIMITED = { requestsPerMinute: Number.POSITIVE_INFINITY, burst: Number.POSITIVE_INFINITY, authFailuresPerMinute: 1000 };

let root: string;
let dataDir: string;
let pin: string;
let hub: RunningHub;
let intercepted = false;

const start = (mtls: boolean) => startHub({ dataDir, port: 0, tls: true, mtls, limits: UNLIMITED });

function accountKey(opts: { enrol?: boolean; account?: string } = {}): string {
  const account = opts.account ?? hub.db.createAccount();
  const keyId = randomBytes(8).toString('hex');
  const secret = randomBytes(32);
  hub.db.addAccountKey(account, keyId, hashSecret(secret), undefined, opts.enrol === false ? undefined : identityPin(enrolIdentity(secret)));
  return encodeAccountKey({ keyId, secret, hub: hub.url, certPin: pin });
}

/** Opens TLS with an optional client identity, sends a raw HTTP request, returns what came back ('' when dropped). */
function rawGet(identity?: ClientIdentity): Promise<string> {
  return new Promise((resolve) => {
    let data = '';
    const socket = tls.connect(
      { host: '127.0.0.1', port: Number(new URL(hub.url).port), rejectUnauthorized: false, ...(identity ?? {}) },
      () => socket.write('GET /health HTTP/1.1\r\nhost: hub\r\nconnection: close\r\n\r\n'),
    );
    socket.on('data', (c) => (data += c));
    socket.on('close', () => resolve(data));
    socket.on('error', () => undefined);
  });
}

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'rembo-mtls-'));
  dataDir = path.join(root, 'hub');
  const { certPem, keyPem } = createSelfSignedCert({ ips: ['127.0.0.1'] });
  const p = tlsPaths(dataDir);
  await fs.mkdir(path.dirname(p.cert), { recursive: true });
  await fs.writeFile(p.cert, certPem);
  await fs.writeFile(p.key, keyPem);
  pin = spkiPin(new X509Certificate(certPem).raw);
  hub = await start(false);
  // Antivirus HTTPS scanning re-signs loopback TLS and never forwards client certificates.
  intercepted = await new HubClient({ url: hub.url, certPin: pin }).request('GET', '/health').then(
    () => false,
    (e: { code?: string }) => e.code === 'tls_intercepted',
  );
});

afterAll(async () => {
  await hub.close();
  await fs.rm(root, { recursive: true, force: true });
});

describe('client certificates', () => {
  test('Ed25519 identities: a valid self-signed client certificate, and a stable enrolment pin', () => {
    const id = newDeviceIdentity();
    const cert = new X509Certificate(id.cert);
    expect(cert.publicKey.asymmetricKeyType).toBe('ed25519');
    expect(cert.verify(cert.publicKey)).toBe(true);
    const secret = randomBytes(32);
    expect(identityPin(enrolIdentity(secret))).toBe(identityPin(enrolIdentity(Buffer.from(secret))));
    expect(identityPin(enrolIdentity(secret))).not.toBe(identityPin(enrolIdentity(randomBytes(32))));
  });

  test('a device set up before mTLS binds its certificate on sync, then mTLS lets it in and nobody else', async (ctx) => {
    if (intercepted) ctx.skip('TLS to localhost is intercepted (antivirus HTTPS scanning)');
    const key = accountKey();
    const old = await RemboClient.setup({ home: path.join(root, 'old'), accountKey: key, deviceName: 'old' });
    const recoveryKey = old.recoveryKey!;
    expect(old.client.certBound).toBe(true); // bound at registration
    // Simulate a device registered by an older rembo: no certificate on either side.
    hub.db.db.prepare('UPDATE devices SET cert_pin = NULL WHERE id = ?').run(old.client.config.device.id);
    const cfgFile = path.join(root, 'old', 'config.json');
    const cfg = JSON.parse(await fs.readFile(cfgFile, 'utf8'));
    delete cfg.device.tls;
    await fs.writeFile(cfgFile, JSON.stringify(cfg));
    old.client.close();
    expect(hub.db.devicesWithoutCert().map((d) => d.name)).toContain('old');

    let client = await RemboClient.open(path.join(root, 'old'));
    await client.remember({ title: 'Before mTLS', scope: 'global' });
    expect((await client.sync({ wait: true })).status).toBe('ok');
    expect(client.certBound).toBe(true);
    expect(hub.db.getDevice(client.config.device.id)?.cert_pin).toBe(identityPin(client.config.device.tls!));
    client.close();

    await hub.close();
    hub = await start(true);
    client = await RemboClient.open(path.join(root, 'old'));
    client.hub.endpoint.url = hub.url; // new port
    await client.remember({ title: 'After mTLS', scope: 'global' });
    expect(await client.sync({ wait: true })).toMatchObject({ status: 'ok', pushed: 1 });
    client.close();

    // A new device enrols through mTLS with the identity derived from the account key.
    const next = await RemboClient.setup({ home: path.join(root, 'next'), accountKey: key, hubUrl: hub.url, recoveryKey, deviceName: 'next' }); // the key holds the old port
    expect(next.client.certBound).toBe(true);
    expect((await next.client.sync({ wait: true })).pulled).toBe(2);
    next.client.close();

    // Strangers: no certificate, or one the hub does not know. The connection drops before any HTTP.
    expect(await rawGet()).toBe('');
    expect(await rawGet(newDeviceIdentity())).toBe('');
    expect(await rawGet(next.client.config.device.tls)).toMatch(/^HTTP\/1\.1 200/);

    // A revoked device is refused at the handshake too.
    hub.db.revokeDevice(next.client.config.device.id);
    expect(await rawGet(next.client.config.device.tls)).toBe('');
  });

  test('with mTLS, an account key without an enrolment pin cannot register', async (ctx) => {
    if (intercepted) ctx.skip('TLS to localhost is intercepted (antivirus HTTPS scanning)');
    const key = accountKey({ enrol: false });
    await expect(RemboClient.setup({ home: path.join(root, 'legacy'), accountKey: key, deviceName: 'legacy' })).rejects.toMatchObject({ code: 'unreachable' });
    await expect(fs.access(path.join(root, 'legacy', 'config.json'))).rejects.toThrow();
  });

  test('a stolen device token is useless without the device key', async (ctx) => {
    if (intercepted) ctx.skip('TLS to localhost is intercepted (antivirus HTTPS scanning)');
    const key = accountKey();
    const victim = await RemboClient.setup({ home: path.join(root, 'victim'), accountKey: key, deviceName: 'victim' });
    victim.client.close();
    // The thief also holds a certificate the handshake accepts (the account key's enrolment one).
    const thief = new HubClient({ url: hub.url, certPin: pin }, victim.client.config.device.token, { identity: enrolIdentity(decodeAccountKey(key).secret) });
    await expect(thief.request('GET', '/v1/devices')).rejects.toMatchObject({ status: 401 });
    await expect(thief.request('POST', '/v1/devices/self/cert')).rejects.toMatchObject({ status: 401 });
    thief.close();
  });
});
