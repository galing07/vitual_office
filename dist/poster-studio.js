// Mesin Studio Poster & Media Visual Vektor (Zero-dependency, 100% CSP-safe tanpa atribut inline CSS).
// Mengubah spesifikasi poster/infografis/banner dari pegawai menjadi poster SVG tajam siap tampil langsung di Chat,
// Galeri Berkas (/berkas), Review Studio, serta dapat diunduh sebagai PNG HD (1080p) atau SVG dalam 1 ketukan!

import { escapeHtml } from './markdown.js';

export const POSTER_PALETTES = {
  'emerald-gold': {
    name: 'Zamrud & Emas Eksekutif',
    bg0: '#07231c', bg1: '#124e3d', bg2: '#092c23',
    accent: '#f5c451', accentSoft: '#fde68a', cardBg: '#0d382c', cardEdge: '#2c7a62',
    textMain: '#ffffff', textSub: '#d1fae5', ctaBg: '#f5c451', ctaInk: '#08251d', orb: '#34d399',
  },
  'midnight-neon': {
    name: 'Midnight Tech & Neon',
    bg0: '#090d1f', bg1: '#172554', bg2: '#0f172a',
    accent: '#38bdf8', accentSoft: '#bae6fd', cardBg: '#132042', cardEdge: '#3b82f6',
    textMain: '#f8fafc', textSub: '#cbd5e1', ctaBg: '#38bdf8', ctaInk: '#081226', orb: '#818cf8',
  },
  'terracotta-editorial': {
    name: 'Terakota Hangat Editorial',
    bg0: '#2b1610', bg1: '#7c2d12', bg2: '#431407',
    accent: '#fbbf24', accentSoft: '#fef3c7', cardBg: '#4c1d0c', cardEdge: '#ea580c',
    textMain: '#fffbeb', textSub: '#fed7aa', ctaBg: '#fbbf24', ctaInk: '#2b1208', orb: '#fb923c',
  },
  'royal-sapphire': {
    name: 'Royal Sapphire & Champagne',
    bg0: '#0c1938', bg1: '#1e3a8a', bg2: '#172554',
    accent: '#f4ca64', accentSoft: '#fef08a', cardBg: '#162c69', cardEdge: '#60a5fa',
    textMain: '#ffffff', textSub: '#dbeafe', ctaBg: '#f4ca64', ctaInk: '#0c1938', orb: '#60a5fa',
  },
  'sunset-coral': {
    name: 'Sunset Coral & Rose',
    bg0: '#3b0a2a', bg1: '#831843', bg2: '#4c0519',
    accent: '#fda4af', accentSoft: '#ffe4e6', cardBg: '#591031', cardEdge: '#f43f5e',
    textMain: '#fff1f2', textSub: '#fecdd3', ctaBg: '#fda4af', ctaInk: '#3b0a2a', orb: '#fb7185',
  },
  'ivory-luxury': {
    name: 'Ivory Marble & Gold',
    bg0: '#faf7f0', bg1: '#efe6d5', bg2: '#f5efe2',
    accent: '#14533f', accentSoft: '#8a6421', cardBg: '#ffffff', cardEdge: '#d4c3a3',
    textMain: '#142620', textSub: '#4a5d54', ctaBg: '#14533f', ctaInk: '#ffffff', orb: '#d4af37',
  },
};

const PALETTE_ALIASES = {
  emerald: 'emerald-gold',
  luxury: 'ivory-luxury',
  ivory: 'ivory-luxury',
  royal: 'royal-sapphire',
  ocean: 'midnight-neon',
  neon: 'midnight-neon',
  sunset: 'sunset-coral',
  coral: 'sunset-coral',
  terracotta: 'terracotta-editorial',
};

function wrapLines(text, maxCharsPerLine = 26, maxLines = 3) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let cur = '';
  for (const w of words) {
    const candidate = cur ? cur + ' ' + w : w;
    if (candidate.length > maxCharsPerLine && cur) {
      lines.push(cur);
      cur = w;
      if (lines.length >= maxLines - 1) break;
    } else {
      cur = candidate;
    }
  }
  const consumedWords = lines.join(' ').split(' ').filter(Boolean).length;
  const rest = words.slice(consumedWords).join(' ');
  if (rest) {
    lines.push(rest.length > maxCharsPerLine + 4 ? rest.slice(0, maxCharsPerLine + 1) + '…' : rest);
  } else if (cur && lines.length < maxLines) {
    lines.push(cur);
  }
  return lines.slice(0, maxLines);
}

