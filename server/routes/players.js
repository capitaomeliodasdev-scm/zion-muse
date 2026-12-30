'use strict';
// ============================================================
// APP CCAF — Jogadores
// Cadastro individual e permanente com identificador único.
// Dirigente SOLICITA o cadastro; a CCAF analisa, aprova e cria o
// acesso (com credencial temporária) quando pertinente.
// Isolamento: dirigente vê apenas o elenco do próprio clube
// (e jogadores livres), jogador vê o próprio clube.
// ============================================================
const fs = require('fs');
const path = require('path');
const { getDb } = require('../lib/db');
const config = require('../lib/env');
const { nowISO, nextCcafId, escapeLike, STATUS_LABEL, sniffMime, MIME_EXT, randomHex } = require('../lib/util');
const { hashPassword, generateTempPassword } = require('../lib/passwords');
const audit = require('../lib/audit');
const { notify, notifyAdmins } = require('../lib/notify');
const { HttpError, can } = require('../lib/http');
const { mapPlayer } = require('../lib/maps');
const { assertCanSeeClub } = require('./clubs');
const { qrSvg } = require('../lib/qrcode');

function playerRow(id) { return getDb().prepare('SELECT * FROM players WHERE id = ?').get(id); }
function clubRow(id) { return getDb().prepare('SELECT * FROM clubs WHERE id = ?').get(id); }

