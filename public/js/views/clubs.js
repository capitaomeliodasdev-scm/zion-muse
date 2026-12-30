// ============================================================
// APP CCAF — Clubes (lista + cadastro pela administração)
// ============================================================
import { api } from '../api.js';
import { store, can, isStaff } from '../store.js';
import * as ui from '../ui.js';

export default async function (el, { query }) {
  const staff = isStaff();
  const qs = new URLSearchParams();
  if (query.status) qs.set('status', query.status);
  if (query.q) qs.set('q', query.q);
  const clubs = await api.get('/clubs' + (qs.toString() ? '?' + qs : ''));

  el.innerHTML = `
  <div class="page-head">
    <div><div class="page-title">Clubes</div>
    <div class="page-sub">${staff ? 'Cadastro permanente — administração da CCAF' : 'Seu clube'}</div></div>
    ${staff && can('clubs.manage') ? `<div class="page-actions"><button class="btn btn-accent" id="new-club">${ui.icons.plus} Cadastrar clube</button></div>` : ''}
  </div>
  <div class="filters">
    <div class="field" style="flex:1;max-width:340px">
      <label>Buscar</label>
      <input class="input" id="q" placeholder="Nome ou sigla…" value="${ui.esc(query.q || '')}">
    </div>
    <div class="field">
      <label>Situação</label>
      <select class="input" id="status">
        <option value="">Todas</option>
        ${['pendente', 'ativo', 'suspenso', 'inativo'].map(s => `<option value="${s}" ${query.status === s ? 'selected' : ''}>${ui.STATUS_LABEL[s]}</option>`).join('')}
      </select>
    </div>
    <button class="btn btn-outline" id="filter-btn">${ui.icons.filter} Filtrar</button>
  </div>
  <div class="card">
    <div class="card-head"><h3>${clubs.length} clube(s)</h3></div>
    <div class="table-wrap" style="border:none">
      ${clubs.length ? `<table class="tbl">
        <thead><tr><th>Clube</th><th>Cidade / UF</th><th>Modalidade</th><th>Situação</th></tr></thead>
        <tbody>${clubs.map(c => `
          <tr class="rowclick" data-club="${c.id}">
            <td>${ui.clubCell(c, ui.testBadge(c.is_test))}</td>
            <td>${ui.esc(c.city || '—')}${c.state ? ' / ' + ui.esc(c.state) : ''}</td>
            <td>${ui.esc(c.modality || '—')}</td>
            <td>${ui.badge(c.status)}</td>
          </tr>`).join('')}</tbody>
      </table>` : ui.emptyState('Nenhum clube encontrado')}
    </div>
  </div>`;

  el.querySelectorAll('[data-club]').forEach(tr => {
    tr.addEventListener('click', () => { location.hash = staff ? `#/clubes/${tr.dataset.club}` : '#/meu-clube'; });
  });
  el.querySelector('#filter-btn').addEventListener('click', () => {
    const p = new URLSearchParams();
    if (el.querySelector('#q').value) p.set('q', el.querySelector('#q').value);
    if (el.querySelector('#status').value) p.set('status', el.querySelector('#status').value);
    location.hash = '#/clubes' + (p.toString() ? '?' + p : '');
  });

  const newBtn = el.querySelector('#new-club');
  if (newBtn) newBtn.addEventListener('click', () => {
    const m = ui.modal({
      title: 'Cadastrar clube',
      body: `<form id="club-form" class="form-grid cols-2">
        <div class="field"><label>Nome oficial *</label><input class="input" name="official_name" required placeholder="Ex.: Clube de Futebol Exemplo"></div>
        <div class="field"><label>Nome de uso *</label><input class="input" name="name" required placeholder="Ex.: Exemplo FC"></div>
        <div class="field"><label>Sigla *</label><input class="input" name="abbreviation" required maxlength="5" placeholder="EXE"></div>
        <div class="field"><label>CNPJ</label><input class="input" name="cnpj" placeholder="00.000.000/0000-00"></div>
        <div class="field"><label>Modalidade</label><input class="input" name="modality" value="Futebol de Campo"></div>
        <div class="field"><label>Ano de fundação</label><input class="input" name="founded_year" type="number" min="1850" max="2100"></div>
        <div class="field"><label>Cidade</label><input class="input" name="city"></div>
        <div class="field"><label>Estado (UF)</label><input class="input" name="state" maxlength="2" placeholder="SP"></div>
        <div class="field" style="grid-column:1/-1"><label>Cores</label><input class="input" name="colors" placeholder="Ex.: Azul e branco"></div>
        <div class="field" style="grid-column:1/-1"><label>Observações internas</label><textarea class="input" name="description"></textarea></div>
      </form>`,
      footer: `<button class="btn btn-outline" data-close>Cancelar</button>
               <button class="btn btn-primary" id="save-club">${ui.icons.check} Cadastrar (pendente de ativação)</button>`,
      large: true,
    });
    m.el.querySelector('#save-club').addEventListener('click', async () => {
      const form = m.el.querySelector('#club-form');
      const data = ui.readForm(form);
      try {
        const club = await api.post('/clubs', data);
        m.close();
        ui.toast(`Clube "${club.name}" cadastrado. Ative-o para liberar o acesso dos dirigentes.`, 'success');
        location.hash = `#/clubes/${club.id}`;
      } catch (err) {
        ui.showFormError(form, err.message);
      }
    });
  });
}
