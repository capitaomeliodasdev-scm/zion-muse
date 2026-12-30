'use strict';
// ============================================================
// APP CCAF — Geração de documentos PDF
// Ficha Institucional do Clube e Súmula de Partida.
// ============================================================
const fs = require('fs');
const path = require('path');
const { PDF, A4 } = require('./pdf');
const { decodePng, jpegSize } = require('./png');
const config = require('./env');
const { STATUS_LABEL, ROLE_LABEL } = require('./util');

const NAVY = '#0A1E3C';
const NAVY_LIGHT = '#102A54';
const YELLOW = '#FFB81C';
const GREEN = '#00A651';
const TEXT = '#1B2A41';
const MUTED = '#5B6B82';

function loadImage(relPath) {
  if (!relPath) return null;
  const file = path.join(config.UPLOAD_DIR, relPath);
  try {
    const buf = fs.readFileSync(file);
    if (relPath.endsWith('.jpg') || relPath.endsWith('.jpeg')) {
      const { width, height } = jpegSize(buf);
      return { jpeg: buf, width, height };
    }
    return { pngDecoded: decodePng(buf) };
  } catch {
    return null;
  }
}

function logoImage(bg = [10, 30, 60]) {
  try {
    const file = path.join(config.ROOT, 'public', 'assets', 'logo.png');
    return { pngDecoded: decodePng(fs.readFileSync(file)), bg };
  } catch {
    return null;
  }
}

const STATUS_COLORS = { ativo: GREEN, pendente: YELLOW, suspenso: '#D64545', inativo: '#8A94A6', bloqueado: '#D64545' };

function headerBar(pdf, title, subtitle) {
  pdf.rect(0, 0, A4.width, 108, { fill: true });
  // Faixa amarela/verde de identidade
  pdf.rect(0, 108, A4.width, 5, { fill: true });
  pdf.setFillColor(YELLOW); pdf.rect(0, 108, A4.width / 2, 5, { fill: true });
  pdf.setFillColor(GREEN); pdf.rect(A4.width / 2, 108, A4.width / 2, 5, { fill: true });
  // Logo em cartão branco (contraste garantido)
  pdf.setFillColor('#FFFFFF');
  pdf.roundRect(36, 22, 64, 64, 10, { fill: true });
  const logo = logoImage([255, 255, 255]);
  if (logo) pdf.image(logo, 42, 28, 52, 52);
  pdf.text(title, 118, 48, { size: 17, bold: true, color: '#FFFFFF' });
  pdf.text(subtitle, 118, 68, { size: 10, color: YELLOW });
}

function footer(pdf) {
  const y = A4.height - 46;
  pdf.line(36, y, A4.width - 36, y, '#D7DEE9', 1);
  const dt = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  pdf.text(`Documento gerado pelo APP CCAF em ${dt}`, 36, y + 18, { size: 8.5, color: MUTED });
  pdf.text('Uso institucional — Confederação CCAF', A4.width - 36, y + 18, { size: 8.5, color: MUTED, align: 'right' });
}

