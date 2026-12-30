'use strict';
// ============================================================
// APP CCAF — Administração do sistema
// Backup (manual + automático), saúde e relatórios CSV/Excel
// ============================================================
const fs = require('fs');
const path = require('path');
const config = require('../lib/env');
const { getDb } = require('../lib/db');
const { buildBackup } = require('../lib/backup');
const audit = require('../lib/audit');
const { HttpError } = require('../lib/http');

const startedAt = Date.now();

function dirSize(dir) {
  let total = 0;
  if (!fs.existsSync(dir)) return 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    total += e.isDirectory() ? dirSize(full) : fs.statSync(full).size;
  }
  return total;
}

function backupsDir() { return path.join(config.DATA_DIR, 'backups'); }

function runAutoBackup() {
  try {
    fs.mkdirSync(backupsDir(), { recursive: true });
    const today = new Date().toISOString().slice(0, 10);
    const file = path.join(backupsDir(), `backup-${today}.zip`);
    if (!fs.existsSync(file)) {
      fs.writeFileSync(file, buildBackup());
      console.log(`[backup] automático criado: ${file}`);
    }
    const files = fs.readdirSync(backupsDir()).filter(f => f.endsWith('.zip')).sort();
    while (files.length > 14) fs.unlinkSync(path.join(backupsDir(), files.shift()));
  } catch (e) {
    console.error('[backup] automático falhou:', e.message);
  }
}

function scheduleAutoBackup() {
  if (process.env.AUTO_BACKUP === 'false') return;
  setTimeout(runAutoBackup, 30_000);
  setInterval(runAutoBackup, 6 * 60 * 60 * 1000).unref?.();
}

