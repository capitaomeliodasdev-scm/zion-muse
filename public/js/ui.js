// ============================================================
// APP CCAF — Biblioteca de UI (ícones, componentes, helpers)
// ============================================================

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- Ícones (SVG inline, stroke) ----------
const I = (paths, fill = false) => `<svg viewBox="0 0 24 24" fill="${fill ? 'currentColor' : 'none'}" stroke="${fill ? 'none' : 'currentColor'}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
export const icons = {
  download: I('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>'),
  dashboard: I('<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>'),
  shield: I('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>'),
  trophy: I('<path d="M8 21h8M12 17v4M7 4h10v4a5 5 0 0 1-10 0V4z"/><path d="M7 5H4v2a3 3 0 0 0 3 3M17 5h3v2a3 3 0 0 1-3 3"/>'),
  users: I('<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>'),
  user: I('<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>'),
  calendar: I('<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>'),
  file: I('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>'),
  chart: I('<path d="M3 3v18h18"/><rect x="7" y="12" width="3" height="6" rx=".8"/><rect x="12" y="8" width="3" height="10" rx=".8"/><rect x="17" y="5" width="3" height="13" rx=".8"/>'),
  mail: I('<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>'),
  inbox: I('<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>'),
  cog: I('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
  bell: I('<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>'),
  logout: I('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>'),
  key: I('<path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4"/>'),
  lock: I('<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'),
  plus: I('<path d="M12 5v14M5 12h14"/>'),
  check: I('<path d="M20 6 9 17l-5-5"/>'),
  x: I('<path d="M18 6 6 18M6 6l12 12"/>'),
  search: I('<circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>'),
  send: I('<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>'),
  paperclip: I('<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>'),
  ball: I('<circle cx="12" cy="12" r="10"/><path d="m12 8 3.5 2.5-1.3 4.1h-4.4L8.5 10.5 12 8z"/><path d="M12 2v6M2.5 9.5l6 1M4 19l4.5-4.4M20 19l-4.5-4.4M21.5 9.5l-6 1"/>'),
  card: I('<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M2 10h20"/>'),
  swap: I('<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>'),
  club: I('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M12 8v6M9 11h6"/>'),
  home: I('<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>'),
  history: I('<path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"/><path d="M12 7v5l4 2"/>'),
  doc: I('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>'),
  warn: I('<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3z"/><path d="M12 9v4M12 17h.01"/>'),
  eye: I('<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>'),
  refresh: I('<path d="M23 4v6h-6"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>'),
  filter: I('<path d="M22 3H2l8 9.46V19l4 2v-8.54z"/>'),
  install: I('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>'),
  arrowLeft: I('<path d="M19 12H5M12 19l-7-7 7-7"/>'),
  print: I('<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>'),
  clock: I('<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>'),
};

// ---------- Formatação ----------
export function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return '—';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
export function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return '—';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }) + ' · ' +
    d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}
export function fmtTimeAgo(iso) {
  if (!iso) return '';
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'agora';
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d`;
  return fmtDate(iso);
}

export const STATUS_LABEL = {
  ativo: 'Ativo', pendente: 'Pendente', bloqueado: 'Bloqueado', inativo: 'Inativo', suspenso: 'Suspenso',
  aprovada: 'Aprovada', aprovado: 'Aprovado', recusada: 'Recusada', recusado: 'Recusado',
  agendada: 'Agendada', realizada: 'Realizada', cancelada: 'Cancelada',
  preenchida: 'Preenchida', homologada: 'Homologada', resolvida: 'Resolvida',
  planejamento: 'Planejamento', inscricoes: 'Inscrições', andamento: 'Em andamento', encerrada: 'Encerrada',
  aberta: 'Aberta', fechada: 'Fechada',
};
export const STATUS_TONE = {
  ativo: 'green', aprovada: 'green', aprovado: 'green', homologada: 'green', resolvida: 'green', aberta: 'green',
  pendente: 'yellow', preenchida: 'yellow', planejamento: 'yellow', inscricoes: 'yellow',
  bloqueado: 'red', suspenso: 'red', recusada: 'red', recusado: 'red', cancelada: 'red',
  agendada: 'blue', realizada: 'navy', andamento: 'blue', encerrada: 'gray', inativo: 'gray', fechada: 'gray',
};
export const ROLE_LABEL = { admin: 'Administrador CCAF', auxiliar: 'Auxiliar CCAF', dirigente: 'Dirigente', jogador: 'Jogador' };
export const ROLE_TONE = { admin: 'red', auxiliar: 'yellow', dirigente: 'blue', jogador: 'green' };

