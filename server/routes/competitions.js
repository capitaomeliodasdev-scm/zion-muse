'use strict';
// ============================================================
// APP CCAF — Competições, inscrições, classificação e estatísticas
// - Criação/administração pela CCAF
// - Dirigente inscreve jogadores do próprio clube (aprovação CCAF)
// - Classificação/artilharia derivadas SOMENTE de resultados homologados
// ============================================================
const { getDb } = require('../lib/db');
const { nowISO, escapeLike } = require('../lib/util');
const audit = require('../lib/audit');
const { notify } = require('../lib/notify');
const { HttpError } = require('../lib/http');
const { mapCompetition, mapClubPublic } = require('../lib/maps');

function compRow(id) { return getDb().prepare('SELECT * FROM competitions WHERE id = ?').get(id); }
function clubRow(id) { return getDb().prepare('SELECT * FROM clubs WHERE id = ?').get(id); }

// ---- Classificação (apenas partidas homologadas) ----
function computeStandings(competitionId) {
  const db = getDb();
  const clubs = db.prepare(`
    SELECT c.* FROM competition_clubs cc JOIN clubs c ON c.id = cc.club_id
    WHERE cc.competition_id = ? AND cc.status = 'aprovado' AND c.status = 'ativo'
    ORDER BY c.name COLLATE NOCASE`).all(competitionId);
  const matches = db.prepare(`
    SELECT * FROM matches WHERE competition_id = ? AND sheet_status = 'homologada' AND status = 'realizada'
      AND home_score IS NOT NULL`).all(competitionId);
  const table = new Map();
  for (const c of clubs) table.set(c.id, { club: mapClubPublic(c), j: 0, v: 0, e: 0, d: 0, gp: 0, gc: 0, sg: 0, pts: 0 });
  for (const m of matches) {
    const h = table.get(m.home_club_id), a = table.get(m.away_club_id);
    if (!h || !a) continue;
    h.j++; a.j++;
    h.gp += m.home_score; h.gc += m.away_score;
    a.gp += m.away_score; a.gc += m.home_score;
    if (m.home_score > m.away_score) { h.v++; h.pts += 3; a.d++; }
    else if (m.home_score < m.away_score) { a.v++; a.pts += 3; h.d++; }
    else { h.e++; a.e++; h.pts++; a.pts++; }
  }
  const rows = [...table.values()];
  for (const r of rows) { r.sg = r.gp - r.gc; r.aproveitamento = r.j ? Math.round(r.pts / (r.j * 3) * 100) : 0; }
  // Critérios de desempate padrão: pontos, saldo, gols pró, vitórias, nome
  rows.sort((x, y) => y.pts - x.pts || y.sg - x.sg || y.gp - x.gp || y.v - x.v || x.club.name.localeCompare(y.club.name, 'pt-BR'));
  rows.forEach((r, i) => { r.posicao = i + 1; });
  return rows;
}

