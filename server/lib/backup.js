'use strict';
// ============================================================
// APP CCAF — Backup completo em .zip (banco + uploads)
// ZIP sem compressão, gerado em JS puro (zero dependências).
// ============================================================
const fs = require('fs');
const path = require('path');
const config = require('./env');
const { getDb } = require('./db');

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function zipStore(files) {
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of files) {
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8
    local.writeUInt16LE(0, 8); // store
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    chunks.push(local, nameBuf, data);

    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0x0800, 8);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(data.length, 20);
    cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(nameBuf.length, 28);
    cen.writeUInt32LE(offset, 42);
    central.push(cen, nameBuf);
    offset += local.length + nameBuf.length + data.length;
  }
  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, centralBuf, end]);
}

function collectUploads(dir, prefix, out) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectUploads(full, `${prefix}${entry.name}/`, out);
    else if (entry.isFile()) out.push({ name: prefix + entry.name, data: fs.readFileSync(full) });
  }
}

function buildBackup() {
  const db = getDb();
  const tmpDb = path.join(config.DATA_DIR, `.backup-${Date.now()}.db`);
  db.exec(`VACUUM INTO '${tmpDb.replace(/'/g, "''")}'`);
  try {
    const files = [{ name: 'ccaf.db', data: fs.readFileSync(tmpDb) }];
    collectUploads(config.UPLOAD_DIR, 'uploads/', files);
    files.push({
      name: 'LEIA-ME.txt',
      data: Buffer.from(
        'Backup APP CCAF gerado em ' + new Date().toISOString() + '\n' +
        'Restaurar: pare o servidor, coloque ccaf.db e a pasta uploads dentro da pasta de dados (DATA_DIR) e inicie.\n', 'utf8'),
    });
    return zipStore(files);
  } finally {
    try { fs.unlinkSync(tmpDb); } catch { /* ok */ }
  }
}

module.exports = { buildBackup };
