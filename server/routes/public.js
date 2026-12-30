'use strict';
// ============================================================
// APP CCAF — Páginas públicas (SEO) + confronto direto
// - GET /publico                       lista de competições ativas
// - GET /publico/competicoes/:id       classificação/artilharia/jogos
// - GET /publico/verificar/:ccafId     verificação de carteirinha
// - GET /api/v1/clubs/:a/vs/:b         confronto direto (autenticado)
//
// As páginas /publico são HTML renderizado no servidor, sem login,
// com title/meta/OG próprios para buscadores e compartilhamento.
// Nenhum dado pessoal é exposto: verificação mostra apenas nome,
// clube e situação (ativo/inativo).
// ============================================================
const { getDb } = require('../lib/db');
const { HttpError } = require('../lib/http');
const { mapClubPublic } = require('../lib/maps');

// ---------- Utilidades ----------
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
function fmtDateTime(iso) {
  if (!iso) return 'Data a definir';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return esc(iso);
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${dd} de ${MESES[d.getMonth()]} de ${d.getFullYear()} · ${hh}:${mm}`;
}

function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso + (String(iso).length === 10 ? 'T12:00:00' : ''));
  if (Number.isNaN(d.getTime())) return esc(iso);
  return `${String(d.getDate()).padStart(2, '0')} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`;
}

const COMP_STATUS = {
  planejamento: 'Em planejamento', inscricoes: 'Inscrições abertas',
  andamento: 'Em andamento', encerrada: 'Encerrada',
};

// ---------- CSS inline (identidade CCAF, visual premium) ----------
const CSS = `
:root{--navy-950:#050E21;--navy-900:#081733;--navy-800:#0A1E3C;--navy-700:#102A54;
--yellow:#FFB81C;--green:#00A651;--red:#D64545;--bg:#EEF2F8;--card:#fff;--text:#1B2A41;
--muted:#64748B;--border:#E3EAF3;--radius:16px;
--shadow:0 1px 2px rgba(8,23,51,.05),0 10px 30px -12px rgba(8,23,51,.14)}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Inter,'Segoe UI',-apple-system,BlinkMacSystemFont,Roboto,Arial,sans-serif;
background:radial-gradient(900px 420px at 85% -120px,rgba(255,184,28,.12),transparent 60%),
radial-gradient(800px 500px at -10% 0%,rgba(0,166,81,.08),transparent 55%),var(--bg);
color:var(--text);font-size:14.5px;line-height:1.5;-webkit-font-smoothing:antialiased}
a{color:var(--navy-700);text-decoration:none}
.hero{background:radial-gradient(560px 320px at 12% 0%,rgba(0,166,81,.25),transparent 60%),
radial-gradient(640px 420px at 92% 110%,rgba(255,184,28,.22),transparent 60%),
linear-gradient(155deg,#0C2650,#050E21 78%);color:#fff;padding:44px 20px 38px}
.wrap{max-width:1020px;margin:0 auto;padding:0 18px}
.brand{display:flex;align-items:center;gap:12px;margin-bottom:26px}
.brand img{width:44px;height:44px;object-fit:contain;background:#fff;border-radius:12px;padding:5px}
.brand b{font-size:16px;letter-spacing:.02em;display:block;line-height:1.15}
.brand span{font-size:10.5px;color:var(--yellow);text-transform:uppercase;letter-spacing:.14em;font-weight:700}
.hero h1{font-size:clamp(26px,4.5vw,38px);font-weight:800;letter-spacing:-.02em;line-height:1.12}
.hero p{color:#C7D3E8;margin-top:10px;max-width:640px}
.hero .meta{margin-top:16px;display:flex;gap:8px;flex-wrap:wrap}
.pill{display:inline-flex;align-items:center;gap:6px;padding:4px 12px;border-radius:999px;
font-size:12px;font-weight:700;background:rgba(255,255,255,.1);color:#E6EDF8;border:1px solid rgba(255,255,255,.16)}
.pill.yellow{background:rgba(255,184,28,.18);color:#FFD27A;border-color:rgba(255,184,28,.35)}
main{padding:28px 0 56px}
.grid{display:grid;gap:16px}
.grid.cols-2{grid-template-columns:repeat(2,1fr)}
@media(max-width:820px){.grid.cols-2{grid-template-columns:1fr}}
.card{background:var(--card);border:1px solid var(--border);border-radius:var(--radius);box-shadow:var(--shadow);overflow:hidden}
.card-head{padding:15px 19px;border-bottom:1px solid var(--border);display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.card-head h2{font-size:15px;font-weight:800;color:var(--navy-800);letter-spacing:-.01em}
.card-pad{padding:19px}
.comp-card{display:block;padding:20px;transition:transform .18s,box-shadow .18s}
.comp-card:hover{transform:translateY(-3px);box-shadow:0 24px 50px -18px rgba(8,23,51,.3)}
.comp-card h2{font-size:18px;font-weight:800;color:var(--navy-800);letter-spacing:-.015em}
.comp-card .sub{color:var(--muted);font-size:13px;margin-top:4px}
.comp-card .foot{margin-top:14px;display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.tag{display:inline-flex;padding:3px 10px;border-radius:999px;font-size:11.5px;font-weight:700;background:#E8F0FE;color:#1D4FA1}
.tag.green{background:#E2F6EC;color:#00753A}.tag.yellow{background:#FFF3D6;color:#9A6B00}.tag.gray{background:#EDF1F7;color:var(--muted)}
.table-wrap{overflow-x:auto}
table{width:100%;border-collapse:collapse;min-width:560px}
thead th{background:#0D2650;color:#fff;text-align:left;font-size:10.5px;text-transform:uppercase;
letter-spacing:.08em;padding:10px 13px;font-weight:700;white-space:nowrap}
tbody td{padding:10px 13px;border-bottom:1px solid var(--border);vertical-align:middle;white-space:nowrap}
tbody tr:nth-child(even){background:#F8FAFD}
tbody tr:hover{background:#EEF4FF}
.num{text-align:center;font-variant-numeric:tabular-nums}
.pos{display:inline-flex;width:24px;height:24px;border-radius:8px;background:#E4EAF5;color:var(--navy-800);
font-weight:800;align-items:center;justify-content:center;font-size:11.5px}
tr.zone-top td:first-child{box-shadow:inset 4px 0 0 var(--green)}
tr.zone-bottom td:first-child{box-shadow:inset 4px 0 0 var(--red)}
tr.zone-top .pos{background:#E2F6EC;color:#00753A}
tr.zone-bottom .pos{background:#FDE8E8;color:#A62B2B}
tr.top1 .pos{background:var(--green);color:#fff}
.club{display:flex;align-items:center;gap:9px;font-weight:650}
.crest{width:30px;height:30px;border-radius:9px;background:var(--navy-800);color:var(--yellow);
display:inline-flex;align-items:center;justify-content:center;font-size:10px;font-weight:800;flex:none;overflow:hidden}
.crest img{width:100%;height:100%;object-fit:contain;background:#fff}
.zone-legend{display:flex;gap:18px;flex-wrap:wrap;padding:12px 19px;font-size:11.5px;color:var(--muted);font-weight:600}
.zone-legend span{display:inline-flex;align-items:center;gap:7px}
.zone-dot{width:10px;height:10px;border-radius:3px;display:inline-block}
.zone-dot.top{background:var(--green)}.zone-dot.bottom{background:var(--red)}
.match{display:flex;align-items:center;gap:12px;padding:13px 19px;border-bottom:1px solid var(--border);flex-wrap:wrap}
.match:last-child{border-bottom:none}
.match .teams{font-weight:700;color:var(--navy-800)}
.match .when{margin-left:auto;color:var(--muted);font-size:12.5px;text-align:right}
.score{background:var(--navy-800);color:#fff;border-radius:9px;padding:3px 11px;font-weight:800;font-variant-numeric:tabular-nums}
.vs{color:var(--muted);font-weight:700;font-size:12px}
.empty{padding:26px 19px;color:var(--muted);text-align:center}
.scorer{display:flex;align-items:center;gap:12px;padding:11px 19px;border-bottom:1px solid var(--border)}
.scorer:last-child{border-bottom:none}
.scorer .gols{margin-left:auto;font-weight:800;color:var(--navy-800);font-size:16px}
.scorer .clube{color:var(--muted);font-size:12.5px}
.verify{max-width:520px;margin:0 auto;text-align:center;padding:34px 26px}
.verify .status{display:inline-flex;padding:6px 18px;border-radius:999px;font-weight:800;font-size:14px;margin:16px 0 6px}
.verify .status.ativo{background:#E2F6EC;color:#00753A}
.verify .status.inativo{background:#FDE8E8;color:#A62B2B}
.verify h2{font-size:24px;font-weight:800;color:var(--navy-800);letter-spacing:-.015em}
.verify .clube{color:var(--muted);font-size:15px;margin-top:4px}
.verify .id{font-family:ui-monospace,Consolas,monospace;color:var(--muted);font-size:13px;margin-top:14px}
.verify .checked{color:var(--muted);font-size:12px;margin-top:20px}
footer{padding:26px 18px 40px;text-align:center;color:var(--muted);font-size:12.5px}
footer a{font-weight:700}
.back{display:inline-block;margin-bottom:18px;font-weight:700;font-size:13px}
`;

function pageUrl(ctx, path) {
  const host = ctx.req.headers.host;
  if (!host) return path;
  const proto = String(ctx.req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  return `${proto}://${host}${path}`;
}

function layout(ctx, { title, description, path, hero, body }) {
  const url = pageUrl(ctx, path);
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="APP CCAF">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(pageUrl(ctx, '/assets/logo.png'))}">
<meta name="twitter:card" content="summary">
<meta name="theme-color" content="#0A1E3C">
<link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32.png">
<style>${CSS}</style>
</head>
<body>
<header class="hero"><div class="wrap">
  <div class="brand"><img src="/assets/logo.png" alt="CCAF">
    <div><b>APP CCAF</b><span>Confederação CCAF</span></div></div>
  ${hero}
</div></header>
<main><div class="wrap">${body}</div></main>
<footer>Gestão esportiva da Confederação CCAF · <a href="/publico">Competições</a> · <a href="/">Área do usuário</a></footer>
</body>
</html>`;
}

function sendHtml(ctx, status, html) {
  ctx.res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'public, max-age=60',
  });
  ctx.res.end(html);
}

function crestHtml(club) {
  if (club && club.shield_path) {
    return `<span class="crest"><img src="/api/v1/media/${esc(club.shield_path)}" alt=""></span>`;
  }
  return `<span class="crest">${esc((club && club.abbreviation) || '—')}</span>`;
}

// ---- Classificação (mesma lógica de server/routes/competitions.js:
// somente partidas homologadas; desempate: pontos, saldo, gols pró,
// vitórias, nome) ----
function computeStandings(competitionId) {
  const db = getDb();
  const clubs = db.prepare(`
    SELECT c.* FROM competition_clubs cc JOIN clubs c ON c.id = cc.club_id
    WHERE cc.competition_id = ? AND cc.status = 'aprovado' AND c.status = 'ativo'
    ORDER BY c.name COLLATE NOCASE`).all(competitionId);
  const matches = db.prepare(`
    SELECT * FROM matches WHERE competition_id = ? AND sheet_status = 'homologada' AND status = 'realizada'
      AND home_score IS NOT NULL`).all(competitionId);
  const table = new Map();
  for (const c of clubs) table.set(c.id, { club: c, j: 0, v: 0, e: 0, d: 0, gp: 0, gc: 0, sg: 0, pts: 0 });
  for (const m of matches) {
    const h = table.get(m.home_club_id), a = table.get(m.away_club_id);
    if (!h || !a) continue;
    h.j++; a.j++;
    h.gp += m.home_score; h.gc += m.away_score;
    a.gp += m.away_score; a.gc += m.home_score;
    if (m.home_score > m.away_score) { h.v++; h.pts += 3; a.d++; }
    else if (m.home_score < m.away_score) { a.v++; a.pts += 3; h.d++; }
    else { h.e++; a.e++; h.pts++; a.pts++; }
  }
  const rows = [...table.values()];
  for (const r of rows) { r.sg = r.gp - r.gc; r.aproveitamento = r.j ? Math.round(r.pts / (r.j * 3) * 100) : 0; }
  rows.sort((x, y) => y.pts - x.pts || y.sg - x.sg || y.gp - x.gp || y.v - x.v ||
    x.club.name.localeCompare(y.club.name, 'pt-BR'));
  rows.forEach((r, i) => { r.posicao = i + 1; });
  return rows;
}

function standingsHtml(rows) {
  if (!rows.length) return '<div class="empty">Classificação indisponível: nenhum clube aprovado ainda.</div>';
  const n = rows.length;
  const zone = (pos) => (n >= 6 && pos <= 4) ? 'zone-top' : (n >= 8 && pos > n - 4) ? 'zone-bottom' : '';
  const body = rows.map((r) => `
    <tr class="${zone(r.posicao)}${r.posicao === 1 ? ' top1' : ''}">
      <td><span class="pos">${r.posicao}</span></td>
      <td><span class="club">${crestHtml(r.club)}${esc(r.club.name)}</span></td>
      <td class="num"><b>${r.pts}</b></td><td class="num">${r.j}</td>
      <td class="num">${r.v}</td><td class="num">${r.e}</td><td class="num">${r.d}</td>
      <td class="num">${r.gp}</td><td class="num">${r.gc}</td>
      <td class="num">${r.sg > 0 ? '+' : ''}${r.sg}</td>
      <td class="num">${r.aproveitamento}%</td>
    </tr>`).join('');
  const legend = n >= 6 ? `<div class="zone-legend">
      <span><i class="zone-dot top"></i> Zona de classificação (G4)</span>
      ${n >= 8 ? '<span><i class="zone-dot bottom"></i> Zona de rebaixamento (Z4)</span>' : ''}
    </div>` : '';
  return `<div class="table-wrap"><table>
    <thead><tr><th>#</th><th>Clube</th><th class="num">P</th><th class="num">J</th>
    <th class="num">V</th><th class="num">E</th><th class="num">D</th><th class="num">GP</th>
    <th class="num">GC</th><th class="num">SG</th><th class="num">Aprov.</th></tr></thead>
    <tbody>${body}</tbody></table></div>${legend}`;
}

function matchRowHtml(m, { score = false } = {}) {
  const middle = score
    ? `<span class="score">${m.home_score} × ${m.away_score}</span>`
    : '<span class="vs">×</span>';
  const round = m.round ? `Rodada ${m.round} · ` : '';
  const venue = m.venue ? `<br>${esc(m.venue)}` : '';
  return `<div class="match">
    <span class="teams">${esc(m.home_name)} ${middle} ${esc(m.away_name)}</span>
    <span class="when">${round}${esc(fmtDateTime(m.date_time))}${venue}</span>
  </div>`;
}

const MATCH_SELECT = `
  SELECT m.*, hc.name AS home_name, hc.abbreviation AS home_abbr,
         ac.name AS away_name, ac.abbreviation AS away_abbr
  FROM matches m
  JOIN clubs hc ON hc.id = m.home_club_id
  JOIN clubs ac ON ac.id = m.away_club_id`;

function register(app) {
  // ---------- Lista pública de competições ativas ----------
  app.get('/publico', { auth: false }, (ctx) => {
    const db = getDb();
    const comps = db.prepare(`
      SELECT c.*,
        (SELECT COUNT(*) FROM competition_clubs cc
          WHERE cc.competition_id = c.id AND cc.status = 'aprovado') AS club_count
      FROM competitions c
      WHERE c.status IN ('inscricoes', 'andamento')
      ORDER BY CASE c.status WHEN 'andamento' THEN 0 ELSE 1 END, c.created_at DESC`).all();

    const cards = comps.length ? comps.map((c) => `
      <a class="card comp-card" href="/publico/competicoes/${c.id}">
        <h2>${esc(c.name)}</h2>
        <div class="sub">${esc(c.modality)}${c.season ? ' · Temporada ' + esc(c.season) : ''}</div>
        <div class="foot">
          <span class="tag ${c.status === 'andamento' ? 'green' : 'yellow'}">${esc(COMP_STATUS[c.status] || c.status)}</span>
          <span class="tag gray">${c.club_count} clube${c.club_count === 1 ? '' : 's'}</span>
          ${c.start_date ? `<span class="tag gray">Início: ${esc(fmtDate(c.start_date))}</span>` : ''}
        </div>
      </a>`).join('')
      : '<div class="card"><div class="empty">Nenhuma competição ativa no momento.</div></div>';

    sendHtml(ctx, 200, layout(ctx, {
      title: 'Competições CCAF — classificação, artilharia e jogos',
      description: 'Acompanhe as competições da Confederação CCAF: classificação atualizada, artilharia, próximas partidas e últimos resultados.',
      path: '/publico',
      hero: `<h1>Competições CCAF</h1>
        <p>Classificação, artilharia, próximas partidas e resultados oficiais, abertos para a torcida.</p>`,
      body: `<div class="grid cols-2">${cards}</div>`,
    }));
  });

  // ---------- Página pública da competição ----------
  app.get('/publico/competicoes/:id', { auth: false }, (ctx) => {
    const db = getDb();
    const id = parseInt(ctx.params.id, 10);
    const comp = Number.isInteger(id)
      ? db.prepare('SELECT * FROM competitions WHERE id = ?').get(id) : null;
    // Competição em planejamento ainda não é pública
    if (!comp || comp.status === 'planejamento') {
      sendHtml(ctx, 404, layout(ctx, {
        title: 'Competição não encontrada — CCAF',
        description: 'A competição procurada não existe ou ainda não foi publicada.',
        path: '/publico',
        hero: '<h1>Competição não encontrada</h1><p>Ela pode ainda não ter sido publicada.</p>',
        body: '<a class="back" href="/publico">← Ver competições ativas</a>',
      }));
      return;
    }

    const standings = computeStandings(comp.id);
    const leader = standings.length && standings[0].j > 0 ? standings[0] : null;

    const scorers = db.prepare(`
      SELECT p.full_name, c.name AS club_name, c.abbreviation, COUNT(*) AS gols
      FROM match_events e
      JOIN matches m ON m.id = e.match_id AND m.competition_id = ? AND m.sheet_status = 'homologada'
      JOIN players p ON p.id = e.player_id
      LEFT JOIN clubs c ON c.id = e.club_id
      WHERE e.event_type = 'gol'
      GROUP BY p.id ORDER BY gols DESC, p.full_name COLLATE NOCASE LIMIT 10`).all(comp.id);

    const proximas = db.prepare(`${MATCH_SELECT}
      WHERE m.competition_id = ? AND m.status = 'agendada'
      ORDER BY (m.date_time IS NULL), m.date_time ASC LIMIT 6`).all(comp.id);
    const ultimos = db.prepare(`${MATCH_SELECT}
      WHERE m.competition_id = ? AND m.status = 'realizada' AND m.sheet_status = 'homologada'
        AND m.home_score IS NOT NULL
      ORDER BY m.date_time DESC LIMIT 6`).all(comp.id);

    const scorersHtml = scorers.length ? scorers.map((s, i) => `
      <div class="scorer"><span class="pos">${i + 1}</span>
        <div><b>${esc(s.full_name)}</b><div class="clube">${esc(s.club_name || 'Sem clube')}</div></div>
        <span class="gols">${s.gols}</span></div>`).join('')
      : '<div class="empty">Sem gols registrados ainda.</div>';

    const description = `${comp.name}${comp.season ? ' ' + comp.season : ''}: classificação, artilharia, próximas partidas e resultados oficiais da Confederação CCAF.` +
      (leader ? ` Líder: ${leader.club.name}, com ${leader.pts} pontos.` : '');

    sendHtml(ctx, 200, layout(ctx, {
      title: `${comp.name}${comp.season ? ' ' + comp.season : ''} — classificação e jogos | CCAF`,
      description,
      path: `/publico/competicoes/${comp.id}`,
      hero: `<h1>${esc(comp.name)}</h1>
        <p>${esc(comp.modality)}${comp.season ? ' · Temporada ' + esc(comp.season) : ''}</p>
        <div class="meta">
          <span class="pill yellow">${esc(COMP_STATUS[comp.status] || comp.status)}</span>
          <span class="pill">${standings.length} clube${standings.length === 1 ? '' : 's'}</span>
          ${leader ? `<span class="pill">Líder: ${esc(leader.club.name)} · ${leader.pts} pts</span>` : ''}
        </div>`,
      body: `
        <a class="back" href="/publico">← Todas as competições</a>
        <div class="grid">
          <section class="card">
            <div class="card-head"><h2>Classificação</h2></div>
            ${standingsHtml(standings)}
          </section>
          <div class="grid cols-2">
            <section class="card">
              <div class="card-head"><h2>Artilharia</h2></div>
              ${scorersHtml}
            </section>
            <section class="card">
              <div class="card-head"><h2>Próximas partidas</h2></div>
              ${proximas.length ? proximas.map((m) => matchRowHtml(m)).join('')
                : '<div class="empty">Nenhuma partida agendada.</div>'}
            </section>
          </div>
          <section class="card">
            <div class="card-head"><h2>Últimos resultados</h2></div>
            ${ultimos.length ? ultimos.map((m) => matchRowHtml(m, { score: true })).join('')
              : '<div class="empty">Nenhum resultado homologado ainda.</div>'}
          </section>
        </div>`,
    }));
  });

  // ---------- Verificação pública de carteirinha ----------
  // Mostra somente nome, clube e situação. Nada de documento, foto
  // ou data de nascimento.
  app.get('/publico/verificar/:ccafId', { auth: false }, (ctx) => {
    const db = getDb();
    const ccafId = String(ctx.params.ccafId || '').trim().toUpperCase();
    const player = db.prepare(`
      SELECT p.full_name, p.ccaf_id, p.status, c.name AS club_name, c.status AS club_status
      FROM players p LEFT JOIN clubs c ON c.id = p.club_id
      WHERE p.ccaf_id = ?`).get(ccafId);

    if (!player) {
      sendHtml(ctx, 404, layout(ctx, {
        title: 'Carteirinha não encontrada — CCAF',
        description: 'Verificação de carteirinha de atleta da Confederação CCAF.',
        path: '/publico',
        hero: '<h1>Verificação de carteirinha</h1>',
        body: `<div class="card verify">
          <h2>Não encontrado</h2>
          <p class="clube">Nenhum atleta com o identificador <b>${esc(ccafId)}</b>.</p>
          <p class="checked">Verificado em ${esc(fmtDateTime(new Date().toISOString()))}</p>
        </div>`,
      }));
      return;
    }

    const ativo = player.status === 'ativo' && (!player.club_name || player.club_status === 'ativo');
    sendHtml(ctx, 200, layout(ctx, {
      title: `Verificação de carteirinha — ${player.full_name} | CCAF`,
      description: 'Verificação de carteirinha de atleta da Confederação CCAF.',
      path: `/publico/verificar/${encodeURIComponent(player.ccaf_id)}`,
      hero: '<h1>Verificação de carteirinha</h1><p>Confira a situação do atleta na mesa de jogo.</p>',
      body: `<div class="card verify">
        <h2>${esc(player.full_name)}</h2>
        <div class="clube">${esc(player.club_name || 'Sem clube (jogador livre)')}</div>
        <div><span class="status ${ativo ? 'ativo' : 'inativo'}">${ativo ? '✓ Ativo' : '✕ Inativo'}</span></div>
        <div class="id">${esc(player.ccaf_id)}</div>
        <p class="checked">Verificado em ${esc(fmtDateTime(new Date().toISOString()))}</p>
      </div>`,
    }));
  });

  // ---------- Confronto direto entre clubes (autenticado) ----------
  app.get('/api/v1/clubs/:a/vs/:b', (ctx) => {
    const db = getDb();
    const aId = parseInt(ctx.params.a, 10);
    const bId = parseInt(ctx.params.b, 10);
    if (!Number.isInteger(aId) || !Number.isInteger(bId) || aId === bId) {
      throw new HttpError(400, 'clubes_invalidos', 'Informe dois clubes diferentes.');
    }
    const clubA = db.prepare('SELECT * FROM clubs WHERE id = ?').get(aId);
    const clubB = db.prepare('SELECT * FROM clubs WHERE id = ?').get(bId);
    if (!clubA || !clubB) throw new HttpError(404, 'nao_encontrado', 'Clube não encontrado.');

    // Somente resultados oficiais (súmula homologada)
    const matches = db.prepare(`
      SELECT m.*, comp.name AS competition_name, comp.season AS competition_season,
             hc.name AS home_name, ac.name AS away_name
      FROM matches m
      JOIN competitions comp ON comp.id = m.competition_id
      JOIN clubs hc ON hc.id = m.home_club_id
      JOIN clubs ac ON ac.id = m.away_club_id
      WHERE m.status = 'realizada' AND m.sheet_status = 'homologada' AND m.home_score IS NOT NULL
        AND ((m.home_club_id = ? AND m.away_club_id = ?) OR (m.home_club_id = ? AND m.away_club_id = ?))
      ORDER BY m.date_time DESC`).all(aId, bId, bId, aId);

    const resumo = { jogos: matches.length, vitorias_a: 0, vitorias_b: 0, empates: 0, gols_a: 0, gols_b: 0 };
    for (const m of matches) {
      const golsA = m.home_club_id === aId ? m.home_score : m.away_score;
      const golsB = m.home_club_id === aId ? m.away_score : m.home_score;
      resumo.gols_a += golsA;
      resumo.gols_b += golsB;
      if (golsA > golsB) resumo.vitorias_a++;
      else if (golsB > golsA) resumo.vitorias_b++;
      else resumo.empates++;
    }

    return {
      clube_a: mapClubPublic(clubA),
      clube_b: mapClubPublic(clubB),
      ...resumo,
      ultimos_encontros: matches.slice(0, 10).map((m) => ({
        id: m.id,
        competition_id: m.competition_id,
        competition_name: m.competition_name,
        competition_season: m.competition_season,
        round: m.round ?? null,
        date_time: m.date_time || null,
        venue: m.venue || null,
        home_club_id: m.home_club_id, home_name: m.home_name, home_score: m.home_score,
        away_club_id: m.away_club_id, away_name: m.away_name, away_score: m.away_score,
      })),
    };
  });
}

module.exports = { register };
