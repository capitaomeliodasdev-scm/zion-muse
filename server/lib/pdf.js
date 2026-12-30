'use strict';
// ============================================================
// APP CCAF — Gerador de PDF em JavaScript puro (sem dependências)
// Produz a Ficha Institucional do Clube e a Súmula de Partida.
// Fontes base Helvetica/Helvetica-Bold (WinAnsi), imagens embutidas
// como XObjects (FlateDecode RGB ou DCTDecode JPEG).
// Coordenadas de entrada: origem no canto superior esquerdo (pt).
// ============================================================
const zlib = require('zlib');
const { compositeOver } = require('./png');

// Larguras Helvetica (1/1000 em) — tabela padrão AFM, ASCII 32..126
const W_REG = {
  32: 278, 33: 278, 34: 355, 35: 556, 36: 556, 37: 889, 38: 667, 39: 191, 40: 333, 41: 333,
  42: 389, 43: 584, 44: 278, 45: 333, 46: 278, 47: 278, 48: 556, 49: 556, 50: 556, 51: 556,
  52: 556, 53: 556, 54: 556, 55: 556, 56: 556, 57: 556, 58: 278, 59: 278, 60: 584, 61: 584,
  62: 584, 63: 556, 64: 1015, 65: 667, 66: 667, 67: 722, 68: 722, 69: 667, 70: 611, 71: 778,
  72: 722, 73: 278, 74: 500, 75: 667, 76: 556, 77: 833, 78: 722, 79: 778, 80: 667, 81: 778,
  82: 722, 83: 667, 84: 611, 85: 722, 86: 667, 87: 944, 88: 667, 89: 667, 90: 611, 91: 278,
  92: 278, 93: 278, 94: 469, 95: 556, 96: 333, 97: 556, 98: 556, 99: 500, 100: 556, 101: 556,
  102: 278, 103: 556, 104: 556, 105: 222, 106: 222, 107: 500, 108: 222, 109: 833, 110: 556,
  111: 556, 112: 556, 113: 556, 114: 333, 115: 500, 116: 278, 117: 556, 118: 500, 119: 722,
  120: 500, 121: 500, 122: 500, 123: 334, 124: 260, 125: 334, 126: 584,
};
const W_BOLD = {
  32: 278, 33: 333, 34: 474, 35: 556, 36: 556, 37: 889, 38: 722, 39: 238, 40: 333, 41: 333,
  42: 389, 43: 584, 44: 278, 45: 333, 46: 278, 47: 278, 48: 556, 49: 556, 50: 556, 51: 556,
  52: 556, 53: 556, 54: 556, 55: 556, 56: 556, 57: 556, 58: 333, 59: 333, 60: 584, 61: 584,
  62: 584, 63: 611, 64: 975, 65: 722, 66: 722, 67: 722, 68: 722, 69: 667, 70: 611, 71: 778,
  72: 722, 73: 278, 74: 556, 75: 722, 76: 611, 77: 833, 78: 722, 79: 778, 80: 667, 81: 778,
  82: 722, 83: 667, 84: 611, 85: 722, 86: 667, 87: 944, 88: 667, 89: 667, 90: 611, 91: 333,
  92: 278, 93: 333, 94: 584, 95: 556, 96: 333, 97: 556, 98: 611, 99: 556, 100: 611, 101: 556,
  102: 333, 103: 611, 104: 611, 105: 278, 106: 278, 107: 556, 108: 278, 109: 889, 110: 611,
  111: 611, 112: 611, 113: 611, 114: 389, 115: 556, 116: 333, 117: 611, 118: 556, 119: 778,
  120: 556, 121: 556, 122: 500, 123: 389, 124: 280, 125: 389, 126: 584,
};
// Acentos/tabela alta: usa a largura do caractere base
const DEACCENT = { á: 'a', à: 'a', â: 'a', ã: 'a', ä: 'a', ç: 'c', é: 'e', è: 'e', ê: 'e', ë: 'e',
  í: 'i', ì: 'i', î: 'i', ï: 'i', ó: 'o', ò: 'o', ô: 'o', õ: 'o', ö: 'o', ú: 'u', ù: 'u', û: 'u', ü: 'u',
  Á: 'A', À: 'A', Â: 'A', Ã: 'A', Ä: 'A', Ç: 'C', É: 'E', È: 'E', Ê: 'E', Ë: 'E', Í: 'I', Ì: 'I',
  Î: 'I', Ï: 'I', Ó: 'O', Ò: 'O', Ô: 'O', Õ: 'O', Ö: 'O', Ú: 'U', Ù: 'U', Û: 'U', Ü: 'U' };
// WinAnsi para caracteres fora do Latin-1
const WINANSI_EXTRA = { '–': 0x96, '—': 0x97, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '…': 0x85, '€': 0x80 };

function charWidth(ch, bold) {
  const table = bold ? W_BOLD : W_REG;
  const code = ch.charCodeAt(0);
  if (table[code] !== undefined) return table[code];
  const base = DEACCENT[ch];
  if (base) return table[base.charCodeAt(0)] || 556;
  return 556;
}

