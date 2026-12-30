'use strict';
// ============================================================
// APP CCAF — Administração de contas
// A CCAF cria, distribui e administra TODAS as contas:
// administradores, auxiliares, dirigentes e jogadores.
// Credenciais temporárias individuais, bloqueio, reativação,
// permissões e fila de recuperação de senha.
// ============================================================
const { getDb } = require('../lib/db');
const { nowISO, nextCcafId, validUsername, ROLE_LABEL, escapeLike } = require('../lib/util');
const { hashPassword, generateTempPassword } = require('../lib/passwords');
const audit = require('../lib/audit');
const { notify } = require('../lib/notify');
const { HttpError, ALL_PERMS } = require('../lib/http');
const { mapUser } = require('../lib/maps');

function userRow(id) { return getDb().prepare('SELECT * FROM users WHERE id = ?').get(id); }

function clubNameOf(clubId) {
  if (!clubId) return null;
  const c = getDb().prepare('SELECT name FROM clubs WHERE id = ?').get(clubId);
  return c ? c.name : null;
}

function respondUser(u) { return mapUser(u, { clubName: clubNameOf(u.club_id) }); }

function register(app) {
  // ---- Lista de usuários (administração) ----
  app.get('/api/v1/users', { perm: 'users.manage' }, (ctx) => {
    const db = getDb();
    const { role, status, q, club_id } = ctx.query;
    let sql = 'SELECT * FROM users WHERE 1=1';
    const params = [];
    if (role) { sql += ' AND role = ?'; params.push(role); }
    if (status) { sql += ' AND status = ?'; params.push(status); }
    if (club_id) { sql += ' AND club_id = ?'; params.push(parseInt(club_id, 10)); }
    if (q) { sql += " AND (full_name LIKE ? ESCAPE '\\' OR username LIKE ? ESCAPE '\\' OR ccaf_id LIKE ? ESCAPE '\\')"; const like = `%${escapeLike(q)}%`; params.push(like, like, like); }
    sql += ' ORDER BY created_at DESC LIMIT 500';
    return db.prepare(sql).all(...params).map(respondUser);
  });

  // ---- Criar usuário + credencial temporária individual ----
  app.post('/api/v1/users', { perm: 'users.manage' }, (ctx) => {
    const b = ctx.body || {};
    const db = getDb();
    const role = b.role;
    if (!['admin', 'auxiliar', 'dirigente', 'jogador'].includes(role)) {
      throw new HttpError(400, 'perfil_invalido', 'Perfil inválido. Use: admin, auxiliar, dirigente ou jogador.');
    }
    if (!b.full_name || !String(b.full_name).trim()) throw new HttpError(400, 'nome_obrigatorio', 'Informe o nome completo.');
    const username = String(b.username || '').trim().toLowerCase();
    if (!validUsername(username)) throw new HttpError(400, 'usuario_invalido', 'Nome de usuário inválido (3–30 caracteres: letras, números, ponto, hífen ou underline).');
    if (db.prepare('SELECT id FROM users WHERE username = ?').get(username)) {
      throw new HttpError(409, 'usuario_existente', 'Este nome de usuário já está em uso.');
    }

    let clubId = null, playerId = null;
    if (role === 'dirigente') {
      clubId = parseInt(b.club_id, 10);
      const club = clubId && db.prepare('SELECT id FROM clubs WHERE id = ?').get(clubId);
      if (!club) throw new HttpError(400, 'clube_obrigatorio', 'Selecione o clube do dirigente.');
    }
    if (role === 'jogador') {
      playerId = parseInt(b.player_id, 10);
      const player = playerId && db.prepare('SELECT * FROM players WHERE id = ?').get(playerId);
      if (!player) throw new HttpError(400, 'jogador_obrigatorio', 'Selecione o jogador vinculado a esta conta.');
      clubId = player.club_id || null;
    }

    let permissions = [];
    if (role === 'auxiliar') {
      permissions = Array.isArray(b.permissions) ? b.permissions.filter(p => ALL_PERMS.includes(p)) : [];
      if (!permissions.length) throw new HttpError(400, 'permissoes_obrigatorias', 'Defina ao menos uma permissão para o auxiliar.');
    }
    if (role === 'admin') permissions = [];

    const ccafId = nextCcafId(db, role);
    const tempPassword = generateTempPassword();
    const { hash, salt } = hashPassword(tempPassword);

    const info = db.prepare(`INSERT INTO users
      (ccaf_id, username, password_hash, password_salt, full_name, email, role, club_id, player_id,
       permissions, status, must_change_password, temp_generated_at, created_at, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ativo', 1, ?, ?, ?)`)
      .run(ccafId, username, hash, salt, String(b.full_name).trim(), b.email || null, role,
           clubId, playerId, JSON.stringify(permissions), nowISO(), nowISO(), ctx.user.id);

    audit.log(ctx.user.id, 'user.criado', 'users', info.lastInsertRowid, {
      ccaf_id: ccafId, username, role, clube: clubNameOf(clubId), perfil: ROLE_LABEL[role],
    }, ctx.ip);

    const u = userRow(info.lastInsertRowid);
    return {
      user: respondUser(u),
      // A credencial temporária é exibida UMA única vez para a administração.
      credencial_temporaria: { identificador: ccafId, usuario: username, senha: tempPassword },
      aviso: 'Entregue a credencial diretamente ao responsável. O sistema exigirá a troca da senha no primeiro acesso.',
    };
  });

  // ---- Detalhe do usuário ----
  app.get('/api/v1/users/:id', { perm: 'users.manage' }, (ctx) => {
    const u = userRow(parseInt(ctx.params.id, 10));
    if (!u) throw new HttpError(404, 'nao_encontrado', 'Usuário não encontrado.');
    return respondUser(u);
  });

  // ---- Atualizar cadastro / permissões ----
  app.patch('/api/v1/users/:id', { perm: 'users.manage' }, (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const u = userRow(id);
    if (!u) throw new HttpError(404, 'nao_encontrado', 'Usuário não encontrado.');
    const b = ctx.body || {};
    const changes = {};

    if (b.full_name !== undefined && String(b.full_name).trim()) {
      db.prepare('UPDATE users SET full_name = ? WHERE id = ?').run(String(b.full_name).trim(), id);
      changes.full_name = true;
    }
    if (b.email !== undefined) {
      db.prepare('UPDATE users SET email = ? WHERE id = ?').run(b.email || null, id);
      changes.email = true;
    }
    if (b.permissions !== undefined && u.role === 'auxiliar') {
      const perms = Array.isArray(b.permissions) ? b.permissions.filter(p => ALL_PERMS.includes(p)) : [];
      db.prepare('UPDATE users SET permissions = ? WHERE id = ?').run(JSON.stringify(perms), id);
      changes.permissions = perms;
    }
    audit.log(ctx.user.id, u.role === 'auxiliar' && changes.permissions ? 'user.permissao_alterada' : 'user.atualizado',
      'users', id, { ccaf_id: u.ccaf_id, campos: Object.keys(changes) }, ctx.ip);
    return respondUser(userRow(id));
  });

  // ---- Regenerar credencial temporária ----
  app.post('/api/v1/users/:id/regenerate-credential', { roles: ['admin'] }, (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const u = userRow(id);
    if (!u) throw new HttpError(404, 'nao_encontrado', 'Usuário não encontrado.');
    if (u.role === 'admin' && u.id !== ctx.user.id) {
      const admins = db.prepare(`SELECT COUNT(*) AS c FROM users WHERE role='admin' AND status='ativo' AND id != ?`).get(id).c;
      // permitido: a administração controla todas as contas
    }
    const tempPassword = generateTempPassword();
    const { hash, salt } = hashPassword(tempPassword);
    db.prepare(`UPDATE users SET password_hash = ?, password_salt = ?, must_change_password = 1, temp_generated_at = ? WHERE id = ?`)
      .run(hash, salt, nowISO(), id);
    app.destroySessions(id);
    audit.log(ctx.user.id, 'user.credencial_regenerada', 'users', id, { ccaf_id: u.ccaf_id, perfil: u.role }, ctx.ip);
    notify(id, { type: 'conta', title: 'Nova credencial temporária', body: 'A administração da CCAF emitiu uma nova credencial temporária para sua conta. Ela será entregue diretamente a você.', link: '#/perfil' });
    return {
      ok: true,
      credencial_temporaria: { identificador: u.ccaf_id, usuario: u.username, senha: tempPassword },
      aviso: 'Entregue a credencial diretamente ao responsável. O sistema exigirá a troca da senha no próximo acesso.',
    };
  });

  // ---- Bloquear / reativar ----
  app.post('/api/v1/users/:id/block', { perm: 'users.manage' }, (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const u = userRow(id);
    if (!u) throw new HttpError(404, 'nao_encontrado', 'Usuário não encontrado.');
    if (u.id === ctx.user.id) throw new HttpError(400, 'auto_bloqueio', 'Você não pode bloquear a própria conta.');
    db.prepare(`UPDATE users SET status = 'bloqueado' WHERE id = ?`).run(id);
    app.destroySessions(id);
    audit.log(ctx.user.id, 'user.bloqueado', 'users', id, { ccaf_id: u.ccaf_id, perfil: u.role }, ctx.ip);
    return { ok: true, user: respondUser(userRow(id)) };
  });

  app.post('/api/v1/users/:id/unblock', { perm: 'users.manage' }, (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const u = userRow(id);
    if (!u) throw new HttpError(404, 'nao_encontrado', 'Usuário não encontrado.');
    db.prepare(`UPDATE users SET status = 'ativo' WHERE id = ?`).run(id);
    audit.log(ctx.user.id, 'user.reativado', 'users', id, { ccaf_id: u.ccaf_id, perfil: u.role }, ctx.ip);
    return { ok: true, user: respondUser(userRow(id)) };
  });

  // ---- Histórico de acessos de um usuário ----
  app.get('/api/v1/users/:id/access-history', { perm: 'audit.view' }, (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const u = userRow(id);
    if (!u) throw new HttpError(404, 'nao_encontrado', 'Usuário não encontrado.');
    const rows = db.prepare(`SELECT action, details, ip, created_at FROM audit_logs
      WHERE user_id = ? AND action LIKE 'auth.%' ORDER BY created_at DESC LIMIT 300`).all(id);
    return rows.map(r => ({ action: r.action, details: r.details ? JSON.parse(r.details) : null, ip: r.ip, created_at: r.created_at }));
  });

  // ---- Fila de recuperação de senha ----
  app.get('/api/v1/password-reset-requests', { perm: 'users.manage' }, (ctx) => {
    const db = getDb();
    const status = ctx.query.status || null;
    const rows = status
      ? db.prepare(`SELECT p.*, u.full_name, u.ccaf_id, u.username, u.role FROM password_reset_requests p
          JOIN users u ON u.id = p.user_id WHERE p.status = ? ORDER BY p.requested_at DESC LIMIT 200`).all(status)
      : db.prepare(`SELECT p.*, u.full_name, u.ccaf_id, u.username, u.role FROM password_reset_requests p
          JOIN users u ON u.id = p.user_id ORDER BY p.requested_at DESC LIMIT 200`).all();
    return rows.map(r => ({
      id: r.id, user_id: r.user_id, full_name: r.full_name, ccaf_id: r.ccaf_id, username: r.username,
      role: r.role, status: r.status, requested_at: r.requested_at, handled_at: r.handled_at,
    }));
  });

  // ---- Tratar solicitação de recuperação (redefinir ou recusar) ----
  app.post('/api/v1/password-reset-requests/:id/resolve', { roles: ['admin'] }, (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const req = db.prepare('SELECT * FROM password_reset_requests WHERE id = ?').get(id);
    if (!req) throw new HttpError(404, 'nao_encontrado', 'Solicitação não encontrada.');
    if (req.status !== 'pendente') throw new HttpError(400, 'ja_tratada', 'Esta solicitação já foi tratada.');
    const u = userRow(req.user_id);
    if (!u) throw new HttpError(404, 'nao_encontrado', 'Usuário da solicitação não encontrado.');
    const action = ctx.body?.action;

    if (action === 'redefinir') {
      const tempPassword = generateTempPassword();
      const { hash, salt } = hashPassword(tempPassword);
      db.prepare(`UPDATE users SET password_hash = ?, password_salt = ?, must_change_password = 1, temp_generated_at = ? WHERE id = ?`)
        .run(hash, salt, nowISO(), u.id);
      app.destroySessions(u.id);
      db.prepare(`UPDATE password_reset_requests SET status = 'resolvida', handled_by = ?, handled_at = ? WHERE id = ?`)
        .run(ctx.user.id, nowISO(), id);
      audit.log(ctx.user.id, 'recuperacao.redefinida', 'users', u.id, { ccaf_id: u.ccaf_id, solicitacao: id }, ctx.ip);
      notify(u.id, { type: 'conta', title: 'Senha redefinida pela administração', body: 'Sua senha foi redefinida. Utilize a nova credencial temporária entregue pela administração; a troca será exigida no próximo acesso.', link: '#/perfil' });
      return {
        ok: true,
        credencial_temporaria: { identificador: u.ccaf_id, usuario: u.username, senha: tempPassword },
        aviso: 'Entregue a credencial diretamente ao responsável.',
      };
    }

    if (action === 'recusar') {
      db.prepare(`UPDATE password_reset_requests SET status = 'recusada', handled_by = ?, handled_at = ?, note = ? WHERE id = ?`)
        .run(ctx.user.id, nowISO(), ctx.body?.note || null, id);
      audit.log(ctx.user.id, 'recuperacao.recusada', 'users', u.id, { ccaf_id: u.ccaf_id, solicitacao: id }, ctx.ip);
      notify(u.id, { type: 'conta', title: 'Solicitação de recuperação recusada', body: ctx.body?.note || 'Procure a administração da CCAF para mais informações.', link: '#/perfil' });
      return { ok: true };
    }

    throw new HttpError(400, 'acao_invalida', 'Ação inválida. Use: redefinir ou recusar.');
  });
}

module.exports = { register };
