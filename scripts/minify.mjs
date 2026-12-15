// Minifier konservatif tanpa dependensi (S-3, Fase 2 web).
// Dipakai build-worker.mjs untuk meminify aset JS/CSS yang dibundel ke
// dist/server/index.js (satu-satunya jalur serving — scripts/start.mjs
// melayani semua aset lewat bundel worker itu, bukan dari disk).
// Aturan keselamatan — JANGAN dilonggarkan tanpa uji:
// - Komentar dihapus, whitespace dirapatkan, TAPI struktur baris dipertahankan
//   (satu \n per baris sumber): ASI, `return\n{`, `a\n++b`, dan regex
//   `a / /re/` semuanya selamat karena baris tidak pernah digabung.
// - Spasi antar token hanya dihapus bila penggabungannya tidak membentuk
//   token lain (`a + +b` tetap `a + +b`, bukan `a++b`).
// - String, template literal (termasuk ${}), dan regex literal dipindai
//   sebagai token utuh — komentar di dalamnya tidak pernah dihapus.
// Validasi: `node scripts/minify.mjs --check` (node --check tiap hasil)
// + `npm test` (tes mengimpor bundel worker hasil build).

const WORD_AFTER_REGEX = new Set([
  'return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void',
  'case', 'throw', 'else', 'do', 'yield', 'await',
]);

