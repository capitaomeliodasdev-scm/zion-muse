// ============================================================
// APP CCAF — Detalhe do clube / Meu Clube
// Dirigente: dados oficiais bloqueados (alteração via solicitação),
// campos de contato editáveis, ficha PDF.
// ============================================================
import { api } from '../api.js';
import { store, can, isStaff } from '../store.js';
import * as ui from '../ui.js';

const OFFICIAL_LABELS = {
  name: 'Nome de uso', official_name: 'Nome oficial', abbreviation: 'Sigla', cnpj: 'CNPJ',
  city: 'Cidade', state: 'Estado (UF)', founded_year: 'Ano de fundação', colors: 'Cores', modality: 'Modalidade',
};

export default async function (el, { params, def }) {
  const mine = !!def?.mine;
  const clubId = mine ? store.user.club_id : params.id;
  const staff = isStaff();
  if (!clubId) {
    el.innerHTML = ui.emptyState('Nenhum clube vinculado', 'Procure a administração da CCAF.');
    return;
  }

  const [club, changeReqs] = await Promise.all([
    api.get(`/clubs/${clubId}`),
    api.get(`/change-requests${mine ? '' : `?`}`).catch(() => []),
  ]);
  const myReqs = (changeReqs || []).filter(r => r.club_id === club.id);

  const players = await api.get(`/players?club_id=${club.id}`).catch(() => []);

  const oficialField = (field, label) => {
    const req = myReqs.find(r => r.field_name === field && r.status === 'pendente');
    return `
    <div class="field" style="display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px dashed var(--border)">
      <div style="flex:1;min-width:0">
        <div style="font-size:11px;color:var(--muted);font-weight:700;text-transform:uppercase">${label} ${req ? ui.badge('pendente') : ''}</div>
        <div style="font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${ui.esc(club[field] ?? '—')}</div>
      </div>
      ${mine ? `<button class="btn btn-sm btn-outline" data-alterar="${field}">${ui.icons.lock} Solicitar alteração</button>` : ''}
    </div>`;
  };

  el.innerHTML = `
  <div class="page-head">
    <div style="display:flex;gap:16px;align-items:center">
      ${ui.crest(club, 'crest-lg')}
      <div>
        <div class="page-title" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">${ui.esc(club.official_name)} ${ui.testBadge(club.is_test)}</div>
        <div class="page-sub">${ui.esc(club.name)} · ${ui.esc(club.abbreviation)} ${ui.badge(club.status)}</div>
      </div>
    </div>
    <div class="page-actions">
      <a class="btn btn-outline" href="${api.uploadUrl(`/clubs/${club.id}/sheet.pdf`)}" target="_blank" id="ficha-btn">${ui.icons.print} Ficha institucional (PDF)</a>
      ${(staff && can('clubs.manage')) || (store.user.role === 'dirigente' && store.user.club_id === club.id) ? `
        <button class="btn btn-outline" id="shield-btn">${ui.icons.shield} Escudo do time</button>` : ''}
      ${staff && can('clubs.manage') ? `
        ${club.status !== 'ativo' ? `<button class="btn btn-success" id="activate-btn">${ui.icons.check} Ativar</button>` : ''}
        ${club.status === 'ativo' ? `<button class="btn btn-outline" id="suspend-btn">${ui.icons.warn} Suspender</button>` : ''}` : ''}
    </div>
  </div>

  <div class="grid cols-2" style="align-items:start">
    <div class="card">
      <div class="card-head"><h3>${ui.icons.lock} Dados oficiais (protegidos)</h3>
        ${mine ? '' : can('clubs.manage') ? '<div class="spacer"><button class="btn btn-sm btn-outline" id="edit-official">Editar (CCAF)</button></div>' : ''}</div>
      <div class="card-pad" style="padding-top:4px">
        ${mine ? `<div class="info-note" style="margin-bottom:12px">Dados oficiais são alterados <b>somente pela CCAF</b>. Solicite uma alteração pelo botão ao lado de cada campo; a administração analisará.</div>` : ''}
        ${oficialField('official_name', 'Nome oficial')}
        ${oficialField('abbreviation', 'Sigla')}
        ${oficialField('cnpj', 'CNPJ')}
        ${oficialField('city', 'Cidade')}
        ${oficialField('state', 'Estado (UF)')}
        ${oficialField('founded_year', 'Fundação')}
        ${oficialField('colors', 'Cores')}
        ${oficialField('modality', 'Modalidade')}
      </div>
    </div>

    <div style="display:grid;gap:18px">
      <div class="card">
        <div class="card-head"><h3>${ui.icons.doc} Contato e apresentação</h3>
          <div class="spacer">${mine || can('clubs.manage') ? '<button class="btn btn-sm btn-outline" id="edit-contact">Editar</button>' : ''}</div></div>
        <div class="card-pad">
          <dl class="kv">
            <dt>Telefone</dt><dd>${ui.esc(club.phone || '—')}</dd>
            <dt>E-mail cadastral</dt><dd>${ui.esc(club.email || '—')}</dd>
            <dt>Endereço</dt><dd>${ui.esc(club.address || '—')}</dd>
            <dt>Website</dt><dd>${ui.esc(club.website || '—')}</dd>
          </dl>
          ${club.description ? `<div class="divider"></div><p style="font-size:13.5px;color:var(--muted)">${ui.esc(club.description)}</p>` : ''}
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>${ui.icons.users} Dirigentes</h3></div>
        <div class="card-pad" style="padding-top:6px">
          ${club.dirigentes?.length ? club.dirigentes.map(d => `
            <div class="notif-item" style="cursor:default">
              <div class="avatar">${ui.esc(ui.initials(d.full_name))}</div>
              <div style="flex:1"><b>${ui.esc(d.full_name)}</b><div class="notif-body">${ui.esc(d.ccaf_id)} · ${ui.esc(d.username)}</div></div>
              ${ui.badge(d.status)}
            </div>`).join('') : ui.emptyState('Sem dirigentes cadastrados', 'A CCAF cria os acessos de dirigentes.')}
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>${ui.icons.trophy} Competições</h3></div>
        <div class="card-pad" style="padding-top:6px">
          ${club.competitions?.length ? club.competitions.map(c => `
            <a class="notif-item" href="#/competicoes/${c.id}" style="text-decoration:none;color:inherit">
              <div style="flex:1"><b>${ui.esc(c.name)}</b> <span style="color:var(--muted)">${ui.esc(c.season || '')}</span></div>
              ${ui.badge(c.status)}
            </a>`).join('') : ui.emptyState('Nenhuma participação registrada')}
        </div>
      </div>


      <div class="card">
        <div class="card-head"><h3>${ui.icons.chart} Confronto direto</h3></div>
        <div class="card-pad">
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <select class="input" id="vs-club" style="flex:1;min-width:180px"><option value="">Escolha o adversário…</option></select>
            <button class="btn btn-primary" id="vs-btn">Comparar</button>
          </div>
          <div id="vs-result" style="margin-top:14px"></div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>${ui.icons.users} Elenco (${players.length})</h3>
          <div class="spacer"><a class="btn btn-sm btn-outline" href="${mine ? '#/jogadores' : `#/jogadores?club_id=${club.id}`}">Ver elenco</a></div></div>
        <div class="card-pad" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px">
          ${players.slice(0, 8).map(p => `
            <a class="mini-stat" href="#/jogadores/${p.id}" style="text-decoration:none">
              <div class="v" style="font-size:14px;line-height:1.2">${ui.esc(p.full_name)}</div>
              <div class="l">${ui.esc(p.position || '')}${p.shirt_number ? ' · #' + p.shirt_number : ''}</div>
            </a>`).join('') || ui.emptyState('Sem jogadores')}
          ${players.length > 8 ? `<div class="mini-stat"><div class="v">+${players.length - 8}</div><div class="l">outros</div></div>` : ''}
        </div>
      </div>
    </div>
  </div>`;


  // Confronto direto
  api.get('/clubs').then(list => {
    const sel = el.querySelector('#vs-club');
    if (!sel) return;
    sel.innerHTML = '<option value="">Escolha o adversário…</option>' + list
      .filter(c => c.id !== club.id)
      .map(c => `<option value="${c.id}">${ui.esc(c.name)}</option>`).join('');
  }).catch(() => {});
  el.querySelector('#vs-btn')?.addEventListener('click', async () => {
    const other = el.querySelector('#vs-club').value;
    const box = el.querySelector('#vs-result');
    if (!other) { ui.toast('Escolha o adversário.', 'error'); return; }
    try {
      const r = await api.get(`/clubs/${club.id}/vs/${other}`);
      box.innerHTML = `
        <div class="grid cols-4" style="gap:10px">
          <div class="mini-stat"><div class="v">${r.jogos}</div><div class="l">Jogos</div></div>
          <div class="mini-stat"><div class="v">${r.vitorias_a}</div><div class="l">Vitórias ${ui.esc(club.abbreviation || '')}</div></div>
          <div class="mini-stat"><div class="v">${r.empates}</div><div class="l">Empates</div></div>
          <div class="mini-stat"><div class="v">${r.vitorias_b}</div><div class="l">Vitórias adversário</div></div>
        </div>
        <p style="font-size:12.5px;color:var(--muted);margin-top:10px">Gols: ${r.gols_a} × ${r.gols_b} (só resultados homologados)</p>
        ${r.ultimos_encontros?.length ? `<div style="margin-top:8px">${r.ultimos_encontros.map(m => `
          <div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px dashed var(--border);font-size:13px">
            <span>${ui.esc(m.competition_name || '')} · ${ui.fmtDate(m.date_time)}</span>
            <b>${ui.esc(m.home_name || '')} ${m.home_score} × ${m.away_score} ${ui.esc(m.away_name || '')}</b>
          </div>`).join('')}</div>` : ''}`;
    } catch (e) { box.innerHTML = `<span style="color:var(--muted)">${ui.esc(e.message)}</span>`; }
  });

  // Ficha PDF com token (fetch -> blob)
  el.querySelector('#ficha-btn').addEventListener('click', (e) => {
    e.preventDefault();
    openPdf(`/clubs/${club.id}/sheet.pdf`);
  });

  // Solicitar alteração de campo oficial (dirigente)
  el.querySelectorAll('[data-alterar]').forEach(btn => {
    btn.addEventListener('click', () => {
      const field = btn.dataset.alterar;
      const m = ui.modal({
        title: `Solicitar alteração — ${OFFICIAL_LABELS[field]}`,
        body: `<form id="cr-form" class="form-grid">
          <div class="field"><label>Valor atual</label><input class="input" value="${ui.esc(club[field] ?? '')}" disabled></div>
          <div class="field"><label>Novo valor *</label><input class="input" name="proposed_value" required></div>
          <div class="field"><label>Justificativa</label><textarea class="input" name="reason" placeholder="Explique o motivo da alteração"></textarea>
          <div class="hint">A administração da CCAF analisará a solicitação.</div></div>
        </form>`,
        footer: `<button class="btn btn-outline" data-close>Cancelar</button>
                 <button class="btn btn-primary" id="send-cr">${ui.icons.send} Enviar solicitação</button>`,
      });
      m.el.querySelector('#send-cr').addEventListener('click', async () => {
        const form = m.el.querySelector('#cr-form');
        const data = ui.readForm(form);
        try {
          await api.post('/change-requests', { field, proposed_value: data.proposed_value, reason: data.reason });
          m.close();
          ui.toast('Solicitação enviada à CCAF.', 'success');
          location.hash = location.hash; route_reload();
        } catch (err) { ui.showFormError(form, err.message); }
      });
    });
  });

  // Editar contato
  const editContact = el.querySelector('#edit-contact');
  if (editContact) editContact.addEventListener('click', () => {
    const m = ui.modal({
      title: 'Editar contato e apresentação',
      body: `<form id="ct-form" class="form-grid">
        <div class="field"><label>Telefone</label><input class="input" name="phone" value="${ui.esc(club.phone || '')}"></div>
        <div class="field"><label>E-mail cadastral</label><input class="input" name="email" value="${ui.esc(club.email || '')}"></div>
        <div class="field" style="grid-column:1/-1"><label>Endereço</label><input class="input" name="address" value="${ui.esc(club.address || '')}"></div>
        <div class="field" style="grid-column:1/-1"><label>Website</label><input class="input" name="website" value="${ui.esc(club.website || '')}"></div>
        <div class="field" style="grid-column:1/-1"><label>Apresentação</label><textarea class="input" name="description">${ui.esc(club.description || '')}</textarea></div>
      </form>`,
      footer: `<button class="btn btn-outline" data-close>Cancelar</button>
               <button class="btn btn-primary" id="save-ct">${ui.icons.check} Salvar</button>`,
    });
    m.el.querySelector('#save-ct').addEventListener('click', async () => {
      const form = m.el.querySelector('#ct-form');
      const data = ui.readForm(form);
      try {
        await api.patch(`/clubs/${club.id}`, data);
        m.close();
        ui.toast('Contato atualizado.', 'success');
        route_reload();
      } catch (err) { ui.showFormError(form, err.message); }
    });
  });

  // Editar oficiais (CCAF)
  const editOfficial = el.querySelector('#edit-official');
  if (editOfficial) editOfficial.addEventListener('click', () => {
    const m = ui.modal({
      title: 'Editar dados oficiais (CCAF)',
      body: `<form id="of-form" class="form-grid cols-2">
        ${['official_name', 'name', 'abbreviation', 'cnpj', 'city', 'state', 'founded_year', 'colors', 'modality'].map(f => `
          <div class="field"><label>${OFFICIAL_LABELS[f]}</label>
            <input class="input" name="${f}" value="${ui.esc(club[f] ?? '')}"></div>`).join('')}
      </form>`,
      footer: `<button class="btn btn-outline" data-close>Cancelar</button>
               <button class="btn btn-primary" id="save-of">${ui.icons.check} Salvar</button>`,
      large: true,
    });
    m.el.querySelector('#save-of').addEventListener('click', async () => {
      const form = m.el.querySelector('#of-form');
      const data = ui.readForm(form);
      try {
        await api.patch(`/clubs/${club.id}`, data);
        m.close();
        ui.toast('Dados oficiais atualizados.', 'success');
        route_reload();
      } catch (err) { ui.showFormError(form, err.message); }
    });
  });

  // Escudo do time (CCAF ou dirigente do próprio clube)
  const shieldBtn = el.querySelector('#shield-btn');
  if (shieldBtn) shieldBtn.addEventListener('click', () => {
    const m = ui.modal({
      title: 'Escudo do time',
      body: `<form id="sh-form" class="form-grid">
        <div style="display:flex;gap:16px;align-items:center">
          <img id="sh-preview" src="${club.shield_url ? ui.esc(club.shield_url) : ''}" alt="Escudo atual"
            style="width:96px;height:96px;object-fit:contain;border-radius:16px;border:1px solid var(--border);background:var(--surface,#fff);${club.shield_url ? '' : 'display:none'}">
          <div style="flex:1">
            <div style="font-weight:700;margin-bottom:4px">${club.shield_url ? 'Escudo atual' : 'Sem escudo ainda'}</div>
            <div style="color:var(--muted);font-size:13px">Escolha uma imagem do celular ou computador (PNG, JPG ou WebP, até 2 MB). Ela aparece na tabela, nos jogos e na página pública.</div>
          </div>
        </div>
        <div class="field"><label>Imagem do escudo</label>
          <input class="input" type="file" name="file" accept="image/*"></div>
      </form>`,
      footer: `${club.shield_url ? `<button class="btn btn-outline" id="remove-sh" style="margin-right:auto;color:var(--red,#c0392b)">Remover escudo</button>` : ''}
               <button class="btn btn-outline" data-close>Cancelar</button>
               <button class="btn btn-primary" id="save-sh">${ui.icons.check} Enviar escudo</button>`,
    });
    const input = m.el.querySelector('input[type=file]');
    const preview = m.el.querySelector('#sh-preview');
    input.addEventListener('change', () => {
      const f = input.files[0];
      if (f) { preview.src = URL.createObjectURL(f); preview.style.display = ''; }
    });
    m.el.querySelector('#save-sh').addEventListener('click', async () => {
      const form = m.el.querySelector('#sh-form');
      if (!input.files[0]) { ui.showFormError(form, 'Escolha uma imagem primeiro.'); return; }
      const b64 = await api.fileToBase64(input.files[0]);
      try {
        await api.post(`/clubs/${club.id}/shield`, { data_base64: b64.data_base64 });
        m.close();
        ui.toast('Escudo atualizado.', 'success');
        route_reload();
      } catch (err) { ui.showFormError(form, err.message); }
    });
    const removeBtn = m.el.querySelector('#remove-sh');
    if (removeBtn) removeBtn.addEventListener('click', async () => {
      if (!await ui.confirmDialog('Remover o escudo do time?', { okLabel: 'Remover', danger: true })) return;
      try {
        await api.del(`/clubs/${club.id}/shield`);
        m.close();
        ui.toast('Escudo removido.', 'success');
        route_reload();
      } catch (err) { ui.toast(err.message, 'error'); }
    });
  });

  // Ativar / suspender
  const activateBtn = el.querySelector('#activate-btn');
  if (activateBtn) activateBtn.addEventListener('click', async () => {
    if (await ui.confirmDialog(`Ativar o clube <b>${ui.esc(club.name)}</b>? Os dirigentes serão notificados.`, { okLabel: 'Ativar' })) {
      await api.post(`/clubs/${club.id}/status`, { status: 'ativo' });
      ui.toast('Clube ativado.', 'success');
      route_reload();
    }
  });
  const suspendBtn = el.querySelector('#suspend-btn');
  if (suspendBtn) suspendBtn.addEventListener('click', async () => {
    if (await ui.confirmDialog(`Suspender o clube <b>${ui.esc(club.name)}</b>?`, { okLabel: 'Suspender', danger: true })) {
      await api.post(`/clubs/${club.id}/status`, { status: 'suspenso' });
      ui.toast('Clube suspenso.', 'success');
      route_reload();
    }
  });
}

async function openPdf(path) {
  try {
    const res = await fetch(api.uploadUrl(path), { headers: { Authorization: `Bearer ${localStorage.getItem('ccaf_token')}` } });
    if (!res.ok) throw new Error('Falha ao gerar PDF');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) {
    ui.toast(e.message, 'error');
  }
}

function route_reload() {
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}