export function badge(status, extra = '') {
  const label = STATUS_LABEL[status] || status;
  const tone = STATUS_TONE[status] || 'gray';
  return `<span class="badge ${tone} ${extra}">${esc(label)}</span>`;
}
export function roleBadge(role) {
  return `<span class="badge ${ROLE_TONE[role] || 'gray'}">${esc(ROLE_LABEL[role] || role)}</span>`;
}
export function testBadge(isTest) {
  return isTest ? '<span class="badge test" title="Registro demonstrativo">TESTE</span>' : '';
}

export function initials(name) {
  const p = String(name || '?').trim().split(/\s+/);
  return ((p[0]?.[0] || '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
}

export function crest(club, cls = '') {
  if (!club) return `<div class="crest-initials ${cls}">?</div>`;
  if (club.shield_url) return `<img class="crest ${cls}" src="${esc(club.shield_url)}" alt="${esc(club.name)}" loading="lazy">`;
  return `<div class="crest-initials ${cls}" title="${esc(club.name)}">${esc(club.abbreviation || initials(club.name))}</div>`;
}

export function clubCell(club, extra = '') {
  return `<div class="club-cell">${crest(club)}<div><div class="nm">${esc(club?.name || 'A definir')}</div><div class="ab">${esc(club?.abbreviation || '')} ${extra}</div></div></div>`;
}

// ---------- Componentes ----------
export function toast(message, type = '') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `${type === 'success' ? icons.check : type === 'error' ? icons.warn : icons.bell}<span>${esc(message)}</span>`;
  document.getElementById('toasts').appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; setTimeout(() => el.remove(), 300); }, 4200);
}

let modalCount = 0;
export function modal({ title, body, footer = '', large = false, onClose = null }) {
  const root = document.getElementById('modal-root');
  const id = `m${++modalCount}`;
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.id = id;
  wrap.innerHTML = `
    <div class="modal ${large ? 'lg' : ''}" role="dialog" aria-modal="true">
      <div class="modal-head"><h3>${title}</h3><div class="x" data-close>${icons.x}</div></div>
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
    </div>`;
  root.appendChild(wrap);
  const close = () => { wrap.remove(); if (onClose) onClose(); };
  wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', function escListener(e) {
    if (e.key === 'Escape') { close(); document.removeEventListener('keydown', escListener); }
  });
  return { el: wrap, close };
}

export function confirmDialog(message, { title = 'Confirmação', okLabel = 'Confirmar', danger = false } = {}) {
  return new Promise((resolve) => {
    const m = modal({
      title: esc(title),
      body: `<p style="font-size:14px">${message}</p>`,
      footer: `<button class="btn btn-outline" data-close>Cancelar</button>
               <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(okLabel)}</button>`,
    });
    m.el.querySelector('[data-ok]').addEventListener('click', () => { m.close(); resolve(true); });
    m.el.addEventListener('click', (e) => { if (e.target === m.el || e.target.closest('[data-close]')) resolve(false); });
  });
}

// Modal que exibe credencial temporária UMA vez
export function credentialModal(cred, titulo = 'Credencial temporária gerada') {
  modal({
    title: esc(titulo),
    body: `
      <p style="margin-bottom:16px;font-size:13.5px">Entregue esta credencial <b>diretamente ao responsável</b>. Ela não será exibida novamente. No primeiro acesso, o sistema exigirá a troca da senha.</p>
      <div class="cred-grid">
        <div class="cred-box"><div class="lbl">Identificador CCAF</div><div class="val">${esc(cred.identificador)}</div></div>
        <div class="cred-box"><div class="lbl">Usuário</div><div class="val">${esc(cred.usuario)}</div></div>
        <div class="cred-box"><div class="lbl">Senha temporária</div><div class="val">${esc(cred.senha)}</div></div>
      </div>
      <div class="warn-note">${icons.warn} A senha temporária expira em 7 dias. Não envie por e-mail ou WhatsApp — a entrega é presencial ou por canal oficial definido pela CCAF.</div>`,
    footer: `<button class="btn btn-primary" data-close>Entendido</button>`,
  });
}

export function emptyState(text, sub = '') {
  return `<div class="empty">${icons.inbox}<div class="t">${esc(text)}</div>${sub ? `<div>${esc(sub)}</div>` : ''}</div>`;
}
export function loadingEl() {
  return `<div class="loading"><div class="spinner"></div><span>Carregando…</span></div>`;
}

export function tabsRender(tabs, active) {
  return `<div class="tabs" data-tabs>${tabs.map(t => `
    <div class="tab ${t.id === active ? 'active' : ''}" data-tab="${t.id}">
      ${esc(t.label)}${t.count != null ? ` <span class="cnt ${t.warn ? 'warn' : ''}">${t.count}</span>` : ''}
    </div>`).join('')}</div>`;
}

export function bindTabs(container, onChange) {
  container.querySelectorAll('[data-tab]').forEach(el => {
    el.addEventListener('click', () => onChange(el.dataset.tab));
  });
}

