'use strict';
// APP CCAF — TOTP (RFC 6238) em JS puro, sem dependências
const crypto = require('crypto');

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32Encode(buf) {
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
function base32Decode(str) {
  const clean = String(str).toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 0xFF); bits -= 8; }
  }
  return Buffer.from(out);
}

function generateSecret() { return base32Encode(crypto.randomBytes(20)); }

function totpCode(secret, timeMs = Date.now()) {
  const counter = Math.floor(timeMs / 30000);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', base32Decode(secret)).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0F;
  const code = ((hmac[offset] & 0x7F) << 24) | (hmac[offset + 1] << 16)
    | (hmac[offset + 2] << 8) | hmac[offset + 3];
  return String(code % 1000000).padStart(6, '0');
}

function verifyTotp(secret, code) {
  const clean = String(code || '').replace(/\D/g, '');
  if (clean.length !== 6) return false;
  for (const drift of [-30000, 0, 30000]) {
    if (crypto.timingSafeEqual(Buffer.from(totpCode(secret, Date.now() + drift)), Buffer.from(clean))) return true;
  }
  return false;
}

module.exports = { generateSecret, totpCode, verifyTotp, base32Encode, base32Decode };
