'use strict';
// ============================================================
// APP CCAF — Notificações e Auditoria
// ============================================================
const { getDb } = require('../lib/db');
const { nowISO, escapeLike, pageParams } = require('../lib/util');
const { HttpError } = require('../lib/http');

function register(app) {
  // ---- Notificações do usuário ----
  app.get('/api/v1/notifications', (ctx) => {
    const db = getDb();
    const onlyUnread = ctx.query.unread === '1';
    const limit = Math.min(100, parseInt(ctx.query.limit || '50', 10) || 50);
    const rows = onlyUnread
      ? db.prepare('SELECT * FROM notifications WHERE user_id = ? AND read_at IS NULL ORDER BY created_at DESC LIMIT ?').all(ctx.user.id, limit)
      : db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?').all(ctx.user.id, limit);
    const unread = db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read_at IS NULL').get(ctx.user.id).c;
    return { notifications: rows, unread };
  });

  app.post('/api/v1/notifications/:id/read', (ctx) => {
    const db = getDb();
    db.prepare('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ?').run(nowISO(), parseInt(ctx.params.id, 10), ctx.user.id);
    return { ok: true };
  });

  app.post('/api/v1/notifications/read-all', (ctx) => {
    getDb().prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL').run(nowISO(), ctx.user.id);
    return { ok: true };
  });

  // ---- Auditoria (administração) ----
  app.get('/api/v1/audit/actions', { perm: 'audit.view' }, (ctx) => {
    const rows = getDb().prepare('SELECT DISTINCT action FROM audit_logs ORDER BY action').all();
    return rows.map(r => r.action);
  });

  app.get('/api/v1/audit', { perm: 'audit.view' }, (ctx) => {
    const db = getDb();
    let sql = `SELECT a.*, u.full_name AS user_name, u.ccaf_id AS user_ccaf
      FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id WHERE 1=1`;
    const params = [];
    if (ctx.query.action) { sql += ' AND a.action = ?'; params.push(ctx.query.action); }
    if (ctx.query.user_id) { sql += ' AND a.user_id = ?'; params.push(parseInt(ctx.query.user_id, 10)); }
    if (ctx.query.entity) { sql += ' AND a.entity = ?'; params.push(ctx.query.entity); }
    if (ctx.query.from) { sql += ' AND a.created_at >= ?'; params.push(ctx.query.from); }
    if (ctx.query.to) { sql += ' AND a.created_at <= ?'; params.push(ctx.query.to + 'T23:59:59'); }
    if (ctx.query.q) { sql += " AND (a.details LIKE ? ESCAPE '\\' OR u.full_name LIKE ? ESCAPE '\\')"; const like = `%${escapeLike(ctx.query.q)}%`; params.push(like, like); }
    const { page, size, offset } = pageParams(ctx.query, 30, 100);
    const total = db.prepare(`SELECT COUNT(*) AS c FROM (${sql})`).get(...params).c;
    sql += ' ORDER BY a.created_at DESC LIMIT ? OFFSET ?';
    const rows = db.prepare(sql).all(...params, size, offset);
    return {
      items: rows.map(r => ({ ...r, details: r.details ? JSON.parse(r.details) : null })),
      page, size, total,
    };
  });
}

module.exports = { register };
