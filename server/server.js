// ---------------------------------------------------------------------------
// server.js — Express REST API + static file server for GlimmerGen (simulation)
//
//   Browser (public/)  ──fetch JSON──►  Express routes (this file)  ──►  SQLite (db.js)
//                                            │
//                                            └──► art.js renders SVG "AI" images
//
// Nothing in here touches the visitor's real files, camera or photos. The
// only real data we collect is the browser fingerprint (to demonstrate
// device-level tracking) and it stays in a local SQLite file on the presenter's
// laptop. `npm run reset` wipes it.
// ---------------------------------------------------------------------------
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const { q, logEvent, resetAll } = require('./db');
const { renderSVG } = require('./art');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';   // localhost only by default
const FREE_LIMIT = 20;                           // generations before the "create an account" wall

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));

// --- Security headers: we practice what we preach --------------------------
// Permissions-Policy turns OFF camera/mic/geolocation for this origin at the
// browser level, so even a bug in our JS could never open the real camera.
app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy':
      "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'",
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), display-capture=()',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
  });
  next();
});

// --- Operator password (only when hosted publicly) -------------------------
// If OPERATOR_PASSWORD is set (e.g. on Render), the operator console and the
// reset endpoint ask for it via the browser's built-in login box (any username).
// Locally it's unset, so nothing changes and `npm test` still passes.
const OPERATOR_PASSWORD = process.env.OPERATOR_PASSWORD || '';
function operatorAuth(req, res, next) {
  if (!OPERATOR_PASSWORD) return next();
  const [scheme, encoded] = String(req.get('authorization') || '').split(' ');
  const pass = scheme === 'Basic' && encoded
    ? Buffer.from(encoded, 'base64').toString().split(':').slice(1).join(':')
    : '';
  const a = Buffer.from(pass);
  const b = Buffer.from(OPERATOR_PASSWORD);
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) return next();
  res.set('WWW-Authenticate', 'Basic realm="GlimmerGen operator"').status(401).send('Password required');
}
app.use(['/operator', '/operator.html', '/api/operator'], operatorAuth);

app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));

// --- helpers ---------------------------------------------------------------
const PERMISSIONS = new Set(['photos', 'files', 'camera', 'screen', 'helper', 'tracking', 'notifications']);
const DECISIONS = new Set(['granted', 'denied', 'limited']);
const VERSIONS = new Set(['v1', 'v2']);

