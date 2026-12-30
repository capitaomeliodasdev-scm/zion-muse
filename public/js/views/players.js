// ============================================================
// APP CCAF — Jogadores (lista com escopo por perfil)
// ============================================================
import { api } from '../api.js';
import { store, can, isStaff } from '../store.js';
import * as ui from '../ui.js';

const POSITIONS = ['GOL', 'ZAG', 'LAT', 'VOL', 'MEI', 'ATA'];

export default async function (el, { query }) {
  const staff = isStaff();
  const u = store.user;
  const qs = new URLSearchParams();
  if (query.q) qs.set('q', query.q);
  if (query.position) qs.set('position', query.position);
  if (query.free === '1') qs.set('free', '1');
  if (query.club_id && staff) { qs.set('club_id', query.club_id); }
  if (query.status && staff) qs.set('status', query.status);

  const players = await api.get('/players' + (qs.toString() ? '?' + qs : ''));

  const clubFilter = staff ? `
    <div class="field">
      <label>Clube</label>
      <select class="input" id="club_id">
        <option value="">Todos</option>
        <option value="livre">Sem clube (livres)</option>
      </select>
    </div>` : '';

  el.innerHTML = `
  <div class="page-head">
    <div><div class="page-title">Jogadores</div>
    <div class="page-sub">${u.role === 'dirigente' ? 'Elenco e solicitações do seu clube' : staff ? 'Cadastro individual e permanente' : 'Jogadores'}</div></div>
    <div class="page-actions">
      ${u.role === 'dirigente' ? `<a class="btn btn-outline" href="#/solicitacoes">Minhas solicitações</a>
        <button class="btn btn-accent" id="req-player">${ui.icons.plus} Solicitar cadastro</button>` : ''}
      ${staff && can('players.manage') ? `<button class="btn btn-accent" id="new-player">${ui.icons.plus} Cadastrar jogador</button>` : ''}
    </div>
  </div>
  <div class="filters">
    <div class="field" style="flex:1;max-width:300px">
      <label>Buscar</label>
      <input class="input" id="q" placeholder="Nome ou identificador…" value="${ui.esc(query.q || '')}">
    </div>
    <div class="field">
      <label>Posição</label>
      <select class="input" id="position">
        <option value="">Todas</option>
        ${POSITIONS.map(p => `<option value="${p}" ${query.position === p ? 'selected' : ''}>${p}</option>`).join('')}
      </select>
    </div>
    ${clubFilter}
    <button class="btn btn-outline" id="filter-btn">${ui.icons.filter} Filtrar</button>
  </div>
  <div class="card">
    <div class="card-head"><h3>${players.length} jogador(es)</h3>
      ${u.role === 'dirigente' ? '<div class="spacer"><span class="info-note" style="padding:6px 12px">O cadastro é analisado e aprovado pela CCAF.</span></div>' : ''}
    </div>
    <div class="table-wrap" style="border:none">
      ${players.length ? `<table class="tbl">
        <thead><tr><th>Jogador</th><th>ID CCAF</th><th>Posição</th><th class="num">Nº</th><th>Clube</th><th>Situação</th></tr></thead>
        <tbody>${players.map(p => `
          <tr class="rowclick" data-player="${p.id}">
            <td><div class="club-cell">
              ${p.photo_url ? `<img class="crest" src="${ui.esc(p.photo_url)}" alt="">` : `<div class="avatar green" style="width:34px;height:34px">${ui.esc(ui.initials(p.full_name))}</div>`}
              <div class="nm">${ui.esc(p.full_name)} ${ui.testBadge(p.is_test)}</div>
            </div></td>
            <td style="font-family:monospace;font-size:12px">${ui.esc(p.ccaf_id)}</td>
            <td>${ui.esc(p.position || '—')}</td>
            <td class="num">${p.shirt_number ?? '—'}</td>
            <td>${p.club ? ui.esc(p.club.name) : '<span class="badge gray">Livre</span>'}</td>
            <td>${ui.badge(p.status)}</td>
          </tr>`).join('')}</tbody>
      </table>` : ui.emptyState('Nenhum jogador encontrado')}
    </div>
  </div>`;

  if (staff) {
    const sel = el.querySelector('#club_id');
    if (sel) {
      const clubs = await api.get('/clubs');
      for (const c of clubs) {
        const o = document.createElement('option');
        o.value = c.id; o.textContent = c.name;
        if (String(query.club_id) === String(c.id)) o.selected = true;
        sel.appendChild(o);
      }
      if (query.club_id === 'livre') sel.value = 'livre';
    }
  }

  el.querySelectorAll('[data-player]').forEach(tr => {
    tr.addEventListener('click', () => { location.hash = `#/jogadores/${tr.dataset.player}`; });
  });

  el.querySelector('#filter-btn').addEventListener('click', () => {
    const p = new URLSearchParams();
    const q = el.querySelector('#q').value, pos = el.querySelector('#position').value;
    const club = el.querySelector('#club_id')?.value;
    if (q) p.set('q', q);
    if (pos) p.set('position', pos);
    if (club === 'livre') p.set('free', '1');
    else if (club) p.set('club_id', club);
    location.hash = '#/jogadores' + (p.toString() ? '?' + p : '');
  });

  // ---- Dirigente: solicitar cadastro ----
  const reqBtn = el.querySelector('#req-player');
  if (reqBtn) reqBtn.addEventListener('click', () => {
    const m = ui.modal({
      title: 'Solicitar cadastro de jogador',
      body: `<form id="pr-form" class="form-grid cols-2">
        <div class="field" style="grid-column:1/-1"><label>Nome completo *</label><input class="input" name="full_name" required></div>
        <div class="field"><label>Data de nascimento *</label><input class="input" type="date" name="birth_date" required></div>
        <div class="field"><label>Posição</label><select class="input" name="position"><option value="">—</option>${POSITIONS.map(p => `<option>${p}</option>`).join('')}</select></div>
        <div class="field"><label>Número da camisa</label><input class="input" type="number" name="shirt_number" min="1" max="99"></div>
        <div class="field"><label>Observações</label><input class="input" name="notes" placeholder="Documentação anexada, indicação, etc."></div>
        <div class="info-note" style="grid-column:1/-1">A CCAF analisará a solicitação. Após aprovação, o jogador receberá identificador único e, se definido pela CCAF, acesso individual com credencial temporária.</div>
      </form>`,
      footer: `<button class="btn btn-outline" data-close>Cancelar</button>
               <button class="btn btn-primary" id="send-pr">${ui.icons.send} Enviar solicitação</button>`,
    });
    m.el.querySelector('#send-pr').addEventListener('click', async () => {
      const form = m.el.querySelector('#pr-form');
      const data = ui.readForm(form);
      try {
        await api.post('/players/request', data);
        m.close();
        ui.toast('Solicitação enviada à CCAF.', 'success');
      } catch (err) { ui.showFormError(form, err.message); }
    });
  });

  // ---- Administração: cadastro direto ----
  const newBtn = el.querySelector('#new-player');
  if (newBtn) newBtn.addEventListener('click', async () => {
    const clubs = await api.get('/clubs');
    const m = ui.modal({
      title: 'Cadastrar jogador',
      body: `<form id="np-form" class="form-grid cols-2">
        <div class="field" style="grid-column:1/-1"><label>Nome completo *</label><input class="input" name="full_name" required></div>
        <div class="field"><label>Data de nascimento</label><input class="input" type="date" name="birth_date"></div>
        <div class="field"><label>Posição</label><select class="input" name="position"><option value="">—</option>${POSITIONS.map(p => `<option>${p}</option>`).join('')}</select></div>
        <div class="field"><label>Número da camisa</label><input class="input" type="number" name="shirt_number" min="1" max="99"></div>
        <div class="field"><label>Clube</label><select class="input" name="club_id"><option value="">Sem clube (livre)</option>${clubs.map(c => `<option value="${c.id}">${ui.esc(c.name)}</option>`).join('')}</select></div>
        <div class="field" style="grid-column:1/-1"><label>Foto do jogador (opcional)</label>
          <div style="display:flex;gap:14px;align-items:center">
            <img id="player-photo-preview" alt="Prévia da foto" style="width:72px;height:72px;object-fit:cover;border-radius:14px;border:1px solid var(--border);display:none">
            <input class="input" type="file" id="player-photo-file" accept="image/*" style="flex:1">
          </div>
          <div style="color:var(--muted);font-size:12.5px;margin-top:4px">PNG, JPG ou WebP, até 2 MB. Dá pra trocar depois na página do jogador.</div>
        </div>
        <label class="field" style="display:flex;gap:9px;align-items:center;grid-column:1/-1;margin-top:4px">
          <input type="checkbox" name="create_access" style="width:17px;height:17px">
          <span><b>Criar acesso do jogador</b> — gera credencial temporária individual</span>
        </label>
      </form>`,
      footer: `<button class="btn btn-outline" data-close>Cancelar</button>
               <button class="btn btn-primary" id="save-np">${ui.icons.check} Cadastrar</button>`,
    });
    const photoInput = m.el.querySelector('#player-photo-file');
    const photoPreview = m.el.querySelector('#player-photo-preview');
    photoInput.addEventListener('change', () => {
      const f = photoInput.files[0];
      if (f) { photoPreview.src = URL.createObjectURL(f); photoPreview.style.display = ''; }
    });
    m.el.querySelector('#save-np').addEventListener('click', async () => {
      const form = m.el.querySelector('#np-form');
      const data = ui.readForm(form);
      data.create_access = !!data.create_access;
      if (data.club_id === '') delete data.club_id;
      try {
        const r = await api.post('/players', data);
        if (photoInput.files[0] && r.player?.id) {
          try {
            const b64 = await api.fileToBase64(photoInput.files[0]);
            await api.post(`/players/${r.player.id}/photo`, { data_base64: b64.data_base64 });
          } catch (e) { ui.toast(`Jogador criado, mas a foto não subiu: ${e.message}`, 'error'); }
        }
        m.close();
        ui.toast(`Jogador cadastrado: ${r.player.full_name} (${r.player.ccaf_id}).`, 'success');
        if (r.credencial_temporaria) ui.credentialModal(r.credencial_temporaria, 'Acesso do jogador criado');
        reload();
      } catch (err) { ui.showFormError(form, err.message); }
    });
  });
}

function reload() { window.dispatchEvent(new HashChangeEvent('hashchange')); }
