-- ============================================================
-- APP CCAF — Migração 0001: Estrutura inicial do banco
-- Banco: SQLite (fonte oficial dos dados na implantação standalone)
-- ============================================================

-- Usuários e contas de acesso (senhas NUNCA ficam aqui em texto;
-- armazenamos apenas hash scrypt + salt. A autenticação é feita
-- por identificador CCAF ou nome de usuário — e-mail é opcional
-- e apenas cadastral.)
CREATE TABLE users (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  ccaf_id              TEXT NOT NULL UNIQUE,             -- ex.: CCAF-ADM-0001
  username             TEXT NOT NULL UNIQUE,             -- nome de usuário (login)
  password_hash        TEXT NOT NULL,
  password_salt        TEXT NOT NULL,
  full_name            TEXT NOT NULL,
  email                TEXT,                             -- apenas cadastral
  role                 TEXT NOT NULL CHECK (role IN ('admin','auxiliar','dirigente','jogador')),
  club_id              INTEGER REFERENCES clubs(id),
  player_id            INTEGER REFERENCES players(id),   -- vínculo usuário<->jogador
  permissions          TEXT NOT NULL DEFAULT '[]',       -- permissões granulares (auxiliar)
  status               TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo','bloqueado','inativo')),
  must_change_password INTEGER NOT NULL DEFAULT 0,       -- 1 = senha temporária, troca obrigatória
  temp_generated_at    TEXT,                             -- momento da emissão da credencial temporária
  last_login_at        TEXT,
  created_at           TEXT NOT NULL,
  created_by           INTEGER REFERENCES users(id)
);

-- Clubes (cadastro permanente, independente de competições)
CREATE TABLE clubs (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,                 -- nome de uso
  official_name TEXT NOT NULL,                 -- nome oficial (protegido)
  abbreviation  TEXT NOT NULL,                 -- sigla (protegida)
  cnpj          TEXT,                          -- protegido
  modality      TEXT NOT NULL DEFAULT 'Futebol de Campo',
  city          TEXT,
  state         TEXT,
  founded_year  INTEGER,
  colors        TEXT,
  shield_path   TEXT,                          -- ex.: clubs/ab12cd34.png
  phone         TEXT,
  email         TEXT,
  address       TEXT,
  website       TEXT,
  description   TEXT,
  status        TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','ativo','suspenso','inativo')),
  is_test       INTEGER NOT NULL DEFAULT 0,    -- registro demonstrativo (TESTE)
  created_at    TEXT NOT NULL,
  created_by    INTEGER
);

-- Jogadores (cadastro individual e permanente, identificador único)
CREATE TABLE players (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  ccaf_id      TEXT NOT NULL UNIQUE,           -- ex.: CCAF-JOG-0001
  full_name    TEXT NOT NULL,
  birth_date   TEXT,
  position     TEXT,                           -- GOL/ZAG/LAT/VOL/MEI/ATA...
  shirt_number INTEGER,
  club_id      INTEGER REFERENCES clubs(id),   -- NULL = jogador livre
  photo_path   TEXT,
  status       TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('pendente','ativo','suspenso','inativo')),
  is_test      INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL,
  created_by   INTEGER
);

-- Histórico de vínculos/movimentações do jogador
CREATE TABLE player_history (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id      INTEGER NOT NULL REFERENCES players(id),
  club_from_id   INTEGER REFERENCES clubs(id),
  club_to_id     INTEGER REFERENCES clubs(id),
  movement_type  TEXT NOT NULL CHECK (movement_type IN ('contratacao','renovacao','transferencia','desligamento','administrativo')),
  note           TEXT,
  created_at     TEXT NOT NULL,
  created_by     INTEGER
);

-- Solicitações de cadastro de jogador enviadas por dirigentes
CREATE TABLE player_requests (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id        INTEGER NOT NULL REFERENCES clubs(id),
  requested_by   INTEGER NOT NULL REFERENCES users(id),
  full_name      TEXT NOT NULL,
  birth_date     TEXT,
  position       TEXT,
  shirt_number   INTEGER,
  notes          TEXT,
  status         TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','aprovada','recusada')),
  decided_by     INTEGER REFERENCES users(id),
  decided_at     TEXT,
  decision_note  TEXT,
  created_at     TEXT NOT NULL
);

-- Competições
CREATE TABLE competitions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  name         TEXT NOT NULL,
  modality     TEXT NOT NULL DEFAULT 'Futebol de Campo',
  season       TEXT,
  regulation   TEXT,
  start_date   TEXT,
  end_date     TEXT,
  status       TEXT NOT NULL DEFAULT 'planejamento' CHECK (status IN ('planejamento','inscricoes','andamento','encerrada')),
  is_test      INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL,
  created_by   INTEGER
);

-- Inscrição de clubes em competições
CREATE TABLE competition_clubs (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  competition_id  INTEGER NOT NULL REFERENCES competitions(id),
  club_id         INTEGER NOT NULL REFERENCES clubs(id),
  status          TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','aprovado','recusado')),
  requested_by    INTEGER,
  decided_by      INTEGER,
  created_at      TEXT NOT NULL,
  decided_at      TEXT,
  UNIQUE (competition_id, club_id)
);

