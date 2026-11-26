// ---------------------------------------------------------------------------
// db.js — persistence layer (SQLite via Node's built-in `node:sqlite` module)
//
// Why SQLite?  Zero setup (a single file), real SQL, and it lets us show the
// "shady" part of the project honestly: the operator console is just a SQL
// JOIN that links every account back to one device.
//
// Every query uses prepared statements with `?` placeholders, never string
// concatenation, so user input (prompts, usernames) cannot inject SQL.
// ---------------------------------------------------------------------------
const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(process.env.DB_PATH || path.join(DATA_DIR, 'glimmergen.db'));

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  -- One row per physical device, keyed by the fingerprint hash.
  -- This is the "MAC address" from our brainstorm (see README: browsers
  -- cannot read a MAC, so we use a browser fingerprint instead).
  CREATE TABLE IF NOT EXISTS devices (
    id           TEXT PRIMARY KEY,
    short_id     TEXT NOT NULL,
    components   TEXT NOT NULL,          -- JSON of the fingerprint inputs
    user_agent   TEXT,
    generations  INTEGER NOT NULL DEFAULT 0,
    sessions     INTEGER NOT NULL DEFAULT 0,
    first_seen   TEXT NOT NULL DEFAULT (datetime('now')),
    last_seen    TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- Accounts are "theatre": many accounts can point at one device.
  CREATE TABLE IF NOT EXISTS accounts (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id  TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    username   TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- Every permission prompt answer, including how many times we nagged.
  CREATE TABLE IF NOT EXISTS permissions (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id  TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    permission TEXT NOT NULL,            -- photos | files | camera | tracking ...
    decision   TEXT NOT NULL,            -- granted | denied | limited
    version    TEXT NOT NULL,            -- v1 (shady) | v2 (redesigned)
    prompts    INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS images (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id  TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
    prompt     TEXT NOT NULL,
    seed       INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- Free-form timeline that feeds the operator console.
  CREATE TABLE IF NOT EXISTS events (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id  TEXT REFERENCES devices(id) ON DELETE CASCADE,
    type       TEXT NOT NULL,
    detail     TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

const q = {
  getDevice:      db.prepare('SELECT * FROM devices WHERE id = ?'),
  insertDevice:   db.prepare('INSERT INTO devices (id, short_id, components, user_agent, sessions) VALUES (?, ?, ?, ?, 1)'),
  touchDevice:    db.prepare("UPDATE devices SET last_seen = datetime('now'), sessions = sessions + 1 WHERE id = ?"),
  bumpGen:        db.prepare("UPDATE devices SET generations = generations + 1, last_seen = datetime('now') WHERE id = ?"),
  setGen:         db.prepare('UPDATE devices SET generations = ? WHERE id = ?'),
  deleteDevice:   db.prepare('DELETE FROM devices WHERE id = ?'),
  listDevices:    db.prepare('SELECT * FROM devices ORDER BY last_seen DESC'),

  insertAccount:  db.prepare('INSERT INTO accounts (device_id, username) VALUES (?, ?)'),
  accountsFor:    db.prepare('SELECT id, username, created_at FROM accounts WHERE device_id = ? ORDER BY id'),
  getAccount:     db.prepare('SELECT * FROM accounts WHERE id = ? AND device_id = ?'),

  insertPerm:     db.prepare('INSERT INTO permissions (device_id, permission, decision, version, prompts) VALUES (?, ?, ?, ?, ?)'),
  permsFor:       db.prepare('SELECT permission, decision, version, prompts, created_at FROM permissions WHERE device_id = ? ORDER BY id'),

  insertImage:    db.prepare('INSERT INTO images (device_id, account_id, prompt, seed) VALUES (?, ?, ?, ?)'),
  getImage:       db.prepare('SELECT * FROM images WHERE id = ?'),
  imagesFor:      db.prepare('SELECT id, prompt, created_at FROM images WHERE device_id = ? ORDER BY id DESC LIMIT 12'),

  insertEvent:    db.prepare('INSERT INTO events (device_id, type, detail) VALUES (?, ?, ?)'),
  recentEvents:   db.prepare(`SELECT e.id, e.type, e.detail, e.created_at, d.short_id
                              FROM events e LEFT JOIN devices d ON d.id = e.device_id
                              ORDER BY e.id DESC LIMIT 60`),
  stats:          db.prepare(`SELECT
                     (SELECT COUNT(*) FROM devices)  AS devices,
                     (SELECT COUNT(*) FROM accounts) AS accounts,
                     (SELECT COUNT(*) FROM images)   AS images,
                     (SELECT COUNT(*) FROM permissions WHERE decision = 'granted') AS granted,
                     (SELECT COUNT(*) FROM permissions WHERE decision = 'denied')  AS denied`),
};

function logEvent(deviceId, type, detail = {}) {
  q.insertEvent.run(deviceId ?? null, type, JSON.stringify(detail));
}

function resetAll() {
  db.exec('DELETE FROM events; DELETE FROM images; DELETE FROM permissions; DELETE FROM accounts; DELETE FROM devices;');
}

module.exports = { db, q, logEvent, resetAll };
