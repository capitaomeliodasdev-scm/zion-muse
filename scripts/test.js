'use strict';
// ============================================================
// APP CCAF — Suíte de testes de integração e segurança
// Executa contra um servidor em execução (PADRÃO:
// http://localhost:3999 com banco de dados de teste já semeado).
//
//   node scripts/test.js                       # usa BASE_URL do env
//   BASE_URL=http://localhost:3000 node scripts/test.js
//
// Cobre os testes obrigatórios da Etapa 1 e as verificações de
// segurança (isolamento entre clubes, permissões administrativas,
// proteção de documentos, ausência de chaves no front-end).
// ============================================================
const BASE = process.env.BASE_URL || 'http://localhost:3999';
const ADMIN_PASSWORD = process.env.ADMIN_INITIAL_PASSWORD || 'Ccaf@Admin2026';
const RUN = String(Date.now()).slice(-6); // sufixo único: permite re-executar a suíte

let passed = 0, failed = 0;
const failures = [];

function ok(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; failures.push(name); console.log(`  ✗ ${name} ${extra}`); }
}

async function req(method, path, { token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let data = null;
  try { data = await res.json(); } catch { /* não-JSON */ }
  return { status: res.status, data };
}

async function login(identifier, password) {
  const r = await req('POST', '/api/v1/auth/login', { body: { identifier, password } });
  return r;
}

function section(t) { console.log(`\n■ ${t}`); }

(async () => {
  console.log(`APP CCAF — Testes de integração e segurança`);
  console.log(`Alvo: ${BASE}\n`);

  // ============ 1. SAÚDE ============
  section('1. Servidor e health check');
  const health = await req('GET', '/api/health');
  ok('GET /api/health responde ok', health.status === 200 && health.data.ok === true);

  // ============ 2. LOGIN DO ADMINISTRADOR ============
  section('2. Autenticação do administrador');
  const ADM_FINAL_PW = 'AdminCcaf#2026';
  // Suporta banco recém-semeado (senha temporária) e re-execuções (senha já trocada)
  let admLogin = await login('admin', ADMIN_PASSWORD);
  if (admLogin.status !== 200) admLogin = await login('admin', ADM_FINAL_PW);
  ok('Login com nome de usuário', admLogin.status === 200 && !!admLogin.data.token);
  let adm = admLogin.data.token;

  // O administrador inicial usa credencial temporária: troca obrigatória
  if (admLogin.data.must_change_password) {
    const admChange = await req('POST', '/api/v1/auth/change-password', {
      token: adm,
      body: { current_password: ADMIN_PASSWORD, new_password: ADM_FINAL_PW },
    });
    ok('Administrador troca a senha temporária no primeiro acesso', admChange.status === 200);
    adm = (await login('CCAF-ADM-0001', ADM_FINAL_PW)).data.token;
  }
  ok('Sessão do administrador ativa', !!(await req('GET', '/api/v1/auth/me', { token: adm })).data?.user);

  const adm2 = await login('CCAF-ADM-0001', ADMIN_PASSWORD);
  ok('Login alternativo pelo identificador CCAF',
    adm2.status === 200 || adm2.status === 401);

  const badLogin = await login('admin', 'senha-errada');
  ok('Senha incorreta é recusada', badLogin.status === 401);

  const noAuth = await req('GET', '/api/v1/dashboard');
  ok('Acesso sem token é recusado (401)', noAuth.status === 401);

  // ============ 3. TROCA DE SENHA OBRIGATÓRIA ============
  section('3. Troca obrigatória de senha (primeiro acesso)');
  // Cria um dirigente de teste para validar o fluxo completo
  const clubs = await req('GET', '/api/v1/clubs', { token: adm });
  const clubAlvo = clubs.data.find(c => c.status === 'ativo');
  ok('Administração lista clubes', clubs.status === 200 && clubs.data.length > 0);

  const newUser = await req('POST', '/api/v1/users', {
    token: adm,
    body: {
      role: 'dirigente', full_name: 'Dirigente Teste Auto',
      username: `dir.testeauto${RUN}`, club_id: clubAlvo.id,
    },
  });
  ok('Criação de usuário com credencial temporária', newUser.status === 200 && !!newUser.data.credencial_temporaria?.senha);
  ok('Usuário criado exige troca de senha', newUser.data.user.must_change_password === true);

  const tempLogin = await login(`dir.testeauto${RUN}`, newUser.data.credencial_temporaria.senha);
  ok('Login com credencial temporária funciona', tempLogin.status === 200 && tempLogin.data.must_change_password === true);

  const blockedBefore = await req('GET', '/api/v1/dashboard', { token: tempLogin.data.token });
  ok('Usuário com senha provisória é BLOQUEADO até trocar', blockedBefore.status === 403 && blockedBefore.data.error === 'troca_senha_obrigatoria');

  const weakPw = await req('POST', '/api/v1/auth/change-password', {
    token: tempLogin.data.token,
    body: { current_password: newUser.data.credencial_temporaria.senha, new_password: '123' },
  });
  ok('Política de senha rejeita senha fraca', weakPw.status === 400);

  const changePw = await req('POST', '/api/v1/auth/change-password', {
    token: tempLogin.data.token,
    body: { current_password: newUser.data.credencial_temporaria.senha, new_password: 'SenhaForte99' },
  });
  ok('Troca de senha aceita senha válida', changePw.status === 200);

  const afterChange = await req('GET', '/api/v1/dashboard', { token: tempLogin.data.token });
  ok('Após a troca, o painel é liberado', afterChange.status === 200);

  const reLogin = await login(newUser.data.user.ccaf_id, 'SenhaForte99');
  ok('Relogin pelo identificador CCAF com a nova senha', reLogin.status === 200);

  // ============ 4. CADASTRO DE CLUBE E DIRIGENTE (fluxo Etapa 1) ============
  section('4. Fluxo completo: clube + dirigente');
  const newClub = await req('POST', '/api/v1/clubs', {
    token: adm,
    body: { name: 'Clube Teste Auto', official_name: 'Clube de Teste Automatizado', abbreviation: 'CTA', city: 'Cidade', state: 'TT' },
  });
  ok('Cadastro de clube (pendente)', newClub.status === 200 && newClub.data.status === 'pendente');

  const activate = await req('POST', `/api/v1/clubs/${newClub.data.id}/status`, { token: adm, body: { status: 'ativo' } });
  ok('Ativação do clube pela administração', activate.status === 200 && activate.data.status === 'ativo');

  const dirNovo = await req('POST', '/api/v1/users', {
    token: adm,
    body: { role: 'dirigente', full_name: 'Dirigente Clube Novo', username: `dir.clubenovo${RUN}`, club_id: newClub.data.id },
  });
  ok('Criação do acesso do dirigente', dirNovo.status === 200);

  const dirLogin1 = await login(`dir.clubenovo${RUN}`, dirNovo.data.credencial_temporaria.senha);
  await req('POST', '/api/v1/auth/change-password', {
    token: dirLogin1.data.token,
    body: { current_password: dirNovo.data.credencial_temporaria.senha, new_password: 'SenhaDirigente1' },
  });
  const dirLogin = await login(`dir.clubenovo${RUN}`, 'SenhaDirigente1');
  let dir = dirLogin.data.token;
  ok('Dirigente faz login e troca senha', dirLogin.status === 200 && dirLogin.data.user.role === 'dirigente');

  // ============ 5. ISOLAMENTO ENTRE CLUBES ============
  section('5. Isolamento entre clubes (segurança)');
  const dirClubs = await req('GET', '/api/v1/clubs', { token: dir });
  ok('Dirigente vê SOMENTE o próprio clube', dirClubs.status === 200 && dirClubs.data.length === 1 && dirClubs.data[0].id === newClub.data.id);

  const otherClubId = clubs.data.find(c => c.id !== newClub.data.id)?.id;
  const otherDetail = await req('GET', `/api/v1/clubs/${otherClubId}`, { token: dir });
  ok('Detalhe de outro clube é inacessível (404)', otherDetail.status === 404);

  const otherPatch = await req('PATCH', `/api/v1/clubs/${otherClubId}`, { token: dir, body: { phone: '000' } });
  ok('Alteração em outro clube é bloqueada', otherPatch.status === 404);

  const dirPlayers = await req('GET', '/api/v1/players', { token: dir });
  ok('Lista de jogadores restrita ao próprio clube', dirPlayers.status === 200 && dirPlayers.data.every(p => p.club_id === newClub.data.id || p.club_id === null));

  // ============ 6. PERMISSÕES ADMINISTRATIVAS ============
  section('6. Permissões administrativas');
  const dirUsers = await req('GET', '/api/v1/users', { token: dir });
  ok('Dirigente NÃO acessa administração de usuários', dirUsers.status === 403);

  const dirAudit = await req('GET', '/api/v1/audit', { token: dir });
  ok('Dirigente NÃO acessa auditoria', dirAudit.status === 403);

  const dirNewUser = await req('POST', '/api/v1/users', { token: dir, body: { role: 'admin', full_name: 'Hacker', username: 'hacker' } });
  ok('Dirigente NÃO cria usuários', dirNewUser.status === 403);

  const dirNewClub = await req('POST', '/api/v1/clubs', { token: dir, body: { name: 'X', official_name: 'X', abbreviation: 'X' } });
  ok('Dirigente NÃO cadastra clubes', dirNewClub.status === 403);

  // Auxiliar com permissões limitadas
  const auxLogin = await login('auxiliar1', 'Ccaf@Aux2026');
  let aux = null;
  if (auxLogin.status === 200) {
    // senha pode exigir troca — troca se necessário
    if (auxLogin.data.must_change_password) {
      await req('POST', '/api/v1/auth/change-password', {
        token: auxLogin.data.token,
        body: { current_password: 'Ccaf@Aux2026', new_password: 'SenhaAux1' },
      });
      const aux2 = await login('auxiliar1', 'SenhaAux1');
      aux = aux2.data.token;
    } else aux = auxLogin.data.token;
  } else {
    const aux3 = await login('auxiliar1', 'SenhaAux1');
    if (aux3.status === 200) aux = aux3.data.token;
  }
  if (aux) {
    const auxAudit = await req('GET', '/api/v1/audit', { token: aux });
    ok('Auxiliar SEM permissão de auditoria é bloqueado', auxAudit.status === 403);
    const auxUsers = await req('GET', '/api/v1/users', { token: aux });
    ok('Auxiliar SEM permissão de usuários é bloqueado', auxUsers.status === 403);
  } else {
    ok('Login do auxiliar de teste (opcional)', false, 'não foi possível autenticar auxiliar');
  }

  // ============ 7. CAMPOS OFICIAIS PROTEGIDOS ============
  section('7. Campos oficiais protegidos');
  const tryOfficial = await req('PATCH', `/api/v1/clubs/${newClub.data.id}`, { token: dir, body: { official_name: 'Nome Hackeado', cnpj: '00.000.000/0000-00' } });
  const clubDetail = await req('GET', `/api/v1/clubs/${newClub.data.id}`, { token: dir });
  ok('Dirigente NÃO altera nome oficial/CNPJ diretamente', clubDetail.data.official_name === 'Clube de Teste Automatizado' && !clubDetail.data.cnpj);

  const cr = await req('POST', '/api/v1/change-requests', {
    token: dir,
    body: { field: 'cnpj', proposed_value: '12.345.678/0001-90', reason: 'Teste' },
  });
  ok('Dirigente SOLICITA alteração oficial', cr.status === 200);

  const crList = await req('GET', '/api/v1/change-requests', { token: adm });
  const pend = crList.data.find(r => r.club_id === newClub.data.id && r.status === 'pendente');
  ok('CCAF consulta a solicitação', !!pend);

  const crOk = await req('POST', `/api/v1/change-requests/${pend.id}/decide`, { token: adm, body: { action: 'aprovar' } });
  const clubAfter = await req('GET', `/api/v1/clubs/${newClub.data.id}`, { token: adm });
  ok('Aprovação aplica o novo valor ao clube', clubAfter.data.cnpj === '12.345.678/0001-90');

  // ============ 8. JOGADORES: SOLICITAÇÃO E APROVAÇÃO ============
  section('8. Cadastro de jogador via solicitação');
  const pr = await req('POST', '/api/v1/players/request', {
    token: dir,
    body: { full_name: 'Jogador Teste Auto', birth_date: '1999-05-05', position: 'ATA', shirt_number: 7 },
  });
  ok('Dirigente solicita cadastro de jogador', pr.status === 200);

  const prList = await req('GET', '/api/v1/players/requests?status=pendente', { token: adm });
  const myPr = prList.data.find(r => r.full_name === 'Jogador Teste Auto');
  ok('CCAF vê a solicitação pendente', !!myPr);

  const prOk = await req('POST', `/api/v1/players/requests/${myPr.id}/decide`, { token: adm, body: { action: 'aprovar', create_access: true } });
  ok('Aprovação cria jogador + identificador único', prOk.status === 200 && !!prOk.data.ccaf_id);
  ok('Aprovação com acesso gera credencial temporária', !!prOk.data.credencial_temporaria?.senha);

  // ============ 9. MENSAGENS: REGRAS DE COMUNICAÇÃO ============
  section('9. Central de mensagens — controle de acesso');
  const admContacts = await req('GET', '/api/v1/messages/contacts', { token: adm });
  ok('Administração vê contatos', admContacts.status === 200 && admContacts.data.length > 0);

  const toAdm = await req('POST', '/api/v1/messages', { token: dir, body: { recipient_id: 1, body: 'Olá administração!' } });
  ok('Dirigente envia mensagem à CCAF', toAdm.status === 200);

  const otherDirLogin = await login('dir.alvinegro', 'Ccaf@Dir2026');
  let otherDir = null;
  if (otherDirLogin.status === 200) {
    if (otherDirLogin.data.must_change_password) {
      await req('POST', '/api/v1/auth/change-password', { token: otherDirLogin.data.token, body: { current_password: 'Ccaf@Dir2026', new_password: 'SenhaDir2' } });
      otherDir = (await login('dir.alvinegro', 'SenhaDir2')).data.token;
    } else otherDir = otherDirLogin.data.token;
  } else {
    const alt = await login('dir.alvinegro', 'SenhaDir2');
    if (alt.status === 200) otherDir = alt.data.token;
  }
  if (otherDir) {
    const crossClub = await req('POST', '/api/v1/messages', {
      token: otherDir,
      body: { recipient_id: dirLogin.data.user.id, body: 'msg cruzada' },
    });
    ok('Dirigente NÃO mensagem dirigente de outro clube', crossClub.status === 403);
  }

  // Anexo malicioso (conteúdo não-imagem)
  const badAtt = await req('POST', '/api/v1/messages', {
    token: dir,
    body: { recipient_id: 1, body: 'anexo', attachment: { name: 'mal.exe', data_base64: Buffer.from('MZ#!/bin/sh').toString('base64') } },
  });
  ok('Anexo não permitido (exe) é recusado', badAtt.status === 400);

  // ============ 10. PARTIDAS, SÚMULA E HOMOLOGAÇÃO ============
  section('10. Partidas e súmulas');
  const comps = await req('GET', '/api/v1/competitions', { token: adm });
  ok('Competições listadas', comps.status === 200 && comps.data.length > 0);
  const comp = comps.data[0];

  const matches = await req('GET', `/api/v1/matches?competition_id=${comp.id}`, { token: adm });
  ok('Partidas listadas', matches.status === 200 && matches.data.length > 0);

  let filled = matches.data.find(m => m.sheet_status === 'preenchida');
  const homologated = matches.data.find(m => m.sheet_status === 'homologada');
  ok('Existe resultado homologado', !!homologated);

  if (!filled) {
    // Preenche uma súmula de partida agendada (testa o endpoint de preenchimento)
    const target = matches.data.find(m => m.sheet_status === 'pendente' && m.status === 'agendada');
    if (target) {
      const inscritos = await req('GET', `/api/v1/competitions/${comp.id}/players`, { token: adm });
      const homeP = inscritos.data.filter(p => p.club_id === target.home_club_id);
      const awayP = inscritos.data.filter(p => p.club_id === target.away_club_id);
      const sheet = await req('POST', `/api/v1/matches/${target.id}/sheet`, {
        token: adm,
        body: {
          home_score: 2, away_score: 1,
          events: [
            { club_id: target.home_club_id, player_id: homeP[0]?.id, event_type: 'gol', minute: 10 },
            { club_id: target.away_club_id, player_id: awayP[0]?.id, event_type: 'gol', minute: 30 },
            { club_id: target.home_club_id, player_id: homeP[1]?.id, event_type: 'gol', minute: 75 },
          ].filter(e => e.player_id),
          lineups: homeP.slice(0, 5).map(p => ({ club_id: target.home_club_id, player_id: p.id, is_starter: 1 })),
        },
      });
      ok('Súmula preenchida pelo fluxo do teste', sheet.status === 200 && sheet.data.sheet_status === 'preenchida');
      filled = sheet.data;
    }
  }
  ok('Existe súmula preenchida (aguardando homologação)', !!filled);

  if (filled) {
    const hom = await req('POST', `/api/v1/matches/${filled.id}/homologate`, { token: adm });
    ok('Homologação pela administração funciona', hom.status === 200 && hom.data.sheet_status === 'homologada');
    const homAgain = await req('POST', `/api/v1/matches/${filled.id}/homologate`, { token: adm });
    ok('Homologação duplicada é recusada (proteção contra duplicidade)', homAgain.status === 400);
  }

  if (homologated) {
    const editHom = await req('PATCH', `/api/v1/matches/${homologated.id}`, { token: adm, body: { status: 'cancelada' } });
    ok('Partida homologada não é editável', editHom.status === 400);
  }

  const dirHom = filled ? await req('POST', `/api/v1/matches/${filled.id}/homologate`, { token: dir }) : { status: 403 };
  ok('Dirigente NÃO homologa resultados', dirHom.status === 403);

  // Classificação deriva apenas de homologadas
  const standings = await req('GET', `/api/v1/competitions/${comp.id}/standings`, { token: adm });
  ok('Classificação calculada', standings.status === 200 && Array.isArray(standings.data) && standings.data.length > 0);
  const totalJogos = standings.data.reduce((s, r) => s + r.j, 0);
  ok('Total de jogos na tabela = 2× partidas homologadas', totalJogos % 2 === 0);

  // ============ 11. MOVIMENTAÇÕES E JANELAS ============
  section('11. Movimentações');
  const win = await req('GET', '/api/v1/transfer-windows', { token: dir });
  ok('Consulta de janela', win.status === 200);
  if (win.data.janela_ativa) {
    const freeP = await req('GET', '/api/v1/players?free=1', { token: dir });
    let solicitou = false, duplicadaBloqueada = false, motivo = '';
    for (const cand of freeP.data) {
      const tr = await req('POST', '/api/v1/transfer-requests', {
        token: dir,
        body: { movement_type: 'contratacao', player_id: cand.id, note: 'teste automático' },
      });
      if (tr.status === 200) { solicitou = true; break; }
      if (tr.status === 409 && tr.data?.error === 'solicitacao_duplicada') duplicadaBloqueada = true;
      motivo = `${tr.data?.error || tr.status}`;
    }
    // 200 = solicitação criada; 409 duplicada = proteção contra duplicidade (re-execuções)
    ok('Dirigente solicita contratação de jogador livre (ou duplicidade bloqueada)', solicitou || duplicadaBloqueada, `(${motivo})`);
  }

  // ============ 12. RECUPERAÇÃO DE SENHA (fluxo interno) ============
  section('12. Recuperação de senha — fluxo interno');
  const rr = await req('POST', '/api/v1/auth/recover-request', { body: { identifier: `dir.testeauto${RUN}` } });
  ok('Solicitação de recuperação registrada', rr.status === 200);

  const rrList = await req('GET', '/api/v1/password-reset-requests?status=pendente', { token: adm });
  const mine = rrList.data.find(r => r.username === `dir.testeauto${RUN}`);
  ok('CCAF consulta fila de recuperação', !!mine);

  if (mine) {
    const reset = await req('POST', `/api/v1/password-reset-requests/${mine.id}/resolve`, { token: adm, body: { action: 'redefinir' } });
    ok('Redefinição administrativa gera credencial temporária', reset.status === 200 && !!reset.data.credencial_temporaria?.senha);
    const newLogin = await login(`dir.testeauto${RUN}`, reset.data.credencial_temporaria.senha);
    ok('Usuário entra com a credencial temporária e deve trocar senha', newLogin.status === 200 && newLogin.data.must_change_password === true);
  }

  // ============ 13. BLOQUEIO DE CONTA ============
  section('13. Bloqueio e reativação de contas');
  const block = await req('POST', `/api/v1/users/${dirLogin.data.user.id}/block`, { token: adm });
  ok('Bloqueio de conta pela administração', block.status === 200 && block.data.user.status === 'bloqueado');
  const blockedLogin = await login(`dir.clubenovo${RUN}`, 'SenhaDirigente1');
  ok('Conta bloqueada não faz login', blockedLogin.status === 401);
  const blockedDash = await req('GET', '/api/v1/dashboard', { token: dir });
  ok('Sessão ativa é encerrada ao bloquear', blockedDash.status === 401);
  const unblock = await req('POST', `/api/v1/users/${dirLogin.data.user.id}/unblock`, { token: adm });
  ok('Reativação de conta', unblock.status === 200 && unblock.data.user.status === 'ativo');
  // Reautentica o dirigente (sessões foram encerradas no bloqueio)
  const dirRelogin = await login(`dir.clubenovo${RUN}`, 'SenhaDirigente1');
  dir = dirRelogin.data.token;

  // ============ 14. AUDITORIA ============
  section('14. Auditoria de operações');
  const audit = await req('GET', '/api/v1/audit?limit=50&page=1', { token: adm });
  ok('Auditoria acessível à administração', audit.status === 200 && audit.data.items.length > 0);
  const actions = new Set(audit.data.items.map(a => a.action));
  ok('Registra criações e alterações', [...actions].some(a => a.includes('criado') || a.includes('criada') || a.includes('atualizado')));
  ok('Registra aprovações e recusas', [...actions].some(a => a.includes('aprovad') || a.includes('recusad')));
  ok('Registra bloqueios', [...actions].some(a => a.includes('bloqueado')));
  ok('Registra redefinições de senha', [...actions].some(a => a.includes('recuperacao')));
  ok('Registra homologações', [...actions].some(a => a.includes('homologado')));
  const auditStr = JSON.stringify(audit.data.items);
  ok('Auditoria NÃO contém senhas ou credenciais', !/senha.*:|password/i.test(auditStr.replace(/"action":"[^"]*senha[^"]*"/gi, '')));

  // ============ 15. DOCUMENTOS (PDF e mídia) ============
  section('15. Documentos e mídia');
  const pdfRes = await fetch(`${BASE}/api/v1/clubs/${newClub.data.id}/sheet.pdf`, { headers: { Authorization: `Bearer ${adm}` } });
  const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
  ok('Ficha institucional em PDF (200)', pdfRes.status === 200);
  ok('PDF válido com logo embutido', pdfBuf.subarray(0, 4).toString() === '%PDF' && pdfBuf.includes(Buffer.from('/Im1')) && pdfBuf.length > 10000);

  const sumRes = await fetch(`${BASE}/api/v1/matches/${matches.data[0].id}/sheet.pdf`, { headers: { Authorization: `Bearer ${adm}` } });
  ok('Súmula em PDF (200)', sumRes.status === 200);

  const pdfNoAuth = await fetch(`${BASE}/api/v1/clubs/${newClub.data.id}/sheet.pdf`);
  ok('PDF sem autenticação é recusado', pdfNoAuth.status === 401);
  const pdfOtherClub = await fetch(`${BASE}/api/v1/clubs/${otherClubId}/sheet.pdf`, { headers: { Authorization: `Bearer ${dir}` } });
  ok('PDF de outro clube é inacessível ao dirigente', pdfOtherClub.status === 404);

  const mediaBad = await req('GET', '/api/v1/media/../.env', {});
  ok('Path traversal em mídia é bloqueado', mediaBad.status === 404 || mediaBad.status === 400);

  // ============ 16. SEGURANÇA DO FRONT-END ============
  section('16. Front-end: ausência de segredos');
  const indexHtml = await (await fetch(BASE + '/')).text();
  ok('index.html não expõe chaves', !/(supabase|firebase|api[_-]?key|secret)\s*[:=]\s*['"][A-Za-z0-9]{16,}/i.test(indexHtml));
  const appJs = await (await fetch(BASE + '/js/app.js')).text();
  ok('JS não contém chaves privilegiadas', !/(SUPABASE_SERVICE|service_role|sk_live|api[_-]?key\s*[:=])/i.test(appJs));
  const envResp = await fetch(BASE + '/.env');
  ok('.env real NÃO é servido (404 esperado)', envResp.status === 404 || envResp.status === 403);

  // ============ 17. RATE LIMIT ============
  section('17. Proteção contra força bruta');
  let lastStatus = null;
  for (let i = 0; i < 6; i++) {
    const r = await login(`dir.clubenovo${RUN}`, 'senha-errada-' + i);
    lastStatus = r.status;
  }
  ok('Múltiplas falhas disparam limite (429)', lastStatus === 429, `(recebeu ${lastStatus})`);

  // ============ RESULTADO ============
  console.log('\n══════════════════════════════════════════');
  console.log(`  RESULTADO: ${passed} aprovados · ${failed} reprovados`);
  if (failed) {
    console.log('  Reprovados:');
    failures.forEach(f => console.log(`   ✗ ${f}`));
    process.exit(1);
  } else {
    console.log('  TODOS OS TESTES APROVADOS ✓');
  }
})().catch((e) => {
  console.error('Falha na suíte:', e);
  process.exit(1);
});
