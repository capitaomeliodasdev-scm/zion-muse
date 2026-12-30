// ============================================================
// APP CCAF — Aplicação (SPA com roteador por hash)
// ============================================================
import { api, setToken, getToken } from './api.js';
import { store, can, isStaff } from './store.js';
import * as ui from './ui.js';

import login from './views/login.js';
import changePassword from './views/changePassword.js';
import dashboard from './views/dashboard.js';
import clubs from './views/clubs.js';
import club from './views/club.js';
import players from './views/players.js';
import player from './views/player.js';
import competitions from './views/competitions.js';
import competition from './views/competition.js';
import matches from './views/matches.js';
import match from './views/match.js';
import messages from './views/messages.js';
import solicitacoes from './views/solicitacoes.js';
import movimentacoes from './views/movimentacoes.js';
import stats from './views/stats.js';
import administracao from './views/administracao.js';
import notifications from './views/notifications.js';
import profile from './views/profile.js';

const appEl = document.getElementById('app');

// ---------- Tema (claro/escuro) ----------
const ICON_MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
const ICON_SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('ccaf_theme', theme); } catch { /* ok */ }
  const btn = document.getElementById('theme-btn');
  if (btn) {
    btn.innerHTML = theme === 'dark' ? ICON_SUN : ICON_MOON;
    btn.title = theme === 'dark' ? 'Tema claro' : 'Tema escuro';
  }
}
applyTheme((() => { try { return localStorage.getItem('ccaf_theme') || 'light'; } catch { return 'light'; } })());

// ---------- Busca global (Ctrl+K) ----------
let searchCache = null;
const norm = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
async function loadSearchData() {
  if (searchCache) return searchCache;
  const role = store.user?.role;
  const jobs = [];
  const grab = async (path, map) => {
    try { const data = await api.get(path); return (Array.isArray(data) ? data : []).map(map); }
    catch { return []; } // sem permissão (403) ou erro: ignora a fonte
  };
  jobs.push(grab('/competitions', c => ({
    kind: 'Competição', icon: 'trophy', title: c.name,
    sub: [c.season, c.status].filter(Boolean).join(' · '), hash: `#/competicoes/${c.id}`,
  })));
  if (role !== 'jogador') {
    jobs.push(grab('/clubs', c => ({
      kind: 'Clube', icon: 'club', title: c.name,
      sub: [c.abbreviation, c.city, c.ccaf_id].filter(Boolean).join(' · '), hash: `#/clubes/${c.id}`,
    })));
    jobs.push(grab('/players', pl => ({
      kind: 'Jogador', icon: 'user', title: pl.full_name,
      sub: [pl.ccaf_id, pl.club_name, pl.position].filter(Boolean).join(' · '), hash: `#/jogadores/${pl.id}`,
    })));
  }
  searchCache = (await Promise.all(jobs)).flat();
  return searchCache;
}
function openSearch() {
  if (!store.user || document.getElementById('search-overlay')) return;
  const overlay = document.createElement('div');
  overlay.id = 'search-overlay';
  overlay.className = 'search-overlay';
  overlay.innerHTML = `
    <div class="search-box" role="dialog" aria-label="Busca global">
      <div class="search-input-wrap">${ui.icons.search}
        <input id="search-input" type="text" placeholder="Buscar clube, jogador ou competição…" autocomplete="off">
        <kbd>Esc</kbd>
      </div>
      <div class="search-results" id="search-results"><div class="search-empty">Carregando…</div></div>
      <div class="search-foot">↑↓ navegar · Enter abrir · Esc fechar</div>
    </div>`;
  document.body.appendChild(overlay);
  const input = overlay.querySelector('#search-input');
  const resultsEl = overlay.querySelector('#search-results');
  let items = [], active = 0;
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey, true); };
  const go = (item) => { if (item) { close(); location.hash = item.hash; } };
  function render() {
    if (!items.length) { resultsEl.innerHTML = '<div class="search-empty">Nada encontrado.</div>'; return; }
    resultsEl.innerHTML = items.map((it, i) => `
      <div class="search-item ${i === active ? 'active' : ''}" data-i="${i}">
        <span class="search-ico">${ui.icons[it.icon] || ui.icons.search}</span>
        <span class="search-main"><span class="search-title">${ui.esc(it.title)}</span>
        <span class="search-sub">${ui.esc(it.sub || '')}</span></span>
        <span class="search-kind">${it.kind}</span>
      </div>`).join('');
    resultsEl.querySelectorAll('.search-item').forEach(el => {
      el.addEventListener('click', () => go(items[+el.dataset.i]));
      el.addEventListener('mousemove', () => { active = +el.dataset.i; render(); });
    });
    resultsEl.querySelector('.search-item.active')?.scrollIntoView({ block: 'nearest' });
  }
  async function update() {
    const all = await loadSearchData();
    const q = norm(input.value.trim());
    items = (q ? all.filter(it => norm(it.title + ' ' + it.sub).includes(q)) : all).slice(0, 12);
    active = 0;
    render();
  }
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(active + 1, items.length - 1); render(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(active - 1, 0); render(); }
    else if (e.key === 'Enter') { e.preventDefault(); go(items[active]); }
  }
  document.addEventListener('keydown', onKey, true);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  input.addEventListener('input', update);
  input.focus();
  update();
}
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); }
});

