// ============================================================
// APP CCAF — Detalhe da partida + Súmula online
// Preenchimento (autorizados) e homologação (administração).
// ============================================================
import { api } from '../api.js';
import { store, can, isStaff } from '../store.js';
import * as ui from '../ui.js';

const QUEUE_KEY = 'ccaf_sheet_queue';
function sheetQueue() { try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]'); } catch { return []; } }
function saveSheetQueue(q) { localStorage.setItem(QUEUE_KEY, JSON.stringify(q)); }
export async function syncSheetQueue() {
  const q = sheetQueue();
  if (!q.length || !navigator.onLine) return 0;
  const rest = [];
  let sent = 0;
  for (const item of q) {
    try { await api.post(`/matches/${item.match_id}/sheet`, item.payload); sent++; }
    catch (e) { if (e.code === 'sem_conexao') rest.push(item); }
  }
  saveSheetQueue(rest);
  if (sent) ui.toast(`${sent} súmula(s) offline sincronizada(s).`, 'success');
  return sent;
}
window.addEventListener('online', () => { syncSheetQueue(); });

export default async function (el, { params }) {
  syncSheetQueue();
  const m = await api.get(`/matches/${params.id}`);
  const queuedHere = sheetQueue().some(q => q.match_id === m.id);
  const staff = isStaff();
  const canFill = can('sheets.fill');
  const canHomologate = can('results.homologate');
  const canEditMatch = can('matches.manage');

  const eventIcon = (t) => `<span class="event-ico ${t}">${ui.EVENT_EMOJI[t] || '·'}</span>`;

  el.innerHTML = `
  <div class="page-head">
    <div><div class="page-title">Partida</div>
    <div class="page-sub">${ui.esc(m.competition?.name || '')} ${m.round ? '· ' + m.round + 'ª rodada' : ''} · ${ui.fmtDateTime(m.date_time)}</div></div>
    <div class="page-actions">
      <a class="btn btn-outline" href="#" id="pdf-btn">${ui.icons.print} Súmula PDF</a>
      ${canEditMatch && m.sheet_status !== 'homologada' ? `<button class="btn btn-outline" id="edit-match">${ui.icons.cog} Editar</button>` : ''}
      ${canFill && m.sheet_status !== 'homologada' ? `<button class="btn btn-accent" id="fill-sheet">${ui.icons.file} ${m.sheet_status === 'preenchida' ? 'Repreencher súmula' : 'Preencher súmula'}</button>` : ''}
      ${canHomologate && m.sheet_status === 'preenchida' ? `<button class="btn btn-success" id="homologate">${ui.icons.check} Homologar resultado</button>` : ''}
    </div>
  </div>

  ${queuedHere ? `<div class="warn-note" style="margin-bottom:14px">Há uma súmula desta partida salva <b>offline</b> neste aparelho, aguardando internet para sincronizar.</div>` : ''}
  <div class="card" style="margin-bottom:18px">
    <div class="scoreboard">
      <div class="score-team">
        ${ui.crest(m.home, 'crest-lg')}
        <div class="nm">${ui.esc(m.home?.name || '—')}</div>
        <div class="ab">${ui.esc(m.home?.abbreviation || '')} · Mandante</div>
      </div>
      <div class="score-value">
        <span>${m.home_score ?? '–'}</span><span class="x">×</span><span>${m.away_score ?? '–'}</span>
      </div>
      <div class="score-team">
        ${ui.crest(m.away, 'crest-lg')}
        <div class="nm">${ui.esc(m.away?.name || '—')}</div>
        <div class="ab">${ui.esc(m.away?.abbreviation || '')} · Visitante</div>
      </div>
    </div>
    <div style="display:flex;gap:24px;justify-content:center;padding:0 20px 18px;flex-wrap:wrap;font-size:13px;color:var(--muted)">
      <span>${ui.icons.clock} ${ui.fmtDateTime(m.date_time)}</span>
      <span>${ui.icons.home} ${ui.esc(m.venue || 'Local a definir')}</span>
      <span>${ui.badge(m.status)}</span>
      <span>${ui.badge(m.sheet_status)}</span>
    </div>
    ${(m.sheet_filled_by || m.homologated_by) ? `
    <div style="padding:0 20px 16px;text-align:center;font-size:12px;color:var(--muted)">
      ${m.sheet_filled_by ? `Súmula preenchida por <b>${ui.esc(m.sheet_filled_by.full_name)}</b> · ${ui.fmtDateTime(m.sheet_filled_at)}` : ''}
      ${m.homologated_by ? `<br>Homologada por <b>${ui.esc(m.homologated_by.full_name)}</b> · ${ui.fmtDateTime(m.homologated_at)}` : ''}
    </div>` : ''}
  </div>

  <div class="grid cols-2" style="align-items:start">
    <div class="card">
      <div class="card-head"><h3>${ui.icons.ball} Ocorrências (${m.events.length})</h3></div>
      <div class="card-pad" style="padding-top:6px">
        ${m.events.length ? m.events.map(ev => `
          <div class="event-row">
            <span class="event-min">${ev.minute != null ? ev.minute + "'" : '—'}</span>
            ${eventIcon(ev.event_type)}
            <div style="flex:1;min-width:0">
              <b>${ui.esc(ev.player_name || '—')}</b>
              <div style="font-size:12px;color:var(--muted)">${ui.esc(ev.club_name || '')} · ${ui.esc(ui.EVENT_LABEL[ev.event_type])}</div>
            </div>
          </div>`).join('') : ui.emptyState('Nenhuma ocorrência registrada')}
      </div>
    </div>
    <div class="card">
      <div class="card-head"><h3>${ui.icons.users} Escalações</h3></div>
      <div class="card-pad" style="padding-top:6px;display:grid;gap:14px">
        ${m.home && m.lineups.filter(l => l.club_id === m.home_club_id).length ? `
          <div><b style="color:var(--navy-800)">${ui.esc(m.home.name)}</b> — Titulares
            <div class="tagline" style="margin-top:6px">${m.lineups.filter(l => l.club_id === m.home_club_id && l.is_starter).map(l => `<span class="badge navy">${ui.esc(l.player_name)}</span>`).join('') || '<span class="badge gray">—</span>'}</div>
            Reservas
            <div class="tagline" style="margin-top:6px">${m.lineups.filter(l => l.club_id === m.home_club_id && !l.is_starter).map(l => `<span class="badge gray">${ui.esc(l.player_name)}</span>`).join('') || '<span class="badge gray">—</span>'}</div>
          </div>` : ''}
        ${m.away && m.lineups.filter(l => l.club_id === m.away_club_id).length ? `
          <div><b style="color:var(--navy-800)">${ui.esc(m.away.name)}</b> — Titulares
            <div class="tagline" style="margin-top:6px">${m.lineups.filter(l => l.club_id === m.away_club_id && l.is_starter).map(l => `<span class="badge navy">${ui.esc(l.player_name)}</span>`).join('') || '<span class="badge gray">—</span>'}</div>
            Reservas
            <div class="tagline" style="margin-top:6px">${m.lineups.filter(l => l.club_id === m.away_club_id && !l.is_starter).map(l => `<span class="badge gray">${ui.esc(l.player_name)}</span>`).join('') || '<span class="badge gray">—</span>'}</div>
          </div>` : ''}
        ${!m.lineups.length ? ui.emptyState('Escalações não registradas') : ''}
      </div>
    </div>
  </div>`;

  // PDF
  el.querySelector('#pdf-btn').addEventListener('click', (e) => {
    e.preventDefault();
    openPdf(`/matches/${m.id}/sheet.pdf`);
  });

  // Editar partida
  const editBtn = el.querySelector('#edit-match');
  if (editBtn) editBtn.addEventListener('click', () => {
    const mm = ui.modal({
      title: 'Editar partida',
      body: `<form id="em-form" class="form-grid cols-2">
        <div class="field"><label>Rodada</label><input class="input" type="number" name="round" value="${m.round ?? ''}"></div>
        <div class="field"><label>Data e hora</label><input class="input" type="datetime-local" name="date_time" value="${m.date_time ? m.date_time.slice(0, 16) : ''}"></div>
        <div class="field"><label>Local</label><input class="input" name="venue" value="${ui.esc(m.venue || '')}"></div>
        <div class="field"><label>Situação</label><select class="input" name="status">
          ${['agendada', 'realizada', 'cancelada'].map(s => `<option value="${s}" ${m.status === s ? 'selected' : ''}>${ui.STATUS_LABEL[s]}</option>`).join('')}
        </select></div>
      </form>`,
      footer: `<button class="btn btn-outline" data-close>Cancelar</button>
               <button class="btn btn-primary" id="save-em">${ui.icons.check} Salvar</button>`,
    });
    mm.el.querySelector('#save-em').addEventListener('click', async () => {
      const form = mm.el.querySelector('#em-form');
      try {
        await api.patch(`/matches/${m.id}`, ui.readForm(form));
        mm.close();
        ui.toast('Partida atualizada.', 'success');
        reload();
      } catch (err) { ui.showFormError(form, err.message); }
    });
  });

  // Homologar
  const homBtn = el.querySelector('#homologate');
  if (homBtn) homBtn.addEventListener('click', async () => {
    const ok = await ui.confirmDialog(
      `Homologar o resultado <b>${ui.esc(m.home?.name)} ${m.home_score} × ${m.away_score} ${ui.esc(m.away?.name)}</b>?<br><small>Após a homologação, o resultado alimenta classificação e estatísticas oficiais.</small>`,
      { title: 'Homologar resultado', okLabel: 'Homologar' });
    if (ok) {
      try {
        await api.post(`/matches/${m.id}/homologate`);
        ui.toast('Resultado homologado.', 'success');
        reload();
      } catch (err) { ui.toast(err.message, 'error'); }
    }
  });

  // Preencher súmula (formulário completo)
  const fillBtn = el.querySelector('#fill-sheet');
  if (fillBtn) fillBtn.addEventListener('click', async () => {
    // jogadores inscritos e aprovados dos dois clubes nesta competição
    let inscritos;
    const cacheKey = `ccaf_inscritos_${m.competition_id}`;
    try {
      inscritos = await api.get(`/competitions/${m.competition_id}/players`);
      localStorage.setItem(cacheKey, JSON.stringify(inscritos));
    } catch (e) {
      inscritos = JSON.parse(localStorage.getItem(cacheKey) || '[]');
      if (!inscritos.length) throw e;
      ui.toast('Offline: usando lista de inscritos salva neste aparelho.', 'success');
    }
    const homePlayers = inscritos.filter(p => p.club_id === m.home_club_id);
    const awayPlayers = inscritos.filter(p => p.club_id === m.away_club_id);

    const events = [...m.events];
    const lineups = m.lineups.map(l => ({ club_id: l.club_id, player_id: l.player_id, is_starter: l.is_starter, player_name: l.player_name }));

    const clubOptions = (list) => list.map(p => `<option value="${p.id}">${ui.esc(p.full_name)}${p.shirt_number ? ' #' + p.shirt_number : ''}</option>`).join('');

    const mm = ui.modal({
      title: `Súmula — ${ui.esc(m.home?.abbreviation)} × ${ui.esc(m.away?.abbreviation)}`,
      large: true,
      body: `<form id="sheet-form" class="form-grid">
        <div class="form-grid cols-2">
          <div class="field"><label>Placar — ${ui.esc(m.home?.abbreviation || 'Mandante')} *</label>
            <input class="input" type="number" name="home_score" min="0" max="99" value="${m.home_score ?? 0}" required></div>
          <div class="field"><label>Placar — ${ui.esc(m.away?.abbreviation || 'Visitante')} *</label>
            <input class="input" type="number" name="away_score" min="0" max="99" value="${m.away_score ?? 0}" required></div>
        </div>
        <div class="divider"></div>
        <b style="font-size:13px;color:var(--navy-800)">OCORRÊNCIAS</b>
        <div id="events-box"></div>
        <button type="button" class="btn btn-outline btn-sm" id="add-event">${ui.icons.plus} Adicionar ocorrência</button>
        <div class="divider"></div>
        <b style="font-size:13px;color:var(--navy-800)">ESCALAÇÕES</b>
        <div id="lineups-box" class="form-grid cols-2"></div>
        <div class="info-note">Ao salvar, a súmula fica <b>preenchida</b> e segue para homologação pela administração. O registro é auditado.</div>
      </form>`,
      footer: `<button class="btn btn-outline" data-close>Cancelar</button>
               <button class="btn btn-primary" id="save-sheet">${ui.icons.check} Salvar súmula</button>`,
    });

    const eventsBox = mm.el.querySelector('#events-box');
    const lineupsBox = mm.el.querySelector('#lineups-box');

    function renderEvents() {
      eventsBox.innerHTML = events.map((ev, i) => `
        <div class="form-grid cols-2" style="background:#F6F8FC;border:1px solid var(--border);border-radius:10px;padding:12px;margin:6px 0">
          <div class="field"><label>Clube</label>
            <select class="input" data-ev="club_id" data-i="${i}">
              <option value="${m.home_club_id}" ${ev.club_id === m.home_club_id ? 'selected' : ''}>${ui.esc(m.home?.name)}</option>
              <option value="${m.away_club_id}" ${ev.club_id === m.away_club_id ? 'selected' : ''}>${ui.esc(m.away?.name)}</option>
            </select></div>
          <div class="field"><label>Ocorrência</label>
            <select class="input" data-ev="event_type" data-i="${i}">
              ${Object.entries(ui.EVENT_LABEL).map(([k, v]) => `<option value="${k}" ${ev.event_type === k ? 'selected' : ''}>${v}</option>`).join('')}
            </select></div>
          <div class="field"><label>Jogador</label>
            <select class="input" data-ev="player_id" data-i="${i}">
              <option value="">—</option>
              ${(ev.club_id === m.home_club_id ? homePlayers : awayPlayers).map(p => `<option value="${p.id}" ${ev.player_id === p.id ? 'selected' : ''}>${ui.esc(p.full_name)}</option>`).join('')}
            </select></div>
          <div class="field" style="display:flex;gap:8px;align-items:end">
            <div style="flex:1"><label>Minuto</label><input class="input" type="number" min="1" max="130" value="${ev.minute ?? ''}" data-ev="minute" data-i="${i}"></div>
            <button type="button" class="btn btn-danger btn-sm" data-del-ev="${i}">${ui.icons.x}</button>
          </div>
        </div>`).join('') || '<span style="color:var(--muted);font-size:12.5px">Nenhuma ocorrência. Use o botão abaixo.</span>';

      eventsBox.querySelectorAll('[data-ev]').forEach(inp => {
        inp.addEventListener('change', () => {
          const i = +inp.dataset.i, key = inp.dataset.ev;
          events[i][key] = key === 'minute' ? (inp.value ? +inp.value : null) : inp.value;
          if (key === 'club_id') { events[i].player_id = null; renderEvents(); }
        });
      });
      eventsBox.querySelectorAll('[data-del-ev]').forEach(btn => {
        btn.addEventListener('click', () => { events.splice(+btn.dataset.delEv, 1); renderEvents(); });
      });
    }

    function renderLineups() {
      const renderClub = (club, list) => `
        <div style="border:1px solid var(--border);border-radius:12px;padding:12px">
          <b style="font-size:12.5px">${ui.esc(club?.name || '')}</b>
          ${list.map(p => {
            const isIn = lineups.some(l => l.player_id === p.id);
            const isStarter = lineups.find(l => l.player_id === p.id)?.is_starter;
            return `<label style="display:flex;gap:9px;align-items:center;padding:6px 0;border-bottom:1px dashed var(--border);font-size:13px">
              <input type="checkbox" data-lu-player="${p.id}" data-lu-club="${club?.id}" ${isIn ? 'checked' : ''} style="width:16px;height:16px">
              <span style="flex:1">${ui.esc(p.full_name)}</span>
              <select data-lu-starter="${p.id}" ${isIn ? '' : 'disabled'} style="border:1px solid var(--border);border-radius:7px;padding:3px 6px;font-size:11.5px">
                <option value="1" ${isStarter ? 'selected' : ''}>Titular</option>
                <option value="0" ${isIn && !isStarter ? 'selected' : ''}>Reserva</option>
              </select>
            </label>`;
          }).join('')}
        </div>`;
      lineupsBox.innerHTML = renderClub(m.home, homePlayers) + renderClub(m.away, awayPlayers);
      lineupsBox.querySelectorAll('[data-lu-player]').forEach(cb => {
        cb.addEventListener('change', () => {
          const pid = +cb.dataset.luPlayer, cid = +cb.dataset.luClub;
          if (cb.checked) lineups.push({ club_id: cid, player_id: pid, is_starter: 1 });
          else {
            const idx = lineups.findIndex(l => l.player_id === pid);
            if (idx >= 0) lineups.splice(idx, 1);
          }
          const sel = lineupsBox.querySelector(`[data-lu-starter="${pid}"]`);
          if (sel) sel.disabled = !cb.checked;
        });
      });
      lineupsBox.querySelectorAll('[data-lu-starter]').forEach(sel => {
        sel.addEventListener('change', () => {
          const pid = +sel.dataset.luStarter;
          const l = lineups.find(l => l.player_id === pid);
          if (l) l.is_starter = +sel.value;
        });
      });
    }

    renderEvents();
    renderLineups();

    mm.el.querySelector('#add-event').addEventListener('click', () => {
      events.push({ club_id: m.home_club_id, event_type: 'gol', player_id: null, minute: null });
      renderEvents();
    });

    mm.el.querySelector('#save-sheet').addEventListener('click', async () => {
      const form = mm.el.querySelector('#sheet-form');
      const data = ui.readForm(form);
      const payload = {
        home_score: +data.home_score,
        away_score: +data.away_score,
        events: events.filter(e => e.event_type === 'substituicao' || e.player_id),
        lineups: lineups.map(l => ({ club_id: l.club_id, player_id: l.player_id, is_starter: l.is_starter ? 1 : 0 })),
      };
      try {
        if (!navigator.onLine) throw Object.assign(new Error('offline'), { code: 'sem_conexao' });
        await api.post(`/matches/${m.id}/sheet`, payload);
        mm.close();
        ui.toast('Súmula salva. Aguardando homologação.', 'success');
        reload();
      } catch (err) {
        if (err.code === 'sem_conexao') {
          const q = sheetQueue().filter(x => x.match_id !== m.id);
          q.push({ match_id: m.id, payload, saved_at: new Date().toISOString() });
          saveSheetQueue(q);
          mm.close();
          ui.toast('Sem internet: súmula salva offline neste aparelho. Ela sincroniza sozinha quando o sinal voltar.', 'success');
          reload();
        } else ui.showFormError(form, err.message);
      }
    });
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

function reload() { window.dispatchEvent(new HashChangeEvent('hashchange')); }
