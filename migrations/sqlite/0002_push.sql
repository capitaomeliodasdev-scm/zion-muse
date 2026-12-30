-- ============================================================
-- APP CCAF — Migração 0002: Assinaturas de Web Push (PWA)
-- Uma linha por dispositivo/navegador inscrito. O endpoint é a
-- URL do serviço de push (FCM/Mozilla/Apple) e é único: se outro
-- usuário entrar no mesmo aparelho, a assinatura muda de dono.
-- ============================================================

CREATE TABLE push_subscriptions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  endpoint   TEXT NOT NULL UNIQUE,
  p256dh     TEXT NOT NULL,   -- chave pública do cliente (base64url, 65 bytes)
  auth       TEXT NOT NULL,   -- segredo de autenticação (base64url, 16 bytes)
  created_at TEXT NOT NULL
);
CREATE INDEX idx_push_subscriptions_user ON push_subscriptions (user_id);
