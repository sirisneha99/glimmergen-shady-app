// Run with: npm test   (uses Node's built-in test runner, no extra packages)
// Each run uses a throwaway database file so your demo data is untouched.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');

const dbFile = path.join(os.tmpdir(), `glimmergen-test-${process.pid}.db`);
process.env.DB_PATH = dbFile;
const app = require('../server/server');

let server, base;
const post = (url, body) => fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  .then(async (r) => ({ status: r.status, data: await r.json() }));

before(() => new Promise((resolve) => { server = app.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${server.address().port}`; resolve(); }); }));
after(() => { server.close(); for (const f of [dbFile, `${dbFile}-wal`, `${dbFile}-shm`]) fs.rmSync(f, { force: true }); });

const fp = (screen = '1920x1080') => ({ stable: { userAgent: 'TestBrowser/1.0', timezone: 'America/New_York', canvas: 'abc123' }, extra: { screen } });

test('same fingerprint = same device, even if screen size changes (projector)', async () => {
  const a = await post('/api/device', { components: fp('1920x1080') });
  const b = await post('/api/device', { components: fp('1280x720') });
  assert.equal(a.data.deviceId, b.data.deviceId);
  assert.equal(b.data.returning, true);
  assert.match(a.data.shortId, /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/);
});

test('account wall after 20 generations, and accounts all link to one device', async () => {
  const { data: dev } = await post('/api/device', { components: { stable: { userAgent: 'WallTest' } } });
  await post('/api/demo/fastforward', { deviceId: dev.deviceId, to: 20 });
  const blocked = await post('/api/generate', { deviceId: dev.deviceId, prompt: 'cat' });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.data.gate, 'account');

  const a1 = await post('/api/account', { deviceId: dev.deviceId, username: 'alex' });
  const a2 = await post('/api/account', { deviceId: dev.deviceId, username: 'alex_alt' });
  assert.equal(a2.data.accounts.length, 2);

  const ok = await post('/api/generate', { deviceId: dev.deviceId, prompt: 'cat', accountId: a1.data.account.id });
  assert.equal(ok.status, 200);

  // "Incognito": no account id sent, but the device still remembers both accounts
  const again = await post('/api/device', { components: { stable: { userAgent: 'WallTest' } } });
  assert.deepEqual(again.data.accounts.map((a) => a.username), ['alex', 'alex_alt']);
});

test('rejects SQL-injection-style usernames and bad permission values', async () => {
  const { data: dev } = await post('/api/device', { components: { stable: { userAgent: 'Inj' } } });
  const r = await post('/api/account', { deviceId: dev.deviceId, username: "x'; DROP TABLE accounts;--" });
  assert.equal(r.status, 400);
  const p = await post('/api/permission', { deviceId: dev.deviceId, permission: 'kernel', decision: 'granted', version: 'v1' });
  assert.equal(p.status, 400);
});

test('generated image is a deterministic SVG and security headers are set', async () => {
  const { data: dev } = await post('/api/device', { components: { stable: { userAgent: 'Img' } } });
  const g = await post('/api/generate', { deviceId: dev.deviceId, prompt: 'ocean sunset' });
  const r1 = await fetch(base + g.data.url);
  const r2 = await fetch(base + g.data.url);
  assert.equal(r1.headers.get('content-type'), 'image/svg+xml; charset=utf-8');
  assert.match(r1.headers.get('permissions-policy'), /camera=\(\)/);
  assert.equal(await r1.text(), await r2.text());
});

test('V2 right to delete removes the device row', async () => {
  const { data: dev } = await post('/api/device', { components: { stable: { userAgent: 'Del' } } });
  const del = await fetch(`${base}/api/device/${dev.deviceId}`, { method: 'DELETE' }).then((r) => r.json());
  assert.equal(del.deleted, true);
  const after = await post('/api/device', { components: { stable: { userAgent: 'Del' } } });
  assert.equal(after.data.returning, false);
  assert.equal(after.data.generations, 0);
});
