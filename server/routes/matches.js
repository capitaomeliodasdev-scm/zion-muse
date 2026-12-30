'use strict';
// ============================================================
// APP CCAF — Partidas e Súmulas
// Criação/agenda pela CCAF; súmula preenchida por autorizados;
// homologação do resultado por usuários autorizados.
// Registra quem criou, preencheu e homologou cada resultado.
// ============================================================
const { getDb } = require('../lib/db');
const { nowISO } = require('../lib/util');
const audit = require('../lib/audit');
const { notify } = require('../lib/notify');
const { HttpError } = require('../lib/http');
const { mapMatch } = require('../lib/maps');
const { buildSumula } = require('../lib/fichas');

function matchRow(id) { return getDb().prepare('SELECT * FROM matches WHERE id = ?').get(id); }
function clubRow(id) { return getDb().prepare('SELECT * FROM clubs WHERE id = ?').get(id); }
function compRow(id) { return getDb().prepare('SELECT * FROM competitions WHERE id = ?').get(id); }
function userRow(id) { return getDb().prepare('SELECT * FROM users WHERE id = ?').get(id); }

function hydrate(m) {
  return mapMatch(m, {
    home: clubRow(m.home_club_id), away: clubRow(m.away_club_id), competition: compRow(m.competition_id),
  });
}

