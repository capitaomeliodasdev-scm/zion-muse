'use strict';
// ============================================================
// APP CCAF — Servidor (Node puro, zero dependências)
// API REST versionada /api/v1 + front-end PWA estático.
// ============================================================
const http = require('http');
const fs = require('fs');
const path = require('path');
const config = require('./lib/env');
const { getDb, migrate } = require('./lib/db');
const { createApp, HttpError } = require('./lib/http');
const { seedIfEmpty } = require('./seed');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.webp': 'image/webp', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2', '.woff': 'font/woff',
};

function securityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
}

// Arquivos estáticos (front-end PWA)
function serveStatic(req, res, pathname) {
  const publicDir = path.join(config.ROOT, 'public');
  let rel = pathname === '/' ? '/index.html' : pathname;
  // Hardening: recusa dotfiles (ex.: /.env, /.git) em qualquer segmento
  if (rel.split('/').some(seg => seg.startsWith('.'))) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'rota_nao_encontrada', message: 'Recurso não encontrado.' }));
    return;
  }
  const file = path.normalize(path.join(publicDir, rel));
  if (!file.startsWith(publicDir)) { res.writeHead(403); res.end('Proibido'); return; }
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    // SPA: rota desconhecida entrega o shell
    if (!req.url.startsWith('/api/')) {
      const shell = path.join(publicDir, 'index.html');
      securityHeaders(res);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(fs.readFileSync(shell));
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'rota_nao_encontrada', message: 'Recurso não encontrado.' }));
    return;
  }
  const ext = path.extname(file).toLowerCase();
  securityHeaders(res);
  // Código do app (html/js/css) sempre revalidado; imagens podem cachear
  const isCode = ['.html', '.js', '.mjs', '.css', '.webmanifest'].includes(ext) || pathname === '/sw.js';
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': isCode ? 'no-cache' : 'public, max-age=86400',
  });
  res.end(fs.readFileSync(file));
}

// Mídia (escudos e fotos — URLs com nome aleatório; documentos de
// mensagens passam por endpoint autenticado dedicado)
function registerMedia(app) {
  app.get('/api/v1/media/:folder/:file', { auth: false }, (ctx) => {
    const folder = ctx.params.folder;
    const file = ctx.params.file;
    if (!['clubs', 'players'].includes(folder) || !/^[a-f0-9]+\.(png|jpg|jpeg|webp)$/.test(file)) {
      throw new HttpError(404, 'nao_encontrado', 'Recurso não encontrado.');
    }
    const full = path.join(config.UPLOAD_DIR, folder, file);
    if (!fs.existsSync(full)) throw new HttpError(404, 'nao_encontrado', 'Recurso não encontrado.');
    const ext = path.extname(full).toLowerCase();
    ctx.file(fs.readFileSync(full), MIME[ext] || 'application/octet-stream', { inline: true });
  });
}

function createHandler() {
  // Banco: migra + seed inicial (se vazio)
  migrate();
  seedIfEmpty();

  const app = createApp();
  app.get('/api/health', { auth: false }, (ctx) => ctx.send({ ok: true, app: 'APP CCAF', versao: config.APP_VERSION, horario: new Date().toISOString() }));
  // Front usa pra saber se mostra credenciais TESTE (só em demonstração)
  app.get('/api/v1/config', { auth: false }, (ctx) => ctx.send({ demo: config.SEED_DEMO }));

  require('./routes/auth').register(app);
  require('./routes/users').register(app);
  require('./routes/clubs').register(app);
  require('./routes/players').register(app);
  require('./routes/competitions').register(app);
  require('./routes/matches').register(app);
  require('./routes/messages').register(app);
  require('./routes/requests').register(app);
  require('./routes/notifications').register(app);
  require('./routes/dashboard').register(app);
  require('./routes/admin').register(app);
  if (!process.env.VERCEL) require('./routes/admin').scheduleAutoBackup();
  require('./routes/push').register(app);
  require('./routes/public').register(app);
  registerMedia(app);
  const { ASSETS } = require('./lib/embedded-assets');
  for (const route of Object.keys(ASSETS)) {
    app.get(route, { auth: false }, (ctx) =>
      ctx.file(Buffer.from(ASSETS[route], 'base64'), 'image/png', { inline: true }));
  }

  return async (req, res) => {
    securityHeaders(res);
    const u = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = u.pathname;
    const query = Object.fromEntries(u.searchParams.entries());

    if (pathname.startsWith('/api/') || pathname === '/publico' || pathname.startsWith('/publico/') || pathname.startsWith('/assets/') || pathname.startsWith('/icons/')) {
      try {
        await app.dispatch(req, res, pathname, query);
      } catch (e) {
        if (res.writableEnded) return;
        if (e instanceof HttpError) {
          res.writeHead(e.status, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: e.code, message: e.message }));
        } else {
          console.error('[erro]', req.method, pathname, e);
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'erro_interno', message: 'Erro interno do servidor.' }));
        }
      }
      return;
    }
    serveStatic(req, res, pathname);
  };
}

function start() {
  const server = http.createServer(createHandler());
  server.listen(config.PORT, config.HOST, () => {
    console.log('==========================================================');
    console.log(`  APP CCAF v${config.APP_VERSION} — Gestão esportiva da Confederação`);
    console.log(`  Servidor:      http://localhost:${config.PORT}`);
    console.log(`  Banco:         ${config.DB_PATH}`);
    console.log(`  Uploads:       ${config.UPLOAD_DIR}`);
    console.log('==========================================================');
  });
}

if (require.main === module) start();
module.exports = { start, createHandler };
