'use strict';
// ============================================================
// APP CCAF — Central de Mensagens (interna, sem WhatsApp/e-mail)
// Comunicações permitidas:
//   CCAF (admin/auxiliar) <-> dirigentes e jogadores (qualquer clube)
//   Dirigente <-> jogadores do PRÓPRIO clube
// Bloqueado: dirigente de clubes diferentes entre si, jogador<->jogador
// ============================================================
const fs = require('fs');
const path = require('path');
const { getDb } = require('../lib/db');
const { nowISO, sniffMime, MIME_EXT, randomHex, escapeLike } = require('../lib/util');
const audit = require('../lib/audit');
const { notify } = require('../lib/notify');
const { HttpError } = require('../lib/http');
const config = require('../lib/env');

function userRow(id) { return getDb().prepare('SELECT * FROM users WHERE id = ?').get(id); }

// Regras de comunicação (controle de acesso às conversas)
function canMessage(sender, recipient) {
  if (!recipient || recipient.status !== 'ativo') return false;
  if (sender.id === recipient.id) return false;
  if (sender.role === 'admin' || sender.role === 'auxiliar') return true;
  if (sender.role === 'dirigente') {
    if (recipient.role === 'admin' || recipient.role === 'auxiliar') return true;
    if (recipient.role === 'dirigente') return recipient.club_id === sender.club_id;
    if (recipient.role === 'jogador') return recipient.club_id === sender.club_id;
    return false;
  }
  if (sender.role === 'jogador') {
    if (recipient.role === 'admin' || recipient.role === 'auxiliar') return true;
    if (recipient.role === 'dirigente') return recipient.club_id === sender.club_id;
    return false; // jogador não conversa com jogador
  }
  return false;
}

function partnerPublic(u) {
  return { id: u.id, ccaf_id: u.ccaf_id, full_name: u.full_name, role: u.role, club_id: u.club_id || null };
}

function saveAttachment(dataBase64, name) {
  let buf;
  try { buf = Buffer.from(String(dataBase64 || ''), 'base64'); } catch { buf = null; }
  const mime = sniffMime(buf);
  if (!mime || !['image/png', 'image/jpeg', 'application/pdf'].includes(mime)) {
    throw new HttpError(400, 'anexo_invalido', 'Anexo inválido. Envie imagens (PNG/JPEG) ou PDF.');
  }
  if (buf.length > config.MAX_UPLOAD_MB * 1024 * 1024) {
    throw new HttpError(413, 'arquivo_grande', `Anexo acima de ${config.MAX_UPLOAD_MB} MB.`);
  }
  const rel = `messages/${randomHex(12)}.${MIME_EXT[mime]}`;
  fs.writeFileSync(path.join(config.UPLOAD_DIR, rel), buf);
  return { rel, name: String(name || 'anexo').slice(0, 120), mime };
}

function mapMessage(m, forUserId) {
  return {
    id: m.id, sender_id: m.sender_id, recipient_id: m.recipient_id,
    body: m.body || null,
    attachment: m.attachment_path ? { name: m.attachment_name, mime: m.attachment_mime, url: `/api/v1/messages/attachments/${m.id}` } : null,
    sent_at: m.sent_at,
    read_at: m.read_at || null,
    mine: m.sender_id === forUserId,
  };
}