function register(app) {
  // ---- Lista de partidas ----
  app.get('/api/v1/matches', (ctx) => {
    const db = getDb();
    let sql = `SELECT m.* FROM matches m WHERE 1=1`;
    const params = [];
    if (ctx.query.competition_id) { sql += ' AND m.competition_id = ?'; params.push(parseInt(ctx.query.competition_id, 10)); }
    if (ctx.query.status) { sql += ' AND m.status = ?'; params.push(ctx.query.status); }
    if (ctx.query.sheet_status) { sql += ' AND m.sheet_status = ?'; params.push(ctx.query.sheet_status); }
    if (ctx.query.club_id) { sql += ' AND (m.home_club_id = ? OR m.away_club_id = ?)'; const c = parseInt(ctx.query.club_id, 10); params.push(c, c); }
    sql += ' ORDER BY m.date_time IS NULL, m.date_time DESC LIMIT 500';
    return db.prepare(sql).all(...params).map(hydrate);
  });

  // ---- Criar partida ----
  app.post('/api/v1/matches', { perm: 'matches.manage' }, (ctx) => {
    const db = getDb();
    const b = ctx.body || {};
    const comp = compRow(parseInt(b.competition_id, 10));
    if (!comp) throw new HttpError(400, 'competicao_invalida', 'Selecione a competição.');
    const home = clubRow(parseInt(b.home_club_id, 10));
    const away = clubRow(parseInt(b.away_club_id, 10));
    if (!home || !away) throw new HttpError(400, 'clube_invalido', 'Selecione os dois clubes.');
    if (home.id === away.id) throw new HttpError(400, 'mesmo_clube', 'O mandante e o visitante devem ser diferentes.');
    for (const c of [home, away]) {
      const ok = db.prepare(`SELECT id FROM competition_clubs WHERE competition_id = ? AND club_id = ? AND status='aprovado'`).get(comp.id, c.id);
      if (!ok) throw new HttpError(400, 'clube_nao_inscrito', `O clube ${c.name} não está inscrito na competição.`);
    }
    const info = db.prepare(`INSERT INTO matches
      (competition_id, round, home_club_id, away_club_id, date_time, venue, status, sheet_status, created_at, created_by)
      VALUES (?, ?, ?, ?, ?, ?, 'agendada', 'pendente', ?, ?)`)
      .run(comp.id, b.round || null, home.id, away.id, b.date_time || null, b.venue || null, nowISO(), ctx.user.id);
    audit.log(ctx.user.id, 'partida.criada', 'matches', info.lastInsertRowid, {
      competicao: comp.name, mandante: home.name, visitante: away.name, data: b.date_time || null,
    }, ctx.ip);
    return hydrate(matchRow(info.lastInsertRowid));
  });

  // ---- Detalhe da partida (com eventos e escalações) ----
  app.get('/api/v1/matches/:id', (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const m = matchRow(id);
    if (!m) throw new HttpError(404, 'nao_encontrado', 'Partida não encontrada.');
    const events = db.prepare(`
      SELECT e.*, p.full_name AS player_name, c.name AS club_name, c.abbreviation AS club_abbr
      FROM match_events e LEFT JOIN players p ON p.id = e.player_id LEFT JOIN clubs c ON c.id = e.club_id
      WHERE e.match_id = ? ORDER BY e.minute NULLS LAST, e.id`).all(id);
    const lineups = db.prepare(`
      SELECT l.*, p.full_name AS player_name, p.position, c.name AS club_name
      FROM match_lineups l JOIN players p ON p.id = l.player_id JOIN clubs c ON c.id = l.club_id
      WHERE l.match_id = ? ORDER BY l.is_starter DESC, p.full_name`).all(id);
    const filledBy = m.sheet_filled_by ? userRow(m.sheet_filled_by) : null;
    const homologBy = m.homologated_by ? userRow(m.homologated_by) : null;
    return {
      ...hydrate(m),
      events, lineups,
      sheet_filled_by: filledBy ? { id: filledBy.id, full_name: filledBy.full_name } : null,
      homologated_by: homologBy ? { id: homologBy.id, full_name: homologBy.full_name } : null,
    };
  });

  // ---- Atualizar partida (data, local, rodada, situação) ----
  app.patch('/api/v1/matches/:id', { perm: 'matches.manage' }, (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const m = matchRow(id);
    if (!m) throw new HttpError(404, 'nao_encontrado', 'Partida não encontrada.');
    if (m.sheet_status === 'homologada' && ctx.body?.status) {
      throw new HttpError(400, 'homologada', 'Partida homologada não pode ter a situação alterada.');
    }
    const b = ctx.body || {};
    const changes = {};
    for (const f of ['round', 'date_time', 'venue', 'status']) {
      if (b[f] === undefined) continue;
      if (String(b[f] ?? '') !== String(m[f] ?? '')) changes[f] = { de: m[f] ?? null, para: b[f] };
      db.prepare(`UPDATE matches SET ${f} = ? WHERE id = ?`).run(b[f], id);
    }
    if (Object.keys(changes).length) audit.log(ctx.user.id, 'partida.atualizada', 'matches', id, { campos: changes }, ctx.ip);
    return hydrate(matchRow(id));
  });

  // ---- Preencher súmula ----
  app.post('/api/v1/matches/:id/sheet', { perm: 'sheets.fill' }, (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const m = matchRow(id);
    if (!m) throw new HttpError(404, 'nao_encontrado', 'Partida não encontrada.');
    if (m.sheet_status === 'homologada') throw new HttpError(400, 'homologada', 'Súmula já homologada. Solicite à administração em caso de correção.');
    const b = ctx.body || {};
    const homeScore = parseInt(b.home_score, 10), awayScore = parseInt(b.away_score, 10);
    if (!Number.isInteger(homeScore) || !Number.isInteger(awayScore) || homeScore < 0 || awayScore > 99 || homeScore > 99 || awayScore < 0) {
      throw new HttpError(400, 'placar_invalido', 'Informe um placar válido.');
    }
    const events = Array.isArray(b.events) ? b.events : [];
    const lineups = Array.isArray(b.lineups) ? b.lineups : [];

    for (const ev of events) {
      if (!['gol', 'gol_contra', 'amarelo', 'vermelho', 'substituicao'].includes(ev.event_type)) {
        throw new HttpError(400, 'evento_invalido', 'Tipo de ocorrência inválida.');
      }
      const club = clubRow(parseInt(ev.club_id, 10));
      if (!club || (club.id !== m.home_club_id && club.id !== m.away_club_id)) {
        throw new HttpError(400, 'clube_evento_invalido', 'Ocorrência vinculada a clube que não participa da partida.');
      }
      if (ev.event_type !== 'substituicao' && !ev.player_id) {
        throw new HttpError(400, 'jogador_evento_obrigatorio', 'Informe o jogador da ocorrência.');
      }
      if (ev.player_id) {
        const p = db.prepare('SELECT * FROM players WHERE id = ?').get(parseInt(ev.player_id, 10));
        if (!p || (p.club_id !== club.id)) {
          throw new HttpError(400, 'jogador_invalido', `Jogador não pertence ao clube informado na ocorrência.`);
        }
      }
    }
    for (const l of lineups) {
      const club = clubRow(parseInt(l.club_id, 10));
      if (!club || (club.id !== m.home_club_id && club.id !== m.away_club_id)) {
        throw new HttpError(400, 'clube_escalacao_invalido', 'Escalação vinculada a clube que não participa da partida.');
      }
      const p = db.prepare('SELECT * FROM players WHERE id = ?').get(parseInt(l.player_id, 10));
      if (!p || p.club_id !== club.id) throw new HttpError(400, 'jogador_escalacao_invalido', 'Jogador da escalação não pertence ao clube.');
    }

    const tx = db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM match_events WHERE match_id = ?').run(id);
      db.prepare('DELETE FROM match_lineups WHERE match_id = ?').run(id);
      for (const ev of events) {
        db.prepare(`INSERT INTO match_events (match_id, club_id, player_id, event_type, minute, detail, created_at, created_by)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(id, ev.club_id, ev.player_id || null, ev.event_type,
               ev.minute != null && ev.minute !== '' ? parseInt(ev.minute, 10) : null, ev.detail || null, nowISO(), ctx.user.id);
      }
      for (const l of lineups) {
        db.prepare(`INSERT OR IGNORE INTO match_lineups (match_id, club_id, player_id, is_starter, position, created_at)
          VALUES (?, ?, ?, ?, ?, ?)`)
          .run(id, l.club_id, l.player_id, l.is_starter ? 1 : 0, l.position || null, nowISO());
      }
      db.prepare(`UPDATE matches SET home_score = ?, away_score = ?, status = 'realizada',
        sheet_status = 'preenchida', sheet_filled_by = ?, sheet_filled_at = ? WHERE id = ?`)
        .run(homeScore, awayScore, ctx.user.id, nowISO(), id);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    audit.log(ctx.user.id, 'sumula.preenchida', 'matches', id, {
      placar: `${homeScore}x${awayScore}`, ocorrencias: events.length, escalacoes: lineups.length,
    }, ctx.ip);
    return hydrate(matchRow(id));
  });

  // ---- Homologar resultado ----
  app.post('/api/v1/matches/:id/homologate', { perm: 'results.homologate' }, (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const m = matchRow(id);
    if (!m) throw new HttpError(404, 'nao_encontrado', 'Partida não encontrada.');
    if (m.sheet_status === 'homologada') throw new HttpError(400, 'ja_homologada', 'Resultado já homologado.');
    if (m.sheet_status !== 'preenchida') throw new HttpError(400, 'sumula_pendente', 'A súmula precisa estar preenchida antes da homologação.');
    // Mata-mata: empate exige vencedor (pênaltis)
    let winnerId = null;
    if (m.phase && m.next_match_id) {
      if (m.home_score > m.away_score) winnerId = m.home_club_id;
      else if (m.away_score > m.home_score) winnerId = m.away_club_id;
      else {
        winnerId = parseInt(ctx.body?.winner_club_id, 10) || null;
        if (![m.home_club_id, m.away_club_id].includes(winnerId)) {
          throw new HttpError(400, 'vencedor_necessario',
            'Empate em mata-mata: informe o vencedor nos pênaltis (winner_club_id).');
        }
      }
    }
    db.prepare(`UPDATE matches SET sheet_status = 'homologada', homologated_by = ?, homologated_at = ? WHERE id = ?`)
      .run(ctx.user.id, nowISO(), id);
    if (winnerId && m.next_match_id) {
      db.prepare(`UPDATE matches SET ${m.next_slot}_club_id = ? WHERE id = ?`).run(winnerId, m.next_match_id);
    }
    audit.log(ctx.user.id, 'resultado.homologado', 'matches', id, {
      placar: `${m.home_score}x${m.away_score}`, competicao: compRow(m.competition_id)?.name,
    }, ctx.ip);
    // Notifica dirigentes dos dois clubes
    for (const clubId of [m.home_club_id, m.away_club_id]) {
      const dirs = db.prepare(`SELECT id FROM users WHERE club_id = ? AND role = 'dirigente'`).all(clubId);
      for (const d of dirs) notify(d.id, {
        type: 'partida', title: 'Resultado homologado',
        body: `${clubRow(m.home_club_id)?.name} ${m.home_score} × ${m.away_score} ${clubRow(m.away_club_id)?.name}`,
        link: '#/partidas/' + id,
      });
    }
    return hydrate(matchRow(id));
  });

  // ---- Súmula em PDF ----
  app.get('/api/v1/matches/:id/sheet.pdf', (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const m = matchRow(id);
    if (!m) throw new HttpError(404, 'nao_encontrado', 'Partida não encontrada.');
    const events = db.prepare(`
      SELECT e.*, p.full_name AS player_name, c.name AS club_name
      FROM match_events e LEFT JOIN players p ON p.id = e.player_id LEFT JOIN clubs c ON c.id = e.club_id
      WHERE e.match_id = ? ORDER BY e.minute NULLS LAST, e.id`).all(id);
    const lineups = db.prepare(`
      SELECT l.*, p.full_name AS player_name FROM match_lineups l
      JOIN players p ON p.id = l.player_id WHERE l.match_id = ?`).all(id);
    const filledBy = m.sheet_filled_by ? userRow(m.sheet_filled_by) : null;
    const homologBy = m.homologated_by ? userRow(m.homologated_by) : null;
    const pdf = buildSumula(m, {
      events, lineups,
      home: clubRow(m.home_club_id), away: clubRow(m.away_club_id),
      competition: compRow(m.competition_id),
      filledBy: filledBy?.full_name || null, homologedBy: homologBy?.full_name || null,
    });
    ctx.file(pdf, 'application/pdf', { filename: `sumula-partida-${id}.pdf`, inline: true });
  });
}

module.exports = { register, matchRow };
