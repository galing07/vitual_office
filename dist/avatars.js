// Galeri 8 Avatar Karakter Ilustrasi SVG Hidup (vektor murni, <1.2KB/karakter, 0 token AI, 100% CSP-safe).
// Mendukung animasi CSS murni: kedipan mata alami, mulut berbicara saat rapat/chat,
// gestur fokus bekerja, dan animasi kedatangan ke meja rapat (tanpa inline style).
import {escapeHtml} from './markdown.js';

export const AVATAR_LABELS = [
  'Koordinator (Blazer)',
  'Riset (Kacamata)',
  'Produk (Kreatif)',
  'Engineering (Headphone)',
  'Editor & QA (Klasik)',
  'Growth (Dinamis)',
  'Operasional (Rapi)',
  'Strategis (Minimalis)',
];

const PALETTES = [
  { bg: '#d4eee0', shirt: '#195f4a', hair: '#24302c', skin: '#f3cfb6', acc: 'collar' },
  { bg: '#fbe2c2', shirt: '#9c5221', hair: '#2a221d', skin: '#eec2a2', acc: 'glasses' },
  { bg: '#d5e6f8', shirt: '#29578c', hair: '#2d2336', skin: '#f5d4bd', acc: 'bun' },
  { bg: '#e9dbf4', shirt: '#5b3982', hair: '#1f242c', skin: '#e6b898', acc: 'headphones' },
  { bg: '#f7dada', shirt: '#963343', hair: '#2f2023', skin: '#f2ccb2', acc: 'glasses-round' },
  { bg: '#f8ebba', shirt: '#856114', hair: '#2d261b', skin: '#edbda0', acc: 'cap' },
  { bg: '#d3ebea', shirt: '#1c6361', hair: '#1e2c2b', skin: '#f0c9ad', acc: 'bob' },
  { bg: '#e3e8df', shirt: '#3a4f46', hair: '#262b28', skin: '#e8bc9c', acc: 'collar' },
];

const HAIR_PATHS = [
  'M14 23c0-8 5-13 10-13s10 5 10 13c-2-4-5-6-10-6s-8 2-10 6z',
  'M13 24c0-9 5-14 11-14s11 5 11 14c-1-5-5-8-11-8s-10 3-11 8z',
  'M14 25c0-9 4-14 10-14s10 5 10 14c-2-5-5-7-10-7s-8 2-10 7z M24 8a4 4 0 100 6 4 4 0 000-6z',
  'M14 22c1-8 5-12 10-12s9 4 10 12c-3-4-6-5-10-5s-7 1-10 5z',
  'M13 27c0-10 4-16 11-16s11 6 11 16c-2-6-5-9-11-9s-9 3-11 9z',
  'M14 21c1-7 5-11 10-11s9 4 10 11H14z',
  'M13 28c0-11 5-17 11-17s11 6 11 17c-2-5-4-9-11-9s-9 4-11 9z',
  'M14 23c1-8 5-12 10-12s9 4 10 12c-2-4-5-6-10-6s-8 2-10 6z',
];

const svgCache = new Map();