function toWinAnsiBytes(str) {
  const bytes = [];
  for (const ch of String(str ?? '')) {
    const code = ch.charCodeAt(0);
    if (WINANSI_EXTRA[ch] !== undefined) bytes.push(WINANSI_EXTRA[ch]);
    else if (code >= 32 && code <= 255) bytes.push(code);
    else if (code === 10 || code === 13) bytes.push(32);
    else bytes.push(63); // ?
  }
  return Buffer.from(bytes);
}

function escapePdfString(bytes) {
  const out = [];
  for (const b of bytes) {
    if (b === 0x28 || b === 0x29 || b === 0x5c) out.push(0x5c);
    out.push(b);
  }
  return Buffer.from(out).toString('latin1');
}

const A4 = { width: 595.28, height: 841.89 };

class PDF {
  constructor({ width = A4.width, height = A4.height } = {}) {
    this.w = width;
    this.h = height;
    this.ops = [];
    this.images = []; // { name, w, h, stream:Buffer, filter }
  }

  _y(y) { return this.h - y; }
  _rgb(hexOrArr) {
    if (Array.isArray(hexOrArr)) return hexOrArr;
    const h = String(hexOrArr).replace('#', '');
    return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
  }

  setFill(c) { const [r, g, b] = this._rgb(c); this.ops.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg`); return this; }
  setFillColor(c) { return this.setFill(c); }
  setStroke(c, width = 1) { const [r, g, b] = this._rgb(c); this.ops.push(`${width} w`, `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG`); return this; }

  rect(x, y, w, h, { fill = true, stroke = false } = {}) {
    const op = [];
    if (fill) op.push(`${x.toFixed(2)} ${this._y(y + h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
    if (stroke) op.push(`S`);
    // Nota: stroke após fill no mesmo path exige re+ B; simplificação:
    if (fill && stroke) this.ops.push(`${x.toFixed(2)} ${this._y(y + h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re B`);
    else this.ops.push(...op);
    return this;
  }

  line(x1, y1, x2, y2, color = '#cccccc', width = 1) {
    this.setStroke(color, width);
    this.ops.push(`${x1.toFixed(2)} ${this._y(y1).toFixed(2)} m ${x2.toFixed(2)} ${this._y(y2).toFixed(2)} l S`);
    return this;
  }

  // Retângulo arredondado (curvas Bézier)
  roundRect(x, y, w, h, r = 6, { fill = true, stroke = false } = {}) {
    const k = 0.5523 * r, X = x + w, Y = this._y(y), Yb = this._y(y + h);
    const path = [
      `${(x + r).toFixed(2)} ${Yb.toFixed(2)} m`,
      `${(x + r - k).toFixed(2)} ${Yb.toFixed(2)} ${(x).toFixed(2)} ${(Yb + r - k).toFixed(2)} ${x.toFixed(2)} ${(Yb + r).toFixed(2)} c`,
      `${x.toFixed(2)} ${(Y - r + k).toFixed(2)} ${(x + r - k).toFixed(2)} ${Y.toFixed(2)} ${(x + r).toFixed(2)} ${Y.toFixed(2)} c`,
      `${(X - r + k).toFixed(2)} ${Y.toFixed(2)} ${X.toFixed(2)} ${(Y - r + k).toFixed(2)} ${X.toFixed(2)} ${(Y - r).toFixed(2)} c`,
      `${X.toFixed(2)} ${(Yb + r - k).toFixed(2)} ${(X - r + k).toFixed(2)} ${Yb.toFixed(2)} ${(X - r).toFixed(2)} ${Yb.toFixed(2)} c`,
      'h', fill && stroke ? 'B' : fill ? 'f' : 'S',
    ];
    this.ops.push(...path);
    return this;
  }

  circle(cx, cy, r, { fill = true, stroke = false } = {}) {
    const k = 0.5523 * r, y = this._y(cy);
    this.ops.push(
      `${(cx - r).toFixed(2)} ${y.toFixed(2)} m`,
      `${(cx - r).toFixed(2)} ${(y + k).toFixed(2)} ${(cx - k).toFixed(2)} ${(y + r).toFixed(2)} ${cx.toFixed(2)} ${(y + r).toFixed(2)} c`,
      `${(cx + k).toFixed(2)} ${(y + r).toFixed(2)} ${(cx + r).toFixed(2)} ${(y + k).toFixed(2)} ${(cx + r).toFixed(2)} ${y.toFixed(2)} c`,
      `${(cx + r).toFixed(2)} ${(y - k).toFixed(2)} ${(cx + k).toFixed(2)} ${(y - r).toFixed(2)} ${cx.toFixed(2)} ${(y - r).toFixed(2)} c`,
      `${(cx - k).toFixed(2)} ${(y - r).toFixed(2)} ${(cx - r).toFixed(2)} ${(y - k).toFixed(2)} ${(cx - r).toFixed(2)} ${y.toFixed(2)} c`,
      'h', fill && stroke ? 'B' : fill ? 'f' : 'S',
    );
    return this;
  }

  measure(str, size = 11, bold = false) {
    let total = 0;
    for (const ch of String(str ?? '')) total += charWidth(ch, bold);
    return total / 1000 * size;
  }

  // Texto — alinhamento left|center|right em relação a x
  text(str, x, y, { size = 11, bold = false, color = '#1b2a41', align = 'left', maxWidth = null } = {}) {
    let s = String(str ?? '');
    if (maxWidth) {
      const lines = [];
      let line = '';
      for (const word of s.split(/\s+/)) {
        const test = line ? line + ' ' + word : word;
        if (this.measure(test, size, bold) > maxWidth && line) { lines.push(line); line = word; }
        else line = test;
      }
      if (line) lines.push(line);
      let cy = y;
      for (const l of lines) { this.text(l, x, cy, { size, bold, color, align }); cy += size * 1.35; }
      return cy;
    }
    let tx = x;
    const wpt = this.measure(s, size, bold);
    if (align === 'center') tx = x - wpt / 2;
    if (align === 'right') tx = x - wpt;
    const bytes = toWinAnsiBytes(s);
    if (!bytes.length) return this;
    const [r, g, b] = this._rgb(color);
    this.ops.push(
      'BT', `/${bold ? 'F2' : 'F1'} ${size} Tf`,
      `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg`,
      `1 0 0 1 ${tx.toFixed(2)} ${this._y(y + size * 0.85).toFixed(2)} Tm`,
      `(${escapePdfString(bytes)}) Tj`, 'ET',
    );
    return this;
  }

  // Imagem: {pngDecoded:{width,height,rgb,alpha}, jpeg:Buffer, rgbImg:{width,height,rgb}, bg:[r,g,b]}
  image(img, x, y, w, h) {
    let stream, iw, ih, filter;
    if (img.jpeg) {
      stream = img.jpeg; iw = img.width; ih = img.height; filter = 'DCTDecode';
    } else {
      let src = img.rgb ? img : null;
      if (!src && img.pngDecoded) src = compositeOver(img.pngDecoded, img.bg || [255, 255, 255]);
      if (!src) throw new Error('PDF.image: imagem inválida');
      stream = zlib.deflateSync(src.rgb, { level: 6 });
      iw = src.width; ih = src.height; filter = 'FlateDecode';
    }
    const name = `Im${this.images.length + 1}`;
    this.images.push({ name, w: iw, h: ih, stream, filter });
    this.ops.push(
      'q', `${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${this._y(y + h).toFixed(2)} cm`,
      `/${name} Do`, 'Q',
    );
    return this;
  }

  build() {
    const objects = []; // índice 0 não usado; objects[n] = Buffer do objeto n
    const firstImageObj = 6;
    const contentObj = firstImageObj + this.images.length;

    // 1: Catálogo / 2: Páginas / 3: Página
    objects[1] = Buffer.from('<< /Type /Catalog /Pages 2 0 R >>');
    objects[2] = Buffer.from(`<< /Type /Pages /Kids [3 0 R] /Count 1 >>`);
    const xobjs = this.images.map((im, i) => `/${im.name} ${firstImageObj + i} 0 R`).join(' ');
    objects[3] = Buffer.from(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.w.toFixed(2)} ${this.h.toFixed(2)}] ` +
      `/Resources << /Font << /F1 4 0 R /F2 5 0 R >> /XObject << ${xobjs} >> >> /Contents ${contentObj} 0 R >>`
    );
    objects[4] = Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    objects[5] = Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    this.images.forEach((im, i) => {
      objects[firstImageObj + i] = Buffer.from(
        `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /${im.filter} /Length ${im.stream.length} >>\nstream\n`
      );
    });
    const content = Buffer.from(this.ops.join('\n'), 'latin1');
    objects[contentObj] = Buffer.from(`<< /Length ${content.length} >>\nstream\n`);

    // Montagem com offsets
    const parts = [];
    let offset = 0;
    const offsets = [];
    parts.push(Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'));
    offset = parts[0].length;
    const maxObj = contentObj;
    for (let n = 1; n <= maxObj; n++) {
      offsets[n] = offset;
      const isImage = n >= firstImageObj && n < contentObj;
      const isContent = n === contentObj;
      if (isImage) this.images[n - firstImageObj].name; // sanity
      const body = isImage
        ? Buffer.concat([objects[n], this.images[n - firstImageObj].stream, Buffer.from('\nendstream')])
        : isContent
          ? Buffer.concat([objects[n], content, Buffer.from('\nendstream')])
          : objects[n];
      const obj = Buffer.concat([Buffer.from(`${n} 0 obj\n`), body, Buffer.from('\nendobj\n')]);
      parts.push(obj);
      offset += obj.length;
    }
    let xref = `xref\n0 ${maxObj + 1}\n0000000000 65535 f \n`;
    for (let n = 1; n <= maxObj; n++) xref += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
    xref += `trailer\n<< /Size ${maxObj + 1} /Root 1 0 R >>\nstartxref\n${offset}\n%%EOF`;
    parts.push(Buffer.from(xref));
    return Buffer.concat(parts);
  }
}

module.exports = { PDF, A4 };