function register(app) {
  // ---- Lista de competições ----
  app.get('/api/v1/competitions', (ctx) => {
    const db = getDb();
    let sql = `SELECT c.*, (SELECT COUNT(*) FROM competition_clubs cc WHERE cc.competition_id = c.id AND cc.status='aprovado') AS club_count
      FROM competitions c WHERE 1=1`;
    const params = [];
    if (ctx.query.status) { sql += ' AND c.status = ?'; params.push(ctx.query.status); }
    if (ctx.query.q) { sql += " AND c.name LIKE ? ESCAPE '\\'"; params.push(`%${escapeLike(ctx.query.q)}%`); }
    sql += ' ORDER BY c.created_at DESC';
    return db.prepare(sql).all(...params).map(c => mapCompetition(c, { clubCount: c.club_count }));
  });

  // ---- Criar competição ----
  app.post('/api/v1/competitions', { perm: 'competitions.manage' }, (ctx) => {
    const db = getDb();
    const b = ctx.body || {};
    if (!b.name || !String(b.name).trim()) throw new HttpError(400, 'nome_obrigatorio', 'Informe o nome da competição.');
    const info = db.prepare(`INSERT INTO competitions
      (name, modality, season, regulation, start_date, end_date, status, is_test, created_at, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(String(b.name).trim(), b.modality || 'Futebol de Campo', b.season || null, b.regulation || null,
           b.start_date || null, b.end_date || null, b.status || 'planejamento', b.is_test ? 1 : 0, nowISO(), ctx.user.id);
    audit.log(ctx.user.id, 'competicao.criada', 'competitions', info.lastInsertRowid, { nome: String(b.name).trim(), temporada: b.season || null }, ctx.ip);
    return mapCompetition(compRow(info.lastInsertRowid));
  });

  // ---- Detalhe ----
  app.get('/api/v1/competitions/:id', (ctx) => {
    const db = getDb();
    const c = compRow(parseInt(ctx.params.id, 10));
    if (!c) throw new HttpError(404, 'nao_encontrado', 'Competição não encontrada.');
    const clubs = db.prepare(`
      SELECT cc.status AS inscricao, c2.* FROM competition_clubs cc JOIN clubs c2 ON c2.id = cc.club_id
      WHERE cc.competition_id = ? ORDER BY c2.name COLLATE NOCASE`).all(c.id)
      .map(r => ({ ...mapClubPublic(r), inscricao: r.inscricao }));
    let myClub = null;
    if (ctx.user.club_id) {
      const mine = clubs.find(x => x.id === ctx.user.club_id);
      myClub = mine ? mine.inscricao : null;
    }
    const counts = db.prepare(`
      SELECT (SELECT COUNT(*) FROM matches WHERE competition_id = ?) AS partidas,
             (SELECT COUNT(*) FROM matches WHERE competition_id = ? AND sheet_status='homologada') AS homologadas`).get(c.id, c.id);
    return { ...mapCompetition(c, { clubCount: clubs.filter(x => x.inscricao === 'aprovado').length }), clubs, my_club_status: myClub, counts };
  });

  // ---- Atualizar competição ----
  app.patch('/api/v1/competitions/:id', { perm: 'competitions.manage' }, (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const c = compRow(id);
    if (!c) throw new HttpError(404, 'nao_encontrado', 'Competição não encontrada.');
    const b = ctx.body || {};
    const changes = {};
    for (const f of ['name', 'modality', 'season', 'regulation', 'start_date', 'end_date', 'status']) {
      if (b[f] === undefined) continue;
      if (String(b[f] ?? '') !== String(c[f] ?? '')) changes[f] = { de: c[f] ?? null, para: b[f] };
      db.prepare(`UPDATE competitions SET ${f} = ? WHERE id = ?`).run(b[f], id);
    }
    if (Object.keys(changes).length) audit.log(ctx.user.id, 'competicao.atualizada', 'competitions', id, { nome: c.name, campos: changes }, ctx.ip);
    return mapCompetition(compRow(id));
  });

  // ---- Inscrever clube (administração) ----
  app.post('/api/v1/competitions/:id/clubs', { perm: 'competitions.manage' }, (ctx) => {
    const db = getDb();
    const comp = compRow(parseInt(ctx.params.id, 10));
    if (!comp) throw new HttpError(404, 'nao_encontrado', 'Competição não encontrada.');
    const clubId = parseInt(ctx.body?.club_id, 10);
    const club = clubRow(clubId);
    if (!club) throw new HttpError(400, 'clube_invalido', 'Clube não encontrado.');
    if (club.status !== 'ativo') throw new HttpError(400, 'clube_inativo', 'Apenas clubes ativos podem ser inscritos.');
    if (db.prepare('SELECT id FROM competition_clubs WHERE competition_id = ? AND club_id = ?').get(comp.id, clubId)) {
      throw new HttpError(409, 'ja_inscrito', 'Clube já inscrito nesta competição.');
    }
    db.prepare(`INSERT INTO competition_clubs (competition_id, club_id, status, requested_by, decided_by, created_at, decided_at)
      VALUES (?, ?, 'aprovado', ?, ?, ?, ?)`)
      .run(comp.id, clubId, ctx.user.id, ctx.user.id, nowISO(), nowISO());
    audit.log(ctx.user.id, 'competicao.clube_inscrito', 'competitions', comp.id, { clube: club.name, competicao: comp.name }, ctx.ip);
    return { ok: true };
  });

  // ---- Inscrever jogador ----
  // Dirigente: jogador do próprio clube -> pendente (aprovação CCAF)
  // Administração: inscrição direta aprovada
  app.post('/api/v1/competitions/:id/players', (ctx) => {
    const db = getDb();
    const comp = compRow(parseInt(ctx.params.id, 10));
    if (!comp) throw new HttpError(404, 'nao_encontrado', 'Competição não encontrada.');
    const playerId = parseInt(ctx.body?.player_id, 10);
    const p = db.prepare('SELECT * FROM players WHERE id = ?').get(playerId);
    if (!p) throw new HttpError(400, 'jogador_invalido', 'Jogador não encontrado.');

    const isStaff = ctx.user.role === 'admin' || ctx.user.role === 'auxiliar';
    if (!isStaff) {
      if (ctx.user.role !== 'dirigente') throw new HttpError(403, 'sem_permissao', 'Apenas dirigentes podem solicitar inscrições.');
      if (p.club_id !== ctx.user.club_id) throw new HttpError(403, 'sem_permissao', 'Você só pode inscrever jogadores do próprio clube.');
      if (!['inscricoes', 'andamento'].includes(comp.status)) {
        throw new HttpError(400, 'inscricoes_fechadas', 'As inscrições desta competição não estão abertas.');
      }
      const clubOk = db.prepare(`SELECT id FROM competition_clubs WHERE competition_id = ? AND club_id = ? AND status = 'aprovado'`).get(comp.id, ctx.user.club_id);
      if (!clubOk) throw new HttpError(400, 'clube_nao_inscrito', 'Seu clube não está inscrito nesta competição.');
    }
    if (db.prepare('SELECT id FROM competition_players WHERE competition_id = ? AND player_id = ?').get(comp.id, playerId)) {
      throw new HttpError(409, 'ja_inscrito', 'Jogador já inscrito nesta competição.');
    }
    const status = isStaff ? 'aprovado' : 'pendente';
    db.prepare(`INSERT INTO competition_players (competition_id, player_id, status, requested_by, decided_by, created_at, decided_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(comp.id, playerId, status, ctx.user.id, isStaff ? ctx.user.id : null, nowISO(), isStaff ? nowISO() : null);
    audit.log(ctx.user.id, 'inscricao_jogador.solicitada', 'competition_players', `${comp.id}:${playerId}`, {
      jogador: p.full_name, ccaf_id: p.ccaf_id, competicao: comp.name, situacao: status,
    }, ctx.ip);
    if (!isStaff) {
      const { notifyAdmins } = require('../lib/notify');
      notifyAdmins({ type: 'solicitacao', title: 'Inscrição de jogador aguardando aprovação', body: `${p.full_name} — ${comp.name}`, link: '#/administracao?tab=solicitacoes' });
    }
    return { ok: true, status };
  });

  // ---- Listar jogadores inscritos ----
  app.get('/api/v1/competitions/:id/players', (ctx) => {
    const db = getDb();
    const comp = compRow(parseInt(ctx.params.id, 10));
    if (!comp) throw new HttpError(404, 'nao_encontrado', 'Competição não encontrada.');
    const isStaff = ctx.user.role === 'admin' || ctx.user.role === 'auxiliar';
    const status = isStaff ? (ctx.query.status || null) : 'aprovado';
    let sql = `SELECT cp.status AS inscricao, p.*, c.name AS club_name, c.abbreviation, c.shield_path
      FROM competition_players cp JOIN players p ON p.id = cp.player_id
      LEFT JOIN clubs c ON c.id = p.club_id WHERE cp.competition_id = ?`;
    const params = [comp.id];
    if (status) { sql += ' AND cp.status = ?'; params.push(status); }
    if (!isStaff && ctx.user.role === 'dirigente' && ctx.query.mine === '1') {
      sql += ' AND p.club_id = ?'; params.push(ctx.user.club_id);
    }
    sql += ' ORDER BY p.full_name COLLATE NOCASE';
    return db.prepare(sql).all(...params).map(r => ({
      id: r.id, ccaf_id: r.ccaf_id, full_name: r.full_name, position: r.position,
      shirt_number: r.shirt_number, status: r.status, inscricao: r.inscricao,
      club_id: r.club_id, club_name: r.club_name, club_abbreviation: r.abbreviation,
      club_shield: r.shield_path ? `/api/v1/media/${r.shield_path}` : null,
    }));
  });

  // ---- Decidir inscrição de jogador (administração) ----
  app.post('/api/v1/competition-players/:id/decide', { perm: 'players.manage' }, (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const cp = db.prepare(`SELECT cp.*, p.full_name, p.club_id FROM competition_players cp JOIN players p ON p.id = cp.player_id WHERE cp.id = ?`).get(id);
    if (!cp) throw new HttpError(404, 'nao_encontrado', 'Inscrição não encontrada.');
    if (cp.status !== 'pendente') throw new HttpError(400, 'ja_tratada', 'Esta inscrição já foi tratada.');
    const action = ctx.body?.action;
    if (!['aprovar', 'recusar'].includes(action)) throw new HttpError(400, 'acao_invalida', 'Ação inválida.');
    const newStatus = action === 'aprovar' ? 'aprovado' : 'recusado';
    db.prepare('UPDATE competition_players SET status = ?, decided_by = ?, decided_at = ? WHERE id = ?')
      .run(newStatus, ctx.user.id, nowISO(), id);
    const comp = compRow(cp.competition_id);
    audit.log(ctx.user.id, action === 'aprovar' ? 'inscricao_jogador.aprovada' : 'inscricao_jogador.recusada',
      'competition_players', id, { jogador: cp.full_name, competicao: comp ? comp.name : null }, ctx.ip);
    // Notifica dirigentes do clube do jogador
    const dirs = db.prepare(`SELECT id FROM users WHERE club_id = ? AND role = 'dirigente'`).all(cp.club_id ?? -1);
    for (const d of dirs) notify(d.id, {
      type: 'solicitacao',
      title: action === 'aprovar' ? 'Inscrição aprovada' : 'Inscrição recusada',
      body: `${cp.full_name} em ${comp ? comp.name : 'competição'}: ${newStatus}.`,
      link: '#/competicoes/' + cp.competition_id,
    });
    return { ok: true };
  });

  // ---- Classificação ----

  // ---- Gerador de tabela (pontos corridos / mata-mata) ----
  app.post('/api/v1/competitions/:id/generate-fixtures', { perm: 'competitions.manage' }, (ctx) => {
    const db = getDb();
    const comp = compRow(parseInt(ctx.params.id, 10));
    if (!comp) throw new HttpError(404, 'nao_encontrado', 'Competição não encontrada.');
    const b = ctx.body || {};
    const format = b.format === 'mata_mata' ? 'mata_mata' : 'pontos_corridos';
    const legs = b.legs === 2 ? 2 : 1;
    const clubs = db.prepare(`
      SELECT c.* FROM competition_clubs cc JOIN clubs c ON c.id = cc.club_id
      WHERE cc.competition_id = ? AND cc.status = 'aprovado' AND c.status = 'ativo'
      ORDER BY cc.id`).all(comp.id);
    if (clubs.length < 2) throw new HttpError(400, 'poucos_clubes', 'Inscreva e aprove pelo menos 2 clubes antes de gerar a tabela.');
    const existing = db.prepare(`SELECT COUNT(*) c FROM matches WHERE competition_id = ?`).get(comp.id).c;
    if (existing && !b.replace) throw new HttpError(400, 'ja_existem_partidas',
      `Já existem ${existing} partidas. Confirme substituir para gerar de novo.`);
    if (existing && b.replace) {
      const played = db.prepare(`SELECT COUNT(*) c FROM matches WHERE competition_id = ? AND sheet_status != 'pendente'`).get(comp.id).c;
      if (played) throw new HttpError(400, 'partidas_jogadas', 'Há partidas com súmula preenchida; não é seguro substituir a tabela.');
      db.prepare(`DELETE FROM matches WHERE competition_id = ?`).run(comp.id);
    }
    const start = b.start_date ? new Date(b.start_date) : null;
    const interval = Math.max(1, parseInt(b.interval_days, 10) || 7);
    const dateFor = (roundIdx) => start && !isNaN(start)
      ? new Date(start.getTime() + roundIdx * interval * 86400000).toISOString() : null;
    const insert = db.prepare(`INSERT INTO matches
      (competition_id, round, phase, bracket_slot, next_match_id, next_slot, home_club_id, away_club_id,
       date_time, venue, status, sheet_status, created_at, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'agendada', 'pendente', ?, ?)`);
    let created = 0;
    db.exec('BEGIN');
    try {
      if (format === 'pontos_corridos') {
        // Método do círculo: todos contra todos
        const ids = clubs.map(c => c.id);
        if (ids.length % 2) ids.push(null); // folga
        const n = ids.length;
        let arr = [...ids];
        const rounds = [];
        for (let r = 0; r < n - 1; r++) {
          const games = [];
          for (let i = 0; i < n / 2; i++) {
            const a = arr[i], c = arr[n - 1 - i];
            if (a && c) games.push(r % 2 ? [c, a] : [a, c]);
          }
          rounds.push(games);
          arr = [arr[0], arr[n - 1], ...arr.slice(1, n - 1)];
        }
        const allRounds = legs === 2
          ? [...rounds, ...rounds.map(g => g.map(([h, a]) => [a, h]))] : rounds;
        allRounds.forEach((games, ri) => {
          for (const [h, a] of games) {
            insert.run(comp.id, ri + 1, legs === 2 ? (ri < rounds.length ? 'Turno' : 'Returno') : null,
              null, null, null, h, a, dateFor(ri), b.venue || null, nowISO(), ctx.user.id);
            created++;
          }
        });
      } else {
        // Mata-mata: chaveamento com cabeças de chave pela ordem de inscrição
        const size = Math.pow(2, Math.ceil(Math.log2(clubs.length)));
        const phaseName = (teams) => teams === 2 ? 'Final' : teams === 4 ? 'Semifinal'
          : teams === 8 ? 'Quartas de final' : teams === 16 ? 'Oitavas de final' : `Fase de ${teams}`;
        // ordem de chaveamento padrão (1xN, 4x5, ...)
        let seeds = [1, 2];
        while (seeds.length < size) {
          const m = seeds.length * 2;
          seeds = seeds.flatMap(s => [s, m + 1 - s]);
        }
        const seeded = seeds.map(s => clubs[s - 1]?.id || null);
        const phases = [];
        for (let teams = size; teams >= 2; teams /= 2) phases.push(teams);
        // cria da final pra trás pra ligar next_match_id
        const idsByPhase = {};
        [...phases].reverse().forEach((teams, revIdx) => {
          const phaseIdx = phases.length - 1 - revIdx;
          idsByPhase[teams] = [];
          for (let slot = 0; slot < teams / 2; slot++) {
            const nextId = teams === 2 ? null : idsByPhase[teams / 2][Math.floor(slot / 2)];
            const nextSlot = teams === 2 ? null : (slot % 2 === 0 ? 'home' : 'away');
            let home = null, away = null;
            if (teams === size) { home = seeded[slot * 2]; away = seeded[slot * 2 + 1]; }
            const info = insert.run(comp.id, phaseIdx + 1, phaseName(teams), slot + 1,
              nextId, nextSlot, home, away, dateFor(phaseIdx), b.venue || null, nowISO(), ctx.user.id);
            idsByPhase[teams].push(info.lastInsertRowid);
            created++;
          }
        });
        // byes: clube sem adversário avança direto
        for (let slot = 0; slot < size / 2; slot++) {
          const home = seeded[slot * 2], away = seeded[slot * 2 + 1];
          if ((home && !away) || (!home && away)) {
            const winner = home || away;
            const matchId = idsByPhase[size][slot];
            const m = db.prepare('SELECT * FROM matches WHERE id = ?').get(matchId);
            if (m.next_match_id) {
              db.prepare(`UPDATE matches SET ${m.next_slot}_club_id = ? WHERE id = ?`).run(winner, m.next_match_id);
            }
            db.prepare(`UPDATE matches SET status = 'cancelada', sheet_status = 'homologada',
              home_score = ?, away_score = ? WHERE id = ?`)
              .run(home ? 1 : 0, away ? 1 : 0, matchId);
          }
        }
      }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    audit.log(ctx.user.id, 'competicao.tabela_gerada', 'competitions', comp.id,
      { formato: format, turnos: legs, partidas: created }, ctx.ip);
    return { ok: true, format, created };
  });

  app.get('/api/v1/competitions/:id/standings', (ctx) => {
    const comp = compRow(parseInt(ctx.params.id, 10));
    if (!comp) throw new HttpError(404, 'nao_encontrado', 'Competição não encontrada.');
    return computeStandings(comp.id);
  });

  // ---- Artilharia ----
  app.get('/api/v1/competitions/:id/scorers', (ctx) => {
    const db = getDb();
    const comp = compRow(parseInt(ctx.params.id, 10));
    if (!comp) throw new HttpError(404, 'nao_encontrado', 'Competição não encontrada.');
    const rows = db.prepare(`
      SELECT p.id, p.ccaf_id, p.full_name, p.position, c.name AS club_name, c.abbreviation, c.shield_path,
             COUNT(*) AS gols
      FROM match_events e
      JOIN matches m ON m.id = e.match_id AND m.competition_id = ? AND m.sheet_status = 'homologada'
      JOIN players p ON p.id = e.player_id
      LEFT JOIN clubs c ON c.id = e.club_id
      WHERE e.event_type = 'gol'
      GROUP BY p.id ORDER BY gols DESC, p.full_name COLLATE NOCASE LIMIT 50`).all(comp.id);
    return rows.map(r => ({
      player_id: r.id, ccaf_id: r.ccaf_id, full_name: r.full_name, position: r.position,
      club_name: r.club_name, club_abbreviation: r.abbreviation,
      club_shield: r.shield_path ? `/api/v1/media/${r.shield_path}` : null, gols: r.gols,
    }));
  });

  // ---- Estatísticas gerais (cartões, suspensos, totais) ----
  app.get('/api/v1/competitions/:id/stats', (ctx) => {
    const db = getDb();
    const comp = compRow(parseInt(ctx.params.id, 10));
    if (!comp) throw new HttpError(404, 'nao_encontrado', 'Competição não encontrada.');
    const cardsPlayers = db.prepare(`
      SELECT p.id, p.full_name, c.name AS club_name, c.abbreviation,
        SUM(CASE WHEN e.event_type='amarelo' THEN 1 ELSE 0 END) AS amarelos,
        SUM(CASE WHEN e.event_type='vermelho' THEN 1 ELSE 0 END) AS vermelhos
      FROM match_events e
      JOIN matches m ON m.id = e.match_id AND m.competition_id = ? AND m.sheet_status = 'homologada'
      JOIN players p ON p.id = e.player_id
      LEFT JOIN clubs c ON c.id = e.club_id
      WHERE e.event_type IN ('amarelo','vermelho')
      GROUP BY p.id ORDER BY (amarelos + 2*vermelhos) DESC, p.full_name LIMIT 100`).all(comp.id);
    const cardsClubs = db.prepare(`
      SELECT c.id, c.name, c.abbreviation,
        SUM(CASE WHEN e.event_type='amarelo' THEN 1 ELSE 0 END) AS amarelos,
        SUM(CASE WHEN e.event_type='vermelho' THEN 1 ELSE 0 END) AS vermelhos
      FROM match_events e
      JOIN matches m ON m.id = e.match_id AND m.competition_id = ? AND m.sheet_status = 'homologada'
      JOIN clubs c ON c.id = e.club_id
      WHERE e.event_type IN ('amarelo','vermelho')
      GROUP BY c.id ORDER BY (amarelos + 2*vermelhos) DESC`).all(comp.id);
    const totals = db.prepare(`
      SELECT COUNT(*) AS partidas,
        COALESCE(SUM(CASE WHEN sheet_status='homologada' THEN 1 ELSE 0 END),0) AS homologadas,
        COALESCE(SUM(CASE WHEN sheet_status='preenchida' THEN 1 ELSE 0 END),0) AS aguardando,
        COALESCE((SELECT SUM(home_score + away_score) FROM matches WHERE competition_id = ? AND sheet_status='homologada'),0) AS gols
      FROM matches WHERE competition_id = ?`).get(comp.id, comp.id);
    // Suspensão: 3+ amarelos acumulados ou cartão vermelho (critério padrão)
    const suspensos = cardsPlayers.filter(p => p.amarelos >= 3 || p.vermelhos >= 1)
      .map(p => ({ ...p, motivo: p.vermelhos >= 1 ? 'Cartão vermelho' : `Acúmulo de ${p.amarelos} cartões amarelos` }));
    return { totals, cards_players: cardsPlayers, cards_clubs: cardsClubs, suspensos,
      regra: 'Critério padrão: 3 cartões amarelos acumulados ou 1 vermelho implicam suspensão. Critérios por competição serão configuráveis em etapa futura.' };
  });
}

module.exports = { register, computeStandings };
