'use strict';
// ============================================================
// APP CCAF — QR Code em JS puro (byte mode, correção M)
// Implementação compacta do padrão ISO/IEC 18004, sem dependências.
// Uso: carteirinha do atleta (URL de verificação pública).
// ============================================================

// Tabelas por versão (1..9), nível M
const ECC_PER_BLOCK_M = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22];
const NUM_BLOCKS_M = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5];
const ALIGNMENT = [
  [], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
  [6, 22, 38], [6, 24, 42], [6, 26, 46],
];

function numRawDataModules(ver) {
  let result = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const numAlign = Math.floor(ver / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
    if (ver >= 7) result -= 36;
  }
  return result;
}
function numDataCodewords(ver) {
  return Math.floor(numRawDataModules(ver) / 8) - ECC_PER_BLOCK_M[ver] * NUM_BLOCKS_M[ver];
}

// Reed-Solomon sobre GF(256), polinômio primitivo 0x11D
function reedSolomonDivisor(degree) {
  const result = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < result.length; j++) {
      result[j] = gfMultiply(result[j], root);
      if (j + 1 < result.length) result[j] ^= result[j + 1];
    }
    root = gfMultiply(root, 0x02);
  }
  return result;
}
function reedSolomonRemainder(data, divisor) {
  const result = new Array(divisor.length).fill(0);
  for (const b of data) {
    const factor = b ^ result.shift();
    result.push(0);
    divisor.forEach((coef, i) => { result[i] ^= gfMultiply(coef, factor); });
  }
  return result;
}
function gfMultiply(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11D);
    if (((y >>> i) & 1) !== 0) z ^= x;
  }
  return z & 0xFF;
}

function getBit(x, i) { return ((x >>> i) & 1) !== 0; }

function encodeDataCodewords(bytes, ver) {
  const capacityBits = numDataCodewords(ver) * 8;
  const bits = [];
  const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push(getBit(val, i) ? 1 : 0); };
  push(0b0100, 4); // byte mode
  push(bytes.length, ver <= 9 ? 8 : 16);
  for (const b of bytes) push(b, 8);
  // terminador + alinhamento + bytes de preenchimento
  const terminator = Math.min(4, capacityBits - bits.length);
  for (let i = 0; i < terminator; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  for (let pad = 0xEC; bits.length < capacityBits; pad ^= 0xEC ^ 0x11) push(pad, 8);
  const out = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    out.push(byte);
  }
  return out;
}

function addEccAndInterleave(data, ver) {
  const numBlocks = NUM_BLOCKS_M[ver];
  const eccLen = ECC_PER_BLOCK_M[ver];
  const rawCodewords = Math.floor(numRawDataModules(ver) / 8);
  const numShortBlocks = numBlocks - rawCodewords % numBlocks;
  const shortBlockLen = Math.floor(rawCodewords / numBlocks);
  const divisor = reedSolomonDivisor(eccLen);
  const blocks = [];
  let k = 0;
  for (let i = 0; i < numBlocks; i++) {
    const datLen = shortBlockLen - eccLen + (i >= numShortBlocks ? 1 : 0);
    const block = data.slice(k, k + datLen);
    k += datLen;
    const ecc = reedSolomonRemainder(block, divisor);
    if (i < numShortBlocks) block.push(0);
    blocks.push(block.concat(ecc));
  }
  const result = [];
  for (let i = 0; i < blocks[0].length; i++) {
    blocks.forEach((block, j) => {
      if (i !== shortBlockLen - eccLen || j >= numShortBlocks) result.push(block[i]);
    });
  }
  return result;
}

