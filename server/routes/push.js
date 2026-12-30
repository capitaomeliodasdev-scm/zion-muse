'use strict';
// ============================================================
// APP CCAF — Assinaturas de Web Push (PWA)
// O front-end pede a chave pública, assina no navegador
// (PushManager.subscribe) e registra a assinatura aqui.
// ============================================================
const { getDb } = require('../lib/db');
const { nowISO } = require('../lib/util');
const { HttpError } = require('../lib/http');
const push = require('../lib/push');

function validateSubscription(body) {
  const endpoint = body?.endpoint;
  const p256dh = body?.keys?.p256dh;
  const auth = body?.keys?.auth;
  let url;
  try { url = new URL(endpoint); } catch { url = null; }
  if (!url || url.protocol !== 'https:') {
    throw new HttpError(400, 'assinatura_invalida', 'Endpoint de push inválido.');
  }
  const okKey = (v, len) => typeof v === 'string' && Buffer.from(v, 'base64url').length === len;
  if (!okKey(p256dh, 65) || !okKey(auth, 16)) {
    throw new HttpError(400, 'assinatura_invalida', 'Chaves da assinatura de push inválidas.');
  }
  return { endpoint, p256dh, auth };
}

function register(app) {
  // Chave pública VAPID para o PushManager.subscribe do navegador
  app.get('/api/v1/push/public-key', (ctx) => {
    return { publicKey: push.getPublicKey() };
  });

  // Registra (ou atualiza) a assinatura deste dispositivo
  app.post('/api/v1/push/subscribe', (ctx) => {
    const { endpoint, p256dh, auth } = validateSubscription(ctx.body);
    getDb().prepare(`
      INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, created_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(endpoint) DO UPDATE SET
        user_id = excluded.user_id,
        p256dh = excluded.p256dh,
        auth = excluded.auth
    `).run(ctx.user.id, endpoint, p256dh, auth, nowISO());
    return { ok: true };
  });

  // Remove a assinatura deste dispositivo (só a do próprio usuário)
  app.post('/api/v1/push/unsubscribe', (ctx) => {
    const endpoint = ctx.body?.endpoint;
    if (!endpoint || typeof endpoint !== 'string') {
      throw new HttpError(400, 'assinatura_invalida', 'Informe o endpoint da assinatura.');
    }
    getDb().prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?')
      .run(endpoint, ctx.user.id);
    return { ok: true };
  });
}

module.exports = { register };