function isIdStart(c) {
  return (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || c === '_' || c === '$' || c.charCodeAt(0) >= 128;
}
function isIdChar(c) {
  return isIdStart(c) || (c >= '0' && c <= '9');
}
function isDigit(c) { return c >= '0' && c <= '9'; }

// Pindai satu token mulai di posisi i. Mengembalikan {t, s, next}.
// t: 'word' | 'num' | 'str' | 'tpl' | 'regex' | 'punct'
function scanToken(src, i, prev) {
  const n = src.length;
  const c = src[i];
  // String '...' / "..."
  if (c === "'" || c === '"') {
    let j = i + 1;
    while (j < n) {
      if (src[j] === '\\') { j += 2; continue; }
      if (src[j] === c) { j++; break; }
      if (src[j] === '\n') break; // string tak tertutup: berhenti (kode sumber valid tak punya ini)
      j++;
    }
    return { t: 'str', s: src.slice(i, j), next: j };
  }
  // Template literal `...` — ${} dipindai rekursif sebagai token.
  if (c === '`') {
    let j = i + 1;
    let out = '`';
    while (j < n) {
      const ch = src[j];
      if (ch === '\\') { out += src.slice(j, j + 2); j += 2; continue; }
      if (ch === '`') { out += '`'; j++; break; }
      if (ch === '$' && src[j + 1] === '{') {
        // Pindai ekspresi ${ ... } sampai } penyeimbang.
        let k = j + 2;
        let depth = 1;
        let expr = '';
        let prevExpr = null;
        while (k < n && depth > 0) {
          const tk = scanTokenLoose(src, k, prevExpr);
          if (!tk) { k++; continue; }
          if (tk.t === 'gap') { expr += tk.s; k = tk.next; continue; }
          if (tk.t === 'punct' && tk.s === '{') depth++;
          if (tk.t === 'punct' && tk.s === '}') {
            depth--;
            if (depth === 0) { k = tk.next; break; }
          }
          expr += tk.s;
          prevExpr = tk;
          k = tk.next;
        }
        out += '${' + expr + '}';
        j = k;
        continue;
      }
      out += ch;
      j++;
    }
    return { t: 'tpl', s: out, next: j };
  }
  // Angka (desimal, .5, hex, eksponen, bigint, pemisah _)
  if (isDigit(c) || (c === '.' && isDigit(src[i + 1] || ''))) {
    let j = i;
    if (src[j] === '0' && /[xXoObB]/.test(src[j + 1] || '')) {
      j += 2;
      while (j < n && /[0-9a-fA-F_]/.test(src[j])) j++;
    } else {
      while (j < n && (isDigit(src[j]) || src[j] === '_')) j++;
      if (src[j] === '.' && isDigit(src[j + 1] || '')) {
        j++;
        while (j < n && (isDigit(src[j]) || src[j] === '_')) j++;
      }
      if (src[j] === 'e' || src[j] === 'E') {
        let k = j + 1;
        if (src[k] === '+' || src[k] === '-') k++;
        if (isDigit(src[k] || '')) {
          j = k;
          while (j < n && (isDigit(src[j]) || src[j] === '_')) j++;
        }
      }
    }
    if (src[j] === 'n') j++;
    return { t: 'num', s: src.slice(i, j), next: j };
  }
  // Identifier / kata kunci
  if (isIdStart(c)) {
    let j = i + 1;
    while (j < n && isIdChar(src[j])) j++;
    return { t: 'word', s: src.slice(i, j), next: j };
  }
  // Regex atau bagi — diputuskan dari token sebelumnya.
  if (c === '/') {
    const regexOk = !prev
      || (prev.t === 'word' && WORD_AFTER_REGEX.has(prev.s))
      || (prev.t === 'punct' && ![')', ']', '}', '++', '--'].includes(prev.s));
    if (regexOk) {
      let j = i + 1;
      let inClass = false;
      while (j < n) {
        const ch = src[j];
        if (ch === '\\') { j += 2; continue; }
        if (ch === '\n') break;
        if (ch === '[') inClass = true;
        if (ch === ']') inClass = false;
        if (ch === '/' && !inClass) { j++; break; }
        j++;
      }
      while (j < n && /[a-z]/i.test(src[j])) j++;
      return { t: 'regex', s: src.slice(i, j), next: j };
    }
    // Operator bagi (atau /=, // dan /* sudah ditangani sebagai komentar di luar)
    if (src[i + 1] === '=') return { t: 'punct', s: '/=', next: i + 2 };
    return { t: 'punct', s: '/', next: i + 1 };
  }
  // Operator/punct multi-karakter (maximal munch, 3 lalu 2 karakter)
  const three = src.slice(i, i + 3);
  if (['...', '===', '!==', '>>>', '<<=', '>>=', '**=', '&&=', '||=', '??='].includes(three)) {
    return { t: 'punct', s: three, next: i + 3 };
  }
  const two = src.slice(i, i + 2);
  if (['=>', '==', '!=', '<=', '>=', '&&', '||', '++', '--', '+=', '-=', '*=', '%=', '&=', '|=', '^=', '<<', '>>', '**', '??', '?.'].includes(two)) {
    return { t: 'punct', s: two, next: i + 2 };
  }
  return { t: 'punct', s: c, next: i + 1 };
}

// Pemindai longgar untuk isi ${}: melewati gap (spasi/komentar) apa adanya.
function scanTokenLoose(src, i, prev) {
  const n = src.length;
  if (i >= n) return null;
  const c = src[i];
  if (c === ' ' || c === '\t' || c === '\r' || c === '\n') {
    let j = i;
    while (j < n && /[ \t\r\n]/.test(src[j])) j++;
    return { t: 'gap', s: src.slice(i, j), next: j };
  }
  if (c === '/' && src[i + 1] === '/') {
    let j = i;
    while (j < n && src[j] !== '\n') j++;
    return { t: 'gap', s: ' ', next: j };
  }
  if (c === '/' && src[i + 1] === '*') {
    const end = src.indexOf('*/', i + 2);
    return { t: 'gap', s: ' ', next: end === -1 ? n : end + 2 };
  }
  return scanToken(src, i, prev || null);
}

export function minifyJs(src) {
  const n = src.length;
  let i = 0;
  let prev = null;
  let out = '';
  let pendingNewline = false; // gap sejak token terakhir mengandung baris-baru ASLI
  while (i < n) {
    const c = src[i];
    // Gap: whitespace + komentar
    if (c === ' ' || c === '\t' || c === '\r' || c === '\n' || (c === '/' && (src[i + 1] === '/' || src[i + 1] === '*'))) {
      if (c === '\n') { pendingNewline = true; i++; continue; }
      if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
      if (src[i + 1] === '/') { // komentar baris: \n penutupnya baris-baru asli
        let j = i + 2;
        while (j < n && src[j] !== '\n') j++;
        if (j < n) pendingNewline = true;
        i = j;
        continue;
      }
      // komentar blok: \n di dalamnya BUKAN baris-baru asli (lihat header)
      const end = src.indexOf('*/', i + 2);
      i = end === -1 ? n : end + 2;
      continue;
    }
    const tk = scanToken(src, i, prev);
    if (out.length) {
      if (pendingNewline) out += '\n';
      else if (needsSpace(prev, tk)) out += ' ';
    }
    out += tk.s;
    pendingNewline = false;
    prev = tk;
    i = tk.next;
  }
  return out;
}

// Spasi antar dua token hanya bila penggabungan membentuk token lain.
function needsSpace(a, b) {
  if (!a || !b) return false;
  const wordish = t => t.t === 'word' || t.t === 'num';
  if (wordish(a) && wordish(b)) return true;
  // `a + +b`, `a - -b`, `a / /re/` — pasangan karakter sama di + - /
  if (a.t === 'punct' && b.t === 'punct') {
    const l = a.s[a.s.length - 1];
    const r = b.s[0];
    if (l === r && (l === '+' || l === '-' || l === '/')) return true;
  }
  // `/` yang diikuti regex atau `/` lain membentuk komentar bila ditempel:
  // `a / /re/` dan `/re/ / 2` wajib dipisah spasi.
  if ((a.t === 'punct' && a.s.endsWith('/')) || a.t === 'regex') {
    if (b.t === 'regex') return true;
    if (b.t === 'punct' && b.s.startsWith('/')) return true;
  }
  return false;
}

export function minifyCss(src) {
  // Hapus komentar (di luar string), rapatkan whitespace, buang spasi di
  // sekitar {}:;,() yang aman. Spasi di sekitar + - / di dalam calc()
  // SENGAJA dipertahankan (calc(100% - 20px) tanpa spasi tidak valid).
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < n) {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === c) { j++; break; }
        j++;
      }
      out += src.slice(i, j);
      i = j;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      i = end === -1 ? n : end + 2;
      continue;
    }
    out += c;
    i++;
  }
  out = out.replace(/\s+/g, ' ');
  out = out.replace(/\s*([{}:;,])\s*/g, '$1');
  out = out.replace(/\(\s+/g, '(').replace(/\s+\)/g, ')');
  out = out.replace(/;}/g, '}');
  return out.trim();
}

