// ============================================================
// APP CCAF — Minha Conta (perfil)
// ============================================================
import { api } from '../api.js';
import { store } from '../store.js';
import * as ui from '../ui.js';

export default async function (el) {
  const u = store.user;

  el.innerHTML = `
  <div class="page-head">
    <div><div class="page-title">Minha Conta</div>
    <div class="page-sub">Dados do seu usuário e segurança</div></div>
  </div>
  <div class="grid cols-2" style="align-items:start">
    <div class="card">
      <div class="card-head"><h3>${ui.icons.user} Seus dados</h3></div>
      <div class="card-pad" style="display:flex;gap:16px;align-items:center">
        <div class="avatar ${u.role === 'jogador' ? 'green' : u.role === 'dirigente' ? 'yellow' : ''}" style="width:64px;height:64px;border-radius:16px;font-size:22px">${ui.esc(ui.initials(u.full_name))}</div>
        <div>
          <div style="font-weight:800;font-size:17px;color:var(--navy-800)">${ui.esc(u.full_name)}</div>
          <div style="color:var(--muted);font-size:13px">${ui.esc(u.ccaf_id)} · @${ui.esc(u.username)}</div>
          <div style="margin-top:8px" class="tagline">${ui.roleBadge(u.role)}${u.club_name ? `<span class="badge blue">${ui.esc(u.club_name)}</span>` : ''}</div>
        </div>
      </div>
      <div class="card-pad" style="padding-top:0">
        <div class="divider"></div>
        <dl class="kv">
          <dt>Perfil</dt><dd>${ui.esc(ui.ROLE_LABEL[u.role])}</dd>
          <dt>Clube</dt><dd>${ui.esc(u.club_name || '—')}</dd>
          <dt>E-mail cadastral</dt><dd>${ui.esc(u.email || '—')} <span style="color:var(--muted);font-size:11px">(não usado para autenticação)</span></dd>
          <dt>Último acesso</dt><dd>${u.last_login_at ? ui.fmtDateTime(u.last_login_at) : '—'}</dd>
          <dt>Situação</dt><dd>${ui.badge(u.status)}</dd>
        </dl>
        ${u.role === 'auxiliar' && u.permissions.length ? `
        <div class="divider"></div>
        <b style="font-size:12.5px;color:var(--muted)">PERMISSÕES</b>
        <div class="tagline" style="margin-top:8px">${u.permissions.map(p => `<span class="badge navy">${ui.esc(permLabel(p))}</span>`).join('')}</div>` : ''}
      </div>
    </div>
    <div class="card">
      <div class="card-head"><h3>${ui.icons.key} Segurança</h3></div>
      <div class="card-pad">
        <div class="info-note" style="margin-bottom:14px">Recomenda-se trocar a senha periodicamente. A CCAF nunca solicita sua senha por mensagem.</div>
        <a class="btn btn-primary" href="#/trocar-senha" style="width:100%;justify-content:center">${ui.icons.key} Trocar minha senha</a>
        <div class="divider"></div>
        <b style="font-size:13px;color:var(--navy-800)">Notificações no celular</b>
        <p style="font-size:12.5px;color:var(--muted);margin:6px 0 10px">Receba aviso na tela do telefone quando houver homologação, convocação ou solicitação.</p>
        <button class="btn btn-outline" id="push-btn" style="width:100%;justify-content:center">${ui.icons.bell} Ativar notificações push</button>
        <div class="divider"></div>
        <b style="font-size:13px;color:var(--navy-800)">Verificação em duas etapas</b>
        <p style="font-size:12.5px;color:var(--muted);margin:6px 0 10px">${u.totp_enabled
          ? 'Ativada. O login pede o código do aplicativo autenticador.'
          : 'Camada extra de segurança com aplicativo autenticador (Google Authenticator, Authy...).'}</p>
        ${u.totp_enabled
          ? '<button class="btn btn-outline" id="2fa-disable" style="width:100%;justify-content:center">Desativar 2 fatores</button>'
          : '<button class="btn btn-outline" id="2fa-setup" style="width:100%;justify-content:center">Ativar 2 fatores</button>'}
        <div class="divider"></div>
        <b style="font-size:13px;color:var(--navy-800)">Meus dispositivos</b>
        <div id="sessions-box" style="margin-top:10px;font-size:12.5px;color:var(--muted)">Carregando sessões…</div>
        <div class="divider"></div>
        <div style="font-size:12.5px;color:var(--muted);line-height:1.7">
          <b>Esqueceu a senha?</b><br>
          Solicite a recuperação na tela de login. A administração da CCAF analisará e entregará uma nova credencial temporária diretamente a você — sem uso de e-mail.
        </div>
        <div class="divider"></div>
        <button class="btn btn-outline" id="logout-btn" style="width:100%;justify-content:center">${ui.icons.logout} Sair da conta</button>
      </div>
    </div>
  </div>`;

  el.querySelector('#logout-btn').addEventListener('click', () => store.logout());

  // Push no celular
  el.querySelector('#push-btn')?.addEventListener('click', async () => {
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        ui.toast('Este navegador não suporta push. No iPhone, instale o app na tela inicial primeiro.', 'error');
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { ui.toast('Permissão de notificação negada.', 'error'); return; }
      const reg = await navigator.serviceWorker.ready;
      const { publicKey } = await api.get('/push/public-key');
      const key = Uint8Array.from(atob(publicKey.replace(/-/g, '+').replace(/_/g, '/')),
        c => c.charCodeAt(0));
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      await api.post('/push/subscribe', sub.toJSON());
      ui.toast('Notificações push ativadas neste aparelho.', 'success');
    } catch (e) { ui.toast(e.message || 'Falha ao ativar push', 'error'); }
  });

  // 2FA
  el.querySelector('#2fa-setup')?.addEventListener('click', async () => {
    try {
      const r = await api.post('/auth/2fa/setup');
      const m = ui.modal({
        title: 'Ativar verificação em duas etapas',
        body: `<div style="text-align:center">
          <p style="font-size:13px;color:var(--muted);margin-bottom:12px">Escaneie com seu aplicativo autenticador e informe o código gerado.</p>
          ${r.qr_svg}
          <p style="font-family:monospace;font-size:12px;margin:10px 0;word-break:break-all">${ui.esc(r.secret)}</p>
          <form id="2fa-form"><div class="field"><label>Código de 6 dígitos</label>
          <input class="input" name="code" inputmode="numeric" maxlength="6" placeholder="000000" required></div></form>
        </div>`,
        footer: `<button class="btn btn-outline" data-close>Cancelar</button>
                 <button class="btn btn-primary" id="2fa-enable">${ui.icons.check} Ativar</button>`,
      });
      m.el.querySelector('#2fa-enable').addEventListener('click', async () => {
        const form = m.el.querySelector('#2fa-form');
        try {
          await api.post('/auth/2fa/enable', ui.readForm(form));
          m.close();
          ui.toast('Verificação em duas etapas ativada.', 'success');
          store.user.totp_enabled = true;
          window.dispatchEvent(new HashChangeEvent('hashchange'));
        } catch (err) { ui.showFormError(form, err.message); }
      });
    } catch (e) { ui.toast(e.message, 'error'); }
  });
  el.querySelector('#2fa-disable')?.addEventListener('click', () => {
    const m = ui.modal({
      title: 'Desativar 2 fatores',
      body: `<form id="2fa-off" class="form-grid">
        <div class="field"><label>Sua senha</label><input class="input" type="password" name="password" required></div>
        <div class="field"><label>Código do autenticador</label><input class="input" name="code" inputmode="numeric" maxlength="6" required></div>
      </form>`,
      footer: `<button class="btn btn-outline" data-close>Cancelar</button>
               <button class="btn btn-danger" id="2fa-off-btn">Desativar</button>`,
    });
    m.el.querySelector('#2fa-off-btn').addEventListener('click', async () => {
      const form = m.el.querySelector('#2fa-off');
      try {
        await api.post('/auth/2fa/disable', ui.readForm(form));
        m.close();
        ui.toast('2 fatores desativado.', 'success');
        store.user.totp_enabled = false;
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      } catch (err) { ui.showFormError(form, err.message); }
    });
  });

  // Sessões / dispositivos
  const box = el.querySelector('#sessions-box');
  try {
    const sessions = await api.get('/auth/sessions');
    box.innerHTML = sessions.map(s => `
      <div style="display:flex;gap:10px;align-items:center;padding:8px 0;border-bottom:1px dashed var(--border)">
        <div style="flex:1;min-width:0">
          <b style="color:var(--text)">${s.atual ? 'Este aparelho' : 'Sessão'}</b>
          <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${ui.esc(s.user_agent || '—')}</div>
          <div>${ui.esc(s.ip || '')} · desde ${ui.fmtDateTime(s.created_at)}</div>
        </div>
        ${s.atual ? '<span class="badge green">Atual</span>'
          : `<button class="btn btn-outline btn-sm" data-revoke="${s.id}">Encerrar</button>`}
      </div>`).join('')
      + (sessions.length > 1
        ? '<button class="btn btn-ghost btn-sm" id="revoke-others" style="margin-top:8px">Encerrar todas as outras sessões</button>' : '');
    box.querySelectorAll('[data-revoke]').forEach(btn => btn.addEventListener('click', async () => {
      await api.del(`/auth/sessions/${btn.dataset.revoke}`);
      ui.toast('Sessão encerrada.', 'success');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    }));
    box.querySelector('#revoke-others')?.addEventListener('click', async () => {
      const r = await api.post('/auth/sessions/revoke-others');
      ui.toast(`${r.encerradas} sessão(ões) encerrada(s).`, 'success');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
  } catch { box.textContent = 'Não foi possível carregar as sessões.'; }
}

function permLabel(p) {
  const map = {
    'clubs.manage': 'Clubes', 'players.manage': 'Jogadores', 'competitions.manage': 'Competições',
    'matches.manage': 'Partidas', 'sheets.fill': 'Súmulas', 'results.homologate': 'Homologação',
    'transfers.manage': 'Movimentações', 'audit.view': 'Auditoria', 'users.manage': 'Usuários',
  };
  return map[p] || p;
}
