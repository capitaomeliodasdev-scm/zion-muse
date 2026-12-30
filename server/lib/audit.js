'use strict';
// ============================================================
// APP CCAF — Auditoria de operações importantes
// Registra usuário responsável, operação, entidade, referência e data.
// NUNCA registra senhas, hashes ou credenciais.
// ============================================================
const { getDb } = require('./db');
const { nowISO } = require('./util');

// Chaves proibidas em detalhes (defesa em profundidade)
const FORBIDDEN_KEYS = /pass|senha|hash|salt|token|credencial_temp/i;

function sanitizeDetails(details) {
  if (!details || typeof details !== 'object') return null;
  const clean = {};
  for (const [k, v] of Object.entries(details)) {
    if (FORBIDDEN_KEYS.test(k)) continue;
    clean[k] = v === undefined ? null : v;
  }
  return JSON.stringify(clean);
}

function log(userId, action, entity, entityId, details, ip) {
  const db = getDb();
  db.prepare(`INSERT INTO audit_logs (user_id, action, entity, entity_id, details, ip, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(userId || null, action, entity || null, entityId === undefined || entityId === null ? null : String(entityId),
         sanitizeDetails(details), ip || null, nowISO());
}

module.exports = { log };
