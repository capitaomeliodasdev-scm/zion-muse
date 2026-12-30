// ============================================================
// APP CCAF — Detalhe do jogador
// ============================================================
import { api } from '../api.js';
import { store, can, isStaff } from '../store.js';
import * as ui from '../ui.js';

const MOV_LABEL = { contratacao: 'Contratação', renovacao: 'Renovação', transferencia: 'Transferência', desligamento: 'Desligamento', administrativo: 'Administrativo' };

export default async function (el, { params }) {
  const p = await api.get(`/players/${params.id}`);
  const staff = isStaff();
  const isSelf = store.user.player_id === p.id;
  const canPhoto = (staff && can('players.manage')) || isSelf ||
    (store.user.role === 'dirigente' && p.club_id && store.user.club_id === p.club_id);

  el.innerHTML = `
  <div class="page-head">
    <div style="display:flex;gap:16px;align-items:center">
      <div id="player-photo" ${canPhoto ? 'title="Toque pra trocar a foto" style="cursor:pointer"' : ''}>
        ${p.photo_url ? `<img class="crest crest-lg" src="${ui.esc(p.photo_url)}" alt="Foto de ${ui.esc(p.full_name)}" style="width:84px;height:84px;object-fit:cover;border-radius:16px">` : `<div class="avatar green" style="width:84px;height:84px;border-radius:16px;font-size:26px">${ui.esc(ui.initials(p.full_name))}</div>`}
      </div>
      <div>
        <div class="page-title" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">${ui.esc(p.full_name)} ${ui.testBadge(p.is_test)}</div>
        <div class="page-sub">${ui.esc(p.ccaf_id)} · ${ui.esc(p.position || 'sem posição')}${p.shirt_number ? ' · camisa ' + p.shirt_number : ''}</div>
      </div>
    </div>
    <div class="page-actions">
      ${canPhoto ? `<button class="btn btn-outline" id="photo-btn">${ui.icons.user} Foto</button>` : ''}
      ${staff && can('players.manage') ? `<button class="btn btn-outline" id="edit-player">${ui.icons.cog} Editar</button>` : ''}
      ${staff && can('users.manage') && !p.has_account ? `<button class="btn btn-accent" id="create-access">${ui.icons.key} Criar acesso</button>` : ''}
      <button class="btn btn-primary" id="player-card">${ui.icons.file} Carteirinha</button>
    </div>
  </div>

  <div class="grid cols-3" style="margin-bottom:18px">
    <a class="mini-stat" href="#/competicoes" style="text-decoration:none"><div class="v">${p.stats.gols}</div><div class="l">Gols homologados</div></a>
    <div class="mini-stat"><div class="v">${p.stats.amarelos}</div><div class="l">Cartões amarelos</div></div>
    <div class="mini-stat"><div class="v">${p.stats.vermelhos}</div><div class="l">Cartões vermelhos</div></div>
  </div>

  <div class="grid cols-2" style="align-items:start">
    <div style="display:grid;gap:18px">
      <div class="card">
        <div class="card-head"><h3>${ui.icons.user} Cadastro</h3></div>
        <div class="card-pad">
          <dl class="kv">
            <dt>Identificador</dt><dd style="font-family:monospace">${ui.esc(p.ccaf_id)}</dd>
            <dt>Nascimento</dt><dd>${ui.fmtDate(p.birth_date)}</dd>
            <dt>Posição</dt><dd>${ui.esc(p.position || '—')}</dd>
            <dt>Camisa</dt><dd>${p.shirt_number ?? '—'}</dd>
            <dt>Situação</dt><dd>${ui.badge(p.status)}</dd>
            <dt>Clube atual</dt><dd>${p.club ? `${ui.esc(p.club.name)} ${p.club.id ? `<a href="#/clubes/${p.club.id}" style="font-size:12px">(ver)</a>` : ''}` : '<span class="badge gray">Livre</span>'}</dd>
            <dt>Acesso individual</dt><dd>${p.has_account ? '<span class="badge green">Ativo</span>' : '<span class="badge gray">Sem acesso</span>'}</dd>
          </dl>
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h3>${ui.icons.trophy} Competições inscritas</h3></div>
        <div class="card-pad" style="padding-top:6px">
          ${p.competitions.length ? p.competitions.map(c => `
            <a class="notif-item" href="#/competicoes/${c.id}" style="text-decoration:none;color:inherit">
              <div style="flex:1"><b>${ui.esc(c.name)}</b> <span style="color:var(--muted)">${ui.esc(c.season || '')}</span></div>
              ${ui.badge(c.inscricao)}
            </a>`).join('') : ui.emptyState('Nenhuma inscrição')}
        </div>
      </div>
    </div>
    <div class="card">
      <div class="card-head"><h3>${ui.icons.history} Histórico de movimentações</h3></div>
      <div class="card-pad" style="padding-top:6px">
        ${p.history.length ? p.history.map(h => `
          <div class="notif-item" style="cursor:default">
            <div class="event-ico ${h.movement_type === 'transferencia' ? 'substituicao' : 'gol'}" style="background:var(--navy-100)">${ui.icons.swap}</div>
            <div style="flex:1;min-width:0">
              <b>${ui.esc(MOV_LABEL[h.movement_type] || h.movement_type)}</b>
              <div class="notif-body">${ui.esc(h.club_from ? h.club_from : 'Sem clube')} → ${ui.esc(h.club_to || 'Sem clube')}</div>
              ${h.note ? `<div class="notif-body" style="font-style:italic">"${ui.esc(h.note)}"</div>` : ''}
              <div class="notif-time">${ui.fmtDate(h.created_at)}${h.autor ? ' · ' + ui.esc(h.autor) : ''}</div>
            </div>
          </div>`).join('') : ui.emptyState('Sem movimentações registradas')}
      </div>
    </div>
  </div>`;

  // Foto do jogador (CCAF, dirigente do clube ou o próprio jogador)
  function openPhotoModal() {
    const m = ui.modal({
      title: 'Foto do jogador',
      body: `<form id="ph-form" class="form-grid">
        <div style="display:flex;gap:16px;align-items:center">
          <img id="ph-preview" src="${p.photo_url ? ui.esc(p.photo_url) : ''}" alt="Foto atual"
            style="width:96px;height:96px;object-fit:cover;border-radius:16px;border:1px solid var(--border);${p.photo_url ? '' : 'display:none'}">
          <div style="flex:1">
            <div style="font-weight:700;margin-bottom:4px">${p.photo_url ? 'Foto atual' : 'Sem foto ainda'}</div>
            <div style="color:var(--muted);font-size:13px">Escolha uma foto do celular ou computador (PNG, JPG ou WebP, até 2 MB). Ela aparece no elenco, na carteirinha e nas súmulas.</div>
          </div>
        </div>
        <div class="field"><label>Foto</label>
          <input class="input" type="file" name="file" accept="image/*"></div>
      </form>`,
      footer: `${p.photo_url ? `<button class="btn btn-outline" id="remove-ph" style="margin-right:auto;color:var(--red,#c0392b)">Remover foto</button>` : ''}
               <button class="btn btn-outline" data-close>Cancelar</button>
               <button class="btn btn-primary" id="save-ph">${ui.icons.check} Enviar foto</button>`,
    });
    const input = m.el.querySelector('input[type=file]');
    const preview = m.el.querySelector('#ph-preview');
    input.addEventListener('change', () => {
      const f = input.files[0];
      if (f) { preview.src = URL.createObjectURL(f); preview.style.display = ''; }
    });
    m.el.querySelector('#save-ph').addEventListener('click', async () => {
      const form = m.el.querySelector('#ph-form');
      if (!input.files[0]) { ui.showFormError(form, 'Escolha uma foto primeiro.'); return; }
      const b64 = await api.fileToBase64(input.files[0]);
      try {
        await api.post(`/players/${p.id}/photo`, { data_base64: b64.data_base64 });
        m.close();
        ui.toast('Foto atualizada.', 'success');
        reload();
      } catch (err) { ui.showFormError(form, err.message); }
    });
    const removeBtn = m.el.querySelector('#remove-ph');
    if (removeBtn) removeBtn.addEventListener('click', async () => {
      if (!await ui.confirmDialog('Remover a foto do jogador?', { okLabel: 'Remover', danger: true })) return;
      try {
        await api.del(`/players/${p.id}/photo`);
        m.close();
        ui.toast('Foto removida.', 'success');
        reload();
      } catch (err) { ui.toast(err.message, 'error'); }
    });
  }
  const photoBtn = el.querySelector('#photo-btn');
  if (photoBtn) photoBtn.addEventListener('click', openPhotoModal);
  const photoEl = el.querySelector('#player-photo');
  if (photoEl && canPhoto) photoEl.addEventListener('click', openPhotoModal);

  // Editar (administração)
  const editBtn = el.querySelector('#edit-player');
  if (editBtn) editBtn.addEventListener('click', async () => {
    const clubs = await api.get('/clubs');
    const m = ui.modal({
      title: 'Editar jogador',
      body: `<form id="ep-form" class="form-grid cols-2">
        <div class="field" style="grid-column:1/-1"><label>Nome completo</label><input class="input" name="full_name" value="${ui.esc(p.full_name)}"></div>
        <div class="field"><label>Nascimento</label><input class="input" type="date" name="birth_date" value="${ui.esc(p.birth_date || '')}"></div>
        <div class="field"><label>Posição</label><input class="input" name="position" value="${ui.esc(p.position || '')}"></div>
        <div class="field"><label>Camisa</label><input class="input" type="number" name="shirt_number" value="${p.shirt_number ?? ''}"></div>
        <div class="field"><label>Situação</label><select class="input" name="status">
          ${['ativo', 'pendente', 'suspenso', 'inativo'].map(s => `<option value="${s}" ${p.status === s ? 'selected' : ''}>${ui.STATUS_LABEL[s]}</option>`).join('')}
        </select></div>
        <div class="field"><label>Clube</label><select class="input" name="club_id">
          <option value="">Sem clube (livre)</option>
          ${clubs.map(c => `<option value="${c.id}" ${p.club_id === c.id ? 'selected' : ''}>${ui.esc(c.name)}</option>`).join('')}
        </select></div>
      </form>`,
      footer: `<button class="btn btn-outline" data-close>Cancelar</button>
               <button class="btn btn-primary" id="save-ep">${ui.icons.check} Salvar</button>`,
    });
    m.el.querySelector('#save-ep').addEventListener('click', async () => {
      const form = m.el.querySelector('#ep-form');
      const data = ui.readForm(form);
      if (data.club_id === '') data.club_id = null;
      try {
        await api.patch(`/players/${p.id}`, data);
        m.close();
        ui.toast('Jogador atualizado.', 'success');
        reload();
      } catch (err) { ui.showFormError(form, err.message); }
    });
  });

  // Carteirinha com QR
  const cardBtn = el.querySelector('#player-card');
  if (cardBtn) cardBtn.addEventListener('click', async () => {
    try {
      const res = await fetch(api.uploadUrl(`/players/${p.id}/card`), {
        headers: { Authorization: `Bearer ${localStorage.getItem('ccaf_token')}` },
      });
      if (!res.ok) throw new Error('Falha ao gerar carteirinha');
      const blob = await res.blob();
      window.open(URL.createObjectURL(blob), '_blank');
    } catch (e) { ui.toast(e.message, 'error'); }
  });

  // Criar acesso
  const accessBtn = el.querySelector('#create-access');
  if (accessBtn) accessBtn.addEventListener('click', async () => {
    try {
      const r = await api.post(`/players/${p.id}/create-access`);
      ui.credentialModal(r.credencial_temporaria, 'Acesso do jogador criado');
    } catch (err) { ui.toast(err.message, 'error'); }
  });
}

function reload() { window.dispatchEvent(new HashChangeEvent('hashchange')); }