function register(app) {
  // ---- Lista de jogadores (com escopo por perfil) ----
  app.get('/api/v1/players', (ctx) => {
    const db = getDb();
    const u = ctx.user;
    const isStaff = u.role === 'admin' || u.role === 'auxiliar';
    const params = [];
    let where = 'WHERE 1=1';

    if (ctx.query.free === '1') {
      // Jogadores livres (sem clube) — visíveis para dirigentes (contratação)
      where += ' AND p.club_id IS NULL AND p.status = ?';
      params.push('ativo');
    } else if (isStaff) {
      // administração: todos
    } else if (u.role === 'dirigente') {
      where += ' AND p.club_id = ?';
      params.push(u.club_id);
    } else if (u.role === 'jogador') {
      where += ' AND (p.club_id = ? OR p.id = ?)';
      params.push(u.club_id ?? -1, u.player_id ?? -1);
    } else {
      return [];
    }

    if (ctx.query.club_id && isStaff) { where += ' AND p.club_id = ?'; params.push(parseInt(ctx.query.club_id, 10)); }
    if (ctx.query.status) { where += ' AND p.status = ?'; params.push(ctx.query.status); }
    if (ctx.query.position) { where += ' AND p.position = ?'; params.push(ctx.query.position); }
    if (ctx.query.q) { where += " AND (p.full_name LIKE ? ESCAPE '\\' OR p.ccaf_id LIKE ? ESCAPE '\\')"; const like = `%${escapeLike(ctx.query.q)}%`; params.push(like, like); }

    // Inscrição em competição (dados esportivos visíveis a autenticados)
    let joinIns = '';
    if (ctx.query.competition_id) {
      joinIns = ` JOIN competition_players cp ON cp.player_id = p.id AND cp.competition_id = ${parseInt(ctx.query.competition_id, 10)}`;
      if (!isStaff) { where += ` AND cp.status = 'aprovado'`; }
      else if (ctx.query.inscricao) { where += ` AND cp.status = ?`; params.push(ctx.query.inscricao); }
    }

    const rows = db.prepare(`SELECT p.* FROM players p ${joinIns} ${where} ORDER BY p.full_name COLLATE NOCASE LIMIT 500`).all(...params);
    return rows.map(p => mapPlayer(p, { club: p.club_id ? clubRow(p.club_id) : null }));
  });

  // ---- Listar solicitações de jogadores (registrada ANTES da rota :id) ----
  app.get('/api/v1/players/requests', (ctx) => {
    const db = getDb();
    const status = ctx.query.status || null;
    let sql = `SELECT pr.*, c.name AS club_name, c.abbreviation, u.full_name AS requester
      FROM player_requests pr JOIN clubs c ON c.id = pr.club_id JOIN users u ON u.id = pr.requested_by`;
    const params = [];
    if (ctx.user.role === 'dirigente') { sql += ' WHERE pr.club_id = ?'; params.push(ctx.user.club_id); if (status) { sql += ' AND pr.status = ?'; params.push(status); } }
    else { if (status) { sql += ' WHERE pr.status = ?'; params.push(status); } }
    sql += ' ORDER BY pr.created_at DESC LIMIT 300';
    return db.prepare(sql).all(...params);
  });

  // ---- Busca de jogador por identificador CCAF (transferências) ----
  // Retorna nome mascarado para preservar isolamento entre clubes.
  app.get('/api/v1/players/lookup', (ctx) => {
    const db = getDb();
    const ccafId = String(ctx.query.ccaf_id || '').trim().toUpperCase();
    if (!ccafId) throw new HttpError(400, 'dados_incompletos', 'Informe o identificador CCAF do jogador.');
    const p = db.prepare(`SELECT * FROM players WHERE ccaf_id = ? AND status = 'ativo'`).get(ccafId);
    if (!p) return { found: false };
    const parts = p.full_name.trim().split(/\s+/);
    const masked = parts.length > 1 ? `${parts[0][0]}. ${parts.slice(1).join(' ')}` : parts[0];
    const club = p.club_id ? clubRow(p.club_id) : null;
    return { found: true, player_id: p.id, ccaf_id: p.ccaf_id, masked_name: masked, has_club: !!p.club_id, club_state: club ? `${club.city || ''}${club.state ? ' - ' + club.state : ''}` : null };
  });

  // ---- Detalhe do jogador ----
  app.get('/api/v1/players/:id', (ctx) => {
    const db = getDb();
    const p = playerRow(parseInt(ctx.params.id, 10));
    if (!p) throw new HttpError(404, 'nao_encontrado', 'Jogador não encontrado.');
    const u = ctx.user;
    const isStaff = u.role === 'admin' || u.role === 'auxiliar';
    if (!isStaff) {
      if (u.role === 'dirigente' && p.club_id !== u.club_id && p.club_id !== null) {
        throw new HttpError(404, 'nao_encontrado', 'Jogador não encontrado.');
      }
      if (u.role === 'jogador' && p.club_id !== u.club_id && p.id !== u.player_id) {
        throw new HttpError(404, 'nao_encontrado', 'Jogador não encontrado.');
      }
    }
    const club = p.club_id ? clubRow(p.club_id) : null;
    const history = db.prepare(`
      SELECT ph.*, cf.name AS club_from, ct.name AS club_to, usr.full_name AS autor
      FROM player_history ph
      LEFT JOIN clubs cf ON cf.id = ph.club_from_id
      LEFT JOIN clubs ct ON ct.id = ph.club_to_id
      LEFT JOIN users usr ON usr.id = ph.created_by
      WHERE ph.player_id = ? ORDER BY ph.created_at DESC`).all(p.id);
    const stats = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN e.event_type='gol' THEN 1 ELSE 0 END),0) AS gols,
        COALESCE(SUM(CASE WHEN e.event_type='amarelo' THEN 1 ELSE 0 END),0) AS amarelos,
        COALESCE(SUM(CASE WHEN e.event_type='vermelho' THEN 1 ELSE 0 END),0) AS vermelhos
      FROM match_events e JOIN matches m ON m.id = e.match_id
      WHERE e.player_id = ? AND m.sheet_status = 'homologada'`).get(p.id);
    const competitions = db.prepare(`
      SELECT c.id, c.name, c.season, cp.status AS inscricao
      FROM competition_players cp JOIN competitions c ON c.id = cp.competition_id
      WHERE cp.player_id = ? ORDER BY c.created_at DESC`).all(p.id);
    const hasAccount = !!db.prepare('SELECT id FROM users WHERE player_id = ?').get(p.id);
    return { ...mapPlayer(p, { club }), stats, competitions, has_account: hasAccount, history: history.map(h => ({ ...h, created_at: h.created_at })) };
  });


  // ---- Carteirinha do atleta (imprimível, com QR de verificação) ----
  app.get('/api/v1/players/:id/card', (ctx) => {
    const p = playerRow(parseInt(ctx.params.id, 10));
    if (!p) throw new HttpError(404, 'nao_encontrado', 'Jogador não encontrado.');
    const u = ctx.user;
    const isStaff = u.role === 'admin' || u.role === 'auxiliar';
    if (!isStaff && p.id !== u.player_id && p.club_id !== u.club_id) {
      throw new HttpError(404, 'nao_encontrado', 'Jogador não encontrado.');
    }
    const club = p.club_id ? clubRow(p.club_id) : null;
    const proto = ctx.req.headers['x-forwarded-proto'] || 'http';
    const verifyUrl = `${proto}://${ctx.req.headers.host}/publico/verificar/${p.ccaf_id}`;
    const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const initials = p.full_name.split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
    const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">
<title>Carteirinha ${esc(p.ccaf_id)} — CCAF</title>
<style>
  body{font-family:Inter,'Segoe UI',Arial,sans-serif;background:#EEF2F8;display:flex;flex-direction:column;align-items:center;gap:16px;padding:32px}
  .card{width:560px;max-width:94vw;border-radius:20px;overflow:hidden;box-shadow:0 24px 60px -18px rgba(8,23,51,.4);background:#fff}
  .top{background:linear-gradient(135deg,#0C2650,#050E21);color:#fff;padding:18px 22px;display:flex;justify-content:space-between;align-items:center}
  .top b{font-size:17px;letter-spacing:.02em}.top span{color:#FFB81C;font-size:11px;text-transform:uppercase;letter-spacing:.14em;display:block;margin-top:2px}
  .body{display:flex;gap:20px;padding:22px}
  .photo{width:118px;height:140px;border-radius:14px;background:linear-gradient(135deg,#102A54,#1A3A6E);color:#fff;display:flex;align-items:center;justify-content:center;font-size:38px;font-weight:800;flex:none;overflow:hidden}
  .photo img{width:100%;height:100%;object-fit:cover}
  .info{flex:1}.name{font-size:20px;font-weight:800;color:#0A1E3C;line-height:1.15}
  .row{display:flex;gap:26px;margin-top:12px;flex-wrap:wrap}
  .lbl{font-size:10px;text-transform:uppercase;letter-spacing:.1em;color:#64748B;font-weight:700}
  .val{font-size:14.5px;font-weight:700;color:#1B2A41;margin-top:2px}
  .qr{text-align:center;flex:none}.qr small{display:block;color:#64748B;font-size:10.5px;margin-top:4px;max-width:130px}
  .foot{padding:12px 22px;border-top:1px solid #E3EAF3;display:flex;justify-content:space-between;font-size:12px;color:#64748B}
  .status{font-weight:800;color:${p.status === 'ativo' ? '#00753A' : '#A62B2B'}}
  button{background:#0A1E3C;color:#fff;border:none;border-radius:10px;padding:10px 20px;font-weight:700;cursor:pointer}
  @media print{body{background:#fff;padding:0}button{display:none}.card{box-shadow:none;border:1px solid #ccc}}
</style></head><body>
<div class="card">
  <div class="top"><div><b>APP CCAF</b><span>Carteirinha do atleta</span></div><div style="text-align:right"><b>${esc(p.ccaf_id)}</b><span>Identificador oficial</span></div></div>
  <div class="body">
    <div class="photo">${p.photo_path ? `<img src="/api/v1/media/${esc(p.photo_path)}" alt="">` : esc(initials)}</div>
    <div class="info">
      <div class="name">${esc(p.full_name)}</div>
      <div class="row">
        <div><div class="lbl">Clube</div><div class="val">${esc(club?.name || 'Sem clube')}</div></div>
        <div><div class="lbl">Posição</div><div class="val">${esc(p.position || '—')}</div></div>
        <div><div class="lbl">Camisa</div><div class="val">${p.shirt_number ?? '—'}</div></div>
      </div>
      <div class="row">
        <div><div class="lbl">Situação</div><div class="val status">${p.status === 'ativo' ? 'Ativo' : esc(p.status)}</div></div>
        <div><div class="lbl">Emitida em</div><div class="val">${new Date().toLocaleDateString('pt-BR')}</div></div>
      </div>
    </div>
    <div class="qr">${qrSvg(verifyUrl, { size: 128 })}<small>Aponte a câmera para verificar na mesa de jogo</small></div>
  </div>
  <div class="foot"><span>Confederação CCAF — documento de identificação esportiva</span><span>${esc(verifyUrl)}</span></div>
</div>
<button onclick="window.print()">Imprimir / salvar PDF</button>
</body></html>`;
    ctx.res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    ctx.res.end(html);
  });

  // ---- Cadastrar jogador diretamente (administração) ----
  app.post('/api/v1/players', { perm: 'players.manage' }, (ctx) => {
    const db = getDb();
    const b = ctx.body || {};
    if (!b.full_name || !String(b.full_name).trim()) throw new HttpError(400, 'nome_obrigatorio', 'Informe o nome completo do jogador.');
    let clubId = null;
    if (b.club_id) {
      const c = clubRow(parseInt(b.club_id, 10));
      if (!c) throw new HttpError(400, 'clube_invalido', 'Clube não encontrado.');
      clubId = c.id;
    }
    const ccafId = nextCcafId(db, 'jogador');
    const info = db.prepare(`INSERT INTO players
      (ccaf_id, full_name, birth_date, position, shirt_number, club_id, status, is_test, created_at, created_by)
      VALUES (?, ?, ?, ?, ?, ?, 'ativo', ?, ?, ?)`)
      .run(ccafId, String(b.full_name).trim(), b.birth_date || null, b.position || null,
           b.shirt_number || null, clubId, b.is_test ? 1 : 0, nowISO(), ctx.user.id);
    if (clubId) {
      db.prepare(`INSERT INTO player_history (player_id, club_from_id, club_to_id, movement_type, note, created_at, created_by)
        VALUES (?, NULL, ?, 'administrativo', 'Cadastro vinculado ao clube pela CCAF', ?, ?)`)
        .run(info.lastInsertRowid, clubId, nowISO(), ctx.user.id);
    }
    audit.log(ctx.user.id, 'jogador.cadastrado', 'players', info.lastInsertRowid, { nome: String(b.full_name).trim(), ccaf_id: ccafId, clube: clubId ? clubRow(clubId).name : 'livre' }, ctx.ip);

    let credencial = null;
    if (b.create_access) {
      credencial = createUserForPlayer(app, ctx, info.lastInsertRowid);
    }
    const p = playerRow(info.lastInsertRowid);
    return { player: mapPlayer(p, { club: p.club_id ? clubRow(p.club_id) : null }), ...(credencial ? { credencial_temporaria: credencial.credencial_temporaria } : {}) };
  });

  // ---- Foto do jogador: CCAF (players.manage), dirigente do clube ou o próprio jogador ----
  function assertCanManagePhoto(user, player) {
    if (!player) throw new HttpError(404, 'nao_encontrado', 'Jogador não encontrado.');
    if (can(user, 'players.manage')) return;
    if (user.role === 'dirigente' && player.club_id && user.club_id === player.club_id) return;
    if (user.player_id && user.player_id === player.id) return;
    throw new HttpError(403, 'sem_permissao', 'Você não pode alterar a foto deste jogador.');
  }
  function removePhotoFile(rel) {
    if (!rel) return;
    try { fs.unlinkSync(path.join(config.UPLOAD_DIR, rel)); } catch {}
  }

  app.post('/api/v1/players/:id/photo', (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const player = playerRow(id);
    assertCanManagePhoto(ctx.user, player);
    const data = (ctx.body?.data_base64 || '');
    let buf;
    try { buf = Buffer.from(data, 'base64'); } catch { buf = null; }
    const mime = sniffMime(buf);
    if (!mime || !mime.startsWith('image/')) throw new HttpError(400, 'arquivo_invalido', 'Envie uma imagem PNG, JPG ou WebP válida.');
    if (buf.length > config.MAX_IMAGE_MB * 1024 * 1024) throw new HttpError(413, 'arquivo_grande', `Imagem acima de ${config.MAX_IMAGE_MB} MB.`);
    const rel = `players/${randomHex(12)}.${MIME_EXT[mime]}`;
    fs.mkdirSync(path.join(config.UPLOAD_DIR, 'players'), { recursive: true });
    fs.writeFileSync(path.join(config.UPLOAD_DIR, rel), buf);
    db.prepare('UPDATE players SET photo_path = ? WHERE id = ?').run(rel, id);
    if (player.photo_path && player.photo_path !== rel) removePhotoFile(player.photo_path);
    audit.log(ctx.user.id, 'jogador.atualizado', 'players', id, { nome: player.full_name, campos: { foto: { de: player.photo_path ?? null, para: rel } } }, ctx.ip);
    const np = playerRow(id);
    return mapPlayer(np, { club: np.club_id ? clubRow(np.club_id) : null });
  });

  app.delete('/api/v1/players/:id/photo', (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const player = playerRow(id);
    assertCanManagePhoto(ctx.user, player);
    db.prepare('UPDATE players SET photo_path = NULL WHERE id = ?').run(id);
    removePhotoFile(player.photo_path);
    audit.log(ctx.user.id, 'jogador.atualizado', 'players', id, { nome: player.full_name, campos: { foto: { de: player.photo_path ?? null, para: null } } }, ctx.ip);
    const np = playerRow(id);
    return mapPlayer(np, { club: np.club_id ? clubRow(np.club_id) : null });
  });

  // ---- Atualizar jogador (administração) ----
  app.patch('/api/v1/players/:id', { perm: 'players.manage' }, (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const p = playerRow(id);
    if (!p) throw new HttpError(404, 'nao_encontrado', 'Jogador não encontrado.');
    const b = ctx.body || {};
    const changes = {};
    for (const f of ['full_name', 'birth_date', 'position', 'shirt_number', 'status', 'photo_path']) {
      if (b[f] === undefined) continue;
      changes[f] = { de: p[f] ?? null, para: b[f] };
      db.prepare(`UPDATE players SET ${f} = ? WHERE id = ?`).run(b[f], id);
    }
    if (b.club_id !== undefined) {
      const newClub = b.club_id ? parseInt(b.club_id, 10) : null;
      if (newClub && !clubRow(newClub)) throw new HttpError(400, 'clube_invalido', 'Clube não encontrado.');
      if (newClub !== (p.club_id ?? null)) {
        db.prepare('UPDATE players SET club_id = ? WHERE id = ?').run(newClub, id);
        db.prepare(`INSERT INTO player_history (player_id, club_from_id, club_to_id, movement_type, note, created_at, created_by)
          VALUES (?, ?, ?, 'administrativo', ?, ?, ?)`)
          .run(id, p.club_id ?? null, newClub, 'Vínculo alterado pela administração', nowISO(), ctx.user.id);
        changes.club_id = { de: p.club_id ?? null, para: newClub };
      }
    }
    if (Object.keys(changes).length) {
      audit.log(ctx.user.id, 'jogador.atualizado', 'players', id, { nome: p.full_name, campos: changes }, ctx.ip);
    }
    const np = playerRow(id);
    return mapPlayer(np, { club: np.club_id ? clubRow(np.club_id) : null });
  });

  // ---- Gerar acesso para jogador já cadastrado (administração) ----
  app.post('/api/v1/players/:id/create-access', { roles: ['admin'] }, (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const p = playerRow(id);
    if (!p) throw new HttpError(404, 'nao_encontrado', 'Jogador não encontrado.');
    if (db.prepare('SELECT id FROM users WHERE player_id = ?').get(id)) {
      throw new HttpError(409, 'acesso_existente', 'Este jogador já possui conta de acesso.');
    }
    const r = createUserForPlayer(app, ctx, id);
    return r;
  });

  // ---- SOLICITAR cadastro de jogador (dirigente) ----
  app.post('/api/v1/players/request', { roles: ['dirigente'] }, (ctx) => {
    const db = getDb();
    const b = ctx.body || {};
    if (!b.full_name || !String(b.full_name).trim()) throw new HttpError(400, 'nome_obrigatorio', 'Informe o nome completo do jogador.');
    if (!b.birth_date) throw new HttpError(400, 'nascimento_obrigatorio', 'Informe a data de nascimento.');
    const info = db.prepare(`INSERT INTO player_requests
      (club_id, requested_by, full_name, birth_date, position, shirt_number, notes, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'pendente', ?)`)
      .run(ctx.user.club_id, ctx.user.id, String(b.full_name).trim(), b.birth_date, b.position || null,
           b.shirt_number || null, b.notes || null, nowISO());
    const club = clubRow(ctx.user.club_id);
    audit.log(ctx.user.id, 'jogador.solicitado', 'player_requests', info.lastInsertRowid, {
      nome: String(b.full_name).trim(), clube: club ? club.name : null,
    }, ctx.ip);
    notifyAdmins({
      type: 'solicitacao', title: 'Solicitação de cadastro de jogador',
      body: `${club ? club.name : 'Clube'} solicitou o cadastro de ${String(b.full_name).trim()}.`,
      link: '#/administracao?tab=solicitacoes',
    });
    return { ok: true, id: info.lastInsertRowid };
  });

  // ---- Decidir solicitação de jogador (administração) ----
  app.post('/api/v1/players/requests/:id/decide', { perm: 'players.manage' }, (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const pr = db.prepare('SELECT * FROM player_requests WHERE id = ?').get(id);
    if (!pr) throw new HttpError(404, 'nao_encontrado', 'Solicitação não encontrada.');
    if (pr.status !== 'pendente') throw new HttpError(400, 'ja_tratada', 'Esta solicitação já foi tratada.');
    const action = ctx.body?.action;
    const note = ctx.body?.note || null;

    if (action === 'recusar') {
      db.prepare(`UPDATE player_requests SET status = 'recusada', decided_by = ?, decided_at = ?, decision_note = ? WHERE id = ?`)
        .run(ctx.user.id, nowISO(), note, id);
      audit.log(ctx.user.id, 'jogador.recusado', 'player_requests', id, { nome: pr.full_name, motivo: note }, ctx.ip);
      notify(pr.requested_by, { type: 'solicitacao', title: 'Cadastro de jogador recusado', body: `A solicitação de cadastro de ${pr.full_name} foi recusada. ${note || ''}`.trim(), link: '#/solicitacoes' });
      return { ok: true };
    }

    if (action === 'aprovar') {
      const ccafId = nextCcafId(db, 'jogador');
      const info = db.prepare(`INSERT INTO players
        (ccaf_id, full_name, birth_date, position, shirt_number, club_id, status, is_test, created_at, created_by)
        VALUES (?, ?, ?, ?, ?, ?, 'ativo', 0, ?, ?)`)
        .run(ccafId, pr.full_name, pr.birth_date, pr.position, pr.shirt_number, pr.club_id, nowISO(), ctx.user.id);
      db.prepare(`INSERT INTO player_history (player_id, club_from_id, club_to_id, movement_type, note, created_at, created_by)
        VALUES (?, NULL, ?, 'contratacao', 'Cadastro aprovado via solicitação do clube', ?, ?)`)
        .run(info.lastInsertRowid, pr.club_id, nowISO(), ctx.user.id);
      db.prepare(`UPDATE player_requests SET status = 'aprovada', decided_by = ?, decided_at = ?, decision_note = ? WHERE id = ?`)
        .run(ctx.user.id, nowISO(), note, id);
      audit.log(ctx.user.id, 'jogador.aprovado', 'player_requests', id, { nome: pr.full_name, ccaf_id: ccafId }, ctx.ip);
      notify(pr.requested_by, { type: 'solicitacao', title: 'Cadastro de jogador aprovado', body: `${pr.full_name} foi aprovado. Identificador CCAF: ${ccafId}.`, link: '#/jogadores' });

      let credencial = null;
      if (ctx.body?.create_access) {
        credencial = createUserForPlayer(app, ctx, info.lastInsertRowid);
      }
      return { ok: true, player_id: info.lastInsertRowid, ccaf_id: ccafId, ...(credencial ? { credencial_temporaria: credencial.credencial_temporaria } : {}) };
    }

    throw new HttpError(400, 'acao_invalida', 'Ação inválida. Use: aprovar ou recusar.');
  });
}

// Cria a conta de acesso do jogador com credencial temporária
function createUserForPlayer(app, ctx, playerId) {
  const db = getDb();
  const p = playerRow(playerId);
  const base = (p.full_name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '').split('.').slice(0, 2).join('.'));
  let username = ('jogador.' + (base || 'jogador')).slice(0, 28);
  let n = 1;
  while (db.prepare('SELECT id FROM users WHERE username = ?').get(username)) {
    username = ('jogador.' + base).slice(0, 25) + '.' + (++n);
  }
  const ccafId = p.ccaf_id; // mesmo identificador do cadastro do jogador
  const tempPassword = generateTempPassword();
  const { hash, salt } = hashPassword(tempPassword);
  db.prepare(`INSERT INTO users
    (ccaf_id, username, password_hash, password_salt, full_name, email, role, club_id, player_id,
     permissions, status, must_change_password, temp_generated_at, created_at, created_by)
    VALUES (?, ?, ?, ?, ?, NULL, 'jogador', ?, ?, '[]', 'ativo', 1, ?, ?, ?)`)
    .run(ccafId, username, hash, salt, p.full_name, p.club_id ?? null, playerId, nowISO(), nowISO(), ctx.user.id);
  audit.log(ctx.user.id, 'user.criado', 'players', playerId, { ccaf_id: ccafId, username, role: 'jogador', origem: 'cadastro de jogador' }, ctx.ip);
  return {
    credencial_temporaria: { identificador: ccafId, usuario: username, senha: tempPassword },
    aviso: 'Entregue a credencial diretamente ao jogador. A troca de senha será exigida no primeiro acesso.',
  };
}

module.exports = { register, playerRow, createUserForPlayer };