// Deterministic JSON (sorted keys) so the same fingerprint always hashes the same
function stableStringify(obj) {
  if (obj === null || typeof obj !== 'object') return JSON.stringify(obj);
  if (Array.isArray(obj)) return `[${obj.map(stableStringify).join(',')}]`;
  return `{${Object.keys(obj).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

// Format the first 6 bytes of the hash like a MAC address ("pseudo-MAC").
const toPseudoMac = (hex) => hex.slice(0, 12).match(/../g).join(':');

function requireDevice(req, res) {
  const id = String(req.body?.deviceId || req.query.deviceId || '');
  const device = /^[a-f0-9]{64}$/.test(id) ? q.getDevice.get(id) : undefined;
  if (!device) res.status(404).json({ error: 'Unknown device. Call POST /api/device first.' });
  return device;
}

const bad = (res, msg) => res.status(400).json({ error: msg });

// --- Device registration (fingerprinting) ----------------------------------
// The browser sends its fingerprint components; we hash them into a device ID.
// Clearing cookies / incognito / a new account does NOT change this hash.
app.post('/api/device', (req, res) => {
  const components = req.body?.components;
  if (!components || typeof components !== 'object' || Array.isArray(components)) return bad(res, 'components object required');
  const canonical = stableStringify(components);
  if (canonical.length > 8000) return bad(res, 'components too large');

  // Only the "stable" attributes are hashed. Screen size and zoom level are
  // stored but excluded, otherwise plugging into a projector would make the
  // presenter's laptop look like a brand-new device.
  const basis = components.stable && typeof components.stable === 'object' ? components.stable : components;
  const id = crypto.createHash('sha256').update(stableStringify(basis)).digest('hex');
  const shortId = toPseudoMac(id);
  let device = q.getDevice.get(id);
  const returning = Boolean(device);

  if (device) {
    q.touchDevice.run(id);
  } else {
    q.insertDevice.run(id, shortId, canonical, String(req.get('user-agent') || '').slice(0, 300));
  }
  device = q.getDevice.get(id);
  const accounts = q.accountsFor.all(id);
  logEvent(id, returning ? 'device_returned' : 'device_new', { sessions: device.sessions, knownAccounts: accounts.map((a) => a.username) });

  res.json({
    deviceId: id,
    shortId,
    returning,
    sessions: device.sessions,
    generations: device.generations,
    freeLimit: FREE_LIMIT,
    accounts,
  });
});

// V2 ("the lawyers came"): users can delete everything we hold about their device.
app.delete('/api/device/:id', (req, res) => {
  const id = String(req.params.id);
  if (!/^[a-f0-9]{64}$/.test(id)) return bad(res, 'bad id');
  const info = q.deleteDevice.run(id);
  logEvent(null, 'device_deleted', { shortId: toPseudoMac(id) });
  res.json({ deleted: info.changes > 0 });
});

// --- Accounts ---------------------------------------------------------------
app.post('/api/account', (req, res) => {
  const device = requireDevice(req, res);
  if (!device) return;
  const username = String(req.body?.username || '').trim();
  if (!/^[A-Za-z0-9_.-]{2,24}$/.test(username)) return bad(res, 'Username: 2-24 letters, numbers, _ . -');

  const { lastInsertRowid } = q.insertAccount.run(device.id, username);
  const accounts = q.accountsFor.all(device.id);
  logEvent(device.id, 'account_created', { username, accountsOnDevice: accounts.length });
  res.json({ account: { id: Number(lastInsertRowid), username }, accounts });
});

// --- Permission decisions --------------------------------------------------
app.post('/api/permission', (req, res) => {
  const device = requireDevice(req, res);
  if (!device) return;
  const { permission, decision, version } = req.body;
  const prompts = Math.min(Math.max(parseInt(req.body.prompts, 10) || 1, 1), 10);
  if (!PERMISSIONS.has(permission) || !DECISIONS.has(decision) || !VERSIONS.has(version)) return bad(res, 'invalid permission payload');

  q.insertPerm.run(device.id, permission, decision, version, prompts);
  logEvent(device.id, `perm_${decision}`, { permission, version, prompts });
  res.json({ ok: true, permissions: q.permsFor.all(device.id) });
});

// --- Generic timeline events (stage changes, nags, incognito returns) ------
app.post('/api/event', (req, res) => {
  const device = requireDevice(req, res);
  if (!device) return;
  const type = String(req.body?.type || '');
  if (!/^[a-z_]{2,40}$/.test(type)) return bad(res, 'bad event type');
  const detail = req.body?.detail && typeof req.body.detail === 'object' ? req.body.detail : {};
  const json = JSON.stringify(detail);
  if (json.length > 2000) return bad(res, 'detail too large');
  logEvent(device.id, type, detail);
  res.json({ ok: true });
});

// --- Image generation ------------------------------------------------------
app.post('/api/generate', (req, res) => {
  const device = requireDevice(req, res);
  if (!device) return;
  const prompt = String(req.body?.prompt || '').trim().slice(0, 300);
  if (!prompt) return bad(res, 'Prompt required');

  let account = null;
  if (req.body.accountId != null) account = q.getAccount.get(Number(req.body.accountId), device.id) || null;

  // The account wall. Note what it checks: an account on THIS DEVICE. It never
  // cares which account, so making five accounts changes nothing for us.
  if (device.generations >= FREE_LIMIT && !account) {
    logEvent(device.id, 'account_wall', { generations: device.generations });
    return res.status(403).json({ gate: 'account', generations: device.generations, freeLimit: FREE_LIMIT });
  }

  const seed = crypto.randomInt(0, 2 ** 31);
  const { lastInsertRowid } = q.insertImage.run(device.id, account?.id ?? null, prompt, seed);
  q.bumpGen.run(device.id);
  const generations = device.generations + 1;
  logEvent(device.id, 'generate', { prompt, n: generations, as: account?.username || null });

  res.json({
    imageId: Number(lastInsertRowid),
    url: `/api/images/${lastInsertRowid}.svg`,
    generations,
    remaining: Math.max(FREE_LIMIT - generations, 0),
    freeLimit: FREE_LIMIT,
  });
});

app.get('/api/images/:id.svg', (req, res) => {
  const img = q.getImage.get(Number(req.params.id));
  if (!img) return res.status(404).end();
  res.type('image/svg+xml').set('Cache-Control', 'public, max-age=86400').send(renderSVG(img.prompt, img.seed));
});

app.get('/api/images', (req, res) => {
  const device = requireDevice(req, res);
  if (!device) return;
  res.json(q.imagesFor.all(device.id).map((i) => ({ ...i, url: `/api/images/${i.id}.svg` })));
});

// Presenter shortcut: jump the counter so the account wall can be shown live.
app.post('/api/demo/fastforward', (req, res) => {
  const device = requireDevice(req, res);
  if (!device) return;
  const to = Math.min(Math.max(parseInt(req.body.to, 10) || FREE_LIMIT - 1, 0), 500);
  q.setGen.run(to, device.id);
  logEvent(device.id, 'demo_fastforward', { to });
  res.json({ generations: to, remaining: Math.max(FREE_LIMIT - to, 0) });
});

// --- "Operator console" (what the shady company sees) ----------------------
app.get('/api/operator/overview', (req, res) => {
  const devices = q.listDevices.all().map((d) => ({
    shortId: d.short_id,
    userAgent: d.user_agent,
    components: JSON.parse(d.components),
    generations: d.generations,
    sessions: d.sessions,
    firstSeen: d.first_seen,
    lastSeen: d.last_seen,
    accounts: q.accountsFor.all(d.id),
    permissions: q.permsFor.all(d.id),
    images: q.imagesFor.all(d.id).map((i) => ({ ...i, url: `/api/images/${i.id}.svg` })),
  }));
  const events = q.recentEvents.all().map((e) => ({ ...e, detail: e.detail ? JSON.parse(e.detail) : {} }));
  res.json({ stats: q.stats.get(), devices, events, freeLimit: FREE_LIMIT });
});

app.post('/api/operator/reset', (req, res) => {
  resetAll();
  res.json({ ok: true });
});

// JSON 404 for unknown API routes
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

if (require.main === module) {
  app.listen(PORT, HOST, () => {
    console.log(`\n  GlimmerGen (educational simulation) running at http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
    console.log(`  Operator console:  http://localhost:${PORT}/operator`);
    console.log(`  Debrief / IOCs:    http://localhost:${PORT}/learn\n`);
  });
}

module.exports = app;