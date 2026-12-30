// ============================================================
// APP CCAF — Partidas (lista + criação)
// ============================================================
import { api } from '../api.js';
import { store, can, isStaff } from '../store.js';
import * as ui from '../ui.js';

export default async function (el, { query }) {
  const staff = isStaff();
  const qs = new URLSearchParams();
  if (query.competition_id) qs.set('competition_id', query.competition_id);
  if (query.status) qs.set('status', query.status);
  if (query.sheet) qs.set('sheet_status', query.sheet);
  if (query.club_id) qs.set('club_id', query.club_id);
  const matches = await api.get('/matches' + (qs.toString() ? '?' + qs : ''));

  const title = query.sumulas === '1' ? 'Súmulas' : 'Jogos';
  const sub = query.sumulas === '1' ? 'Preenchimento e homologação de súmulas' :
    staff ? 'Agenda e resultados oficiais' : 'Partidas e resultados';

  let competitions = [];
  if (staff && can('matches.manage')) competitions = await api.get('/competitions');

  el.innerHTML = `
  <div class="page-head">
    <div><div class="page-title">${title}</div><div class="page-sub">${sub}</div></div>
    ${staff && can('matches.manage') ? `<div class="page-actions"><button class="btn btn-accent" id="new-match">${ui.icons.plus} Criar partida</button></div>` : ''}
  </div>
  <div class="filters">
    ${competitions.length ? `<div class="field">
      <label>Competição</label>
      <select class="input" id="competition_id">
        <option value="">Todas</option>
        ${competitions.map(c => `<option value="${c.id}" ${query.competition_id === String(c.id) ? 'selected' : ''}>${ui.esc(c.name)}</option>`).join('')}
      </select></div>` : ''}
    <div class="field">
      <label>Situação</label>
      <select class="input" id="status">
        <option value="">Todas</option>
        ${['agendada', 'realizada', 'cancelada'].map(s => `<option value="${s}" ${query.status === s ? 'selected' : ''}>${ui.STATUS_LABEL[s]}</option>`).join('')}
      </select>
    </div>
    <div class="field">
      <label>Súmula</label>
      <select class="input" id="sheet">
        <option value="">Todas</option>
        ${['pendente', 'preenchida', 'homologada'].map(s => `<option value="${s}" ${query.sheet === s ? 'selected' : ''}>${ui.STATUS_LABEL[s]}</option>`).join('')}
      </select>
    </div>
    <button class="btn btn-outline" id="filter-btn">${ui.icons.filter} Filtrar</button>
  </div>
  <div class="chip-row">
    <a class="chip ${!query.status && !query.sheet ? 'active' : ''}" href="#/partidas${query.sumulas === '1' ? '?sumulas=1' : ''}">Todos</a>
    <a class="chip ${query.status === 'agendada' ? 'active' : ''}" href="#/partidas?status=agendada">Próximos</a>
    <a class="chip ${query.sheet === 'pendente' ? 'active' : ''}" href="#/partidas?sumulas=1&sheet=pendente">Súmula pendente</a>
    <a class="chip ${query.sheet === 'preenchida' ? 'active' : ''}" href="#/partidas?sumulas=1&sheet=preenchida">Pra homologar</a>
    <a class="chip ${query.sheet === 'homologada' ? 'active' : ''}" href="#/partidas?sheet=homologada">Resultados oficiais</a>
  </div>
  <div class="match-list">
    ${matches.length ? matches.map(m => `
    <div class="match-card rowclick" data-match="${m.id}">
      <div class="match-meta">
        <span>${m.phase ? ui.esc(m.phase) : m.round ? m.round + 'ª rodada' : 'Jogo'}${m.competition ? ' · ' + ui.esc(m.competition.name) : ''}</span>
        ${ui.badge(m.sheet_status)}
      </div>
      <div class="match-teams">
        <div class="match-team">${ui.crest(m.home)}<span class="mt-name">${ui.esc(m.home?.name || 'A definir')}</span></div>
        <div class="match-score">${m.home_score ?? '–'}<span class="ms-x">×</span>${m.away_score ?? '–'}</div>
        <div class="match-team"><span class="mt-name">${ui.esc(m.away?.name || 'A definir')}</span>${ui.crest(m.away)}</div>
      </div>
      <div class="match-foot">${ui.fmtDateTime(m.date_time)}${m.venue ? ' · ' + ui.esc(m.venue) : ''} · ${ui.STATUS_LABEL[m.status] || m.status}</div>
    </div>`).join('') : ui.emptyState('Nenhum jogo encontrado', 'Ajuste os filtros ou crie uma partida.')}
  </div>`;

  ui.bindMatchRows(el);

  el.querySelector('#filter-btn').addEventListener('click', () => {
    const p = new URLSearchParams();
    const c = el.querySelector('#competition_id')?.value;
    const st = el.querySelector('#status').value;
    const sh = el.querySelector('#sheet').value;
    if (query.sumulas === '1') p.set('sumulas', '1');
    if (c) p.set('competition_id', c);
    if (st) p.set('status', st);
    if (sh) p.set('sheet', sh);
    location.hash = '#/partidas' + (p.toString() ? '?' + p : '');
  });

  const newBtn = el.querySelector('#new-match');
  if (newBtn) newBtn.addEventListener('click', async () => {
    const comps = competitions.length ? competitions : await api.get('/competitions');
    if (!comps.length) { ui.toast('Crie uma competição primeiro.', 'error'); return; }
    const clubsByComp = {};
    const m = ui.modal({
      title: 'Criar partida',
      body: `<form id="nm-form" class="form-grid cols-2">
        <div class="field" style="grid-column:1/-1"><label>Competição *</label>
          <select class="input" name="competition_id" id="nm-comp" required>
            <option value="">Selecione…</option>
            ${comps.map(c => `<option value="${c.id}">${ui.esc(c.name)} ${ui.esc(c.season || '')}</option>`).join('')}
          </select></div>
        <div class="field"><label>Rodada</label><input class="input" type="number" name="round" min="1"></div>
        <div class="field"><label>Data e hora</label><input class="input" type="datetime-local" name="date_time"></div>
        <div class="field"><label>Mandante *</label><select class="input" name="home_club_id" id="nm-home" required><option value="">Selecione a competição…</option></select></div>
        <div class="field"><label>Visitante *</label><select class="input" name="away_club_id" id="nm-away" required><option value="">Selecione a competição…</option></select></div>
        <div class="field" style="grid-column:1/-1"><label>Local</label><input class="input" name="venue" placeholder="Estádio / ginásio"></div>
      </form>`,
      footer: `<button class="btn btn-outline" data-close>Cancelar</button>
               <button class="btn btn-primary" id="save-nm">${ui.icons.check} Criar</button>`,
    });
    const compSel = m.el.querySelector('#nm-comp');
    const homeSel = m.el.querySelector('#nm-home');
    const awaySel = m.el.querySelector('#nm-away');
    compSel.addEventListener('change', async () => {
      const cid = compSel.value;
      if (!cid) return;
      if (!clubsByComp[cid]) {
        const det = await api.get(`/competitions/${cid}`);
        clubsByComp[cid] = det.clubs.filter(c => c.inscricao === 'aprovado');
      }
      const opts = clubsByComp[cid].map(c => `<option value="${c.id}">${ui.esc(c.name)}</option>`).join('');
      homeSel.innerHTML = `<option value="">Selecione…</option>` + opts;
      awaySel.innerHTML = `<option value="">Selecione…</option>` + opts;
    });
    m.el.querySelector('#save-nm').addEventListener('click', async () => {
      const form = m.el.querySelector('#nm-form');
      const data = ui.readForm(form);
      try {
        await api.post('/matches', data);
        m.close();
        ui.toast('Partida criada.', 'success');
        reload();
      } catch (err) { ui.showFormError(form, err.message); }
    });
  });
}

function reload() { window.dispatchEvent(new HashChangeEvent('hashchange')); }