const MENU = [
  { group: 'Principal' },
  { hash: '#/dashboard', label: 'Início', icon: 'dashboard', roles: ['admin', 'auxiliar', 'dirigente', 'jogador'] },
  { hash: '#/competicoes', label: 'Campeonatos', icon: 'trophy', roles: ['admin', 'auxiliar', 'dirigente', 'jogador'] },
  { hash: '#/partidas', label: 'Jogos', icon: 'calendar', roles: ['admin', 'auxiliar', 'dirigente', 'jogador'] },
  { hash: '#/partidas?sumulas=1', label: 'Súmulas', icon: 'file', roles: ['admin', 'auxiliar', 'dirigente', 'jogador'], view: 'sumulas' },
  { hash: '#/mensagens', label: 'Mensagens', icon: 'mail', roles: ['admin', 'auxiliar', 'dirigente', 'jogador'], badge: 'messages' },
  { group: 'Gestão' },
  { hash: '#/meu-clube', label: 'Meu Clube', icon: 'home', roles: ['dirigente', 'jogador'] },
  { hash: '#/clubes', label: 'Clubes', icon: 'club', roles: ['admin', 'auxiliar'] },
  { hash: '#/jogadores', label: 'Jogadores', icon: 'users', roles: ['admin', 'auxiliar', 'dirigente'] },
  { hash: '#/estatisticas', label: 'Estatísticas', icon: 'chart', roles: ['admin', 'auxiliar', 'dirigente'] },
  { hash: '#/solicitacoes', label: 'Solicitações', icon: 'doc', roles: ['dirigente'] },
  { hash: '#/movimentacoes', label: 'Movimentações', icon: 'swap', roles: ['admin', 'auxiliar', 'dirigente'] },
  { hash: '#/administracao', label: 'Administração', icon: 'cog', roles: ['admin', 'auxiliar'], perm: 'users.manage|audit.view|clubs.manage|players.manage|transfers.manage' },
  { group: 'Conta' },
  { hash: '#/perfil', label: 'Minha Conta', icon: 'user', roles: ['admin', 'auxiliar', 'dirigente', 'jogador'] },
];

const ROUTES = {
  '#/login': { view: login, public: true, title: 'Entrar' },
  '#/trocar-senha': { view: changePassword, title: 'Troca de senha' },
  '#/dashboard': { view: dashboard, title: 'Início' },
  '#/clubes': { view: clubs, title: 'Clubes' },
  '#/clubes/:id': { view: club, title: 'Clube' },
  '#/meu-clube': { view: club, title: 'Meu Clube', mine: true },
  '#/jogadores': { view: players, title: 'Jogadores' },
  '#/jogadores/:id': { view: player, title: 'Jogador' },
  '#/competicoes': { view: competitions, title: 'Campeonatos' },
  '#/competicoes/:id': { view: competition, title: 'Competição' },
  '#/partidas': { view: matches, title: 'Jogos' },
  '#/partidas/:id': { view: match, title: 'Partida' },
  '#/mensagens': { view: messages, title: 'Central de Mensagens' },
  '#/mensagens/:id': { view: messages, title: 'Conversa' },
  '#/solicitacoes': { view: solicitacoes, title: 'Minhas Solicitações' },
  '#/movimentacoes': { view: movimentacoes, title: 'Movimentações' },
  '#/estatisticas': { view: stats, title: 'Estatísticas' },
  '#/administracao': { view: administracao, title: 'Administração' },
  '#/notificacoes': { view: notifications, title: 'Notificações' },
  '#/perfil': { view: profile, title: 'Minha Conta' },
};

