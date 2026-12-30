'use strict';
// ============================================================
// APP CCAF — Seed: dados de demonstração identificados como TESTE
// Executado automaticamente na primeira inicialização (banco vazio)
// ou manualmente: node server/seed.js [--fresh]
// ============================================================
const fs = require('fs');
const path = require('path');
const config = require('./lib/env');
const { getDb, migrate } = require('./lib/db');
const { nowISO, nextCcafId } = require('./lib/util');
const { hashPassword } = require('./lib/passwords');
const audit = require('./lib/audit');
const { notify } = require('./lib/notify');

function insertUser(db, { ccafId, username, password, fullName, email, role, clubId, playerId, permissions = [], createdBy = null }) {
  const { hash, salt } = hashPassword(password);
  const info = db.prepare(`INSERT INTO users
    (ccaf_id, username, password_hash, password_salt, full_name, email, role, club_id, player_id,
     permissions, status, must_change_password, temp_generated_at, created_at, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ativo', 1, ?, ?, ?)`)
    .run(ccafId, username, hash, salt, fullName, email || null, role, clubId || null, playerId || null,
         JSON.stringify(permissions), nowISO(), nowISO(), createdBy);
  audit.log(createdBy, 'user.criado', 'users', info.lastInsertRowid, { ccaf_id: ccafId, username, role, origem: 'seed' });
  return info.lastInsertRowid;
}

function insertPlayer(db, { fullName, birthDate, position, number, clubId, createdBy }) {
  const ccafId = nextCcafId(db, 'jogador');
  const info = db.prepare(`INSERT INTO players
    (ccaf_id, full_name, birth_date, position, shirt_number, club_id, status, is_test, created_at, created_by)
    VALUES (?, ?, ?, ?, ?, ?, 'ativo', 1, ?, ?)`)
    .run(ccafId, fullName, birthDate, position, number, clubId || null, nowISO(), createdBy);
  audit.log(createdBy, 'jogador.cadastrado', 'players', info.lastInsertRowid, { nome: fullName, ccaf_id: ccafId, origem: 'seed' });
  return { id: info.lastInsertRowid, ccaf_id: ccafId, club_id: clubId || null };
}