function makeMatrix(ver, dataCodewords, mask) {
  const size = ver * 4 + 17;
  const modules = Array.from({ length: size }, () => new Array(size).fill(false));
  const isFunction = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, dark) => {
    if (x >= 0 && x < size && y >= 0 && y < size) {
      modules[y][x] = dark;
      isFunction[y][x] = true;
    }
  };
  // padrões de temporização
  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  // localizadores
  const finder = (x, y) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const dist = Math.max(Math.abs(dx), Math.abs(dy));
      set(x + dx, y + dy, dist !== 2 && dist !== 4);
    }
  };
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  // alinhamento
  const align = ALIGNMENT[ver];
  for (const a of align) for (const b of align) {
    if (!((a === align[0] && b === align[0]) ||
          (a === align[0] && b === align[align.length - 1]) ||
          (a === align[align.length - 1] && b === align[0]))) {
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        set(b + dx, a + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
  }
  // bits de formato (reserva) + versão
  const drawFormat = (maskBits) => {
    const data = 0b00 << 3 | maskBits; // nível M = 00
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = (data << 10 | rem) ^ 0x5412;
    const get = (i) => getBit(bits, i);
    for (let i = 0; i <= 5; i++) set(8, i, get(i));
    set(8, 7, get(6)); set(8, 8, get(7)); set(7, 8, get(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, get(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, get(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, get(i));
    set(8, size - 8, true);
  };
  drawFormat(0);
  if (ver >= 7) {
    let rem = ver;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
    const bits = ver << 12 | rem;
    for (let i = 0; i < 18; i++) {
      const dark = getBit(bits, i);
      set(size - 11 + i % 3, Math.floor(i / 3), dark);
      set(Math.floor(i / 3), size - 11 + i % 3, dark);
    }
  }
  // dados em zigue-zague
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFunction[y][x] && i < dataCodewords.length * 8) {
          modules[y][x] = getBit(dataCodewords[i >>> 3], 7 - (i & 7));
          i++;
        }
      }
    }
  }
  // máscara
  const maskFn = [
    (x, y) => (x + y) % 2 === 0,
    (x, y) => y % 2 === 0,
    (x, y) => x % 3 === 0,
    (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
    (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
    (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0,
    (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0,
  ][mask];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (!isFunction[y][x] && maskFn(x, y)) modules[y][x] = !modules[y][x];
  }
  drawFormat(mask);
  return modules;
}

function penalty(modules) {
  const size = modules.length;
  let score = 0;
  const runHistory = new Array(7).fill(0);
  const evaluate = (get) => {
    let s = 0, runColor = false, runLen = 0;
    const hist = new Array(7).fill(0);
    const addHistory = (len) => {
      if (hist[0] === 0) len += size;
      hist.pop(); hist.unshift(len);
    };
    const countPatterns = () => {
      const n = hist[1];
      const core = n > 0 && hist[2] === n && hist[3] === n * 3 && hist[4] === n && hist[5] === n;
      return (core && hist[0] >= n * 4 && hist[6] >= n ? 1 : 0)
           + (core && hist[6] >= n * 4 && hist[0] >= n ? 1 : 0);
    };
    for (let i = 0; i < size; i++) {
      if (get(i) === runColor) {
        runLen++;
        if (runLen === 5) s += 3;
        else if (runLen > 5) s++;
      } else {
        addHistory(runLen);
        if (!runColor) s += countPatterns() * 40;
        runColor = get(i);
        runLen = 1;
      }
    }
    if (runColor) { addHistory(runLen); s += countPatterns() * 40; }
    return s;
  };
  for (let y = 0; y < size; y++) score += evaluate((x) => modules[y][x]);
  for (let x = 0; x < size; x++) score += evaluate((y) => modules[y][x]);
  for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) {
    const c = modules[y][x];
    if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) score += 3;
  }
  let dark = 0;
  modules.forEach(row => row.forEach(v => { if (v) dark++; }));
  const total = size * size;
  const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
  score += k * 10;
  return score;
}

// Retorna matriz booleana (true = módulo escuro), sem margem
function qrMatrix(text, forceMask = null) {
  const bytes = [...Buffer.from(text, 'utf8')];
  let ver = 1;
  while (ver <= 9 && bytes.length > numDataCodewords(ver) - 2) ver++;
  if (ver > 9) throw new Error('Texto longo demais para o QR');
  const data = encodeDataCodewords(bytes, ver);
  const codewords = addEccAndInterleave(data, ver);
  if (forceMask !== null) return { version: ver, modules: makeMatrix(ver, codewords, forceMask) };
  let best = null, bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const modules = makeMatrix(ver, codewords, mask);
    const s = penalty(modules);
    if (s < bestScore) { bestScore = s; best = modules; }
  }
  return { version: ver, modules: best };
}

// SVG do QR com margem de 4 módulos
function qrSvg(text, { size = 220, dark = '#0A1E3C', light = '#FFFFFF' } = {}) {
  const { modules } = qrMatrix(text);
  const n = modules.length;
  const total = n + 8;
  let path = '';
  modules.forEach((row, y) => row.forEach((v, x) => {
    if (v) path += `M${x + 4} ${y + 4}h1v1h-1z`;
  }));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${total} ${total}" role="img" aria-label="QR Code"><rect width="${total}" height="${total}" fill="${light}"/><path d="${path}" fill="${dark}"/></svg>`;
}

module.exports = { qrMatrix, qrSvg };