-- Inscrição de jogadores em competições
CREATE TABLE competition_players (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  competition_id  INTEGER NOT NULL REFERENCES competitions(id),
  player_id       INTEGER NOT NULL REFERENCES players(id),
  status          TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','aprovado','recusado')),
  requested_by    INTEGER,
  decided_by      INTEGER,
  created_at      TEXT NOT NULL,
  decided_at      TEXT,
  UNIQUE (competition_id, player_id)
);

-- Partidas
CREATE TABLE matches (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  competition_id    INTEGER NOT NULL REFERENCES competitions(id),
  round             INTEGER,
  home_club_id      INTEGER NOT NULL REFERENCES clubs(id),
  away_club_id      INTEGER NOT NULL REFERENCES clubs(id),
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

-- Eventos da súmula (gols, cartões, substituições)
CREATE TABLE match_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id    INTEGER NOT NULL REFERENCES matches(id),
  club_id     INTEGER NOT NULL REFERENCES clubs(id),
  player_id   INTEGER REFERENCES players(id),
  event_type  TEXT NOT NULL CHECK (event_type IN ('gol','gol_contra','amarelo','vermelho','substituicao')),
  minute      INTEGER,
  detail      TEXT,
  created_at  TEXT NOT NULL,
  created_by  INTEGER
);

-- Escalações (titulares e reservas por partida/clube)
CREATE TABLE match_lineups (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id    INTEGER NOT NULL REFERENCES matches(id),
  club_id     INTEGER NOT NULL REFERENCES clubs(id),
  player_id   INTEGER NOT NULL REFERENCES players(id),
  is_starter  INTEGER NOT NULL DEFAULT 0,
  position    TEXT,
  created_at  TEXT NOT NULL,
  UNIQUE (match_id, club_id, player_id)
);

-- Central de mensagens (conversas individuais)
CREATE TABLE messages (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id        INTEGER NOT NULL REFERENCES users(id),
  recipient_id     INTEGER NOT NULL REFERENCES users(id),
  body             TEXT,
  attachment_path  TEXT,
  attachment_name  TEXT,
  attachment_mime  TEXT,
  sent_at          TEXT NOT NULL,
  read_at          TEXT
);
CREATE INDEX idx_messages_pair ON messages (sender_id, recipient_id, sent_at);
CREATE INDEX idx_messages_recipient_unread ON messages (recipient_id) WHERE read_at IS NULL;

-- Solicitações de alteração de dados oficiais do clube
CREATE TABLE change_requests (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id         INTEGER NOT NULL REFERENCES clubs(id),
  requested_by    INTEGER NOT NULL REFERENCES users(id),
  field_name      TEXT NOT NULL,
  current_value   TEXT,
  proposed_value  TEXT NOT NULL,
  reason          TEXT,
  status          TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','aprovada','recusada')),
  decided_by      INTEGER REFERENCES users(id),
  decided_at      TEXT,
  decision_note   TEXT,
  created_at      TEXT NOT NULL
);

-- Solicitações internas de recuperação de senha (sem e-mail)
CREATE TABLE password_reset_requests (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL REFERENCES users(id),
  status        TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','resolvida','recusada')),
  note          TEXT,
  requested_at  TEXT NOT NULL,
  handled_by    INTEGER REFERENCES users(id),
  handled_at    TEXT
);

-- Janelas de movimentação (abertas/fechadas somente pela administração)
CREATE TABLE transfer_windows (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  opens_at    TEXT NOT NULL,
  closes_at   TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','fechada')),
  created_at  TEXT NOT NULL,
  created_by  INTEGER
);

-- Solicitações de movimentação (contratação/renovação/transferência/desligamento)
CREATE TABLE transfer_requests (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id         INTEGER NOT NULL REFERENCES clubs(id),      -- clube solicitante (destino/atual)
  player_id       INTEGER NOT NULL REFERENCES players(id),
  origin_club_id  INTEGER REFERENCES clubs(id),               -- clube de origem (transferências)
  movement_type   TEXT NOT NULL CHECK (movement_type IN ('contratacao','renovacao','transferencia','desligamento')),
  note            TEXT,
  status          TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','aprovada','recusada')),
  requested_by    INTEGER NOT NULL REFERENCES users(id),
  decided_by      INTEGER REFERENCES users(id),
  decided_at      TEXT,
  decision_note   TEXT,
  created_at      TEXT NOT NULL
);

-- Auditoria (operações importantes — NUNCA contém senhas ou credenciais)
CREATE TABLE audit_logs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER REFERENCES users(id),
  action     TEXT NOT NULL,
  entity     TEXT,
  entity_id  TEXT,
  details    TEXT,            -- JSON, sem dados sensíveis
  ip         TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_audit_created ON audit_logs (created_at);
CREATE INDEX idx_audit_user ON audit_logs (user_id);
CREATE INDEX idx_audit_action ON audit_logs (action);

-- Notificações internas
CREATE TABLE notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  type       TEXT NOT NULL,
  title      TEXT NOT NULL,
  body       TEXT,
  link       TEXT,
  read_at    TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_notifications_user ON notifications (user_id, created_at);

-- Sessões autenticadas (tokens opacos com hash; revogáveis)
CREATE TABLE sessions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash  TEXT NOT NULL UNIQUE,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  ip          TEXT,
  user_agent  TEXT,
  created_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions (user_id);