export function normalizePosterSpec(raw = {}) {
  const rawTheme = String(raw?.theme || raw?.palette || '').trim().toLowerCase();
  const mappedTheme = PALETTE_ALIASES[rawTheme] || rawTheme;
  const palKey = Object.hasOwn(POSTER_PALETTES, mappedTheme) ? mappedTheme : 'emerald-gold';
  const aspect = ['portrait', 'square', 'landscape'].includes(raw?.aspect) ? raw.aspect : 'portrait';
  const badgeParts = [raw?.kicker, raw?.badge].map(x => String(x || '').trim()).filter(Boolean);
  const badge = (badgeParts.length ? badgeParts.join(' · ') : 'RUANG MUSE CREATIVE').slice(0, 40);
  const headline = String(raw?.headline || raw?.title || 'Kampanye Strategis Baru').trim().slice(0, 90);
  const subheadline = String(raw?.subheadline || raw?.subtitle || '').trim().slice(0, 150);
  const rawList = Array.isArray(raw?.highlights) ? raw.highlights : (Array.isArray(raw?.bullets) ? raw.bullets : []);
  const highlights = rawList
    .map(x => String(x || '').trim().slice(0, 72))
    .filter(Boolean)
    .slice(0, 4);
  const metric = String(raw?.metric || '').trim().slice(0, 38);
  const cta = String(raw?.cta || 'Hubungi & Mulai Sekarang →').trim().slice(0, 42);
  const footer = String(raw?.footer || 'Disusun di Studio Eksekutif Ruang Muse').trim().slice(0, 60);
  return {
    theme: palKey,
    palette: palKey,
    aspect,
    badge,
    headline,
    title: headline,
    subheadline,
    subtitle: subheadline,
    highlights,
    bullets: highlights,
    metric,
    cta,
    footer,
  };
}