function runSeed(demo = true) {
  const db = getDb();

  // ---------- Usuários CCAF ----------
  const adminId = insertUser(db, {
    ccafId: nextCcafId(db, 'admin'), username: config.ADMIN_USERNAME, password: config.ADMIN_INITIAL_PASSWORD,
    fullName: 'Administração CCAF', email: 'administracao@ccaf.com.br', role: 'admin',
  });
  if (!demo) {
    console.log('[seed] Administrador inicial criado (sem dados de demonstração).');
    return;
  }
  const auxId = insertUser(db, {
    ccafId: nextCcafId(db, 'auxiliar'), username: 'auxiliar1', password: 'Ccaf@Aux2026',
    fullName: 'Auxiliar CCAF (Teste)', role: 'auxiliar', permissions: ['matches.manage', 'sheets.fill'], createdBy: adminId,
  });

  // ---------- Clubes TESTE ----------
  const clubDef = [
    { name: 'Teste Alvinegro FC', official: 'Clube de Futebol Teste Alvinegro', abbr: 'TAF', cnpj: '11.222.333/0001-44', city: 'Cidade Teste', state: 'TT', founded: 1975, colors: 'Preto e Branco' },
    { name: 'Teste Esporte Clube', official: 'Teste Esporte Clube', abbr: 'TEC', cnpj: '22.333.444/0001-55', city: 'Vila Teste', state: 'TT', founded: 1982, colors: 'Azul e Branco' },
    { name: 'Teste Atlético Clube', official: 'Teste Atlético Clube', abbr: 'TAC', cnpj: '33.444.555/0001-66', city: 'Porto Teste', state: 'TT', founded: 1968, colors: 'Verde e Amarelo' },
  ];
  const clubIds = [];
  for (const c of clubDef) {
    const info = db.prepare(`INSERT INTO clubs
      (name, official_name, abbreviation, cnpj, modality, city, state, founded_year, colors, phone, email,
       status, is_test, created_at, created_by)
      VALUES (?, ?, ?, ?, 'Futebol de Campo', ?, ?, ?, ?, '(00) 0000-0000', 'contato@teste.cc', 'ativo', 1, ?, ?)`)
      .run(c.name, c.official, c.abbr, c.cnpj, c.city, c.state, c.founded, c.colors, nowISO(), adminId);
    clubIds.push(info.lastInsertRowid);
    audit.log(adminId, 'clube.criado', 'clubs', info.lastInsertRowid, { nome: c.name, sigla: c.abbr, origem: 'seed' });
    audit.log(adminId, 'clube.situacao_alterada', 'clubs', info.lastInsertRowid, { nome: c.name, de: 'pendente', para: 'ativo', origem: 'seed' });
  }

  // ---------- Dirigentes (TESTE) ----------
  const dirDefs = [
    { username: 'dir.alvinegro', name: 'Dirigente Teste Um', club: 0 },
    { username: 'dir.esporte', name: 'Dirigente Teste Dois', club: 1 },
    { username: 'dir.atletico', name: 'Dirigente Teste Três', club: 2 },
  ];
  const dirIds = [];
  for (const d of dirDefs) {
    dirIds.push(insertUser(db, {
      ccafId: nextCcafId(db, 'dirigente'), username: d.username, password: 'Ccaf@Dir2026',
      fullName: d.name, role: 'dirigente', clubId: clubIds[d.club], createdBy: adminId,
    }));
  }

  // ---------- Jogadores (TESTE) ----------
  const squad = (clubIdx, names) => names.map(([nome, pos, num, nasc]) =>
    insertPlayer(db, { fullName: nome, birthDate: nasc, position: pos, number: num, clubId: clubIds[clubIdx], createdBy: adminId }));

  const taf = squad(0, [
    ['Carlos Teste', 'ATA', 9, '1995-03-12'], ['Bruno Teste', 'MEI', 10, '1997-07-04'],
    ['Diego Teste', 'ATA', 11, '1999-01-25'], ['Eduardo Teste', 'VOL', 5, '1994-11-02'],
    ['Felipe Teste', 'ZAG', 4, '1993-05-30'], ['Gustavo Teste', 'GOL', 1, '1991-09-18'],
    ['Henrique Teste', 'LAT', 2, '1998-02-14'], ['Igor Teste', 'ZAG', 3, '1996-06-21'],
  ]);
  const tec = squad(1, [
    ['João Teste', 'GOL', 1, '1992-04-08'], ['Kaique Teste', 'ZAG', 4, '1995-08-17'],
    ['Lucas Teste', 'LAT', 2, '1997-12-01'], ['Marcos Teste', 'VOL', 5, '1994-10-09'],
    ['Nathan Teste', 'MEI', 8, '1998-03-23'], ['Otávio Teste', 'ATA', 9, '1996-05-15'],
    ['Pedro Teste', 'ATA', 11, '1999-09-27'], ['Rafael Teste', 'MEI', 7, '1993-07-07'],
  ]);
  const tac = squad(2, [
    ['Rafael Souza Teste', 'GOL', 1, '1992-02-11'], ['Sérgio Teste', 'ZAG', 3, '1994-06-19'],
    ['Thiago Teste', 'ZAG', 4, '1995-01-29'], ['Ubiratan Teste', 'LAT', 6, '1997-11-05'],
    ['Vitor Teste', 'MEI', 8, '1996-04-16'], ['Wesley Teste', 'ATA', 10, '1998-08-22'],
    ['Yuri Teste', 'ATA', 7, '1999-12-30'], ['Zeca Teste', 'VOL', 5, '1993-03-03'],
  ]);
  // Jogadores livres (TESTE)
  const livres = [
    insertPlayer(db, { fullName: 'Fábio Teste Livre', birthDate: '1994-08-08', position: 'MEI', number: null, clubId: null, createdBy: adminId }),
    insertPlayer(db, { fullName: 'Gilberto Teste Livre', birthDate: '1996-10-10', position: 'ATA', number: null, clubId: null, createdBy: adminId }),
  ];

  // Contas de jogador (TESTE)
  insertUser(db, { ccafId: taf[0].ccaf_id, username: 'jogador.carlos', password: 'Ccaf@Jog2026', fullName: 'Carlos Teste', role: 'jogador', clubId: clubIds[0], playerId: taf[0].id, createdBy: adminId });
  insertUser(db, { ccafId: tec[3].ccaf_id, username: 'jogador.marcos', password: 'Ccaf@Jog2026', fullName: 'Marcos Teste', role: 'jogador', clubId: clubIds[1], playerId: tec[3].id, createdBy: adminId });

  // Histórico de vínculo
  for (const p of [...taf, ...tec, ...tac]) {
    db.prepare(`INSERT INTO player_history (player_id, club_from_id, club_to_id, movement_type, note, created_at, created_by)
      VALUES (?, NULL, ?, 'contratacao', 'Cadastro inicial (dados TESTE)', ?, ?)`)
      .run(p.id, p.club_id, nowISO(), adminId);
  }

  // ---------- Competição TESTE ----------
  const compInfo = db.prepare(`INSERT INTO competitions
    (name, modality, season, regulation, start_date, end_date, status, is_test, created_at, created_by)
    VALUES ('Copa Teste CCAF', 'Futebol de Campo', '2026', 'Regulamento demonstrativo — dados de TESTE.', '2026-11-01', '2027-02-28', 'andamento', 1, ?, ?)`)
    .run(nowISO(), adminId);
  const compId = compInfo.lastInsertRowid;
  audit.log(adminId, 'competicao.criada', 'competitions', compId, { nome: 'Copa Teste CCAF', temporada: '2026', origem: 'seed' });

  for (const cid of clubIds) {
    db.prepare(`INSERT INTO competition_clubs (competition_id, club_id, status, requested_by, decided_by, created_at, decided_at)
      VALUES (?, ?, 'aprovado', ?, ?, ?, ?)`).run(compId, cid, adminId, adminId, nowISO(), nowISO());
  }
  const allPlayers = [...taf, ...tec, ...tac];
  for (const p of allPlayers) {
    db.prepare(`INSERT INTO competition_players (competition_id, player_id, status, requested_by, decided_by, created_at, decided_at)
      VALUES (?, ?, 'aprovado', ?, ?, ?, ?)`).run(compId, p.id, adminId, adminId, nowISO(), nowISO());
  }

  // ---------- Partidas e súmulas (TESTE) ----------
  const addMatch = (round, home, away, dateTime, venue) => {
    const info = db.prepare(`INSERT INTO matches
      (competition_id, round, home_club_id, away_club_id, date_time, venue, status, sheet_status, created_at, created_by)
      VALUES (?, ?, ?, ?, ?, ?, 'agendada', 'pendente', ?, ?)`)
      .run(compId, round, home, away, dateTime, venue, nowISO(), adminId);
    return info.lastInsertRowid;
  };
  const addEvent = (matchId, clubId, playerId, type, minute, by = adminId) => {
    db.prepare(`INSERT INTO match_events (match_id, club_id, player_id, event_type, minute, created_at, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(matchId, clubId, playerId, type, minute, nowISO(), by);
  };
  const finish = (matchId, hs, as_, { homologate = true, by = adminId } = {}) => {
    db.prepare(`UPDATE matches SET home_score=?, away_score=?, status='realizada', sheet_status='preenchida', sheet_filled_by=?, sheet_filled_at=? WHERE id=?`)
      .run(hs, as_, by, nowISO(), matchId);
    audit.log(by, 'sumula.preenchida', 'matches', matchId, { placar: `${hs}x${as_}`, origem: 'seed' });
    if (homologate) {
      db.prepare(`UPDATE matches SET sheet_status='homologada', homologated_by=?, homologated_at=? WHERE id=?`)
        .run(by, nowISO(), matchId);
      audit.log(by, 'resultado.homologado', 'matches', matchId, { placar: `${hs}x${as_}`, origem: 'seed' });
    }
  };

  const C = clubIds;
  const m1 = addMatch(1, C[0], C[1], '2026-11-07T15:00:00.000Z', 'Arena Teste Municipal');
  addEvent(m1, C[0], taf[0].id, 'gol', 12); addEvent(m1, C[0], taf[0].id, 'gol', 55);
  addEvent(m1, C[0], taf[1].id, 'gol', 70); addEvent(m1, C[1], tec[5].id, 'gol', 80);
  addEvent(m1, C[1], tec[1].id, 'amarelo', 30);
  for (let i = 0; i < 5; i++) db.prepare(`INSERT INTO match_lineups (match_id, club_id, player_id, is_starter, created_at) VALUES (?,?,?,1,?)`).run(m1, C[0], taf[i].id, nowISO());
  for (let i = 0; i < 5; i++) db.prepare(`INSERT INTO match_lineups (match_id, club_id, player_id, is_starter, created_at) VALUES (?,?,?,1,?)`).run(m1, C[1], tec[i].id, nowISO());
  finish(m1, 3, 1);

  const m2 = addMatch(1, C[2], C[0], '2026-11-08T18:30:00.000Z', 'Estádio Teste Central');
  addEvent(m2, C[2], tac[5].id, 'gol', 20); addEvent(m2, C[0], taf[2].id, 'gol', 35);
  addEvent(m2, C[2], tac[6].id, 'gol', 60); addEvent(m2, C[0], taf[0].id, 'gol', 75);
  addEvent(m2, C[2], tac[1].id, 'vermelho', 88);
  finish(m2, 2, 2);

  const m3 = addMatch(2, C[1], C[2], '2026-11-14T15:00:00.000Z', 'Vila Teste Arena');
  addEvent(m3, C[1], tec[6].id, 'gol', 15); addEvent(m3, C[2], tac[5].id, 'gol', 50);
  addEvent(m3, C[2], tac[7].id, 'gol', 77);
  addEvent(m3, C[1], tec[5].id, 'amarelo', 40); addEvent(m3, C[2], tac[4].id, 'amarelo', 65);
  finish(m3, 1, 2);

  const m4 = addMatch(2, C[0], C[1], '2026-11-15T16:00:00.000Z', 'Arena Teste Municipal');
  addEvent(m4, C[0], taf[1].id, 'gol', 22);
  finish(m4, 1, 0, { homologate: false }); // aguardando homologação (demonstração)

  addMatch(3, C[2], C[0], '2027-01-10T15:00:00.000Z', 'Estádio Teste Central');
  addMatch(3, C[1], C[2], '2027-01-17T15:00:00.000Z', 'Vila Teste Arena');

  // ---------- Solicitações pendentes (demonstração) ----------
  db.prepare(`INSERT INTO player_requests (club_id, requested_by, full_name, birth_date, position, shirt_number, notes, status, created_at)
    VALUES (?, ?, 'Rafael Souza Exemplo', '1998-03-14', 'ATA', 23, 'Atacante indicado para avaliação (dados TESTE).', 'pendente', ?)`)
    .run(C[1], dirIds[1], nowISO());
  db.prepare(`INSERT INTO change_requests (club_id, requested_by, field_name, current_value, proposed_value, reason, status, created_at)
    VALUES (?, ?, 'cnpj', '11.222.333/0001-44', '11.222.333/0001-99', 'Atualização cadastral junto à receita (dados TESTE).', 'pendente', ?)`)
    .run(C[0], dirIds[0], nowISO());
  db.prepare(`INSERT INTO password_reset_requests (user_id, status, requested_at) VALUES (?, 'pendente', ?)`)
    .run(dirIds[2], nowISO());

  // Janela de movimentação + solicitação pendente
  db.prepare(`INSERT INTO transfer_windows (name, opens_at, closes_at, status, created_at, created_by)
    VALUES ('Janela de Contratações — Janeiro/2027', '2026-12-15', '2027-01-31', 'aberta', ?, ?)`)
    .run(nowISO(), adminId);
  db.prepare(`INSERT INTO transfer_requests (club_id, player_id, origin_club_id, movement_type, note, status, requested_by, created_at)
    VALUES (?, ?, NULL, 'contratacao', 'Reforço para a segunda fase (dados TESTE).', 'pendente', ?, ?)`)
    .run(C[0], livres[0].id, dirIds[0], nowISO());

  // ---------- Mensagens (demonstração) ----------
  const msg = (from, to, body, read) => {
    db.prepare(`INSERT INTO messages (sender_id, recipient_id, body, sent_at, read_at) VALUES (?, ?, ?, ?, ?)`)
      .run(from, to, body, nowISO(), read ? nowISO() : null);
  };
  msg(adminId, dirIds[0], 'Bem-vindo ao APP CCAF! Sua credencial temporária foi entregue. Ao acessar, o sistema pedirá a troca da senha.', true);
  msg(dirIds[1], adminId, 'Olá! Quando abrem as inscrições da próxima competição?', false);
  msg(adminId, dirIds[0], 'Lembre-se: alterações de dados oficiais do clube são solicitadas na aba Solicitações e analisadas pela CCAF.', true);
  msg(dirIds[0], taf[0] ? (db.prepare('SELECT id FROM users WHERE player_id = ?').get(taf[0].id) || {}).id : null, 'Convocação: apresente-se sábado às 13h para a partida.', false);

  // ---------- Notificações ----------
  notify(dirIds[0], { type: 'clube', title: 'Bem-vindo ao APP CCAF', body: 'Explore o painel, o Meu Clube e a Central de Mensagens.', link: '#/dashboard' });
  notify(adminId, { type: 'solicitacao', title: 'Solicitações pendentes', body: 'Há solicitações de jogadores, alteração oficial e movimentação aguardando análise.', link: '#/administracao?tab=solicitacoes' });

  console.log('[seed] Dados de demonstração (TESTE) criados.');
  console.log('[seed] Administrador inicial: identificador CCAF-ADM-0001 / usuário "%s" / senha temporária definida em ADMIN_INITIAL_PASSWORD (padrão Ccaf@Admin2026).', config.ADMIN_USERNAME);
  console.log('[seed] Dirigentes TESTE: dir.alvinegro / dir.esporte / dir.atletico — senha temporária Ccaf@Dir2026');
  console.log('[seed] Auxiliar TESTE: auxiliar1 — senha temporária Ccaf@Aux2026');
  console.log('[seed] Jogadores TESTE: jogador.carlos / jogador.marcos — senha temporária Ccaf@Jog2026');
}

function seedIfEmpty() {
  const db = getDb();
  const count = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (count > 0) return false;
  runSeed(config.SEED_DEMO);
  return true;
}

// Execução manual
if (require.main === module) {
  const fresh = process.argv.includes('--fresh');
  if (fresh) {
    for (const p of [config.DB_PATH, config.DB_PATH + '-wal', config.DB_PATH + '-shm']) {
      try { fs.unlinkSync(p); } catch {}
    }
    try { fs.rmSync(config.UPLOAD_DIR, { recursive: true, force: true }); } catch {}
    console.log('[seed] Banco anterior removido (--fresh).');
  }
  migrate();
  const created = seedIfEmpty();
  if (!created) console.log('[seed] Banco já possui usuários — seed ignorado (use --fresh para recriar).');
}

module.exports = { seedIfEmpty, runSeed };
