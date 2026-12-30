-- ============================================================
-- APP CCAF — Migração 0001: Estrutura inicial (PostgreSQL/Supabase)
-- ============================================================
-- Equivalente funcional de migrations/sqlite/0001_init.sql.
-- Utilizar quando a CCAF autorizar a migração do SQLite local
-- para o Supabase/PostgreSQL (ver docs/PROPOSTA-ETAPA2.md).
--
-- Observações:
--  * Nas tabelas com is_test, "TESTE" identifica registros demonstrativos.
--  * As políticas RLS abaixo assumem a função auxiliar ccaf_auth(),
--    alimentada pelo JWT do Supabase Auth (app_metadata ou tabela users).
--  * Senhas permanecem fora das tabelas: no modelo Supabase, ficam no
--    Auth (tabela auth.users); a tabela pública users guarda apenas
--    perfil, vínculos e estado (password_hash/password_salt ficam
--    vazios ou são removidos).
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ---------- Usuários (perfil/vínculos; senha no Auth) ----------
-- Nota: FKs para clubs/players são adicionadas após a criação delas
-- (referência circular users.club_id -> clubs.id -> clubs.created_by -> users.id).
CREATE TABLE users (
  id                   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  auth_user_id         UUID UNIQUE,                       -- auth.users.id (Supabase)
  ccaf_id              TEXT NOT NULL UNIQUE,              -- ex.: CCAF-DIR-0007
  username             TEXT NOT NULL UNIQUE,
  password_hash        TEXT,                              -- vazio no modelo Supabase
  password_salt        TEXT,
  full_name            TEXT NOT NULL,
  email                TEXT,                              -- apenas cadastral
  role                 TEXT NOT NULL CHECK (role IN ('admin','auxiliar','dirigente','jogador')),
  club_id              BIGINT,
  player_id            BIGINT,
  permissions          JSONB NOT NULL DEFAULT '[]'::jsonb,
  status               TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo','bloqueado','inativo')),
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  temp_generated_at    TIMESTAMPTZ,
  last_login_at        TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by           BIGINT
);

-- ---------- Clubes ----------
CREATE TABLE clubs (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name          TEXT NOT NULL,
  official_name TEXT NOT NULL,
  abbreviation  TEXT NOT NULL,
  cnpj          TEXT,
  modality      TEXT NOT NULL DEFAULT 'Futebol de Campo',
  city          TEXT,
  state         TEXT,
  founded_year  INTEGER,
  colors        TEXT,
  shield_path   TEXT,
  phone         TEXT,
  email         TEXT,
  address       TEXT,
  website       TEXT,
  description   TEXT,
  status        TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','ativo','suspenso','inativo')),
  is_test       BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by    BIGINT
);

-- ---------- Jogadores ----------
CREATE TABLE players (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ccaf_id      TEXT NOT NULL UNIQUE,
  full_name    TEXT NOT NULL,
  birth_date   DATE,
  position     TEXT,
  shirt_number INTEGER,
  club_id      BIGINT REFERENCES clubs(id),
  photo_path   TEXT,
  status       TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('pendente','ativo','suspenso','inativo')),
  is_test      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by   BIGINT
);

-- FKs adiadas (dependência circular)
ALTER TABLE users ADD CONSTRAINT fk_users_club   FOREIGN KEY (club_id)   REFERENCES clubs(id);
ALTER TABLE users ADD CONSTRAINT fk_users_player FOREIGN KEY (player_id) REFERENCES players(id);

CREATE TABLE player_history (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  player_id      BIGINT NOT NULL REFERENCES players(id),
  club_from_id   BIGINT REFERENCES clubs(id),
  club_to_id     BIGINT REFERENCES clubs(id),
  movement_type  TEXT NOT NULL CHECK (movement_type IN ('contratacao','renovacao','transferencia','desligamento','administrativo')),
  note           TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by     BIGINT
);

