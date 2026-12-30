'use strict';
// ============================================================
// APP CCAF — Camada de acesso ao banco (SQLite nativo do Node)
// Executa migrações versionadas de migrations/sqlite/*.sql
// ============================================================
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const config = require('./env');

let db = null;

function getDb() {
  if (db) return db;
  fs.mkdirSync(config.DATA_DIR, { recursive: true });
  for (const sub of ['clubs', 'players', 'messages']) {
    fs.mkdirSync(path.join(config.UPLOAD_DIR, sub), { recursive: true });
  }
  db = new DatabaseSync(config.DB_PATH);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  return db;
}

function migrate(database) {
  const d = database || getDb();
  d.exec(`CREATE TABLE IF NOT EXISTS _migrations (
    name TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL
  );`);
  const dir = path.join(config.ROOT, 'migrations', 'sqlite');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
  const applied = new Set(d.prepare('SELECT name FROM _migrations').all().map(r => r.name));
  for (const f of files) {
    if (applied.has(f)) continue;
    const sql = fs.readFileSync(path.join(dir, f), 'utf8');
    d.exec('PRAGMA foreign_keys = OFF;');
    d.exec('BEGIN');
    try {
      d.exec(sql);
      d.prepare('INSERT INTO _migrations (name, applied_at) VALUES (?, ?)').run(f, new Date().toISOString());
      const fk = d.prepare('PRAGMA foreign_key_check').all();
      if (fk.length) throw new Error('violação de chave estrangeira após migração');
      d.exec('COMMIT');
      d.exec('PRAGMA foreign_keys = ON;');
      console.log(`[db] migração aplicada: ${f}`);
    } catch (e) {
      d.exec('ROLLBACK');
      d.exec('PRAGMA foreign_keys = ON;');
      throw new Error(`Falha na migração ${f}: ${e.message}`);
    }
  }
}

module.exports = { getDb, migrate };