export function minifyByExt(name, raw) {
  if (name.endsWith('.js')) return minifyJs(raw);
  if (name.endsWith('.css')) return minifyCss(raw);
  return raw;
}

// CLI: --report (cetak ukuran sebelum/sesudah, tanpa tulis) atau
// --check (minify ke temp + node --check tiap JS; gagal bila sintaks rusak).
if (import.meta.url === `file://${process.argv[1]}`) {
  const { readdir, readFile, writeFile, mkdtemp } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { execFile } = await import('node:child_process');
  const mode = process.argv[2] || '--report';
  const files = (await readdir('dist')).filter(f => f.endsWith('.js') || f.endsWith('.css'));
  let totalBefore = 0, totalAfter = 0;
  const tmp = await mkdtemp(join(tmpdir(), 'ruang-muse-minify-'));
  for (const f of files) {
    const raw = await readFile('dist/' + f, 'utf8');
    const min = minifyByExt(f, raw);
    totalBefore += raw.length;
    totalAfter += min.length;
    console.log(`${f}: ${raw.length} -> ${min.length} (${(100 * (1 - min.length / raw.length)).toFixed(1)}%)`);
    if (mode === '--check' && f.endsWith('.js')) {
      const p = join(tmp, f);
      await writeFile(p, min);
      await new Promise((resolve, reject) => execFile(process.execPath, ['--check', p], e => (e ? reject(e) : resolve())));
    }
  }
  console.log(`TOTAL: ${totalBefore} -> ${totalAfter} (${(100 * (1 - totalAfter / totalBefore)).toFixed(1)}%)`);
  if (mode === '--check') console.log('minify --check: semua JS hasil minify lolos node --check');
}