let shellBuilt = false;

function matchRoute(hash) {
  const path = hash.split('?')[0];
  if (ROUTES[path]) return { ...ROUTES[path], params: {} };
  const mParts = path.split('/').filter(Boolean);
  for (const [pattern, def] of Object.entries(ROUTES)) {
    const pParts = pattern.split('/').filter(Boolean);
    if (pParts.length !== mParts.length) continue;
    const params = {};
    let ok = true;
    for (let i = 0; i < pParts.length; i++) {
      if (pParts[i].startsWith(':')) params[pParts[i].slice(1)] = decodeURIComponent(mParts[i]);
      else if (pParts[i] !== mParts[i]) { ok = false; break; }
    }
    if (ok) return { ...def, params };
  }
  return null;
}

function buildShell() {
  const u = store.user;
  const visible = MENU.filter(m => {
    if (m.group) return true;
    if (!m.roles.includes(u.role)) return false;
    if (m.perm) {
      const perms = m.perm.split('|');
      if (!perms.some(p => can(p))) return false;
    }
    return true;
  });
  appEl.innerHTML = `
  <div class="shell">
    <div class="scrim" id="scrim"></div>
    <aside class="sidebar" id="sidebar">
      <div class="sidebar-brand">
        <div class="brand-badge"><img src="/assets/logo.png" alt="CCAF"></div>
        <div><div class="brand-name">APP CCAF</div><div class="brand-sub">Confederação</div></div>
      </div>
      <nav id="nav">${visible.map(m => m.group
        ? `<div class="nav-section">${m.group}</div>`
        : `
        <div class="nav-item" data-nav="${m.hash}" data-view="${m.view || ''}">
          ${ui.icons[m.icon] || ''}
          <span>${m.label}</span>
          ${m.badge === 'messages' ? '<span class="nav-badge yellow" id="nav-msg-badge" style="display:none">0</span>' : ''}
        </div>`).join('')}
      </nav>
      <div class="sidebar-foot">APP CCAF · v0.1.0<br>Gestão esportiva da Confederação CCAF</div>
    </aside>
    <div class="main">
      <header class="topbar">
        <button class="icon-btn menu-toggle" id="menu-toggle" aria-label="Menu">${ui.icons.dashboard}</button>
        <div>
          <div class="topbar-title"><span id="page-title">${ui.esc(ROUTES['#/dashboard'].title)}</span></div>
          <div class="topbar-sub" id="page-sub">${ui.esc(ui.ROLE_LABEL[u.role])}${u.club_name ? ' · ' + ui.esc(u.club_name) : ''}</div>
        </div>
        <div class="topbar-actions">
          <button class="icon-btn" id="search-btn" title="Buscar (Ctrl+K)">${ui.icons.search}</button>
          <button class="icon-btn" id="theme-btn" title="Tema escuro"></button>
          <button class="icon-btn" id="install-btn" style="display:none" title="Instalar aplicativo">${ui.icons.install}</button>
          <button class="icon-btn" id="notif-btn" title="Notificações">${ui.icons.bell}<span class="dot" id="notif-dot" style="display:none">0</span></button>
          <div class="user-chip" id="user-chip">
            <div class="avatar ${u.role === 'jogador' ? 'green' : u.role === 'dirigente' ? 'yellow' : ''}">${ui.esc(ui.initials(u.full_name))}</div>
            <div><div class="user-chip-name">${ui.esc(u.full_name.split(' ')[0])}</div><div class="user-chip-role">${ui.esc(u.ccaf_id)}</div></div>
          </div>
        </div>
      </header>
      <main class="content" id="view"></main>
    </div>
    <nav class="bottom-nav" id="bottom-nav">
      ${[
        { hash: '#/dashboard', label: 'Início', icon: 'dashboard' },
        { hash: '#/competicoes', label: 'Campeonatos', icon: 'trophy' },
        { hash: '#/partidas', label: 'Jogos', icon: 'calendar' },
        { hash: '#/mensagens', label: 'Mensagens', icon: 'mail', badge: true },
        { hash: '#/perfil', label: 'Conta', icon: 'user' },
      ].map(m => `
        <div class="bottom-item" data-nav="${m.hash}">
          ${ui.icons[m.icon] || ''}<span>${m.label}</span>
          ${m.badge ? '<span class="bottom-badge" id="bottom-msg-badge" style="display:none">0</span>' : ''}
        </div>`).join('')}
    </nav>
  </div>`;

  // Navegação
  document.querySelectorAll('[data-nav]').forEach(el => {
    el.addEventListener('click', () => {
      location.hash = el.dataset.nav;
      closeSidebar();
    });
  });

  applyTheme(document.documentElement.dataset.theme || 'light');
  document.getElementById('theme-btn').addEventListener('click', () => {
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  });
  document.getElementById('search-btn').addEventListener('click', openSearch);

  // Menu mobile
  const sidebar = document.getElementById('sidebar'), scrim = document.getElementById('scrim');
  document.getElementById('menu-toggle').addEventListener('click', () => {
    sidebar.classList.toggle('open');
    scrim.classList.toggle('show', sidebar.classList.contains('open'));
  });
  function closeSidebar() { sidebar.classList.remove('open'); scrim.classList.remove('show'); }
  scrim.addEventListener('click', closeSidebar);

  // Notificações
  document.getElementById('notif-btn').addEventListener('click', async (e) => {
    e.stopPropagation();
    toggleNotifDropdown();
  });

  // Menu do usuário
  document.getElementById('user-chip').addEventListener('click', (e) => {
    e.stopPropagation();
    closeDropdowns();
    const d = document.createElement('div');
    d.className = 'dropdown';
    d.id = 'user-dropdown';
    d.innerHTML = `
      <div class="dropdown-head">
        <div class="n">${ui.esc(store.user.full_name)}</div>
        <div class="r">${ui.esc(ui.ROLE_LABEL[store.user.role])} · ${ui.esc(store.user.ccaf_id)}</div>
      </div>
      <div class="dropdown-item" data-go="#/perfil">${ui.icons.user} Minha conta</div>
      <div class="dropdown-item" data-go="#/trocar-senha">${ui.icons.key} Trocar senha</div>
      <div class="dropdown-sep"></div>
      <div class="dropdown-item" data-logout>${ui.icons.logout} Sair</div>`;
    document.body.appendChild(d);
    d.querySelector('[data-go="#/perfil"]').addEventListener('click', () => { location.hash = '#/perfil'; d.remove(); });
    d.querySelector('[data-go="#/trocar-senha"]').addEventListener('click', () => { location.hash = '#/trocar-senha'; d.remove(); });
    d.querySelector('[data-logout]').addEventListener('click', () => { d.remove(); store.logout(); });
  });

  document.addEventListener('click', closeDropdowns);
  shellBuilt = true;
}

