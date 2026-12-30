'use strict';
// ============================================================
// APP CCAF — Senhas: hash scrypt (nativo do Node), sem dependências
// As senhas nunca são armazenadas nem registradas em log.
// ============================================================
const crypto = require('crypto');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { hash, salt };
}

function verifyPassword(password, hash, salt) {
  try {
    const test = crypto.scryptSync(String(password), salt, 64);
    return crypto.timingSafeEqual(test, Buffer.from(hash, 'hex'));
  } catch {
    return false;
  }
}

// Política de senha: mínimo 8 caracteres, ao menos 1 letra e 1 número
function passwordPolicyOk(pw) {
  const s = String(pw || '');
  return s.length >= 8 && /[A-Za-z]/.test(s) && /[0-9]/.test(s);
}

// Geração de credencial temporária forte (sem caracteres ambíguos)
const TEMP_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
function generateTempPassword() {
  let pw = '';
  for (let i = 0; i < 12; i++) pw += TEMP_CHARS[crypto.randomInt(TEMP_CHARS.length)];
  if (!/[0-9]/.test(pw)) pw = pw.slice(0, 11) + '7';
  if (!/[A-Za-z]/.test(pw)) pw = 'K' + pw.slice(1);
  return pw;
}

function randomToken() {
  return crypto.randomBytes(32).toString('hex');
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

module.exports = { hashPassword, verifyPassword, passwordPolicyOk, generateTempPassword, randomToken, sha256 };