// ------------------------------------------------------------
// FICHA INSTITUCIONAL DO CLUBE
// ------------------------------------------------------------
function buildFichaClube(club) {
  const db = require('./db').getDb();
  const dirigente = db.prepare(`SELECT full_name, ccaf_id FROM users WHERE club_id = ? AND role = 'dirigente' AND status = 'ativo' ORDER BY id LIMIT 1`).get(club.id);
  const pdf = new PDF();
  headerBar(pdf, 'FICHA INSTITUCIONAL DE CLUBE', 'Confederação CCAF — Cadastro Oficial de Clubes');

  let y = 148;
  // Escudo
  const shield = loadImage(club.shield_path);
  if (shield) {
    pdf.image(shield, 44, y, 118, 118);
  } else {
    pdf.setFillColor(NAVY_LIGHT);
    pdf.circle(103, y + 59, 58, { fill: true });
    const initials = (club.abbreviation || 'CC').slice(0, 3);
    pdf.text(initials, 103, y + 59, { size: 26, bold: true, color: YELLOW, align: 'center' });
    pdf.text(club.name, 103, y + 82, { size: 9, color: '#FFFFFF', align: 'center' });
  }

  // Campos institucionais
  const label = (t, x, yy) => pdf.text(t, x, yy, { size: 8.5, bold: true, color: MUTED });
  const value = (t, x, yy, size = 13) => pdf.text(t ?? '—', x, yy, { size, color: TEXT });

  const colX = 200;
  label('NOME OFICIAL', colX, y + 4); value(club.official_name, colX, y + 22);
  label('SIGLA', colX, y + 46); value(club.abbreviation, colX, y + 62);
  label('CNPJ', colX + 90, y + 46); value(club.cnpj, colX + 90, y + 62);
  label('CIDADE / ESTADO', colX, y + 86); value(`${club.city || '—'}${club.state ? ' / ' + club.state : ''}`, colX, y + 102);
  label('MODALIDADE', colX + 200, y + 86); value(club.modality, colX + 200, y + 102);

  y += 150;
  pdf.line(44, y, A4.width - 44, y, '#E4E9F2', 1);
  y += 26;
  label('ANO DE FUNDAÇÃO', 44, y); value(club.founded_year ? String(club.founded_year) : '—', 44, y + 16);
  label('CORES', 190, y); value(club.colors || '—', 190, y + 16);
  label('DIRIGENTE RESPONSÁVEL', 360, y); value(dirigente ? dirigente.full_name : '—', 360, y + 16);
  if (dirigente) pdf.text(`Identificador CCAF: ${dirigente.ccaf_id}`, 360, y + 32, { size: 8.5, color: MUTED });

  // Situação cadastral (selo)
  y += 70;
  pdf.text('SITUAÇÃO CADASTRAL', 44, y, { size: 8.5, bold: true, color: MUTED });
  const stColor = STATUS_COLORS[club.status] || MUTED;
  const stLabel = (STATUS_LABEL[club.status] || club.status).toUpperCase();
  const w = pdf.measure(stLabel, 10, true) + 28;
  pdf.setFillColor(stColor);
  pdf.roundRect(44, y + 12, w, 26, 13, { fill: true });
  pdf.text(stLabel, 44 + w / 2, y + 20, { size: 10, bold: true, color: '#FFFFFF', align: 'center' });

  if (club.is_test) {
    pdf.text('REGISTRO DEMONSTRATIVO (TESTE)', 44 + w + 14, y + 20, { size: 9, bold: true, color: '#C0392B' });
  }

  // Bloco de identificação visual
  y += 70;
  pdf.setFillColor('#F4F7FC');
  pdf.roundRect(44, y, A4.width - 88, 120, 12, { fill: true });
  pdf.setFillColor(YELLOW); pdf.rect(44, y, 5, 120, { fill: true });
  pdf.text('IDENTIFICAÇÃO DA CCAF', 66, y + 22, { size: 9, bold: true, color: NAVY });
  pdf.text('Este documento atesta o cadastro do clube junto à Confederação CCAF. Alterações de dados oficiais',
    66, y + 44, { size: 9.5, color: TEXT });
  pdf.text('(nome, sigla, CNPJ e afins) são realizadas exclusivamente pela administração da CCAF, mediante solicitação aprovada.',
    66, y + 60, { size: 9.5, color: TEXT });
  pdf.text('Consulte a administração em caso de divergências cadastrais.', 66, y + 78, { size: 9.5, color: TEXT });

  footer(pdf);
  return pdf.build();
}

