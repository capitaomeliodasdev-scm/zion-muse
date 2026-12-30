// ============================================================
// APP CCAF — Competições (lista)
// ============================================================
import { api } from '../api.js';
import { store, can, isStaff } from '../store.js';
import * as ui from '../ui.js';

export default async function (el, { query }) {
  const staff = isStaff();
  const qs = new URLSearchParams();
  if (query.status) qs.set('status', query.status);
  if (query.q) qs.set('q', query.q);
  const comps = await api.get('/competitions' + (qs.toString() ? '?' + qs : ''));

  el.innerHTML = `
  <div class="page-head">
    <div><div class="page-title">Campeonatos</div>
    <div class="page-sub">Campeonatos organizados pela CCAF</div></div>
    ${staff && can('competitions.manage') ? `<div class="page-actions"><button class="btn btn-accent" id="new-comp">${ui.icons.plus} Criar campeonato</button></div>` : ''}
  </div>
  <div class="filters">
    <div class="field" style="flex:1;max-width:300px">
      <label>Buscar</label><input class="input" id="q" placeholder="Nome…" value="${ui.esc(query.q || '')}">
    </div>
    <div class="field">
      <label>Situação</label>
      <select class="input" id="status">
        <option value="">Todas</option>
        ${['planejamento', 'inscricoes', 'andamento', 'encerrada'].map(s => `<option value="${s}" ${query.status === s ? 'selected' : ''}>${ui.STATUS_LABEL[s]}</option>`).join('')}
      </select>
    </div>
    <button class="btn btn-outline" id="filter-btn">${ui.icons.filter} Filtrar</button>
  </div>
  <div class="grid cols-2">
    ${comps.length ? comps.map(c => `
      <div class="card card-pad rowclick" data-comp="${c.id}" style="cursor:pointer">
        <div style="display:flex;gap:14px;align-items:center">
          <div class="stat-ico navy">${ui.icons.trophy}</div>
          <div style="flex:1;min-width:0">
            <div style="font-weight:800;font-size:15.5px;color:var(--navy-800)">${ui.esc(c.name)} ${ui.testBadge(c.is_test)}</div>
            <div style="color:var(--muted);font-size:12.5px">${ui.esc(c.modality)} · ${ui.esc(c.season || '—')}</div>
          </div>
          ${ui.badge(c.status)}
        </div>
        <div class="divider" style="margin:14px 0"></div>
        <div style="display:flex;gap:20px;font-size:12.5px;color:var(--muted)">
          <span><b style="color:var(--navy-800)">${c.club_count ?? 0}</b> clubes</span>
          <span>Inicio ${ui.fmtDate(c.start_date)}</span>
          <span>Fim ${ui.fmtDate(c.end_date)}</span>
        </div>
      </div>`).join('') : `<div class="card">${ui.emptyState('Nenhuma competição encontrada')}</div>`}
  </div>`;

  el.querySelectorAll('[data-comp]').forEach(card => {
    card.addEventListener('click', () => { location.hash = `#/competicoes/${card.dataset.comp}`; });
  });

  el.querySelector('#filter-btn').addEventListener('click', () => {
    const p = new URLSearchParams();
    if (el.querySelector('#q').value) p.set('q', el.querySelector('#q').value);
    if (el.querySelector('#status').value) p.set('status', el.querySelector('#status').value);
    location.hash = '#/competicoes' + (p.toString() ? '?' + p : '');
  });

  const newBtn = el.querySelector('#new-comp');
  if (newBtn) newBtn.addEventListener('click', () => {
    const m = ui.modal({
      title: 'Criar campeonato',
      body: `<form id="nc-form" class="form-grid cols-2">
        <div class="field" style="grid-column:1/-1"><label>Nome *</label><input class="input" name="name" required placeholder="Ex.: Copa CCAF 2027"></div>
        <div class="field"><label>Modalidade</label><input class="input" name="modality" value="Futebol de Campo"></div>
        <div class="field"><label>Temporada</label><input class="input" name="season" placeholder="2027"></div>
        <div class="field"><label>Início</label><input class="input" type="date" name="start_date"></div>
        <div class="field"><label>Fim</label><input class="input" type="date" name="end_date"></div>
        <div class="field"><label>Situação</label><select class="input" name="status">
          ${['planejamento', 'inscricoes', 'andamento', 'encerrada'].map(s => `<option value="${s}">${ui.STATUS_LABEL[s]}</option>`).join('')}
        </select></div>
        <div class="field" style="grid-column:1/-1"><label>Regulamento</label><textarea class="input" name="regulation"></textarea></div>
      </form>`,
      footer: `<button class="btn btn-outline" data-close>Cancelar</button>
               <button class="btn btn-primary" id="save-nc">${ui.icons.check} Criar</button>`,
    });
    m.el.querySelector('#save-nc').addEventListener('click', async () => {
      const form = m.el.querySelector('#nc-form');
      const data = ui.readForm(form);
      try {
        const c = await api.post('/competitions', data);
        m.close();
        ui.toast(`Competição "${c.name}" criada.`, 'success');
        location.hash = `#/competicoes/${c.id}`;
      } catch (err) { ui.showFormError(form, err.message); }
    });
  });
}