// Menghasilkan markup SVG murni yang 100% CSP-safe (tanpa atribut inline CSS) & tajam di resolusi berapa pun.
export function renderPosterSvg(rawSpec = {}, seedId = 'p0') {
  const spec = normalizePosterSpec(rawSpec);
  const pal = POSTER_PALETTES[spec.theme] || POSTER_PALETTES['emerald-gold'];
  const rawSeed = typeof seedId === 'string' ? seedId : ('g' + Math.abs(spec.headline.length * 19 + spec.footer.length));
  const uid = String(rawSeed || 'p0').replace(/[^a-zA-Z0-9_-]/g, '') || 'p0';
  const dims = spec.aspect === 'landscape'
    ? { w: 1200, h: 675 }
    : spec.aspect === 'square'
      ? { w: 1080, h: 1080 }
      : { w: 1080, h: 1350 };
  const { w, h } = dims;
  const isLand = spec.aspect === 'landscape';
  const padX = isLand ? 76 : 78;

  const headLines = wrapLines(spec.headline, isLand ? 30 : 21, 3);
  const subLines = wrapLines(spec.subheadline, isLand ? 54 : 38, 3);
  const headFontSize = isLand ? 54 : (headLines.length >= 3 ? 62 : 70);
  const headLineH = Math.round(headFontSize * 1.16);
  const badgeY = isLand ? 72 : 96;
  const headStartY = badgeY + (isLand ? 86 : 112);
  const afterHeadY = headStartY + headLines.length * headLineH;
  const subStartY = afterHeadY + 24;
  const afterSubY = subLines.length ? subStartY + subLines.length * 36 + 18 : afterHeadY + 20;

  const badgeW = Math.min(w - padX * 2, Math.max(240, spec.badge.length * 16 + 56));
  const headSvg = headLines.map((ln, idx) =>
    `<text x="${padX}" y="${headStartY + idx * headLineH}" fill="${pal.textMain}" font-family="Plus Jakarta Sans, Inter, system-ui, sans-serif" font-size="${headFontSize}" font-weight="800" letter-spacing="-1.2">${escapeHtml(ln)}</text>`
  ).join('');

  const subSvg = subLines.map((ln, idx) =>
    `<text x="${padX}" y="${subStartY + idx * 36}" fill="${pal.textSub}" font-family="Plus Jakarta Sans, Inter, system-ui, sans-serif" font-size="27" font-weight="500">${escapeHtml(ln)}</text>`
  ).join('');

  let cardsSvg = '';
  let curY = afterSubY + (isLand ? 16 : 36);
  if (spec.metric) {
    const mw = w - padX * 2;
    const mh = isLand ? 78 : 96;
    cardsSvg += `<g>
      <rect x="${padX}" y="${curY}" width="${mw}" height="${mh}" rx="22" fill="${pal.cardBg}" stroke="${pal.accent}" stroke-width="2.5" opacity="0.95"/>
      <circle cx="${padX + 42}" cy="${curY + mh * 0.5}" r="14" fill="${pal.accent}"/>
      <text x="${padX + 74}" y="${curY + mh * 0.5 + 11}" fill="${pal.accentSoft}" font-family="Plus Jakarta Sans, Inter, system-ui, sans-serif" font-size="${isLand ? 30 : 34}" font-weight="800">${escapeHtml(spec.metric)}</text>
    </g>`;
    curY += mh + (isLand ? 18 : 26);
  }

  const maxItems = isLand ? Math.min(2, spec.highlights.length) : spec.highlights.length;
  const cardH = isLand ? 70 : 92;
  const cardGap = isLand ? 14 : 18;
  for (let i = 0; i < maxItems; i++) {
    const item = spec.highlights[i];
    const itemLines = wrapLines(item, isLand ? 52 : 36, 2);
    const cy = curY + i * (cardH + cardGap);
    if (cy + cardH > h - (isLand ? 135 : 210)) break;
    cardsSvg += `<g>
      <rect x="${padX}" y="${cy}" width="${w - padX * 2}" height="${cardH}" rx="20" fill="${pal.cardBg}" stroke="${pal.cardEdge}" stroke-width="2" opacity="0.92"/>
      <rect x="${padX + 20}" y="${cy + (cardH - 42) * 0.5}" width="42" height="42" rx="12" fill="${pal.accent}"/>
      <text x="${padX + 41}" y="${cy + cardH * 0.5 + 8}" text-anchor="middle" fill="${pal.ctaInk}" font-family="Plus Jakarta Sans, Inter, system-ui, sans-serif" font-size="22" font-weight="800">${i + 1}</text>
      ${itemLines.length === 1
        ? `<text x="${padX + 82}" y="${cy + cardH * 0.5 + 9}" fill="${pal.textMain}" font-family="Plus Jakarta Sans, Inter, system-ui, sans-serif" font-size="26" font-weight="650">${escapeHtml(itemLines[0])}</text>`
        : `<text x="${padX + 82}" y="${cy + 38}" fill="${pal.textMain}" font-family="Plus Jakarta Sans, Inter, system-ui, sans-serif" font-size="24" font-weight="650">${escapeHtml(itemLines[0])}</text><text x="${padX + 82}" y="${cy + 68}" fill="${pal.textSub}" font-family="Plus Jakarta Sans, Inter, system-ui, sans-serif" font-size="22" font-weight="500">${escapeHtml(itemLines[1])}</text>`}
    </g>`;
  }

  const ctaH = isLand ? 74 : 88;
  const ctaY = h - (isLand ? 126 : 178);
  const ctaW = Math.min(w - padX * 2, Math.max(360, spec.cta.length * 19 + 96));

  return `<svg class="poster-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${escapeHtml(spec.headline)}">
    <defs>
      <linearGradient id="bg-${uid}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${pal.bg0}"/>
        <stop offset="52%" stop-color="${pal.bg1}"/>
        <stop offset="100%" stop-color="${pal.bg2}"/>
      </linearGradient>
      <radialGradient id="orb1-${uid}" cx="0.88" cy="0.14" r="0.48">
        <stop offset="0%" stop-color="${pal.orb}" stop-opacity="0.38"/>
        <stop offset="100%" stop-color="${pal.orb}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="orb2-${uid}" cx="0.12" cy="0.88" r="0.46">
        <stop offset="0%" stop-color="${pal.accent}" stop-opacity="0.24"/>
        <stop offset="100%" stop-color="${pal.accent}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="${w}" height="${h}" rx="36" fill="url(#bg-${uid})"/>
    <rect width="${w}" height="${h}" rx="36" fill="url(#orb1-${uid})"/>
    <rect width="${w}" height="${h}" rx="36" fill="url(#orb2-${uid})"/>
    <rect x="28" y="28" width="${w - 56}" height="${h - 56}" rx="26" fill="none" stroke="${pal.accent}" stroke-opacity="0.28" stroke-width="2"/>
    <circle cx="${w - 110}" cy="110" r="150" fill="none" stroke="${pal.accent}" stroke-opacity="0.12" stroke-width="1.5"/>
    <circle cx="${w - 110}" cy="110" r="220" fill="none" stroke="${pal.accent}" stroke-opacity="0.08" stroke-width="1.5"/>
    <rect x="${padX}" y="${badgeY - 36}" width="${badgeW}" height="50" rx="25" fill="${pal.accent}" fill-opacity="0.16" stroke="${pal.accent}" stroke-width="1.8"/>
    <text x="${padX + 26}" y="${badgeY - 3}" fill="${pal.accentSoft}" font-family="JetBrains Mono, ui-monospace, sans-serif" font-size="21" font-weight="700" letter-spacing="2">${escapeHtml(spec.badge.toUpperCase())}</text>
    ${headSvg}
    ${subSvg}
    ${cardsSvg}
    <rect x="${padX}" y="${ctaY}" width="${ctaW}" height="${ctaH}" rx="${Math.round(ctaH * 0.5)}" fill="${pal.ctaBg}"/>
    <text x="${padX + ctaW * 0.5}" y="${ctaY + ctaH * 0.5 + 10}" text-anchor="middle" fill="${pal.ctaInk}" font-family="Plus Jakarta Sans, Inter, system-ui, sans-serif" font-size="28" font-weight="800">${escapeHtml(spec.cta)}</text>
    <text x="${padX}" y="${h - 46}" fill="${pal.textSub}" fill-opacity="0.78" font-family="Plus Jakarta Sans, Inter, system-ui, sans-serif" font-size="20" font-weight="500">${escapeHtml(spec.footer)}</text>
  </svg>`;
}

