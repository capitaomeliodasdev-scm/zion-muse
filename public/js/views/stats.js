// ============================================================
// APP CCAF — Estatísticas (visão consolidada das competições)
// ============================================================
import { api } from '../api.js';
import { store, isStaff } from '../store.js';
import * as ui from '../ui.js';

export default async function (el, { query }) {
  const comps = await api.get('/competitions');
  const active = comps.filter(c => c.status === 'andamento' || c.status === 'inscricoes' || c.status === 'encerrada');
  const compId = query.comp || (active[0]?.id ?? comps[0]?.id);

  if (!compId) {
    el.innerHTML = `<div class="page-head"><div><div class="page-title">Estatísticas</div></div></div>` +
      ui.emptyState('Nenhuma competição disponível', 'As estatísticas aparecem quando houver competições com partidas homologadas.');
    return;
  }

  const [comp, standings, scorers, stats] = await Promise.all([
    api.get(`/competitions/${compId}`),
    api.get(`/competitions/${compId}/standings`),
    api.get(`/competitions/${compId}/scorers`),
    api.get(`/competitions/${compId}/stats`),
  ]);

  // Gráfico de barras simples em HTML/CSS (artilharia top 10)
  const maxGols = Math.max(1, ...scorers.slice(0, 10).map(s => s.gols));
  const topScorers = scorers.slice(0, 10).map((s, i) => `
    <div style="display:flex;align-items:center;gap:10px;padding:6px 0">
      <span class="pos ${i === 0 ? 'top1' : ''}" style="width:26px;flex:none">${i + 1}</span>
      <div style="flex:1;min-width:0">
        <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:3px">
          <b style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${ui.esc(s.full_name)}</b>
          <span style="color:var(--muted)">${ui.esc(s.club_abbreviation || '')}</span>
        </div>
        <div style="height:9px;background:var(--navy-100);border-radius:5px;overflow:hidden">
          <div style="height:100%;width:${(s.gols / maxGols) * 100}%;background:linear-gradient(90deg,var(--navy-800),var(--navy-600));border-radius:5px"></div>
        </div>
      </div>
      <b style="width:24px;text-align:right;color:var(--navy-800)">${s.gols}</b>
    </div>`).join('');

  // Cartões por clube (barras)
  const maxCards = Math.max(1, ...stats.cards_clubs.map(c => c.amarelos + c.vermelhos));
  const cardsBars = stats.cards_clubs.map(c => {
    const total = c.amarelos + c.vermelhos;
    return `
    <div style="display:flex;align-items:center;gap:10px;padding:6px 0">
      <span style="flex:1;font-size:12.5px;font-weight:700">${ui.esc(c.name)}</span>
      <div style="flex:1.2;height:16px;display:flex;background:var(--navy-100);border-radius:8px;overflow:hidden">
        <div style="width:${(c.amarelos / maxCards) * 100}%;background:var(--yellow)"></div>
        <div style="width:${(c.vermelhos / maxCards) * 100}%;background:var(--red)"></div>
      </div>
      <span style="width:70px;text-align:right;font-size:11.5px;color:var(--muted)">🟨 ${c.amarelos} · 🟥 ${c.vermelhos}</span>
    </div>`;
  }).join('');

  el.innerHTML = `
  <div class="page-head">
    <div><div class="page-title">Estatísticas</div>
    <div class="page-sub">Dados derivados exclusivamente de súmulas homologadas</div></div>
    <div class="page-actions">
      <select class="input" id="comp-sel" style="width:auto">
        ${comps.map(c => `<option value="${c.id}" ${String(compId) === String(c.id) ? 'selected' : ''}>${ui.esc(c.name)} ${ui.esc(c.season || '')}</option>`).join('')}
      </select>
    </div>
  </div>

  <div class="grid cols-4" style="margin-bottom:18px">
    <div class="stat"><div class="stat-ico navy">${ui.icons.calendar}</div><div><div class="stat-num">${stats.totals.partidas}</div><div class="stat-label">Partidas</div></div></div>
    <div class="stat"><div class="stat-ico green">${ui.icons.ball}</div><div><div class="stat-num">${stats.totals.gols}</div><div class="stat-label">Gols homologados</div></div></div>
    <div class="stat"><div class="stat-ico yellow">${ui.icons.clock}</div><div><div class="stat-num">${stats.totals.aguardando}</div><div class="stat-label">Aguardando homologação</div></div></div>
    <div class="stat"><div class="stat-ico red">${ui.icons.warn}</div><div><div class="stat-num">${stats.suspensos.length}</div><div class="stat-label">Suspensos</div></div></div>
  </div>

  <div class="card" style="margin-bottom:18px">
    <div class="card-head"><h3>${ui.icons.chart} Classificação — ${ui.esc(comp.name)}</h3></div>
    <div class="card-pad">${ui.standingsTable(standings)}</div>
  </div>

  <div class="grid cols-2">
    <div class="card">
      <div class="card-head"><h3>${ui.icons.ball} Artilharia — Top 10</h3></div>
      <div class="card-pad">${topScorers || ui.emptyState('Sem gols registrados')}</div>
    </div>
    <div style="display:grid;gap:18px">
      <div class="card">
        <div class="card-head"><h3>${ui.icons.card} Cartões por clube</h3></div>
        <div class="card-pad">${cardsBars || ui.emptyState('Sem cartões registrados')}</div>
      </div>
      <div class="card">
        <div class="card-head"><h3>${ui.icons.warn} Jogadores suspensos</h3></div>
        <div class="card-pad" style="padding-top:6px">
          ${stats.suspensos.length ? stats.suspensos.map(s => `
            <div class="notif-item" style="cursor:default">
              <div style="flex:1"><b>${ui.esc(s.full_name)}</b> <span style="color:var(--muted)">(${ui.esc(s.club_name || '')})</span></div>
              <span class="badge red">${ui.esc(s.motivo)}</span>
            </div>`).join('') : `<div class="empty" style="padding:18px">${ui.icons.check}<div class="t">Nenhum jogador suspenso</div></div>`}
        </div>
      </div>
    </div>
  </div>`;

  el.querySelector('#comp-sel').addEventListener('change', (e) => {
    location.hash = `#/estatisticas?comp=${e.target.value}`;
  });
}
