import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { TAGS } from './core.js';

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
  PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
  CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, pass TEXT NOT NULL, admin INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
  CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS customers(id INTEGER PRIMARY KEY, name TEXT NOT NULL, company TEXT NOT NULL DEFAULT '', cuit TEXT UNIQUE, notes TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS identities(id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL REFERENCES customers(id), channel TEXT NOT NULL, external_id TEXT NOT NULL, handle TEXT NOT NULL, display TEXT NOT NULL DEFAULT '', UNIQUE(channel, external_id));
  CREATE TABLE IF NOT EXISTS tickets(id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER NOT NULL REFERENCES customers(id), identity_id INTEGER NOT NULL REFERENCES identities(id), channel TEXT NOT NULL, subject TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'nuevo', priority TEXT NOT NULL DEFAULT 'normal', assignee_id INTEGER REFERENCES users(id), unread INTEGER NOT NULL DEFAULT 1, bulk INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, updated INTEGER NOT NULL, last_in INTEGER, solved_at INTEGER);
  CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, ticket_id INTEGER NOT NULL REFERENCES tickets(id), kind TEXT NOT NULL, user_id INTEGER REFERENCES users(id), body TEXT NOT NULL, ext_id TEXT UNIQUE, status TEXT NOT NULL DEFAULT 'ok', error TEXT, created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS attachments(id INTEGER PRIMARY KEY, message_id INTEGER NOT NULL REFERENCES messages(id), name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, file TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, ticket_id INTEGER REFERENCES tickets(id), customer_id INTEGER, user_id INTEGER REFERENCES users(id), text TEXT NOT NULL, created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS cuit_hits(identity_id INTEGER NOT NULL REFERENCES identities(id), cuit TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'pendiente', PRIMARY KEY(identity_id, cuit));
  CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS i1 ON tickets(status, updated);
  CREATE INDEX IF NOT EXISTS i2 ON tickets(customer_id);
  CREATE INDEX IF NOT EXISTS i3 ON messages(ticket_id);
  CREATE INDEX IF NOT EXISTS i4 ON events(ticket_id);
  `);
  const add = (t, c, def) => { if (db.prepare(`SELECT 1 FROM pragma_table_info('${t}') WHERE name='${c}'`).get()) return false; db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${def}`); return true; };
  add('customers', 'dni', 'TEXT'); add('tickets', 'area', "TEXT NOT NULL DEFAULT 'sin'"); add('tickets', 'menu', 'TEXT'); add('tickets', 'consulta', 'TEXT');
  for (const t of ['customers', 'tickets']) { add(t, 'email', 'TEXT'); add(t, 'phone', 'TEXT'); }
  add('tickets', 'avisado', 'INTEGER'); add('tickets', 'deleted', 'INTEGER'); add('messages', 'auto', 'INTEGER NOT NULL DEFAULT 0');
  // Los casos que ya había de la web reciben la etiqueta del servicio que eligieron.
  if (add('tickets', 'tags', "TEXT NOT NULL DEFAULT '[]'")) for (const x of TAGS) db.prepare("UPDATE tickets SET tags=? WHERE channel='web' AND consulta LIKE ?").run(JSON.stringify([x]), `${x}: %`);
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS i5 ON customers(dni)');
  const cache = new Map();
  const st = s => cache.get(s) ?? (cache.set(s, db.prepare(s)), cache.get(s));
  let depth = 0;
  return {
    raw: db,
    get: (s, ...a) => st(s).get(...a),
    all: (s, ...a) => st(s).all(...a),
    run: (s, ...a) => st(s).run(...a),
    tx(fn) {
      if (depth) return fn();
      db.exec('BEGIN IMMEDIATE'); depth++;
      try { const r = fn(); db.exec('COMMIT'); return r; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
      finally { depth--; }
    },
  };
}
