'use strict';
// ============================================================
// APP CCAF — Configuração via variáveis de ambiente (.env)
// Sem dependências externas.
// ============================================================
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');

function parseEnvFile(file) {
  const out = {};
  try {
    const txt = fs.readFileSync(file, 'utf8');
    for (const line of txt.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m || line.trim().startsWith('#')) continue;
      let v = m[2].trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      out[m[1]] = v;
    }
  } catch { /* .env opcional */ }
  return out;
}

const envFile = parseEnvFile(path.join(ROOT, '.env'));

function str(key, def) { const v = process.env[key] ?? envFile[key]; return v === undefined || v === '' ? def : v; }
function int(key, def) { const v = Number(str(key, def)); return Number.isFinite(v) ? v : def; }

const config = {
  ROOT,
  PORT: int('PORT', 3000),
  HOST: str('HOST', '0.0.0.0'),
  DATA_DIR: path.resolve(ROOT, str('DATA_DIR', './data')),
  ADMIN_USERNAME: str('ADMIN_USERNAME', 'meliodas'),
  ADMIN_NAME: str('ADMIN_NAME', 'Meliodas'),
  ADMIN_EMAIL: str('ADMIN_EMAIL', ''),
  ADMIN_INITIAL_PASSWORD: str('ADMIN_INITIAL_PASSWORD', ''),
  TEMP_PASSWORD_TTL_DAYS: int('TEMP_PASSWORD_TTL_DAYS', 7),
  TOKEN_TTL_DAYS: int('TOKEN_TTL_DAYS', 30),
  MAX_UPLOAD_MB: int('MAX_UPLOAD_MB', 5),
  MAX_IMAGE_MB: int('MAX_IMAGE_MB', 2),
  // Produção: SEED_DEMO=false cria só o administrador, sem contas/dados TESTE
  SEED_DEMO: false, // uso real: nunca cria dados de demonstração
  // Web Push (VAPID). Vazias = gera uma vez e persiste em DATA_DIR/vapid.json
  VAPID_PUBLIC_KEY: str('VAPID_PUBLIC_KEY', ''),
  VAPID_PRIVATE_KEY: str('VAPID_PRIVATE_KEY', ''),
  VAPID_SUBJECT: str('VAPID_SUBJECT', 'mailto:administracao@ccaf.com.br'),
  APP_NAME: 'APP CCAF',
  APP_VERSION: '0.1.0',
};

config.DB_PATH = path.join(config.DATA_DIR, 'ccaf.db');
config.UPLOAD_DIR = path.join(config.DATA_DIR, 'uploads');

module.exports = config;