function register(app) {
  // ---- Contatos permitidos (nova conversa) ----
  app.get('/api/v1/messages/contacts', (ctx) => {
    const db = getDb();
    const u = ctx.user;
    const q = ctx.query.q ? `%${escapeLike(ctx.query.q)}%` : null;
    let rows = [];
    if (u.role === 'admin' || u.role === 'auxiliar') {
      rows = db.prepare(`SELECT * FROM users WHERE status='ativo' AND id != ? ORDER BY full_name LIMIT 200`).all(u.id);
    } else if (u.role === 'dirigente') {
      rows = db.prepare(`SELECT * FROM users WHERE status='ativo' AND id != ?
        AND (role IN ('admin','auxiliar') OR (club_id = ?)) ORDER BY role, full_name LIMIT 200`).all(u.id, u.club_id ?? -1);
    } else if (u.role === 'jogador') {
      rows = db.prepare(`SELECT * FROM users WHERE status='ativo' AND id != ?
        AND (role IN ('admin','auxiliar') OR (role='dirigente' AND club_id = ?)) ORDER BY role, full_name LIMIT 200`).all(u.id, u.club_id ?? -1);
    }
    // Filtra por regra real (ex.: dirigente não vê dirigente de outro clube já filtrado por club_id, mas valida mesmo assim)
    let out = rows.filter(r => canMessage(u, r));
    if (q) out = out.filter(r => r.full_name.toLowerCase().includes(String(ctx.query.q).toLowerCase()) || r.ccaf_id.toLowerCase().includes(String(ctx.query.q).toLowerCase()));
    return out.map(partnerPublic);
  });

  // ---- Não lidas ----
  app.get('/api/v1/messages/unread-count', (ctx) => {
    const c = getDb().prepare('SELECT COUNT(*) AS c FROM messages WHERE recipient_id = ? AND read_at IS NULL').get(ctx.user.id).c;
    return { count: c };
  });

  // ---- Conversas ----
  app.get('/api/v1/messages/conversations', (ctx) => {
    const db = getDb();
    const rows = db.prepare(`SELECT * FROM messages WHERE sender_id = ? OR recipient_id = ? ORDER BY sent_at DESC LIMIT 800`)
      .all(ctx.user.id, ctx.user.id);
    const byPartner = new Map();
    for (const m of rows) {
      const pid = m.sender_id === ctx.user.id ? m.recipient_id : m.sender_id;
      if (!byPartner.has(pid)) {
        byPartner.set(pid, {
          partner_id: pid,
          last_message: mapMessage(m, ctx.user.id),
          unread: 0,
        });
      }
      const conv = byPartner.get(pid);
      if (m.recipient_id === ctx.user.id && !m.read_at) conv.unread += 1;
    }
    const out = [];
    for (const [pid, conv] of byPartner) {
      const p = userRow(pid);
      if (!p) continue;
      out.push({ ...conv, partner: partnerPublic(p) });
    }
    out.sort((a, b) => (b.last_message.sent_at || '').localeCompare(a.last_message.sent_at || ''));
    return out;
  });

  // ---- Histórico com um usuário (marca como lidas) ----
  app.get('/api/v1/messages/with/:userId', (ctx) => {
    const db = getDb();
    const partner = userRow(parseInt(ctx.params.userId, 10));
    if (!partner) throw new HttpError(404, 'nao_encontrado', 'Usuário não encontrado.');
    const limit = Math.min(100, parseInt(ctx.query.limit || '50', 10) || 50);
    const before = ctx.query.before_id ? parseInt(ctx.query.before_id, 10) : null;
    let sql = `SELECT * FROM messages WHERE ((sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?))`;
    const params = [ctx.user.id, partner.id, partner.id, ctx.user.id];
    if (before) { sql += ' AND id < ?'; params.push(before); }
    sql += ' ORDER BY id DESC LIMIT ?'; params.push(limit);
    const rows = db.prepare(sql).all(...params).reverse();
    // Marca recebidas como lidas
    db.prepare(`UPDATE messages SET read_at = ? WHERE recipient_id = ? AND sender_id = ? AND read_at IS NULL`)
      .run(nowISO(), ctx.user.id, partner.id);
    return { partner: partnerPublic(partner), messages: rows.map(m => mapMessage(m, ctx.user.id)) };
  });

  // ---- Enviar mensagem ----
  app.post('/api/v1/messages', (ctx) => {
    const db = getDb();
    const b = ctx.body || {};
    const recipient = userRow(parseInt(b.recipient_id, 10));
    if (!recipient) throw new HttpError(404, 'nao_encontrado', 'Destinatário não encontrado.');
    if (!canMessage(ctx.user, recipient)) {
      throw new HttpError(403, 'conversa_nao_permitida', 'Comunicação não permitida entre estes perfis. Consulte as regras da Central de Mensagens.');
    }
    const body = String(b.body || '').trim();
    let att = null;
    if (b.attachment && b.attachment.data_base64) {
      att = saveAttachment(b.attachment.data_base64, b.attachment.name);
    }
    if (!body && !att) throw new HttpError(400, 'mensagem_vazia', 'Escreva uma mensagem ou anexe um arquivo.');
    const info = db.prepare(`INSERT INTO messages (sender_id, recipient_id, body, attachment_path, attachment_name, attachment_mime, sent_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(ctx.user.id, recipient.id, body || null, att ? att.rel : null, att ? att.name : null, att ? att.mime : null, nowISO());
    audit.log(ctx.user.id, 'mensagem.enviada', 'messages', info.lastInsertRowid, {
      destinatario: recipient.ccaf_id, perfil: recipient.role, com_anexo: !!att,
    }, ctx.ip);
    notify(recipient.id, {
      type: 'mensagem', title: `Nova mensagem de ${ctx.user.full_name}`,
      body: body ? body.slice(0, 120) : (att ? `Anexo: ${att.name}` : ''),
      link: `#/mensagens/${ctx.user.id}`,
    });
    const m = db.prepare('SELECT * FROM messages WHERE id = ?').get(info.lastInsertRowid);
    return mapMessage(m, ctx.user.id);
  });

  // ---- Baixar anexo (apenas participantes da conversa) ----
  app.get('/api/v1/messages/attachments/:id', (ctx) => {
    const db = getDb();
    const m = db.prepare('SELECT * FROM messages WHERE id = ?').get(parseInt(ctx.params.id, 10));
    if (!m || !m.attachment_path) throw new HttpError(404, 'nao_encontrado', 'Anexo não encontrado.');
    if (m.sender_id !== ctx.user.id && m.recipient_id !== ctx.user.id) {
      throw new HttpError(403, 'sem_permissao', 'Você não participa desta conversa.');
    }
    const file = path.join(config.UPLOAD_DIR, m.attachment_path);
    if (!file.startsWith(path.join(config.UPLOAD_DIR)) || !fs.existsSync(file)) {
      throw new HttpError(404, 'nao_encontrado', 'Arquivo não encontrado.');
    }
    ctx.file(fs.readFileSync(file), m.attachment_mime, { filename: m.attachment_name, inline: m.attachment_mime.startsWith('image/') });
  });
}

module.exports = { register, canMessage };
