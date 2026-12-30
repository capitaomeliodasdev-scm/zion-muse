'use strict';
// ============================================================
// APP CCAF — Mapeadores de entidades (linha do banco -> resposta API)
// Nunca expõem hashes, salts ou credenciais.
// ============================================================
const { parsePerms } = require('./http');

function mapUser(u, { clubName = null } = {}) {
  if (!u) return null;
  return {
    id: u.id, ccaf_id: u.ccaf_id, username: u.username, full_name: u.full_name,
    email: u.email || null, role: u.role, club_id: u.club_id || null,
    club_name: clubName, player_id: u.player_id || null,
    permissions: parsePerms(u), status: u.status,
    must_change_password: !!u.must_change_password, totp_enabled: !!u.totp_enabled,
    last_login_at: u.last_login_at || null, created_at: u.created_at,
  };
}

const CLUB_PUBLIC_COLS = ['id', 'name', 'official_name', 'abbreviation', 'city', 'state', 'colors', 'shield_path', 'status', 'modality'];

function clubShieldUrl(path) { return path ? `/api/v1/media/${path}` : null; }

function mapClubPublic(c) {
  if (!c) return null;
  const out = {};
  for (const k of CLUB_PUBLIC_COLS) out[k] = c[k];
  out.is_test = !!c.is_test;
  out.shield_url = clubShieldUrl(c.shield_path);
  return out;
}

function mapClub(c) {
  if (!c) return null;
  return {
    ...mapClubPublic(c),
    cnpj: c.cnpj || null, founded_year: c.founded_year || null,
    phone: c.phone || null, email: c.email || null, address: c.address || null,
    website: c.website || null, description: c.description || null,
    created_at: c.created_at,
  };
}

function mapPlayer(p, { club = null } = {}) {
  if (!p) return null;
  return {
    id: p.id, ccaf_id: p.ccaf_id, full_name: p.full_name, birth_date: p.birth_date || null,
    position: p.position || null, shirt_number: p.shirt_number ?? null,
    club_id: p.club_id ?? null, club: club ? mapClubPublic(club) : null,
    photo_url: p.photo_path ? `/api/v1/media/${p.photo_path}` : null,
    status: p.status, is_test: !!p.is_test, created_at: p.created_at,
  };
}

function mapCompetition(c, { clubCount = null } = {}) {
  if (!c) return null;
  return {
    id: c.id, name: c.name, modality: c.modality, season: c.season || null,
    regulation: c.regulation || null, start_date: c.start_date || null, end_date: c.end_date || null,
    status: c.status, is_test: !!c.is_test, club_count: clubCount, created_at: c.created_at,
  };
}

function mapMatch(m, { home = null, away = null, competition = null } = {}) {
  if (!m) return null;
  return {
    id: m.id, competition_id: m.competition_id, round: m.round ?? null, phase: m.phase || null, bracket_slot: m.bracket_slot ?? null,
    date_time: m.date_time || null, venue: m.venue || null, status: m.status,
    home_club_id: m.home_club_id, away_club_id: m.away_club_id,
    home: home ? mapClubPublic(home) : null, away: away ? mapClubPublic(away) : null,
    competition: competition ? { id: competition.id, name: competition.name, season: competition.season, modality: competition.modality } : null,
    home_score: m.home_score ?? null, away_score: m.away_score ?? null,
    sheet_status: m.sheet_status,
    sheet_filled_at: m.sheet_filled_at || null, homologated_at: m.homologated_at || null,
  };
}

module.exports = { mapUser, mapClub, mapClubPublic, mapPlayer, mapCompetition, mapMatch, clubShieldUrl };
