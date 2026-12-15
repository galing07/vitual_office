// Renderer Markdown, CSV, dan JSON ringan & aman XSS (zero-dependency).
// Selalu escape HTML terlebih dahulu sebelum transformasi agar aman terhadap injeksi.
import { renderPosterSvg, normalizePosterSpec } from './poster-studio.js';

export const escapeHtml = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function safeUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    return (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : null;
  } catch {
    return null;
  }
}

function renderInline(escaped) {
  const codeSpans = [];
  let s = escaped.replace(/`([^`\n]+)`/g, (_, code) => {
    const idx = codeSpans.push('<code class="md-code">' + code + '</code>') - 1;
    return '\u0000CODE' + idx + '\u0000';
  });
  // Tautan Markdown [teks](https://...)
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (full, label, href) => {
    const decodedHref = href.replace(/&amp;/g, '&');
    const url = safeUrl(decodedHref);
    if (!url) return label;
    return '<a class="md-link" href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">' + label + '</a>';
  });
  // Auto-link URL eksplisit https://...
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (full, pre, href) => {
    const clean = href.replace(/[.,;:!?]+$/, '');
    const trail = href.slice(clean.length);
    const url = safeUrl(clean.replace(/&amp;/g, '&'));
    if (!url) return full;
    return pre + '<a class="md-link" href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">' + clean + '</a>' + trail;
  });
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
  s = s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
  s = s.replace(/(^|\s)(@[\p{L}\p{N}_-]{2,24})/gu, '$1<span class="md-mention">$2</span>');
  return s.replace(/\u0000CODE(\d+)\u0000/g, (_, i) => codeSpans[Number(i)]);
}

function parseTableRow(line) {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
}

export function renderMarkdown(raw) {
  const text = String(raw ?? '').replace(/\r\n?/g, '\n');
  if (!text.trim()) return '';
  const blocks = [];
  let posterSeq = 0;
  const fenced = text.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang, body) => {
    const cleanLang = String(lang || '').trim().toLowerCase();
    if (cleanLang === 'poster') {
      try {
        const parsed = JSON.parse(body.trim());
        if (parsed && typeof parsed === 'object') {
          const spec = normalizePosterSpec(parsed);
          const pid = 'pst' + (++posterSeq) + '_' + Math.abs(spec.headline.length * 31 + body.length);
          const encodedSpec = escapeHtml(encodeURIComponent(JSON.stringify(spec)));
          const idx = blocks.push(
            '<figure class="poster-card aspect-' + spec.aspect + '">' +
              '<button type="button" class="poster-stage-btn" data-op="openPosterPreview" data-id="' + encodedSpec + '" title="Klik untuk memperbesar poster">' +
                renderPosterSvg(spec, pid) +
              '</button>' +
              '<figcaption class="poster-toolbar">' +
                '<span class="poster-meta">🎨 <strong>' + escapeHtml(spec.headline) + '</strong></span>' +
                '<span class="poster-actions">' +
                  '<button type="button" class="soft" data-op="downloadPosterPng" data-id="' + encodedSpec + '">⬇ PNG HD</button>' +
                  '<button type="button" class="btn" data-op="downloadPosterSvg" data-id="' + encodedSpec + '">⬇ SVG</button>' +
                  '<button type="button" class="textbtn" data-op="openPosterPreview" data-id="' + encodedSpec + '">🔍 Perbesar</button>' +
                '</span>' +
              '</figcaption>' +
            '</figure>'
          ) - 1;
          return '\n\u0000BLOCK' + idx + '\u0000\n';
        }
      } catch {}
    }
    const idx = blocks.push(
      '<div class="md-pre-wrap">' +
      (lang ? '<span class="md-lang">' + escapeHtml(lang) + '</span>' : '') +
      '<pre class="md-pre"><code>' + escapeHtml(body.replace(/\n$/, '')) + '</code></pre></div>'
    ) - 1;
    return '\n\u0000BLOCK' + idx + '\u0000\n';
  });

  const lines = fenced.split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const blockMatch = line.trim().match(/^\u0000BLOCK(\d+)\u0000$/);
    if (blockMatch) { out.push(blocks[Number(blockMatch[1])]); i++; continue; }
    if (!line.trim()) { i++; continue; }

    // Heading
    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      const level = Math.min(4, heading[1].length + 1); // h2..h5 agar tidak bentrok h1 halaman
      out.push('<h' + level + ' class="md-h">' + renderInline(escapeHtml(heading[2].trim())) + '</h' + level + '>');
      i++; continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      out.push('<hr class="md-hr">');
      i++; continue;
    }

    // Blockquote
    if (/^>\s?/.test(line)) {
      const q = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        q.push(renderInline(escapeHtml(lines[i].replace(/^>\s?/, ''))));
        i++;
      }
      out.push('<blockquote class="md-quote">' + q.join('<br>') + '</blockquote>');
      continue;
    }

    // Table (header + separator row)
    if (line.includes('|') && i + 1 < lines.length && /^\s*\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/.test(lines[i + 1])) {
      const heads = parseTableRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        rows.push(parseTableRow(lines[i]));
        i++;
      }
      out.push(
        '<div class="md-table-wrap"><table class="md-table"><thead><tr>' +
        heads.map(h => '<th>' + renderInline(escapeHtml(h)) + '</th>').join('') +
        '</tr></thead><tbody>' +
        rows.map(r => '<tr>' + heads.map((_, idx) => '<td>' + renderInline(escapeHtml(r[idx] || '')) + '</td>').join('') + '</tr>').join('') +
        '</tbody></table></div>'
      );
      continue;
    }

    // Unordered list
    if (/^\s*[-*•]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        const content = lines[i].replace(/^\s*[-*•]\s+/, '');
        const check = content.match(/^\[( |x|X)\]\s+(.*)$/);
        if (check) {
          const checked = check[1].toLowerCase() === 'x';
          items.push('<li class="md-task ' + (checked ? 'is-done' : '') + '"><span aria-hidden="true">' + (checked ? '☑' : '☐') + '</span> ' + renderInline(escapeHtml(check[2])) + '</li>');
        } else {
          items.push('<li>' + renderInline(escapeHtml(content)) + '</li>');
        }
        i++;
      }
      out.push('<ul class="md-list">' + items.join('') + '</ul>');
      continue;
    }

    // Ordered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push('<li>' + renderInline(escapeHtml(lines[i].replace(/^\s*\d+[.)]\s+/, ''))) + '</li>');
        i++;
      }
      out.push('<ol class="md-list">' + items.join('') + '</ol>');
      continue;
    }

    // Paragraph (kumpulkan baris berurutan hingga baris kosong/blok lain)
    const para = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\u0000BLOCK\d+\u0000$/.test(lines[i].trim()) &&
      !/^(#{1,4}\s+|>\s?|[-*•]\s+|\d+[.)]\s+|(-{3,}|\*{3,}|_{3,})$)/.test(lines[i])
    ) {
      para.push(renderInline(escapeHtml(lines[i])));
      i++;
    }
    out.push('<p class="md-p">' + para.join('<br>') + '</p>');
  }
  return out.join('');
}

// Parser CSV aman untuk pratinjau tabel langsung di Review Studio.
export function renderCsvTable(raw, maxRows = 150) {
  const text = String(raw ?? '').replace(/\r\n?/g, '\n').trim();
  if (!text) return '<p class="empty">Berkas CSV kosong.</p>';
  const rows = [];
  let row = [], cell = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i], next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') { cell += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; if (rows.length > maxRows) break; }
      else cell += ch;
    }
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  if (!rows.length) return '<p class="empty">Berkas CSV kosong.</p>';
  const [head, ...body] = rows;
  const cols = Math.max(head.length, ...body.map(r => r.length));
  return '<div class="md-table-wrap"><table class="md-table"><thead><tr>' +
    Array.from({ length: cols }, (_, c) => '<th>' + escapeHtml(head[c] ?? ('Kolom ' + (c + 1))) + '</th>').join('') +
    '</tr></thead><tbody>' +
    body.map(r => '<tr>' + Array.from({ length: cols }, (_, c) => '<td>' + escapeHtml(r[c] ?? '') + '</td>').join('') + '</tr>').join('') +
    '</tbody></table></div>' +
    (rows.length > maxRows ? '<small class="empty">Menampilkan ' + maxRows + ' baris pertama. Unduh untuk isi lengkap.</small>' : '');
}

export function renderJsonPreview(raw) {
  try {
    const formatted = JSON.stringify(JSON.parse(String(raw ?? '')), null, 2);
    return '<pre class="md-pre"><code>' + escapeHtml(formatted.slice(0, 60000)) + '</code></pre>';
  } catch {
    return '<pre class="md-pre"><code>' + escapeHtml(String(raw ?? '').slice(0, 60000)) + '</code></pre>';
  }
}