function csv(rows) {
  const esc = (v) => {
    const s = String(v ?? '');
    return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return '\uFEFF' + rows.map(r => r.map(esc).join(';')).join('\r\n');
}

function register(app) {
  // Baixar backup completo (banco + uploads) — somente administrador
  app.get('/api/v1/admin/backup', { roles: ['admin'] }, (ctx) => {
    const zip = buildBackup();
    audit.log(ctx.user.id, 'sistema.backup', 'system', null, { bytes: zip.length }, ctx.ip);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    ctx.file(zip, 'application/zip', { filename: `backup-ccaf-${stamp}.zip` });
  });

  // Saúde do sistema
  app.get('/api/v1/admin/health', { roles: ['admin'] }, () => {
    const db = getDb();
    const count = (sql) => db.prepare(sql).get().c;
    const backups = fs.existsSync(backupsDir())
      ? fs.readdirSync(backupsDir()).filter(f => f.endsWith('.zip')).sort() : [];
    return {
      versao: config.APP_VERSION,
      no_ar_desde: new Date(startedAt).toISOString(),
      banco_bytes: fs.existsSync(config.DB_PATH) ? fs.statSync(config.DB_PATH).size : 0,
      uploads_bytes: dirSize(config.UPLOAD_DIR),
      usuarios: count('SELECT COUNT(*) c FROM users'),
      clubes: count('SELECT COUNT(*) c FROM clubs'),
      jogadores: count('SELECT COUNT(*) c FROM players'),
      partidas: count('SELECT COUNT(*) c FROM matches'),
      sessoes_ativas: count(`SELECT COUNT(*) c FROM sessions WHERE expires_at > '${new Date().toISOString()}'`),
      ultimo_backup_automatico: backups.length ? backups[backups.length - 1] : null,
      backups_guardados: backups.length,
    };
  });

  // Relatórios CSV (abre no Excel): jogadores, clubes, movimentações, classificação, artilharia
  app.get('/api/v1/admin/reports/:kind', { roles: ['admin', 'auxiliar'] }, (ctx) => {
    const db = getDb();
    const kind = ctx.params.kind.replace(/\.csv$/, '');
    let rows;
    if (kind === 'jogadores') {
      rows = [['ID CCAF', 'Nome', 'Clube', 'Posição', 'Camisa', 'Situação', 'Nascimento'],
        ...db.prepare(`SELECT p.ccaf_id, p.full_name, c.name club, p.position, p.shirt_number, p.status, p.birth_date
          FROM players p LEFT JOIN clubs c ON c.id = p.club_id ORDER BY p.full_name`).all()
          .map(r => [r.ccaf_id, r.full_name, r.club || 'Sem clube', r.position || '', r.shirt_number ?? '', r.status, r.birth_date || ''])];
    } else if (kind === 'clubes') {
      rows = [['ID CCAF', 'Nome', 'Nome oficial', 'Sigla', 'Cidade', 'UF', 'Fundação', 'Situação'],
        ...db.prepare('SELECT * FROM clubs ORDER BY name').all()
          .map(r => [r.ccaf_id, r.name, r.official_name || '', r.abbreviation || '', r.city || '', r.state || '', r.founded_year || '', r.status])];
    } else if (kind === 'movimentacoes') {
      rows = [['Data', 'Tipo', 'Jogador', 'Origem', 'Destino', 'Situação'],
        ...db.prepare(`SELECT tr.created_at, tr.movement_type, p.full_name, co.name origem, cd.name destino, tr.status
          FROM transfer_requests tr JOIN players p ON p.id = tr.player_id
          LEFT JOIN clubs co ON co.id = tr.origin_club_id LEFT JOIN clubs cd ON cd.id = tr.club_id
          ORDER BY tr.created_at DESC`).all()
          .map(r => [r.created_at, r.movement_type, r.full_name, r.origem || '', r.destino || '', r.status])];
    } else if (kind === 'classificacao' || kind === 'artilharia') {
      const compId = parseInt(ctx.query.competition_id, 10);
      const comp = compId ? db.prepare('SELECT * FROM competitions WHERE id = ?').get(compId) : null;
      if (!comp) throw new HttpError(400, 'competicao_necessaria', 'Informe competition_id.');
      if (kind === 'artilharia') {
        rows = [['Jogador', 'Clube', 'Gols'],
          ...db.prepare(`SELECT p.full_name, c.name club, COUNT(*) gols FROM match_events e
            JOIN matches m ON m.id = e.match_id JOIN players p ON p.id = e.player_id
            LEFT JOIN clubs c ON c.id = e.club_id
            WHERE m.competition_id = ? AND m.sheet_status = 'homologada' AND e.event_type = 'gol'
            GROUP BY p.id ORDER BY gols DESC, p.full_name`).all(comp.id)
            .map(r => [r.full_name, r.club || '', r.gols])];
      } else {
        const clubs = db.prepare(`SELECT c.* FROM competition_clubs cc JOIN clubs c ON c.id = cc.club_id
          WHERE cc.competition_id = ? AND cc.status = 'aprovado'`).all(comp.id);
        const matches = db.prepare(`SELECT * FROM matches WHERE competition_id = ?
          AND sheet_status = 'homologada' AND status = 'realizada' AND home_score IS NOT NULL`).all(comp.id);
        const table = new Map(clubs.map(c => [c.id, { nome: c.name, p: 0, j: 0, v: 0, e: 0, d: 0, gp: 0, gc: 0 }]));
        for (const m of matches) {
          const h = table.get(m.home_club_id), a = table.get(m.away_club_id);
          if (!h || !a) continue;
          h.j++; a.j++; h.gp += m.home_score; h.gc += m.away_score; a.gp += m.away_score; a.gc += m.home_score;
          if (m.home_score > m.away_score) { h.v++; h.p += 3; a.d++; }
          else if (m.away_score > m.home_score) { a.v++; a.p += 3; h.d++; }
          else { h.e++; a.e++; h.p++; a.p++; }
        }
        const sorted = [...table.values()].sort((x, y) => y.p - x.p || (y.gp - y.gc) - (x.gp - x.gc) || y.gp - x.gp);
        rows = [['Posição', 'Clube', 'P', 'J', 'V', 'E', 'D', 'GP', 'GC', 'SG'],
          ...sorted.map((r, i) => [i + 1, r.nome, r.p, r.j, r.v, r.e, r.d, r.gp, r.gc, r.gp - r.gc])];
      }
    } else {
      throw new HttpError(404, 'relatorio_invalido', 'Relatório não encontrado.');
    }
    audit.log(ctx.user.id, 'sistema.relatorio', 'system', null, { relatorio: kind }, ctx.ip);
    ctx.file(Buffer.from(csv(rows), 'utf8'), 'text/csv; charset=utf-8',
      { filename: `ccaf-${kind}.csv` });
  });
}

module.exports = { register, scheduleAutoBackup };