function closeDropdowns() {
  document.querySelectorAll('.dropdown').forEach(d => d.remove());
}

async function toggleNotifDropdown() {
  const existing = document.getElementById('notif-dropdown');
  closeDropdowns();
  if (existing) return;
  const d = document.createElement('div');
  d.className = 'dropdown';
  d.id = 'notif-dropdown';
  d.style.right = '90px';
  d.innerHTML = `<div class="notif-list">${ui.loadingEl()}</div>`;
  document.body.appendChild(d);
  try {
    const data = await api.get('/notifications?limit=12');
    d.innerHTML = `
      <div class="dropdown-head" style="display:flex;align-items:center">
        <div><div class="n">Notificações</div><div class="r">${data.unread} não lida(s)</div></div>
        <button class="btn btn-sm btn-accent" style="margin-left:auto" data-readall>Marcar lidas</button>
      </div>
      <div class="notif-list">
        ${data.notifications.length ? data.notifications.map(n => `
          <div class="notif-item ${n.read_at ? '' : 'unread'}" data-notif="${n.id}" data-link="${ui.esc(n.link || '')}">
            <div class="notif-ico ${n.type === 'mensagem' ? 'green' : n.type === 'solicitacao' || n.type === 'recuperacao' ? 'yellow' : 'navy'}" style="background:var(--navy-100);color:var(--navy-700)">
              ${ui.icons[n.type === 'mensagem' ? 'mail' : n.type === 'partida' ? 'ball' : n.type === 'conta' ? 'key' : 'doc'] || ui.icons.bell}
            </div>
            <div style="min-width:0">
              <div class="notif-title">${ui.esc(n.title)}</div>
              <div class="notif-body">${ui.esc(n.body || '')}</div>
              <div class="notif-time">${ui.fmtTimeAgo(n.created_at)}</div>
            </div>
          </div>`).join('') : ui.emptyState('Sem notificações')}
      </div>
      <div class="dropdown-item" data-goall style="justify-content:center;color:var(--navy-700)">Ver todas</div>`;
    d.querySelector('[data-readall]').addEventListener('click', async (e) => {
      e.stopPropagation();
      await api.post('/notifications/read-all');
      store.unreadNotifications = 0;
      store.emit();
      d.remove();
    });
    d.querySelectorAll('[data-notif]').forEach(item => {
      item.addEventListener('click', async (e) => {
        e.stopPropagation();
        await api.post(`/notifications/${item.dataset.notif}/read`);
        if (item.dataset.link) location.hash = item.dataset.link;
        d.remove();
      });
    });
    d.querySelector('[data-goall]').addEventListener('click', () => { location.hash = '#/notificacoes'; d.remove(); });
  } catch (e) {
    d.querySelector('.notif-list').innerHTML = ui.emptyState('Falha ao carregar', e.message);
  }
}

