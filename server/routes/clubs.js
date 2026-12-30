'use strict';
// ============================================================
// APP CCAF — Clubes
// Isolamento: dirigente/jogador acessam APENAS o próprio clube.
// Campos oficiais protegidos: dirigente altera somente via
// solicitação aprovada pela CCAF (change-requests).
// ============================================================
const fs = require('fs');
const path = require('path');
const { getDb } = require('../lib/db');
const { nowISO, escapeLike, sniffMime, MIME_EXT, randomHex, OFFICIAL_FIELDS } = require('../lib/util');
const audit = require('../lib/audit');
const { notify } = require('../lib/notify');
const { HttpError, can } = require('../lib/http');
const config = require('../lib/env');
const { mapClub, mapClubPublic } = require('../lib/maps');
const { buildFichaClube } = require('../lib/fichas');

function clubRow(id) { return getDb().prepare('SELECT * FROM clubs WHERE id = ?').get(id); }

// Verifica se o usuário pode ver o clube (admin/auxiliar: todos; dirigente/jogador: somente o próprio)
function assertCanSeeClub(user, club) {
  if (!club) throw new HttpError(404, 'nao_encontrado', 'Clube não encontrado.');
  if (user.role === 'admin' || user.role === 'auxiliar') return;
  if (user.club_id === club.id) return;
  throw new HttpError(404, 'nao_encontrado', 'Clube não encontrado.');
}

