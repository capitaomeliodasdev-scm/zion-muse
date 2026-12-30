// ============================================================
// APP CCAF — Notificações (página completa)
// ============================================================
import { api } from '../api.js';
import { store } from '../store.js';
import * as ui from '../ui.js';

export default async function (el) {
  const data = await api.get('/notifications?limit=50');

  el.innerHTML = `
  <div class="page-head">
    <div><div class="page-title">Notificações</div>
    <div class="page-sub">${data.unread} não lida(s)</div></div>
    <div class="page-actions">
      <button class="btn btn-outline" id="read-all">${ui.icons.check} Marcar todas como lidas</button>
    </div>
  </div>
  <div class="card">
    <div class="card-pad" style="padding-top:8px">
      ${data.notifications.length ? data.notifications.map(n => `
        <div class="notif-item ${n.read_at ? '' : 'unread'}" data-notif="${n.id}" data-link="${ui.esc(n.link || '')}" style="cursor:${n.link ? 'pointer' : 'default'}">
          <div class="notif-ico" style="background:var(--navy-100);color:var(--navy-700)">
            ${ui.icons[n.type === 'mensagem' ? 'mail' : n.type === 'partida' ? 'ball' : n.type === 'conta' ? 'key' : n.type === 'clube' ? 'club' : 'doc'] || ui.icons.bell}
          </div>
          <div style="flex:1;min-width:0">
            <div class="notif-title">${ui.esc(n.title)}</div>
            <div class="notif-body">${ui.esc(n.body || '')}</div>
            <div class="notif-time">${ui.fmtDateTime(n.created_at)}</div>
          </div>
          ${n.read_at ? '' : '<span class="badge yellow">nova</span>'}
        </div>`).join('') : ui.emptyState('Sem notificações', 'Você será avisado sobre solicitações, partidas e mensagens.')}
    </div>
  </div>`;

  el.querySelectorAll('[data-notif]').forEach(item => {
    item.addEventListener('click', async () => {
      await api.post(`/notifications/${item.dataset.notif}/read`).catch(() => {});
      store.refreshBadges();
      if (item.dataset.link) location.hash = item.dataset.link;
      else item.classList.remove('unread');
    });
  });

  el.querySelector('#read-all').addEventListener('click', async () => {
    await api.post('/notifications/read-all');
    store.unreadNotifications = 0;
    store.emit();
    ui.toast('Notificações marcadas como lidas.', 'success');
    reload();
  });
}

function reload() { window.dispatchEvent(new HashChangeEvent('hashchange')); }