function updateBadges() {
  const msgBadge = document.getElementById('nav-msg-badge');
  if (msgBadge) {
    msgBadge.style.display = store.unreadMessages > 0 ? '' : 'none';
    msgBadge.textContent = store.unreadMessages > 99 ? '99+' : store.unreadMessages;
  }
  const bottomBadge = document.getElementById('bottom-msg-badge');
  if (bottomBadge) {
    bottomBadge.style.display = store.unreadMessages > 0 ? '' : 'none';
    bottomBadge.textContent = store.unreadMessages > 99 ? '99+' : store.unreadMessages;
  }
  const dot = document.getElementById('notif-dot');
  if (dot) {
    dot.style.display = store.unreadNotifications > 0 ? '' : 'none';
    dot.textContent = store.unreadNotifications > 99 ? '99+' : store.unreadNotifications;
  }
}

function setActiveNav(hash) {
  const base = '#' + hash.split('?')[0].split('/').slice(0, 2).join('/');
  document.querySelectorAll('[data-nav]').forEach(el => {
    const navHash = el.dataset.nav;
    el.classList.toggle('active', navHash === base || ('#' + hash.split('?')[0]) === navHash);
  });
}

let currentView = null;
async function route() {
  const hash = location.hash || '#/login';
  const routeDef = matchRoute(hash) || { view: dashboard, title: 'Painel', params: {} };

  // Guarda de autenticação
  if (!routeDef.public && !store.user) {
    location.hash = '#/login';
    return;
  }
  if (routeDef.public && store.user && getToken()) {
    location.hash = '#/dashboard';
    return;
  }

  // Troca de senha obrigatória
  if (store.user?.must_change_password && !hash.startsWith('#/trocar-senha') && !hash.startsWith('#/login')) {
    location.hash = '#/trocar-senha?obrigatoria=1';
    return;
  }

  if (!shellBuilt && !routeDef.public) buildShell();
  if (routeDef.public) { appEl.innerHTML = ''; shellBuilt = false; }

  const viewEl = routeDef.public ? appEl : document.getElementById('view');
  if (!routeDef.public) {
    document.getElementById('page-title').textContent = routeDef.title;
    setActiveNav(hash);
  }
  document.title = `${routeDef.title} · APP CCAF`;

  // Limpa views (destrói timers, se houver)
  if (currentView?.destroy) currentView.destroy();
  currentView = null;

  viewEl.innerHTML = ui.loadingEl();
  const query = Object.fromEntries(new URLSearchParams(hash.split('?')[1] || ''));
  try {
    const ctrl = await routeDef.view(viewEl, { params: routeDef.params, query, def: routeDef });
    currentView = ctrl || null;
  } catch (e) {
    console.error(e);
    viewEl.innerHTML = `<div class="card card-pad"><div class="form-error">${ui.esc(e.message || 'Erro ao carregar a página.')}</div>
      <div style="margin-top:14px"><a class="btn btn-outline" href="#/dashboard">Voltar ao painel</a></div></div>`;
  }
}

// ---------- Boot ----------
async function boot() {
  await store.loadMe();
  window.addEventListener('hashchange', route);
  route();

  // Badges periódicos
  if (store.user) {
    store.refreshBadges();
    setInterval(() => { if (store.user && !store.user.must_change_password) store.refreshBadges(); }, 60000);
  }
  store.onChange(updateBadges);

  // PWA
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    const btn = document.getElementById('install-btn');
    if (btn) btn.style.display = '';
  });
  document.addEventListener('click', async (e) => {
    if (e.target.closest('#install-btn') && deferredPrompt) {
      deferredPrompt.prompt();
      deferredPrompt = null;
      document.getElementById('install-btn').style.display = 'none';
    }
  });
}

boot();
