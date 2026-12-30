-- Formatos de competição (mata-mata) + segurança (2FA/sessões)
-- matches: clubes podem ser "a definir" em chaveamento
CREATE TABLE matches_new (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  competition_id    INTEGER NOT NULL REFERENCES competitions(id),
  round             INTEGER,
  phase             TEXT,
  bracket_slot      INTEGER,
  next_match_id     INTEGER,
  next_slot         TEXT CHECK (next_slot IN ('home','away')),
  home_club_id      INTEGER REFERENCES clubs(id),
  away_club_id      INTEGER REFERENCES clubs(id),
  date_time         TEXT,
  venue             TEXT,
  status            TEXT NOT NULL DEFAULT 'agendada' CHECK (status IN ('agendada','realizada','cancelada')),
  home_score        INTEGER,
  away_score        INTEGER,
  sheet_status      TEXT NOT NULL DEFAULT 'pendente' CHECK (sheet_status IN ('pendente','preenchida','homologada')),
  sheet_filled_by   INTEGER REFERENCES users(id),
  sheet_filled_at   TEXT,
  homologated_by    INTEGER REFERENCES users(id),
  homologated_at    TEXT,
  created_at        TEXT NOT NULL,
  created_by        INTEGER
);
INSERT INTO matches_new (id, competition_id, round, home_club_id, away_club_id, date_time, venue,
  status, home_score, away_score, sheet_status, sheet_filled_by, sheet_filled_at,
  homologated_by, homologated_at, created_at, created_by)
SELECT id, competition_id, round, home_club_id, away_club_id, date_time, venue,
  status, home_score, away_score, sheet_status, sheet_filled_by, sheet_filled_at,
  homologated_by, homologated_at, created_at, created_by FROM matches;
DROP TABLE matches;
ALTER TABLE matches_new RENAME TO matches;

ALTER TABLE users ADD COLUMN totp_secret TEXT;
ALTER TABLE users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sessions ADD COLUMN last_seen_at TEXT;
