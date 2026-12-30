'use strict';
// ============================================================
// APP CCAF — Solicitações de Alteração Oficial + Movimentações
// Dirigente NÃO altera campos oficiais diretamente: envia
// solicitação; a CCAF analisa, aprova ou recusa, com registro
// em auditoria e atualização automática quando aprovada.
// Movimentações: janelas controladas pela CCAF; contratação de
// livres, renovação, desligamento e transferência.
// ============================================================
const { getDb } = require('../lib/db');
const { nowISO, OFFICIAL_FIELDS, OFFICIAL_FIELD_LABELS } = require('../lib/util');
const audit = require('../lib/audit');
const { notify, notifyAdmins } = require('../lib/notify');
const { HttpError } = require('../lib/http');

function clubRow(id) { return getDb().prepare('SELECT * FROM clubs WHERE id = ?').get(id); }
function playerRow(id) { return getDb().prepare('SELECT * FROM players WHERE id = ?').get(id); }

function notifyClubDirigentes(clubId, payload) {
  const db = getDb();
  const dirs = db.prepare(`SELECT id FROM users WHERE club_id = ? AND role = 'dirigente'`).all(clubId ?? -1);
  for (const d of dirs) notify(d.id, payload);
}

function register(app) {
  // ============================================================
  // SOLICITAÇÕES DE ALTERAÇÃO OFICIAL
  // ============================================================

  // Criar solicitação (dirigente, próprio clube)
  app.post('/api/v1/change-requests', { roles: ['dirigente'] }, (ctx) => {
    const db = getDb();
    const b = ctx.body || {};
    const field = b.field;
    if (!OFFICIAL_FIELDS.includes(field)) throw new HttpError(400, 'campo_invalido', 'Campo não é alterável por solicitação.');
    const proposed = String(b.proposed_value ?? '').trim();
    if (!proposed) throw new HttpError(400, 'valor_obrigatorio', 'Informe o novo valor.');
    const club = clubRow(ctx.user.club_id);
    if (!club) throw new HttpError(400, 'sem_clube', 'Nenhum clube vinculado ao seu usuário.');
    const dup = db.prepare(`SELECT id FROM change_requests WHERE club_id = ? AND field_name = ? AND status = 'pendente'`).get(club.id, field);
    if (dup) throw new HttpError(409, 'solicitacao_duplicada', 'Já existe uma solicitação pendente para este campo.');
    const info = db.prepare(`INSERT INTO change_requests
      (club_id, requested_by, field_name, current_value, proposed_value, reason, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'pendente', ?)`)
      .run(club.id, ctx.user.id, field, club[field] ?? null, proposed, b.reason || null, nowISO());
    audit.log(ctx.user.id, 'solicitacao_alteracao.criada', 'change_requests', info.lastInsertRowid, {
      clube: club.name, campo: OFFICIAL_FIELD_LABELS[field] || field, de: club[field] ?? null, para: proposed,
    }, ctx.ip);
    notifyAdmins({
      type: 'solicitacao', title: 'Solicitação de alteração oficial',
      body: `${club.name} solicitou alteração de ${OFFICIAL_FIELD_LABELS[field] || field}.`,
      link: '#/administracao?tab=solicitacoes',
    });
    return { ok: true, id: info.lastInsertRowid };
  });

  // Listar (administração: todas; dirigente: do próprio clube)
  app.get('/api/v1/change-requests', (ctx) => {
    const db = getDb();
    let sql = `SELECT cr.*, c.name AS club_name, c.abbreviation, u.full_name AS requester
      FROM change_requests cr JOIN clubs c ON c.id = cr.club_id JOIN users u ON u.id = cr.requested_by`;
    const params = [];
    if (ctx.user.role === 'dirigente') { sql += ' WHERE cr.club_id = ?'; params.push(ctx.user.club_id); }
    if (ctx.query.status) { sql += (params.length ? ' AND' : ' WHERE') + ' cr.status = ?'; params.push(ctx.query.status); }
    sql += ' ORDER BY cr.created_at DESC LIMIT 300';
    return db.prepare(sql).all(...params).map(r => ({ ...r, field_label: OFFICIAL_FIELD_LABELS[r.field_name] || r.field_name }));
  });

  // Decidir (administração)
  app.post('/api/v1/change-requests/:id/decide', { perm: 'clubs.manage' }, (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const cr = db.prepare('SELECT * FROM change_requests WHERE id = ?').get(id);
    if (!cr) throw new HttpError(404, 'nao_encontrado', 'Solicitação não encontrada.');
    if (cr.status !== 'pendente') throw new HttpError(400, 'ja_tratada', 'Esta solicitação já foi tratada.');
    const action = ctx.body?.action;
    const note = ctx.body?.note || null;
    const club = clubRow(cr.club_id);

    if (action === 'aprovar') {
      db.prepare(`UPDATE clubs SET ${cr.field_name} = ? WHERE id = ?`).run(cr.proposed_value, cr.club_id);
      db.prepare(`UPDATE change_requests SET status = 'aprovada', decided_by = ?, decided_at = ?, decision_note = ? WHERE id = ?`)
        .run(ctx.user.id, nowISO(), note, id);
      audit.log(ctx.user.id, 'solicitacao_alteracao.aprovada', 'change_requests', id, {
        clube: club ? club.name : null, campo: OFFICIAL_FIELD_LABELS[cr.field_name] || cr.field_name,
        de: cr.current_value, para: cr.proposed_value,
      }, ctx.ip);
      notifyClubDirigentes(cr.club_id, {
        type: 'solicitacao', title: 'Alteração oficial aprovada',
        body: `${OFFICIAL_FIELD_LABELS[cr.field_name] || cr.field_name} atualizado para "${cr.proposed_value}".`,
        link: '#/meu-clube',
      });
      return { ok: true };
    }

    if (action === 'recusar') {
      db.prepare(`UPDATE change_requests SET status = 'recusada', decided_by = ?, decided_at = ?, decision_note = ? WHERE id = ?`)
        .run(ctx.user.id, nowISO(), note, id);
      audit.log(ctx.user.id, 'solicitacao_alteracao.recusada', 'change_requests', id, {
        clube: club ? club.name : null, campo: OFFICIAL_FIELD_LABELS[cr.field_name] || cr.field_name, motivo: note,
      }, ctx.ip);
      notifyClubDirigentes(cr.club_id, {
        type: 'solicitacao', title: 'Alteração oficial recusada',
        body: `${OFFICIAL_FIELD_LABELS[cr.field_name] || cr.field_name}: ${note || 'solicitação recusada pela CCAF.'}`,
        link: '#/solicitacoes',
      });
      return { ok: true };
    }

    throw new HttpError(400, 'acao_invalida', 'Ação inválida. Use: aprovar ou recusar.');
  });

  // ============================================================
  // MOVIMENTAÇÕES (janelas e solicitações)
  // ============================================================

  // Janela ativa / listagem
  app.get('/api/v1/transfer-windows', (ctx) => {
    const db = getDb();
    const rows = db.prepare('SELECT * FROM transfer_windows ORDER BY opens_at DESC LIMIT 50').all();
    const now = nowISO();
    for (const w of rows) {
      // Fechamento automático por data (a situação oficial é controlada pela CCAF)
      if (w.status === 'aberta' && w.closes_at < now) {
        db.prepare(`UPDATE transfer_windows SET status = 'fechada' WHERE id = ?`).run(w.id);
        w.status = 'fechada';
      }
    }
    const ativa = db.prepare(`SELECT * FROM transfer_windows WHERE status = 'aberta' AND opens_at <= ? AND closes_at >= ? ORDER BY closes_at LIMIT 1`).get(now, now);
    return { janelas: rows, janela_ativa: ativa || null };
  });

  // Abrir janela (administração) — fecha automaticamente as demais
  app.post('/api/v1/transfer-windows', { perm: 'transfers.manage' }, (ctx) => {
    const db = getDb();
    const b = ctx.body || {};
    if (!b.name || !b.opens_at || !b.closes_at) throw new HttpError(400, 'dados_incompletos', 'Informe nome, início e fim da janela.');
    if (b.opens_at >= b.closes_at) throw new HttpError(400, 'datas_invalidas', 'O início deve ser anterior ao fim.');
    db.prepare(`UPDATE transfer_windows SET status = 'fechada' WHERE status = 'aberta'`).run();
    const info = db.prepare(`INSERT INTO transfer_windows (name, opens_at, closes_at, status, created_at, created_by)
      VALUES (?, ?, ?, 'aberta', ?, ?)`).run(String(b.name).trim(), b.opens_at, b.closes_at, nowISO(), ctx.user.id);
    audit.log(ctx.user.id, 'janela.aberta', 'transfer_windows', info.lastInsertRowid, { nome: b.name, inicio: b.opens_at, fim: b.closes_at }, ctx.ip);
    return { ok: true, id: info.lastInsertRowid };
  });

  // Fechar janela (administração)
  app.post('/api/v1/transfer-windows/:id/close', { perm: 'transfers.manage' }, (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const w = db.prepare('SELECT * FROM transfer_windows WHERE id = ?').get(id);
    if (!w) throw new HttpError(404, 'nao_encontrado', 'Janela não encontrada.');
    db.prepare(`UPDATE transfer_windows SET status = 'fechada' WHERE id = ?`).run(id);
    audit.log(ctx.user.id, 'janela.fechada', 'transfer_windows', id, { nome: w.name }, ctx.ip);
    return { ok: true };
  });

  // Criar solicitação de movimentação (dirigente)
  app.post('/api/v1/transfer-requests', { roles: ['dirigente'] }, (ctx) => {
    const db = getDb();
    const b = ctx.body || {};
    const type = b.movement_type;
    if (!['contratacao', 'renovacao', 'desligamento', 'transferencia'].includes(type)) {
      throw new HttpError(400, 'tipo_invalido', 'Tipo de movimentação inválido.');
    }
    const now = nowISO();
    const window = db.prepare(`SELECT * FROM transfer_windows WHERE status = 'aberta' AND opens_at <= ? AND closes_at >= ? LIMIT 1`).get(now, now);
    if (!window) throw new HttpError(400, 'janela_fechada', 'Não há janela de movimentação aberta. Consulte a CCAF.');

    const club = clubRow(ctx.user.club_id);
    if (!club) throw new HttpError(400, 'sem_clube', 'Nenhum clube vinculado ao seu usuário.');
    const player = playerRow(parseInt(b.player_id, 10));
    if (!player) throw new HttpError(400, 'jogador_invalido', 'Jogador não encontrado.');

    let originClubId = null;
    if (type === 'contratacao') {
      if (player.club_id) throw new HttpError(400, 'jogador_vinculado', 'Contratação é apenas para jogadores livres (sem clube).');
    } else if (type === 'renovacao' || type === 'desligamento') {
      if (player.club_id !== club.id) throw new HttpError(403, 'sem_permissao', 'Só é possível renovar/desligar jogadores do próprio clube.');
    } else if (type === 'transferencia') {
      if (!player.club_id) throw new HttpError(400, 'jogador_livre', 'Para jogadores livres use o tipo contratação.');
      if (player.club_id === club.id) throw new HttpError(400, 'mesmo_clube', 'O jogador já pertence ao seu clube.');
      originClubId = player.club_id;
    }

    const dup = db.prepare(`SELECT id FROM transfer_requests WHERE player_id = ? AND status = 'pendente'`).get(player.id);
    if (dup) throw new HttpError(409, 'solicitacao_duplicada', 'Já existe uma movimentação pendente para este jogador.');

    const info = db.prepare(`INSERT INTO transfer_requests
      (club_id, player_id, origin_club_id, movement_type, note, status, requested_by, created_at)
      VALUES (?, ?, ?, ?, ?, 'pendente', ?, ?)`)
      .run(club.id, player.id, originClubId, type, b.note || null, ctx.user.id, nowISO());
    audit.log(ctx.user.id, 'movimentacao.solicitada', 'transfer_requests', info.lastInsertRowid, {
      tipo: type, jogador: player.full_name, ccaf_id: player.ccaf_id, clube_solicitante: club.name, janela: window.name,
    }, ctx.ip);
    notifyAdmins({
      type: 'solicitacao', title: 'Solicitação de movimentação',
      body: `${club.name}: ${type} de ${player.full_name}.`,
      link: '#/administracao?tab=solicitacoes',
    });
    return { ok: true, id: info.lastInsertRowid };
  });

  // Listar movimentações (administração: todas; dirigente: do clube)
  app.get('/api/v1/transfer-requests', (ctx) => {
    const db = getDb();
    let sql = `SELECT tr.*, p.full_name AS player_name, p.ccaf_id AS player_ccaf_id, p.position,
        cd.name AS club_name, cd.abbreviation AS club_abbr, co.name AS origin_club_name,
        u.full_name AS requester, w.name AS window_name
      FROM transfer_requests tr
      JOIN players p ON p.id = tr.player_id
      JOIN clubs cd ON cd.id = tr.club_id
      LEFT JOIN clubs co ON co.id = tr.origin_club_id
      JOIN users u ON u.id = tr.requested_by
      LEFT JOIN transfer_windows w ON w.opens_at <= tr.created_at AND w.closes_at >= tr.created_at`;
    const params = [];
    if (ctx.user.role === 'dirigente') { sql += ' WHERE tr.club_id = ?'; params.push(ctx.user.club_id); }
    if (ctx.query.status) { sql += (params.length ? ' AND' : ' WHERE') + ' tr.status = ?'; params.push(ctx.query.status); }
    sql += ' ORDER BY tr.created_at DESC LIMIT 300';
    return db.prepare(sql).all(...params);
  });

  // Decidir movimentação (administração)
  app.post('/api/v1/transfer-requests/:id/decide', { perm: 'transfers.manage' }, (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const tr = db.prepare('SELECT * FROM transfer_requests WHERE id = ?').get(id);
    if (!tr) throw new HttpError(404, 'nao_encontrado', 'Solicitação não encontrada.');
    if (tr.status !== 'pendente') throw new HttpError(400, 'ja_tratada', 'Esta solicitação já foi tratada.');
    const action = ctx.body?.action;
    const note = ctx.body?.note || null;
    const player = playerRow(tr.player_id);
    const club = clubRow(tr.club_id);

    if (action === 'aprovar') {
      if (tr.movement_type === 'contratacao' || tr.movement_type === 'transferencia') {
        db.prepare('UPDATE players SET club_id = ? WHERE id = ?').run(tr.club_id, tr.player_id);
      } else if (tr.movement_type === 'desligamento') {
        db.prepare('UPDATE players SET club_id = NULL WHERE id = ?').run(tr.player_id);
      }
      db.prepare(`INSERT INTO player_history (player_id, club_from_id, club_to_id, movement_type, note, created_at, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .run(tr.player_id, tr.movement_type === 'renovacao' ? tr.club_id : (tr.origin_club_id ?? null),
             tr.movement_type === 'desligamento' ? null : tr.club_id,
             tr.movement_type, note || tr.note || null, nowISO(), ctx.user.id);
      db.prepare(`UPDATE transfer_requests SET status = 'aprovada', decided_by = ?, decided_at = ?, decision_note = ? WHERE id = ?`)
        .run(ctx.user.id, nowISO(), note, id);
      audit.log(ctx.user.id, 'movimentacao.aprovada', 'transfer_requests', id, {
        tipo: tr.movement_type, jogador: player ? player.full_name : null,
        clube: club ? club.name : null, origem: tr.origin_club_id ? (clubRow(tr.origin_club_id) || {}).name : null,
      }, ctx.ip);
      notifyClubDirigentes(tr.club_id, {
        type: 'movimentacao', title: 'Movimentação aprovada',
        body: `${tr.movement_type} de ${player ? player.full_name : ''} aprovada pela CCAF.`,
        link: '#/movimentacoes',
      });
      if (tr.origin_club_id) {
        notifyClubDirigentes(tr.origin_club_id, {
          type: 'movimentacao', title: 'Transferência de jogador homologada',
          body: `${player ? player.full_name : ''} foi transferido para ${club ? club.name : 'outro clube'} com aprovação da CCAF.`,
          link: '#/movimentacoes',
        });
      }
      return { ok: true };
    }

    if (action === 'recusar') {
      db.prepare(`UPDATE transfer_requests SET status = 'recusada', decided_by = ?, decided_at = ?, decision_note = ? WHERE id = ?`)
        .run(ctx.user.id, nowISO(), note, id);
      audit.log(ctx.user.id, 'movimentacao.recusada', 'transfer_requests', id, {
        tipo: tr.movement_type, jogador: player ? player.full_name : null, motivo: note,
      }, ctx.ip);
      notifyClubDirigentes(tr.club_id, {
        type: 'movimentacao', title: 'Movimentação recusada',
        body: `${player ? player.full_name : ''}: ${note || 'solicitação recusada pela CCAF.'}`,
        link: '#/movimentacoes',
      });
      return { ok: true };
    }

    throw new HttpError(400, 'acao_invalida', 'Ação inválida. Use: aprovar ou recusar.');
  });
}

module.exports = { register };