// Karakter per pegawai — kunci adalah konsep peran (BUKAN nama orang);
// siapa pemegangnya dipetakan lewat MEMBER_CHARACTERS (per ID member).
const PERSON_CHARACTERS = {
  guardian: {
    label: 'Penjaga Perisai',
    body: '<circle cx="32" cy="11" r="8" fill="#1A1A1A"/>'
      + '<path d="M32 20 L52 27 V38 C52 49 43 57 32 60 C21 57 12 49 12 38 V27 Z" fill="#2563EB"/>'
      + '<path d="M32 26 L46 31 V38 C46 46 40 51 32 54 C24 51 18 46 18 38 V31 Z" fill="#3B82F6"/>'
      + '<rect x="27" y="35" width="10" height="9" rx="2" fill="#fff"/>'
      + '<path d="M29.5 35 v-2.5 a2.5 2.5 0 0 1 5 0 V35" fill="none" stroke="#fff" stroke-width="2"/>'
      + '<circle cx="32" cy="39.5" r="1.6" fill="#2563EB"/>'
      + '<g stroke="#f5b301" stroke-width="2" stroke-linecap="round"><circle cx="32" cy="50" r="2.2" fill="#f5b301" stroke="none"/><line x1="32" y1="52" x2="32" y2="57"/><line x1="32" y1="55" x2="35" y2="55"/></g>',
  },
  creator: {
    label: 'Kreator Megafon',
    body: '<circle cx="17" cy="11" r="7" fill="#1A1A1A"/>'
      + '<path d="M21 26 L46 12 V52 L21 42 Z" fill="#DB2777"/>'
      + '<rect x="12" y="26" width="9" height="16" rx="3" fill="#9D174D"/>'
      + '<rect x="18" y="42" width="5" height="10" rx="2" fill="#1A1A1A"/>'
      + '<g stroke="#f5b301" stroke-width="2.5" stroke-linecap="round" fill="none"><line x1="50" y1="20" x2="54" y2="16"/><line x1="50" y1="32" x2="56" y2="32"/><line x1="50" y1="44" x2="54" y2="48"/></g>'
      + '<circle cx="48" cy="55" r="5" fill="#fff" stroke="#DB2777" stroke-width="2"/><circle cx="48" cy="55" r="2" fill="#DB2777"/>'
      + '<g transform="rotate(-28 13 54)"><rect x="8" y="52" width="10" height="3.5" rx="1.5" fill="#1A1A1A"/><path d="M18 52 h6 l-2 3.5 h-4 z" fill="#DB2777"/></g>',
  },
  architect: {
    label: 'Arsitek Server',
    body: '<circle cx="17" cy="9" r="6" fill="#1A1A1A"/>'
      + '<g fill="#E5E7EB"><ellipse cx="46" cy="9" rx="9" ry="5"/><ellipse cx="53" cy="12" rx="6" ry="4"/></g>'
      + '<rect x="12" y="16" width="40" height="12" rx="3" fill="#059669"/>'
      + '<rect x="12" y="30" width="40" height="12" rx="3" fill="#047857"/>'
      + '<rect x="12" y="44" width="40" height="12" rx="3" fill="#059669"/>'
      + '<circle cx="17" cy="22" r="2" fill="#34D399"/><circle cx="17" cy="36" r="2" fill="#f5b301"/><circle cx="17" cy="50" r="2" fill="#34D399"/>'
      + '<text x="35" y="39" font-size="9" font-weight="800" fill="#fff" text-anchor="middle" font-family="monospace">&lt;/&gt;</text>',
  },
  lead: {
    label: 'Orkestrator Dasbor',
    body: '<circle cx="32" cy="10" r="7" fill="#1A1A1A"/>'
      + '<rect x="10" y="20" width="44" height="34" rx="6" fill="#D97706"/>'
      + '<g stroke="#1A1A1A" stroke-width="1.4" fill="#fff"><line x1="17" y1="27" x2="32" y2="25"/><line x1="32" y1="25" x2="47" y2="27"/><circle cx="17" cy="27" r="2.6"/><circle cx="32" cy="25" r="2.6"/><circle cx="47" cy="27" r="2.6"/></g>'
      + '<g fill="#fff"><rect x="17" y="41" width="6" height="8" rx="1"/><rect x="27" y="35" width="6" height="14" rx="1"/><rect x="37" y="29" width="6" height="20" rx="1"/></g>',
  },
};

// Pemetaan opsional ID member → konsep karakter (UUID contoh bawaan;
// anggota lain tanpa entri menggunakan '' = palet avatar generik).
const MEMBER_CHARACTERS = {
  '00000000-0000-4000-a000-000000000001': 'lead',
  '00000000-0000-4000-a000-000000000002': 'guardian',
  '00000000-0000-4000-a000-000000000003': 'creator',
  '00000000-0000-4000-a000-000000000004': 'architect',
};

export function personCharacterKey(member, owner = false) {
  if (owner) return 'lead';
  return MEMBER_CHARACTERS[String(member?.id || '').toLowerCase()] || '';
}

export function personCharacterSvg(key) {
  const p = PERSON_CHARACTERS[key];
  if (!p) return '';
  return '<svg class="char-svg" viewBox="0 0 64 64" aria-hidden="true">' + p.body + '</svg>';
}

function accessorySvg(acc) {
  if (acc === 'glasses') {
    return '<rect x="16.5" y="21.5" width="6" height="4" rx="1.4" fill="none" stroke="#1f2c28" stroke-width="1.4"/><rect x="25.5" y="21.5" width="6" height="4" rx="1.4" fill="none" stroke="#1f2c28" stroke-width="1.4"/><path d="M22.5 23.5h3" stroke="#1f2c28" stroke-width="1.4"/>';
  }
  if (acc === 'glasses-round') {
    return '<circle cx="19.5" cy="23.5" r="2.7" fill="none" stroke="#2c2426" stroke-width="1.35"/><circle cx="28.5" cy="23.5" r="2.7" fill="none" stroke="#2c2426" stroke-width="1.35"/><path d="M22.2 23.5h3.6" stroke="#2c2426" stroke-width="1.35"/>';
  }
  if (acc === 'headphones') {
    return '<path d="M13 23a11 11 0 0122 0" fill="none" stroke="#2a2f3d" stroke-width="2.2" stroke-linecap="round"/><rect x="11.5" y="21" width="3.2" height="6.5" rx="1.5" fill="#2a2f3d"/><rect x="33.3" y="21" width="3.2" height="6.5" rx="1.5" fill="#2a2f3d"/>';
  }
  if (acc === 'collar') {
    return '<path d="M19 36l5 4 5-4" fill="none" stroke="#ffffff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>';
  }
  return '';
}