export function readForm(form) {
  const out = {};
  new FormData(form).forEach((v, k) => { out[k] = v; });
  return out;
}

export function showFormError(form, message) {
  let box = form.querySelector('.form-error');
  if (!box) {
    box = document.createElement('div');
    box.className = 'form-error';
    form.prepend(box);
  }
  box.textContent = message;
  box.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// ---------- Tabelas esportivas (compartilhadas) ----------
export function standingsTable(rows, compact = false) {
  if (!rows?.length) return emptyState('Classificação indisponível', 'Resultados aparecem após homologação das súmulas.');
  const n = rows.length;
  const zone = (pos) => (n >= 6 && pos <= 4) ? 'zone-top' : (n >= 8 && pos > n - 4) ? 'zone-bottom' : '';
  return `<div class="table-wrap"><table class="tbl">
    <thead><tr>
      <th style="width:44px">#</th><th>Clube</th>
      ${compact ? '<th class="num">P</th><th class="num">J</th><th class="num">SG</th>' :
        '<th class="num">P</th><th class="num">J</th><th class="num">V</th><th class="num">E</th><th class="num">D</th><th class="num">GP</th><th class="num">GC</th><th class="num">SG</th><th class="num">Aprov.</th>'}
    </tr></thead>
    <tbody>${rows.map(r => `
      <tr class="${zone(r.posicao)}">
        <td><span class="pos ${r.posicao === 1 ? 'top1' : r.posicao === 2 ? 'top2' : ''}">${r.posicao}</span></td>
        <td>${clubCell(r.club, testBadge(r.club.is_test))}</td>
        <td class="num">${r.pts}</td><td class="num">${r.j}</td>
        ${compact ? `<td class="num">${r.sg > 0 ? '+' : ''}${r.sg}</td>` :
        `<td class="num">${r.v}</td><td class="num">${r.e}</td><td class="num">${r.d}</td>
         <td class="num">${r.gp}</td><td class="num">${r.gc}</td><td class="num">${r.sg > 0 ? '+' : ''}${r.sg}</td>
         <td class="num">${r.aproveitamento}%</td>`}
      </tr>`).join('')}</tbody>
  </table></div>
  ${n >= 6 ? `<div class="zone-legend">
    <span><i class="zone-dot top"></i> Zona de classificação (G4)</span>
    ${n >= 8 ? '<span><i class="zone-dot bottom"></i> Zona de rebaixamento (Z4)</span>' : ''}
  </div>` : ''}`;
}

export function scorersTable(rows) {
  if (!rows?.length) return emptyState('Sem gols registrados', 'A artilharia aparece após a homologação das súmulas.');
  return `<div class="table-wrap"><table class="tbl" style="min-width:520px">
    <thead><tr><th style="width:44px">#</th><th>Jogador</th><th>Clube</th><th class="num">Gols</th></tr></thead>
    <tbody>${rows.map((r, i) => `
      <tr>
        <td><span class="pos ${i === 0 ? 'top1' : ''}">${i + 1}</span></td>
        <td><b>${esc(r.full_name)}</b> <span style="color:var(--muted);font-size:11.5px">${esc(r.position || '')}</span></td>
        <td>${esc(r.club_name || '—')} <span style="color:var(--muted)">(${esc(r.club_abbreviation || '')})</span></td>
        <td class="num" style="font-size:15px">${r.gols}</td>
      </tr>`).join('')}</tbody>
  </table></div>`;
}

export const EVENT_LABEL = { gol: 'Gol', gol_contra: 'Gol contra', amarelo: 'Cartão amarelo', vermelho: 'Cartão vermelho', substituicao: 'Substituição' };
export const EVENT_EMOJI = { gol: '⚽', gol_contra: '⚽', amarelo: '🟨', vermelho: '🟥', substituicao: '🔁' };

export function matchRowHtml(m, opts = {}) {
  const score = m.home_score != null ? `${m.home_score} × ${m.away_score}` : '×';
  return `<tr class="rowclick" data-match="${m.id}">
    <td>${m.phase ? esc(m.phase) : m.round ? `${m.round}ª` : '—'}</td>
    <td>${clubCell(m.home)}</td>
    <td class="num" style="font-weight:800">${score}</td>
    <td>${clubCell(m.away)}</td>
    <td style="white-space:nowrap">${fmtDateTime(m.date_time)}</td>
    <td>${badge(m.status)}</td>
    <td>${badge(m.sheet_status)}</td>
    ${opts.showComp && m.competition ? `<td>${esc(m.competition.name)}</td>` : ''}
  </tr>`;
}

export function bindMatchRows(container) {
  container.querySelectorAll('[data-match]').forEach(tr => {
    tr.addEventListener('click', () => { location.hash = `#/partidas/${tr.dataset.match}`; });
  });
}
