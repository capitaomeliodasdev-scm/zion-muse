'use strict';
// ============================================================
// APP CCAF — Codec PNG em JavaScript puro (sem dependências)
// Decodifica PNG (8 bits, sem entrelaçamento) para RGB/alfa,
// redimensiona (bilinear), compõe sobre cor de fundo e codifica
// PNG RGB. Usado para gerar ícones do PWA e embutir imagens no PDF.
// ============================================================
const zlib = require('zlib');

// ---------- CRC32 (para codificação) ----------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ---------- Decodificação ----------
function decodePng(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(SIG)) throw new Error('PNG: assinatura inválida');

  let width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  let plte = null, trns = null;
  const idat = [];
  let o = 8;
  while (o + 8 <= buf.length) {
    const len = buf.readUInt32BE(o);
    const type = buf.subarray(o + 4, o + 8).toString('latin1');
    const data = buf.subarray(o + 8, o + 8 + len);
    o += 12 + len;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'PLTE') plte = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  if (bitDepth !== 8) throw new Error('PNG: apenas 8 bits por canal é suportado');
  if (interlace !== 0) throw new Error('PNG: imagens entrelaçadas não são suportadas');

  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`PNG: tipo de cor ${colorType} não suportado`);

  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const pixels = Buffer.alloc(width * height * channels);
  let prev = Buffer.alloc(stride);
  let src = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[src++];
    const row = raw.subarray(src, src + stride);
    src += stride;
    const out = pixels.subarray(y * stride, (y + 1) * stride);
    for (let i = 0; i < stride; i++) {
      const x = row[i];
      const a = i >= channels ? out[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      let v;
      switch (filter) {
        case 0: v = x; break;
        case 1: v = x + a; break;
        case 2: v = x + b; break;
        case 3: v = x + ((a + b) >> 1); break;
        case 4: {
          const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
          v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
          break;
        }
        default: throw new Error(`PNG: filtro ${filter} inválido`);
      }
      out[i] = v & 0xff;
    }
    prev = out;
  }

  // Converte para RGB + alfa
  const rgb = Buffer.alloc(width * height * 3);
  const alpha = (colorType === 4 || colorType === 6 || (colorType === 3 && trns)) ? Buffer.alloc(width * height) : null;
  for (let p = 0; p < width * height; p++) {
    const i = p * channels, j = p * 3;
    if (colorType === 0) { const g = pixels[i]; rgb[j] = g; rgb[j + 1] = g; rgb[j + 2] = g; }
    else if (colorType === 2) { rgb[j] = pixels[i]; rgb[j + 1] = pixels[i + 1]; rgb[j + 2] = pixels[i + 2]; }
    else if (colorType === 4) { const g = pixels[i]; rgb[j] = g; rgb[j + 1] = g; rgb[j + 2] = g; alpha[p] = pixels[i + 1]; }
    else if (colorType === 6) { rgb[j] = pixels[i]; rgb[j + 1] = pixels[i + 1]; rgb[j + 2] = pixels[i + 2]; alpha[p] = pixels[i + 3]; }
    else if (colorType === 3) {
      const idx = pixels[i] * 3;
      rgb[j] = plte[idx]; rgb[j + 1] = plte[idx + 1]; rgb[j + 2] = plte[idx + 2];
      if (alpha) alpha[p] = trns && pixels[i] < trns.length ? trns[pixels[i]] : 255;
    }
  }
  return { width, height, rgb, alpha };
}

// ---------- Operações ----------
// Compõe a imagem (com alfa) sobre uma cor de fundo -> RGB puro
function compositeOver(img, [br, bg, bb]) {
  const { width, height, rgb, alpha } = img;
  const out = Buffer.alloc(width * height * 3);
  for (let p = 0; p < width * height; p++) {
    const a = alpha ? alpha[p] / 255 : 1;
    const j = p * 3;
    out[j] = Math.round(rgb[j] * a + br * (1 - a));
    out[j + 1] = Math.round(rgb[j + 1] * a + bg * (1 - a));
    out[j + 2] = Math.round(rgb[j + 2] * a + bb * (1 - a));
  }
  return { width, height, rgb: out };
}

// Redimensionamento bilinear (RGB)
function resize(img, nw, nh) {
  const { width: sw, height: sh, rgb } = img;
  if (sw === nw && sh === nh) return { width: nw, height: nh, rgb: Buffer.from(rgb) };
  const out = Buffer.alloc(nw * nh * 3);
  for (let y = 0; y < nh; y++) {
    const fy = Math.min(sh - 1, (y + 0.5) * sh / nh - 0.5);
    const y0 = Math.floor(fy), y1 = Math.min(sh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < nw; x++) {
      const fx = Math.min(sw - 1, (x + 0.5) * sw / nw - 0.5);
      const x0 = Math.floor(fx), x1 = Math.min(sw - 1, x0 + 1), tx = fx - x0;
      const j = (y * nw + x) * 3;
      for (let c = 0; c < 3; c++) {
        const p00 = rgb[(y0 * sw + x0) * 3 + c], p10 = rgb[(y0 * sw + x1) * 3 + c];
        const p01 = rgb[(y1 * sw + x0) * 3 + c], p11 = rgb[(y1 * sw + x1) * 3 + c];
        out[j + c] = Math.round(p00 * (1 - tx) * (1 - ty) + p10 * tx * (1 - ty) + p01 * (1 - tx) * ty + p11 * tx * ty);
      }
    }
  }
  return { width: nw, height: nh, rgb: out };
}

// ---------- Codificação PNG RGB ----------
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng({ width, height, rgb }) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8 bits, RGB
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filtro None
    rgb.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- Dimensões de JPEG (para embutir no PDF) ----------
function jpegSize(buf) {
  let o = 2;
  while (o + 9 < buf.length) {
    if (buf[o] !== 0xff) { o++; continue; }
    const marker = buf[o + 1];
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: buf.readUInt16BE(o + 5), width: buf.readUInt16BE(o + 7) };
    }
    o += 2 + buf.readUInt16BE(o + 2);
  }
  throw new Error('JPEG: dimensões não encontradas');
}

module.exports = { decodePng, compositeOver, resize, encodePng, jpegSize };