CREATE TABLE player_requests (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  club_id        BIGINT NOT NULL REFERENCES clubs(id),
  requested_by   BIGINT NOT NULL REFERENCES users(id),
  full_name      TEXT NOT NULL,
  birth_date     DATE,
  position       TEXT,
  shirt_number   INTEGER,
  notes          TEXT,
  status         TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','aprovada','recusada')),
  decided_by     BIGINT REFERENCES users(id),
  decided_at     TIMESTAMPTZ,
  decision_note  TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- Competições ----------
CREATE TABLE competitions (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name         TEXT NOT NULL,
  modality     TEXT NOT NULL DEFAULT 'Futebol de Campo',
  season       TEXT,
  regulation   TEXT,
  start_date   DATE,
  end_date     DATE,
  status       TEXT NOT NULL DEFAULT 'planejamento' CHECK (status IN ('planejamento','inscricoes','andamento','encerrada')),
  is_test      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by   BIGINT
);

CREATE TABLE competition_clubs (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  competition_id  BIGINT NOT NULL REFERENCES competitions(id),
  club_id         BIGINT NOT NULL REFERENCES clubs(id),
  status          TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','aprovado','recusado')),
  requested_by    BIGINT,
  decided_by      BIGINT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at      TIMESTAMPTZ,
  UNIQUE (competition_id, club_id)
);

CREATE TABLE competition_players (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  competition_id  BIGINT NOT NULL REFERENCES competitions(id),
  player_id       BIGINT NOT NULL REFERENCES players(id),
  status          TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','aprovado','recusado')),
  requested_by    BIGINT,
  decided_by      BIGINT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at      TIMESTAMPTZ,
  UNIQUE (competition_id, player_id)
);

-- ---------- Partidas e súmulas ----------
CREATE TABLE matches (
  id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  competition_id    BIGINT NOT NULL REFERENCES competitions(id),
  round             INTEGER,
  home_club_id      BIGINT NOT NULL REFERENCES clubs(id),
  away_club_id      BIGINT NOT NULL REFERENCES clubs(id),
  date_time         TIMESTAMPTZ,
  venue             TEXT,
  status            TEXT NOT NULL DEFAULT 'agendada' CHECK (status IN ('agendada','realizada','cancelada')),
  home_score        INTEGER,
  away_score        INTEGER,
  sheet_status      TEXT NOT NULL DEFAULT 'pendente' CHECK (sheet_status IN ('pendente','preenchida','homologada')),
  sheet_filled_by   BIGINT REFERENCES users(id),
  sheet_filled_at   TIMESTAMPTZ,
  homologated_by    BIGINT REFERENCES users(id),
  homologated_at    TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by        BIGINT
);

CREATE TABLE match_events (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  match_id    BIGINT NOT NULL REFERENCES matches(id),
  club_id     BIGINT NOT NULL REFERENCES clubs(id),
  player_id   BIGINT REFERENCES players(id),
  event_type  TEXT NOT NULL CHECK (event_type IN ('gol','gol_contra','amarelo','vermelho','substituicao')),
  minute      INTEGER,
  detail      TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by  BIGINT
);

CREATE TABLE match_lineups (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  match_id    BIGINT NOT NULL REFERENCES matches(id),
  club_id     BIGINT NOT NULL REFERENCES clubs(id),
  player_id   BIGINT NOT NULL REFERENCES players(id),
  is_starter  BOOLEAN NOT NULL DEFAULT FALSE,
  position    TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (match_id, club_id, player_id)
);

-- ---------- Mensagens ----------
CREATE TABLE messages (
  id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sender_id        BIGINT NOT NULL REFERENCES users(id),
  recipient_id     BIGINT NOT NULL REFERENCES users(id),
  body             TEXT,
  attachment_path  TEXT,
  attachment_name  TEXT,
  attachment_mime  TEXT,
  sent_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at          TIMESTAMPTZ
);
CREATE INDEX idx_messages_pair ON messages (sender_id, recipient_id, sent_at);
CREATE INDEX idx_messages_recipient_unread ON messages (recipient_id) WHERE read_at IS NULL;

-- ---------- Solicitações oficiais e recuperação ----------
CREATE TABLE change_requests (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  club_id         BIGINT NOT NULL REFERENCES clubs(id),
  requested_by    BIGINT NOT NULL REFERENCES users(id),
  field_name      TEXT NOT NULL,
  current_value   TEXT,
  proposed_value  TEXT NOT NULL,
  reason          TEXT,
  status          TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','aprovada','recusada')),
  decided_by      BIGINT REFERENCES users(id),
  decided_at      TIMESTAMPTZ,
  decision_note   TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE password_reset_requests (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       BIGINT NOT NULL REFERENCES users(id),
  status        TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','resolvida','recusada')),
  note          TEXT,
  requested_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  handled_by    BIGINT REFERENCES users(id),
  handled_at    TIMESTAMPTZ
);

-- ---------- Movimentações ----------
CREATE TABLE transfer_windows (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name        TEXT NOT NULL,
  opens_at    TIMESTAMPTZ NOT NULL,
  closes_at   TIMESTAMPTZ NOT NULL,
  status      TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','fechada')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by  BIGINT
);

CREATE TABLE transfer_requests (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  club_id         BIGINT NOT NULL REFERENCES clubs(id),
  player_id       BIGINT NOT NULL REFERENCES players(id),
  origin_club_id  BIGINT REFERENCES clubs(id),
  movement_type   TEXT NOT NULL CHECK (movement_type IN ('contratacao','renovacao','transferencia','desligamento')),
  note            TEXT,
  status          TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','aprovada','recusada')),
  requested_by    BIGINT NOT NULL REFERENCES users(id),
  decided_by      BIGINT REFERENCES users(id),
  decided_at      TIMESTAMPTZ,
  decision_note   TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- Auditoria ----------
CREATE TABLE audit_logs (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    BIGINT REFERENCES users(id),
  action     TEXT NOT NULL,
  entity     TEXT,
  entity_id  TEXT,
  details    JSONB,
  ip         TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_created ON audit_logs (created_at);
CREATE INDEX idx_audit_user ON audit_logs (user_id);
CREATE INDEX idx_audit_action ON audit_logs (action);

-- ---------- Notificações e sessões ----------
CREATE TABLE notifications (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id),
  type       TEXT NOT NULL,
  title      TEXT NOT NULL,
  body       TEXT,
  link       TEXT,
  read_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notifications_user ON notifications (user_id, created_at);

CREATE TABLE sessions (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  token_hash  TEXT NOT NULL UNIQUE,
  user_id     BIGINT NOT NULL REFERENCES users(id),
  ip          TEXT,
  user_agent  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at  TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions (user_id);

-- ============================================================
-- ROW LEVEL SECURITY (Supabase)
-- Função auxiliar: devolve a linha do usuário autenticado.
-- ============================================================
CREATE OR REPLACE FUNCTION ccaf_auth() RETURNS users
LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT u.* FROM users u WHERE u.auth_user_id = auth.uid() AND u.status = 'ativo';
$$;

CREATE OR REPLACE FUNCTION ccaf_is_staff() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT COALESCE((SELECT role IN ('admin','auxiliar') FROM ccaf_auth()), FALSE);
$$;

CREATE OR REPLACE FUNCTION ccaf_perm(p TEXT) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT COALESCE((
    SELECT CASE WHEN u.role = 'admin' THEN TRUE
                WHEN u.role = 'auxiliar' THEN u.permissions ? p
                ELSE FALSE END
    FROM ccaf_auth() u
  ), FALSE);
$$;

-- Ativa RLS em todas as tabelas
ALTER TABLE users                     ENABLE ROW LEVEL SECURITY;
ALTER TABLE clubs                     ENABLE ROW LEVEL SECURITY;
ALTER TABLE players                   ENABLE ROW LEVEL SECURITY;
ALTER TABLE player_history            ENABLE ROW LEVEL SECURITY;
ALTER TABLE player_requests           ENABLE ROW LEVEL SECURITY;
ALTER TABLE competitions              ENABLE ROW LEVEL SECURITY;
ALTER TABLE competition_clubs         ENABLE ROW LEVEL SECURITY;
ALTER TABLE competition_players       ENABLE ROW LEVEL SECURITY;
ALTER TABLE matches                   ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_events              ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_lineups             ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE change_requests           ENABLE ROW LEVEL SECURITY;
ALTER TABLE password_reset_requests   ENABLE ROW LEVEL SECURITY;
ALTER TABLE transfer_windows          ENABLE ROW LEVEL SECURITY;
ALTER TABLE transfer_requests         ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs                ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications             ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions                  ENABLE ROW LEVEL SECURITY;

-- users: todos leem o próprio registro; administração (users.manage) lê tudo
CREATE POLICY p_users_self_read ON users FOR SELECT
  USING (id = ccaf_auth().id OR ccaf_perm('users.manage'));

-- clubs: administração gerencia; dirigente/jogador veem o próprio clube
CREATE POLICY p_clubs_read ON clubs FOR SELECT
  USING (ccaf_is_staff() OR id = ccaf_auth().club_id);
CREATE POLICY p_clubs_write ON clubs FOR ALL
  USING (ccaf_perm('clubs.manage')) WITH CHECK (ccaf_perm('clubs.manage'));

-- players: administração gerencia; dirigente vê elenco próprio e livres
CREATE POLICY p_players_read ON players FOR SELECT
  USING (ccaf_is_staff() OR club_id = ccaf_auth().club_id OR club_id IS NULL OR id = ccaf_auth().player_id);
CREATE POLICY p_players_write ON players FOR ALL
  USING (ccaf_perm('players.manage')) WITH CHECK (ccaf_perm('players.manage'));

-- competitions: leitura para autenticados; escrita para autorizados
CREATE POLICY p_comps_read ON competitions FOR SELECT USING (TRUE);
CREATE POLICY p_comps_write ON competitions FOR ALL
  USING (ccaf_perm('competitions.manage')) WITH CHECK (ccaf_perm('competitions.manage'));

-- matches/estatísticas: leitura para autenticados; súmula/homologação por permissão
CREATE POLICY p_matches_read ON matches FOR SELECT USING (TRUE);
CREATE POLICY p_matches_write ON matches FOR ALL
  USING (ccaf_perm('matches.manage')) WITH CHECK (ccaf_perm('matches.manage'));
CREATE POLICY p_events_read ON match_events FOR SELECT USING (TRUE);
CREATE POLICY p_events_write ON match_events FOR ALL
  USING (ccaf_perm('sheets.fill')) WITH CHECK (ccaf_perm('sheets.fill'));
CREATE POLICY p_lineups_read ON match_lineups FOR SELECT USING (TRUE);
CREATE POLICY p_lineups_write ON match_lineups FOR ALL
  USING (ccaf_perm('sheets.fill')) WITH CHECK (ccaf_perm('sheets.fill'));

-- messages: apenas remetente e destinatário
CREATE POLICY p_messages_rw ON messages FOR ALL
  USING (sender_id = ccaf_auth().id OR recipient_id = ccaf_auth().id)
  WITH CHECK (sender_id = ccaf_auth().id OR recipient_id = ccaf_auth().id);

-- notificações: apenas do próprio usuário
CREATE POLICY p_notif_rw ON notifications FOR ALL
  USING (user_id = ccaf_auth().id) WITH CHECK (user_id = ccaf_auth().id);

-- auditoria: somente leitura por permissão (escrita via SECURITY DEFINER)
CREATE POLICY p_audit_read ON audit_logs FOR SELECT USING (ccaf_perm('audit.view'));

-- solicitações/pendências: escrita pelo dono, leitura por clube ou permissão
CREATE POLICY p_change_req_rw ON change_requests FOR ALL
  USING (club_id = ccaf_auth().club_id OR ccaf_perm('clubs.manage'))
  WITH CHECK (club_id = ccaf_auth().club_id OR ccaf_perm('clubs.manage'));
CREATE POLICY p_player_req_rw ON player_requests FOR ALL
  USING (club_id = ccaf_auth().club_id OR ccaf_perm('players.manage'))
  WITH CHECK (club_id = ccaf_auth().club_id OR ccaf_perm('players.manage'));
CREATE POLICY p_transf_req_rw ON transfer_requests FOR ALL
  USING (club_id = ccaf_auth().club_id OR ccaf_perm('transfers.manage'))
  WITH CHECK (club_id = ccaf_auth().club_id OR ccaf_perm('transfers.manage'));
CREATE POLICY p_reset_req_rw ON password_reset_requests FOR ALL
  USING (user_id = ccaf_auth().id OR ccaf_perm('users.manage'))
  WITH CHECK (user_id = ccaf_auth().id OR ccaf_perm('users.manage'));

-- janelas: leitura geral, escrita pela administração
CREATE POLICY p_windows_read ON transfer_windows FOR SELECT USING (TRUE);
CREATE POLICY p_windows_write ON transfer_windows FOR ALL
  USING (ccaf_perm('transfers.manage')) WITH CHECK (ccaf_perm('transfers.manage'));

-- histórico e inscrições: leitura ampla, escrita restrita
CREATE POLICY p_hist_read ON player_history FOR SELECT USING (TRUE);
CREATE POLICY p_hist_write ON player_history FOR ALL
  USING (ccaf_perm('transfers.manage') OR ccaf_perm('players.manage'))
  WITH CHECK (ccaf_perm('transfers.manage') OR ccaf_perm('players.manage'));
CREATE POLICY p_comp_clubs_read ON competition_clubs FOR SELECT USING (TRUE);
CREATE POLICY p_comp_players_read ON competition_players FOR SELECT USING (TRUE);

-- sessions: nenhuma política SELECT (acesso somente pelo servidor)
ALTER TABLE sessions FORCE ROW LEVEL SECURITY;
