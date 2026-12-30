'use strict';
// ============================================================
// APP CCAF — Web Push real (PWA), Node crypto puro, zero deps
// - VAPID (RFC 8292): JWT ES256 assinado com chave P-256
// - Payload criptografado (RFC 8291): ECDH P-256 + HKDF +
//   AES-128-GCM, content-encoding "aes128gcm" (RFC 8188)
// Chaves VAPID: env (VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY) ou
// geradas uma vez e persistidas em DATA_DIR/vapid.json.
// Trocar as chaves invalida todas as assinaturas existentes.
// ============================================================
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const config = require('./env');
const { getDb } = require('./db');

const b64url = (buf) => Buffer.from(buf).toString('base64url');
const fromB64url = (s) => Buffer.from(String(s), 'base64url');

// ---------- Chaves VAPID ----------
let cachedKeys = null;

function generateVapidKeys() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const pubJwk = publicKey.export({ format: 'jwk' });
  const privJwk = privateKey.export({ format: 'jwk' });
  const rawPublic = Buffer.concat([
    Buffer.from([0x04]), fromB64url(pubJwk.x), fromB64url(pubJwk.y),
  ]);
  return { publicKey: b64url(rawPublic), privateKey: privJwk.d };
}

function validKeys(k) {
  try {
    return k && fromB64url(k.publicKey).length === 65 && fromB64url(k.privateKey).length === 32;
  } catch { return false; }
}

function getVapidKeys() {
  if (cachedKeys) return cachedKeys;

  // 1) Variáveis de ambiente (produção controlada)
  const fromEnv = { publicKey: config.VAPID_PUBLIC_KEY, privateKey: config.VAPID_PRIVATE_KEY };
  if (validKeys(fromEnv)) { cachedKeys = fromEnv; return cachedKeys; }

  // 2) Arquivo persistido na pasta de dados
  const file = path.join(config.DATA_DIR, 'vapid.json');
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (validKeys(saved)) { cachedKeys = saved; return cachedKeys; }
  } catch { /* ainda não existe */ }

  // 3) Gera e persiste (permissão restrita: contém chave privada)
  cachedKeys = generateVapidKeys();
  try {
    fs.mkdirSync(config.DATA_DIR, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(cachedKeys, null, 2), { mode: 0o600 });
    console.log('[push] chaves VAPID geradas e salvas em DATA_DIR/vapid.json');
  } catch (e) {
    console.warn('[push] não foi possível persistir chaves VAPID:', e.message);
  }
  return cachedKeys;
}

function getPublicKey() {
  return getVapidKeys().publicKey;
}

// ---------- JWT VAPID (ES256) ----------
function vapidJwt(audience) {
  const keys = getVapidKeys();
  const rawPublic = fromB64url(keys.publicKey);
  const privateKey = crypto.createPrivateKey({
    format: 'jwk',
    key: {
      kty: 'EC', crv: 'P-256',
      x: b64url(rawPublic.subarray(1, 33)),
      y: b64url(rawPublic.subarray(33, 65)),
      d: keys.privateKey,
    },
  });
  const header = b64url(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const payload = b64url(JSON.stringify({
    aud: audience,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: config.VAPID_SUBJECT,
  }));
  const signingInput = `${header}.${payload}`;
  const signature = crypto.sign('sha256', Buffer.from(signingInput), {
    key: privateKey, dsaEncoding: 'ieee-p1363',
  });
  return `${signingInput}.${b64url(signature)}`;
}

// ---------- Criptografia do payload (RFC 8291 / aes128gcm) ----------
function hkdf(ikm, salt, info, length) {
  return Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, length));
}

function encryptPayload(subscription, plaintext) {
  const uaPublic = fromB64url(subscription.keys.p256dh); // 65 bytes, ponto não comprimido
  const authSecret = fromB64url(subscription.keys.auth); // 16 bytes
  if (uaPublic.length !== 65 || authSecret.length !== 16) {
    throw new Error('assinatura push com chaves inválidas');
  }

  const ecdh = crypto.createECDH('prime256v1');
  const asPublic = ecdh.generateKeys(); // 65 bytes
  const sharedSecret = ecdh.computeSecret(uaPublic);

  const ikm = hkdf(
    sharedSecret,
    authSecret,
    Buffer.concat([Buffer.from('WebPush: info\0', 'utf8'), uaPublic, asPublic]),
    32,
  );
  const salt = crypto.randomBytes(16);
  const cek = hkdf(ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), 16);
  const nonce = hkdf(ikm, salt, Buffer.from('Content-Encoding: nonce\0', 'utf8'), 12);

  // Registro único: texto + delimitador 0x02 (último registro, sem padding)
  const record = Buffer.concat([plaintext, Buffer.from([0x02])]);
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const ciphertext = Buffer.concat([cipher.update(record), cipher.final(), cipher.getAuthTag()]);

  const header = Buffer.alloc(16 + 4 + 1);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16); // rs (tamanho do registro)
  header.writeUInt8(asPublic.length, 20); // idlen
  return Buffer.concat([header, asPublic, ciphertext]);
}

// ---------- Envio ----------
async function sendPush(subscription, payload) {
  const url = new URL(subscription.endpoint);
  const body = encryptPayload(subscription, Buffer.from(JSON.stringify(payload), 'utf8'));
  const res = await fetch(subscription.endpoint, {
    method: 'POST',
    headers: {
      Authorization: `vapid t=${vapidJwt(url.origin)}, k=${getPublicKey()}`,
      TTL: '86400',
      Urgency: 'normal',
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(body.length),
    },
    body,
    signal: AbortSignal.timeout(10000),
  });
  // 404/410: assinatura morta (app desinstalado/permissão revogada) — limpa do banco
  if ((res.status === 404 || res.status === 410) && subscription.id) {
    try { getDb().prepare('DELETE FROM push_subscriptions WHERE id = ?').run(subscription.id); } catch { /* ok */ }
  }
  return { ok: res.ok, status: res.status };
}

// Dispara push para todos os dispositivos do usuário. Nunca lança:
// notificação interna já foi gravada; push é melhor-esforço.
async function sendPushToUser(userId, payload) {
  let rows;
  try {
    rows = getDb().prepare(
      'SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?',
    ).all(userId);
  } catch {
    return { sent: 0, failed: 0 }; // tabela ainda não migrada etc.
  }
  if (!rows.length) return { sent: 0, failed: 0 };

  const results = await Promise.allSettled(rows.map((row) => sendPush(
    { id: row.id, endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
    payload,
  )));
  let sent = 0;
  let failed = 0;
  for (const r of results) {
    if (r.status === 'fulfilled' && r.value.ok) sent++;
    else {
      failed++;
      const reason = r.status === 'rejected' ? r.reason.message : `HTTP ${r.value.status}`;
      console.warn(`[push] falha ao enviar para usuário ${userId}: ${reason}`);
    }
  }
  return { sent, failed };
}

module.exports = { getPublicKey, getVapidKeys, sendPush, sendPushToUser, encryptPayload, vapidJwt };
