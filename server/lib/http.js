'use strict';
// ============================================================
// APP CCAF — Roteador HTTP + middleware de autenticação/permissões
// Implementação própria, sem dependências externas.
// ============================================================
const crypto = require('crypto');
const { getDb } = require('./db');
const { nowISO } = require('./util');
const { sha256 } = require('./passwords');
const config = require('./env');

class HttpError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}

// Todas as permissões granulares (auxiliares CCAF)
const ALL_PERMS = [
  'clubs.manage', 'players.manage', 'competitions.manage', 'matches.manage',
  'sheets.fill', 'results.homologate', 'transfers.manage', 'audit.view', 'users.manage',
];

function parsePerms(user) {
  if (!user) return [];
  if (user.role === 'admin') return ALL_PERMS;
  if (user.role === 'auxiliar') {
    try { return JSON.parse(user.permissions || '[]').filter(p => ALL_PERMS.includes(p)); }
    catch { return []; }
  }
  return [];
}

function can(user, perm) {
  return user && parsePerms(user).includes(perm);
}

// ---------- Rate limit simples em memória (proteção de login) ----------
const attempts = new Map(); // key -> {count, until}
const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 10;
function checkRateLimit(key) {
  const rec = attempts.get(key);
  if (!rec) return true;
  if (rec.until && Date.now() < rec.until) return false;
  if (rec.until && Date.now() >= rec.until) { attempts.delete(key); return true; }
  return true;
}
function registerFail(key) {
  const rec = attempts.get(key) || { count: 0, until: 0 };
  rec.count += 1;
  if (rec.count >= MAX_ATTEMPTS) {
    rec.until = Date.now() + LOCK_MINUTES * 60 * 1000;
    rec.count = 0;
  }
  attempts.set(key, rec);
}
function clearFails(key) { attempts.delete(key); }

// ---------- Sessões ----------
function createSession(userId, ip, userAgent) {
  const db = getDb();
  const token = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + config.TOKEN_TTL_DAYS * 86400 * 1000).toISOString();
  db.prepare(`INSERT INTO sessions (token_hash, user_id, ip, user_agent, created_at, expires_at)
              VALUES (?, ?, ?, ?, ?, ?)`)
    .run(sha256(token), userId, ip || null, (userAgent || '').slice(0, 200), nowISO(), expires);
  return token;
}

function resolveUser(req) {
  const header = req.headers['authorization'] || '';
  const m = /^Bearer\s+(.+)$/i.exec(header);
  if (!m) return null;
  const db = getDb();
  const row = db.prepare(`
    SELECT u.*, s.id AS session_id, s.expires_at AS session_expires
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?`).get(sha256(m[1].trim()));
  if (!row) return null;
  if (row.session_expires <= nowISO()) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(row.session_id);
    return null;
  }
  if (row.status !== 'ativo') {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.id);
    return null;
  }
  return row;
}

function destroySessions(userId) {
  getDb().prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

// ---------- Roteador ----------
function compilePattern(pattern) {
  const names = [];
  const regex = new RegExp('^' + pattern.replace(/:[A-Za-z_]+/g, (p) => {
    names.push(p.slice(1));
    return '([^/]+)';
  }) + '$');
  return { regex, names };
}

function createApp() {
  const routes = [];

  function add(method, pattern, opts, handler) {
    if (typeof opts === 'function') { handler = opts; opts = {}; }
    const { regex, names } = compilePattern(pattern);
    routes.push({ method: method.toUpperCase(), regex, names, opts, handler });
  }

  async function readBody(req) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      req.on('data', (c) => {
        size += c.length;
        if (size > (config.MAX_UPLOAD_MB + 1) * 1024 * 1024) {
          reject(new HttpError(413, 'arquivo_grande', 'Conteúdo excedeu o tamanho máximo.'));
          req.destroy();
          return;
        }
        chunks.push(c);
      });
      req.on('end', () => {
        if (!chunks.length) return resolve(null);
        const raw = Buffer.concat(chunks).toString('utf8');
        if (!raw.trim()) return resolve(null);
        try { resolve(JSON.parse(raw)); }
        catch { reject(new HttpError(400, 'json_invalido', 'Corpo da requisição não é um JSON válido.')); }
      });
      req.on('error', reject);
    });
  }

  async function dispatch(req, res, pathname, query) {
    const ip = req.socket.remoteAddress || '';
    for (const route of routes) {
      if (route.method !== req.method && !(route.method === 'GET' && req.method === 'HEAD')) continue;
      const m = route.regex.exec(pathname);
      if (!m) continue;
      const params = {};
      route.names.forEach((n, i) => { params[n] = decodeURIComponent(m[i + 1]); });

      const opts = route.opts || {};
      let user = null;
      if (opts.auth !== false) {
        user = resolveUser(req);
        if (!user) throw new HttpError(401, 'nao_autenticado', 'Sessão inválida ou expirada. Faça login novamente.');
        if (user.must_change_password && !opts.pendingPasswordOk) {
          throw new HttpError(403, 'troca_senha_obrigatoria', 'É obrigatório trocar a senha temporária antes de continuar.');
        }
        if (opts.roles && !opts.roles.includes(user.role)) {
          throw new HttpError(403, 'sem_permissao', 'Você não tem permissão para esta operação.');
        }
        if (opts.perm && !can(user, opts.perm)) {
          throw new HttpError(403, 'sem_permissao', 'Você não tem permissão para esta operação.');
        }
      }

      const body = (req.method === 'POST' || req.method === 'PATCH' || req.method === 'PUT') ? await readBody(req) : null;
      const ctx = {
        req, res, params, query, body, user, ip,
        send: (obj, status = 200) => {
          const payload = JSON.stringify(obj);
          res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(payload);
        },
        file: (buffer, mime, { filename = null, inline = false } = {}) => {
          res.writeHead(200, {
            'Content-Type': mime,
            'Content-Length': buffer.length,
            'Content-Disposition': `${inline ? 'inline' : 'attachment'}${filename ? `; filename="${filename}"` : ''}`,
            'X-Content-Type-Options': 'nosniff',
          });
          res.end(buffer);
        },
      };
      const result = await route.handler(ctx);
      if (result !== undefined && !res.writableEnded) ctx.send(result);
      return;
    }
    throw new HttpError(404, 'rota_nao_encontrada', `Rota não encontrada: ${req.method} ${pathname}`);
  }

  return {
    get: (p, o, h) => add('GET', p, o, h),
    post: (p, o, h) => add('POST', p, o, h),
    patch: (p, o, h) => add('PATCH', p, o, h),
    delete: (p, o, h) => add('DELETE', p, o, h),
    dispatch, readBody,
    ratelimit: { checkRateLimit, registerFail, clearFails },
    createSession, destroySessions, parsePerms, can, ALL_PERMS,
  };
}

module.exports = { createApp, HttpError, parsePerms, can, ALL_PERMS };
