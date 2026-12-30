// ============================================================
// APP CCAF — Movimentações (janelas, contratações, transferências)
// ============================================================
import { api } from '../api.js';
import { store, can, isStaff } from '../store.js';
import * as ui from '../ui.js';

const MOV_LABEL = { contratacao: 'Contratação', renovacao: 'Renovação', transferencia: 'Transferência', desligamento: 'Desligamento' };

export default async function (el) {
  const staff = isStaff();
  const dirigente = store.user.role === 'dirigente';
  const [winData, requests] = await Promise.all([
    api.get('/transfer-windows'),
    api.get('/transfer-requests' + (new URLSearchParams(location.hash.split('?')[1] || '').get('status') ? '?status=' + new URLSearchParams(location.hash.split('?')[1] || '').get('status') : '')),
  ]);
  const janelaAtiva = winData.janela_ativa;

  el.innerHTML = `
  <div class="page-head">
    <div><div class="page-title">Movimentações</div>
    <div class="page-sub">Contratações, renovações, transferências e desligamentos</div></div>
    <div class="page-actions">
      ${staff && can('transfers.manage') && !janelaAtiva ? `<button class="btn btn-accent" id="open-window">${ui.icons.clock} Abrir janela</button>` : ''}
      ${staff && can('transfers.manage') && janelaAtiva ? `<button class="btn btn-danger" id="close-window" data-id="${janelaAtiva.id}">${ui.icons.x} Fechar janela atual</button>` : ''}
      ${dirigente && janelaAtiva ? `<button class="btn btn-accent" id="new-transfer">${ui.icons.plus} Solicitar movimentação</button>` : ''}
    </div>
  </div>

  <div class="card card-pad" style="margin-bottom:18px;display:flex;gap:16px;align-items:center;flex-wrap:wrap">
    <div class="stat-ico ${janelaAtiva ? 'green' : 'red'}" style="width:52px;height:52px">${ui.icons.clock}</div>
    <div style="flex:1">
      <div style="font-weight:800;font-size:15.5px;color:var(--navy-800)">
        ${janelaAtiva ? `Janela aberta: ${ui.esc(janelaAtiva.name)}` : 'Nenhuma janela de movimentação aberta'}
      </div>
      <div style="color:var(--muted);font-size:13px">
        ${janelaAtiva ? `De ${ui.fmtDate(janelaAtiva.opens_at)} até ${ui.fmtDate(janelaAtiva.closes_at)} — somente a administração abre e fecha janelas.` : 'Somente a administração da CCAF pode abrir janelas de movimentação.'}
      </div>
    </div>
    ${janelaAtiva ? '<span class="badge green">Aberta</span>' : '<span class="badge red">Fechada</span>'}
  </div>

  ${!janelaAtiva && dirigente ? `<div class="info-note" style="margin-bottom:18px">As movimentações só podem ser solicitadas durante as janelas anuais definidas pela CCAF.</div>` : ''}

  <div class="card">
    <div class="card-head"><h3>Solicitações de movimentação (${requests.length})</h3></div>
    <div class="table-wrap" style="border:none">
      ${requests.length ? `<table class="tbl">
        <thead><tr><th>Tipo</th><th>Jogador</th><th>Clube solicitante</th><th>Origem</th><th>Solicitado por</th><th>Data</th><th>Situação</th><th></th></tr></thead>
        <tbody>${requests.map(r => `
          <tr>
            <td><b>${ui.esc(MOV_LABEL[r.movement_type] || r.movement_type)}</b></td>
            <td><b>${ui.esc(r.player_name || '—')}</b><br><span style="font-family:monospace;font-size:11px;color:var(--muted)">${ui.esc(r.player_ccaf_id || '')}</span></td>
            <td>${ui.esc(r.club_name || '')}</td>
            <td>${ui.esc(r.origin_club_name || 'Livre')}</td>
            <td>${ui.esc(r.requester || '')}</td>
            <td>${ui.fmtDate(r.created_at)}</td>
            <td>${ui.badge(r.status)}</td>
            <td>${staff && can('transfers.manage') && r.status === 'pendente' ? `
              <div style="display:flex;gap:6px">
                <button class="btn btn-success btn-sm" data-approve="${r.id}" data-type="${r.movement_type}" data-player="${ui.esc(r.player_name)}">${ui.icons.check} Aprovar</button>
                <button class="btn btn-danger btn-sm" data-refuse="${r.id}">${ui.icons.x} Recusar</button>
              </div>` : r.decision_note ? `<span style="font-size:12px;color:var(--muted)">${ui.esc(r.decision_note)}</span>` : ''}
            </td>
          </tr>`).join('')}</tbody>
      </table>` : ui.emptyState('Nenhuma movimentação registrada')}
    </div>
  </div>

  ${staff && can('transfers.manage') ? `
  <div class="card" style="margin-top:18px">
    <div class="card-head"><h3>${ui.icons.history} Histórico de janelas</h3></div>
    <div class="card-pad" style="padding-top:6px">
      ${winData.janelas.map(w => `
        <div class="notif-item" style="cursor:default">
          <div style="flex:1"><b>${ui.esc(w.name)}</b><div class="notif-body">${ui.fmtDate(w.opens_at)} — ${ui.fmtDate(w.closes_at)}</div></div>
          ${ui.badge(w.status)}
        </div>`).join('') || ui.emptyState('Sem janelas registradas')}
    </div>
  </div>` : ''}`;

  // Aprovar / recusar
  el.querySelectorAll('[data-approve]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const type = btn.dataset.type;
      const player = btn.dataset.player;
      const ok = await ui.confirmDialog(`Aprovar a <b>${ui.esc(MOV_LABEL[type] || type).toLowerCase()}</b> de <b>${ui.esc(player)}</b>? O vínculo do jogador será atualizado e o histórico registrado.`, { title: 'Aprovar movimentação', okLabel: 'Aprovar' });
      if (!ok) return;
      try {
        await api.post(`/transfer-requests/${btn.dataset.approve}/decide`, { action: 'aprovar' });
        ui.toast('Movimentação aprovada.', 'success');
        reload();
      } catch (err) { ui.toast(err.message, 'error'); }
    });
  });
  el.querySelectorAll('[data-refuse]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const m = ui.modal({
        title: 'Recusar movimentação',
        body: `<form id="rf-form" class="form-grid">
          <div class="field"><label>Motivo (registrado em auditoria e notificado ao clube)</label>
            <textarea class="input" name="note" required></textarea></div>
        </form>`,
        footer: `<button class="btn btn-outline" data-close>Cancelar</button>
                 <button class="btn btn-danger" id="confirm-rf">${ui.icons.x} Recusar</button>`,
      });
      m.el.querySelector('#confirm-rf').addEventListener('click', async () => {
        const form = m.el.querySelector('#rf-form');
        const data = ui.readForm(form);
        try {
          await api.post(`/transfer-requests/${btn.dataset.refuse}/decide`, { action: 'recusar', note: data.note });
          m.close();
          ui.toast('Movimentação recusada.', 'success');
          reload();
        } catch (err) { ui.showFormError(form, err.message); }
      });
    });
  });

  // Abrir janela (CCAF)
  const openBtn = el.querySelector('#open-window');
  if (openBtn) openBtn.addEventListener('click', () => {
    const m = ui.modal({
      title: 'Abrir janela de movimentação',
      body: `<form id="ow-form" class="form-grid">
        <div class="field"><label>Nome da janela *</label><input class="input" name="name" required placeholder="Ex.: Janela de Janeiro/2027"></div>
        <div class="form-grid cols-2">
          <div class="field"><label>Início *</label><input class="input" type="date" name="opens_at" required></div>
          <div class="field"><label>Fim *</label><input class="input" type="date" name="closes_at" required></div>
        </div>
        <div class="info-note">Abrir uma nova janela encerra automaticamente a anterior.</div>
      </form>`,
      footer: `<button class="btn btn-outline" data-close>Cancelar</button>
               <button class="btn btn-primary" id="save-ow">${ui.icons.check} Abrir janela</button>`,
    });
    m.el.querySelector('#save-ow').addEventListener('click', async () => {
      const form = m.el.querySelector('#ow-form');
      try {
        await api.post('/transfer-windows', ui.readForm(form));
        m.close();
        ui.toast('Janela aberta.', 'success');
        reload();
      } catch (err) { ui.showFormError(form, err.message); }
    });
  });

  // Fechar janela
  const closeBtn = el.querySelector('#close-window');
  if (closeBtn) closeBtn.addEventListener('click', async () => {
    if (await ui.confirmDialog('Fechar a janela de movimentação atual? Nenhuma nova solicitação será aceita.', { okLabel: 'Fechar janela', danger: true })) {
      await api.post(`/transfer-windows/${closeBtn.dataset.id}/close`);
      ui.toast('Janela fechada.', 'success');
      reload();
    }
  });

  // Nova movimentação (dirigente)
  const newBtn = el.querySelector('#new-transfer');
  if (newBtn) newBtn.addEventListener('click', () => {
    const m = ui.modal({
      title: 'Solicitar movimentação',
      body: `<form id="nt-form" class="form-grid">
        <div class="field"><label>Tipo *</label>
          <select class="input" name="movement_type" id="nt-type" required>
            <option value="contratacao">Contratação (jogador livre)</option>
            <option value="renovacao">Renovação de vínculo</option>
            <option value="transferencia">Transferência (jogador de outro clube)</option>
            <option value="desligamento">Desligamento</option>
          </select>
          <div class="hint" id="nt-hint">Jogadores sem clube, identificados pelo ID CCAF.</div>
        </div>
        <div class="field"><label>Identificador CCAF do jogador *</label>
          <div style="display:flex;gap:8px">
            <input class="input" id="nt-ccaf" placeholder="CCAF-JOG-0000">
            <button type="button" class="btn btn-outline" id="nt-lookup">${ui.icons.search} Buscar</button>
          </div>
          <div id="nt-found" style="margin-top:8px"></div>
          <input type="hidden" name="player_id" id="nt-player-id">
        </div>
        <div class="field"><label>Observações</label><textarea class="input" name="note"></textarea></div>
      </form>`,
      footer: `<button class="btn btn-outline" data-close>Cancelar</button>
               <button class="btn btn-primary" id="save-nt">${ui.icons.send} Enviar solicitação</button>`,
    });
    const typeSel = m.el.querySelector('#nt-type');
    const hint = m.el.querySelector('#nt-hint');
    const hints = {
      contratacao: 'Jogadores sem clube, identificados pelo ID CCAF.',
      renovacao: 'Jogadores já vinculados ao seu clube.',
      transferencia: 'Jogadores vinculados a outros clubes.',
      desligamento: 'Jogadores do seu elenco que deixarão o clube.',
    };
    typeSel.addEventListener('change', () => { hint.textContent = hints[typeSel.value]; });

    m.el.querySelector('#nt-lookup').addEventListener('click', async () => {
      const ccafId = m.el.querySelector('#nt-ccaf').value.trim();
      const box = m.el.querySelector('#nt-found');
      if (!ccafId) { box.innerHTML = '<span class="form-error" style="display:block">Informe o identificador.</span>'; return; }
      const r = await api.get(`/players/lookup?ccaf_id=${encodeURIComponent(ccafId)}`).catch(() => ({ found: false }));
      if (r.found) {
        m.el.querySelector('#nt-player-id').value = r.player_id;
        box.innerHTML = `<div class="form-ok">Jogador: <b>${ui.esc(r.masked_name)}</b> · ${ui.esc(r.has_club ? 'vinculado' : 'livre')}${r.club_state ? ' · ' + ui.esc(r.club_state) : ''}</div>`;
      } else {
        box.innerHTML = '<span class="form-error" style="display:block">Jogador não encontrado ou inativo.</span>';
      }
    });

    m.el.querySelector('#save-nt').addEventListener('click', async () => {
      const form = m.el.querySelector('#nt-form');
      const data = ui.readForm(form);
      if (!data.player_id) { ui.showFormError(form, 'Busque e confirme o jogador pelo identificador CCAF.'); return; }
      try {
        await api.post('/transfer-requests', data);
        m.close();
        ui.toast('Solicitação enviada à CCAF.', 'success');
        reload();
      } catch (err) { ui.showFormError(form, err.message); }
    });
  });
}

function reload() { window.dispatchEvent(new HashChangeEvent('hashchange')); }