function register(app) {
  // ---- Lista de clubes ----
  app.get('/api/v1/clubs', (ctx) => {
    const db = getDb();
    const u = ctx.user;
    if (u.role === 'admin' || u.role === 'auxiliar') {
      let sql = 'SELECT * FROM clubs WHERE 1=1';
      const params = [];
      if (ctx.query.status) { sql += ' AND status = ?'; params.push(ctx.query.status); }
      if (ctx.query.q) { sql += " AND (name LIKE ? ESCAPE '\\' OR official_name LIKE ? ESCAPE '\\' OR abbreviation LIKE ? ESCAPE '\\')"; const like = `%${escapeLike(ctx.query.q)}%`; params.push(like, like, like); }
      sql += ' ORDER BY name COLLATE NOCASE';
      return db.prepare(sql).all(...params).map(mapClub);
    }
    // dirigente / jogador: apenas o próprio clube
    if (!u.club_id) return [];
    const c = clubRow(u.club_id);
    return c ? [mapClub(c)] : [];
  });

  // ---- Cadastrar clube (administração) ----
  app.post('/api/v1/clubs', { perm: 'clubs.manage' }, (ctx) => {
    const b = ctx.body || {};
    const db = getDb();
    if (!b.official_name || !b.name || !b.abbreviation) {
      throw new HttpError(400, 'dados_incompletos', 'Informe nome oficial, nome de uso e sigla.');
    }
    const info = db.prepare(`INSERT INTO clubs
      (name, official_name, abbreviation, cnpj, modality, city, state, founded_year, colors,
       phone, email, address, website, description, status, is_test, created_at, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pendente', ?, ?, ?)`)
      .run(String(b.name).trim(), String(b.official_name).trim(), String(b.abbreviation).trim().toUpperCase(),
           b.cnpj || null, b.modality || 'Futebol de Campo', b.city || null, b.state || null,
           b.founded_year || null, b.colors || null, b.phone || null, b.email || null, b.address || null,
           b.website || null, b.description || null, b.is_test ? 1 : 0, nowISO(), ctx.user.id);
    audit.log(ctx.user.id, 'clube.criado', 'clubs', info.lastInsertRowid, {
      nome: String(b.name).trim(), sigla: String(b.abbreviation).trim().toUpperCase(), situacao: 'pendente',
    }, ctx.ip);
    return mapClub(clubRow(info.lastInsertRowid));
  });

  // ---- Detalhe do clube ----
  app.get('/api/v1/clubs/:id', (ctx) => {
    const db = getDb();
    const club = clubRow(parseInt(ctx.params.id, 10));
    assertCanSeeClub(ctx.user, club);
    const dirigentes = db.prepare(`SELECT id, ccaf_id, full_name, username, status, created_at FROM users WHERE club_id = ? AND role = 'dirigente' ORDER BY full_name`).all(club.id);
    const playersCount = db.prepare('SELECT COUNT(*) AS c FROM players WHERE club_id = ?').get(club.id).c;
    const competitions = db.prepare(`SELECT c.id, c.name, c.season, c.status, cc.status AS inscricao
      FROM competition_clubs cc JOIN competitions c ON c.id = cc.competition_id
      WHERE cc.club_id = ? ORDER BY c.created_at DESC`).all(club.id);
    return { ...mapClub(club), dirigentes, players_count: playersCount, competitions };
  });

  // ---- Atualizar clube (admin: tudo; dirigente: apenas campos livres do próprio clube) ----
  app.patch('/api/v1/clubs/:id', (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const club = clubRow(id);
    assertCanSeeClub(ctx.user, club);
    const b = ctx.body || {};
    const isAdmin = ctx.user.role === 'admin' || ctx.user.role === 'auxiliar';
    const allowed = isAdmin ? [...OFFICIAL_FIELDS, 'phone', 'email', 'address', 'website', 'description'] : ['phone', 'email', 'address', 'website', 'description'];
    const changes = {};
    for (const f of allowed) {
      if (b[f] === undefined) continue;
      const v = f === 'founded_year' ? (b[f] ? parseInt(b[f], 10) : null) : b[f];
      if (String(v ?? '') !== String(club[f] ?? '')) changes[f] = { de: club[f] ?? null, para: v };
      db.prepare(`UPDATE clubs SET ${f} = ? WHERE id = ?`).run(v, id);
    }
    if (Object.keys(changes).length) {
      audit.log(ctx.user.id, 'clube.atualizado', 'clubs', id, { nome: club.name, campos: changes }, ctx.ip);
    }
    return mapClub(clubRow(id));
  });

  // ---- Alterar situação cadastral (administração) ----
  app.post('/api/v1/clubs/:id/status', { perm: 'clubs.manage' }, (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const club = clubRow(id);
    if (!club) throw new HttpError(404, 'nao_encontrado', 'Clube não encontrado.');
    const status = ctx.body?.status;
    if (!['pendente', 'ativo', 'suspenso', 'inativo'].includes(status)) {
      throw new HttpError(400, 'situacao_invalida', 'Situação inválida.');
    }
    db.prepare('UPDATE clubs SET status = ? WHERE id = ?').run(status, id);
    audit.log(ctx.user.id, 'clube.situacao_alterada', 'clubs', id, { nome: club.name, de: club.status, para: status }, ctx.ip);
    if (status === 'ativo') {
      const dirs = db.prepare(`SELECT id FROM users WHERE club_id = ? AND role = 'dirigente'`).all(id);
      for (const d of dirs) notify(d.id, { type: 'clube', title: 'Clube ativado', body: `${club.name} foi aprovado e ativado pela CCAF.`, link: '#/meu-clube' });
    }
    return mapClub(clubRow(id));
  });

  // ---- Escudo do clube: CCAF (clubs.manage) ou dirigente do próprio clube ----
  function assertCanManageShield(user, club) {
    if (!club) throw new HttpError(404, 'nao_encontrado', 'Clube não encontrado.');
    if (can(user, 'clubs.manage')) return;
    if (user.role === 'dirigente' && user.club_id === club.id) return;
    throw new HttpError(403, 'sem_permissao', 'Você não pode alterar o escudo deste clube.');
  }
  function removeShieldFile(rel) {
    if (!rel) return;
    try { fs.unlinkSync(path.join(config.UPLOAD_DIR, rel)); } catch {}
  }

  app.post('/api/v1/clubs/:id/shield', (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const club = clubRow(id);
    assertCanManageShield(ctx.user, club);
    const data = (ctx.body?.data_base64 || '');
    let buf;
    try { buf = Buffer.from(data, 'base64'); } catch { buf = null; }
    const mime = sniffMime(buf);
    if (!mime || !mime.startsWith('image/')) throw new HttpError(400, 'arquivo_invalido', 'Envie uma imagem PNG, JPG ou WebP válida.');
    if (buf.length > config.MAX_IMAGE_MB * 1024 * 1024) throw new HttpError(413, 'arquivo_grande', `Imagem acima de ${config.MAX_IMAGE_MB} MB.`);
    const rel = `clubs/${randomHex(12)}.${MIME_EXT[mime]}`;
    fs.mkdirSync(path.join(config.UPLOAD_DIR, 'clubs'), { recursive: true });
    fs.writeFileSync(path.join(config.UPLOAD_DIR, rel), buf);
    db.prepare('UPDATE clubs SET shield_path = ? WHERE id = ?').run(rel, id);
    if (club.shield_path && club.shield_path !== rel) removeShieldFile(club.shield_path);
    audit.log(ctx.user.id, 'clube.atualizado', 'clubs', id, { nome: club.name, campos: { escudo: { de: club.shield_path ?? null, para: rel } } }, ctx.ip);
    return mapClub(clubRow(id));
  });

  app.delete('/api/v1/clubs/:id/shield', (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const club = clubRow(id);
    assertCanManageShield(ctx.user, club);
    db.prepare('UPDATE clubs SET shield_path = NULL WHERE id = ?').run(id);
    removeShieldFile(club.shield_path);
    audit.log(ctx.user.id, 'clube.atualizado', 'clubs', id, { nome: club.name, campos: { escudo: { de: club.shield_path ?? null, para: null } } }, ctx.ip);
    return mapClub(clubRow(id));
  });

  // ---- Ficha institucional em PDF ----
  app.get('/api/v1/clubs/:id/sheet.pdf', (ctx) => {
    const club = clubRow(parseInt(ctx.params.id, 10));
    assertCanSeeClub(ctx.user, club);
    const pdf = buildFichaClube(club);
    ctx.file(pdf, 'application/pdf', { filename: `ficha-${club.abbreviation.toLowerCase()}.pdf`, inline: true });
  });
}

module.exports = { register, assertCanSeeClub, clubRow };
