'use strict';
// ============================================================
// APP CCAF — Geração de ícones do PWA a partir do logo oficial
// (usa o codec PNG interno — sem dependências)
// ============================================================
const fs = require('fs');
const path = require('path');
const { decodePng, compositeOver, resize, encodePng } = require('../server/lib/png');

const ROOT = path.resolve(__dirname, '..');
const logo = path.join(ROOT, 'public', 'assets', 'logo.png');
const outDir = path.join(ROOT, 'public', 'icons');
fs.mkdirSync(outDir, { recursive: true });

const NAVY = [10, 30, 60]; // #0A1E3C

const decoded = decodePng(fs.readFileSync(logo));
console.log(`Logo carregado: ${decoded.width}x${decoded.height}px`);

function makeIcon(size, file, { bg = NAVY, pad = 0.18, round = false } = {}) {
  // Compõe sobre o azul-marinho e centraliza com respiro
  const comp = compositeOver(decoded, bg);
  const inner = Math.round(size * (1 - pad * 2));
  const scaled = resize(comp, inner, inner);
  const canvas = Buffer.alloc(size * size * 3);
  for (let p = 0; p < size * size; p++) {
    canvas[p * 3] = bg[0]; canvas[p * 3 + 1] = bg[1]; canvas[p * 3 + 2] = bg[2];
  }
  const off = Math.round((size - inner) / 2);
  for (let y = 0; y < inner; y++) {
    for (let x = 0; x < inner; x++) {
      const src = (y * inner + x) * 3;
      let dst = ((y + off) * size + (x + off)) * 3;
      if (round) {
        const cx = size / 2, cy = size / 2, r = size / 2;
        const dx = x + off - cx, dy = y + off - cy;
        if (dx * dx + dy * dy > r * r) continue;
      }
      canvas[dst] = scaled.rgb[src]; canvas[dst + 1] = scaled.rgb[src + 1]; canvas[dst + 2] = scaled.rgb[src + 2];
    }
  }
  fs.writeFileSync(path.join(outDir, file), encodePng({ width: size, height: size, rgb: canvas }));
  console.log(`  ${file} (${size}x${size})`);
}

makeIcon(192, 'icon-192.png');
makeIcon(512, 'icon-512.png');
makeIcon(180, 'apple-touch-180.png');
makeIcon(32, 'favicon-32.png');

console.log('Ícones gerados em public/icons/');