export function extractPosterSpecsFromText(rawText = '') {
  const out = [];
  const re = /```poster\s*\n([\s\S]*?)```/gi;
  let m;
  while ((m = re.exec(String(rawText || ''))) !== null) {
    try {
      const parsed = JSON.parse(m[1].trim());
      if (parsed && typeof parsed === 'object') out.push(normalizePosterSpec(parsed));
    } catch {}
  }
  return out;
}

export function buildPosterMarkdownBlock(spec) {
  return '```poster\n' + JSON.stringify(normalizePosterSpec(spec), null, 2) + '\n```';
}

// Rasterisasi SVG poster menjadi berkas PNG HD (1080p) langsung di browser (100% patuh CSP img-src 'self' data:).
export async function rasterizePosterToPngBlob(spec, seedId = 'dl') {
  const normalized = normalizePosterSpec(spec);
  const cleanSeed = typeof seedId === 'string' ? seedId : 'dl';
  const svgMarkup = renderPosterSvg(normalized, cleanSeed);
  const dims = normalized.aspect === 'landscape'
    ? { w: 1200, h: 675 }
    : normalized.aspect === 'square'
      ? { w: 1080, h: 1080 }
      : { w: 1080, h: 1350 };
  const dataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgMarkup);
  const img = new Image();
  img.decoding = 'async';
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = () => reject(new Error('Gagal merender gambar poster.'));
    img.src = dataUrl;
  });
  const canvas = document.createElement('canvas');
  canvas.width = dims.w;
  canvas.height = dims.h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, dims.w, dims.h);
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Gagal membuat berkas PNG.')), 'image/png');
  });
}
