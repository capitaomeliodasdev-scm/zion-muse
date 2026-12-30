// ============================================================
// APP CCAF — Detalhe da competição
// Abas: Visão geral, Classificação, Partidas, Jogadores inscritos
// ============================================================
import { api } from '../api.js';
import { store, can, isStaff } from '../store.js';
import * as ui from '../ui.js';

export default async function (el, { params, query }) {
  const comp = await api.get(`/competitions/${params.id}`);
  const staff = isStaff();
  const dirigente = store.user.role === 'dirigente';
  const tab = query.tab || 'visao';

  const [standings, scorers, matches] = await Promise.all([
    api.get(`/competitions/${comp.id}/standings`),
    api.get(`/competitions/${comp.id}/scorers`),
    api.get(`/matches?competition_id=${comp.id}`),
  ]);
  const inscricoesPendentes = staff ? (await api.get(`/competitions/${comp.id}/players?status=pendente`).catch(() => [])) : [];

  const tabs = [
    { id: 'visao', label: 'Visão geral' },
    { id: 'classificacao', label: 'Classificação' },
    { id: 'partidas', label: 'Partidas', count: matches.length },
    { id: 'jogadores', label: 'Jogadores inscritos', count: comp.clubs.length && null },
    { id: 'artilharia', label: 'Artilharia' },
    { id: 'estatisticas', label: 'Estatísticas' },
  ];

  el.innerHTML = `
  <div class="page-head">
    <div style="display:flex;gap:14px;align-items:center">
      <div class="stat-ico navy" style="width:52px;height:52px">${ui.icons.trophy}</div>
      <div>
        <div class="page-title" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">${ui.esc(comp.name)} ${ui.testBadge(comp.is_test)}</div>
        <div class="page-sub">${ui.esc(comp.modality)} · ${ui.esc(comp.season || '')} · ${ui.badge(comp.status)}</div>
      </div>
    </div>
    <div class="page-actions">
      ${staff && can('competitions.manage') ? `<button class="btn btn-outline" id="edit-comp">${ui.icons.cog} Editar</button>
        <button class="btn btn-outline" id="add-club">${ui.icons.plus} Inscrever clube</button>
        <button class="btn btn-primary" id="gen-fixtures">${ui.icons.calendar} Gerar tabela</button>` : ''}
      ${staff && can('matches.manage') ? `<a class="btn btn-accent" href="#/partidas?competition_id=${comp.id}">${ui.icons.calendar} Gerenciar partidas</a>` : ''}
    </div>
  </div>

  ${tabs.length ? ui.tabsRender(tabs, tab) : ''}
  <div id="tab-body"></div>`;

  ui.bindTabs(el, (t) => {
    const p = new URLSearchParams(location.hash.split('?')[1] || '');
    p.set('tab', t);
    location.hash = `#/competicoes/${comp.id}?` + p.toString();
  });


  const genBtn = el.querySelector('#gen-fixtures');
  if (genBtn) genBtn.addEventListener('click', () => {
    const m = ui.modal({
      title: 'Gerar tabela da competição',
      body: `<form id="gen-form" class="form-grid cols-2">
        <div class="field"><label>Formato</label>
          <select class="input" name="format">
            <option value="pontos_corridos">Pontos corridos (todos contra todos)</option>
            <option value="mata_mata">Mata-mata (chaveamento)</option>
          </select></div>
        <div class="field"><label>Turnos</label>
          <select class="input" name="legs">
            <option value="1">Turno único</option>
            <option value="2">Turno e returno</option>
          </select>
          <div class="hint">Vale só pra pontos corridos.</div></div>
        <div class="field"><label>Data da 1ª rodada</label>
          <input class="input" type="datetime-local" name="start_date"></div>
        <div class="field"><label>Intervalo entre rodadas (dias)</label>
          <input class="input" type="number" name="interval_days" value="7" min="1"></div>
        <div class="field" style="grid-column:1/-1"><label>Local padrão (opcional)</label>
          <input class="input" name="venue" placeholder="Ex.: Estádio Municipal"></div>
        ${matches.length ? `<div class="field" style="grid-column:1/-1">
          <label style="display:flex;gap:8px;align-items:center;font-weight:600">
            <input type="checkbox" name="replace" value="1">
            Substituir as ${matches.length} partidas existentes (só se nenhuma tiver súmula)</label></div>` : ''}
      </form>`,
      footer: `<button class="btn btn-outline" data-close>Cancelar</button>
               <button class="btn btn-primary" id="do-gen">${ui.icons.check} Gerar</button>`,
    });
    m.el.querySelector('#do-gen').addEventListener('click', async () => {
      const form = m.el.querySelector('#gen-form');
      const data = ui.readForm(form);
      data.legs = parseInt(data.legs, 10);
      data.interval_days = parseInt(data.interval_days, 10) || 7;
      data.replace = !!form.querySelector('[name=replace]')?.checked;
      if (!data.start_date) delete data.start_date;
      try {
        const r = await api.post(`/competitions/${comp.id}/generate-fixtures`, data);
        m.close();
        ui.toast(`Tabela gerada: ${r.created} partidas criadas.`, 'success');
        location.hash = `#/competicoes/${comp.id}?tab=partidas`;
        location.reload();
      } catch (err) { ui.showFormError(form, err.message); }
    });
  });

  const body = el.querySelector('#tab-body');

  if (tab === 'visao') {
    const pend = comp.clubs.filter(c => c.inscricao === 'pendente');
    body.innerHTML = `
    <div class="grid cols-4" style="margin-bottom:18px">
      <div class="stat"><div class="stat-ico navy">${ui.icons.club}</div><div><div class="stat-num">${comp.clubs.filter(c => c.inscricao === 'aprovado').length}</div><div class="stat-label">Clubes aprovados</div></div></div>
      <div class="stat"><div class="stat-ico yellow">${ui.icons.calendar}</div><div><div class="stat-num">${comp.counts.partidas}</div><div class="stat-label">Partidas</div></div></div>
      <div class="stat"><div class="stat-ico green">${ui.icons.check}</div><div><div class="stat-num">${comp.counts.homologadas}</div><div class="stat-label">Homologadas</div></div></div>
      <div class="stat"><div class="stat-ico navy">${ui.icons.users}</div><div><div class="stat-num">${pend.length}</div><div class="stat-label">Inscrições pendentes</div></div></div>
    </div>
    ${comp.regulation ? `<div class="card card-pad" style="margin-bottom:18px"><b>Regulamento</b><p style="margin-top:8px;white-space:pre-wrap;font-size:13.5px;color:var(--muted)">${ui.esc(comp.regulation)}</p></div>` : ''}
    <div class="grid cols-2">
      <div class="card">
        <div class="card-head"><h3>${ui.icons.club} Clubes participantes</h3></div>
        <div class="card-pad" style="padding-top:6px">
          ${comp.clubs.length ? comp.clubs.map(c => `
            <a class="notif-item" href="#/clubes/${c.id}" style="text-decoration:none;color:inherit">
              ${ui.crest(c)}
              <div style="flex:1"><b>${ui.esc(c.name)}</b> ${ui.testBadge(c.is_test)}</div>
              ${ui.badge(c.inscricao)}
            </a>`).join('') : ui.emptyState('Nenhum clube inscrito')}
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h3>${ui.icons.chart} Classificação (parcial)</h3>
          <div class="spacer"><button class="btn btn-sm btn-outline" data-goto-tab="classificacao">Ver completa</button></div></div>
        <div class="card-pad">${ui.standingsTable(standings, true)}</div>
      </div>
    </div>`;
    body.querySelector('[data-goto-tab]').addEventListener('click', () => {
      location.hash = `#/competicoes/${comp.id}?tab=classificacao`;
    });
  }

  else if (tab === 'classificacao') {
    body.innerHTML = `<div class="card"><div class="card-head"><h3>Classificação — ${ui.esc(comp.name)}</h3>
      <div class="spacer"><span class="info-note" style="padding:6px 12px">Calculada apenas com resultados homologados</span></div></div>
      <div class="card-pad">${ui.standingsTable(standings)}</div></div>`;
  }

  else if (tab === 'partidas') {
    body.innerHTML = `<div class="card">
      <div class="card-head"><h3>Partidas (${matches.length})</h3>
        <div class="spacer"><a class="btn btn-sm btn-outline" href="#/partidas?competition_id=${comp.id}">Gerenciar</a></div></div>
      <div class="table-wrap" style="border:none">
        ${matches.length ? `<table class="tbl">
          <thead><tr><th>Rod</th><th>Mandante</th><th class="num">Placar</th><th>Visitante</th><th>Data</th><th>Súmula</th></tr></thead>
          <tbody>${matches.map(m => ui.matchRowHtml(m)).join('')}</tbody>
        </table>` : ui.emptyState('Nenhuma partida criada')}
      </div></div>`;
    ui.bindMatchRows(body);
  }

  else if (tab === 'jogadores') {
    const inscritos = await api.get(`/competitions/${comp.id}/players`);
    const meus = dirigente ? inscritos.filter(p => p.club_id === store.user.club_id) : inscritos;
    const elencoNaoInscrito = dirigente ? (await api.get(`/players?mine=1`)).filter(p => !inscritos.some(i => i.id === p.id) && p.club_id === store.user.club_id) : [];

    body.innerHTML = `
    <div class="card" style="margin-bottom:18px">
      <div class="card-head"><h3>${ui.icons.users} Jogadores inscritos (${inscritos.length})</h3>
        ${staff && inscricoesPendentes.length ? `<div class="spacer"><a class="btn btn-sm btn-accent" href="#/administracao?tab=solicitacoes">${inscricoesPendentes.length} inscrição(ões) pendente(s)</a></div>` : ''}
      </div>
      <div class="table-wrap" style="border:none">
        ${inscritos.length ? `<table class="tbl">
          <thead><tr><th>Jogador</th><th>Posição</th><th class="num">Nº</th><th>Clube</th><th>Inscrição</th></tr></thead>
          <tbody>${inscritos.map(p => `
            <tr class="rowclick" data-player="${p.id}">
              <td><b>${ui.esc(p.full_name)}</b> <span style="font-family:monospace;font-size:11px;color:var(--muted)">${ui.esc(p.ccaf_id)}</span></td>
              <td>${ui.esc(p.position || '—')}</td>
              <td class="num">${p.shirt_number ?? '—'}</td>
              <td>${ui.esc(p.club_name || '—')}</td>
              <td>${ui.badge(p.inscricao)}</td>
            </tr>`).join('')}</tbody>
        </table>` : ui.emptyState('Nenhum jogador inscrito')}
      </div>
    </div>
    ${dirigente && ['inscricoes', 'andamento'].includes(comp.status) && comp.my_club_status === 'aprovado' ? `
    <div class="card">
      <div class="card-head"><h3>${ui.icons.plus} Inscrever jogador do meu clube</h3></div>
      <div class="card-pad" style="display:flex;gap:10px;flex-wrap:wrap">
        ${elencoNaoInscrito.length ? elencoNaoInscrito.map(p => `
          <button class="btn btn-outline btn-sm" data-inscrever="${p.id}">${ui.icons.plus} ${ui.esc(p.full_name)}</button>`).join('')
          : '<span class="info-note">Todos os jogadores do elenco já estão inscritos.</span>'}
      </div>
    </div>` : dirigente ? `<div class="info-note">As inscrições desta competição não estão abertas ou seu clube não está inscrito.</div>` : ''}`;

    body.querySelectorAll('[data-inscrever]').forEach(btn => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          const r = await api.post(`/competitions/${comp.id}/players`, { player_id: btn.dataset.inscrever });
          ui.toast(r.status === 'aprovado' ? 'Inscrição efetivada.' : 'Inscrição solicitada — aguardando aprovação da CCAF.', 'success');
          reload();
        } catch (err) { ui.toast(err.message, 'error'); btn.disabled = false; }
      });
    });
    body.querySelectorAll('[data-player]').forEach(tr => {
      tr.addEventListener('click', () => { location.hash = `#/jogadores/${tr.dataset.player}`; });
    });
  }

  else if (tab === 'artilharia') {
    body.innerHTML = `<div class="card">
      <div class="card-head"><h3>${ui.icons.ball} Artilharia</h3></div>
      <div class="card-pad">${ui.scorersTable(scorers)}</div></div>`;
  }

  else if (tab === 'estatisticas') {
    const stats = await api.get(`/competitions/${comp.id}/stats`);
    body.innerHTML = `
    <div class="grid cols-4" style="margin-bottom:18px">
      <div class="stat"><div class="stat-ico navy">${ui.icons.calendar}</div><div><div class="stat-num">${stats.totals.partidas}</div><div class="stat-label">Partidas</div></div></div>
      <div class="stat"><div class="stat-ico green">${ui.icons.check}</div><div><div class="stat-num">${stats.totals.homologadas}</div><div class="stat-label">Homologadas</div></div></div>
      <div class="stat"><div class="stat-ico yellow">${ui.icons.clock}</div><div><div class="stat-num">${stats.totals.aguardando}</div><div class="stat-label">Aguardando homologação</div></div></div>
      <div class="stat"><div class="stat-ico navy">${ui.icons.ball}</div><div><div class="stat-num">${stats.totals.gols}</div><div class="stat-label">Gols</div></div></div>
    </div>
    <div class="grid cols-2">
      <div class="card">
        <div class="card-head"><h3>${ui.icons.card} Cartões por clube</h3></div>
        <div class="table-wrap" style="border:none">
          ${stats.cards_clubs.length ? `<table class="tbl" style="min-width:420px">
            <thead><tr><th>Clube</th><th class="num">🟨 Amarelos</th><th class="num">🟥 Vermelhos</th></tr></thead>
            <tbody>${stats.cards_clubs.map(c => `<tr><td>${ui.esc(c.name)}</td><td class="num">${c.amarelos}</td><td class="num">${c.vermelhos}</td></tr>`).join('')}</tbody>
          </table>` : ui.emptyState('Sem cartões registrados')}
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h3>${ui.icons.warn} Jogadores suspensos</h3></div>
        <div class="card-pad" style="padding-top:6px">
          ${stats.suspensos.length ? stats.suspensos.map(s => `
            <div class="notif-item" style="cursor:default">
              <div style="flex:1"><b>${ui.esc(s.full_name)}</b> <span style="color:var(--muted)">(${ui.esc(s.club_abbreviation || '')})</span></div>
              <span class="badge red">${ui.esc(s.motivo)}</span>
            </div>`).join('') : `<div class="empty" style="padding:20px">${ui.icons.check}<div class="t">Nenhum suspenso</div></div>`}
          <div class="info-note" style="margin-top:10px">${ui.esc(stats.regra)}</div>
        </div>
      </div>
    </div>`;
  }

  // Editar competição
  const editBtn = el.querySelector('#edit-comp');
  if (editBtn) editBtn.addEventListener('click', () => {
    const m = ui.modal({
      title: 'Editar competição',
      body: `<form id="ec-form" class="form-grid cols-2">
        <div class="field" style="grid-column:1/-1"><label>Nome</label><input class="input" name="name" value="${ui.esc(comp.name)}"></div>
        <div class="field"><label>Modalidade</label><input class="input" name="modality" value="${ui.esc(comp.modality)}"></div>
        <div class="field"><label>Temporada</label><input class="input" name="season" value="${ui.esc(comp.season || '')}"></div>
        <div class="field"><label>Início</label><input class="input" type="date" name="start_date" value="${ui.esc(comp.start_date || '')}"></div>
        <div class="field"><label>Fim</label><input class="input" type="date" name="end_date" value="${ui.esc(comp.end_date || '')}"></div>
        <div class="field"><label>Situação</label><select class="input" name="status">
          ${['planejamento', 'inscricoes', 'andamento', 'encerrada'].map(s => `<option value="${s}" ${comp.status === s ? 'selected' : ''}>${ui.STATUS_LABEL[s]}</option>`).join('')}
        </select></div>
        <div class="field" style="grid-column:1/-1"><label>Regulamento</label><textarea class="input" name="regulation">${ui.esc(comp.regulation || '')}</textarea></div>
      </form>`,
      footer: `<button class="btn btn-outline" data-close>Cancelar</button>
               <button class="btn btn-primary" id="save-ec">${ui.icons.check} Salvar</button>`,
      large: true,
    });
    m.el.querySelector('#save-ec').addEventListener('click', async () => {
      const form = m.el.querySelector('#ec-form');
      try {
        await api.patch(`/competitions/${comp.id}`, ui.readForm(form));
        m.close();
        ui.toast('Competição atualizada.', 'success');
        reload();
      } catch (err) { ui.showFormError(form, err.message); }
    });
  });

  // Inscrever clube
  const addClubBtn = el.querySelector('#add-club');
  if (addClubBtn) addClubBtn.addEventListener('click', async () => {
    const allClubs = await api.get('/clubs?status=ativo');
    const notIn = allClubs.filter(c => !comp.clubs.some(x => x.id === c.id));
    const m = ui.modal({
      title: 'Inscrever clube',
      body: notIn.length ? `<form id="ac-form" class="form-grid">
        <div class="field"><label>Clube</label><select class="input" name="club_id" required>
          <option value="">Selecione…</option>
          ${notIn.map(c => `<option value="${c.id}">${ui.esc(c.name)} (${ui.esc(c.abbreviation)})</option>`).join('')}
        </select></div>
      </form>` : ui.emptyState('Todos os clubes ativos já estão inscritos'),
      footer: notIn.length ? `<button class="btn btn-outline" data-close>Cancelar</button>
               <button class="btn btn-primary" id="save-ac">${ui.icons.check} Inscrever</button>` : `<button class="btn btn-primary" data-close>Fechar</button>`,
    });
    const save = m.el.querySelector('#save-ac');
    if (save) save.addEventListener('click', async () => {
      const form = m.el.querySelector('#ac-form');
      const data = ui.readForm(form);
      try {
        await api.post(`/competitions/${comp.id}/clubs`, data);
        m.close();
        ui.toast('Clube inscrito.', 'success');
        reload();
      } catch (err) { ui.showFormError(form, err.message); }
    });
  });
}

function reload() { window.dispatchEvent(new HashChangeEvent('hashchange')); }