// ------------------------------------------------------------
// SÚMULA DE PARTIDA
// ------------------------------------------------------------
function buildSumula(match, { events, lineups, home, away, competition, filledBy, homologedBy }) {
  const pdf = new PDF();
  headerBar(pdf, 'SÚMULA DE PARTIDA', competition ? `${competition.name}${competition.season ? ' — ' + competition.season : ''}` : 'Confederação CCAF');

  let y = 148;
  // Placar
  pdf.text(home ? home.name : '—', 150, y + 10, { size: 14, bold: true, color: TEXT, align: 'center', maxWidth: 170 });
  const score = (match.home_score ?? '') + '  ×  ' + (match.away_score ?? '');
  pdf.text(String(score).trim() || '×', A4.width / 2, y + 6, { size: 30, bold: true, color: NAVY, align: 'center' });
  pdf.text(away ? away.name : '—', A4.width - 150, y + 10, { size: 14, bold: true, color: TEXT, align: 'center', maxWidth: 170 });

  y += 60;
  const dt = match.date_time ? new Date(match.date_time).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—';
  pdf.text(`Data: ${dt}`, A4.width / 2, y, { size: 10, color: TEXT, align: 'center' });
  pdf.text(`Local: ${match.venue || '—'}${match.round ? `  •  Rodada ${match.round}` : ''}`, A4.width / 2, y + 16, { size: 10, color: TEXT, align: 'center' });

  // Situação da súmula
  y += 40;
  const stLabel = { pendente: 'SÚMULA NÃO PREENCHIDA', preenchida: 'SÚMULA PREENCHIDA — AGUARDANDO HOMOLOGAÇÃO', homologada: 'RESULTADO HOMOLOGADO' }[match.sheet_status] || match.sheet_status;
  const stColor = { pendente: MUTED, preenchida: YELLOW, homologada: GREEN }[match.sheet_status] || MUTED;
  const w = pdf.measure(stLabel, 10, true) + 30;
  pdf.setFillColor(stColor);
  pdf.roundRect((A4.width - w) / 2, y, w, 26, 13, { fill: true });
  pdf.text(stLabel, A4.width / 2, y + 8, { size: 10, bold: true, color: '#FFFFFF', align: 'center' });
  y += 40;
  if (filledBy) pdf.text(`Preenchida por: ${filledBy}${match.sheet_filled_at ? ' — ' + new Date(match.sheet_filled_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : ''}`, A4.width / 2, y, { size: 9, color: MUTED, align: 'center' });
  if (homologedBy) pdf.text(`Homologada por: ${homologedBy}${match.homologated_at ? ' — ' + new Date(match.homologated_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : ''}`, A4.width / 2, y + 14, { size: 9, color: MUTED, align: 'center' });

  // Ocorrências
  y += 40;
  pdf.setFillColor(NAVY);
  pdf.roundRect(44, y, A4.width - 88, 28, 6, { fill: true });
  pdf.text('OCORRÊNCIAS DA PARTIDA', 60, y + 9, { size: 10.5, bold: true, color: '#FFFFFF' });
  y += 42;
  if (!events.length) {
    pdf.text('Nenhuma ocorrência registrada.', 44, y, { size: 10, color: MUTED });
    y += 20;
  } else {
    const EVENT_LABEL = { gol: 'Gol', gol_contra: 'Gol contra', amarelo: 'Cartão amarelo', vermelho: 'Cartão vermelho', substituicao: 'Substituição' };
    pdf.text('MIN', 50, y, { size: 9, bold: true, color: MUTED });
    pdf.text('CLUBE', 100, y, { size: 9, bold: true, color: MUTED });
    pdf.text('JOGADOR', 200, y, { size: 9, bold: true, color: MUTED });
    pdf.text('OCORRÊNCIA', 400, y, { size: 9, bold: true, color: MUTED });
    y += 8; pdf.line(44, y, A4.width - 44, y, '#E4E9F2', 1); y += 16;
    for (const ev of events) {
      pdf.text(ev.minute != null ? `${ev.minute}'` : '—', 50, y, { size: 10, color: TEXT });
      pdf.text(ev.club_name || '—', 100, y, { size: 10, color: TEXT, maxWidth: 90 });
      pdf.text(ev.player_name || '—', 200, y, { size: 10, color: TEXT, maxWidth: 190 });
      pdf.text(EVENT_LABEL[ev.event_type] || ev.event_type, 400, y, { size: 10, color: TEXT });
      y += 17;
      if (y > A4.height - 140) break;
    }
  }

  // Escalações
  if (lineups && lineups.length) {
    y = Math.max(y + 20, A4.height - 210);
    pdf.setFillColor(NAVY);
    pdf.roundRect(44, y, A4.width - 88, 28, 6, { fill: true });
    pdf.text('ESCALAÇÕES', 60, y + 9, { size: 10.5, bold: true, color: '#FFFFFF' });
    y += 42;
    const colW = (A4.width - 88) / 2;
    for (const [ci, club] of [home, away].entries()) {
      if (!club) continue;
      const list = lineups.filter(l => l.club_id === club.id);
      if (!list.length) continue;
      const x = 44 + ci * colW;
      pdf.text(club.name, x, y, { size: 10, bold: true, color: NAVY, maxWidth: colW - 20 });
      let yy = y + 16;
      const tit = list.filter(l => l.is_starter), res = list.filter(l => !l.is_starter);
      if (tit.length) {
        pdf.text('Titulares:', x, yy, { size: 8.5, bold: true, color: GREEN }); yy += 13;
        for (const l of tit.slice(0, 11)) { pdf.text(`${l.player_name}`, x, yy, { size: 9, color: TEXT, maxWidth: colW - 24 }); yy += 12; }
      }
      if (res.length) {
        yy += 4; pdf.text('Reservas:', x, yy, { size: 8.5, bold: true, color: MUTED }); yy += 13;
        for (const l of res.slice(0, 9)) { pdf.text(`${l.player_name}`, x, yy, { size: 9, color: TEXT, maxWidth: colW - 24 }); yy += 12; }
      }
    }
  }

  // Assinaturas
  const sy = A4.height - 92;
  pdf.line(44, sy, 200, sy, '#9AA7BC', 1);
  pdf.line(A4.width / 2 - 78, sy, A4.width / 2 + 78, sy, '#9AA7BC', 1);
  pdf.line(A4.width - 200, sy, A4.width - 44, sy, '#9AA7BC', 1);
  pdf.text('Representante ' + (home ? home.abbreviation : 'Mandante'), 122, sy + 14, { size: 8.5, color: MUTED, align: 'center' });
  pdf.text('Confederação CCAF', A4.width / 2, sy + 14, { size: 8.5, color: MUTED, align: 'center' });
  pdf.text('Representante ' + (away ? away.abbreviation : 'Visitante'), A4.width - 122, sy + 14, { size: 8.5, color: MUTED, align: 'center' });

  footer(pdf);
  return pdf.build();
}

module.exports = { buildFichaClube, buildSumula };
