// ============================================================
// APP CCAF — Minhas Solicitações (dirigente)
// Acompanha cadastros de jogadores, alterações oficiais e
// movimentações solicitadas pelo clube.
// ============================================================
import { api } from '../api.js';
import { store } from '../store.js';
import * as ui from '../ui.js';

const OFFICIAL_LABELS = {
  name: 'Nome de uso', official_name: 'Nome oficial', abbreviation: 'Sigla', cnpj: 'CNPJ',
  city: 'Cidade', state: 'Estado (UF)', founded_year: 'Ano de fundação', colors: 'Cores', modality: 'Modalidade',
};
const MOV_LABEL = { contratacao: 'Contratação', renovacao: 'Renovação', transferencia: 'Transferência', desligamento: 'Desligamento' };

export default async function (el, { query }) {
  const tab = query.tab || 'jogadores';
  const [playerReqs, changeReqs, transferReqs] = await Promise.all([
    api.get('/players/requests'),
    api.get('/change-requests'),
    api.get('/transfer-requests'),
  ]);

  const pend = (arr) => arr.filter(r => r.status === 'pendente').length;
  const tabs = [
    { id: 'jogadores', label: 'Cadastro de jogadores', count: playerReqs.length, warn: pend(playerReqs) },
    { id: 'oficiais', label: 'Alterações oficiais', count: changeReqs.length, warn: pend(changeReqs) },
    { id: 'movimentacoes', label: 'Movimentações', count: transferReqs.length, warn: pend(transferReqs) },
  ];

  el.innerHTML = `
  <div class="page-head">
    <div><div class="page-title">Minhas Solicitações</div>
    <div class="page-sub">Acompanhe o que o seu clube solicitou à CCAF</div></div>
    <div class="page-actions">
      <a class="btn btn-outline" href="#/jogadores">${ui.icons.plus} Solicitar jogador</a>
      <a class="btn btn-outline" href="#/meu-clube">${ui.icons.club} Alteração oficial</a>
      <a class="btn btn-outline" href="#/movimentacoes">${ui.icons.swap} Movimentação</a>
    </div>
  </div>
  ${ui.tabsRender(tabs, tab)}
  <div id="tab-body"></div>`;

  ui.bindTabs(el, (t) => {
    const p = new URLSearchParams(location.hash.split('?')[1] || '');
    p.set('tab', t);
    location.hash = `#/solicitacoes?` + p.toString();
  });

  const body = el.querySelector('#tab-body');

  if (tab === 'jogadores') {
    body.innerHTML = `<div class="card">
      <div class="table-wrap" style="border:none">
        ${playerReqs.length ? `<table class="tbl">
          <thead><tr><th>Jogador</th><th>Nascimento</th><th>Posição</th><th>Solicitado em</th><th>Situação</th><th>Resultado</th></tr></thead>
          <tbody>${playerReqs.map(r => `
            <tr>
              <td><b>${ui.esc(r.full_name)}</b></td>
              <td>${ui.fmtDate(r.birth_date)}</td>
              <td>${ui.esc(r.position || '—')}</td>
              <td>${ui.fmtDate(r.created_at)}</td>
              <td>${ui.badge(r.status)}</td>
              <td style="font-size:12.5px;color:var(--muted)">${ui.esc(r.decision_note || (r.status === 'aprovada' ? 'Aprovado e cadastrado pela CCAF' : r.status === 'pendente' ? 'Em análise' : '—'))}
                ${r.ccaf_id ? `<br><b style="font-family:monospace;color:var(--navy-800)">${ui.esc(r.ccaf_id)}</b>` : ''}</td>
            </tr>`).join('')}</tbody>
        </table>` : ui.emptyState('Nenhuma solicitação de jogador', 'Solicite pelo menu Jogadores.')}
      </div></div>`;
  }

  else if (tab === 'oficiais') {
    body.innerHTML = `<div class="card">
      <div class="table-wrap" style="border:none">
        ${changeReqs.length ? `<table class="tbl">
          <thead><tr><th>Campo</th><th>Valor atual</th><th>Valor solicitado</th><th>Solicitado em</th><th>Situação</th><th>Resposta CCAF</th></tr></thead>
          <tbody>${changeReqs.map(r => `
            <tr>
              <td><b>${ui.esc(r.field_label || OFFICIAL_LABELS[r.field_name] || r.field_name)}</b></td>
              <td>${ui.esc(r.current_value || '—')}</td>
              <td><b style="color:var(--navy-800)">${ui.esc(r.proposed_value)}</b></td>
              <td>${ui.fmtDate(r.created_at)}</td>
              <td>${ui.badge(r.status)}</td>
              <td style="font-size:12.5px;color:var(--muted)">${ui.esc(r.decision_note || '—')}</td>
            </tr>`).join('')}</tbody>
        </table>` : ui.emptyState('Nenhuma alteração solicitada', 'Solicite alterações de dados oficiais na página Meu Clube.')}
      </div></div>`;
  }

  else if (tab === 'movimentacoes') {
    body.innerHTML = `<div class="card">
      <div class="table-wrap" style="border:none">
        ${transferReqs.length ? `<table class="tbl">
          <thead><tr><th>Tipo</th><th>Jogador</th><th>Origem</th><th>Solicitado em</th><th>Situação</th><th>Resposta CCAF</th></tr></thead>
          <tbody>${transferReqs.map(r => `
            <tr>
              <td><b>${ui.esc(MOV_LABEL[r.movement_type] || r.movement_type)}</b></td>
              <td>${ui.esc(r.player_name || '—')}</td>
              <td>${ui.esc(r.origin_club_name || 'Livre')}</td>
              <td>${ui.fmtDate(r.created_at)}</td>
              <td>${ui.badge(r.status)}</td>
              <td style="font-size:12.5px;color:var(--muted)">${ui.esc(r.decision_note || '—')}</td>
            </tr>`).join('')}</tbody>
        </table>` : ui.emptyState('Nenhuma movimentação solicitada', 'Solicite movimentações durante as janelas abertas.')}
      </div></div>`;
  }
}
