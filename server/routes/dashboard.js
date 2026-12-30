'use strict';
// ============================================================
// APP CCAF — Painel (dashboard por perfil)
// ============================================================
const { getDb } = require('../lib/db');
const { mapClubPublic, mapPlayer } = require('../lib/maps');

function register(app) {
  app.get('/api/v1/dashboard', (ctx) => {
    const db = getDb();
    const u = ctx.user;

    if (u.role === 'admin' || u.role === 'auxiliar') {
      const count = (sql, ...p) => db.prepare(sql).get(...p).c;
      const pendencias = {
        clubes_pendentes: count(`SELECT COUNT(*) c FROM clubs WHERE status='pendente'`),
        solicitacoes_jogadores: count(`SELECT COUNT(*) c FROM player_requests WHERE status='pendente'`),
        inscricoes_pendentes: count(`SELECT COUNT(*) c FROM competition_players WHERE status='pendente'`),
        alteracoes_pendentes: count(`SELECT COUNT(*) c FROM change_requests WHERE status='pendente'`),
        movimentacoes_pendentes: count(`SELECT COUNT(*) c FROM transfer_requests WHERE status='pendente'`),
        recuperacoes_pendentes: count(`SELECT COUNT(*) c FROM password_reset_requests WHERE status='pendente'`),
        sumulas_aguardando: count(`SELECT COUNT(*) c FROM matches WHERE sheet_status='preenchida'`),
        sumulas_pendentes: count(`SELECT COUNT(*) c FROM matches WHERE sheet_status='pendente' AND status='agendada' AND date_time < ?`, new Date().toISOString()),
      };
      const atividade = db.prepare(`
        SELECT a.action, a.entity, a.created_at, u.full_name AS user_name, a.details
        FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
        ORDER BY a.created_at DESC LIMIT 10`).all()
        .map(r => ({ ...r, details: r.details ? JSON.parse(r.details) : null }));
      const proximas = db.prepare(`
        SELECT m.* FROM matches m WHERE m.status='agendada' AND m.date_time >= ? ORDER BY m.date_time LIMIT 6`).all(new Date().toISOString());
      return {
        perfil: u.role,
        totais: {
          clubes: count(`SELECT COUNT(*) c FROM clubs`),
          clubes_ativos: count(`SELECT COUNT(*) c FROM clubs WHERE status='ativo'`),
          jogadores: count(`SELECT COUNT(*) c FROM players`),
          competicoes_ativas: count(`SELECT COUNT(*) c FROM competitions WHERE status IN ('inscricoes','andamento')`),
          partidas_realizadas: count(`SELECT COUNT(*) c FROM matches WHERE status='realizada'`),
          partidas_agendadas: count(`SELECT COUNT(*) c FROM matches WHERE status='agendada'`),
          gols: db.prepare(`SELECT COALESCE(SUM(home_score+away_score),0) g FROM matches WHERE sheet_status='homologada'`).get().g,
          usuarios: count(`SELECT COUNT(*) c FROM users`),
        },
        pendencias,
        atividade_recente: atividade,
        proximas_partidas: proximas.map(m => ({
          id: m.id, date_time: m.date_time, round: m.round, sheet_status: m.sheet_status,
          home: mapClubPublic(db.prepare('SELECT * FROM clubs WHERE id=?').get(m.home_club_id)),
          away: mapClubPublic(db.prepare('SELECT * FROM clubs WHERE id=?').get(m.away_club_id)),
          placar: m.home_score != null ? `${m.home_score} × ${m.away_score}` : null,
        })),
      };
    }

    if (u.role === 'dirigente') {
      const club = u.club_id ? db.prepare('SELECT * FROM clubs WHERE id = ?').get(u.club_id) : null;
      const elenco = u.club_id ? db.prepare('SELECT COUNT(*) c FROM players WHERE club_id = ?').get(u.club_id).c : 0;
      const proximas = u.club_id
        ? db.prepare(`SELECT * FROM matches WHERE status='agendada' AND date_time >= ? AND (home_club_id=? OR away_club_id=?) ORDER BY date_time LIMIT 5`)
            .all(new Date().toISOString(), u.club_id, u.club_id)
        : [];
      const resultados = u.club_id
        ? db.prepare(`SELECT * FROM matches WHERE sheet_status='homologada' AND (home_club_id=? OR away_club_id=?) ORDER BY date_time DESC LIMIT 5`)
            .all(u.club_id, u.club_id)
        : [];
      const pend = db.prepare(`
        SELECT 'jogador' AS tipo, id, full_name AS descricao, status, created_at FROM player_requests WHERE club_id = ? AND status='pendente'
        UNION ALL
        SELECT 'alteracao' AS tipo, id, field_name AS descricao, status, created_at FROM change_requests WHERE club_id = ? AND status='pendente'
        UNION ALL
        SELECT 'movimentacao' AS tipo, id, movement_type AS descricao, status, created_at FROM transfer_requests WHERE club_id = ? AND status='pendente'
        ORDER BY created_at DESC LIMIT 10`).all(u.club_id ?? -1, u.club_id ?? -1, u.club_id ?? -1);
      const unread = db.prepare('SELECT COUNT(*) c FROM messages WHERE recipient_id = ? AND read_at IS NULL').get(u.id).c;
      const matchLite = (m) => ({
        id: m.id, date_time: m.date_time, round: m.round, sheet_status: m.sheet_status,
        home: mapClubPublic(db.prepare('SELECT * FROM clubs WHERE id=?').get(m.home_club_id)),
        away: mapClubPublic(db.prepare('SELECT * FROM clubs WHERE id=?').get(m.away_club_id)),
        placar: m.home_score != null ? `${m.home_score} × ${m.away_score}` : null,
      });
      return {
        perfil: 'dirigente',
        clube: club ? mapClubPublic(club) : null,
        elenco,
        pendencias: pend,
        mensagens_nao_lidas: unread,
        proximas_partidas: proximas.map(matchLite),
        ultimos_resultados: resultados.map(matchLite),
      };
    }

    if (u.role === 'jogador') {
      const player = u.player_id ? db.prepare('SELECT * FROM players WHERE id = ?').get(u.player_id) : null;
      const club = player && player.club_id ? db.prepare('SELECT * FROM clubs WHERE id = ?').get(player.club_id) : (u.club_id ? db.prepare('SELECT * FROM clubs WHERE id = ?').get(u.club_id) : null);
      const stats = db.prepare(`
        SELECT
          COALESCE(SUM(CASE WHEN e.event_type='gol' THEN 1 ELSE 0 END),0) AS gols,
          COALESCE(SUM(CASE WHEN e.event_type='amarelo' THEN 1 ELSE 0 END),0) AS amarelos,
          COALESCE(SUM(CASE WHEN e.event_type='vermelho' THEN 1 ELSE 0 END),0) AS vermelhos
        FROM match_events e JOIN matches m ON m.id = e.match_id
        WHERE e.player_id = ? AND m.sheet_status='homologada'`).get(u.player_id ?? -1);
      const competicoes = db.prepare(`
        SELECT c.id, c.name, c.season FROM competition_players cp
        JOIN competitions c ON c.id = cp.competition_id
        WHERE cp.player_id = ? AND cp.status='aprovado'`).all(u.player_id ?? -1);
      const proximas = club
        ? db.prepare(`SELECT * FROM matches WHERE status='agendada' AND date_time >= ? AND (home_club_id=? OR away_club_id=?) ORDER BY date_time LIMIT 5`)
            .all(new Date().toISOString(), club.id, club.id)
        : [];
      const unread = db.prepare('SELECT COUNT(*) c FROM messages WHERE recipient_id = ? AND read_at IS NULL').get(u.id).c;
      return {
        perfil: 'jogador',
        jogador: player ? mapPlayer(player, { club }) : null,
        clube: club ? mapClubPublic(club) : null,
        stats, competicoes,
        mensagens_nao_lidas: unread,
        proximas_partidas: proximas.map(m => ({
          id: m.id, date_time: m.date_time, round: m.round,
          home: mapClubPublic(db.prepare('SELECT * FROM clubs WHERE id=?').get(m.home_club_id)),
          away: mapClubPublic(db.prepare('SELECT * FROM clubs WHERE id=?').get(m.away_club_id)),
          placar: m.home_score != null ? `${m.home_score} × ${m.away_score}` : null,
        })),
      };
    }
  });
}

module.exports = { register };
