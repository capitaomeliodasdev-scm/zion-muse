'use strict';
// ============================================================
// APP CCAF — Notificações internas
// ============================================================
const { getDb } = require('./db');
const { nowISO } = require('./util');

function notify(userId, { type, title, body, link }) {
  if (!userId) return;
  const db = getDb();
  db.prepare(`INSERT INTO notifications (user_id, type, title, body, link, read_at, created_at)
              VALUES (?, ?, ?, ?, ?, NULL, ?)`)
    .run(userId, type, title, body || null, link || null, nowISO());

  // Push no celular (melhor-esforço): nunca quebra a notificação interna
  try {
    const { sendPushToUser } = require('./push');
    Promise.resolve(sendPushToUser(userId, {
      type, title, body: body || '', link: link || '#/dashboard',
    })).catch(() => { /* push falhou; notificação interna já está gravada */ });
  } catch { /* push indisponível; segue o jogo */ }
}

// Notifica todos os administradores ativos (fila de pendências)
function notifyAdmins(payload) {
  const db = getDb();
  const admins = db.prepare(`SELECT id FROM users WHERE role = 'admin' AND status = 'ativo'`).all();
  for (const a of admins) notify(a.id, payload);
}

module.exports = { notify, notifyAdmins };
