'use strict';
// ============================================================
// APP CCAF — Autenticação
// Login por identificador CCAF OU nome de usuário + senha.
// Sem e-mail: recuperação de senha é solicitada no aplicativo e
// tratada pela administração (fluxo interno).
// ============================================================
const { getDb } = require('../lib/db');
const { nowISO, ROLE_LABEL } = require('../lib/util');
const { hashPassword, verifyPassword, passwordPolicyOk } = require('../lib/passwords');
const audit = require('../lib/audit');
const { notify, notifyAdmins } = require('../lib/notify');
const { HttpError } = require('../lib/http');
const config = require('../lib/env');
const { mapUser } = require('../lib/maps');
const { generateSecret, verifyTotp } = require('../lib/totp');
const { qrSvg } = require('../lib/qrcode');
const { sha256 } = require('../lib/passwords');

function userWithClub(row) {
  const db = getDb();
  let clubName = null;
  if (row && row.club_id) {
    const c = db.prepare('SELECT name FROM clubs WHERE id = ?').get(row.club_id);
    clubName = c ? c.name : null;
  }
  return mapUser(row, { clubName });
}

function register(app) {
  const rl = app.ratelimit;

  // ---- Login ----
  app.post('/api/v1/auth/login', { auth: false }, (ctx) => {
    const { identifier, password } = ctx.body || {};
    const ident = String(identifier || '').trim();
    if (!ident || !password) throw new HttpError(400, 'dados_incompletos', 'Informe o identificador CCAF (ou nome de usuário) e a senha.');

    const key = `${ident.toLowerCase()}|${ctx.ip}`;
    if (!rl.checkRateLimit(key)) {
      throw new HttpError(429, 'muitas_tentativas', 'Muitas tentativas. Aguarde alguns minutos e tente novamente.');
    }

    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE username = ? OR ccaf_id = ?')
      .get(ident.toLowerCase(), ident.toUpperCase());

    const genericFail = () => { rl.registerFail(key); throw new HttpError(401, 'credenciais_invalidas', 'Credenciais inválidas.'); };
    if (!user) genericFail();
    if (!verifyPassword(password, user.password_hash, user.password_salt)) genericFail();

    rl.clearFails(key);

    if (user.status === 'bloqueado') throw new HttpError(401, 'conta_bloqueada', 'Conta bloqueada. Procure a administração da CCAF.');
    if (user.status === 'inativo') throw new HttpError(401, 'conta_inativa', 'Conta desativada. Procure a administração da CCAF.');

    // Expiração da credencial temporária
    if (user.must_change_password && user.temp_generated_at) {
      const expires = new Date(new Date(user.temp_generated_at).getTime() + config.TEMP_PASSWORD_TTL_DAYS * 86400 * 1000);
      if (Date.now() > expires.getTime()) {
        audit.log(user.id, 'auth.credencial_expirada', 'users', user.id, { ccaf_id: user.ccaf_id }, ctx.ip);
        throw new HttpError(401, 'credencial_expirada', 'Sua credencial temporária expirou. Solicite uma nova credencial à administração da CCAF.');
      }
    }

    // Dois fatores (quando ativado)
    if (user.totp_enabled) {
      const code = ctx.body?.totp;
      if (!code) throw new HttpError(401, 'totp_necessario', 'Informe o código de verificação do aplicativo autenticador.');
      if (!verifyTotp(user.totp_secret, code)) {
        rl.registerFail(key);
        throw new HttpError(401, 'totp_invalido', 'Código de verificação inválido.');
      }
    }

    const token = app.createSession(user.id, ctx.ip, ctx.req.headers['user-agent']);
    db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(nowISO(), user.id);
    audit.log(user.id, 'auth.login', 'users', user.id, { ccaf_id: user.ccaf_id, role: user.role }, ctx.ip);

    return {
      token,
      user: userWithClub(user),
      must_change_password: !!user.must_change_password,
    };
  });

  // ---- Sessão atual ----
  app.get('/api/v1/auth/me', { pendingPasswordOk: true }, (ctx) => {
    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(ctx.user.id);
    const unread = db.prepare('SELECT COUNT(*) AS c FROM messages WHERE recipient_id = ? AND read_at IS NULL').get(ctx.user.id).c;
    const unreadNotif = db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read_at IS NULL').get(ctx.user.id).c;
    return { user: userWithClub(user), unread_messages: unread, unread_notifications: unreadNotif };
  });

  // ---- Logout ----
  app.post('/api/v1/auth/logout', { pendingPasswordOk: true }, (ctx) => {
    const header = ctx.req.headers['authorization'] || '';
    const m = /^Bearer\s+(.+)$/i.exec(header);
    if (m) getDb().prepare('DELETE FROM sessions WHERE token_hash = ?').run(require('../lib/passwords').sha256(m[1].trim()));
    audit.log(ctx.user.id, 'auth.logout', 'users', ctx.user.id, null, ctx.ip);
    return { ok: true };
  });


  // ---- Dois fatores (TOTP) ----
  app.post('/api/v1/auth/2fa/setup', (ctx) => {
    const db = getDb();
    const secret = generateSecret();
    db.prepare('UPDATE users SET totp_secret = ? WHERE id = ?').run(secret, ctx.user.id);
    const otpauth = `otpauth://totp/CCAF:${encodeURIComponent(ctx.user.username)}?secret=${secret}&issuer=CCAF`;
    return { secret, otpauth, qr_svg: qrSvg(otpauth, { size: 200 }) };
  });
  app.post('/api/v1/auth/2fa/enable', (ctx) => {
    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(ctx.user.id);
    if (!user.totp_secret) throw new HttpError(400, 'sem_segredo', 'Gere o código de configuração primeiro.');
    if (!verifyTotp(user.totp_secret, ctx.body?.code)) {
      throw new HttpError(400, 'totp_invalido', 'Código inválido. Confira o aplicativo autenticador.');
    }
    db.prepare('UPDATE users SET totp_enabled = 1 WHERE id = ?').run(ctx.user.id);
    audit.log(ctx.user.id, 'auth.2fa_ativado', 'users', ctx.user.id, null, ctx.ip);
    return { ok: true, totp_enabled: true };
  });
  app.post('/api/v1/auth/2fa/disable', (ctx) => {
    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(ctx.user.id);
    if (!verifyPassword(ctx.body?.password || '', user.password_hash, user.password_salt)) {
      throw new HttpError(400, 'senha_invalida', 'Senha incorreta.');
    }
    if (user.totp_enabled && !verifyTotp(user.totp_secret, ctx.body?.code)) {
      throw new HttpError(400, 'totp_invalido', 'Código de verificação inválido.');
    }
    db.prepare('UPDATE users SET totp_enabled = 0, totp_secret = NULL WHERE id = ?').run(ctx.user.id);
    audit.log(ctx.user.id, 'auth.2fa_desativado', 'users', ctx.user.id, null, ctx.ip);
    return { ok: true, totp_enabled: false };
  });

  // ---- Meus dispositivos (sessões) ----
  app.get('/api/v1/auth/sessions', { pendingPasswordOk: true }, (ctx) => {
    const db = getDb();
    const header = ctx.req.headers['authorization'] || '';
    const m = /^Bearer\s+(.+)$/i.exec(header);
    const currentHash = m ? sha256(m[1].trim()) : null;
    return db.prepare(`SELECT id, ip, user_agent, created_at, expires_at, token_hash
      FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY created_at DESC`)
      .all(ctx.user.id, nowISO())
      .map(s => ({ id: s.id, ip: s.ip, user_agent: s.user_agent,
        created_at: s.created_at, expires_at: s.expires_at, atual: s.token_hash === currentHash }));
  });
  app.delete('/api/v1/auth/sessions/:id', { pendingPasswordOk: true }, (ctx) => {
    const info = getDb().prepare('DELETE FROM sessions WHERE id = ? AND user_id = ?')
      .run(parseInt(ctx.params.id, 10), ctx.user.id);
    if (!info.changes) throw new HttpError(404, 'nao_encontrado', 'Sessão não encontrada.');
    audit.log(ctx.user.id, 'auth.sessao_encerrada', 'users', ctx.user.id, { sessao: ctx.params.id }, ctx.ip);
    return { ok: true };
  });
  app.post('/api/v1/auth/sessions/revoke-others', { pendingPasswordOk: true }, (ctx) => {
    const header = ctx.req.headers['authorization'] || '';
    const m = /^Bearer\s+(.+)$/i.exec(header);
    const currentHash = m ? sha256(m[1].trim()) : '';
    const info = getDb().prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?')
      .run(ctx.user.id, currentHash);
    audit.log(ctx.user.id, 'auth.sessoes_revogadas', 'users', ctx.user.id, { total: info.changes }, ctx.ip);
    return { ok: true, encerradas: info.changes };
  });

  // ---- Troca de senha (obrigatória no 1º acesso / voluntária) ----
  app.post('/api/v1/auth/change-password', { pendingPasswordOk: true }, (ctx) => {
    const { current_password, new_password } = ctx.body || {};
    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(ctx.user.id);
    if (!user) throw new HttpError(401, 'nao_autenticado', 'Sessão inválida.');
    if (!current_password || !new_password) throw new HttpError(400, 'dados_incompletos', 'Informe a senha atual e a nova senha.');
    if (!verifyPassword(current_password, user.password_hash, user.password_salt)) {
      throw new HttpError(400, 'senha_atual_invalida', 'A senha atual informada está incorreta.');
    }
    if (!passwordPolicyOk(new_password)) {
      throw new HttpError(400, 'senha_fraca', 'A nova senha deve ter no mínimo 8 caracteres, com pelo menos uma letra e um número.');
    }
    if (verifyPassword(new_password, user.password_hash, user.password_salt)) {
      throw new HttpError(400, 'senha_igual', 'A nova senha deve ser diferente da senha atual.');
    }
    const { hash, salt } = hashPassword(new_password);
    db.prepare('UPDATE users SET password_hash = ?, password_salt = ?, must_change_password = 0, temp_generated_at = NULL WHERE id = ?')
      .run(hash, salt, user.id);
    // Encerra outras sessões (mantém apenas a atual)
    const header = ctx.req.headers['authorization'] || '';
    const m = /^Bearer\s+(.+)$/i.exec(header);
    if (m) {
      const keep = require('../lib/passwords').sha256(m[1].trim());
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(user.id, keep);
    }
    audit.log(user.id, 'auth.troca_senha', 'users', user.id, { primeiro_acesso: !!user.must_change_password }, ctx.ip);
    return { ok: true, must_change_password: false };
  });

  // ---- Solicitação interna de recuperação de senha (sem e-mail) ----
  app.post('/api/v1/auth/recover-request', { auth: false }, (ctx) => {
    const { identifier } = ctx.body || {};
    const ident = String(identifier || '').trim();
    if (!ident) throw new HttpError(400, 'dados_incompletos', 'Informe seu identificador CCAF ou nome de usuário.');
    const db = getDb();
    const user = db.prepare(`SELECT * FROM users WHERE username = ? OR ccaf_id = ? AND 1=1`).get(ident.toLowerCase(), ident.toUpperCase());
    if (user && ['ativo', 'bloqueado'].includes(user.status)) {
      const pend = db.prepare(`SELECT COUNT(*) AS c FROM password_reset_requests WHERE user_id = ? AND status = 'pendente'`).get(user.id).c;
      if (pend === 0) {
        db.prepare(`INSERT INTO password_reset_requests (user_id, status, requested_at) VALUES (?, 'pendente', ?)`)
          .run(user.id, nowISO());
        audit.log(user.id, 'recuperacao.solicitada', 'users', user.id, { ccaf_id: user.ccaf_id }, ctx.ip);
        notifyAdmins({
          type: 'recuperacao', title: 'Solicitação de recuperação de senha',
          body: `${user.full_name} (${user.ccaf_id}) solicitou redefinição de senha.`,
          link: '#/administracao?tab=recuperacoes',
        });
      }
    }
    // Resposta genérica: não revela existência da conta
    return {
      ok: true,
      message: 'Solicitação registrada. A administração da CCAF analisará e entregará uma nova credencial temporária.',
    };
  });
}

module.exports = { register };
