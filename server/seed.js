'use strict';
// APP CCAF — Primeiro acesso: cria somente a conta do criador/administrador.
// Sem dados de demonstração. A senha inicial vem de ADMIN_INITIAL_PASSWORD
// e o sistema exige a troca no primeiro acesso.
const fs = require('fs');
const config = require('./lib/env');
const { getDb, migrate } = require('./lib/db');
const { nowISO, nextCcafId } = require('./lib/util');
const { hashPassword } = require('./lib/passwords');
const audit = require('./lib/audit');

function runSeed() {
  const db = getDb();
  const { hash, salt } = hashPassword(config.ADMIN_INITIAL_PASSWORD);
  const ccafId = nextCcafId(db, 'admin');
  const info = db.prepare(`INSERT INTO users
    (ccaf_id, username, password_hash, password_salt, full_name, email, role, club_id, player_id,
     permissions, status, must_change_password, temp_generated_at, created_at, created_by)
    VALUES (?, ?, ?, ?, ?, ?, 'admin', NULL, NULL, '[]', 'ativo', 1, ?, ?, NULL)`)
    .run(ccafId, config.ADMIN_USERNAME, hash, salt, config.ADMIN_NAME, config.ADMIN_EMAIL || null, nowISO(), nowISO());
  audit.log(null, 'user.criado', 'users', info.lastInsertRowid, { ccaf_id: ccafId, username: config.ADMIN_USERNAME, role: 'admin', origem: 'primeiro_acesso' });
  console.log('[primeiro acesso] Administrador criado: %s / usuário "%s". Troca de senha exigida no primeiro acesso.', ccafId, config.ADMIN_USERNAME);
}

function seedIfEmpty() {
  const db = getDb();
  const count = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (count > 0) return false;
  runSeed();
  return true;
}

if (require.main === module) {
  const fresh = process.argv.includes('--fresh');
  if (fresh) {
    for (const p of [config.DB_PATH, config.DB_PATH + '-wal', config.DB_PATH + '-shm']) {
      try { fs.unlinkSync(p); } catch {}
    }
    try { fs.rmSync(config.UPLOAD_DIR, { recursive: true, force: true }); } catch {}
  }
  migrate();
  const created = seedIfEmpty();
  if (!created) console.log('[primeiro acesso] Banco já possui usuários — nada criado.');
}

module.exports = { seedIfEmpty, runSeed };
