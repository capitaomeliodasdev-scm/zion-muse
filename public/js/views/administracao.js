// ============================================================
// APP CCAF — Administração
// Abas: Usuários | Solicitações | Recuperações | Auditoria
// A CCAF controla integralmente os acessos.
// ============================================================
import { api } from '../api.js';
import { store, can, isStaff } from '../store.js';
import * as ui from '../ui.js';
import { actionLabel } from './dashboard.js';

const OFFICIAL_LABELS = {
  name: 'Nome de uso', official_name: 'Nome oficial', abbreviation: 'Sigla', cnpj: 'CNPJ',
  city: 'Cidade', state: 'Estado (UF)', founded_year: 'Ano de fundação', colors: 'Cores', modality: 'Modalidade',
};

export default async function (el, { query }) {
  const tab = query.tab || 'usuarios';
  const u = store.user;

  const [users, playerReqs, changeReqs, transferReqs, resetReqs] = await Promise.all([
    can('users.manage') ? api.get('/users') : Promise.resolve([]),
    can('players.manage') ? api.get('/players/requests?status=pendente') : Promise.resolve([]),
    can('clubs.manage') ? api.get('/change-requests?status=pendente') : Promise.resolve([]),
    can('transfers.manage') ? api.get('/transfer-requests?status=pendente') : Promise.resolve([]),
    can('users.manage') ? api.get('/password-reset-requests?status=pendente') : Promise.resolve([]),
  ]);
  const pendSolicitacoes = playerReqs.length + changeReqs.length + transferReqs.length;

  const tabs = [
    ...(can('users.manage') ? [{ id: 'usuarios', label: 'Usuários e acessos', count: users.length }] : []),
    { id: 'solicitacoes', label: 'Solicitações', count: pendSolicitacoes, warn: pendSolicitacoes > 0 },
    ...(can('users.manage') ? [{ id: 'recuperacoes', label: 'Recuperações de senha', count: resetReqs.length, warn: resetReqs.length > 0 }] : []),
    ...(can('audit.view') ? [{ id: 'auditoria', label: 'Auditoria' }] : []),
    ...(u.role === 'admin' ? [{ id: 'sistema', label: 'Sistema e relatórios' }] : []),
  ];

  el.innerHTML = `
  <div class="page-head">
    <div><div class="page-title">Administração</div>
    <div class="page-sub">Controle integral de acessos e operações da CCAF</div></div>
    <div class="page-actions">
      ${store.user?.role === 'admin' ? `<button class="btn btn-outline" id="btn-backup">${ui.icons.download} Baixar backup</button>` : ''}
      ${can('users.manage') ? `<button class="btn btn-accent" id="new-user">${ui.icons.plus} Criar usuário</button>` : ''}
    </div>
  </div>
  ${ui.tabsRender(tabs, tab)}
  <div id="tab-body"></div>`;

  ui.bindTabs(el, (t) => {
    const p = new URLSearchParams(location.hash.split('?')[1] || '');
    p.set('tab', t);
    location.hash = `#/administracao?` + p.toString();
  });

  const backupBtn = el.querySelector('#btn-backup');
  if (backupBtn) backupBtn.addEventListener('click', async () => {
    backupBtn.disabled = true;
    try {
      const res = await fetch(api.uploadUrl('/admin/backup'), {
        headers: { Authorization: `Bearer ${localStorage.getItem('ccaf_token')}` },
      });
      if (!res.ok) throw new Error('Falha ao gerar backup');
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'backup-ccaf.zip';
      a.click();
      URL.revokeObjectURL(a.href);
      ui.toast('Backup gerado e baixado.', 'success');
    } catch (e) {
      ui.toast(e.message || 'Erro no backup', 'error');
    } finally { backupBtn.disabled = false; }
  });

  const body = el.querySelector('#tab-body');

  // ================= USUÁRIOS =================
  if (tab === 'usuarios') {
    body.innerHTML = `
    <div class="filters">
      <div class="field" style="flex:1;max-width:280px"><label>Buscar</label>
        <input class="input" id="uq" placeholder="Nome, usuário ou ID…"></div>
      <div class="field"><label>Perfil</label>
        <select class="input" id="urole"><option value="">Todos</option>
          ${['admin', 'auxiliar', 'dirigente', 'jogador'].map(r => `<option value="${r}">${ui.ROLE_LABEL[r]}</option>`).join('')}
        </select></div>
      <div class="field"><label>Situação</label>
        <select class="input" id="ustatus"><option value="">Todas</option>
          ${['ativo', 'bloqueado', 'inativo'].map(s => `<option value="${s}">${ui.STATUS_LABEL[s]}</option>`).join('')}
        </select></div>
      <button class="btn btn-outline" id="ufilter">${ui.icons.filter} Filtrar</button>
    </div>
    <div class="card">
      <div class="table-wrap" style="border:none">
        <table class="tbl" id="users-table">
          <thead><tr><th>Usuário</th><th>ID CCAF</th><th>Perfil</th><th>Clube</th><th>Situação</th><th>Último acesso</th><th>Ações</th></tr></thead>
          <tbody id="users-body"></tbody>
        </table>
      </div>
    </div>`;
    renderUsers(users);

    body.querySelector('#ufilter').addEventListener('click', reloadList);
    async function reloadList() {
      const p = new URLSearchParams();
      if (body.querySelector('#uq').value) p.set('q', body.querySelector('#uq').value);
      if (body.querySelector('#urole').value) p.set('role', body.querySelector('#urole').value);
      if (body.querySelector('#ustatus').value) p.set('status', body.querySelector('#ustatus').value);
      const list = await api.get('/users' + (p.toString() ? '?' + p : ''));
      renderUsers(list);
    }

    function renderUsers(list) {
      const tb = body.querySelector('#users-body');
      tb.innerHTML = list.length ? list.map(us => `
        <tr>
          <td><div class="club-cell">
            <div class="avatar ${us.role === 'jogador' ? 'green' : us.role === 'dirigente' ? 'yellow' : ''}">${ui.esc(ui.initials(us.full_name))}</div>
            <div><div class="nm">${ui.esc(us.full_name)}</div><div class="ab">${ui.esc(us.username)}</div></div>
          </div></td>
          <td style="font-family:monospace;font-size:12px">${ui.esc(us.ccaf_id)}</td>
          <td>${ui.roleBadge(us.role)}${us.must_change_password ? ' <span class="badge yellow">senha prov.</span>' : ''}</td>
          <td>${ui.esc(us.club_name || '—')}</td>
          <td>${ui.badge(us.status)}</td>
          <td style="font-size:12px;color:var(--muted)">${us.last_login_at ? ui.fmtDateTime(us.last_login_at) : 'nunca'}</td>
          <td><div style="display:flex;gap:5px;flex-wrap:wrap">
            <button class="btn btn-sm btn-outline" data-cred="${us.id}" title="Regenerar credencial temporária">${ui.icons.key}</button>
            ${us.status === 'ativo' ? `<button class="btn btn-sm btn-danger" data-block="${us.id}">${ui.icons.lock} Bloquear</button>`
              : `<button class="btn btn-sm btn-success" data-unblock="${us.id}">${ui.icons.check} Reativar</button>`}
            <button class="btn btn-sm btn-ghost" data-history="${us.id}" title="Histórico de acessos">${ui.icons.history}</button>
            ${us.role === 'auxiliar' ? `<button class="btn btn-sm btn-ghost" data-perms="${us.id}" title="Permissões">${ui.icons.cog}</button>` : ''}
          </div></td>
        </tr>`).join('') : `<tr><td colspan="7">${ui.emptyState('Nenhum usuário')}</td></tr>`;

      // Ações
      tb.querySelectorAll('[data-block]').forEach(b => b.addEventListener('click', async () => {
        const us = list.find(x => x.id === +b.dataset.block);
        if (await ui.confirmDialog(`Bloquear o acesso de <b>${ui.esc(us.full_name)}</b>? As sessões ativas serão encerradas.`, { okLabel: 'Bloquear', danger: true })) {
          await api.post(`/users/${us.id}/block`);
          ui.toast('Conta bloqueada.', 'success');
          reloadList();
        }
      }));
      tb.querySelectorAll('[data-unblock]').forEach(b => b.addEventListener('click', async () => {
        await api.post(`/users/${b.dataset.unblock}/unblock`);
        ui.toast('Conta reativada.', 'success');
        reloadList();
      }));
      tb.querySelectorAll('[data-cred]').forEach(b => b.addEventListener('click', async () => {
        const us = list.find(x => x.id === +b.dataset.cred);
        if (await ui.confirmDialog(`Gerar nova credencial temporária para <b>${ui.esc(us.full_name)}</b>? A senha atual será substituída.`, { title: 'Regenerar credencial', okLabel: 'Gerar' })) {
          try {
            const r = await api.post(`/users/${us.id}/regenerate-credential`);
            ui.credentialModal(r.credencial_temporaria);
          } catch (err) { ui.toast(err.message, 'error'); }
        }
      }));
      tb.querySelectorAll('[data-history]').forEach(b => b.addEventListener('click', async () => {
        const us = list.find(x => x.id === +b.dataset.history);
        const hist = await api.get(`/users/${us.id}/access-history`);
        ui.modal({
          title: `Histórico de acessos — ${ui.esc(us.full_name)}`,
          body: hist.length ? `<table class="tbl" style="min-width:420px">
            <thead><tr><th>Operação</th><th>Data</th><th>IP</th></tr></thead>
            <tbody>${hist.map(h => `<tr><td><b>${ui.esc(actionLabel(h.action))}</b></td><td>${ui.fmtDateTime(h.created_at)}</td><td style="font-family:monospace;font-size:11px">${ui.esc(h.ip || '—')}</td></tr>`).join('')}</tbody>
          </table>` : ui.emptyState('Sem registros de acesso'),
          footer: '<button class="btn btn-primary" data-close>Fechar</button>',
        });
      }));
      tb.querySelectorAll('[data-perms]').forEach(b => b.addEventListener('click', async () => {
        const us = list.find(x => x.id === +b.dataset.perms);
        openPermsModal(us, reloadList);
      }));
    }

    // Criar usuário
    const newUserBtn = el.querySelector('#new-user');
    if (newUserBtn) newUserBtn.addEventListener('click', async () => {
      const clubs = await api.get('/clubs');
      const players = await api.get('/players');
      const ALL = ['clubs.manage', 'players.manage', 'competitions.manage', 'matches.manage', 'sheets.fill', 'results.homologate', 'transfers.manage', 'audit.view', 'users.manage'];
      const PERM_LABEL = {
        'clubs.manage': 'Gerenciar clubes', 'players.manage': 'Gerenciar jogadores e aprovações',
        'competitions.manage': 'Gerenciar competições', 'matches.manage': 'Gerenciar partidas',
        'sheets.fill': 'Preencher súmulas', 'results.homologate': 'Homologar resultados',
        'transfers.manage': 'Gerenciar movimentações', 'audit.view': 'Ver auditoria', 'users.manage': 'Gerenciar usuários',
      };
      const m = ui.modal({
        title: 'Criar usuário e credencial temporária',
        large: true,
        body: `<form id="nu-form" class="form-grid cols-2">
          <div class="field" style="grid-column:1/-1"><label>Nome completo *</label><input class="input" name="full_name" required></div>
          <div class="field"><label>Perfil *</label><select class="input" name="role" id="nu-role" required>
            <option value="dirigente" selected>Dirigente</option>
            <option value="jogador">Jogador</option>
            <option value="auxiliar">Auxiliar CCAF</option>
            <option value="admin">Administrador CCAF</option>
          </select></div>
          <div class="field"><label>Nome de usuário *</label><input class="input" name="username" required placeholder="letras, números, . _ -" pattern="[a-zA-Z0-9._\\-]{3,30}">
          <div class="hint">Usado no login junto com o identificador CCAF.</div></div>
          <div class="field"><label>E-mail (opcional, apenas cadastral)</label><input class="input" type="email" name="email">
          <div class="hint">Não é usado para autenticação ou recuperação.</div></div>
          <div class="field" id="nu-club-field"><label>Clube *</label><select class="input" name="club_id" required>
            <option value="">Selecione…</option>${clubs.map(c => `<option value="${c.id}">${ui.esc(c.name)}</option>`).join('')}
          </select></div>
          <div class="field" id="nu-player-field" style="display:none"><label>Jogador vinculado *</label><select class="input" name="player_id">
            <option value="">Selecione…</option>${players.map(p => `<option value="${p.id}">${ui.esc(p.full_name)} — ${ui.esc(p.ccaf_id)}</option>`).join('')}
          </select></div>
          <div class="field" id="nu-perms-field" style="display:none;grid-column:1/-1"><label>Permissões do auxiliar</label>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
              ${ALL.map(p => `<label style="display:flex;gap:8px;align-items:center;font-size:12.5px"><input type="checkbox" name="permissions" value="${p}"> ${ui.esc(PERM_LABEL[p])}</label>`).join('')}
            </div></div>
          <div class="info-note" style="grid-column:1/-1">Ao criar, o sistema gera um <b>identificador CCAF individual</b> e uma <b>credencial temporária</b> exibida uma única vez. O usuário trocará a senha no primeiro acesso.</div>
        </form>`,
        footer: `<button class="btn btn-outline" data-close>Cancelar</button>
                 <button class="btn btn-primary" id="save-nu">${ui.icons.key} Criar usuário</button>`,
      });
      const roleSel = m.el.querySelector('#nu-role');
      const clubF = m.el.querySelector('#nu-club-field');
      const playerF = m.el.querySelector('#nu-player-field');
      const permsF = m.el.querySelector('#nu-perms-field');
      roleSel.addEventListener('change', () => {
        clubF.style.display = roleSel.value === 'dirigente' ? '' : 'none';
        playerF.style.display = roleSel.value === 'jogador' ? '' : 'none';
        permsF.style.display = roleSel.value === 'auxiliar' ? '' : 'none';
      });
      m.el.querySelector('#save-nu').addEventListener('click', async () => {
        const form = m.el.querySelector('#nu-form');
        const data = ui.readForm(form);
        const fd = new FormData(form);
        data.permissions = fd.getAll('permissions');
        if (data.role !== 'dirigente') delete data.club_id;
        if (data.role !== 'jogador') delete data.player_id;
        try {
          const r = await api.post('/users', data);
          m.close();
          ui.toast(`Usuário criado: ${r.user.full_name} (${r.user.ccaf_id}).`, 'success');
          ui.credentialModal(r.credencial_temporaria);
          reloadList && routeReload();
        } catch (err) { ui.showFormError(form, err.message); }
      });
    });
  }

  // ================= SOLICITAÇÕES =================
  else if (tab === 'solicitacoes') {
    const pendIns = can('players.manage') ? await api.get('/players/requests?status=pendente') : [];
    body.innerHTML = `
    <div class="info-note" style="margin-bottom:16px">Fila única de pendências: cadastros de jogadores, alterações oficiais, inscrições em competições e movimentações.</div>
    <div class="grid cols-2" style="align-items:start">
      <div class="card">
        <div class="card-head"><h3>${ui.icons.users} Cadastro de jogadores (${playerReqs.length})</h3></div>
        <div class="card-pad" style="padding-top:6px">
          ${playerReqs.length ? playerReqs.map(r => `
            <div class="notif-item" style="cursor:default">
              <div class="avatar green">${ui.esc(ui.initials(r.full_name))}</div>
              <div style="flex:1;min-width:0">
                <b>${ui.esc(r.full_name)}</b> <span class="badge gray">${ui.esc(r.position || '')}</span>
                <div class="notif-body">${ui.esc(r.club_name)} · nasc. ${ui.fmtDate(r.birth_date)} · por ${ui.esc(r.requester)}</div>
                ${r.notes ? `<div class="notif-body" style="font-style:italic">"${ui.esc(r.notes)}"</div>` : ''}
              </div>
              <div style="display:flex;gap:5px;flex:none">
                <button class="btn btn-sm btn-success" data-ap-jog="${r.id}" data-access="1">${ui.icons.check} Aprovar + acesso</button>
                <button class="btn btn-sm btn-outline" data-ap-jog="${r.id}">${ui.icons.user} Só cadastrar</button>
                <button class="btn btn-sm btn-danger" data-rf-jog="${r.id}">${ui.icons.x}</button>
              </div>
            </div>`).join('') : ui.emptyState('Nenhuma solicitação pendente')}
        </div>
      </div>
      <div style="display:grid;gap:18px">
        <div class="card">
          <div class="card-head"><h3>${ui.icons.doc} Alterações oficiais (${changeReqs.length})</h3></div>
          <div class="card-pad" style="padding-top:6px">
            ${changeReqs.length ? changeReqs.map(r => `
              <div class="notif-item" style="cursor:default">
                <div style="flex:1;min-width:0">
                  <b>${ui.esc(r.club_name)}</b> — ${ui.esc(r.field_label || OFFICIAL_LABELS[r.field_name] || r.field_name)}
                  <div class="notif-body">De: <s>${ui.esc(r.current_value || '—')}</s> → Para: <b style="color:var(--navy-800)">${ui.esc(r.proposed_value)}</b></div>
                  ${r.reason ? `<div class="notif-body" style="font-style:italic">"${ui.esc(r.reason)}"</div>` : ''}
                </div>
                <div style="display:flex;gap:5px;flex:none">
                  <button class="btn btn-sm btn-success" data-ap-cr="${r.id}">${ui.icons.check}</button>
                  <button class="btn btn-sm btn-danger" data-rf-cr="${r.id}">${ui.icons.x}</button>
                </div>
              </div>`).join('') : ui.emptyState('Nenhuma alteração pendente')}
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h3>${ui.icons.swap} Movimentações (${transferReqs.length})</h3>
            <div class="spacer"><a class="btn btn-sm btn-outline" href="#/movimentacoes">Página completa</a></div></div>
          <div class="card-pad" style="padding-top:6px">
            ${transferReqs.length ? transferReqs.map(r => `
              <div class="notif-item" style="cursor:default">
                <div style="flex:1;min-width:0">
                  <b>${ui.esc(r.player_name)}</b> — ${ui.esc(r.movement_type)}
                  <div class="notif-body">${ui.esc(r.club_name)}${r.origin_club_name ? ' (origem: ' + ui.esc(r.origin_club_name) + ')' : ''}</div>
                </div>
                <div style="display:flex;gap:5px;flex:none">
                  <a class="btn btn-sm btn-success" href="#/movimentacoes">${ui.icons.check} Analisar</a>
                </div>
              </div>`).join('') : ui.emptyState('Nenhuma movimentação pendente')}
          </div>
        </div>
        ${pendIns.length ? `
        <div class="card">
          <div class="card-head"><h3>${ui.icons.trophy} Inscrições em competições (${pendIns.length})</h3></div>
          <div class="card-pad" style="padding-top:6px">
            ${pendIns.map(() => '').join('')}
            <a class="btn btn-sm btn-outline" href="#/competicoes">Ver competições</a>
          </div>
        </div>` : ''}
      </div>
    </div>`;

    // Aprovar/recusar jogador
    body.querySelectorAll('[data-ap-jog]').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          const r = await api.post(`/players/requests/${btn.dataset.apJog}/decide`, { action: 'aprovar', create_access: btn.dataset.access === '1' });
          ui.toast(`Jogador aprovado: ${r.ccaf_id}`, 'success');
          if (r.credencial_temporaria) ui.credentialModal(r.credencial_temporaria, 'Acesso do jogador criado');
          routeReload();
        } catch (err) { ui.toast(err.message, 'error'); }
      });
    });
    body.querySelectorAll('[data-rf-jog]').forEach(btn => {
      btn.addEventListener('click', () => refuseModal(`/players/requests/${btn.dataset.rfJog}/decide`, 'Recusar cadastro de jogador'));
    });
    body.querySelectorAll('[data-ap-cr]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (await ui.confirmDialog('Aprovar esta alteração oficial? O dado do clube será atualizado.', { okLabel: 'Aprovar' })) {
          await api.post(`/change-requests/${btn.dataset.apCr}/decide`, { action: 'aprovar' });
          ui.toast('Alteração aprovada e aplicada.', 'success');
          routeReload();
        }
      });
    });
    body.querySelectorAll('[data-rf-cr]').forEach(btn => {
      btn.addEventListener('click', () => refuseModal(`/change-requests/${btn.dataset.rfCr}/decide`, 'Recusar alteração oficial'));
    });
  }

  // ================= RECUPERAÇÕES =================
  else if (tab === 'recuperacoes') {
    const all = await api.get('/password-reset-requests');
    const pend = all.filter(r => r.status === 'pendente');
    const done = all.filter(r => r.status !== 'pendente');
    body.innerHTML = `
    <div class="info-note" style="margin-bottom:16px">Fluxo interno: o usuário solicita no aplicativo, a CCAF analisa e redefine. A nova credencial temporária é entregue diretamente — nunca por e-mail.</div>
    <div class="card" style="margin-bottom:18px">
      <div class="card-head"><h3>${ui.icons.key} Solicitações pendentes (${pend.length})</h3></div>
      <div class="card-pad" style="padding-top:6px">
        ${pend.length ? pend.map(r => `
          <div class="notif-item" style="cursor:default">
            <div class="avatar yellow">${ui.esc(ui.initials(r.full_name))}</div>
            <div style="flex:1">
              <b>${ui.esc(r.full_name)}</b> ${ui.roleBadge(r.role)}
              <div class="notif-body">${ui.esc(r.ccaf_id)} · usuário ${ui.esc(r.username)} · solicitado ${ui.fmtDateTime(r.requested_at)}</div>
            </div>
            <div style="display:flex;gap:6px;flex:none">
              <button class="btn btn-sm btn-accent" data-reset="${r.id}" data-user="${r.user_id}">${ui.icons.key} Redefinir senha</button>
              <button class="btn btn-sm btn-danger" data-refuse-reset="${r.id}">${ui.icons.x} Recusar</button>
            </div>
          </div>`).join('') : `<div class="empty" style="padding:18px">${ui.icons.check}<div class="t">Nenhuma solicitação pendente</div></div>`}
      </div>
    </div>
    <div class="card">
      <div class="card-head"><h3>${ui.icons.history} Histórico (${done.length})</h3></div>
      <div class="card-pad" style="padding-top:6px">
        ${done.length ? done.map(r => `
          <div class="notif-item" style="cursor:default">
            <div style="flex:1"><b>${ui.esc(r.full_name)}</b> <span class="notif-body">${ui.esc(r.ccaf_id)}</span></div>
            ${ui.badge(r.status)}
            <span style="font-size:12px;color:var(--muted)">${ui.fmtDateTime(r.handled_at || r.requested_at)}</span>
          </div>`).join('') : ui.emptyState('Sem histórico')}
      </div>
    </div>`;

    body.querySelectorAll('[data-reset]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (await ui.confirmDialog('Redefinir a senha deste usuário? Uma credencial temporária será gerada e as sessões ativas encerradas.', { title: 'Redefinir senha', okLabel: 'Redefinir' })) {
          try {
            const r = await api.post(`/password-reset-requests/${btn.dataset.reset}/resolve`, { action: 'redefinir' });
            ui.toast('Senha redefinida.', 'success');
            ui.credentialModal(r.credencial_temporaria, 'Nova credencial temporária');
            routeReload();
          } catch (err) { ui.toast(err.message, 'error'); }
        }
      });
    });
    body.querySelectorAll('[data-refuse-reset]').forEach(btn => {
      btn.addEventListener('click', () => refuseModal(`/password-reset-requests/${btn.dataset.refuseReset}/resolve`, 'Recusar recuperação', 'recusar'));
    });
  }

  // ================= AUDITORIA =================

  else if (tab === 'sistema') {
    const [health, comps] = await Promise.all([
      api.get('/admin/health').catch(() => null),
      api.get('/competitions').catch(() => []),
    ]);
    const mb = (b) => (b / 1048576).toFixed(2) + ' MB';
    body.innerHTML = `
    <div class="grid cols-2" style="align-items:start">
      <div class="card">
        <div class="card-head"><h3>${ui.icons.cog} Saúde do sistema</h3></div>
        <div class="card-pad">
          ${health ? `<dl class="kv">
            <dt>Versão</dt><dd>${ui.esc(health.versao)}</dd>
            <dt>No ar desde</dt><dd>${ui.fmtDateTime(health.no_ar_desde)}</dd>
            <dt>Banco de dados</dt><dd>${mb(health.banco_bytes)}</dd>
            <dt>Arquivos (uploads)</dt><dd>${mb(health.uploads_bytes)}</dd>
            <dt>Usuários / clubes / jogadores</dt><dd>${health.usuarios} / ${health.clubes} / ${health.jogadores}</dd>
            <dt>Partidas</dt><dd>${health.partidas}</dd>
            <dt>Sessões ativas</dt><dd>${health.sessoes_ativas}</dd>
            <dt>Backup automático</dt><dd>${health.ultimo_backup_automatico
              ? ui.esc(health.ultimo_backup_automatico) + ` (${health.backups_guardados} guardados)`
              : 'ainda não gerado (roda diariamente)'}</dd>
          </dl>` : '<p style="color:var(--muted)">Sem dados de saúde.</p>'}
          <div class="divider"></div>
          <button class="btn btn-primary" id="sys-backup" style="width:100%;justify-content:center">${ui.icons.download} Baixar backup completo agora</button>
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h3>${ui.icons.doc} Relatórios (Excel/CSV)</h3></div>
        <div class="card-pad" style="display:grid;gap:10px">
          ${[['jogadores','Jogadores'],['clubes','Clubes'],['movimentacoes','Movimentações']]
            .map(([k, label]) => `<button class="btn btn-outline" data-report="${k}" style="justify-content:center">${ui.icons.download} ${label}</button>`).join('')}
          <div class="divider"></div>
          <div class="field"><label>Competição (classificação e artilharia)</label>
            <select class="input" id="report-comp">
              ${comps.map(c => `<option value="${c.id}">${ui.esc(c.name)} ${ui.esc(c.season || '')}</option>`).join('')}
            </select></div>
          <button class="btn btn-outline" data-report="classificacao" style="justify-content:center">${ui.icons.download} Classificação</button>
          <button class="btn btn-outline" data-report="artilharia" style="justify-content:center">${ui.icons.download} Artilharia</button>
        </div>
      </div>
    </div>`;
    const download = async (path, name) => {
      const res = await fetch(api.uploadUrl(path), {
        headers: { Authorization: `Bearer ${localStorage.getItem('ccaf_token')}` },
      });
      if (!res.ok) throw new Error('Falha no download');
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      URL.revokeObjectURL(a.href);
    };
    body.querySelector('#sys-backup')?.addEventListener('click', async () => {
      try { await download('/admin/backup', 'backup-ccaf.zip'); ui.toast('Backup baixado.', 'success'); }
      catch (e) { ui.toast(e.message, 'error'); }
    });
    body.querySelectorAll('[data-report]').forEach(btn => btn.addEventListener('click', async () => {
      const kind = btn.dataset.report;
      const compId = body.querySelector('#report-comp')?.value;
      const qs = ['classificacao', 'artilharia'].includes(kind) ? `?competition_id=${compId}` : '';
      try { await download(`/admin/reports/${kind}.csv${qs}`, `ccaf-${kind}.csv`); }
      catch (e) { ui.toast(e.message, 'error'); }
    }));
  }

  else if (tab === 'auditoria') {
    const actions = await api.get('/audit/actions');
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    const auditData = await api.get('/audit' + (params.toString() ? '?' + params.toString().replace(/(^|&)tab=[^&]*/g, '$1').replace(/^&/, '') : ''));
    const pages = Math.max(1, Math.ceil(auditData.total / auditData.size));

    body.innerHTML = `
    <div class="filters">
      <div class="field"><label>Operação</label>
        <select class="input" id="a-action"><option value="">Todas</option>
          ${actions.map(a => `<option value="${a}" ${params.get('action') === a ? 'selected' : ''}>${ui.esc(actionLabel(a))}</option>`).join('')}
        </select></div>
      <div class="field"><label>De</label><input class="input" type="date" id="a-from" value="${ui.esc(params.get('from') || '')}"></div>
      <div class="field"><label>Até</label><input class="input" type="date" id="a-to" value="${ui.esc(params.get('to') || '')}"></div>
      <div class="field" style="flex:1;min-width:180px"><label>Buscar nos detalhes</label>
        <input class="input" id="a-q" value="${ui.esc(params.get('q') || '')}"></div>
      <button class="btn btn-outline" id="a-filter">${ui.icons.filter} Filtrar</button>
    </div>
    <div class="card">
      <div class="card-head"><h3>${auditData.total} registro(s) de auditoria</h3></div>
      <div class="table-wrap" style="border:none">
        <table class="tbl">
          <thead><tr><th>Data / hora</th><th>Operação</th><th>Responsável</th><th>Entidade</th><th>Detalhes</th></tr></thead>
          <tbody>
            ${auditData.items.map(a => `
              <tr>
                <td style="white-space:nowrap;font-size:12px">${ui.fmtDateTime(a.created_at)}</td>
                <td><b>${ui.esc(actionLabel(a.action))}</b><br><span style="font-family:monospace;font-size:10px;color:var(--muted)">${ui.esc(a.action)}</span></td>
                <td>${ui.esc(a.user_name || 'Sistema')}<br><span style="font-size:11px;color:var(--muted)">${ui.esc(a.user_ccaf || '')}</span></td>
                <td><span class="badge navy">${ui.esc(a.entity || '—')}</span> <span style="font-size:11px">#${ui.esc(a.entity_id || '')}</span></td>
                <td style="max-width:340px"><code style="font-size:10.5px;color:var(--muted);word-break:break-all">${ui.esc(JSON.stringify(a.details))}</code></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
      <div class="card-pad" style="display:flex;gap:10px;align-items:center;justify-content:center;padding-top:14px">
        <button class="btn btn-sm btn-outline" id="pg-prev" ${auditData.page <= 1 ? 'disabled' : ''}>← Anterior</button>
        <span style="font-size:13px;color:var(--muted)">Página ${auditData.page} de ${pages}</span>
        <button class="btn btn-sm btn-outline" id="pg-next" ${auditData.page >= pages ? 'disabled' : ''}>Próxima →</button>
      </div>
    </div>`;

    const applyAuditFilter = (page) => {
      const p = new URLSearchParams();
      p.set('tab', 'auditoria');
      if (body.querySelector('#a-action').value) p.set('action', body.querySelector('#a-action').value);
      if (body.querySelector('#a-from').value) p.set('from', body.querySelector('#a-from').value);
      if (body.querySelector('#a-to').value) p.set('to', body.querySelector('#a-to').value);
      if (body.querySelector('#a-q').value) p.set('q', body.querySelector('#a-q').value);
      if (page > 1) p.set('page', page);
      location.hash = `#/administracao?` + p.toString();
    };
    body.querySelector('#a-filter').addEventListener('click', () => applyAuditFilter(1));
    body.querySelector('#pg-prev').addEventListener('click', () => applyAuditFilter(auditData.page - 1));
    body.querySelector('#pg-next').addEventListener('click', () => applyAuditFilter(auditData.page + 1));
  }

  // ---------- Helpers ----------
  function refuseModal(url, title, actionName = 'recusar') {
    const m = ui.modal({
      title,
      body: `<form id="rf2-form" class="form-grid">
        <div class="field"><label>Motivo (registrado e notificado)</label><textarea class="input" name="note" required></textarea></div>
      </form>`,
      footer: `<button class="btn btn-outline" data-close>Cancelar</button>
               <button class="btn btn-danger" id="confirm-rf2">${ui.icons.x} Confirmar recusa</button>`,
    });
    m.el.querySelector('#confirm-rf2').addEventListener('click', async () => {
      const form = m.el.querySelector('#rf2-form');
      const data = ui.readForm(form);
      try {
        await api.post(url, { action: actionName, note: data.note });
        m.close();
        ui.toast('Recusa registrada.', 'success');
        routeReload();
      } catch (err) { ui.showFormError(form, err.message); }
    });
  }

  function openPermsModal(us, after) {
    const ALL = ['clubs.manage', 'players.manage', 'competitions.manage', 'matches.manage', 'sheets.fill', 'results.homologate', 'transfers.manage', 'audit.view', 'users.manage'];
    const PERM_LABEL = {
      'clubs.manage': 'Gerenciar clubes', 'players.manage': 'Gerenciar jogadores e aprovações',
      'competitions.manage': 'Gerenciar competições', 'matches.manage': 'Gerenciar partidas',
      'sheets.fill': 'Preencher súmulas', 'results.homologate': 'Homologar resultados',
      'transfers.manage': 'Gerenciar movimentações', 'audit.view': 'Ver auditoria', 'users.manage': 'Gerenciar usuários',
    };
    const m = ui.modal({
      title: `Permissões — ${ui.esc(us.full_name)}`,
      body: `<div style="display:grid;gap:8px">
        ${ALL.map(p => `<label style="display:flex;gap:9px;align-items:center;font-size:13px">
          <input type="checkbox" value="${p}" ${us.permissions.includes(p) ? 'checked' : ''} style="width:16px;height:16px" data-perm>
          ${ui.esc(PERM_LABEL[p])}</label>`).join('')}
      </div>`,
      footer: `<button class="btn btn-outline" data-close>Cancelar</button>
               <button class="btn btn-primary" id="save-perms">${ui.icons.check} Salvar</button>`,
    });
    m.el.querySelector('#save-perms').addEventListener('click', async () => {
      const perms = [...m.el.querySelectorAll('[data-perm]:checked')].map(c => c.value);
      try {
        await api.patch(`/users/${us.id}`, { permissions: perms });
        m.close();
        ui.toast('Permissões atualizadas.', 'success');
        after && after();
      } catch (err) { ui.toast(err.message, 'error'); }
    });
  }
}

function routeReload() { window.dispatchEvent(new HashChangeEvent('hashchange')); }
