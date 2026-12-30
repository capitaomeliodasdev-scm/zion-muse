'use strict';
// ============================================================
// APP CCAF — Utilitários gerais
// ============================================================
const crypto = require('crypto');

const nowISO = () => new Date().toISOString();
const todayISO = () => new Date().toISOString().slice(0, 10);

const ROLE_PREFIX = { admin: 'ADM', auxiliar: 'AUX', dirigente: 'DIR', jogador: 'JOG' };
const ROLE_LABEL = { admin: 'Administrador CCAF', auxiliar: 'Auxiliar CCAF', dirigente: 'Dirigente', jogador: 'Jogador' };

// Gera o próximo identificador CCAF único (ex.: CCAF-DIR-0007).
// Para 'jogador' considera usuários E jogadores (o identificador é
// compartilhado entre o cadastro do jogador e a sua conta de acesso).
function nextCcafId(db, role) {
  const prefix = ROLE_PREFIX[role];
  const re = new RegExp(`^CCAF-${prefix}-(\\d+)$`);
  let max = 0;
  const scan = (table) => {
    for (const r of db.prepare(`SELECT ccaf_id FROM ${table}`).all()) {
      const m = re.exec(r.ccaf_id || '');
      if (m) max = Math.max(max, parseInt(m[1], 10));
    }
  };
  scan('users');
  if (role === 'jogador') scan('players');
  return `CCAF-${prefix}-${String(max + 1).padStart(4, '0')}`;
}

function randomHex(n = 16) {
  return crypto.randomBytes(n).toString('hex');
}

function escapeLike(s) {
  return String(s || '').replace(/[\\%_]/g, c => '\\' + c);
}

// Paginação simples
function pageParams(query, defSize = 25, maxSize = 100) {
  const page = Math.max(1, parseInt(query.page || '1', 10) || 1);
  const size = Math.min(maxSize, Math.max(1, parseInt(query.page_size || String(defSize), 10) || defSize));
  return { page, size, offset: (page - 1) * size };
}

function validUsername(u) {
  return /^[a-z0-9._-]{3,30}$/.test(String(u || ''));
}

// Campos oficiais protegidos do clube (alteração somente via solicitação aprovada)
const OFFICIAL_FIELDS = ['name', 'official_name', 'abbreviation', 'cnpj', 'city', 'state', 'founded_year', 'colors', 'modality'];
const OFFICIAL_FIELD_LABELS = {
  name: 'Nome de uso',
  official_name: 'Nome oficial',
  abbreviation: 'Sigla',
  cnpj: 'CNPJ',
  city: 'Cidade',
  state: 'Estado (UF)',
  founded_year: 'Ano de fundação',
  colors: 'Cores',
  modality: 'Modalidade',
};
// Campos que o dirigente pode atualizar diretamente (não oficiais)
const EDITABLE_FIELDS_DIRIGENTE = ['phone', 'email', 'address', 'website', 'description'];

const STATUS_LABEL = {
  ativo: 'Ativo', pendente: 'Pendente', bloqueado: 'Bloqueado', inativo: 'Inativo', suspenso: 'Suspenso',
  aprovada: 'Aprovada', aprovado: 'Aprovado', recusada: 'Recusada', recusado: 'Recusado',
  agendada: 'Agendada', realizada: 'Realizada', cancelada: 'Cancelada',
  preenchida: 'Preenchida', homologada: 'Homologada', resolvida: 'Resolvida',
  planejamento: 'Planejamento', inscricoes: 'Inscrições abertas', andamento: 'Em andamento',
  encerrada: 'Encerrada', aberta: 'Aberta', fechada: 'Fechada',
};

// Detecção de tipo de arquivo por magic bytes ( uploads )
function sniffMime(buf) {
  if (!buf || buf.length < 8) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length >= 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  return null;
}

const MIME_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };

module.exports = {
  nowISO, todayISO, ROLE_PREFIX, ROLE_LABEL, nextCcafId, randomHex, escapeLike,
  pageParams, validUsername, OFFICIAL_FIELDS, OFFICIAL_FIELD_LABELS,
  EDITABLE_FIELDS_DIRIGENTE, STATUS_LABEL, sniffMime, MIME_EXT,
};