export function avatarIndexFor(member) {
  if (!member) return 0;
  if (member.avatar && /^[0-7]$/.test(String(member.avatar))) return Number(member.avatar);
  return Math.abs(Number(member.color || 0)) % PALETTES.length;
}

export function characterSvg(index, isOwner = false) {
  const key = isOwner ? 'owner' : String(Math.abs(Number(index || 0)) % PALETTES.length);
  if (svgCache.has(key)) return svgCache.get(key);
  let out;
  if (isOwner) {
    out = '<svg class="char-svg" viewBox="0 0 48 48" aria-hidden="true">' +
      '<rect width="48" height="48" rx="14" fill="#d7eee3"/>' +
      '<path class="char-body" d="M9 48c2-9 8-13 15-13s13 4 15 13z" fill="#134b39"/>' +
      '<path d="M19 35l5 5 5-5" fill="none" stroke="#f7d58b" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<g class="char-head">' +
      '<circle cx="24" cy="23" r="9.5" fill="#f0c7a8"/>' +
      '<path d="M14 22c0-8 5-13 10-13s10 5 10 13c-2-4-5-6-10-6s-8 2-10 6z" fill="#1f2b27"/>' +
      '<g class="char-eyes"><circle cx="20.5" cy="23.5" r="1.35" fill="#1a2421"/><circle cx="27.5" cy="23.5" r="1.35" fill="#1a2421"/></g>' +
      '<path class="char-mouth" d="M21 27.6c1.8 1.5 4.2 1.5 6 0" fill="none" stroke="#8a5640" stroke-width="1.5" stroke-linecap="round"/>' +
      '<ellipse class="char-mouth-talk" cx="24" cy="28.1" rx="2.4" ry="1.6" fill="#7c3e2c"/>' +
      '</g></svg>';
  } else {
    const i = Number(key);
    const p = PALETTES[i];
    const hair = HAIR_PATHS[i];
    out = '<svg class="char-svg" viewBox="0 0 48 48" aria-hidden="true">' +
      '<rect width="48" height="48" rx="14" fill="' + p.bg + '"/>' +
      '<path class="char-body" d="M9 48c2-9 8-13 15-13s13 4 15 13z" fill="' + p.shirt + '"/>' +
      '<g class="char-head">' +
      '<circle cx="24" cy="23.5" r="9.2" fill="' + p.skin + '"/>' +
      '<path d="' + hair + '" fill="' + p.hair + '"/>' +
      '<g class="char-eyes"><circle cx="20.2" cy="23.5" r="1.3" fill="#1d2624"/><circle cx="27.8" cy="23.5" r="1.3" fill="#1d2624"/></g>' +
      '<path class="char-mouth" d="M21.2 27.7c1.6 1.3 4 1.3 5.6 0" fill="none" stroke="#8e5a44" stroke-width="1.45" stroke-linecap="round"/>' +
      '<ellipse class="char-mouth-talk" cx="24" cy="28.2" rx="2.3" ry="1.55" fill="#7f4332"/>' +
      accessorySvg(p.acc) +
      '</g></svg>';
  }
  svgCache.set(key, out);
  return out;
}

export function renderCharacterAvatar(member, {
  owner = false,
  size = 'md',
  label = '',
  speaking = false,
  arriving = false,
  working = false,
  quiet = false,
} = {}) {
  const personKey = personCharacterKey(member, owner);
  const title = label || (personKey ? PERSON_CHARACTERS[personKey].label : (owner ? 'Pemilik' : (member?.nickname || member?.name || 'Pegawai')));
  const cls = [
    'char-av',
    'char-' + size,
    owner ? 'is-owner' : '',
    speaking ? 'is-speaking' : '',
    arriving ? 'is-arriving' : '',
    working ? 'is-working' : '',
    quiet ? 'is-quiet' : '',
  ].filter(Boolean).join(' ');
  const aura = speaking ? '<span class="char-sonar" aria-hidden="true"></span>' : '';
  const svg = personKey ? personCharacterSvg(personKey) : characterSvg(owner ? 0 : avatarIndexFor(member), owner);
  return '<span class="' + cls + '" title="' + escapeHtml(title) + '">' + aura + svg + '</span>';
}
