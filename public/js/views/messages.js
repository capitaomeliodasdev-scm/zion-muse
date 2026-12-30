// ============================================================
// APP CCAF — Central de Mensagens
// CCAF <-> dirigentes/jogadores; dirigente <-> próprio clube.
// Anexos: imagens e PDF. Sem dependência de WhatsApp/e-mail.
// ============================================================
import { api } from '../api.js';
import { store } from '../store.js';
import * as ui from '../ui.js';

export default async function (el, { params }) {
  const openWith = params.id ? +params.id : null;
  let conversations = await api.get('/messages/conversations');
  let partner = openWith ? (await api.get(`/messages/with/${openWith}`)).partner : null;

  el.innerHTML = `
  <div class="page-head">
    <div><div class="page-title">Central de Mensagens</div>
    <div class="page-sub">Comunicação interna do APP CCAF — sem WhatsApp, sem e-mail</div></div>
    <div class="page-actions">
      <button class="btn btn-accent" id="new-msg">${ui.icons.plus} Nova conversa</button>
    </div>
  </div>
  <div class="msg-layout">
    <div class="card conv-list">
      <div class="card-head" style="padding:12px 14px"><input class="input" id="conv-search" placeholder="Buscar conversa…"></div>
      <div class="conv-items" id="conv-items"></div>
    </div>
    <div class="card thread" id="thread">
      ${ui.emptyState('Selecione uma conversa', 'Ou inicie uma nova pelo botão "Nova conversa".')}
    </div>
  </div>`;

  const convItems = el.querySelector('#conv-items');
  const threadEl = el.querySelector('#thread');
  const searchEl = el.querySelector('#conv-search');

  function renderConvs(filter = '') {
    const f = filter.toLowerCase();
    const list = conversations.filter(c => !f || c.partner.full_name.toLowerCase().includes(f) || (c.partner.ccaf_id || '').toLowerCase().includes(f));
    convItems.innerHTML = list.length ? list.map(c => `
      <div class="conv-item ${partner && c.partner_id === partner.id ? 'active' : ''}" data-partner="${c.partner_id}">
        <div class="avatar ${c.partner.role === 'jogador' ? 'green' : c.partner.role === 'dirigente' ? 'yellow' : ''}">${ui.esc(ui.initials(c.partner.full_name))}</div>
        <div style="flex:1;min-width:0">
          <div style="display:flex;gap:8px;align-items:center">
            <b style="font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${ui.esc(c.partner.full_name)}</b>
            ${c.unread ? `<span class="nav-badge yellow">${c.unread}</span>` : ''}
          </div>
          <div class="conv-last">${c.last_message.mine ? 'Você: ' : ''}${ui.esc(c.last_message.body || c.last_message.attachment?.name || '—')}</div>
          <div style="font-size:10.5px;color:var(--muted)">${ui.fmtTimeAgo(c.last_message.sent_at)}</div>
        </div>
      </div>`).join('') : ui.emptyState('Nenhuma conversa');
    convItems.querySelectorAll('[data-partner]').forEach(item => {
      item.addEventListener('click', () => { location.hash = `#/mensagens/${item.dataset.partner}`; });
    });
  }

  searchEl.addEventListener('input', () => renderConvs(searchEl.value));
  renderConvs();

  // ---- Thread ----
  if (partner) {
    await openThread(partner.id);
  }

  async function openThread(partnerId) {
    const data = await api.get(`/messages/with/${partnerId}`);
    partner = data.partner;
    renderConvs();

    threadEl.innerHTML = `
      <div class="thread-head">
        <button class="icon-btn" id="back-btn" style="display:none">${ui.icons.arrowLeft}</button>
        <div class="avatar ${partner.role === 'jogador' ? 'green' : partner.role === 'dirigente' ? 'yellow' : ''}">${ui.esc(ui.initials(partner.full_name))}</div>
        <div style="flex:1;min-width:0">
          <b>${ui.esc(partner.full_name)}</b>
          <div style="font-size:11.5px;color:var(--muted)">${ui.esc(ui.ROLE_LABEL[partner.role])} · ${ui.esc(partner.ccaf_id)}</div>
        </div>
      </div>
      <div class="thread-msgs" id="msgs"></div>
      <div class="composer">
        <button class="icon-btn" id="attach-btn" title="Anexar imagem ou PDF (até 5 MB)">${ui.icons.paperclip}</button>
        <textarea id="msg-input" placeholder="Escreva uma mensagem… (Enter envia, Shift+Enter quebra linha)" rows="1"></textarea>
        <button class="btn btn-primary" id="send-btn" style="height:44px">${ui.icons.send}</button>
        <input type="file" id="file-input" accept="image/png,image/jpeg,application/pdf" style="display:none">
      </div>`;

    const msgsEl = threadEl.querySelector('#msgs');
    const input = threadEl.querySelector('#msg-input');
    const fileInput = threadEl.querySelector('#file-input');
    let attachment = null;

    function renderMsgs() {
      msgsEl.innerHTML = data.messages.map(msg => `
        <div class="bubble ${msg.mine ? 'mine' : 'theirs'}">
          ${msg.body ? `<div style="white-space:pre-wrap">${ui.esc(msg.body)}</div>` : ''}
          ${msg.attachment ? `<a class="b-att" href="#" data-download="${msg.id}" data-name="${ui.esc(msg.attachment.name)}" style="color:inherit">
            ${msg.attachment.mime.startsWith('image/') ? ui.icons.eye : ui.icons.doc} ${ui.esc(msg.attachment.name)}</a>` : ''}
          <div class="b-time">${ui.fmtDateTime(msg.sent_at)}${msg.mine ? (msg.read_at ? ' · lida' : ' · enviada') : ''}</div>
        </div>`).join('') || ui.emptyState('Nenhuma mensagem ainda. Diga olá!');
      msgsEl.scrollTop = msgsEl.scrollHeight;
      msgsEl.querySelectorAll('[data-download]').forEach(a => {
        a.addEventListener('click', async (e) => {
          e.preventDefault();
          try {
            const res = await fetch(api.uploadUrl(`/messages/attachments/${a.dataset.download}`), {
              headers: { Authorization: `Bearer ${localStorage.getItem('ccaf_token')}` },
            });
            if (!res.ok) throw new Error('Falha ao baixar anexo');
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = a.dataset.name;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
          } catch (err) { ui.toast(err.message, 'error'); }
        });
      });
    }
    renderMsgs();

    async function send() {
      const body = input.value.trim();
      if (!body && !attachment) return;
      const payload = { recipient_id: partner.id, body };
      if (attachment) payload.attachment = attachment;
      try {
        const msg = await api.post('/messages', payload);
        data.messages.push(msg);
        input.value = '';
        attachment = null;
        renderMsgs();
        updateConvList(msg);
        input.focus();
      } catch (err) { ui.toast(err.message, 'error'); }
    }

    function updateConvList(msg) {
      let conv = conversations.find(c => c.partner_id === partner.id);
      if (!conv) {
        conv = { partner_id: partner.id, partner, last_message: msg, unread: 0 };
        conversations.unshift(conv);
      } else {
        conv.last_message = msg;
      }
      renderConvs(searchEl.value);
    }

    threadEl.querySelector('#send-btn').addEventListener('click', send);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
    });
    threadEl.querySelector('#attach-btn').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async () => {
      const f = fileInput.files[0];
      if (!f) return;
      if (f.size > 5 * 1024 * 1024) { ui.toast('Anexo acima de 5 MB.', 'error'); fileInput.value = ''; return; }
      attachment = await api.fileToBase64(f);
      ui.toast(`Anexo pronto: ${f.name}`, 'success');
    });
  }

  // ---- Nova conversa ----
  el.querySelector('#new-msg').addEventListener('click', async () => {
    const contacts = await api.get('/messages/contacts');
    const groups = {
      admin: 'Administração CCAF',
      auxiliar: 'Auxiliares CCAF',
      dirigente: 'Dirigentes',
      jogador: 'Jogadores',
    };
    const m = ui.modal({
      title: 'Nova conversa',
      body: contacts.length ? `
        <input class="input" id="contact-search" placeholder="Buscar por nome…" style="width:100%;margin-bottom:12px">
        <div id="contact-list" style="max-height:380px;overflow-y:auto">
          ${Object.entries(groups).map(([role, label]) => {
            const list = contacts.filter(c => c.role === role);
            if (!list.length) return '';
            return `<div class="dropdown-sec">${label}</div>` + list.map(c => `
              <div class="notif-item" data-contact="${c.id}">
                <div class="avatar ${c.role === 'jogador' ? 'green' : c.role === 'dirigente' ? 'yellow' : ''}">${ui.esc(ui.initials(c.full_name))}</div>
                <div style="flex:1"><b>${ui.esc(c.full_name)}</b><div class="notif-body">${ui.esc(c.ccaf_id)}</div></div>
              </div>`).join('');
          }).join('')}
        </div>` : ui.emptyState('Nenhum contato disponível', 'As regras da CCAF definem com quem você pode conversar.'),
      footer: `<button class="btn btn-primary" data-close>Fechar</button>`,
    });
    const search = m.el.querySelector('#contact-search');
    if (search) search.addEventListener('input', () => {
      const f = search.value.toLowerCase();
      m.el.querySelectorAll('[data-contact]').forEach(item => {
        item.style.display = item.textContent.toLowerCase().includes(f) ? '' : 'none';
      });
    });
    m.el.querySelectorAll('[data-contact]').forEach(item => {
      item.addEventListener('click', () => { m.close(); location.hash = `#/mensagens/${item.dataset.contact}`; });
    });
  });
}
