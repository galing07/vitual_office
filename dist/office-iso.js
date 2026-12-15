// Mesin Diorama Kantor Virtual 3D WebGL & 2.5D Fallback v10 (Zero-dependency, 0 token AI, 100% CSP-safe).
// Lompatan Visual & Kehidupan Studio v10:
// - Renderer 3D WebGL Sejati (office-3d-gl.js) dengan Depth Buffer, PBR Blinn-Phong, Skyline 3D, & Klaster 3x42U Rak Server AI Mewah
// - Fallback Canvas 2D HiDPI otomatis bila WebGL tidak tersedia (termasuk pengujian headless)
// - State Machine Kehidupan Dinamis: pegawai tanpa tugas aktif otomatis santai (ngopi espresso, duduk di sofa beludru,
//   ngobrol santai berpasangan, cek rak server AI, baca SOP, peregangan di jendela skyline), lalu segera kembali ke meja
//   kerja begitu ada tugas, @mention, atau panggilan rapat!
// - Kontrol Kamera 3D Penuh: Orbit 360°, Follow-Cam (Ikuti Pegawai), Mode Pencahayaan Pagi/Siang/Sore/Malam, & Preset Rak Server AI
import { WebGLOfficeRenderer, buildCamera3D, projectWorld3D, unprojectFloor3D } from './office-3d-gl.js';
import { personCharacterKey } from './avatars.js';
import { shortStr, clamp, lerp, drawRoundedRect } from './ux-helpers.js';

// Ronde 3D-1: TAU = sudut penuh; 45 pemakaian Math.PI * 2 didedup ke sini
// (1 pemakaian Math.PI * 2.04 dipertahankan — bukan sudut penuh).
const TAU = Math.PI * 2;

// Identitas warna kanvas = identitas SVG (avatars.js).
// Satu pemetaan lewat personCharacterKey() — jangan bikin pemetaan kedua.
const PERSON_ISO_PALETTE = {
  guardian: { shirtTop: '#2563EB', shirtBot: '#1d4ed8', screenCol: '#60a5fa', acc: 'shield' },
  creator: { shirtTop: '#DB2777', shirtBot: '#9d174d', screenCol: '#f472b6', acc: 'megaphone' },
  architect: { shirtTop: '#059669', shirtBot: '#047857', screenCol: '#34d399', acc: 'server' },
  lead: { shirtTop: '#D97706', shirtBot: '#b45309', screenCol: '#fbbf24', acc: 'dashboard' },
};
export function paletteForMember(m, owner = false, fallbackIdx = 0) {
  const key = personCharacterKey(m, owner);
  const base = owner ? OWNER_PALETTE : CHAR_PALETTES[fallbackIdx % CHAR_PALETTES.length];
  const person = PERSON_ISO_PALETTE[key];
  return person ? { ...base, ...person } : base;
}

// Tahap 2 — FSM karakter: satu tabel transisi (baris pertama yang cocok menang).
// Sumber: statusState backend + event nyata tugas/rapat.
export const CHAR_STATE_RULES = [
  ['offline', a => a.hidden || a.exiting || a.tier === 'quiet'],
  ['wait', a => a.statusState === 'waiting' || a.statusState === 'blocked'],
  ['meet', a => a.inMeeting],
  ['type', a => a.typingFresh],
  ['talk', a => a.speaking],
  // Ronde 3D-1: thinking = punya tugas AKTIF tapi tidak mengetik/bicara
  // (bukan dari statusState saja — typingFresh sudah menutupi working segar).
  // Jujur: hanya bila tugas benar-benar 'active' di snapshot; tanpa tugas
  // aktif = sit/idle, bukan thinking. Tidak jalan (waypoints kosong).
  ['think', a => a.hasActive && !a.typingFresh && !a.speaking && !a.waypoints?.length],
  ['walk', a => a.waypoints?.length],
  ['sit', a => a.posture === 'sit' || a.posture === 'sofa'],
  ['idle', () => true],
];
export function charStateOf(a) {
  for (const [s, f] of CHAR_STATE_RULES) if (f(a)) return s;
  return 'idle';
}

// Baris monitor dari snapshot (100% terlacak): title = judul tugas ≤28 kar
// atau 'Siap menerima arahan'; msg = pesan terakhir ≤32 kar (<60 mnt);
// status = statusNote atau presenceLabel.
export function buildMonitorLines(member, now = Date.now()) {
  if (!member) return { title: 'Siap menerima arahan', msg: '', status: '' };
  const title = member.activeTaskTitle ? shortStr(member.activeTaskTitle, 28) : 'Siap menerima arahan';
  let msg = '';
  if (member.lastMsgText && member.lastMsgAt && (now - Date.parse(member.lastMsgAt)) < 3600000) {
    msg = shortStr(member.lastMsgText, 32);
  } else if (member.lastSeenAt) {
    msg = 'terakhir aktif ' + hhmm(member.lastSeenAt);
  }
  const status = member.statusNote ? shortStr(member.statusNote, 32) : (member.presenceLabel || '');
  return { title, msg, status };
}
function hhmm(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

export const ISO_GRID = { cols: 16, rows: 12, tileW: 68, tileH: 34 };
const NAV_SCALE = 2;
const NAV_W = ISO_GRID.cols * NAV_SCALE; // 32
const NAV_H = ISO_GRID.rows * NAV_SCALE; // 24

export const OFFICE_ZONES = [
  { id: 'director', x0: 0, y0: 0, x1: 5.5, y1: 4.5 },
  { id: 'meeting', x0: 6.5, y0: 0, x1: 15.8, y1: 5.0 },
  { id: 'server', x0: 0, y0: 7.05, x1: 1.42, y1: 9.55 },
  { id: 'workfloor', x0: 0, y0: 5.0, x1: 10.9, y1: 11.8 },
  { id: 'lounge', x0: 11.0, y0: 5.4, x1: 15.8, y1: 11.8 },
];

export const SERVER_HIT = { x0: 0.06, y0: 7.12, x1: 1.10, y1: 9.46 };
// Warna lampu status rak dari presenceTier nyata (bukan beban karangan).
export function rackStatusColor(tierCounts) {
  if ((tierCounts?.active ?? 0) > 0) return '#34d399';
  if ((tierCounts?.recent ?? 0) > 0) return '#f59e0b';
  return '#94a3b8';
}
// Aksen palet utama per zona (tetap konsisten di semua layar).
export const ZONE_ACCENTS = { director: '#0f766e', meeting: '#f5b301', server: '#10b981', workfloor: '#0f766e', lounge: '#f472b6' };

export const DESK_SLOTS = [
  { x: 1.75, y: 6.55, deskX: 1.75, deskY: 6.45, seatX: 1.75, seatY: 7.25 },
  { x: 4.45, y: 6.55, deskX: 4.45, deskY: 6.45, seatX: 4.45, seatY: 7.25 },
  { x: 7.15, y: 6.55, deskX: 7.15, deskY: 6.45, seatX: 7.15, seatY: 7.25 },
  { x: 9.75, y: 6.55, deskX: 9.75, deskY: 6.45, seatX: 9.75, seatY: 7.25 },
  { x: 2.25, y: 9.85, deskX: 2.25, deskY: 9.75, seatX: 2.25, seatY: 10.55 },
  { x: 5.35, y: 9.85, deskX: 5.35, deskY: 9.75, seatX: 5.35, seatY: 10.55 },
  { x: 8.45, y: 9.85, deskX: 8.45, deskY: 9.75, seatX: 8.45, seatY: 10.55 },
];

export const MEETING_TABLE = { cx: 11.2, cy: 2.45 };
// Ronde 3D-4: podium presenter di depan layar LED (ujung timur, ≥0,8 dari
// semua kursi rapat supaya separation steering tidak mendorong presenter).
export const MEETING_PODIUM = { x: 14.55, y: 1.05 };
export const MEETING_OWNER_SEAT = { x: 10.5, y: 1.45 };
export const MEETING_SEATS = [
  { x: 9.15, y: 2.55 },
  { x: 12.15, y: 1.05 },
  { x: 9.45, y: 3.75 },
  { x: 13.45, y: 1.35 },
  { x: 10.75, y: 3.95 },
  { x: 12.05, y: 3.35 },
  { x: 13.25, y: 2.55 },
];

export const OFFICE_POIS = [
  { id: 'coffee', x: 13.85, y: 7.30, facing: 'n', posture: 'stand', activity: 'coffee', prop: 'mug', badge: '☕ Ngopi', zoneLabel: 'Menyeduh Espresso di Lounge', minWait: 9, maxWait: 15 },
  { id: 'sofa1', x: 12.08, y: 10.22, facing: 'n', posture: 'sofa', activity: 'sofa', prop: 'mug', badge: 'Istirahat · di Lounge', zoneLabel: 'Istirahat di Sofa Lounge', minWait: 11, maxWait: 18 },
  { id: 'sofa2', x: 13.08, y: 10.22, facing: 'n', posture: 'sofa', activity: 'sofa', prop: 'mug', badge: 'Istirahat · di Lounge', zoneLabel: 'Istirahat di Sofa Lounge', minWait: 10, maxWait: 17 },
  { id: 'chat1', x: 12.05, y: 8.32, facing: 'e', posture: 'stand', activity: 'chatting', prop: 'mug', badge: 'Istirahat · di Lounge', zoneLabel: 'Istirahat di Lounge', minWait: 8, maxWait: 14 },
  { id: 'chat2', x: 13.05, y: 8.32, facing: 'w', posture: 'stand', activity: 'chatting', prop: 'mug', badge: 'Istirahat · di Lounge', zoneLabel: 'Istirahat di Lounge', minWait: 8, maxWait: 14 },
  { id: 'server', x: 1.44, y: 8.28, facing: 'w', posture: 'stand', activity: 'server_check', prop: 'pad', badge: 'Melihat rak server', zoneLabel: 'Melihat rak server', minWait: 9, maxWait: 14 },
  { id: 'sop', x: 14.22, y: 9.25, facing: 'e', posture: 'stand', activity: 'sop', prop: 'pad', badge: 'Melihat rak SOP', zoneLabel: 'Melihat rak SOP', minWait: 8, maxWait: 13 },
  { id: 'window', x: 8.15, y: 1.25, facing: 'n', posture: 'stand', activity: 'stretch', prop: '', badge: '🌆 Peregangan', zoneLabel: 'Peregangan & Menikmati Skyline', minWait: 7, maxWait: 12 },
  { id: 'water', x: 12.50, y: 7.22, facing: 'n', posture: 'stand', activity: 'coffee', prop: 'mug', badge: '💧 Minum', zoneLabel: 'Ambil Minum di Pantry Lounge', minWait: 7, maxWait: 11 },
];

function facingToYaw(facing) {
  if (facing === 's' || facing === 'se') return 0.35;
  if (facing === 'sw') return -0.45;
  if (facing === 'n' || facing === 'ne') return Math.PI - 0.25;
  if (facing === 'nw') return -Math.PI + 0.35;
  if (facing === 'e') return Math.PI * 0.5;
  if (facing === 'w') return -Math.PI * 0.5;
  return 0.35;
}

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (TAU)) - Math.PI;
  if (diff < -Math.PI) diff += TAU;
  return a + diff * t;
}

export const DIRECTOR_HOME = { x: 2.55, y: 2.55, deskX: 2.55, deskY: 1.65, inboxX: 3.45, inboxY: 1.75 };

const CHAR_PALETTES = [
  { shirtTop: '#1f7a5c', shirtBot: '#124c39', pants: '#22312d', shoe: '#1a2421', hair: '#231b18', hairHi: '#463832', skin: '#f5cfb3', blush: '#eb9f8c', hairKind: 'part', acc: 'lanyard', screenCol: '#34d399' },
  { shirtTop: '#2f68b8', shirtBot: '#1d437a', pants: '#232c38', shoe: '#1b222c', hair: '#1d222b', hairHi: '#3d4657', skin: '#ecc09c', blush: '#e0957e', hairKind: 'short', acc: 'glasses', screenCol: '#60a5fa' },
  { shirtTop: '#d4653b', shirtBot: '#994120', pants: '#2c2623', shoe: '#211c19', hair: '#382116', hairHi: '#613b29', skin: '#f6d4b2', blush: '#ec9e8b', hairKind: 'bun', acc: 'collar', screenCol: '#fb923c' },
  { shirtTop: '#7d4ba3', shirtBot: '#522d6e', pants: '#24212c', shoe: '#191720', hair: '#1f1924', hairHi: '#42364d', skin: '#e8b892', blush: '#dc8f79', hairKind: 'wave', acc: 'headphones', screenCol: '#c084fc' },
  { shirtTop: '#288296', shirtBot: '#185664', pants: '#202d30', shoe: '#172124', hair: '#2c211a', hairHi: '#523e32', skin: '#f3caa6', blush: '#e79b88', hairKind: 'bob', acc: 'glasses-round', screenCol: '#2dd4bf' },
  { shirtTop: '#bf8226', shirtBot: '#865812', pants: '#2b261f', shoe: '#211d17', hair: '#211c17', hairHi: '#453b31', skin: '#eabd96', blush: '#df927b', hairKind: 'curly', acc: 'lanyard', screenCol: '#fbbf24' },
  { shirtTop: '#be4b74', shirtBot: '#852d4c', pants: '#2b2226', shoe: '#20191c', hair: '#281c20', hairHi: '#4f3840', skin: '#f5cfa9', blush: '#ea9d89', hairKind: 'ponytail', acc: 'collar', screenCol: '#f472b6' },
  { shirtTop: '#4a7650', shirtBot: '#2f5034', pants: '#222b23', shoe: '#19201a', hair: '#241e1a', hairHi: '#473c35', skin: '#e9bb93', blush: '#dd907a', hairKind: 'short', acc: 'glasses', screenCol: '#4ade80' },
];

const OWNER_PALETTE = {
  shirtTop: '#D97706', shirtBot: '#b45309', pants: '#1a2622', shoe: '#121b18',
  hair: '#1a1d1c', hairHi: '#39423f', skin: '#f1c9a5', blush: '#e59b86', hairKind: 'director', acc: 'gold-pin', screenCol: '#fbbf24',
};


export const CAMERA_PRESETS = {
  cinematic3d: { id: 'cinematic3d', label: '3D Sinematik', yaw: 0.68, pitch: 0.44, persp: 0.62, zoom: 1.08 },
  iso: { id: 'iso', label: 'Isometrik', yaw: 0.7854, pitch: 0.60, persp: 0.16, zoom: 1.06 },
  top: { id: 'top', label: 'Denah Atas', yaw: 0.7854, pitch: 1.5708, persp: 0.24, zoom: 0.96 },
  meetingClose: { id: 'meetingClose', label: 'Close-up Rapat', yaw: 0.94, pitch: 0.42, persp: 0.62, zoom: 1.62, look: [11.2, 2.45] },
  loungeLow: { id: 'loungeLow', label: 'Low-angle Lounge', yaw: 1.04, pitch: 0.30, persp: 0.62, zoom: 1.35, look: [13.4, 8.6] },
  studioWide: { id: 'studioWide', label: 'Wide Studio', yaw: 1.18, pitch: 0.36, persp: 0.62, zoom: 0.85, look: [8, 6] },
};
const UNIT_PX = 48;
const CAM_DIST = 26;

// Ronde 3D-4: nilai kamera + trigonometri — dulu 10 baris identik di
// project3D + unproject3D.
function camGeom(cam = {}) {
  const d = CAMERA_PRESETS.cinematic3d;
  const yaw = cam.yaw ?? d.yaw;
  const pitch = cam.pitch ?? d.pitch;
  return { ox: cam.ox ?? 0, oy: cam.oy ?? 0, z: cam.z ?? 1, persp: clamp(cam.persp ?? d.persp, 0, 0.92),
    cosY: Math.cos(yaw), sinY: Math.sin(yaw), cosP: Math.cos(pitch), sinP: Math.sin(pitch) };
}

export function project3D(gx, gy, gz = 0, cam = {}) {
  const { ox, oy, z, persp, cosY, sinY, cosP, sinP } = camGeom(cam);
  const wx = gx - ISO_GRID.cols * 0.5;
  const wy = gy - ISO_GRID.rows * 0.5;
  const rx = wx * cosY - wy * sinY;
  const ry = wx * sinY + wy * cosY;
  const camZ = Math.max(4.5, CAM_DIST - ry * cosP - gz * sinP);
  const pScale = 1 / (1 + ((camZ - CAM_DIST) / CAM_DIST) * persp);
  const unit = UNIT_PX * z * pScale;
  return {
    x: ox + rx * unit,
    y: oy + (ry * sinP - gz * cosP) * unit,
    scale: pScale,
    depth: ry,
  };
}

export function unproject3D(sx, sy, cam = {}) {
  const { ox, oy, z, persp, cosY, sinY, cosP, sinP } = camGeom(cam);
  const nx = (sx - ox) / (UNIT_PX * z);
  const ny = (sy - oy) / (UNIT_PX * z);
  const k = (cosP * persp) / CAM_DIST;
  const div = sinP + ny * k;
  const ry = Math.abs(div) < 1e-5 ? 0 : ny / div;
  const denom = Math.max(0.18, 1 - ry * k);
  const rx = nx * denom;
  const wx = rx * cosY + ry * sinY;
  const wy = -rx * sinY + ry * cosY;
  return {
    gx: wx + ISO_GRID.cols * 0.5,
    gy: wy + ISO_GRID.rows * 0.5,
  };
}

export function zoneAt(gx, gy) {
  for (const z of OFFICE_ZONES) {
    if (gx >= z.x0 && gx <= z.x1 && gy >= z.y0 && gy <= z.y1) return z.id;
  }
  return 'workfloor';
}

// ====================== GRID HALANGAN 2D & PATHFINDING A* ======================

function buildNavGrid() {
  const grid = new Uint8Array(NAV_W * NAV_H);
  const markRect = (x0, y0, x1, y1) => {
    const cx0 = clamp(Math.floor(x0 * NAV_SCALE), 0, NAV_W - 1);
    const cy0 = clamp(Math.floor(y0 * NAV_SCALE), 0, NAV_H - 1);
    const cx1 = clamp(Math.ceil(x1 * NAV_SCALE) - 1, 0, NAV_W - 1);
    const cy1 = clamp(Math.ceil(y1 * NAV_SCALE) - 1, 0, NAV_H - 1);
    for (let y = cy0; y <= cy1; y++) {
      for (let x = cx0; x <= cx1; x++) grid[y * NAV_W + x] = 1;
    }
  };

  markRect(0, 0, 16, 0.55);
  markRect(0, 0, 0.55, 12);
  markRect(15.45, 0, 16, 12);
  markRect(0, 11.45, 16, 12);

  markRect(5.5, 0, 5.95, 4.95);
  markRect(0, 4.55, 2.45, 4.95);
  markRect(4.0, 4.55, 5.95, 4.95);

  markRect(6.5, 0, 6.95, 4.95);
  markRect(6.5, 4.55, 9.45, 4.95);
  markRect(11.05, 4.55, 16, 4.95);

  markRect(1.35, 1.15, 3.8, 2.1);

  for (let cy = 0; cy < NAV_H; cy++) {
    for (let cx = 0; cx < NAV_W; cx++) {
      const gx = (cx + 0.5) / NAV_SCALE;
      const gy = (cy + 0.5) / NAV_SCALE;
      const dx = gx - MEETING_TABLE.cx;
      const dy = gy - MEETING_TABLE.cy;
      const along = (dx - dy) * 0.5;
      const across = (dx + dy) * 0.5;
      if ((along * along) / (1.58 * 1.58) + (across * across) / (0.68 * 0.68) <= 1) {
        grid[cy * NAV_W + cx] = 1;
      }
    }
  }

  for (const s of DESK_SLOTS) {
    markRect(s.deskX - 0.8, s.deskY - 0.38, s.deskX + 0.8, s.deskY + 0.34);
  }

  // Klaster 3x42U Rak Server AI Mewah di dinding kiri Area Bilik Tim (x: 0.05..0.98, menyisakan lorong inspeksi x>=1.0)
  markRect(0.05, 7.05, 0.98, 9.50);

  markRect(13.05, 6.05, 15.5, 7.05);
  markRect(14.7, 8.05, 15.6, 10.55);
  markRect(11.45, 10.52, 13.75, 11.18);

  return grid;
}

const NAV_GRID = buildNavGrid();

export function isWalkable(gx, gy) {
  const cx = Math.floor(gx * NAV_SCALE);
  const cy = Math.floor(gy * NAV_SCALE);
  if (cx < 0 || cx >= NAV_W || cy < 0 || cy >= NAV_H) return false;
  return NAV_GRID[cy * NAV_W + cx] === 0;
}

function nearestWalkableCell(gx, gy) {
  const scx = clamp(Math.floor(gx * NAV_SCALE), 1, NAV_W - 2);
  const scy = clamp(Math.floor(gy * NAV_SCALE), 1, NAV_H - 2);
  if (NAV_GRID[scy * NAV_W + scx] === 0) return { cx: scx, cy: scy };
  for (let r = 1; r <= 6; r++) {
    let best = null, bestD = Infinity;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const nx = scx + dx, ny = scy + dy;
        if (nx >= 1 && nx < NAV_W - 1 && ny >= 1 && ny < NAV_H - 1 && NAV_GRID[ny * NAV_W + nx] === 0) {
          const d = dx * dx + dy * dy;
          if (d < bestD) { bestD = d; best = { cx: nx, cy: ny }; }
        }
      }
    }
    if (best) return best;
  }
  return { cx: 11, cy: 10 };
}

function lineClear(ax, ay, bx, by) {
  const steps = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay) * 4));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (!isWalkable(ax + (bx - ax) * t, ay + (by - ay) * t)) return false;
  }
  return true;
}

export function computeOfficePath(from, to) {
  const start = { x: clamp(from.x, 0.7, 15.2), y: clamp(from.y, 0.7, 11.2) };
  const rawEnd = { x: clamp(to.x, 0.7, 15.2), y: clamp(to.y, 0.7, 11.2) };
  const sCell = nearestWalkableCell(start.x, start.y);
  const gCell = nearestWalkableCell(rawEnd.x, rawEnd.y);
  const end = isWalkable(rawEnd.x, rawEnd.y)
    ? rawEnd
    : { x: (gCell.cx + 0.5) / NAV_SCALE, y: (gCell.cy + 0.5) / NAV_SCALE };

  if (Math.hypot(end.x - start.x, end.y - start.y) < 0.25) return [end];
  if (lineClear(start.x, start.y, end.x, end.y)) return [end];

  const total = NAV_W * NAV_H;
  const gScore = new Float32Array(total).fill(Infinity);
  const fScore = new Float32Array(total).fill(Infinity);
  const cameFrom = new Int16Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const inOpen = new Uint8Array(total);

  const startIdx = sCell.cy * NAV_W + sCell.cx;
  const goalIdx = gCell.cy * NAV_W + gCell.cx;
  gScore[startIdx] = 0;
  fScore[startIdx] = Math.hypot(gCell.cx - sCell.cx, gCell.cy - sCell.cy);

  const open = [startIdx];
  inOpen[startIdx] = 1;
  const dirs = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414],
  ];

  let found = false;
  while (open.length) {
    let bestI = 0;
    for (let i = 1; i < open.length; i++) {
      if (fScore[open[i]] < fScore[open[bestI]]) bestI = i;
    }
    const cur = open[bestI];
    open[bestI] = open[open.length - 1];
    open.pop();
    inOpen[cur] = 0;

    if (cur === goalIdx) { found = true; break; }
    closed[cur] = 1;

    const cx = cur % NAV_W;
    const cy = (cur / NAV_W) | 0;

    for (const [dx, dy, cost] of dirs) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || nx >= NAV_W || ny < 0 || ny >= NAV_H) continue;
      const nIdx = ny * NAV_W + nx;
      if (closed[nIdx] || NAV_GRID[nIdx] === 1) continue;
      if (dx !== 0 && dy !== 0 && (NAV_GRID[cy * NAV_W + nx] === 1 || NAV_GRID[ny * NAV_W + cx] === 1)) continue;

      const tentative = gScore[cur] + cost;
      if (tentative < gScore[nIdx]) {
        cameFrom[nIdx] = cur;
        gScore[nIdx] = tentative;
        fScore[nIdx] = tentative + Math.hypot(gCell.cx - nx, gCell.cy - ny);
        if (!inOpen[nIdx]) { open.push(nIdx); inOpen[nIdx] = 1; }
      }
    }
  }

  if (!found) return [end];

  const rawPts = [];
  let cur = goalIdx;
  while (cur !== -1 && cur !== startIdx) {
    const cx = cur % NAV_W;
    const cy = (cur / NAV_W) | 0;
    rawPts.push({ x: (cx + 0.5) / NAV_SCALE, y: (cy + 0.5) / NAV_SCALE });
    cur = cameFrom[cur];
  }
  rawPts.reverse();
  if (rawPts.length) rawPts[rawPts.length - 1] = end;
  else rawPts.push(end);

  const smooth = [];
  let anchor = start;
  let i = 0;
  while (i < rawPts.length) {
    let furthest = i;
    for (let j = rawPts.length - 1; j > i; j--) {
      if (lineClear(anchor.x, anchor.y, rawPts[j].x, rawPts[j].y)) {
        furthest = j;
        break;
      }
    }
    smooth.push(rawPts[furthest]);
    anchor = rawPts[furthest];
    i = furthest + 1;
  }
  return smooth;
}

export function officeThemeAmbiance(now = Date.now(), dark = false, override = 'auto') {
  const mode = override && override !== 'auto' ? override : null;
  const hour = new Date(now).getHours();
  const effKey = mode || (dark ? 'night' : (hour >= 5 && hour < 11 ? 'morning' : hour >= 11 && hour < 15 ? 'day' : hour >= 15 && hour < 18 ? 'sunset' : 'night'));
  if (effKey === 'night' && (dark || mode === 'night')) {
    return {
      key: 'night',
      bgTop: '#07120f', bgMid: '#0c1d19', bgBot: '#132a24',
      matDot: 'rgba(110, 218, 178, 0.08)',
      skyTop: '#091726', skyBot: '#1f4454',
      sunAlpha: 0.04, lampGlow: 0.95,
      label: 'Mode Studio Malam',
    };
  }
  if (effKey === 'morning') {
    return {
      key: 'morning',
      bgTop: '#cfe6de', bgMid: '#e6f0ea', bgBot: '#efe7d8',
      matDot: 'rgba(24, 92, 72, 0.085)',
      skyTop: '#7cc2f2', skyBot: '#fde8be',
      sunAlpha: 0.22, lampGlow: 0.14,
      label: 'Pagi cerah di studio',
    };
  }
  if (effKey === 'day') {
    return {
      key: 'day',
      bgTop: '#d2e6de', bgMid: '#e7f1ec', bgBot: '#dde9e2',
      matDot: 'rgba(24, 92, 72, 0.08)',
      skyTop: '#63b5f0', skyBot: '#dcf1fc',
      sunAlpha: 0.17, lampGlow: 0.08,
      label: 'Siang produktif di studio',
    };
  }
  if (effKey === 'sunset') {
    return {
      key: 'sunset',
      bgTop: '#edd7c7', bgMid: '#ece7dd', bgBot: '#d7e5e0',
      matDot: 'rgba(120, 74, 42, 0.08)',
      skyTop: '#e3885c', skyBot: '#fcd69d',
      sunAlpha: 0.24, lampGlow: 0.52,
      label: 'Sore hangat di studio',
    };
  }
  return {
    key: 'night',
    bgTop: '#d3e0dd', bgMid: '#e1e9e6', bgBot: '#d5dfdb',
    matDot: 'rgba(24, 72, 58, 0.08)',
    skyTop: '#14273a', skyBot: '#2e516b',
    sunAlpha: 0.06, lampGlow: 0.88,
    label: 'Suasana malam · lampu meja menyala',
  };
}

export function resolveBubbleBoxes(boxes, minX, maxX, minY) {
  const placed = boxes.map(b => ({ ...b }));
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i], b = placed[j];
        const pad = 8;
        const overlapX = Math.min(a.x + a.w + pad, b.x + b.w + pad) - Math.max(a.x, b.x);
        const overlapY = Math.min(a.y + a.h + pad, b.y + b.h + pad) - Math.max(a.y, b.y);
        if (overlapX > 0 && overlapY > 0) {
          if (b.y - overlapY >= minY) {
            b.y -= overlapY;
          } else {
            const shift = overlapX * 0.55;
            if (a.x <= b.x) {
              a.x = clamp(a.x - shift, minX, maxX - a.w);
              b.x = clamp(b.x + shift, minX, maxX - b.w);
            } else {
              a.x = clamp(a.x + shift, minX, maxX - a.w);
              b.x = clamp(b.x - shift, minX, maxX - b.w);
            }
          }
        }
      }
    }
  }
  return placed;
}

// ====================== SIMULASI KANTOR PERSISTEN ======================

export class OfficeSimulation {
  constructor() {
    this.actors = new Map();
    this.packets = [];
    this.ripples = [];
    this.sparks = [];
    this.footsteps = [];
    this.time = 0;
    this.selectedId = '';
    this.selectedZone = 'director';
    this.hovered = null;
    this.activeMeeting = null;
    this.reviewCount = 0;
    this.studioName = 'Studio Muse';
    this.prevTaskAssignees = new Map();
    this.prevTaskStatuses = new Map();
    this.hasSynced = false;
    this.prevLastMsgId = 0;
    this.directorManualUntil = 0;
    this.floorRoom = 'all';
    this.visibleIds = null;
    this.roamTimer = 1.6;
    this.roamCursor = 0;
    this.ensureOwner();
  }

  ensureOwner() {
    if (!this.actors.has('owner')) {
      this.actors.set('owner', {
        id: 'owner',
        isOwner: true,
        name: 'Anda (Direktur)',
        role: 'Pemilik Studio',
        x: DIRECTOR_HOME.x,
        y: DIRECTOR_HOME.y,
        waypoints: [],
        departDelay: 0,
        facing: 'se',
        yawRad: facingToYaw('se'),
        posture: 'sit',
        desiredPosture: 'sit',
        desiredFacing: 'se',
        walkPhase: 0,
        stepTick: 0,
        blinkOffset: 0.3,
        palette: OWNER_PALETTE,
        speaking: false,
        working: true,
        typingFresh: false,
        typeBurstUntil: 0,
        typeClock: 0,
        typeChars: 0,
        screenText: '',
        inMeeting: false,
        tier: 'active',
        xpLevel: 5,
        prop: '',
        bubbleText: '',
        bubbleUntil: 0,
        zoneLabel: 'Di Ruang Direktur',
      });
    }
    return this.actors.get('owner');
  }

  // Direktur tidak dianimasikan mengetik — kecuali burst 0.5 dtk saat owner
  // benar-benar mengirim pesan (dipanggil ui.js sesudah kirim).
  ownerTypeBurst() {
    const owner = this.ensureOwner();
    owner.typingFresh = true;
    owner.typeBurstUntil = this.time + 0.5;
    owner.typeClock = 0;
    owner.typeChars = 0;
  }

  spawnPacket({ from, to, kind = 'handoff', label = 'Estafet' }) {
    const path = computeOfficePath(from, to);
    if (!path.length) return;
    const fullPts = [{ x: from.x, y: from.y }, ...path];
    let totalDist = 0;
    for (let i = 1; i < fullPts.length; i++) {
      totalDist += Math.hypot(fullPts[i].x - fullPts[i - 1].x, fullPts[i].y - fullPts[i - 1].y);
    }
    this.packets.push({
      id: Math.random().toString(36).slice(2, 9),
      kind,
      label,
      x: from.x,
      y: from.y,
      waypoints: path,
      trail: [{ x: from.x, y: from.y }],
      totalDist: Math.max(0.5, totalDist),
      traveled: 0,
      speed: kind === 'brief' ? 5.4 : 4.2,
      done: false,
    });
    if (this.packets.length > 6) this.packets.shift();
  }

  addRipple(x, y, color = '#0f766e') {
    this.ripples.push({ x, y, r: 0.1, alpha: 0.92, color });
    if (this.ripples.length > 7) this.ripples.shift();
  }

  moveDirectorTo(gx, gy) {
    const owner = this.ensureOwner();
    const cell = nearestWalkableCell(gx, gy);
    const tx = isWalkable(gx, gy) ? clamp(gx, 0.75, 15.15) : (cell.cx + 0.5) / NAV_SCALE;
    const ty = isWalkable(gx, gy) ? clamp(gy, 0.75, 11.15) : (cell.cy + 0.5) / NAV_SCALE;
    owner.waypoints = computeOfficePath({ x: owner.x, y: owner.y }, { x: tx, y: ty });
    owner.departDelay = 0;
    owner.posture = owner.waypoints.length ? 'walk' : 'stand';
    owner.desiredPosture = 'stand';
    owner.desiredFacing = 'se';
    this.directorManualUntil = this.time + 28;
    this.addRipple(tx, ty, '#0f766e');
    return { x: tx, y: ty, zone: zoneAt(tx, ty) };
  }

  nudgeDirectorByKey(dx, dy, dt = 0.016) {
    const owner = this.ensureOwner();
    const speed = 3.8 * dt;
    owner.waypoints = [];
    const nx = clamp(owner.x + dx * speed, 0.75, 15.15);
    const ny = clamp(owner.y + dy * speed, 0.75, 11.15);
    if (isWalkable(nx, ny)) {
      owner.x = nx; owner.y = ny;
    } else if (isWalkable(nx, owner.y)) {
      owner.x = nx;
    } else if (isWalkable(owner.x, ny)) {
      owner.y = ny;
    }
    owner.posture = 'walk';
    owner.walkPhase += dt * 9.6;
    if (Math.abs(dx) > Math.abs(dy)) owner.facing = dx > 0 ? 'se' : 'nw';
    else owner.facing = dy > 0 ? 'sw' : 'ne';
    this.directorManualUntil = this.time + 28;
  }

  syncState(s, pulse, now = Date.now(), opts = {}) {
    if (!s) return;
    const firstSync = !this.hasSynced;
    this.studioName = s.name || 'Studio Muse';
    this.reviewCount = pulse?.reviewCount || 0;
    this.floorRoom = opts.floorRoom || 'all';
    const rooms = s.rooms || [];
    const selRoom = this.floorRoom === 'all' ? null : rooms.find(r => r.id === this.floorRoom);
    this.visibleIds = selRoom ? new Set(selRoom.members || []) : null;

    const recentSpeakers = opts.recentSpeakers || new Map();
    const activeMt = (s.meetings || []).find(mt => mt.active) || null;
    this.activeMeeting = activeMt;
    // Ronde 3D-4: presenter = pembicara PERTAMA (urutan aktor = urutan
    // _dirStep: owner dulu, lalu anggota) yang bicara saat rapat aktif.
    // Owner menang bila ia bicara; bila tidak, anggota bicara pertama.
    const ownerIsPres = Boolean(activeMt && this.actors.get('owner')?.speaking);
    const turnId = activeMt?.mode === 'round-robin' ? activeMt.participants[activeMt.turnIndex] : null;
    let presId = '';

    const activeMembers = (s.members || []).filter(m => m.active);
    const activeIds = new Set(['owner', ...activeMembers.map(m => m.id)]);
    for (const id of [...this.actors.keys()]) {
      if (!activeIds.has(id)) this.actors.delete(id);
    }

    const loadById = id => (pulse?.memberLoad || []).find(x => x.id === id);
    const latestMsgOf = id => {
      for (let i = (s.messages || []).length - 1; i >= 0; i--) {
        const m = s.messages[i];
        if (m.actor === id && m.kind === 'chat') return m;
      }
      return null;
    };

    const deskOfMember = new Map();
    let loungeAssignCount = 0;

    activeMembers.forEach((m, idx) => {
      const slot = DESK_SLOTS[idx % DESK_SLOTS.length];
      deskOfMember.set(m.id, slot);
      const ld = loadById(m.id);
      const inMeeting = Boolean(activeMt && (activeMt.participants || []).includes(m.id));
      const mtIdx = inMeeting ? activeMt.participants.indexOf(m.id) : -1;
      const responded = activeMt?.responded || [];
      const mtSpeaking = inMeeting && (activeMt.mode === 'round-robin' ? turnId === m.id : !responded.includes(m.id));

      const recentChat = latestMsgOf(m.id);
      const chatFresh = recentChat && (now - Date.parse(recentChat.at)) < 120000;
      const spokeRecently = recentSpeakers.has(m.id) && (now - recentSpeakers.get(m.id)) < 75000;
      const isSpeaking = Boolean(mtSpeaking || chatFresh || spokeRecently);
      // Ronde 3D-4: presenter pertama (bukan semua yang bicara).
      const isPres = inMeeting && isSpeaking && !ownerIsPres && !presId;
      if (isPres) presId = m.id;

      const tasks = (s.tasks || []).filter(t => t.assignee === m.id && t.status !== 'done');
      const stSet = new Set(tasks.map(t => t.status));
      const hasReview = stSet.has('review');
      const hasActive = stSet.has('active');
      const hasQueued = stSet.has('queued');
      const activeTaskObj = tasks.find(t => t.status === 'active') || tasks.find(t => t.status === 'review') || tasks[0] || null;
      const tier = ld?.tier || 'quiet';

      let homeTarget = { x: slot.seatX, y: slot.seatY };
      let desiredPosture = 'sit';
      let desiredFacing = 'ne';
      let zoneLabel = 'Di Pod Meja Kerja';
      let initActivity = '';
      let initActivityBadge = '';
      let initProp = '';
      const isIdle = !inMeeting && !hasActive && !hasQueued && !hasReview && !isSpeaking && m.statusState !== 'working';

      if (inMeeting && mtIdx >= 0) {
        if (isPres) {
          // Ronde 3D-4: presenter berdiri di podium di depan layar LED.
          homeTarget = { x: MEETING_PODIUM.x, y: MEETING_PODIUM.y };
          desiredPosture = 'stand';
          desiredFacing = 'sw';
          zoneLabel = 'Presentasi di Podium';
        } else {
          const seat = MEETING_SEATS[mtIdx % MEETING_SEATS.length];
          homeTarget = { x: seat.x, y: seat.y };
          desiredPosture = 'sit';
          desiredFacing = (seat.x + seat.y) < (MEETING_TABLE.cx + MEETING_TABLE.cy) ? 'se' : 'nw';
          // Lihat ke arah pembicara giliran saat rapat (bukan facing tetap).
          if (turnId && turnId !== m.id && activeMt) {
            const spkIdx = (activeMt.participants || []).indexOf(turnId);
            const spkSeat = spkIdx >= 0 ? MEETING_SEATS[spkIdx % MEETING_SEATS.length] : null;
            if (spkSeat) {
              const dx = spkSeat.x - seat.x, dy = spkSeat.y - seat.y;
              desiredFacing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'se' : 'nw') : (dy > 0 ? 'sw' : 'ne');
            }
          }
          zoneLabel = 'Di Ruang Rapat Kaca';
        }
      } else if (isIdle && loungeAssignCount < 1 && idx === 1) {
        loungeAssignCount += 1;
        homeTarget = { x: 12.08, y: 10.22 };
        desiredPosture = 'sofa';
        desiredFacing = 'n';
        zoneLabel = 'Istirahat di Sofa Lounge';
        initActivity = 'sofa';
        initActivityBadge = 'Istirahat · di Lounge';
        initProp = 'mug';
      }

      const palIdx = Number.isInteger(Number(m.avatar)) ? Number(m.avatar) % CHAR_PALETTES.length : (m.color || idx) % CHAR_PALETTES.length;
      let actor = this.actors.get(m.id);
      const prevTier = actor?.tier;
      if (!actor) {
        // Tanpa teleport: pegawai baru masuk lewat pintu koridor lalu jalan ke meja.
        // Pengecualian: sync pertama (posisi awal) dan ganti ruangan via filter.
        const walkIn = !inMeeting && (!firstSync || idx === 0 || idx === 2);
        const walkInStart = walkIn
          ? { x: clamp(homeTarget.x + 1.6, 1.2, 11.4), y: 5.35 }
          : homeTarget;
        actor = {
          id: m.id,
          isOwner: false,
          x: walkInStart.x,
          y: walkInStart.y,
          homeX: homeTarget.x,
          homeY: homeTarget.y,
          waypoints: (walkInStart !== homeTarget) ? computeOfficePath(walkInStart, homeTarget) : [],
          departDelay: idx * 0.16,
          facing: desiredFacing,
          yawRad: facingToYaw(desiredFacing),
          desiredFacing,
          posture: (walkInStart !== homeTarget) ? 'walk' : desiredPosture,
          desiredPosture,
          walkPhase: idx * 0.85,
          stepTick: 0,
          blinkOffset: (idx * 1.17) % 4.5,
          slotIndex: idx,
          palette: paletteForMember(m, false, palIdx),
          prop: initProp,
          activity: initActivity,
          activityBadge: initActivityBadge,
          poiId: '',
          isIdle,
          roamState: 'home',
          poiWait: 0,
          bubbleText: '',
          bubbleUntil: 0,
          bubblePriority: 0,
          fadeAlpha: 1,
          exiting: false,
          hidden: false,
          sitDropCur: desiredPosture === 'sit' || desiredPosture === 'sofa' ? 4.2 : 0,
          typeClock: 0,
          typeChars: 0,
        };
        this.actors.set(m.id, actor);
      }

      actor.name = m.nickname || m.name;
      actor.fullName = m.name;
      actor.role = m.role;
      actor.palette = paletteForMember(m, false, palIdx);
      actor.slotIndex = idx;
      actor.tier = tier;
      actor.inMeeting = inMeeting;
      actor.speaking = isSpeaking;
      actor.working = tier === 'active' || hasActive;
      // Satu sumber kebenaran mengetik (§3.3): statusState snapshot (sudah di-ageing
      // 5 mnt). Pertahanan berlapis: klien memverifikasi sendiri kesegaran
      // stempelnya — tanpa stempel sah / lebih dari 5 mnt = basi (mati ≤1 dtk).
      const statusAt = Date.parse(m.statusUpdatedAt || '');
      actor.typingFresh = m.statusState === 'working' && Number.isFinite(statusAt) && (now - statusAt) < 300000;
      actor.statusState = m.statusState || '';
      actor.statusUpdatedAt = m.statusUpdatedAt || null;
      actor.lastMsgText = recentChat ? recentChat.body : '';
      actor.lastMsgAt = recentChat ? recentChat.at : null;
      actor.lastSeenAt = m.lastSeen || null;
      actor.presenceLabel = ld?.presenceLabel || '';
      actor.screenText = recentChat ? recentChat.body : (activeTaskObj?.title || '');
      actor.taskStatus = activeTaskObj?.status || '';
      actor.taskHops = activeTaskObj?.hops || 0;
      // Masuk/keluar jujur (§2.3): tier → quiet = jalan ke pintu lalu memudar
      // (0.8 dtk); kembali aktif = masuk lagi dari pintu. Tanpa pop muncul/hilang.
      // Hotfix karakter-HP 6a: jangan mulai exit bila aktor punya tugas aktif —
      // visibilitas selaras dengan definisi "kerja" di header (tier active ATAU hasActive).
      if (prevTier && prevTier !== 'quiet' && tier === 'quiet' && !actor.exiting && !actor.hidden && !hasActive) {
        actor.exiting = true;
        actor.exitPhase = 'walk';
        const door = { x: clamp(homeTarget.x + 1.6, 1.2, 11.4), y: 5.35 };
        actor.waypoints = computeOfficePath({ x: actor.x, y: actor.y }, door);
        actor.departDelay = 0;
        actor.posture = 'walk';
        actor.desiredPosture = 'stand';
      }
      // Hotfix karakter-HP 6b (race tier-flip): unhide bila tier saat ini BUKAN
      // quiet dan aktor hidden — TANPA syarat prevTier === 'quiet'. Penugasan
      // actor.tier di atas terjadi sebelum cek ini, sehingga flip quiet→active
      // selama jalan-keluar/fade membuat prevTier sudah 'active' di sync
      // berikut dan aktor tersangkut hidden selamanya bila syarat itu dipertahankan.
      if (tier !== 'quiet' && actor.hidden) {
        actor.hidden = false;
        actor.exiting = false;
        actor.fadeAlpha = 1;
        const door = { x: clamp(homeTarget.x + 1.6, 1.2, 11.4), y: 5.35 };
        actor.x = door.x;
        actor.y = door.y;
        actor.waypoints = computeOfficePath(door, homeTarget);
        actor.departDelay = 0;
        actor.posture = 'walk';
      }
      // Hotfix karakter-HP 6b (lanjutan): tier pulih SELAMA jalan-keluar/fade
      // (hidden masih false) → batalkan exit sebelum fade sempat menyelesaikan
      // hidden; logika home di bawah mengarahkan waypoint kembali ke meja.
      if (tier !== 'quiet' && actor.exiting && !actor.hidden) {
        actor.exiting = false;
        actor.fadeAlpha = 1;
      }
      actor.hasReview = hasReview;
      actor.hasActive = hasActive;
      actor.hasQueued = hasQueued;
      actor.isIdle = isIdle;
      actor.activeTaskTitle = activeTaskObj?.title || '';
      actor.statusNote = m.statusNote || '';
      actor.xpLevel = m.skillLevel || 1;
      actor.homeX = homeTarget.x;
      actor.homeY = homeTarget.y;
      actor.homePosture = desiredPosture;
      actor.homeFacing = desiredFacing;
      actor.homeZoneLabel = zoneLabel;
      actor.visible = !this.visibleIds || this.visibleIds.has(m.id);

      if (recentChat && recentChat.id !== actor._bubbleMsgId) {
        const ageS = (now - Date.parse(recentChat.at)) / 1000;
        if (ageS < 6) {
          actor._bubbleMsgId = recentChat.id;
          actor.bubbleText = shortStr(recentChat.body, 60);
          actor.bubbleUntil = this.time + (6 - ageS);
          actor.bubblePriority = 3;
        }
      }

      // Begitu ada tugas baru, mention, atau rapat -> segera hentikan santai & jalan cepat ke meja kerja / rapat!
      // Tanpa teleport: selalu lewat computeOfficePath (kecepatan naik 1.5x bila jarak >6 tile).
      const mustSnapHome = inMeeting || isSpeaking || hasActive || hasQueued || hasReview;
      if (mustSnapHome && actor.exiting) {
        actor.exiting = false;
        actor.hidden = false;
        actor.fadeAlpha = 1;
      }
      if (mustSnapHome && actor.roamState !== 'home') {
        actor.roamState = 'home';
        actor.poiWait = 0;
        actor.poiId = '';
        actor.activity = '';
        actor.activityBadge = '';
        actor.prop = '';
      }
      if (actor.roamState === 'home' && !actor.exiting) {
        actor.desiredPosture = desiredPosture;
        actor.desiredFacing = desiredFacing;
        actor.zoneLabel = zoneLabel;
        if (mustSnapHome) {
          actor.activity = '';
          actor.activityBadge = '';
          actor.prop = '';
        } else {
          actor.activity = initActivity;
          actor.activityBadge = initActivityBadge;
          actor.prop = initProp;
        }
        const curGoal = actor.waypoints.at(-1) || { x: actor.x, y: actor.y };
        if (Math.hypot(curGoal.x - homeTarget.x, curGoal.y - homeTarget.y) > 0.45) {
          actor.waypoints = computeOfficePath({ x: actor.x, y: actor.y }, homeTarget);
          actor.departDelay = mustSnapHome ? 0.04 : idx * 0.14;
          actor.posture = 'walk';
          actor.hurry = Math.hypot(homeTarget.x - actor.x, homeTarget.y - actor.y) > 6;
        }
      }
    });

    // Ronde 3D-4: presenter tunggal (dipakai sorotan 2D + cincin GL).
    this.presenterId = ownerIsPres ? 'owner' : presId;
    // Ronde 3D-4: giliran round-robin berpindah (event nyata) -> pembicara
    // baru angkat tangan 2 dtk. hasSynced mencegah picu saat sync pertama.
    if (this.hasSynced && turnId && turnId !== this._prevTurn) {
      const na = this.actors.get(turnId);
      if (na) na.handUntil = this.time + 2;
    }
    this._prevTurn = turnId;

    // Agregat jujur untuk LED rak + telemetri (aktivitas 60 dtk terakhir, revisi, tier).
    this.recentActivity60 = (s.messages || []).filter(mm => mm.at && (now - Date.parse(mm.at)) < 60000).length;
    this.revision = s.revision;
    this.tierCounts = { active: 0, recent: 0, quiet: 0 };
    for (const mm of activeMembers) {
      const t = (pulse?.memberLoad || []).find(x => x.id === mm.id)?.tier || 'quiet';
      if (this.tierCounts[t] != null) this.tierCounts[t] += 1;
    }

    const owner = this.ensureOwner();
    const ownerTarget = ownerIsPres ? MEETING_PODIUM : (activeMt ? MEETING_OWNER_SEAT : { x: DIRECTOR_HOME.x, y: DIRECTOR_HOME.y });
    owner.inMeeting = Boolean(activeMt);
    owner.zoneLabel = ownerIsPres ? 'Presentasi di Podium' : (activeMt ? 'Memimpin Ruang Rapat' : 'Di Ruang Direktur');
    owner.desiredPosture = ownerIsPres ? 'stand' : 'sit';
    owner.desiredFacing = ownerIsPres ? 'sw' : 'se';
    // Ronde 3D-4: home owner mengikuti target (podium saat presentasi) —
    // sebelumnya homeX/homeY tidak pernah diset, jadi presenter owner tidak
    // punya "rumah" yang konsisten dengan anggota.
    owner.homeX = ownerTarget.x;
    owner.homeY = ownerTarget.y;
    if (this.time >= this.directorManualUntil) {
      const ownerGoal = owner.waypoints.at(-1) || { x: owner.x, y: owner.y };
      if (Math.hypot(ownerGoal.x - ownerTarget.x, ownerGoal.y - ownerTarget.y) > 0.5) {
        owner.waypoints = computeOfficePath({ x: owner.x, y: owner.y }, ownerTarget);
        owner.departDelay = 0;
        owner.posture = 'walk';
      }
    }

    const tasks = s.tasks || [];
    for (const t of tasks) {
      const prevAss = this.prevTaskAssignees.get(t.id);
      const prevSt = this.prevTaskStatuses.get(t.id);
      const curDesk = deskOfMember.get(t.assignee);

      if (prevAss && prevAss !== t.assignee && curDesk) {
        const fromDesk = deskOfMember.get(prevAss) || { seatX: DIRECTOR_HOME.x, seatY: DIRECTOR_HOME.y };
        this.spawnPacket({
          from: { x: fromDesk.seatX, y: fromDesk.seatY },
          to: { x: curDesk.seatX, y: curDesk.seatY },
          kind: 'handoff',
          label: shortStr(t.title, 24),
        });
      } else if (!prevSt && t.status === 'queued' && curDesk && this.hasSynced) {
        this.spawnPacket({
          from: { x: owner.x, y: owner.y },
          to: { x: curDesk.seatX, y: curDesk.seatY },
          kind: 'brief',
          label: shortStr(t.title, 24),
        });
      } else if (prevSt && prevSt !== 'review' && t.status === 'review' && curDesk) {
        this.spawnPacket({
          from: { x: curDesk.seatX, y: curDesk.seatY },
          to: { x: DIRECTOR_HOME.inboxX, y: DIRECTOR_HOME.inboxY },
          kind: 'review',
          label: shortStr(t.title, 24),
        });
      } else if (prevSt && prevSt !== 'done' && t.status === 'done') {
        // Tahap 2: transisi nyata → done = celebrate 2 dtk (tanpa prevSt tidak).
        const ac = this.actors.get(t.assignee);
        if (ac) ac.celebrateUntil = this.time + 2;
      }
    }
    this.prevTaskAssignees = new Map(tasks.map(t => [t.id, t.assignee]));
    this.prevTaskStatuses = new Map(tasks.map(t => [t.id, t.status]));

    const newest = (s.messages || []).at(-1);
    if (newest && newest.id > this.prevLastMsgId) {
      if (this.prevLastMsgId > 0 && newest.actor === 'owner' && newest.kind === 'chat') {
        const ageS = (now - Date.parse(newest.at)) / 1000;
        owner.bubbleText = shortStr(newest.body, 60);
        owner.bubbleUntil = this.time + Math.max(0.5, 6 - ageS);
        owner.bubblePriority = 3;
        owner.speaking = true;
        for (const mid of (newest.mentions || []).slice(0, 2)) {
          const d = deskOfMember.get(mid);
          if (d) {
            this.spawnPacket({
              from: { x: owner.x, y: owner.y },
              to: { x: d.seatX, y: d.seatY },
              kind: 'brief',
              label: '@' + (this.actors.get(mid)?.name || 'Tim'),
            });
          }
        }
      }
      // Ronde 3D-4: pesan baru saat rapat (event nyata) -> pendengar rapat
      // mengangguk 1,5 dtk. Bukan isi pesan yang dibaca — hanya kedatangannya.
      if (activeMt && this.prevLastMsgId > 0 && newest.kind === 'chat' && newest.actor) {
        for (const a of this.actors.values()) if (a.inMeeting && a.id !== newest.actor) a.nodUntil = this.time + 1.5;
      }
      this.prevLastMsgId = newest.id;
    }

    this.hasSynced = true;
  }

  updateMicroRoutines(dt, reducedMotion) {
    if (reducedMotion || this.activeMeeting) return;
    const employees = [...this.actors.values()].filter(a => !a.isOwner && a.visible !== false);
    if (!employees.length) return;

    const usedPoiIds = new Set(employees.map(a => a.poiId).filter(Boolean));

    for (const a of employees) {
      if (a.roamState === 'to_poi' && a.waypoints.length === 0) {
        a.roamState = 'at_poi';
        const poi = OFFICE_POIS.find(p => p.id === a.poiId);
        const minW = poi?.minWait || 8;
        const maxW = poi?.maxWait || 14;
        a.poiWait = minW + ((a.slotIndex * 2.3 + this.roamCursor * 1.7) % Math.max(1, maxW - minW));
        a.posture = poi?.posture || 'stand';
        a.facing = poi?.facing || 's';
      } else if (a.roamState === 'at_poi') {
        a.poiWait -= dt;
        if (a.poiWait <= 0) {
          usedPoiIds.delete(a.poiId);
          // Jika masih santai tanpa tugas, 55% lanjut ke aktivitas santai berikutnya (mis. dari Espresso ke Sofa atau Cek Server!)
          if (a.isIdle && ((this.roamCursor + a.slotIndex) % 3 !== 0)) {
            const avail = OFFICE_POIS.filter(p => p.id !== a.poiId && !usedPoiIds.has(p.id));
            if (avail.length) {
              const nextPoi = avail[this.roamCursor % avail.length];
              this.roamCursor += 1;
              usedPoiIds.add(nextPoi.id);
              a.roamState = 'to_poi';
              a.poiId = nextPoi.id;
              a.desiredPosture = nextPoi.posture || 'stand';
              a.desiredFacing = nextPoi.facing;
              a.activity = nextPoi.activity;
              a.activityBadge = nextPoi.badge;
              a.prop = nextPoi.prop;
              a.zoneLabel = nextPoi.zoneLabel;
              a.waypoints = computeOfficePath({ x: a.x, y: a.y }, { x: nextPoi.x, y: nextPoi.y });
              a.posture = 'walk';
              continue;
            }
          }
          a.roamState = 'returning';
          a.poiId = '';
          a.activity = '';
          a.activityBadge = '';
          a.desiredPosture = a.homePosture || 'sit';
          a.desiredFacing = a.homeFacing || 'ne';
          a.zoneLabel = a.homeZoneLabel || 'Di Pod Meja Kerja';
          a.waypoints = computeOfficePath({ x: a.x, y: a.y }, { x: a.homeX, y: a.homeY });
          a.posture = 'walk';
        }
      } else if (a.roamState === 'returning' && a.waypoints.length === 0) {
        a.roamState = 'home';
        a.poiId = '';
        a.activity = '';
        a.activityBadge = '';
        if (a.prop === 'pad' || a.prop === 'mug') a.prop = '';
      }
    }

    const idleCount = employees.filter(a => a.isIdle).length;
    const maxRoamers = Math.min(4, Math.max(2, idleCount));
    const activeRoamers = employees.filter(a => a.roamState !== 'home').length;
    if (activeRoamers >= maxRoamers) return;

    this.roamTimer -= dt;
    if (this.roamTimer > 0) return;
    this.roamTimer = idleCount >= 2 ? 3.2 : 5.2;

    // Prioritaskan pegawai yang benar-benar tidak punya tugas (isIdle) agar suasana santai realistis!
    let candidates = employees.filter(a =>
      a.isIdle &&
      !a.hidden &&
      a.roamState === 'home' &&
      a.waypoints.length === 0 &&
      !a.inMeeting &&
      !a.speaking
    );
    if (!candidates.length) {
      candidates = employees.filter(a =>
        !a.hidden &&
        a.roamState === 'home' &&
        a.waypoints.length === 0 &&
        !a.inMeeting &&
        !a.speaking &&
        !a.working &&
        this.selectedId !== a.id
      );
    }
    if (!candidates.length) return;

    const pick = candidates[this.roamCursor % candidates.length];
    const freePois = OFFICE_POIS.filter(p => !usedPoiIds.has(p.id));
    if (!freePois.length) return;

    // Jika sudah ada rekan di chat1, ajak kandidat berikutnya ke chat2 agar mengobrol berpasangan!
    let poi = null;
    if (usedPoiIds.has('chat1') && !usedPoiIds.has('chat2')) {
      poi = freePois.find(p => p.id === 'chat2');
    } else if (usedPoiIds.has('chat2') && !usedPoiIds.has('chat1')) {
      poi = freePois.find(p => p.id === 'chat1');
    }
    if (!poi) poi = freePois[this.roamCursor % freePois.length];
    this.roamCursor += 1;

    pick.roamState = 'to_poi';
    pick.poiId = poi.id;
    pick.desiredPosture = poi.posture || 'stand';
    pick.desiredFacing = poi.facing;
    pick.activity = poi.activity;
    pick.activityBadge = poi.badge;
    pick.prop = poi.prop;
    pick.zoneLabel = poi.zoneLabel;
    pick.waypoints = computeOfficePath({ x: pick.x, y: pick.y }, { x: poi.x, y: poi.y });
    pick.departDelay = 0.04;
    pick.posture = 'walk';
  }

  step(dtRaw = 0.016, reducedMotion = false) {
    const dt = Math.min(0.05, Math.max(0.001, dtRaw));
    this.time += dt;

    const owner = this.actors.get('owner');
    if (owner && owner.speaking && this.time > owner.bubbleUntil) owner.speaking = false;

    this.updateMicroRoutines(dt, reducedMotion);

    const actorsArr = [...this.actors.values()].filter(a => a.isOwner || a.visible !== false);

    // 1. Gerakan halus karakter di sepanjang rute A* + jejak langkah lembut
    for (const actor of actorsArr) {
      if (actor.waypoints.length) {
        if (reducedMotion) {
          const last = actor.waypoints.at(-1);
          actor.x = last.x;
          actor.y = last.y;
          actor.waypoints = [];
          actor.departDelay = 0;
          actor.posture = actor.desiredPosture || 'sit';
          actor.facing = actor.desiredFacing || 'ne';
          continue;
        }
        if (actor.departDelay > 0) {
          actor.departDelay = Math.max(0, actor.departDelay - dt);
          continue;
        }
        const next = actor.waypoints[0];
        const dx = next.x - actor.x;
        const dy = next.y - actor.y;
        const dist = Math.hypot(dx, dy);
        const speed = (actor.isOwner ? 3.2 : 2.55) * (actor.hurry ? 1.5 : 1);
        const move = speed * dt;
        if (dist <= move) {
          actor.x = next.x;
          actor.y = next.y;
          actor.waypoints.shift();
          if (!actor.waypoints.length) {
            actor.posture = actor.desiredPosture || 'sit';
            actor.facing = actor.desiredFacing || 'ne';
            actor.hurry = false;
          }
        } else {
          actor.x += (dx / dist) * move;
          actor.y += (dy / dist) * move;
          actor.posture = 'walk';
          actor.walkPhase += dt * 9.4;
          actor.stepTick = (actor.stepTick || 0) + dt;
          if (actor.stepTick > 0.34) {
            actor.stepTick = 0;
            this.footsteps.push({ x: actor.x, y: actor.y, alpha: 0.35, r: 0.08 });
            if (this.footsteps.length > 18) this.footsteps.shift();
          }
          const targetYaw = Math.atan2(dx, dy);
          actor.yawRad = lerpAngle(Number.isFinite(actor.yawRad) ? actor.yawRad : targetYaw, targetYaw, Math.min(1, dt * 11));
          if (Math.abs(dx) > Math.abs(dy)) actor.facing = dx > 0 ? 'se' : 'nw';
          else actor.facing = dy > 0 ? 'sw' : 'ne';
        }
      } else {
        const restYaw = facingToYaw(actor.facing || actor.desiredFacing || 's');
        actor.yawRad = lerpAngle(Number.isFinite(actor.yawRad) ? actor.yawRad : restYaw, restYaw, Math.min(1, dt * 8));
      }
    }

    // 1b. Keluar/hening (fade 0.8 dtk), duduk/berdiri (sitDrop 0.35 dtk),
    // peregangan sesekali, jam ketik (30-45 kar/dtk), burst direktur.
    for (const actor of actorsArr) {
      actor.charState = charStateOf(actor);
      if (actor.exiting && !actor.waypoints.length) {
        if (actor.exitPhase === 'walk') { actor.exitPhase = 'fade'; actor.fadeStart = this.time; }
        if (actor.exitPhase === 'fade') {
          actor.fadeAlpha = Math.max(0, 1 - (this.time - (actor.fadeStart || this.time)) / 0.8);
          if (actor.fadeAlpha <= 0) { actor.hidden = true; actor.exiting = false; }
        }
      }
      const sittingNow = (actor.posture === 'sit' || actor.posture === 'sofa') && !actor.waypoints.length;
      const sitTarget = sittingNow ? 4.2 : 0;
      actor.sitDropCur = (actor.sitDropCur ?? sitTarget) + (sitTarget - (actor.sitDropCur ?? sitTarget)) * Math.min(1, dt * 9);
      // Ronde 3D-1: thinkK diease 0→1/1→0 (~0,3 dtk) supaya tangan-di-dagu
      // tidak lompat saat thinking masuk/keluar; 2D + GL membaca nilai sama.
      const thinkTarget = actor.charState === 'think' && sittingNow ? 1 : 0;
      actor.thinkK = (actor.thinkK || 0) + (thinkTarget - (actor.thinkK || 0)) * Math.min(1, dt * 6);
      if (!reducedMotion && actor.isIdle && !actor.speaking && sittingNow && !actor.isOwner) {
        if (actor.nextStretch == null) actor.nextStretch = this.time + 45 + Math.random() * 45;
        if (this.time >= actor.nextStretch) { actor.stretchStart = this.time; actor.nextStretch = this.time + 45 + Math.random() * 45; }
      }
      if (actor.isOwner && actor.typeBurstUntil && this.time > actor.typeBurstUntil) {
        actor.typingFresh = false;
        actor.typeBurstUntil = 0;
      }
      const typingNow = Boolean(actor.typingFresh && sittingNow && !actor.inMeeting);
      if (typingNow) {
        const key = actor.screenText || '';
        if (actor.screenTextKey !== key) { actor.screenTextKey = key; actor.typeClock = 0; actor.typeChars = 0; }
        actor.typeClock = (actor.typeClock || 0) + dt;
        const hash = [...String(actor.id)].reduce((a, c) => a + c.charCodeAt(0), 0);
        const rate = 30 + (hash % 16);
        actor.typeChars = Math.min(key.length, Math.floor(actor.typeClock * rate));
      } else if ((actor.typeChars || 0) > 0) {
        actor.typeChars = Math.max(0, (actor.typeChars || 0) - dt * 90);
      }
    }

    for (const fs of this.footsteps) {
      fs.alpha -= dt * 0.55;
      fs.r += dt * 0.18;
    }
    this.footsteps = this.footsteps.filter(f => f.alpha > 0.02);

    // 2. Pemisahan ruang pribadi (separation steering) anti-tabrakan
    const minSep = 0.8;
    for (let i = 0; i < actorsArr.length; i++) {
      const a = actorsArr[i];
      if ((a.posture === 'sit' || a.posture === 'sofa') && !a.waypoints.length) continue;
      for (let j = i + 1; j < actorsArr.length; j++) {
        const b = actorsArr[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.001 && d < minSep) {
          const push = (minSep - d) * 0.36;
          const ux = dx / d, uy = dy / d;
          const ax = a.x + ux * push, ay = a.y + uy * push;
          if (isWalkable(ax, ay)) { a.x = ax; a.y = ay; }
          if ((b.posture !== 'sit' && b.posture !== 'sofa') || b.waypoints.length) {
            const bx = b.x - ux * push, by = b.y - uy * push;
            if (isWalkable(bx, by)) { b.x = bx; b.y = by; }
          }
        }
      }
    }

    // 3. Partikel ketikan — HANYA bila typingFresh (statusState segar).
    if (!reducedMotion && !this.degraded && Math.random() < dt * 3.8) {
      const workingActors = actorsArr.filter(a => !a.isOwner && a.typingFresh && a.posture === 'sit' && !a.inMeeting);
      if (workingActors.length) {
        const w = workingActors[(Math.random() * workingActors.length) | 0];
        const slot = DESK_SLOTS[w.slotIndex % DESK_SLOTS.length];
        if (slot) {
          this.sparks.push({
            x: slot.deskX + (Math.random() - 0.5) * 0.45,
            y: slot.deskY,
            z: 0.96,
            vy: 0.48,
            alpha: 0.9,
            color: w.palette?.screenCol || '#34d399',
          });
          if (this.sparks.length > 16) this.sparks.shift();
        }
      }
    }
    for (const sp of this.sparks) {
      sp.z += sp.vy * dt;
      sp.alpha -= dt * 0.72;
    }
    this.sparks = this.sparks.filter(sp => sp.alpha > 0.04);

    // 4. Paket kurir berkas melengkung parabolik 3D
    for (const pkt of this.packets) {
      if (!pkt.waypoints.length) { pkt.done = true; continue; }
      const next = pkt.waypoints[0];
      const dx = next.x - pkt.x;
      const dy = next.y - pkt.y;
      const dist = Math.hypot(dx, dy);
      const move = pkt.speed * dt;
      if (dist <= move) {
        pkt.x = next.x;
        pkt.y = next.y;
        pkt.traveled += dist;
        pkt.waypoints.shift();
        if (!pkt.waypoints.length) {
          pkt.done = true;
          this.addRipple(pkt.x, pkt.y, pkt.kind === 'review' ? '#e5941d' : '#0f766e');
        }
      } else {
        pkt.x += (dx / dist) * move;
        pkt.y += (dy / dist) * move;
        pkt.traveled += move;
      }
      pkt.trail.push({ x: pkt.x, y: pkt.y });
      if (pkt.trail.length > 16) pkt.trail.shift();
    }
    this.packets = this.packets.filter(p => !p.done);

    for (const r of this.ripples) {
      r.r += dt * 1.35;
      r.alpha -= dt * 1.1;
    }
    this.ripples = this.ripples.filter(r => r.alpha > 0.02);
  }
}

// ====================== RENDERER DIORAMA ARSITEKTURAL & KARAKTER 3/4 v4 ======================

function drawIsoQuad(ctx, pts, fill, stroke = null, lineWidth = 1) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
}


export class OfficeCanvasController {
  constructor(sim, callbacks = {}) {
    this.sim = sim;
    this.callbacks = callbacks;
    this.canvas = null;
    this.ctx = null;
    this.glCanvas = null;
    this.glRenderer = null;
    this._glCam = null;
    this.rafId = 0;
    this.lastTs = 0;
    this.camMode = 'cinematic3d';
    const defCam = CAMERA_PRESETS.cinematic3d;
    this.zoom = defCam.zoom;
    this.targetZoom = defCam.zoom;
    this.yaw = defCam.yaw;
    this.targetYaw = defCam.yaw;
    this.pitch = defCam.pitch;
    this.targetPitch = defCam.pitch;
    this.persp = defCam.persp;
    this.targetPersp = defCam.persp;
    this.panX = 0;
    this.panY = 0;
    this.targetPanX = 0;
    this.targetPanY = 0;
    this.lookGx = 8.0;
    this.lookGy = 6.0;
    this.targetLookGx = 8.0;
    this.targetLookGy = 6.0;
    this.followId = '';
    this.dragOrbitMode = false;
    this.ambianceOverride = 'auto';
    this.width = 920;
    this.height = 580;
    this.dark = false;
    this.now = Date.now();
    this.keys = new Set();
    this.dragging = false;
    this.orbiting = false;
    this.dragMoved = false;
    this.dragCaptured = false;
    this.dragStart = { x: 0, y: 0, panX: 0, panY: 0, lookGx: 8, lookGy: 6, yaw: defCam.yaw, pitch: defCam.pitch };
    this.pointers = new Map();
    this.pinchDist = 0;
    this.pinchZoom0 = defCam.zoom;
    this.autoOrbit = false;
    this.autoOrbitTime = 0;
    // 3D-3 Mode Sutradara — default MATI (Q5); lihat toggleDirector.
    this.director = false; this._dirMt = false; this._dirCel = 0; this._dirSpk = ''; this._dirFol = ''; this._dirFu = 0; this._dirApp = false;
    this.hideRoof = false;
    this.calm = false; this.degraded = false;
    try { this.calm = typeof localStorage !== 'undefined' && localStorage.getItem('ruang-muse.calm-motion') === '1'; } catch { /* abaikan */ }
    // Tahap 5.2: kualitas render (lihat setQuality) — default Auto.
    this.quality = 'auto'; this._dprStep = 0;
    try { const q = typeof localStorage !== 'undefined' && localStorage.getItem('ruang-muse.quality'); if (q === 'low' || q === 'medium' || q === 'high') this.quality = q; } catch { /* abaikan */ }
    this._resizeObs = null;
    this._lastCompact = null;
    this._mobileFramed = false;
    this._cam = this.currentTransform();
    this._boundLoop = this.loop.bind(this);
    this._boundVisibility = () => {
      if (document.hidden) return;
      if (this._reducedMotion()) { this.repaintOnce(); return; }
      this.resumeLoop();
    };
    this._loopPaused = false;
    this._boundResize = this.resize.bind(this);
    this._boundKeyDown = this.onKeyDown.bind(this);
    this._boundKeyUp = this.onKeyUp.bind(this);
    this._listeners = [];
  }

  attach(canvas, { dark = false, now = Date.now() } = {}) {
    this.dark = dark;
    this.now = now;
    if (this.canvas === canvas) {
      this.resize();
      this.resumeLoop();
      return;
    }
    this.detach();
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    const glEl = canvas.parentElement?.querySelector?.('#iso-office-gl') || null;
    if (glEl) {
      this.glCanvas = glEl;
      try {
        const renderer = new WebGLOfficeRenderer(glEl);
        this.glRenderer = renderer.ready ? renderer : null;
      } catch {
        this.glRenderer = null;
      }
      glEl.classList.toggle('is-active', Boolean(this.glRenderer?.ready));
    }
    this.resize();
    if (this.width < 560 && !this._mobileFramed) {
      this._mobileFramed = true;
      this.resetCamera();
      this.zoom = this.targetZoom;
      this.yaw = this.targetYaw;
      this.pitch = this.targetPitch;
      this.persp = this.targetPersp;
      this.panX = this.targetPanX;
      this.panY = this.targetPanY;
      this.lookGx = this.targetLookGx;
      this.lookGy = this.targetLookGy;
    }

    const on = (el, ev, fn, opts) => {
      el.addEventListener(ev, fn, opts);
      this._listeners.push([el, ev, fn, opts]);
    };
    on(canvas, 'pointerdown', e => this.onPointerDown(e));
    on(canvas, 'pointermove', e => this.onPointerMove(e));
    on(canvas, 'pointerup', e => this.onPointerUp(e));
    on(canvas, 'pointercancel', e => this.onPointerCancel(e));
    on(canvas, 'pointerleave', () => { this.sim.hovered = null; if (!this.pointers.size) { this.dragging = false; this.orbiting = false; } });
    on(canvas, 'contextmenu', e => e.preventDefault());
    on(canvas, 'dblclick', e => this.onDoubleClick(e));
    on(canvas, 'wheel', e => this.onWheel(e), { passive: false });
    on(window, 'resize', this._boundResize);
    on(window, 'orientationchange', () => setTimeout(this._boundResize, 90));
    on(window, 'keydown', this._boundKeyDown);
    on(window, 'keyup', this._boundKeyUp);
    on(document, 'visibilitychange', this._boundVisibility);
    // Hotfix karakter-HP 2: context loss → jatuh ke 2D secara eksplisit
    // (preventDefault + glRenderer = null); restored → init ulang renderer
    // (bila gagal, tetap 2D). Didaftar lewat on() agar detach() membersihkannya.
    if (this.glCanvas) {
      on(this.glCanvas, 'webglcontextlost', e => { e?.preventDefault?.(); this._onGLContextLost(); });
      on(this.glCanvas, 'webglcontextrestored', () => this._onGLContextRestored());
    }
    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObs = new ResizeObserver(() => this.resize());
      this._resizeObs.observe(canvas.parentElement || canvas);
    }

    this.lastTs = performance.now();
    this._scheduleLoop();
    if (this._loopPaused) this.repaintOnce();
    this._updateIsoDiag();
  }

  // Hotfix karakter-HP 2: context WebGL hilang → jatuh ke 2D secara eksplisit.
  // render() berikut memakai cabang fallback 2D (glRenderer null, _glCam null).
  _onGLContextLost() {
    if (this.glRenderer) {
      try { this.glRenderer.destroy(); } catch {}
      this.glRenderer = null;
    }
    this._glCam = null;
    if (this.glCanvas?.classList?.toggle) {
      try { this.glCanvas.classList.toggle('is-active', false); } catch {}
    }
    this._lastRenderError = new Error('webglcontextlost — fallback 2D');
    if (typeof window !== 'undefined') {
      try { window.__isoLastError = 'webglcontextlost — fallback 2D'; } catch {}
    }
    this._updateIsoDiag();
    try { this.render(); } catch {}
  }

  // Hotfix karakter-HP 2: context kembali → init ulang renderer; bila gagal,
  // glRenderer tetap null dan kantor lanjut di 2D.
  _onGLContextRestored() {
    if (!this.glCanvas || this.glRenderer) return;
    try {
      const renderer = new WebGLOfficeRenderer(this.glCanvas);
      this.glRenderer = renderer.ready ? renderer : null;
    } catch {
      this.glRenderer = null;
    }
    if (this.glCanvas?.classList?.toggle) {
      try { this.glCanvas.classList.toggle('is-active', Boolean(this.glRenderer?.ready)); } catch {}
    }
    this._updateIsoDiag();
  }

  detach() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    if (this._resizeObs) {
      this._resizeObs.disconnect();
      this._resizeObs = null;
    }
    for (const [el, ev, fn, opts] of this._listeners) el.removeEventListener(ev, fn, opts);
    this._listeners = [];
    if (this.glRenderer) {
      this.glRenderer.destroy();
      this.glRenderer = null;
    }
    this.glCanvas = null;
    this._glCam = null;
    // Hotfix karakter-HP 5: hapus baris diagnostik saat unmount.
    try { this._diagEl?.remove?.(); } catch {}
    this._diagEl = null;
    // Gelombang B §1.6: bebaskan cache lapisan statis saat unmount.
    this._staticCanvas = null;
    this._staticKey = '';
    this.canvas = null;
    this.ctx = null;
  }

  useWebGL() {
    return Boolean(this.glRenderer?.ready && this._glCam);
  }

  setAmbiance(mode = 'auto') {
    const allowed = ['auto', 'morning', 'day', 'sunset', 'night'];
    this.ambianceOverride = allowed.includes(mode) ? mode : 'auto';
    return this.ambianceOverride;
  }

  toggleFollow(memberId) {
    this._dirOff();
    const id = memberId || this.sim.selectedId || '';
    if (!id || this.followId === id) {
      this.followId = '';
      return '';
    }
    const actor = this.sim.actors.get(id);
    if (!actor) {
      this.followId = '';
      return '';
    }
    this.followId = id;
    this.autoOrbit = false;
    this.focusPoint(actor.x, actor.y, this.width < 560 ? 1.45 : 1.52);
    return this.followId;
  }

  toggleRoof(force) {
    this.hideRoof = typeof force === 'boolean' ? force : !this.hideRoof;
    this._staticKey = ''; // Paksa bangun ulang lapisan statis (dinding/atap ikut cache).
    return this.hideRoof;
  }

  toggleDragOrbit(force) {
    this.dragOrbitMode = typeof force === 'boolean' ? force : !this.dragOrbitMode;
    return this.dragOrbitMode;
  }

  setTheme(dark, now = Date.now()) {
    this.dark = dark;
    this.now = now;
  }

  setZoom(nextZoom) {
    // Hotfix karakter-HP 3: abaikan zoom non-finite (NaN/Infinity dari gestur)
    // agar targetZoom tidak pernah teracuni.
    if (!Number.isFinite(nextZoom)) return;
    this._dirOff();
    this.targetZoom = clamp(nextZoom, 0.62, 2.25);
  }

  setCameraMode(mode) {
    this._dirOff();
    const preset = CAMERA_PRESETS[mode] || CAMERA_PRESETS.cinematic3d;
    this.camMode = preset.id;
    this._applyPreset(preset);
    this.targetZoom = preset.zoom;
    if (this.width >= 560) {
      this.targetPanX = 0;
      this.targetPanY = 0;
    }
    // 3D-3: preset sinematik membawa titik tatap (look) — tanpa lantai zoom
    // minimum HP focusPoint (exact=true) supaya wide tetap wide di HP.
    if (preset.look) this.focusPoint(preset.look[0], preset.look[1], preset.zoom, true);
  }

  rotateYaw(deltaRad) {
    this._dirOff();
    this.autoOrbit = false;
    this.targetYaw = this.targetYaw + deltaRad;
  }

  toggleAutoOrbit(force) {
    this._dirOff();
    this.autoOrbit = typeof force === 'boolean' ? force : !this.autoOrbit;
    if (this.autoOrbit && this.camMode === 'top') {
      this.setCameraMode('cinematic3d');
    }
    return this.autoOrbit;
  }

  // 3D-3 Mode Sutradara — kamera mengikuti EVENT metadata yang sudah ada di
  // snapshot (bukan penilaian isi — engine inert, 0 secret LLM): rapat mulai
  // → preset rapat; tugas selesai (transisi nyata → done, sama seperti
  // celebrate Tahap 2) → follow pegawai itu 2 dtk; ada yang bicara →
  // sorot pembicara. Default MATI (Q5); gerakan manual apa pun mematikan
  // sutradara sampai dinyalakan lagi; tidak jalan saat Mode Tenang.
  toggleDirector(force) {
    this.director = typeof force === 'boolean' ? force : !this.director;
    if (this.director) {
      this._dirMt = Boolean(this.sim?.activeMeeting);
      let m = 0;
      for (const a of this.sim.actors.values()) m = Math.max(m, a.celebrateUntil || 0);
      this._dirCel = m; this._dirSpk = '';
    } else { this.followId = ''; this._dirFol = ''; this._dirSpk = ''; }
    return this.director;
  }

  _dirOff() {
    if (this._dirApp || !this.director) return;
    this.director = false; this.followId = ''; this._dirFol = ''; this._dirSpk = '';
  }

  _dirStep(reduced) {
    const s = this.sim;
    if (!s || this.calm || reduced) return;
    const mt = Boolean(s.activeMeeting);
    if (mt !== this._dirMt) {
      this._dirMt = mt;
      if (mt) {
        this._dirApp = true;
        try { this.focusZone('meeting'); } finally { this._dirApp = false; }
        this._dirSpk = ''; this._dirFol = '';
        return;
      }
    }
    if (this._dirFol) {
      if (s.time < this._dirFu) return;
      if (this.followId === this._dirFol) this.followId = '';
      this._dirFol = '';
    }
    let spk = null;
    for (const a of s.actors.values()) {
      if (a.celebrateUntil && a.celebrateUntil > s.time && a.celebrateUntil !== this._dirCel) {
        this._dirCel = a.celebrateUntil; this._dirFol = a.id; this._dirFu = s.time + 2; this._dirSpk = '';
        this.autoOrbit = false; this.followId = a.id;
        this.focusPoint(a.x, a.y, this.width < 560 ? 1.45 : 1.52);
        return;
      }
      if (!spk && a.speaking && !a.hidden && a.visible !== false) spk = a;
    }
    if (spk && spk.id !== this._dirSpk) {
      this._dirSpk = spk.id; this.autoOrbit = false; this.followId = '';
      this.focusPoint(spk.x, spk.y, 1.35);
    } else if (!spk) this._dirSpk = '';
  }

  setCalm(on) {
    this.calm = Boolean(on);
    try { localStorage.setItem('ruang-muse.calm-motion', this.calm ? '1' : '0'); } catch { /* abaikan */ }
    if (this.calm) {
      if (this.rafId) cancelAnimationFrame(this.rafId);
      this.rafId = 0; this._loopPaused = true;
    } else this.resumeLoop();
    return this.calm;
  }

  // Tahap 5.2: kualitas render Low/Medium/High/Auto — DPR + bayangan +
  // partikel + pemandangan jauh (skyline/awan). Auto = DPR adaptif mengikuti
  // FPS (lihat loop). Tersimpan seperti mode Tenang; bayangan ada di lapisan
  // statis sehingga ganti kualitas membangun ulang cache. Jarak pandang di
  // sini = pemandangan jauh di luar jendela; tidak ada LOD/culling (lihat 5.3).
  setQuality(q) {
    if (q !== 'low' && q !== 'medium' && q !== 'high') q = 'auto';
    this.quality = q; this._dprStep = 0; this._staticKey = '';
    try { localStorage.setItem('ruang-muse.quality', q); } catch { /* abaikan */ }
    if (this.sim) this.sim.degraded = this.degraded || q === 'low';
    this.resize();
    return this.quality;
  }

  // Masuk/keluar rapat: potong langsung (Q8) — tanpa animasi terbang 600 ms.
  // Masuk: kamera langsung ke pintu ruang rapat lalu ganti ke arena (done).
  // Keluar (back): kamera langsung kembali ke tampilan semua.
  flyToMeeting(done, back = false) {
    const z = OFFICE_ZONES.find(x => x.id === 'meeting');
    if (!z) { done?.(); return; }
    this._dirOff();
    this.focusZone('meeting');
    if (back) this.fitAll();
    // Potong langsung: snap semua nilai kamera ke tujuan, lalu done() segera.
    this.followId = ''; this.autoOrbit = false;
    this.lookGx = this.targetLookGx; this.lookGy = this.targetLookGy;
    this.zoom = this.targetZoom; this.panX = this.targetPanX; this.panY = this.targetPanY;
    this.yaw = this.targetYaw; this.pitch = this.targetPitch; this.persp = this.targetPersp;
    done?.();
  }

  _applyPreset(preset) {
    this.targetYaw = preset.yaw;
    this.targetPitch = preset.pitch;
    this.targetPersp = preset.persp;
  }

  fitAll() {
    this._dirOff();
    this.followId = '';
    const preset = CAMERA_PRESETS[this.camMode] || CAMERA_PRESETS.cinematic3d;
    this._applyPreset(preset);
    this.targetZoom = this.width < 560 ? 0.72 : Math.min(1.0, preset.zoom);
    this.targetPanX = 0;
    this.targetPanY = 0;
    this.targetLookGx = 8.0;
    this.targetLookGy = 6.0;
  }

  resetCamera() {
    this._dirOff();
    this.followId = '';
    const preset = CAMERA_PRESETS[this.camMode] || CAMERA_PRESETS.cinematic3d;
    this._applyPreset(preset);
    if (this.width < 560) {
      const hasMeeting = Boolean(this.sim?.activeMeeting);
      this.targetZoom = 1.04;
      this.focusPoint(hasMeeting ? 10.9 : 6.4, hasMeeting ? 2.8 : 6.2, 1.04);
      return;
    }
    this.targetZoom = preset.zoom;
    this.targetPanX = 0;
    this.targetPanY = 0;
    this.targetLookGx = 8.0;
    this.targetLookGy = 6.0;
  }

  _panTo(gx, gy) {
    const p = project3D(gx, gy, 0, {
      ox: 0, oy: 0, z: this.computeBaseZoom() * this.targetZoom,
      yaw: this.targetYaw, pitch: this.targetPitch, persp: this.targetPersp,
    });
    this.targetPanX = clamp(-p.x, -520, 520);
    this.targetPanY = clamp(-p.y, -340, 360);
  }

  focusZone(zoneId) {
    this._dirOff();
    this.followId = '';
    const z = OFFICE_ZONES.find(x => x.id === zoneId);
    if (!z) return;
    const cx = (z.x0 + z.x1) * 0.5;
    const cy = (z.y0 + z.y1) * 0.5;
    // Sudut orbit 3D khusus tiap ruangan agar terasa seperti kamera arsitektur 3D hidup!
    if (this.camMode === 'cinematic3d') {
      const zoneAngles = {
        director: { yaw: 0.54, pitch: 0.43 },
        meeting: { yaw: 0.94, pitch: 0.42 },
        server: { yaw: 1.18, pitch: 0.36 },
        workfloor: { yaw: 0.68, pitch: 0.46 },
        lounge: { yaw: 1.04, pitch: 0.44 },
      };
      const ang = zoneAngles[zoneId];
      if (ang) {
        this.targetYaw = ang.yaw;
        this.targetPitch = ang.pitch;
      }
    }
    this.targetZoom = zoneId === 'server'
      ? (this.width < 560 ? 1.48 : 1.56)
      : (this.width < 560 ? 1.24 : 1.30);
    this.targetLookGx = clamp(cx, 0.8, 15.2);
    this.targetLookGy = clamp(cy, 0.8, 11.2);
    this._panTo(cx, cy);
  }

  focusPoint(gx, gy, zoomBoost = 1.22, exact = false) {
    const minBoost = exact ? zoomBoost : (this.width < 560 ? Math.max(zoomBoost, 1.18) : zoomBoost);
    this.targetZoom = Math.max(this.targetZoom, minBoost);
    this.targetLookGx = clamp(gx, 0.8, 15.2);
    this.targetLookGy = clamp(gy, 0.8, 11.2);
    this._panTo(gx, gy);
  }

  computeBaseZoom() {
    const compact = this.width < 560;
    const fitW = (this.width - 8) / (compact ? 640 : 850);
    const fitH = (this.height - 12) / (compact ? 375 : 465);
    return clamp(Math.min(fitW, fitH), compact ? 0.68 : 0.66, 1.48);
  }

  resize() {
    if (!this.canvas) return;
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const w = Math.max(220, Math.round(rect?.width || 900));
    const h = Math.max(220, Math.round(rect?.height || 580));
    // S-5: batasi DPR di HP/layar kecil (pointer kasar atau lebar <760px):
    // kanvas 2,25x di layar kecil hanya membebani GPU tanpa beda kasatmata.
    const dprCap = (window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 760) ? 1.5 : 2;
    // Tahap 5.2: batas DPR per kualitas; Auto turun bertahap bila FPS rendah.
    const qCap = this.quality === 'low' ? 1 : this.quality === 'medium' ? Math.min(1.5, dprCap) : this.quality === 'auto' ? Math.min(dprCap, [2, 1.5, 1.25, 1][this._dprStep || 0]) : dprCap;
    const dpr = Math.min(qCap, window.devicePixelRatio || 1);
    const prevCompact = this._lastCompact;
    const nextCompact = w < 560;
    this.width = w;
    this.height = h;
    this._lastCompact = nextCompact;
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.glRenderer?.ready) {
      this.glRenderer.resize(w, h, dpr);
    }
    if (prevCompact !== null && prevCompact !== nextCompact && !this.dragging) {
      this.fitAll();
    }
  }

  currentWebGLCamera() {
    const baseDist = this.width < 560 ? 22.8 : 19.6;
    const dist = clamp(baseDist / Math.max(0.45, this.zoom), 7.2, 34.0);
    const fovDeg = this.camMode === 'iso' ? 28 : (this.camMode === 'top' ? 32 : 39);
    return buildCamera3D({
      targetGx: this.lookGx,
      targetGy: this.lookGy,
      yaw: this.yaw,
      pitch: clamp(this.pitch, 0.22, 1.5708),
      dist,
      fovDeg,
      width: this.width,
      height: this.height,
    });
  }

  currentTransform() {
    // Hotfix karakter-HP 3: sanitasi nilai kamera — satu NaN cukup membunuh
    // semua gradient (createLinearGradient melempar pada argumen non-finite).
    // Kembalikan ke default (zoom 1, pan 0, look tengah 8.0/6.0).
    if (!Number.isFinite(this.zoom)) this.zoom = 1;
    if (!Number.isFinite(this.targetZoom)) this.targetZoom = 1;
    if (!Number.isFinite(this.panX)) this.panX = 0;
    if (!Number.isFinite(this.panY)) this.panY = 0;
    if (!Number.isFinite(this.targetPanX)) this.targetPanX = 0;
    if (!Number.isFinite(this.targetPanY)) this.targetPanY = 0;
    if (!Number.isFinite(this.lookGx)) this.lookGx = 8.0;
    if (!Number.isFinite(this.lookGy)) this.lookGy = 6.0;
    if (!Number.isFinite(this.targetLookGx)) this.targetLookGx = 8.0;
    if (!Number.isFinite(this.targetLookGy)) this.targetLookGy = 6.0;
    const z = this.computeBaseZoom() * this.zoom;
    const ox = this.width * 0.5 + this.panX;
    const oy = this.height * (this.width < 560 ? 0.56 : 0.55) + this.panY;
    return { ox, oy, z, yaw: this.yaw, pitch: this.pitch, persp: this.persp };
  }

  canvasCoords(e) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  // Gelombang B §3.5: hit-test eksplisit rak server (sentuh: area +20%).
  serverHit(gx, gy) {
    const e = this._touchPointer ? 0.2 : 0;
    const w = SERVER_HIT.x1 - SERVER_HIT.x0, h = SERVER_HIT.y1 - SERVER_HIT.y0;
    return gx >= SERVER_HIT.x0 - w * e && gx <= SERVER_HIT.x1 + w * e
      && gy >= SERVER_HIT.y0 - h * e && gy <= SERVER_HIT.y1 + h * e;
  }

  hitTest(cx, cy) {
    if (this.useWebGL()) {
      const glCam = this._glCam;
      const sorted = [...this.sim.actors.values()]
        .filter(a => (a.isOwner || a.visible !== false) && a.hidden !== true)
        .map(a => ({ a, p: projectWorld3D(a.x, a.y, 0.82, glCam) }))
        .filter(x => x.p.visible)
        .sort((x, y) => x.p.cw - y.p.cw);
      for (const { a, p } of sorted) {
        const hitR = clamp(28 * p.scale, 18, 46);
        const dx = cx - p.x;
        const dy = cy - p.y;
        if (dx * dx + dy * dy <= hitR * hitR) {
          return a.isOwner ? { type: 'owner', id: 'owner' } : { type: 'member', id: a.id };
        }
      }
      const { gx, gy } = unprojectFloor3D(cx, cy, glCam, 0);
      if (gx >= 0 && gx <= ISO_GRID.cols && gy >= 0 && gy <= ISO_GRID.rows) {
        if (this.serverHit(gx, gy)) return { type: 'server' };
        return { type: 'floor', gx, gy, zone: zoneAt(gx, gy) };
      }
      return null;
    }
    const cam = this.currentTransform();
    const sinY = Math.sin(cam.yaw), cosY = Math.cos(cam.yaw);
    const sorted = [...this.sim.actors.values()]
      .filter(a => (a.isOwner || a.visible !== false) && a.hidden !== true)
      .sort((a, b) => ((b.x - 8) * sinY + (b.y - 6) * cosY) - ((a.x - 8) * sinY + (a.y - 6) * cosY));
    for (const a of sorted) {
      const p = project3D(a.x, a.y, 0, cam);
      const localZ = cam.z * p.scale;
      const hitR = Math.max(22, 30 * localZ);
      const dy = cy - (p.y - 21 * localZ);
      const dx = cx - p.x;
      if (dx * dx + dy * dy <= hitR * hitR) {
        return a.isOwner ? { type: 'owner', id: 'owner' } : { type: 'member', id: a.id };
      }
    }
    const { gx, gy } = unproject3D(cx, cy, cam);
    if (gx >= 0 && gx <= ISO_GRID.cols && gy >= 0 && gy <= ISO_GRID.rows) {
      if (this.serverHit(gx, gy)) return { type: 'server' };
      return { type: 'floor', gx, gy, zone: zoneAt(gx, gy) };
    }
    return null;
  }

  onPointerDown(e) {
    this._dirOff();
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
    this._touchPointer = e.pointerType === 'touch';
    const pt = this.canvasCoords(e);
    this.pointers.set(e.pointerId, pt);
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      this.pinchZoom0 = this.targetZoom;
      this.dragMoved = true;
      return;
    }
    this.orbiting = this.dragOrbitMode || (e.pointerType === 'mouse' && (e.button === 2 || e.shiftKey));
    this.dragging = true;
    this.dragMoved = false;
    this.dragCaptured = false;
    this.dragStart = {
      x: pt.x, y: pt.y,
      panX: this.panX, panY: this.panY,
      lookGx: this.lookGx, lookGy: this.lookGy,
      yaw: this.yaw, pitch: this.pitch,
    };
    if (e.pointerType !== 'touch' || this.canvas?.closest('.is-fullscreen') || this.dragOrbitMode) {
      this.canvas?.setPointerCapture?.(e.pointerId);
      this.dragCaptured = true;
    }
  }

  onPointerMove(e) {
    const pt = this.canvasCoords(e);
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, pt);

    if (this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinchDist > 12 && dist > 12) {
        this.setZoom(this.pinchZoom0 * (dist / this.pinchDist));
      }
      this.dragMoved = true;
      return;
    }

    if (this.dragging) {
      const dx = pt.x - this.dragStart.x;
      const dy = pt.y - this.dragStart.y;
      if (this.orbiting) {
        if (Math.hypot(dx, dy) > 4) {
          this.autoOrbit = false;
          this.dragMoved = true;
          if (this.glRenderer?.ready) {
            this.yaw = this.dragStart.yaw - dx * 0.0058;
            this.pitch = clamp(this.dragStart.pitch + dy * 0.0042, 0.22, 1.5708);
          } else {
            this.yaw = this.dragStart.yaw - dx * 0.0045;
            this.pitch = clamp(this.dragStart.pitch + dy * 0.0038, 0.34, 1.5708);
          }
          this.targetYaw = this.yaw;
          this.targetPitch = this.pitch;
        }
        return;
      }
      const isTouchInline = e.pointerType === 'touch' && !this.canvas?.closest('.is-fullscreen');
      // Di smartphone (non-fullscreen), izinkan swipe vertikal menggulir halaman secara alami!
      if (isTouchInline && !this.dragMoved && Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx) * 1.15) {
        this.dragging = false;
        return;
      }
      if (Math.hypot(dx, dy) > 7) {
        this.dragMoved = true;
        this.followId = '';
        if (!this.dragCaptured) {
          this.canvas?.setPointerCapture?.(e.pointerId);
          this.dragCaptured = true;
        }
        this.panX = clamp(this.dragStart.panX + dx, -520, 520);
        this.panY = clamp(this.dragStart.panY + dy, -340, 360);
        this.targetPanX = this.panX;
        this.targetPanY = this.panY;
        if (this.glRenderer?.ready) {
          const sens = 0.022 / Math.max(0.55, this.zoom);
          const cosY = Math.cos(this.yaw), sinY = Math.sin(this.yaw);
          const dRight = -dx * sens;
          const dFwd = -dy * sens * 1.18;
          this.lookGx = clamp(this.dragStart.lookGx + dRight * cosY + dFwd * sinY, 0.8, 15.2);
          this.lookGy = clamp(this.dragStart.lookGy - dRight * sinY + dFwd * cosY, 0.8, 11.2);
          this.targetLookGx = this.lookGx;
          this.targetLookGy = this.lookGy;
        }
        return;
      }
    }
    if (e.pointerType !== 'touch') {
      const hit = this.hitTest(pt.x, pt.y);
      this.sim.hovered = hit ? { ...hit, sx: pt.x, sy: pt.y } : null;
      this.canvas?.classList.toggle('is-pointer', Boolean(hit));
    }
    this.repaintOnce();
  }

  onPointerCancel(e) {
    this.pointers.delete(e.pointerId);
    if (!this.pointers.size) {
      this.dragging = false;
      this.orbiting = false;
      this.dragMoved = false;
      this.dragCaptured = false;
    }
  }

  onPointerUp(e) {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size > 0) return;
    const wasDrag = this.dragMoved;
    const wasDragging = this.dragging;
    const wasOrbit = this.orbiting;
    this.dragging = false;
    this.orbiting = false;
    this.dragMoved = false;
    this.dragCaptured = false;
    if (wasDrag || !wasDragging || wasOrbit) return;

    const pt = this.canvasCoords(e);
    const hit = this.hitTest(pt.x, pt.y);
    if (!hit) return;

    // Gelombang B §3.5: klik rak server membuka panel info — direktur diam.
    if (hit.type === 'server') {
      this.sim.selectedZone = 'server';
      this.callbacks.onSelectServer?.();
      return;
    }
    if (hit.type === 'member') {
      this.sim.selectedId = hit.id;
      this.sim.selectedZone = 'workfloor';
      const targetActor = this.sim.actors.get(hit.id);
      if (targetActor) {
        this.sim.addRipple(targetActor.x, targetActor.y, '#0f766e');
        const standSpot = nearestWalkableCell(targetActor.x, targetActor.y + 0.95);
        this.sim.moveDirectorTo((standSpot.cx + 0.5) / NAV_SCALE, (standSpot.cy + 0.5) / NAV_SCALE);
      }
      this.callbacks.onSelectMember?.(hit.id);
    } else if (hit.type === 'owner') {
      this.sim.selectedId = '';
      this.sim.selectedZone = 'director';
      this.callbacks.onSelectZone?.('director');
    } else if (hit.type === 'floor') {
      this.sim.moveDirectorTo(hit.gx, hit.gy);
      this.sim.selectedZone = hit.zone;
      if (hit.zone === 'meeting') this.callbacks.onSelectZone?.('meeting');
      else if (hit.zone === 'lounge') this.callbacks.onSelectZone?.('lounge');
      else if (hit.zone === 'server') this.callbacks.onSelectZone?.('server');
      else if (hit.zone === 'director') this.callbacks.onSelectZone?.('director');
    }
  }

  onDoubleClick(e) {
    const pt = this.canvasCoords(e);
    const hit = this.hitTest(pt.x, pt.y);
    if (hit?.type === 'member') this.callbacks.onOpenMember?.(hit.id);
    else if (hit?.type === 'floor' && hit.zone === 'meeting') this.callbacks.onOpenMeeting?.();
  }

  onWheel(e) {
    e.preventDefault();
    this.setZoom(this.targetZoom + (e.deltaY > 0 ? -0.12 : 0.12));
    this.repaintOnce();
  }

  onKeyDown(e) {
    if (document.activeElement?.matches?.('input, textarea, select, [contenteditable]')) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd', 'W', 'A', 'S', 'D'].includes(e.key)) {
      if (!this.canvas?.isConnected) return;
      this.keys.add(e.key.toLowerCase());
      if (e.key.startsWith('Arrow')) e.preventDefault();
    }
  }

  onKeyUp(e) {
    this.keys.delete(e.key.toLowerCase());
  }

  _reducedMotion() {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches || false;
  }

  // S-5: jeda loop animasi saat tab hidden / prefers-reduced-motion (hemat
  // baterai + hormati preferensi gerak). Loop hidup lagi lewat
  // visibilitychange (resumeLoop) atau interaksi langsung (repaintOnce).
  _scheduleLoop() {
    if (document.hidden || this._reducedMotion() || this.calm) { this.rafId = 0; this._loopPaused = true; return; }
    this._loopPaused = false;
    this.rafId = requestAnimationFrame(this._boundLoop);
  }

  resumeLoop() {
    if (!this.canvas?.isConnected || this.rafId) return;
    if (document.hidden || this._reducedMotion() || this.calm) return;
    this._loopPaused = false;
    this.lastTs = performance.now();
    this.rafId = requestAnimationFrame(this._boundLoop);
  }

  // Satu frame statis saat loop dijeda — tanpa menghidupkan animasi kembali.
  repaintOnce() {
    if (!this._loopPaused || document.hidden || !this.canvas?.isConnected) return;
    try { this.render(); } catch { /* abaikan: kanvas belum siap */ }
  }

  loop(ts) {
    if (!this.canvas?.isConnected) { this.detach(); return; }
    const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) * 0.001));
    this.lastTs = ts;
    this._fpsN = (this._fpsN || 0) + 1; this._fpsT = (this._fpsT || 0) + dt;
    // Hotfix karakter-HP 1 (P1 menurut 01): finally EKSPLISIT — frame berikut
    // terjadwal apa pun yang terjadi di badan loop, bukan hanya di step/render.
    try {
    if (this._fpsT >= 3) {
      const fps = this._fpsN / this._fpsT;
      this.degraded = fps < 30 ? true : fps > 50 ? false : this.degraded;
      // Tahap 5.2: Low mematikan partikel/awan/goyang seperti degraded; Auto
      // menurunkan DPR selangkah bila FPS <30, memulihkan bila FPS >50.
      this.sim.degraded = this.degraded || this.quality === 'low';
      if (this.quality === 'auto') {
        const step = fps < 30 ? Math.min(3, (this._dprStep || 0) + 1) : fps > 50 ? Math.max(0, (this._dprStep || 0) - 1) : (this._dprStep || 0);
        if (step !== (this._dprStep || 0)) { this._dprStep = step; this.resize(); }
      }
      this._fpsN = 0; this._fpsT = 0;
    }
    if (!document.hidden) {
      let kx = 0, ky = 0;
      if (this.keys.has('w') || this.keys.has('arrowup')) { kx -= 1; ky -= 1; }
      if (this.keys.has('s') || this.keys.has('arrowdown')) { kx += 1; ky += 1; }
      if (this.keys.has('a') || this.keys.has('arrowleft')) { kx -= 1; ky += 1; }
      if (this.keys.has('d') || this.keys.has('arrowright')) { kx += 1; ky -= 1; }
      if (kx || ky) {
        const len = Math.hypot(kx, ky);
        this.sim.nudgeDirectorByKey(kx / len, ky / len, dt);
      }
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches || false;
      if (this.followId && !this.dragging) {
        const fa = this.sim.actors.get(this.followId);
        if (fa) {
          this.targetLookGx = clamp(fa.x, 0.8, 15.2);
          this.targetLookGy = clamp(fa.y, 0.8, 11.2);
          this._panTo(fa.x, fa.y);
        } else {
          this.followId = '';
        }
      }
      if (this.autoOrbit && !reduced && !this.dragging) {
        this.autoOrbitTime += dt;
        // 2D = GL: putar kontinu (dulu 2D hanya osilasi yaw 0.76±0.28).
        this.targetYaw += dt * 0.24;
        this.targetPitch = 0.42 + Math.cos(this.autoOrbitTime * 0.28) * 0.05;
      }
      // 3D-3: Mode Sutradara — hanya bila tidak sedang diseret manual.
      if (this.director && !this.dragging) this._dirStep(reduced);
      if (!this.dragging) {
        const camEase = reduced ? 1 : (1 - Math.exp(-dt * 8.5));
        this.panX = lerp(this.panX, this.targetPanX, camEase);
        this.panY = lerp(this.panY, this.targetPanY, camEase);
        this.lookGx = lerp(this.lookGx, this.targetLookGx, camEase);
        this.lookGy = lerp(this.lookGy, this.targetLookGy, camEase);
        this.zoom = lerp(this.zoom, this.targetZoom, camEase);
        this.yaw = lerp(this.yaw, this.targetYaw, camEase);
        this.pitch = lerp(this.pitch, this.targetPitch, camEase);
        this.persp = lerp(this.persp, this.targetPersp, camEase);
      }
      // Hotfix karakter-HP 1 (watchdog): satu throw di step/render dulu membunuh
      // rantai rAF permanen (kanvas beku di frame statis). Tangkap, catat, dan
      // tetap jadwalkan frame berikutnya; sesudah 3 error beruntun, matikan GL.
      try {
        this.sim.step(dt, reduced);
        this.render();
        this._renderErrors = 0;
      } catch (err) {
        this._recordRenderError(err);
      }
    }
    } catch (err) {
      // Throw di luar step/render (mis. lerp kamera / follow) — catat juga.
      this._recordRenderError(err);
    } finally {
      this._scheduleLoop();
    }
  }

  // Hotfix karakter-HP 1: catat satu error loop (console + window.__isoLastError
  // + baris diagnostik); sesudah 3 beruntun, matikan GL dan lanjut paksa di 2D.
  _recordRenderError(err) {
    this._renderErrors = (this._renderErrors || 0) + 1;
    this._lastRenderError = err;
    try { console.error('[iso] render error #' + this._renderErrors, err); } catch {}
    if (typeof window !== 'undefined') {
      try { window.__isoLastError = String(err && err.message ? err.message : err); } catch {}
    }
    if (this._renderErrors >= 3) this._disableGLAfterErrors();
    this._updateIsoDiag();
  }

  // Hotfix karakter-HP 1: sesudah 3 error render beruntun, matikan renderer GL
  // dan lanjutkan paksa di 2D (render() berikut memakai cabang fallback).
  _disableGLAfterErrors() {
    if (!this.glRenderer) return;
    try { this.glRenderer.destroy(); } catch {}
    this.glRenderer = null;
    this._glCam = null;
    if (this.glCanvas?.classList?.toggle) {
      try { this.glCanvas.classList.toggle('is-active', false); } catch {}
    }
    try { this.render(); } catch {}
  }

  // Hotfix karakter-HP 5: satu baris diagnostik kecil di bawah kanvas — tampil
  // bila ?debug di URL atau sesudah 3 error render beruntun. HARUS memuat
  // jalur aktif (GL vs 2D), status konteks (gl.isContextLost() bila GL),
  // status loop rAF, dan isi sim.actors (jumlah + id yang hidden) — tanpa ini
  // diagnosis HP tetap buta. Format:
  // "jalur: GL/2D · gl: ok/hilang/gagal · loop: hidup/mati · aktor: n · hidden: … · error terakhir: …"
  _updateIsoDiag() {
    try {
      const debugParam = typeof location !== 'undefined' && /[?&]debug\b/.test(location.search || '');
      const show = debugParam || (this._renderErrors || 0) >= 3;
      let el = this._diagEl;
      if (!el) {
        const parent = this.canvas?.parentElement;
        if (!parent || typeof document === 'undefined' || typeof document.createElement !== 'function') return;
        el = document.createElement('div');
        el.className = 'iso-diag-line';
        if (el.style) el.style.cssText = 'font:11px/1.5 system-ui,sans-serif;opacity:.75;padding:2px 6px;';
        parent.appendChild(el);
        this._diagEl = el;
      }
      if (!show) { el.textContent = ''; if (el.style) el.style.display = 'none'; return; }
      if (el.style) el.style.display = '';
      const glReady = Boolean(this.glRenderer?.ready);
      const jalur = glReady ? 'GL' : '2D';
      let gl = 'gagal';
      if (glReady) {
        const rawGl = this.glRenderer?.gl;
        const lost = rawGl && typeof rawGl.isContextLost === 'function' ? rawGl.isContextLost() : false;
        gl = lost ? 'hilang' : 'ok';
      }
      const loop = this.rafId ? 'hidup' : (this._loopPaused ? 'jeda' : 'mati');
      const actors = [...(this.sim?.actors?.values() || [])];
      const hidden = actors.filter(a => a.hidden).map(a => a.name || a.id);
      const err = this._lastRenderError ? String(this._lastRenderError.message || this._lastRenderError) : '—';
      el.textContent = 'jalur: ' + jalur + ' · gl: ' + gl + ' · loop: ' + loop
        + ' · aktor: ' + actors.length + ' · hidden: ' + (hidden.join(',') || '—')
        + ' · error terakhir: ' + err;
    } catch {}
  }

  iso(gx, gy, gz = 0) {
    if (this.useWebGL()) return projectWorld3D(gx, gy, gz, this._glCam);
    return project3D(gx, gy, gz, this._cam);
  }

  depthOf(gx, gy, gz = 0) {
    const cam = this._cam;
    return (gx - ISO_GRID.cols * 0.5) * Math.sin(cam.yaw) + (gy - ISO_GRID.rows * 0.5) * Math.cos(cam.yaw) + gz * 0.04;
  }

  drawEllipse3D(cx, cy, cz, rxWorld, ryWorld, fill, stroke = null, lw = 1, rotRad = 0, segments = 22) {
    const ctx = this.ctx;
    const cosR = Math.cos(rotRad), sinR = Math.sin(rotRad);
    ctx.beginPath();
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * TAU;
      const lx = Math.cos(a) * rxWorld;
      const ly = Math.sin(a) * ryWorld;
      const gx = cx + lx * cosR - ly * sinR;
      const gy = cy + lx * sinR + ly * cosR;
      const pt = this.iso(gx, gy, cz);
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
  }

  box(gx, gy, gz, w, d, h, topC, leftC, rightC, stroke = null) {
    const p000 = this.iso(gx, gy, gz);
    const p100 = this.iso(gx + w, gy, gz);
    const p110 = this.iso(gx + w, gy + d, gz);
    const p010 = this.iso(gx, gy + d, gz);
    const p001 = this.iso(gx, gy, gz + h);
    const p101 = this.iso(gx + w, gy, gz + h);
    const p111 = this.iso(gx + w, gy + d, gz + h);
    const p011 = this.iso(gx, gy + d, gz + h);
    const sinY = Math.sin(this._cam.yaw);
    const cosY = Math.cos(this._cam.yaw);
    if (cosY >= 0) drawIsoQuad(this.ctx, [p010, p110, p111, p011], leftC, stroke, 0.75);
    else drawIsoQuad(this.ctx, [p000, p100, p101, p001], leftC, stroke, 0.75);
    if (sinY >= 0) drawIsoQuad(this.ctx, [p100, p110, p111, p101], rightC, stroke, 0.75);
    else drawIsoQuad(this.ctx, [p000, p010, p011, p001], rightC, stroke, 0.75);
    drawIsoQuad(this.ctx, [p001, p101, p111, p011], topC, stroke, 0.75);
  }

  // Gelombang B §1.1: tekstur lantai prosedural 64×64 per zona (tanpa aset baru).
  zonePattern(zoneId, dark) {
    if (typeof document === 'undefined') return null;
    this._patterns = this._patterns || new Map();
    const key = zoneId + '|' + (dark ? 'd' : 'l');
    if (this._patterns.has(key)) return this._patterns.get(key);
    const cv = document.createElement('canvas');
    cv.width = 64; cv.height = 64;
    const c = cv.getContext('2d');
    if (!c) { this._patterns.set(key, null); return null; }
    const D = dark;
    if (zoneId === 'director') { // karpet: dasar + border ganda
      c.fillStyle = D ? '#145a4633' : '#1258441a'; c.fillRect(0, 0, 64, 64);
      c.strokeStyle = D ? '#eec4628c' : '#c492308c';
      c.lineWidth = 2; c.strokeRect(4, 4, 56, 56);
      c.lineWidth = 1; c.strokeRect(9, 9, 46, 46);
    } else if (zoneId === 'meeting') { // ubin rapat: grid halus
      c.fillStyle = D ? '#ffffff08' : '#143c320d'; c.fillRect(0, 0, 64, 64);
      c.strokeStyle = D ? '#ffffff1a' : '#143c321f'; c.lineWidth = 1;
      for (let i = 0; i <= 64; i += 16) {
        c.beginPath(); c.moveTo(i, 0); c.lineTo(i, 64); c.stroke();
        c.beginPath(); c.moveTo(0, i); c.lineTo(64, i); c.stroke();
      }
    } else if (zoneId === 'workfloor') { // karpet tile 2 warna berselang
      c.fillStyle = D ? '#ffffff06' : '#143c320b';
      c.fillRect(0, 0, 32, 32); c.fillRect(32, 32, 32, 32);
      c.fillStyle = D ? '#ffffff0e' : '#143c3216';
      c.fillRect(32, 0, 32, 32); c.fillRect(0, 32, 32, 32);
    } else { // lounge: kayu — papan + nat
      c.fillStyle = D ? '#d28c461a' : '#96643214'; c.fillRect(0, 0, 64, 64);
      c.strokeStyle = D ? '#00000040' : '#78502838'; c.lineWidth = 1;
      for (let y = 0; y <= 64; y += 16) { c.beginPath(); c.moveTo(0, y); c.lineTo(64, y); c.stroke(); }
      for (const [x, y] of [[32, 0], [16, 16], [48, 32], [32, 48]]) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 16); c.stroke(); }
    }
    const pat = this.ctx ? this.ctx.createPattern(cv, 'repeat') : null;
    this._patterns.set(key, pat);
    return pat;
  }

  // Overlay tekstur pada quad zona (pola diulang mengikuti transform kanvas).
  drawZoneTexture(x0, y0, x1, y1, zoneId, dark) {
    const pat = this.zonePattern(zoneId, dark);
    if (!pat) return;
    drawIsoQuad(this.ctx, [this.iso(x0, y0), this.iso(x1, y0), this.iso(x1, y1), this.iso(x0, y1)], pat);
  }

  // Gelombang B §1.2: bayangan lembut searah cahaya per furnitur besar.
  // Pagi: matahari dari timur → bayangan ke barat (-x); sore sebaliknya.
  drawFurnitureShadows(amb, dark) {
    const dx = amb.key === 'morning' ? -0.34 : amb.key === 'sunset' ? 0.34 : amb.key === 'day' ? -0.12 : 0.06;
    const dy = 0.16;
    const col = dark ? 'rgba(0,0,0,0.30)' : 'rgba(15, 30, 24, 0.13)';
    for (const [fx, fy, rx, ry] of [[2.55, 1.65, 1.15, 0.55], [11.2, 2.45, 2.0, 1.0], [0.58, 8.28, 0.7, 1.05], [12.55, 10.65, 1.1, 0.6], [14.1, 6.65, 0.8, 0.5]]) {
      this.drawEllipse3D(fx + dx, fy + dy, 0.008, rx, ry, col, null, 0, 0, 22);
    }
  }

  drawGradZone(x0, y0, x1, y1, cStart, cEnd, stroke = null, lw = 1) {
    const a = this.iso(x0, y0), b = this.iso(x1, y0), c = this.iso(x1, y1), d = this.iso(x0, y1);
    const grad = this.ctx.createLinearGradient(a.x, a.y, c.x, c.y);
    grad.addColorStop(0, cStart);
    grad.addColorStop(1, cEnd);
    drawIsoQuad(this.ctx, [a, b, c, d], grad, stroke, lw);
  }

  pushGlassWallSegments(pushItem, gx, gy, w, d, h, dark) {
    const horizontal = w >= d;
    const total = horizontal ? w : d;
    const count = Math.max(1, Math.round(total));
    const step = total / count;
    for (let i = 0; i < count; i++) {
      const sx = horizontal ? gx + i * step : gx;
      const sy = horizontal ? gy : gy + i * step;
      const sw = horizontal ? step : w;
      const sd = horizontal ? d : step;
      const depth = this.depthOf(sx + sw * 0.5, sy + sd * 0.5, 0);
      pushItem(depth, () => this.drawGlassSegment(sx, sy, sw, sd, h, dark));
    }
  }

  render() {
    const ctx = this.ctx;
    if (!ctx) return;
    const cam = this.currentTransform();
    this._cam = cam;
    const { ox, oy, z } = cam;
    this._ox = ox; this._oy = oy; this._z = z;
    const dark = this.dark;
    const amb = officeThemeAmbiance(this.now, dark, this.ambianceOverride);
    const t = this.sim.time;

    // Jalur Utama: Renderer 3D WebGL Sejati + Lapisan HUD 2D HiDPI Tajam
    if (this.glRenderer?.ready) {
      this._glCam = this.currentWebGLCamera();
      this.glRenderer.renderScene({
        sim: this.sim,
        cam: this._glCam,
        amb,
        dark,
        t,
        hideRoof: this.hideRoof,
        lowFx: this.quality === 'low',
        deskSlots: DESK_SLOTS,
        meetingTable: MEETING_TABLE,
        meetingSeats: MEETING_SEATS,
        meetingOwnerSeat: MEETING_OWNER_SEAT,
        directorHome: DIRECTOR_HOME,
      });
      ctx.clearRect(0, 0, this.width, this.height);
      this.renderWebGLOverlay(dark, t);
      return;
    }
    this._glCam = null;

    // Gelombang B §1.6: lapisan statis (latar+lantai+dinding+langit-langit+cahaya)
    // di-cache ke offscreen canvas sekali; invalidasi bila ukuran/tema/
    // ambience/kamera/reviewCount berubah. Awan + sorot hover tetap per frame.
    const staticKey = [this.width, this.height, dark, amb.key, this.sim.reviewCount,
      this.sim.studioName, this.zoom.toFixed(3), this.yaw.toFixed(3), this.pitch.toFixed(3),
      this.panX.toFixed(1), this.panY.toFixed(1), this.lookGx.toFixed(2), this.lookGy.toFixed(2)].join('|');
    const staticHit = this._staticKey === staticKey && this._staticCanvas;
    if (staticHit) {
      ctx.drawImage(this._staticCanvas, 0, 0, this.width, this.height);
    } else {
    // 1. Latar Studio Arsitektural + Matriks Titik Halus (Menghilangkan sudut kosong!)
    const bg = ctx.createLinearGradient(0, 0, this.width * 0.45, this.height);
    bg.addColorStop(0, amb.bgTop);
    bg.addColorStop(0.5, amb.bgMid);
    bg.addColorStop(1, amb.bgBot);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.fillStyle = amb.matDot;
    const dotStep = 26;
    for (let y = 14; y < this.height; y += dotStep) {
      for (let x = 14; x < this.width; x += dotStep) {
        ctx.fillRect(x, y, 1.6, 1.6);
      }
    }

    const halo = ctx.createRadialGradient(this.width * 0.5, this.height * 0.36, 20, this.width * 0.5, this.height * 0.45, this.width * 0.66);
    halo.addColorStop(0, dark ? 'rgba(52, 211, 153, 0.11)' : 'rgba(255, 252, 240, 0.68)');
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, this.width, this.height);

    // Bayangan berlapis di bawah pelat diorama gedung
    const sTop = this.iso(-0.15, -0.15, -0.42), sRight = this.iso(ISO_GRID.cols + 0.15, -0.15, -0.42), sBot = this.iso(ISO_GRID.cols + 0.15, ISO_GRID.rows + 0.15, -0.42), sLeft = this.iso(-0.15, ISO_GRID.rows + 0.15, -0.42);
    drawIsoQuad(ctx, [
      { x: sTop.x, y: sTop.y + 14 * z },
      { x: sRight.x + 10 * z, y: sRight.y + 18 * z },
      { x: sBot.x, y: sBot.y + 24 * z },
      { x: sLeft.x - 10 * z, y: sLeft.y + 18 * z },
    ], dark ? 'rgba(0,0,0,0.54)' : 'rgba(15,38,30,0.14)');

    // 2. Pelat Teras Penthouse Mewah + Lis Emas Brushed Champagne & Fondasi Obsidian
    this.box(-0.26, -0.26, -0.58, ISO_GRID.cols + 0.52, ISO_GRID.rows + 0.52, 0.16,
      dark ? '#0d1714' : '#5e472d',
      dark ? '#070e0c' : '#46331f',
      dark ? '#050908' : '#362616');
    this.box(-0.18, -0.18, -0.42, ISO_GRID.cols + 0.36, ISO_GRID.rows + 0.36, 0.42,
      dark ? '#1c2f2a' : '#fcf9f2',
      dark ? '#12201d' : '#d6c6ac',
      dark ? '#0c1614' : '#bda98c',
      dark ? 'rgba(234, 191, 98, 0.28)' : 'rgba(184, 140, 56, 0.34)');

    // 3. Lantai Mewah Bertekstur di 4 Zona Penthouse Eksekutif
    // Area Bilik Tim: Parket Herringbone Oak Champagne Hangat
    this.drawGradZone(0, 4.88, 11.1, 12,
      dark ? '#20342e' : '#fcf7ee',
      dark ? '#162520' : '#ede0ca');

    // Ruang Direktur: Marmer Calacatta Gold Italia + Karpet Sutra Zamrud Inlay Emas Ganda
    this.drawGradZone(0, 0, 5.65, 4.72,
      dark ? '#25312c' : '#fbf6ec',
      dark ? '#1a2320' : '#ece0cb');
    this.drawGradZone(0.72, 0.78, 4.88, 3.96,
      dark ? 'rgba(30, 128, 96, 0.46)' : 'rgba(18, 88, 68, 0.22)',
      dark ? 'rgba(14, 72, 54, 0.40)' : 'rgba(12, 60, 46, 0.30)',
      dark ? 'rgba(238, 196, 98, 0.68)' : 'rgba(196, 146, 48, 0.68)', 1.8);
    this.drawGradZone(0.92, 0.98, 4.68, 3.76,
      'rgba(0,0,0,0)', 'rgba(0,0,0,0)',
      dark ? 'rgba(238, 196, 98, 0.34)' : 'rgba(196, 146, 48, 0.36)', 1.0);

    // Ruang Rapat Kaca: Marmer Putih Calacatta Berurat Emas + Medali Elips Kuningan
    this.drawGradZone(6.5, 0, 16, 4.76,
      dark ? '#1d3638' : '#f7fcfa',
      dark ? '#132528' : '#dfefe9',
      dark ? 'rgba(234, 191, 98, 0.22)' : 'rgba(184, 140, 56, 0.22)', 1.1);
    this.drawEllipse3D(MEETING_TABLE.cx, MEETING_TABLE.cy, 0.008, 2.28, 1.32,
      dark ? 'rgba(234, 191, 98, 0.06)' : 'rgba(212, 175, 55, 0.08)',
      dark ? 'rgba(234, 191, 98, 0.34)' : 'rgba(184, 140, 56, 0.36)', 1.2, -0.35, 28);

    // Urat marmer Calacatta halus di Ruang Direktur & Ruang Rapat
    ctx.save();
    ctx.strokeStyle = dark ? 'rgba(238, 202, 120, 0.09)' : 'rgba(186, 148, 78, 0.14)';
    ctx.lineWidth = 1.1;
    for (const [vx0, vy0, vx1, vy1] of [[0.6, 0.4, 2.3, 1.9], [3.2, 0.5, 5.2, 2.6], [7.2, 0.5, 9.8, 2.9], [12.1, 0.6, 15.2, 3.4], [8.4, 2.6, 11.4, 4.5]]) {
      const va = this.iso(vx0, vy0, 0.005), vb = this.iso((vx0 + vx1) * 0.5 + 0.25, (vy0 + vy1) * 0.5 - 0.18, 0.005), vc = this.iso(vx1, vy1, 0.005);
      ctx.beginPath();
      ctx.moveTo(va.x, va.y);
      ctx.quadraticCurveTo(vb.x, vb.y, vc.x, vc.y);
      ctx.stroke();
    }
    ctx.restore();

    // Lounge Espresso & Otak Studio: Terakota Hangat + Karpet Tenun
    this.drawGradZone(11.0, 4.88, 16, 12,
      dark ? '#2c2521' : '#f9efe3',
      dark ? '#1f1a17' : '#e8d4be');
    this.drawGradZone(11.48, 7.1, 15.18, 11.25,
      dark ? 'rgba(218, 130, 68, 0.26)' : 'rgba(210, 116, 54, 0.16)',
      dark ? 'rgba(156, 84, 40, 0.22)' : 'rgba(176, 90, 40, 0.24)',
      dark ? 'rgba(238, 170, 112, 0.36)' : 'rgba(188, 108, 52, 0.34)', 1.3);

    // Koridor Utama Bercahaya Halus + Garis Pemandu Pintu
    this.drawGradZone(0.35, 4.92, 11.05, 5.82,
      dark ? 'rgba(82, 214, 166, 0.08)' : 'rgba(255, 255, 255, 0.45)',
      dark ? 'rgba(82, 214, 166, 0.02)' : 'rgba(255, 255, 255, 0.15)');
    // Panah arah koridor menuju pintu zona (prosedural, tanpa aset).
    ctx.save();
    ctx.fillStyle = dark ? 'rgba(110, 231, 183, 0.5)' : 'rgba(15, 118, 110, 0.45)';
    for (const ax of [3.2, 8.4]) {
      const ap = this.iso(ax, 5.37, 0.01), aq = this.iso(ax + 0.55, 5.37, 0.01);
      ctx.beginPath();
      ctx.moveTo(aq.x, aq.y);
      ctx.lineTo(ap.x + (aq.x - ap.x) * 0.45, aq.y - 5 * z);
      ctx.lineTo(ap.x + (aq.x - ap.x) * 0.45, aq.y + 5 * z);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();

    // Tekstur lantai per zona (§1.1) — di atas gradasi, di bawah furnitur.
    this.drawZoneTexture(0, 4.88, 11.1, 12, 'workfloor', dark);
    this.drawZoneTexture(0, 0, 5.65, 4.72, 'director', dark);
    this.drawZoneTexture(6.5, 0, 16, 4.76, 'meeting', dark);
    this.drawZoneTexture(11.0, 4.88, 16, 12, 'lounge', dark);

    // Serat Papan Kayu Parket & Nat Ubin Halus
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.042)' : 'rgba(52,64,56,0.058)';
    ctx.lineWidth = 1;
    for (let x = 1; x < ISO_GRID.cols; x++) {
      const a = this.iso(x, 0), b = this.iso(x, ISO_GRID.rows);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    for (let y = 1; y < ISO_GRID.rows; y++) {
      const a = this.iso(0, y), b = this.iso(ISO_GRID.cols, y);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }

    // Ambient Occlusion (AO) bayangan kontak lembut di sepanjang kaki dinding & partisi kaca
    const aoStrong = dark ? 'rgba(0, 0, 0, 0.42)' : 'rgba(26, 36, 30, 0.14)';
    const aoSoft = 'rgba(0, 0, 0, 0)';
    this.drawGradZone(0, 0, ISO_GRID.cols, 0.58, aoStrong, aoSoft);
    this.drawGradZone(0, 0, 0.58, ISO_GRID.rows, aoStrong, aoSoft);
    this.drawGradZone(0.15, 4.72, 15.85, 5.18, dark ? 'rgba(0,0,0,0.22)' : 'rgba(20,44,36,0.075)', aoSoft);

    // Kilau pantulan lantai parket lembut diagonal dari jendela
    if (!dark) {
      this.drawGradZone(0.6, 5.2, 10.6, 11.4, 'rgba(255, 252, 238, 0.24)', 'rgba(255, 252, 238, 0)');
    }

    // 4. Dinding Cutaway Arsitektural, Panel Kayu Akustik, Jendela Berawan, Layar 85", & Balok Langit-Langit 3D
    if (!this.hideRoof) {
      this.drawBackWalls(amb, dark, t);
      this.drawCeilingArchitecture(dark, amb, t);
    }
    this.drawLights(amb, dark, t);
    if (this.quality !== 'low') this.drawFurnitureShadows(amb, dark);
    // Tangkap lapisan statis ke offscreen (sekali per kunci; dibebaskan di detach).
    if (this.canvas && typeof document !== 'undefined') {
      try {
        const cv = document.createElement('canvas');
        cv.width = this.canvas.width || Math.round(this.width * 2);
        cv.height = this.canvas.height || Math.round(this.height * 2);
        const cc = cv.getContext('2d');
        if (cc) { cc.drawImage(this.canvas, 0, 0); this._staticCanvas = cv; this._staticKey = staticKey; }
      } catch { /* cache opsional: render tetap jalan tanpa cache */ }
    }
    }

    // Sorot zona saat hover (dinamis — tidak ikut cache) + awan jendela.
    if (this.sim.hovered?.type === 'floor') {
      const hz = OFFICE_ZONES.find(x => x.id === this.sim.hovered.zone);
      if (hz) {
        drawIsoQuad(ctx, [this.iso(hz.x0, hz.y0), this.iso(hz.x1, hz.y0), this.iso(hz.x1, hz.y1), this.iso(hz.x0, hz.y1)],
          dark ? 'rgba(82, 214, 166, 0.07)' : 'rgba(24, 92, 72, 0.05)');
      }
    }
    if (!this.hideRoof) this.drawWindowClouds(amb, dark, t);

    // 5. Jejak Langkah Halus & Riak Klik Target Lantai (Proyeksi Elips 3D Sejati)
    for (const fs of this.sim.footsteps) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, fs.alpha);
      this.drawEllipse3D(fs.x, fs.y, 0.01, fs.r * 0.45, fs.r * 0.45, dark ? '#5eead4' : '#0f766e', null, 0, 0, 14);
      ctx.restore();
    }
    for (const r of this.sim.ripples) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, r.alpha);
      this.drawEllipse3D(r.x, r.y, 0.015, r.r * 0.52, r.r * 0.52, null, r.color, 2.2, 0, 18);
      ctx.restore();
    }

    // 6. Objek 3D & Karakter Terurut Eksak sepanjang Sinar Kamera 3D (Painter's Algorithm Dinamis!)
    const drawables = [];
    const pushItem = (depth, fn) => drawables.push({ depth, fn });

    this.pushGlassWallSegments(pushItem, 5.6, 0.15, 0.16, 4.65, 1.55, dark);
    this.pushGlassWallSegments(pushItem, 0.15, 4.7, 2.25, 0.16, 1.45, dark);
    this.pushGlassWallSegments(pushItem, 4.05, 4.7, 1.7, 0.16, 1.45, dark);
    this.pushGlassWallSegments(pushItem, 6.55, 0.15, 0.16, 4.65, 1.62, dark);
    this.pushGlassWallSegments(pushItem, 6.55, 4.7, 2.85, 0.16, 1.48, dark);
    this.pushGlassWallSegments(pushItem, 11.1, 4.7, 4.75, 0.16, 1.48, dark);

    pushItem(this.depthOf(DIRECTOR_HOME.deskX, DIRECTOR_HOME.deskY, 0.2), () => this.drawDirectorDesk(dark, amb, t));
    pushItem(this.depthOf(DIRECTOR_HOME.x, DIRECTOR_HOME.y, -0.2), () => this.drawSwivelChair(DIRECTOR_HOME.x, DIRECTOR_HOME.y, '#0f766e', dark, true));

    pushItem(this.depthOf(MEETING_TABLE.cx, MEETING_TABLE.cy, 0.1), () => this.drawConferenceTable(dark, t));
    pushItem(this.depthOf(MEETING_OWNER_SEAT.x, MEETING_OWNER_SEAT.y, -0.2), () => this.drawSwivelChair(MEETING_OWNER_SEAT.x, MEETING_OWNER_SEAT.y, '#0f766e', dark, true));
    for (const s of MEETING_SEATS) {
      pushItem(this.depthOf(s.x, s.y, -0.2), () => this.drawSwivelChair(s.x, s.y, '#3f5951', dark, false));
    }
    // Ronde 3D-4: podium presenter di depan layar LED (meja kecil di selatan
    // titik berdiri presenter, supaya dari arah penonton ia tampak di belakang podium).
    pushItem(this.depthOf(14.55, 1.45, 0), () => this.drawPodium(dark));

    const membersList = [...this.sim.actors.values()].filter(a => !a.isOwner);
    DESK_SLOTS.forEach((slot, idx) => {
      const m = membersList.find(a => a.slotIndex === idx);
      pushItem(this.depthOf(slot.deskX, slot.deskY, 0.15), () => this.drawWorkstation(slot, m, dark, amb, t));
      pushItem(this.depthOf(slot.seatX, slot.seatY, -0.2), () => this.drawSwivelChair(slot.seatX, slot.seatY, m ? m.palette.shirtTop : '#5c6b66', dark, false));
    });

    pushItem(this.depthOf(0.55, 8.28, 0.2), () => this.drawServerRacks(dark, t));
    pushItem(this.depthOf(14.1, 6.65, 0), () => this.drawCoffeeBar(dark, amb, t));
    pushItem(this.depthOf(15.1, 9.25, 0), () => this.drawSopBookshelf(dark, t));
    pushItem(this.depthOf(12.55, 10.65, 0), () => this.drawLoungeSofa(dark));
    for (const [px, py, scale] of [[0.65, 0.68, 1.15], [5.05, 0.65, 1.0], [7.02, 0.65, 1.05], [15.22, 0.65, 1.15], [0.65, 11.05, 1.12], [10.45, 11.05, 1.0], [15.2, 11.1, 1.1], [4.9, 0.65, 1.0], [15.25, 5.95, 1.0]]) {
      pushItem(this.depthOf(px, py, 0), () => this.drawBotanicalPlant(px, py, dark, scale, t));
    }

    for (const actor of this.sim.actors.values()) {
      if (!actor.isOwner && actor.visible === false) continue;
      if (actor.hidden) continue;
      pushItem(this.depthOf(actor.x, actor.y, 0.18), () => this.drawCharacter(actor, dark, t));
    }
    for (const actor of this.sim.actors.values()) {
      if (actor.isOwner || actor.visible === false || !actor.hidden) continue;
      pushItem(this.depthOf(actor.homeX, actor.homeY, 0.18), () => this.drawGoneLabel(actor, dark));
    }

    for (const pkt of this.sim.packets) {
      pushItem(this.depthOf(pkt.x, pkt.y, 0.9), () => this.drawPacket(pkt, t));
    }

    drawables.sort((a, b) => a.depth - b.depth);
    for (const item of drawables) item.fn();

    // Partikel ide / kode di atas monitor aktif
    for (const sp of this.sim.sparks) {
      const pt = this.iso(sp.x, sp.y, sp.z);
      ctx.save();
      ctx.globalAlpha = Math.max(0, sp.alpha);
      ctx.fillStyle = sp.color || '#34d399';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2.3 * z, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // 7. Plakat Nama Ruangan Modern (satu fungsi untuk 2D + WebGL)
    this.drawZoneBadges(dark, t);
    this.drawStudioFlag(2.6, 3.3, dark);
    this.drawCompassRose(15.3, 11.4, dark);

    // 8. Balon Bicara Eksekutif + Kartu Hover Instan
    this.drawCleanSpeechBubbles(dark, t);
    this.drawHoverCard(dark);
  }

  actorActivityTag(actor) {
    if (actor.isOwner) return '';
    if (actor.celebrateUntil && this.sim.time < actor.celebrateUntil) return '🎉 Selesai!';
    const st = actor.charState || charStateOf(actor);
    if (st === 'wait') return actor.statusState === 'blocked' ? '⚠ Terblokir' : '⏳ Menunggu';
    if (st === 'meet') return '🎙 Rapat';
    if (st === 'type') {
      // Indikator mengetik jujur: hanya bila typingFresh (statusState segar).
      let suffix = '';
      if (actor.statusUpdatedAt) {
        const mins = Math.floor((Date.now() - Date.parse(actor.statusUpdatedAt)) / 60000);
        if (mins >= 4) suffix = ' (terakhir terlihat ' + mins + ' mnt lalu)';
      }
      return 'Mengetik…' + suffix;
    }
    if (st === 'talk') return '💬 Bicara';
    if (st === 'think') return '💭 …';
    if (actor.activityBadge) return actor.activityBadge;
    if (actor.working) return '💻 Fokus';
    if (actor.hasReview) return '✓ Siap Tinjau';
    if (actor.hasQueued) return '📋 Antrean';
    return '';
  }

  // Ronde 3D-1: lencana nama + pil aktivitas dipakai di DUA jalur (overlay
  // GL + drawCharacter 2D) — satu helper supaya tidak ganda. Nilai yang
  // beda tipis dinormalisasi ke jalur overlay (font 10.4/9.2, tinggi
  // 16.5/13.5, radius 8/6.5, dot 7.4/2.9, teks 13.2, alpha isi 0.92/0.95):
  // selisih ≤1 px terhadap jalur 2D lama, tampilan tidak berubah.
  // dotCol + stroke tetap dihitung di situs panggil (aturannya beda jalur).
  drawActorTag(a, cx, cy, s, isSelected, isFollowed, dark, dotCol) {
    const ctx = this.ctx;
    const tagText = a.isOwner ? 'Direktur' : `${a.name}${a.xpLevel > 1 ? ' · Lv.' + a.xpLevel : ''}`;
    ctx.font = `700 ${Math.max(9.5, Math.round(10.4 * s))}px system-ui, sans-serif`;
    const tw = ctx.measureText(tagText).width;
    const pw = tw + 18 * s;
    const ph = 16.5 * s;
    const px = cx - pw * 0.5;
    drawRoundedRect(ctx, px, cy, pw, ph, 8 * s);
    ctx.fillStyle = a.isOwner ? '#14655a' : isSelected ? '#0f766e' : dark ? 'rgba(11, 23, 19, 0.92)' : 'rgba(255, 255, 255, 0.95)';
    ctx.fill();
    ctx.strokeStyle = isFollowed ? '#fbbf24' : isSelected ? '#34d399' : dark ? 'rgba(255,255,255,0.20)' : 'rgba(20, 48, 38, 0.20)';
    ctx.lineWidth = isFollowed ? 1.8 : 1.1;
    ctx.stroke();
    ctx.fillStyle = dotCol;
    ctx.beginPath();
    ctx.arc(px + 7.4 * s, cy + ph * 0.5, 2.9 * s, 0, TAU);
    ctx.fill();
    ctx.fillStyle = (a.isOwner || isSelected) ? '#ffffff' : (dark ? '#eef7f3' : '#142620');
    ctx.textBaseline = 'middle';
    ctx.fillText(tagText, px + 13.2 * s, cy + ph * 0.52);
  }

  drawActPill(cx, topY, s, txt, badge, dark, stroke) {
    const ctx = this.ctx;
    ctx.font = `600 ${Math.max(8.5, Math.round(9.2 * s))}px system-ui, sans-serif`;
    const aw = ctx.measureText(txt).width + 11 * s;
    const ah = 13.5 * s;
    drawRoundedRect(ctx, cx - aw * 0.5, topY, aw, ah, 6.5 * s);
    ctx.fillStyle = badge
      ? dark ? 'rgba(18, 44, 52, 0.90)' : 'rgba(236, 251, 255, 0.94)'
      : dark ? 'rgba(16, 48, 38, 0.90)' : 'rgba(236, 253, 245, 0.94)';
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = badge ? 'rgba(56, 189, 248, 0.55)' : 'rgba(16, 185, 129, 0.55)';
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }
    ctx.fillStyle = dark ? '#e2f7f0' : '#13382c';
    ctx.textAlign = 'center';
    ctx.fillText(txt, cx, topY + ah * 0.53);
  }

  // Ronde 3D-1: pil label generik — teks tengah di kotak membulat (label
  // paket estafet + label pegawai pulang). font HARUS sudah disetel di situs
  // panggil sebelum memanggil (kedua situs sudah melakukannya).
  drawLabelPill(cx, cy, txt, fill, stroke, textCol) {
    const ctx = this.ctx;
    const tw = ctx.measureText(txt).width;
    drawRoundedRect(ctx, cx - tw * 0.5 - 7, cy - 8, tw + 14, 16, 8);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = textCol;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, cx, cy);
  }

  renderWebGLOverlay(dark, t) {
    const ctx = this.ctx;
    const zBase = clamp(this._z, 0.78, 1.25);

    // 1. Plakat Zona Penthouse 3D (termasuk Klaster Rak Server AI)
    this.drawZoneBadges(dark, t);
    this.drawStudioFlag(2.6, 3.3, dark);
    this.drawCompassRose(15.3, 11.4, dark);

    // 2. Label Paket Estafet 3D yang melayang
    for (const pkt of this.sim.packets) {
      if (!pkt.label) continue;
      const progress = clamp(pkt.traveled / (pkt.totalDist || 1), 0, 1);
      const hoverH = 1.18 + Math.sin(progress * Math.PI) * 0.72 + Math.sin(t * 6.5) * 0.06;
      const pos = this.iso(pkt.x, pkt.y, hoverH);
      if (!pos.visible) continue;
      ctx.save();
      ctx.font = `700 ${Math.max(9, Math.round(9.8 * zBase))}px system-ui, sans-serif`;
      this.drawLabelPill(pos.x, pos.y, pkt.label, 'rgba(11, 24, 20, 0.90)', pkt.kind === 'review' ? '#fbbf24' : '#34d399', '#ffffff');
      ctx.restore();
    }

    // 3. Lencana Nama + Pil Aktivitas Hidup di atas/bawah setiap Karakter 3D
    const actors = [...this.sim.actors.values()]
      .filter(a => (a.isOwner || a.visible !== false) && a.hidden !== true)
      .map(a => ({ a, foot: this.iso(a.x, a.y, 0.02), head: this.iso(a.x, a.y, a.posture === 'sit' || a.posture === 'sofa' ? 1.56 : 1.78) }))
      .filter(x => x.foot.visible)
      .sort((x, y) => y.foot.cw - x.foot.cw);

    for (const { a, foot, head } of actors) {
      const isSelected = (!a.isOwner && this.sim.selectedId === a.id) || (a.isOwner && !this.sim.selectedId && this.sim.selectedZone === 'director');
      const isFollowed = this.followId && this.followId === a.id;
      const sc = clamp((foot.scale || 1) * 0.92, 0.76, 1.18);
      const actTag = this.actorActivityTag(a);

      ctx.save();
      const dotCol = a.isOwner ? '#fbbf24' : (a.working || a.speaking ? '#10b981' : (a.activityBadge ? '#38bdf8' : (a.tier === 'recent' ? '#f59e0b' : '#94a3b8')));
      this.drawActorTag(a, foot.x, foot.y + 4 * sc, sc, isSelected, isFollowed, dark, dotCol);

      // Pil aktivitas mini tepat di atas kepala karakter (☕ Ngopi / 🛋 Santai / 🖥 Cek Server / 💻 Fokus)
      // Ronde 3D-1: pil penting (wait/think/celebrate) SELALU tampil di GL,
      // bukan hanya saat zoom besar — selaras dengan gerbang pil 2D.
      if (actTag && head.visible && (sc >= 0.82 || isSelected || a.activityBadge || a.charState === 'wait' || a.charState === 'think' || a.celebrateUntil > t)) {
        this.drawActPill(head.x, head.y - 17.5 * sc, sc, actTag, a.activityBadge, dark, true);
      }
      ctx.restore();
    }

    // 4. Balon Bicara Eksekutif + Kartu Hover Instan
    this.drawCleanSpeechBubbles(dark, t);
    this.drawHoverCard(dark);
  }

  // Fallback Canvas 2D untuk Klaster 3x42U Rak Server AI Mewah (saat WebGL tidak aktif)
  drawServerRacks(dark, t) {
    const ctx = this.ctx;
    const z = this._z;
    // LED dari aktivitas nyata 60 dtk terakhir: 0 → 0.8 Hz, ≥3 → 2.5 Hz.
    const act60 = this.recentActivity60 ?? 0;
    const pulseRate = (act60 === 0 ? 0.8 : act60 >= 3 ? 2.5 : 1.4) * TAU;
    // Alas anti-statik obsidian + lis pendar zamrud
    this.box(0.06, 7.12, 0, 0.96, 2.34, 0.05, dark ? '#102420' : '#1b352e', '#0a1815', '#081210', '#10b981');
    // 3 Menara Rak Server 42U berbingkai titanium-obsidian & aksen emas
    for (let r = 0; r < 3; r++) {
      const ry = 7.22 + r * 0.74;
      this.box(0.14, ry, 0.05, 0.72, 0.62, 1.98, '#1e293b', '#131d29', '#0b121b', '#d4af37');
      // 6 Blade Server + LED status berkedip reaktif beban tim
      for (let b = 0; b < 6; b++) {
        const bz = 0.24 + b * 0.28;
        const p0 = this.iso(0.87, ry + 0.06, bz + 0.14);
        const p1 = this.iso(0.87, ry + 0.56, bz + 0.14);
        const p2 = this.iso(0.87, ry + 0.56, bz);
        const p3 = this.iso(0.87, ry + 0.06, bz);
        drawIsoQuad(ctx, [p0, p1, p2, p3], '#091018', 'rgba(148, 163, 184, 0.25)', 0.7);
        const ledOn = Math.sin(t * pulseRate + r * 2.1 + b * 1.3) > -0.35;
        const ledP = this.iso(0.88, ry + 0.14, bz + 0.07);
        ctx.fillStyle = ledOn ? (b % 3 === 0 ? '#34d399' : b % 3 === 1 ? '#38bdf8' : '#fbbf24') : '#1e3a34';
        ctx.beginPath();
        ctx.arc(ledP.x, ledP.y, Math.max(1.4, 2.1 * z), 0, TAU);
        ctx.fill();
      }
      // Lampu status rak dari tier nyata: hijau = ada aktif, kuning = hanya recent, abu-abu = semua hening.
      const rackLed = this.iso(0.88, ry + 0.62, 2.02);
      ctx.fillStyle = rackStatusColor(this.tierCounts);
      ctx.beginPath();
      ctx.arc(rackLed.x, rackLed.y, Math.max(1.6, 2.4 * z), 0, TAU);
      ctx.fill();
    }
    // Kabel tipis antar rak (satu jalur vertikal di sisi rak).
    ctx.save();
    ctx.strokeStyle = dark ? 'rgba(148, 163, 184, 0.55)' : 'rgba(51, 65, 85, 0.55)';
    ctx.lineWidth = Math.max(1, 1.1 * z);
    for (let r = 0; r < 2; r++) {
      const c0 = this.iso(0.92, 7.22 + r * 0.74 + 0.62, 0.9), c1 = this.iso(0.92, 7.22 + (r + 1) * 0.74, 0.9);
      ctx.beginPath(); ctx.moveTo(c0.x, c0.y); ctx.lineTo(c1.x, c1.y); ctx.stroke();
    }
    ctx.restore();
    // Panel telemetri holografik — 2 baris nyata (revisi + pegawai aktif).
    const hf = Math.sin(t * 2.1) * 0.03;
    const h0 = this.iso(0.96, 7.62, 2.28 + hf), h1 = this.iso(0.96, 8.92, 2.28 + hf);
    const h2 = this.iso(0.96, 8.92, 1.96 + hf), h3 = this.iso(0.96, 7.62, 1.96 + hf);
    drawIsoQuad(ctx, [h0, h1, h2, h3], 'rgba(16, 185, 129, 0.18)', '#34d399', 1.1);
    const teleW = Math.abs(h1.x - h0.x);
    const fontPx = Math.max(6, 7 * z);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(h0.x, h0.y); ctx.lineTo(h1.x, h1.y); ctx.lineTo(h2.x, h2.y); ctx.lineTo(h3.x, h3.y); ctx.closePath();
    ctx.clip();
    ctx.font = `700 ${fontPx}px ui-monospace, monospace`;
    ctx.fillStyle = '#d7ece7';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const fitText = (txt, maxW) => {
      let out = String(txt || '');
      while (out.length > 1 && ctx.measureText(out).width > maxW) out = out.slice(0, -1);
      return out;
    };
    const activeN = this.tierCounts ? this.tierCounts.active : 0;
    ctx.fillText(fitText('Rev ' + (this.revision ?? '—'), teleW - 4 * z), h3.x + 2 * z, h3.y + 1.5 * z);
    ctx.fillText(fitText(activeN + ' bekerja', teleW - 4 * z), h3.x + 2 * z, h3.y + 1.5 * z + 9.2 * z);
    ctx.restore();
  }

  // Gelombang B §1.3: SATU fungsi cahaya — matahari lewat jendela (intensitas
  // = sunAlpha, 0 di malam) + lampu gantung lounge & lampu meja direktur
  // (radial hangat saat lampGlow > 0.35). Dipanggil dari lapisan statis.
  drawLights(amb, dark, t) {
    const ctx = this.ctx;
    const z = this._z;
    if (amb.sunAlpha > 0.05) {
      for (const [x0, x1] of [[1.05, 4.55], [7.05, 9.65]]) {
        const s0 = this.iso(x0, 0.06, 0.01), s1 = this.iso(x1, 0.06, 0.01);
        const s2 = this.iso(x1 - 0.7, 3.1, 0.01), s3 = this.iso(x0 - 0.7, 3.1, 0.01);
        const ray = ctx.createLinearGradient(s0.x, s0.y, s3.x, s3.y);
        ray.addColorStop(0, `rgba(255, 246, 212, ${amb.sunAlpha})`);
        ray.addColorStop(1, 'rgba(255, 246, 212, 0)');
        drawIsoQuad(ctx, [s0, s1, s2, s3], ray);
      }
    }
    if (amb.lampGlow > 0.35) {
      for (const [lx, ly, r] of [[2.55, 1.65, 74], [14.1, 6.65, 66]]) {
        const p = this.iso(lx, ly, 0.01);
        const g = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, r * z);
        g.addColorStop(0, `rgba(255, 214, 128, ${amb.lampGlow * 0.30})`);
        g.addColorStop(1, 'rgba(255, 214, 128, 0)');
        ctx.save();
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.ellipse(p.x, p.y, r * z, r * 0.45 * z, 0, 0, TAU); ctx.fill();
        ctx.restore();
      }
    }
  }

  // Awan jendela (dinamis — di luar cache statis, dipanggil per frame).
  drawWindowClouds(amb, dark, t) {
    if (this.sim?.degraded) return;
    const ctx = this.ctx;
    const z = this._z;
    const cloudPos = ((t * 0.06) % 1);
    for (const [x0, x1] of [[1.05, 4.55], [7.05, 9.65]]) {
      const cx = lerp(x0 + 0.45, x1 - 0.55, cloudPos);
      const cp = this.iso(cx, 0.02, 1.48);
      ctx.save();
      ctx.fillStyle = dark ? 'rgba(210, 235, 245, 0.16)' : 'rgba(255, 255, 255, 0.72)';
      ctx.beginPath();
      ctx.ellipse(cp.x, cp.y, 14 * z, 5 * z, 0, 0, TAU);
      ctx.ellipse(cp.x + 8 * z, cp.y + 1.5 * z, 10 * z, 4 * z, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  drawBackWalls(amb, dark, t) {
    const ctx = this.ctx;
    const z = this._z;
    const h = 2.22;
    const wallLeft = dark ? '#1e322d' : '#fbf8f2';
    const wallRight = dark ? '#162622' : '#eee7d9';
    const wallTop = dark ? '#314b44' : '#ffffff';
    const trim = dark ? 'rgba(255,255,255,0.09)' : 'rgba(30,52,44,0.14)';

    this.box(0, -0.24, 0, ISO_GRID.cols, 0.24, h, wallTop, wallLeft, wallRight, trim);
    this.box(-0.24, 0, 0, 0.24, ISO_GRID.rows, h, wallTop, wallLeft, wallRight, trim);

    // Baseboard kayu oak di sepanjang kaki dinding belakang & kiri
    this.box(0, -0.02, 0, ISO_GRID.cols, 0.05, 0.11, '#8d6742', '#705030', '#5c4025');
    this.box(-0.02, 0, 0, 0.05, ISO_GRID.rows, 0.11, '#8d6742', '#705030', '#5c4025');

    // Panel kisi-kisi kayu walnut akustik (Acoustic Wood Slat Wall) di Ruang Direktur & Ruang Rapat
    const slatColor = dark ? '#4d3723' : '#9c7147';
    for (let sx = 0.35; sx <= 0.85; sx += 0.16) {
      const a = this.iso(sx, 0.02, 1.92), b = this.iso(sx + 0.07, 0.02, 1.92), c = this.iso(sx + 0.07, 0.02, 0.14), d = this.iso(sx, 0.02, 0.14);
      drawIsoQuad(ctx, [a, b, c, d], slatColor);
    }
    for (let sx = 9.85; sx <= 10.2; sx += 0.16) {
      const a = this.iso(sx, 0.02, 1.92), b = this.iso(sx + 0.07, 0.02, 1.92), c = this.iso(sx + 0.07, 0.02, 0.14), d = this.iso(sx, 0.02, 0.14);
      drawIsoQuad(ctx, [a, b, c, d], slatColor);
    }

    // Jendela Panorama Langit Hidup + Awan Mengalir + Siluet Taman + Cahaya Volumetrik
    const drawWindow = (x0, x1) => {
      const tl = this.iso(x0, 0.02, 1.88);
      const tr = this.iso(x1, 0.02, 1.88);
      const br = this.iso(x1, 0.02, 0.56);
      const bl = this.iso(x0, 0.02, 0.56);
      const grad = ctx.createLinearGradient(tl.x, tl.y, br.x, br.y);
      grad.addColorStop(0, amb.skyTop);
      grad.addColorStop(1, amb.skyBot);
      drawIsoQuad(ctx, [tl, tr, br, bl], grad, dark ? '#416158' : '#7b6b58', 1.8);

      // Siluet Menara Skyline Metropolis Mewah (Penthouse Panorama) + Taman Bawah
      const towers = [
        [0.08, 0.14, 0.58], [0.25, 0.16, 0.78], [0.45, 0.13, 0.66],
        [0.62, 0.17, 0.86], [0.82, 0.12, 0.62],
      ];
      for (const [tf, twf, thf] of towers) {
        const tx0 = lerp(x0, x1, tf);
        const tx1 = lerp(x0, x1, Math.min(0.97, tf + twf));
        const tzTop = lerp(0.58, 1.72, thf);
        const t0 = this.iso(tx0, 0.02, tzTop), t1 = this.iso(tx1, 0.02, tzTop), t2 = this.iso(tx1, 0.02, 0.58), t3 = this.iso(tx0, 0.02, 0.58);
        drawIsoQuad(ctx, [t0, t1, t2, t3], dark ? 'rgba(12, 26, 38, 0.78)' : 'rgba(44, 88, 118, 0.26)');
        if (dark || amb.lampGlow > 0.35) {
          for (let wz = 0.72; wz < tzTop - 0.12; wz += 0.18) {
            const w0 = this.iso(tx0 + 0.06, 0.02, wz + 0.06), w1 = this.iso(tx1 - 0.06, 0.02, wz + 0.06), w2 = this.iso(tx1 - 0.06, 0.02, wz), w3 = this.iso(tx0 + 0.06, 0.02, wz);
            drawIsoQuad(ctx, [w0, w1, w2, w3], 'rgba(253, 224, 138, 0.48)');
          }
        }
      }
      const gtL = this.iso(x0, 0.02, 0.78), gtR = this.iso(x1, 0.02, 0.74);
      drawIsoQuad(ctx, [gtL, gtR, br, bl], dark ? 'rgba(18, 52, 44, 0.68)' : 'rgba(54, 132, 98, 0.34)');

      // Kusen pembagi kaca vertikal & ambang jendela kayu
      for (const frac of [0.33, 0.67]) {
        const xm = lerp(x0, x1, frac);
        const mTop = this.iso(xm, 0.02, 1.88), mBot = this.iso(xm, 0.02, 0.56);
        ctx.strokeStyle = dark ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.78)';
        ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.moveTo(mTop.x, mTop.y); ctx.lineTo(mBot.x, mBot.y); ctx.stroke();
      }
    };
    drawWindow(1.05, 4.55);
    drawWindow(7.05, 9.65);

    // Emblem Dinding Emas Backlit 3D "✦ RUANG MUSE" di Fasad Tengah Penthouse
    const cr0 = this.iso(4.78, 0.03, 1.74), cr1 = this.iso(6.42, 0.03, 1.74), cr2 = this.iso(6.42, 0.03, 1.12), cr3 = this.iso(4.78, 0.03, 1.12);
    drawIsoQuad(ctx, [cr0, cr1, cr2, cr3], dark ? '#13241f' : '#1b352d', '#d4af37', 1.6);
    const crMid = this.iso(5.60, 0.04, 1.43);
    ctx.save();
    ctx.fillStyle = '#f5d47a';
    ctx.font = `800 ${Math.max(7.5, Math.round(8.6 * z))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✦ ' + shortStr((this.sim.studioName || 'RUANG MUSE').toUpperCase(), 14), crMid.x, crMid.y);
    ctx.restore();

    // Papan Strategi Kaca + Diagram Alur & Sticky Notes di Ruang Direktur
    const wb0 = this.iso(0.03, 0.95, 1.72), wb1 = this.iso(0.03, 3.35, 1.72), wb2 = this.iso(0.03, 3.35, 0.72), wb3 = this.iso(0.03, 0.95, 0.72);
    drawIsoQuad(ctx, [wb0, wb1, wb2, wb3], dark ? '#1d352f' : '#ffffff', dark ? '#457064' : '#b8c8c2', 1.5);
    for (const [sy, col] of [[1.28, '#fbbf24'], [1.85, '#34d399'], [2.42, '#fb7185'], [2.88, '#60a5fa']]) {
      const a = this.iso(0.04, sy, 1.5), b = this.iso(0.04, sy + 0.34, 1.5), c = this.iso(0.04, sy + 0.34, 1.14), d = this.iso(0.04, sy, 1.14);
      drawIsoQuad(ctx, [a, b, c, d], col);
    }

    // Bingkai Poster Arsitektur di Dinding Kiri Area Bilik Tim
    for (const [fy, accent] of [[6.2, '#1f7a5c'], [8.6, '#d97706']]) {
      const f0 = this.iso(0.03, fy, 1.65), f1 = this.iso(0.03, fy + 1.1, 1.65), f2 = this.iso(0.03, fy + 1.1, 0.92), f3 = this.iso(0.03, fy, 0.92);
      drawIsoQuad(ctx, [f0, f1, f2, f3], dark ? '#243832' : '#fcfaf5', dark ? '#6b857c' : '#8a7356', 1.3);
      const i0 = this.iso(0.04, fy + 0.2, 1.48), i1 = this.iso(0.04, fy + 0.9, 1.48), i2 = this.iso(0.04, fy + 0.9, 1.1), i3 = this.iso(0.04, fy + 0.2, 1.1);
      drawIsoQuad(ctx, [i0, i1, i2, i3], accent);
    }

    // Layar Presentasi Konferensi 85" Ultra-Wide + Grafik Gelombang Hidup
    const ptL = this.iso(10.35, 0.03, 1.92);
    const ptR = this.iso(14.85, 0.03, 1.92);
    const pbR = this.iso(14.85, 0.03, 0.58);
    const pbL = this.iso(10.35, 0.03, 0.58);
    const scrGrad = ctx.createLinearGradient(ptL.x, ptL.y, pbR.x, pbR.y);
    scrGrad.addColorStop(0, this.sim.activeMeeting ? '#0f3d30' : '#182b26');
    scrGrad.addColorStop(1, this.sim.activeMeeting ? '#08221b' : '#0f1c19');
    drawIsoQuad(ctx, [ptL, ptR, pbR, pbL], scrGrad, this.sim.activeMeeting ? '#34d399' : '#4a6159', 2.0);

    const mid = { x: (ptL.x + pbR.x) * 0.5, y: (ptL.y + pbR.y) * 0.5 };
    ctx.save();
    ctx.fillStyle = this.sim.activeMeeting ? '#6ee7b7' : '#9dc0b5';
    ctx.font = `700 ${Math.max(8.5, Math.round(10 * z))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(this.sim.activeMeeting ? '● RAPAT EKSEKUTIF LIVE' : 'ARENA KONFERENSI TIM', mid.x, mid.y - 4 * z);
    if (this.sim.activeMeeting) {
      ctx.fillStyle = '#ffffff';
      ctx.font = `600 ${Math.max(7.5, Math.round(8.6 * z))}px system-ui, sans-serif`;
      ctx.fillText(shortStr(this.sim.activeMeeting.topic, 22), mid.x, mid.y + 8 * z);
    }
    ctx.restore();
  }

  // Balok Arsitektural & Lis Langit-Langit 3D (Cutaway Roof Cornice + Skylight LED Track)
  drawCeilingArchitecture(dark, amb, t) {
    const ctx = this.ctx;
    const h = 2.22;
    // Lis puncak dinding belakang & kiri beraksen kayu walnut-perunggu 3D
    this.box(-0.28, -0.28, h, ISO_GRID.cols + 0.32, 0.32, 0.11,
      dark ? '#5b432c' : '#a87d52',
      dark ? '#3f2e1e' : '#855f3b',
      dark ? '#2d2015' : '#6c4b2d');
    this.box(-0.28, 0.04, h, 0.32, ISO_GRID.rows, 0.11,
      dark ? '#5b432c' : '#a87d52',
      dark ? '#3f2e1e' : '#855f3b',
      dark ? '#2d2015' : '#6c4b2d');

    // Balok kayu kantilever 3D pendek di atas dinding belakang (memberi volume ruangan 3D tanpa menghalangi karakter)
    const beamColTop = dark ? 'rgba(116, 86, 56, 0.72)' : 'rgba(176, 134, 92, 0.72)';
    const beamColSide = dark ? 'rgba(72, 52, 34, 0.72)' : 'rgba(132, 96, 62, 0.72)';
    for (const bx of [2.6, 5.7, 9.6, 13.4]) {
      this.box(bx, 0, h - 0.06, 0.22, 1.35, 0.14, beamColTop, beamColSide, beamColSide);
    }

    // Pita lampu LED arsitektural lembut di puncak dinding ruang rapat & direktur
    const ledA = this.iso(0.2, 0.06, h - 0.04);
    const ledB = this.iso(15.6, 0.06, h - 0.04);
    ctx.save();
    ctx.strokeStyle = this.sim.activeMeeting
      ? 'rgba(110, 231, 183, 0.65)'
      : (dark ? 'rgba(253, 224, 138, 0.55)' : 'rgba(255, 250, 230, 0.75)');
    ctx.lineWidth = Math.max(1.5, 2.4 * this._z);
    ctx.beginPath();
    ctx.moveTo(ledA.x, ledA.y);
    ctx.lineTo(ledB.x, ledB.y);
    ctx.stroke();

    // Chandelier Kristal-Kuningan Eksekutif 3D di Atrium Tengah + Pendar Emas Hangat
    const chTop = this.iso(7.8, 6.2, h);
    const chMid = this.iso(7.8, 6.2, 1.92);
    const chFloor = this.iso(7.8, 6.2, 0.02);
    const chGlow = ctx.createRadialGradient(chFloor.x, chFloor.y, 4, chFloor.x, chFloor.y, 78 * this._z);
    chGlow.addColorStop(0, dark ? 'rgba(253, 224, 138, 0.16)' : 'rgba(255, 236, 179, 0.22)');
    chGlow.addColorStop(1, 'rgba(253, 224, 138, 0)');
    ctx.fillStyle = chGlow;
    ctx.beginPath();
    ctx.ellipse(chFloor.x, chFloor.y, 78 * this._z, 40 * this._z, 0, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = 'rgba(212, 175, 55, 0.65)';
    ctx.lineWidth = Math.max(1, 1.3 * this._z);
    ctx.beginPath();
    ctx.moveTo(chTop.x, chTop.y);
    ctx.lineTo(chMid.x, chMid.y);
    ctx.stroke();
    this.drawEllipse3D(7.8, 6.2, 1.92, 0.68, 0.68, null, '#eab308', Math.max(1.8, 2.6 * this._z), 0, 20);
    this.drawEllipse3D(7.8, 6.2, 1.86, 0.42, 0.42, 'rgba(254, 243, 199, 0.35)', '#fef08a', Math.max(1.2, 1.8 * this._z), 0, 16);
    ctx.restore();
  }

  drawGlassSegment(gx, gy, w, d, h, dark) {
    const ctx = this.ctx;
    const pA = this.iso(gx, gy, h), pB = this.iso(gx + w, gy + d, 0.12);
    const glassGrad = ctx.createLinearGradient(pA.x, pA.y, pB.x, pB.y);
    if (dark) {
      glassGrad.addColorStop(0, 'rgba(162, 240, 214, 0.30)');
      glassGrad.addColorStop(0.45, 'rgba(72, 168, 142, 0.14)');
      glassGrad.addColorStop(0.6, 'rgba(190, 245, 228, 0.26)');
      glassGrad.addColorStop(1, 'rgba(120, 210, 186, 0.20)');
    } else {
      glassGrad.addColorStop(0, 'rgba(255, 255, 255, 0.65)');
      glassGrad.addColorStop(0.45, 'rgba(142, 208, 194, 0.22)');
      glassGrad.addColorStop(0.6, 'rgba(255, 255, 255, 0.52)');
      glassGrad.addColorStop(1, 'rgba(212, 242, 235, 0.40)');
    }
    const edge = dark ? 'rgba(154, 232, 208, 0.38)' : 'rgba(38, 98, 84, 0.36)';
    // Rel bawah perunggu gelap + kaca tempered + rel atas tipis
    this.box(gx, gy, 0, w, d, 0.11, '#586661', '#3f4b47', '#303a37');
    this.box(gx, gy, 0.11, w, d, h - 0.16,
      dark ? 'rgba(150, 232, 206, 0.42)' : 'rgba(150, 205, 192, 0.52)',
      glassGrad, glassGrad, edge);
    this.box(gx, gy, h - 0.05, w, d, 0.05, '#687872', '#4c5954', '#3b4642');
  }

  drawSwivelChair(gx, gy, color, dark, executive = false) {
    const ctx = this.ctx;
    const z = this._z;
    const base = this.iso(gx, gy, 0);
    ctx.save();
    // Bayangan kursi & kaki bintang 5 roda
    ctx.fillStyle = dark ? 'rgba(0,0,0,0.38)' : 'rgba(18,32,26,0.16)';
    ctx.beginPath();
    ctx.ellipse(base.x, base.y + 2 * z, 10.5 * z, 5.2 * z, 0, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = dark ? '#4a5a54' : '#52605b';
    ctx.lineWidth = Math.max(1.3, 1.8 * z);
    for (const ang of [0, 1.25, 2.5, 3.75, 5.0]) {
      ctx.beginPath();
      ctx.moveTo(base.x, base.y - 2 * z);
      ctx.lineTo(base.x + Math.cos(ang) * 7.5 * z, base.y + Math.sin(ang) * 3.6 * z);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(base.x, base.y - 2 * z);
    ctx.lineTo(base.x, base.y - 7 * z);
    ctx.stroke();
    ctx.restore();

    // Bantalan dudukan & sandaran punggung ergonomis
    const backH = executive ? 0.52 : 0.40;
    this.box(gx - 0.28, gy - 0.26, 0.20, 0.56, 0.52, 0.11, color, dark ? '#1a2723' : '#263530', '#1b2623');
    this.box(gx - 0.27, gy + 0.16, 0.30, 0.54, 0.11, backH, color, color, dark ? '#15221e' : '#20302b');
  }

  drawDirectorDesk(dark, amb, t) {
    const ctx = this.ctx;
    const z = this._z;
    const dx = DIRECTOR_HOME.deskX - 1.2;
    const dy = DIRECTOR_HOME.deskY - 0.46;

    drawIsoQuad(ctx, [this.iso(dx + 0.04, dy + 0.04), this.iso(dx + 2.44, dy + 0.04), this.iso(dx + 2.44, dy + 0.96), this.iso(dx + 0.04, dy + 0.96)],
      dark ? 'rgba(0,0,0,0.38)' : 'rgba(20,34,28,0.14)');

    // Kaki kabinet walnut mewah + daun meja tebal
    this.box(dx + 0.08, dy + 0.08, 0, 0.32, 0.80, 0.54, '#3e2d1e', '#2f2216', '#241a11');
    this.box(dx + 2.08, dy + 0.08, 0, 0.26, 0.80, 0.54, '#3e2d1e', '#2f2216', '#241a11');
    this.box(dx, dy, 0.54, 2.48, 0.96, 0.12,
      dark ? '#855f3e' : '#b88656',
      dark ? '#5f432b' : '#8c623b',
      dark ? '#47321f' : '#704d2c',
      'rgba(0,0,0,0.18)');

    // Alas meja kulit zamrud gelap
    this.drawGradZone(dx + 0.52, dy + 0.22, dx + 1.82, dy + 0.82, '#16382d', '#0f2920');

    // Dual Monitor Eksekutif + Grafik Bar KPI Hidup
    this.box(dx + 0.62, dy + 0.18, 0.66, 1.08, 0.10, 0.48, '#22312d', '#16211e', '#0f1715', '#46685e');
    const s0 = this.iso(dx + 0.68, dy + 0.29, 1.09);
    const s1 = this.iso(dx + 1.64, dy + 0.29, 1.09);
    const s2 = this.iso(dx + 1.64, dy + 0.29, 0.72);
    const s3 = this.iso(dx + 0.68, dy + 0.29, 0.72);
    drawIsoQuad(ctx, [s0, s1, s2, s3], '#112e25');
    for (let bi = 0; bi < 4; bi++) {
      const bx = dx + 0.78 + bi * 0.21;
      const bh = 0.12 + ((Math.sin(t * 2 + bi) + 1) * 0.08);
      const b0 = this.iso(bx, dy + 0.30, 0.75 + bh), b1 = this.iso(bx + 0.13, dy + 0.30, 0.75 + bh), b2 = this.iso(bx + 0.13, dy + 0.30, 0.75), b3 = this.iso(bx, dy + 0.30, 0.75);
      drawIsoQuad(ctx, [b0, b1, b2, b3], bi === 3 ? '#fbbf24' : '#34d399');
    }
    // Layar Kaca Holografik Melayang Eksekutif di atas Meja Direktur
    const holoFloat = Math.sin(t * 1.8) * 0.025;
    const h0 = this.iso(dx + 0.74, dy + 0.24, 1.42 + holoFloat);
    const h1 = this.iso(dx + 1.58, dy + 0.24, 1.42 + holoFloat);
    const h2 = this.iso(dx + 1.58, dy + 0.24, 1.18 + holoFloat);
    const h3 = this.iso(dx + 0.74, dy + 0.24, 1.18 + holoFloat);
    drawIsoQuad(ctx, [h0, h1, h2, h3], dark ? 'rgba(52, 211, 153, 0.16)' : 'rgba(20, 118, 90, 0.14)', 'rgba(212, 175, 55, 0.62)', 1.1);

    // Lampu Meja Kuningan (Brass Banker Lamp)
    this.box(dx + 0.22, dy + 0.22, 0.66, 0.12, 0.12, 0.32, '#eab308', '#ca8a04', '#a16207');
    this.box(dx + 0.14, dy + 0.18, 0.96, 0.28, 0.20, 0.10, '#fde047', '#eab308', '#ca8a04');

    // Baki Inbox Tinjauan Bercahaya
    const ix = DIRECTOR_HOME.inboxX - 0.24;
    const iy = DIRECTOR_HOME.inboxY - 0.26;
    const stackH = this.sim.reviewCount ? 0.14 + Math.min(0.22, this.sim.reviewCount * 0.05) : 0.08;
    this.box(ix, iy, 0.66, 0.48, 0.38, stackH,
      this.sim.reviewCount ? '#fbbf24' : '#dfd8cc',
      this.sim.reviewCount ? '#d97706' : '#bdb5a7',
      this.sim.reviewCount ? '#b45309' : '#a39b8d');
    if (this.sim.reviewCount) {
      const glow = this.iso(ix + 0.24, iy + 0.19, 0.66 + stackH);
      ctx.save();
      ctx.globalAlpha = 0.32 + 0.2 * Math.sin(t * 3.0);
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(glow.x, glow.y, 14 * z, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    if (amb.lampGlow > 0.2) {
      const lp = this.iso(dx + 0.28, dy + 0.32, 0.85);
      const rg = ctx.createRadialGradient(lp.x, lp.y, 2, lp.x, lp.y, 40 * z);
      rg.addColorStop(0, `rgba(255, 218, 128, ${Math.max(0.22, amb.lampGlow * 0.38)})`);
      rg.addColorStop(1, 'rgba(255, 218, 128, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(lp.x, lp.y, 40 * z, 0, TAU);
      ctx.fill();
    }
  }

  // Ronde 3D-4: podium presenter — pedestal walnut + papan atas, tepat di
  // selatan MEETING_PODIUM (koordinat sama dengan office-3d-gl.js).
  drawPodium(dark) {
    this.box(14.35, 1.30, 0, 0.4, 0.3, 0.9, dark ? '#5c422a' : '#855e38', dark ? '#3f2e1e' : '#6c4b2d', dark ? '#2d2015' : '#54371f');
    this.box(14.29, 1.24, 0.9, 0.52, 0.42, 0.06, dark ? '#6b4e33' : '#9c6e42', dark ? '#4a3823' : '#7d5a34', dark ? '#33261a' : '#654a2b');
  }

  drawConferenceTable(dark, t) {
    const ctx = this.ctx;
    const z = this._z;
    const cx = MEETING_TABLE.cx, cy = MEETING_TABLE.cy;
    const c = this.iso(cx, cy, 0.58);
    const zLocal = z * (c.scale || 1);
    const rxW = 1.62, ryW = 0.88; // Dimensi meja oval sejati dalam satuan dunia 3D!

    ctx.save();
    // 1. Bayangan kontak 3D di lantai marmer
    this.drawEllipse3D(cx, cy, 0.015, rxW * 1.06, ryW * 1.06, dark ? 'rgba(0,0,0,0.44)' : 'rgba(20,36,30,0.16)', null, 0, -0.35);

    // 2. Kaki pedestal walnut 3D
    this.box(cx - 0.58, cy - 0.36, 0, 1.16, 0.72, 0.54, '#3d2e21', '#2c2017', '#221811');

    // 3. Bibir tebal meja oval 3D (berputar eksak mengikuti sudut kamera 3D!)
    this.drawEllipse3D(cx, cy, 0.46, rxW, ryW, dark ? '#4d3622' : '#73502f', null, 0, -0.35, 28);
    this.drawEllipse3D(cx, cy, 0.52, rxW, ryW, dark ? '#5c422a' : '#855e38', null, 0, -0.35, 28);

    // 4. Permukaan atas meja walnut mengkilap 3D
    const topGrad = ctx.createRadialGradient(c.x - 24 * zLocal, c.y - 12 * zLocal, 6, c.x, c.y, 110 * zLocal);
    if (dark) {
      topGrad.addColorStop(0, '#a67d56');
      topGrad.addColorStop(1, '#5e4229');
    } else {
      topGrad.addColorStop(0, '#f3dcc0');
      topGrad.addColorStop(0.70, '#d6ac7d');
      topGrad.addColorStop(1, '#b58656');
    }
    this.drawEllipse3D(cx, cy, 0.58, rxW, ryW, topGrad, this.sim.activeMeeting ? '#34d399' : 'rgba(62,40,20,0.34)', this.sim.activeMeeting ? 2.4 : 1.3, -0.35, 28);

    // 5. Inlay marmer zamrud + pod mikrofon konferensi 3D
    this.drawEllipse3D(cx, cy, 0.59, rxW * 0.48, ryW * 0.44, dark ? 'rgba(46, 134, 108, 0.44)' : 'rgba(236, 251, 246, 0.72)', null, 0, -0.35, 22);

    for (const off of [-0.62, 0, 0.62]) {
      const mp = this.iso(cx + off, cy - off * 0.28, 0.60);
      ctx.fillStyle = '#1f2e2a';
      ctx.beginPath();
      ctx.ellipse(mp.x, mp.y, 4.2 * zLocal, 2.3 * zLocal, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = this.sim.activeMeeting ? '#34d399' : '#94a3b8';
      ctx.beginPath();
      ctx.arc(mp.x, mp.y, 1.35 * zLocal, 0, TAU);
      ctx.fill();
    }

    // 6. Gelombang sonar suara 3D saat rapat berlangsung
    if (this.sim.activeMeeting) {
      const pulseF = ((t * 0.65) % 1);
      this.drawEllipse3D(cx, cy, 0.61, 0.35 + pulseF * 0.95, 0.22 + pulseF * 0.55, null, `rgba(52, 211, 153, ${(1 - pulseF) * 0.72})`, 1.8, -0.35, 22);
    }

    // 7. Lampu gantung linear modern + kerucut cahaya volumetrik 3D
    const lampL = this.iso(cx - 1.15, cy + 0.15, 1.98);
    const lampR = this.iso(cx + 1.15, cy - 0.15, 1.98);
    if (this.sim.activeMeeting || dark) {
      const coneGrad = ctx.createLinearGradient(c.x, lampL.y, c.x, c.y + 38 * zLocal);
      coneGrad.addColorStop(0, this.sim.activeMeeting ? 'rgba(110, 231, 183, 0.25)' : 'rgba(253, 224, 138, 0.19)');
      coneGrad.addColorStop(1, 'rgba(253, 224, 138, 0)');
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(lampL.x, lampL.y);
      ctx.lineTo(lampR.x, lampR.y);
      ctx.lineTo(c.x + 76 * zLocal, c.y + 16 * zLocal);
      ctx.lineTo(c.x - 76 * zLocal, c.y + 16 * zLocal);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.22)' : 'rgba(40,56,50,0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(lampL.x, lampL.y - 18 * zLocal); ctx.lineTo(lampL.x, lampL.y);
    ctx.moveTo(lampR.x, lampR.y - 18 * zLocal); ctx.lineTo(lampR.x, lampR.y);
    ctx.stroke();
    ctx.strokeStyle = this.sim.activeMeeting ? '#6ee7b7' : (dark ? '#fde68a' : '#475569');
    ctx.lineWidth = 3.4 * zLocal;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(lampL.x, lampL.y);
    ctx.lineTo(lampR.x, lampR.y);
    ctx.stroke();
    ctx.restore();
  }

  drawWorkstation(slot, member, dark, amb, t) {
    const ctx = this.ctx;
    const z = this._z;
    const dx = slot.deskX - 0.84;
    const dy = slot.deskY - 0.38;
    const typingNow = Boolean(member?.typingFresh && !member?.inMeeting);
    const isSelected = Boolean(member && this.sim.selectedId === member.id);
    const screenColor = member?.palette?.screenCol || '#34d399';

    drawIsoQuad(ctx, [this.iso(dx + 0.04, dy + 0.04), this.iso(dx + 1.64, dy + 0.04), this.iso(dx + 1.64, dy + 0.72), this.iso(dx + 0.04, dy + 0.72)],
      dark ? 'rgba(0,0,0,0.35)' : 'rgba(22,36,30,0.12)');

    // Kaki baja ramping + daun meja oak hangat
    const legC = dark ? '#24342f' : '#7b8a84';
    this.box(dx + 0.07, dy + 0.07, 0, 0.10, 0.60, 0.50, legC, legC, legC);
    this.box(dx + 1.50, dy + 0.07, 0, 0.10, 0.60, 0.50, legC, legC, legC);
    this.box(dx, dy, 0.50, 1.68, 0.74, 0.10,
      isSelected ? (dark ? '#2d6151' : '#d8f3e8') : (dark ? '#314640' : '#f2e7d6'),
      dark ? '#20302b' : '#cfbda1',
      dark ? '#182521' : '#b8a588',
      isSelected ? '#28a87e' : 'rgba(0,0,0,0.13)');

    // Partisi Akustik Felt Hijau Sage di tepi depan meja (memberi kesan pod studio modern!)
    this.box(dx + 0.06, dy + 0.02, 0.60, 1.56, 0.06, 0.24,
      dark ? '#2d4d44' : '#84a59b',
      dark ? '#203831' : '#698a80',
      dark ? '#192d27' : '#58766d');

    // Desk Mat Gelap + Keyboard Mekanikal
    this.drawGradZone(dx + 0.42, dy + 0.36, dx + 1.24, dy + 0.68, '#1e2c28', '#16211e');
    this.box(dx + 0.56, dy + 0.44, 0.60, 0.50, 0.16, 0.03, '#4b5e58', '#313f3b', '#25302d');

    // Monitor Ultrawide Lengkung + Baris Kode / Grafik Animasi Hidup
    this.box(dx + 0.46, dy + 0.13, 0.60, 0.76, 0.09, 0.44, '#22302c', '#151f1c', '#0e1614', '#3d5750');
    const s0 = this.iso(dx + 0.51, dy + 0.23, 0.99);
    const s1 = this.iso(dx + 1.17, dy + 0.23, 0.99);
    const s2 = this.iso(dx + 1.17, dy + 0.23, 0.65);
    const s3 = this.iso(dx + 0.51, dy + 0.23, 0.65);
    drawIsoQuad(ctx, [s0, s1, s2, s3], member?.tier === 'quiet' ? (dark ? '#1a2420' : '#2b3833') : (typingNow ? '#0f2922' : (dark ? '#172924' : '#243d36')));

    // Baris kode/grafik menyala di permukaan layar monitor + pendar cahaya lembut ke meja
    if (typingNow) {
      const mg = this.iso(dx + 0.84, dy + 0.42, 0.62);
      const glow = ctx.createRadialGradient(mg.x, mg.y, 1, mg.x, mg.y, 26 * z);
      glow.addColorStop(0, screenColor + '44');
      glow.addColorStop(1, screenColor + '00');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.ellipse(mg.x, mg.y, 26 * z, 13 * z, 0, 0, TAU);
      ctx.fill();
    }
    // Isi layar dari snapshot (buildMonitorLines) — judul tugas, pesan terakhir,
    // status. Garis netral hanya bila tidak ada pegawai di meja ini.
    if (member) {
      const lines = buildMonitorLines(member, Date.now());
      const scrW = Math.max(10, s1.x - s0.x);
      const fontPx = Math.max(6, 7.2 * z);
      const lh = 9.2 * z;
      const fitText = (txt, maxW) => {
        let out = String(txt || '');
        while (out.length > 1 && ctx.measureText(out).width > maxW) out = out.slice(0, -1);
        return out;
      };
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(s0.x, s0.y); ctx.lineTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.lineTo(s3.x, s3.y); ctx.closePath();
      ctx.clip();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      const tx = s3.x + 2 * z, ty = s3.y + 1.5 * z;
      ctx.font = `600 ${fontPx}px ui-monospace, monospace`;
      if (member.tier === 'quiet') {
        ctx.fillStyle = 'rgba(203, 213, 209, 0.9)';
        ctx.fillText(fitText('Terakhir terlihat', scrW - 4 * z), tx, ty);
        ctx.fillText(fitText(member.presenceLabel || '', scrW - 4 * z), tx, ty + lh);
      } else {
        ctx.font = `700 ${fontPx}px ui-monospace, monospace`;
        ctx.fillStyle = screenColor;
        ctx.fillText(fitText(lines.title, scrW - 4 * z), tx, ty);
        let row2 = lines.msg;
        if (typingNow && member.screenText) {
          row2 = (member.screenText || '').slice(0, Math.floor(member.typeChars || 0));
          if (Math.floor(t % 1) === 0) row2 += '▍';
        }
        ctx.font = `600 ${fontPx}px ui-monospace, monospace`;
        ctx.fillStyle = '#d7ece7';
        ctx.fillText(fitText(row2, scrW - 4 * z), tx, ty + lh);
        ctx.fillStyle = 'rgba(148, 184, 172, 0.95)';
        ctx.fillText(fitText(lines.status, scrW - 4 * z), tx, ty + lh * 2);
      }
      ctx.restore();
    } else {
      for (let li = 0; li < 3; li++) {
        const lz = 0.91 - li * 0.09;
        const l0 = this.iso(dx + 0.56, dy + 0.24, lz);
        const l1 = this.iso(dx + 0.88, dy + 0.24, lz);
        ctx.strokeStyle = 'rgba(148, 184, 172, 0.45)';
        ctx.lineWidth = Math.max(1.2, 2.0 * z);
        ctx.beginPath(); ctx.moveTo(l0.x, l0.y); ctx.lineTo(l1.x, l1.y); ctx.stroke();
      }
    }
    // Panel Holografik: isi 1 baris nyata (status tugas + estafet) atau tidak digambar.
    const holoText = member ? ((member.taskStatus === 'review' ? 'Siap Tinjau' : member.taskStatus === 'active' ? 'Dikerjakan' : member.taskStatus === 'queued' ? 'Antrean' : '') + (member.taskHops ? ' · Estafet ' + member.taskHops + '×' : '')) : '';
    if ((typingNow || isSelected) && holoText) {
      const hf = Math.sin(t * 2.4 + slot.x) * 0.025;
      const hp0 = this.iso(dx + 0.56, dy + 0.21, 1.26 + hf);
      const hp1 = this.iso(dx + 1.12, dy + 0.21, 1.26 + hf);
      const hp2 = this.iso(dx + 1.12, dy + 0.21, 1.06 + hf);
      const hp3 = this.iso(dx + 0.56, dy + 0.21, 1.06 + hf);
      drawIsoQuad(ctx, [hp0, hp1, hp2, hp3], screenColor + '24', screenColor + '88', 1.0);
      const hc = this.iso(dx + 0.84, dy + 0.21, 1.16 + hf);
      ctx.font = `700 ${Math.max(6, 7 * z)}px system-ui, sans-serif`;
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(holoText, hc.x, hc.y);
    }

    // Cangkir keramik putih & sukulen meja mini
    this.box(dx + 0.18, dy + 0.42, 0.60, 0.13, 0.13, 0.11, '#ffffff', '#d3dcd8', '#b8c4bf');
    this.box(dx + 1.36, dy + 0.22, 0.60, 0.14, 0.14, 0.10, '#d98a5f', '#b56c44', '#945432');
    const sp = this.iso(dx + 1.43, dy + 0.29, 0.75);
    ctx.fillStyle = '#34b385';
    ctx.beginPath(); ctx.arc(sp.x, sp.y, 3.6 * z, 0, TAU); ctx.fill();

    if (typingNow) {
      const glow = this.iso(dx + 0.84, dy + 0.38, 0.76);
      const rg = ctx.createRadialGradient(glow.x, glow.y, 2, glow.x, glow.y, 26 * z);
      rg.addColorStop(0, screenColor + '47');
      rg.addColorStop(1, screenColor + '00');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(glow.x, glow.y, 26 * z, 0, TAU);
      ctx.fill();
    }

    if (member?.hasReview) {
      this.box(dx + 1.28, dy + 0.44, 0.60, 0.28, 0.22, 0.11, '#fbbf24', '#d97706', '#b45309');
    }

    if (amb.lampGlow > 0.3 && member) {
      const lp = this.iso(dx + 0.24, dy + 0.30, 0.68);
      const rg = ctx.createRadialGradient(lp.x, lp.y, 1, lp.x, lp.y, 26 * z);
      rg.addColorStop(0, `rgba(255, 214, 128, ${amb.lampGlow * 0.28})`);
      rg.addColorStop(1, 'rgba(255, 214, 128, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(lp.x, lp.y, 26 * z, 0, TAU);
      ctx.fill();
    }
  }

  drawCoffeeBar(dark, amb, t) {
    const ctx = this.ctx;
    const z = this._z;
    // Meja Bar Espresso Kayu Kisi-Kisi + Top Marmer Krem
    this.box(13.12, 6.12, 0, 2.26, 0.86, 0.74,
      dark ? '#d6cec2' : '#f7f3eb',
      dark ? '#59402b' : '#9c6f44',
      dark ? '#422f1f' : '#7d5733',
      'rgba(0,0,0,0.16)');
    // Mesin Espresso Dual-Group Chrome + Grinder Kopi
    this.box(13.68, 6.28, 0.74, 0.64, 0.46, 0.44, '#e2e8f0', '#94a3b8', '#64748b');
    this.box(13.76, 6.52, 0.84, 0.46, 0.12, 0.16, '#334155', '#1e293b', '#0f172a');
    this.box(14.52, 6.32, 0.74, 0.26, 0.28, 0.48, '#334155', '#1e293b', '#0f172a');
    // Tumpukan cangkir porselen
    this.box(13.30, 6.36, 0.74, 0.22, 0.22, 0.18, '#ffffff', '#cbd5e1', '#94a3b8');

    const sp = this.iso(14.0, 6.52, 1.24);
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const phase = ((t * 0.62 + i * 0.33) % 1);
      ctx.globalAlpha = (1 - phase) * 0.48;
      ctx.strokeStyle = dark ? '#e2f1ec' : '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(sp.x + Math.sin(t * 1.8 + i) * 3 * z, sp.y - phase * 16 * z, (2.2 + phase * 2.8) * z, 0, TAU);
      ctx.stroke();
    }
    if (amb.lampGlow > 0.18) {
      const rg = ctx.createRadialGradient(sp.x, sp.y, 2, sp.x, sp.y + 12 * z, 40 * z);
      rg.addColorStop(0, `rgba(255, 208, 122, ${Math.max(0.2, amb.lampGlow * 0.34)})`);
      rg.addColorStop(1, 'rgba(255, 208, 122, 0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y + 12 * z, 40 * z, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  drawSopBookshelf(dark, t) {
    const ctx = this.ctx;
    const z = this._z;
    this.box(14.78, 8.12, 0, 0.66, 2.32, 1.52,
      dark ? '#634933' : '#ab7e52',
      dark ? '#453222' : '#855e39',
      dark ? '#302217' : '#69482a',
      'rgba(0,0,0,0.18)');
    const colors = ['#10b981', '#f59e0b', '#3b82f6', '#ec4899', '#8b5cf6'];
    colors.forEach((c, i) => {
      this.box(14.72, 8.28 + i * 0.40, 0.92, 0.14, 0.28, 0.34, c, c, c);
      this.box(14.72, 8.32 + i * 0.40, 0.42, 0.14, 0.26, 0.32, colors[(i + 2) % colors.length], c, c);
    });
    // Pendar lampu baca LED hangat pada rak Otak Studio
    const lp = this.iso(14.75, 9.25, 1.48);
    ctx.save();
    ctx.globalAlpha = 0.22 + 0.06 * Math.sin(t * 2.2);
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(lp.x, lp.y, 18 * z, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  drawLoungeSofa(dark) {
    const ctx = this.ctx;
    // Meja kopi bundar kayu oak 3D sejati di depan sofa
    ctx.save();
    this.drawEllipse3D(12.55, 9.62, 0.015, 0.46, 0.46, dark ? 'rgba(0,0,0,0.34)' : 'rgba(22,36,30,0.14)', null, 0, 0, 18);
    this.drawEllipse3D(12.55, 9.62, 0.24, 0.42, 0.42, dark ? '#594028' : '#a17548', null, 0, 0, 18);
    this.drawEllipse3D(12.55, 9.62, 0.32, 0.42, 0.42, dark ? '#7c5a3a' : '#cfa06e', 'rgba(0,0,0,0.18)', 1, 0, 18);
    ctx.restore();

    // Sofa Beludru Hijau Sage + Sandaran + Bantal Aksen Emas/Terakota
    this.box(11.52, 10.18, 0, 2.16, 0.86, 0.40,
      dark ? '#2f6d59' : '#438973',
      dark ? '#1f493c' : '#2d6251',
      dark ? '#17382e' : '#224c3f');
    this.box(11.52, 10.76, 0.36, 2.16, 0.28, 0.44,
      dark ? '#398069' : '#549d86',
      dark ? '#245445' : '#356d5b',
      dark ? '#1b4034' : '#285547');
    this.box(11.68, 10.48, 0.40, 0.36, 0.26, 0.24, '#f59e0b', '#d97706', '#b45309');
    this.box(13.12, 10.48, 0.40, 0.36, 0.26, 0.24, '#fb7185', '#e11d48', '#be123c');
  }

  drawBotanicalPlant(gx, gy, dark, scale = 1, t = 0) {
    const ctx = this.ctx;
    const z = this._z * scale;
    // Pot keramik terakota berbibir
    this.box(gx - 0.20, gy - 0.20, 0, 0.40, 0.40, 0.36, '#d4845a', '#ab623c', '#8a4c2c');
    const top = this.iso(gx, gy, 0.42);
    const sway = this.sim?.degraded ? 0 : Math.sin(t * 1.4 + gx) * 1.2 * z;
    ctx.save();
    const leaves = [
      [-10, -4, -0.5, '#1f6f52'],
      [10, -3, 0.5, '#247a5b'],
      [-6, -11, -0.25, '#2e946f'],
      [7, -10, 0.28, '#34a37b'],
      [0, -14, 0, '#46bd91'],
    ];
    for (const [ox, oy, rot, col] of leaves) {
      ctx.save();
      ctx.translate(top.x + ox * z + sway * 0.4, top.y + oy * z);
      ctx.rotate(rot);
      ctx.fillStyle = dark ? col : col;
      ctx.beginPath();
      ctx.ellipse(0, 0, 6.2 * z, 3.3 * z, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // Karakter Vektor 3/4 Ilustratif Penuh dengan Skala Kedalaman Perspektif 3D Sejati!
  drawCharacter(actor, dark, t) {
    const ctx = this.ctx;
    const p = this.iso(actor.x, actor.y, 0);
    // Hotfix karakter-HP 3 (guard defensif, 01 P3): satu aktor berposisi
    // non-finite tidak boleh membunuh semua karakter — lewati aktor itu saja.
    // Pertahanan berlapis, BUKAN perbaikan akar yang terbukti (sumber NaN
    // belum terbukti; 01 §5 membantah semua kandidat dari kode + data live).
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
    const z = this._z * (p.scale || 1);
    const S = z * 1.38; // Skala karakter 1.38x + foreshortening kedalaman 3D sejati!
    const isWalking = actor.posture === 'walk' && actor.waypoints.length > 0 && (actor.departDelay || 0) <= 0;
    const isSitting = (actor.posture === 'sit' || actor.posture === 'sofa') && !isWalking;
    const isSelected = (!actor.isOwner && this.sim.selectedId === actor.id) || (actor.isOwner && !this.sim.selectedId && this.sim.selectedZone === 'director');
    const isHovered = this.sim.hovered?.id === actor.id;

    // Arah wajah 3/4 isometrik: bahkan saat menghadap ke arah atas-kanan/kiri (ne/nw), wajah 3/4 samping tetap terlihat hidup!
    const lookRight = actor.facing?.[1] === 'e';
    // Tatapan ke atas saat menghadap ne/nw (pra-ada, berbasis facing —
    // bukan status thinking; thinking ditandai tangan-di-dagu + pil 💭).
    const lookUp = (actor.facing === 'ne' || actor.facing === 'nw') && !actor.speaking;
    const scanShift = (actor.working && isSitting) ? Math.sin(t * 2.6 + actor.blinkOffset) * 1.1 * S : 0;
    const faceDir = (lookRight ? 1 : -1);

    const stride = isWalking ? Math.sin(actor.walkPhase) : 0;
    const bob = isWalking ? Math.abs(stride) * 3.8 * S : Math.sin(t * 2.1 + actor.blinkOffset) * 0.65 * S;
    const sitDrop = (actor.sitDropCur ?? (isSitting ? 4.2 : 0)) * S;
    const stretchK = actor.stretchStart != null && (t - actor.stretchStart) >= 0 && (t - actor.stretchStart) < 1.2
      ? Math.sin(((t - actor.stretchStart) / 1.2) * Math.PI) : 0;
    const stretchLift = stretchK * 1.2 * S;

    ctx.save();
    if (actor.fadeAlpha != null && actor.fadeAlpha < 1) ctx.globalAlpha = actor.fadeAlpha;

    // 1. Aura Spotlight Pilihan & Gelombang Sonar Bicara (Elips 3D sejati di atas lantai!)
    if (isSelected || isHovered) {
      this.drawEllipse3D(actor.x, actor.y, 0.015, 0.48, 0.48,
        isSelected ? 'rgba(16, 185, 129, 0.28)' : 'rgba(16, 185, 129, 0.16)',
        isSelected ? '#34d399' : null, 1.4, 0, 20);
    }
    if (actor.speaking) {
      const wave = ((t * 1.15) % 1);
      this.drawEllipse3D(actor.x, actor.y, 0.02, 0.28 + wave * 0.46, 0.28 + wave * 0.46,
        null, `rgba(16, 185, 129, ${(1 - wave) * 0.82})`, 2.0, 0, 20);
    }
    // Ronde 3D-4: lingkaran cahaya amber tetap di bawah presenter rapat
    // (pembicara yang diikuti sutradara); bukan gelombang sonar bicara.
    if (this.sim.presenterId === actor.id) {
      this.drawEllipse3D(actor.x, actor.y, 0.015, 0.55, 0.55,
        'rgba(245, 179, 1, 0.20)', '#f5b301', 1.6, 0, 20);
    }
    // Ronde 3D-1: cincin merah pelan (denyut 0,35 Hz, bukan kedip) saat
    // status backend benar-benar 'blocked' — pil ⚠ Terblokir sudah ada.
    if (actor.charState === 'wait' && actor.statusState === 'blocked') {
      const bp = Math.sin(t * 2.2) * 0.12;
      this.drawEllipse3D(actor.x, actor.y, 0.02, 0.34 + bp * 0.08, 0.34 + bp * 0.08,
        null, `rgba(239, 68, 68, ${0.675 + bp * 0.25})`, 2.0, 0, 20);
    }

    // 2. Bayangan Pijakan 3D Dinamis (Squash & Stretch mengikuti langkah kaki)
    const shadowScale = isWalking ? (1 - Math.abs(stride) * 0.14) : 1;
    if (this.quality !== 'low') this.drawEllipse3D(actor.x, actor.y, 0.01, 0.26 * shadowScale, 0.26 * shadowScale,
      dark ? 'rgba(0,0,0,0.48)' : 'rgba(15,30,24,0.23)', null, 0, 0, 16);

    // 3. Kaki Bersendi Lutut & Sepatu Berdetail
    const hipY = p.y - 11.5 * S - bob + sitDrop;
    if (!isSitting) {
      const lFootX = p.x - 3.2 * S - stride * 4.2 * S;
      const lFootY = p.y - 1.2 * S - Math.max(0, stride) * 2.2 * S;
      const rFootX = p.x + 3.2 * S + stride * 4.2 * S;
      const rFootY = p.y - 1.2 * S - Math.max(0, -stride) * 2.2 * S;

      ctx.strokeStyle = actor.palette.pants || '#22312d';
      ctx.lineWidth = Math.max(2.6, 3.8 * S);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(p.x - 2.8 * S, hipY);
      ctx.lineTo((p.x - 2.8 * S + lFootX) * 0.5 + faceDir * 0.8 * S, (hipY + lFootY) * 0.5);
      ctx.lineTo(lFootX, lFootY);
      ctx.moveTo(p.x + 2.8 * S, hipY);
      ctx.lineTo((p.x + 2.8 * S + rFootX) * 0.5 + faceDir * 0.8 * S, (hipY + rFootY) * 0.5);
      ctx.lineTo(rFootX, rFootY);
      ctx.stroke();

      // Sepatu sneaker/loafer + sol terang tipis
      for (const [fx, fy] of [[lFootX, lFootY], [rFootX, rFootY]]) {
        ctx.fillStyle = actor.palette.shoe || '#1a2421';
        ctx.beginPath();
        ctx.ellipse(fx + faceDir * 1.1 * S, fy + 0.6 * S, 3.2 * S, 1.8 * S, 0, 0, TAU);
        ctx.fill();
      }
    }

    // 4. Torso / Blazer Tailored Bergradasi + Kerah / Lencana
    const bodyW = 15.2 * S;
    const bodyH = 14.2 * S;
    const bodyX = p.x - bodyW * 0.5;
    const bodyY = p.y - 23.8 * S - bob + sitDrop - stretchLift;

    const bodyGrad = ctx.createLinearGradient(p.x, bodyY, p.x, bodyY + bodyH);
    bodyGrad.addColorStop(0, actor.palette.shirtTop || '#1f7a5c');
    bodyGrad.addColorStop(1, actor.palette.shirtBot);
    drawRoundedRect(ctx, bodyX, bodyY, bodyW, bodyH, 5.4 * S);
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(12, 24, 20, 0.34)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Detail Kemeja Dalam, Dasi Emas Direktur, atau Lanyard ID Studio
    const chestX = p.x + faceDir * (lookUp ? 1.8 : 1.0) * S;
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.beginPath();
    ctx.moveTo(chestX - 2.8 * S, bodyY + 0.6 * S);
    ctx.lineTo(chestX, bodyY + 4.8 * S);
    ctx.lineTo(chestX + 2.8 * S, bodyY + 0.6 * S);
    ctx.closePath();
    ctx.fill();

    if (actor.isOwner) {
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(chestX, bodyY + 2.0 * S);
      ctx.lineTo(chestX + 1.8 * S, bodyY + 7.2 * S);
      ctx.lineTo(chestX, bodyY + 10.2 * S);
      ctx.lineTo(chestX - 1.8 * S, bodyY + 7.2 * S);
      ctx.closePath();
      ctx.fill();
    } else if (actor.palette.acc === 'lanyard') {
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(chestX - 2.0 * S, bodyY + 1.2 * S);
      ctx.lineTo(chestX, bodyY + 7.2 * S);
      ctx.lineTo(chestX + 2.0 * S, bodyY + 1.2 * S);
      ctx.stroke();
      drawRoundedRect(ctx, chestX - 1.8 * S, bodyY + 7.0 * S, 3.6 * S, 4.2 * S, 0.8 * S);
      ctx.fillStyle = '#f8fafc';
      ctx.fill();
    }

    // 5. Lengan Bersendi & Telapak Tangan — ketik burst+jeda, HANYA bila typingFresh.
    const shoulderY = bodyY + 3.6 * S;
    let typeL = 0, typeR = 0;
    if (actor.typingFresh && isSitting) {
      const hash = [...String(actor.id)].reduce((a, c) => a + c.charCodeAt(0), 0);
      const burstLen = 0.4 + (hash % 5) * 0.1, pauseLen = 0.2 + (hash % 4) * 0.1;
      const phase = (actor.typeClock || 0) % (burstLen + pauseLen);
      if (phase < burstLen) {
        typeL = Math.sin(t * 11 + actor.blinkOffset) * 1.4 * S;
        typeR = Math.cos(t * 11 + actor.blinkOffset) * 1.4 * S;
      }
    }
    const lHandX = isSitting ? (p.x - 5.2 * S + faceDir * 2.2 * S) : (p.x - 8.4 * S);
    const lHandY = isSitting ? (shoulderY + 4.8 * S + typeL) : (shoulderY + 6.2 * S + stride * 2.8 * S);
    let rHandX = isSitting ? (p.x + 5.2 * S + faceDir * 2.2 * S) : (p.x + 8.4 * S);
    let rHandY = isSitting ? (shoulderY + 4.8 * S + typeR) : (shoulderY + 6.2 * S - stride * 2.8 * S);
    // Ronde 3D-1: tangan-di-dagu — tangan kanan naik (thinkK, diease) ke
    // tinggi dagu di sisi wajah; tangan kiri tetap di meja. Tanpa thinkK
    // = pose ketik/duduk lama, tanpa lompat.
    if (actor.thinkK > 0 && isSitting) {
      rHandX += ((p.x + faceDir * 6.5 * S) - rHandX) * actor.thinkK;
      rHandY += ((bodyY + 0.4 * S) - rHandY) * actor.thinkK;
    }
    // Ronde 3D-4: tangan kanan terangkat 2 dtk saat giliran bicara baru
    // jatuh ke aktor ini (handUntil dari syncState) — bukan gestur acak.
    if (t < (actor.handUntil || 0)) {
      rHandX = p.x + 8.4 * S;
      rHandY = shoulderY - 8 * S;
    }

    ctx.strokeStyle = actor.palette.shirtTop;
    ctx.lineWidth = Math.max(2.4, 3.3 * S);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p.x - 6.6 * S, shoulderY);
    ctx.lineTo(lHandX, lHandY);
    ctx.moveTo(p.x + 6.6 * S, shoulderY);
    ctx.lineTo(rHandX, rHandY);
    ctx.stroke();

    // Telapak tangan bulat hangat
    ctx.fillStyle = actor.palette.skin;
    ctx.beginPath();
    ctx.arc(lHandX, lHandY, 1.7 * S, 0, TAU);
    ctx.arc(rHandX, rHandY, 1.7 * S, 0, TAU);
    ctx.fill();

    // Properti Tangan Kontekstual (Cangkir Espresso Beruap / Tablet SOP Bercahaya)
    if (!isSitting && actor.prop === 'mug') {
      const sipLift = actor.roamState === 'at_poi' ? Math.max(0, Math.sin(t * 2.0)) * 3.2 * S : 0;
      const mx = rHandX - 1.2 * S, my = rHandY - 2.6 * S - sipLift;
      drawRoundedRect(ctx, mx, my, 4.6 * S, 5.0 * S, 1.3 * S);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1;
      ctx.stroke();
    } else if (!isSitting && actor.prop === 'pad') {
      drawRoundedRect(ctx, rHandX - 1.5 * S, rHandY - 3.2 * S, 5.4 * S, 6.8 * S, 1.3 * S);
      ctx.fillStyle = '#1e293b';
      ctx.fill();
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Aksesori mini per karakter (identitas yang sama dengan SVG avatars.js).
    if (actor.palette.acc === 'shield') {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(chestX, bodyY + 11.5 * S);
      ctx.lineTo(chestX + 2.6 * S, bodyY + 8.2 * S);
      ctx.lineTo(chestX + 2.6 * S, bodyY + 6.2 * S);
      ctx.lineTo(chestX, bodyY + 5.2 * S);
      ctx.lineTo(chestX - 2.6 * S, bodyY + 6.2 * S);
      ctx.lineTo(chestX - 2.6 * S, bodyY + 8.2 * S);
      ctx.closePath();
      ctx.fill();
    } else if (actor.palette.acc === 'megaphone') {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(chestX - 2.8 * S, bodyY + 7.5 * S);
      ctx.lineTo(chestX + 2.8 * S, bodyY + 5.8 * S);
      ctx.lineTo(chestX + 2.8 * S, bodyY + 10.2 * S);
      ctx.lineTo(chestX - 2.8 * S, bodyY + 9.2 * S);
      ctx.closePath();
      ctx.fill();
    } else if (actor.palette.acc === 'server') {
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.max(5, 5.4 * S)}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('</>', chestX, bodyY + 8.6 * S);
    } else if (actor.palette.acc === 'dashboard') {
      ctx.fillStyle = '#ffffff';
      const bw = 1.6 * S;
      ctx.fillRect(chestX - 3.4 * S, bodyY + 9.6 * S, bw, 2.4 * S);
      ctx.fillRect(chestX - 0.8 * S, bodyY + 7.6 * S, bw, 4.4 * S);
      ctx.fillRect(chestX + 1.8 * S, bodyY + 5.8 * S, bw, 6.2 * S);
    }

    // 6. Kepala 3/4 Ekspresif + Gaya Rambut Bervolume + Aksesori Kacamata/Headphone
    const headX = p.x + scanShift * 0.4;
    // Ronde 3D-4: angguk juga saat nodUntil (pendengar rapat, 1,5 dtk
    // sesudah pesan baru) — bukan hanya saat bicara.
    const nod = (actor.speaking || t < (actor.nodUntil || 0)) ? Math.sin(t * 1.4) * 1.2 * S : 0;
    const headY = bodyY - 7.2 * S + nod;
    const headR = 8.1 * S;
    const faceOffset = faceDir * (lookUp ? 2.6 : 1.4) * S + scanShift * 0.5;

    // Leher
    ctx.fillStyle = actor.palette.skin;
    drawRoundedRect(ctx, p.x - 2.2 * S, bodyY - 2.2 * S, 4.4 * S, 3.6 * S, 1.5 * S);
    ctx.fill();

    // Rambut lapisan belakang (untuk bob, wave, ponytail, bun)
    ctx.fillStyle = actor.palette.hair;
    if (actor.palette.hairKind === 'ponytail') {
      ctx.beginPath();
      ctx.ellipse(headX - faceDir * 6.8 * S, headY + 1.5 * S, 3.4 * S, 5.5 * S, faceDir * 0.35, 0, TAU);
      ctx.fill();
    } else if (actor.palette.hairKind === 'bun') {
      ctx.beginPath();
      ctx.arc(headX - faceDir * 3.2 * S, headY - headR * 0.95, 3.8 * S, 0, TAU);
      ctx.fill();
    } else if (actor.palette.hairKind === 'bob' || actor.palette.hairKind === 'wave') {
      drawRoundedRect(ctx, headX - headR * 1.04, headY - 2.5 * S, headR * 2.08, 10.5 * S, 4 * S);
      ctx.fill();
    }

    // Lingkar Wajah Kulit Hangat + Outline Halus
    ctx.fillStyle = actor.palette.skin;
    ctx.beginPath();
    ctx.arc(headX, headY, headR, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(24, 36, 30, 0.26)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Pipi merona lembut (memberi kesan hidup & ramah)
    ctx.save();
    ctx.globalAlpha = 0.36;
    ctx.fillStyle = actor.palette.blush || '#eb9f8c';
    ctx.beginPath();
    ctx.arc(headX + faceOffset - 3.6 * S, headY + 1.9 * S, 1.6 * S, 0, TAU);
    ctx.arc(headX + faceOffset + 3.6 * S, headY + 1.9 * S, 1.6 * S, 0, TAU);
    ctx.fill();
    ctx.restore();

    // Rambut Atas & Poni Bervolume + Kilau Rambut (Hair Highlight)
    ctx.fillStyle = actor.palette.hair;
    ctx.beginPath();
    ctx.arc(headX, headY - 1.3 * S, headR * 1.06, Math.PI * 0.96, Math.PI * 2.04);
    if (lookUp) {
      // Saat duduk menghadap agak ke atas-samping (3/4 monitor), rambut menutupi sisi belakang-samping namun wajah depan-samping tetap terlihat!
      ctx.arc(headX - faceDir * 2.4 * S, headY + 0.2 * S, headR * 0.88, -Math.PI * 0.5, Math.PI * 0.65, faceDir > 0);
    }
    ctx.closePath();
    ctx.fill();

    // Kilau lembut di puncak rambut
    ctx.strokeStyle = actor.palette.hairHi || '#463832';
    ctx.lineWidth = 1.4 * S;
    ctx.beginPath();
    ctx.arc(headX, headY - 1.5 * S, headR * 0.78, Math.PI * 1.2, Math.PI * 1.72);
    ctx.stroke();

    // Mata Ekspresif + Alis + Kedipan Alami (Tetap Terlihat di Sudut 3/4!)
    const blinking = ((t + actor.blinkOffset) % 4.6) > 4.44;
    const eyeY = headY + (lookUp ? -0.3 : 0.3) * S;
    const eyeSpread = lookUp ? 1.9 * S : 2.5 * S;
    const eyeCenterX = headX + faceOffset;

    // Alis halus
    ctx.strokeStyle = actor.palette.hair;
    ctx.lineWidth = Math.max(1, 1.15 * S);
    ctx.beginPath();
    ctx.moveTo(eyeCenterX - eyeSpread - 1.2 * S, eyeY - 2.1 * S);
    ctx.lineTo(eyeCenterX - eyeSpread + 1.1 * S, eyeY - 2.3 * S);
    ctx.moveTo(eyeCenterX + eyeSpread - 1.1 * S, eyeY - 2.3 * S);
    ctx.lineTo(eyeCenterX + eyeSpread + 1.2 * S, eyeY - 2.1 * S);
    ctx.stroke();

    ctx.fillStyle = '#16201d';
    if (blinking) {
      ctx.fillRect(eyeCenterX - eyeSpread - 1.1 * S, eyeY, 2.2 * S, 0.9 * S);
      ctx.fillRect(eyeCenterX + eyeSpread - 1.1 * S, eyeY, 2.2 * S, 0.9 * S);
    } else {
      ctx.beginPath();
      ctx.arc(eyeCenterX - eyeSpread, eyeY, 1.25 * S, 0, TAU);
      ctx.arc(eyeCenterX + eyeSpread, eyeY, 1.25 * S, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(eyeCenterX - eyeSpread + 0.4 * S, eyeY - 0.4 * S, 0.46 * S, 0, TAU);
      ctx.arc(eyeCenterX + eyeSpread + 0.4 * S, eyeY - 0.4 * S, 0.46 * S, 0, TAU);
      ctx.fill();
    }

    // Aksesori Kepala Sesuai Peran: Kacamata / Headphone Studio
    if (actor.palette.acc === 'glasses' || actor.palette.acc === 'glasses-round') {
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = Math.max(1, 1.1 * S);
      ctx.beginPath();
      ctx.arc(eyeCenterX - eyeSpread, eyeY + 0.1 * S, 2.1 * S, 0, TAU);
      ctx.moveTo(eyeCenterX - eyeSpread + 2.1 * S, eyeY);
      ctx.lineTo(eyeCenterX + eyeSpread - 2.1 * S, eyeY);
      ctx.arc(eyeCenterX + eyeSpread, eyeY + 0.1 * S, 2.1 * S, 0, TAU);
      ctx.stroke();
    } else if (actor.palette.acc === 'headphones') {
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2.0 * S;
      ctx.beginPath();
      ctx.arc(headX, headY - 0.5 * S, headR * 1.08, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
      ctx.fillStyle = '#475569';
      drawRoundedRect(ctx, headX - headR * 1.16, headY - 2.2 * S, 2.8 * S, 5.4 * S, 1.2 * S);
      ctx.fill();
      drawRoundedRect(ctx, headX + headR * 0.88, headY - 2.2 * S, 2.8 * S, 5.4 * S, 1.2 * S);
      ctx.fill();
    }

    // Mulut Senyum Fokus atau Lip-Sync Berbicara (sin(t*9) saat speaking)
    if (actor.speaking) {
      const openH = (1.1 + Math.abs(Math.sin(t * 9)) * 1.6) * S;
      ctx.fillStyle = '#9f2d2d';
      ctx.beginPath();
      ctx.ellipse(eyeCenterX, eyeY + 3.1 * S, 2.0 * S, openH, 0, 0, TAU);
      ctx.fill();
    } else {
      ctx.strokeStyle = '#754638';
      ctx.lineWidth = Math.max(1, 1.1 * S);
      ctx.beginPath();
      ctx.arc(eyeCenterX, eyeY + 2.1 * S, 2.0 * S, 0.16 * Math.PI, 0.84 * Math.PI);
      ctx.stroke();
    }

    // 7. Lencana Nama + Level + Indikator Kehadiran Tajam
    const dotCol = actor.isOwner ? '#fbbf24' : (actor.tier === 'active' ? '#10b981' : actor.tier === 'recent' ? '#f59e0b' : '#94a3b8');
    this.drawActorTag(actor, p.x, p.y + 5 * z, z, isSelected, false, dark, dotCol);

    const actTag = this.actorActivityTag(actor);
    if (actTag && (actor.activityBadge || isSelected || actor.inMeeting || actor.charState === 'wait' || actor.charState === 'think' || actor.celebrateUntil > t)) {
      this.drawActPill(p.x, headY - headR - 17.5 * z, z, actTag, actor.activityBadge, dark, false);
    }

    ctx.restore();
  }

  drawPacket(pkt, t) {
    const ctx = this.ctx;
    const z = this._z;
    const col = pkt.kind === 'review' ? '#f59e0b' : pkt.kind === 'brief' ? '#3b82f6' : '#10b981';
    const progress = clamp(pkt.traveled / (pkt.totalDist || 1), 0, 1);
    const arcLift = Math.sin(progress * Math.PI) * 0.62;

    ctx.save();
    if (pkt.trail.length > 1) {
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.48;
      ctx.lineWidth = 2.6 * z;
      ctx.lineCap = 'round';
      ctx.beginPath();
      const first = this.iso(pkt.trail[0].x, pkt.trail[0].y, 0.38);
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < pkt.trail.length; i++) {
        const pt = this.iso(pkt.trail[i].x, pkt.trail[i].y, 0.38 + (i / pkt.trail.length) * arcLift * 0.65);
        ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();
    }

    const hoverH = 0.52 + arcLift + Math.sin(t * 6.5) * 0.05;
    const pos = this.iso(pkt.x, pkt.y, hoverH);
    const halo = ctx.createRadialGradient(pos.x, pos.y, 1, pos.x, pos.y, 18 * z);
    halo.addColorStop(0, col);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 18 * z, 0, TAU);
    ctx.fill();

    ctx.globalAlpha = 1;
    drawRoundedRect(ctx, pos.x - 10.5 * z, pos.y - 7 * z, 21 * z, 14 * z, 3.8 * z);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(pos.x - 8 * z, pos.y - 4 * z);
    ctx.lineTo(pos.x, pos.y + 1.5 * z);
    ctx.lineTo(pos.x + 8 * z, pos.y - 4 * z);
    ctx.stroke();

    if (pkt.label) {
      ctx.font = `700 ${Math.max(8.5, Math.round(9.2 * z))}px system-ui, sans-serif`;
      const tw = ctx.measureText(pkt.label).width;
      drawRoundedRect(ctx, pos.x - tw * 0.5 - 6 * z, pos.y - 22 * z, tw + 12 * z, 13 * z, 6 * z);
      ctx.fillStyle = 'rgba(14, 26, 22, 0.90)';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pkt.label, pos.x, pos.y - 15.5 * z);
    }
    ctx.restore();
  }

  // Label jujur di meja yang ditinggalkan: kursi tetap + 'Terakhir terlihat X'.
  drawGoneLabel(actor, dark) {
    const ctx = this.ctx;
    const pos = this.iso(actor.homeX, actor.homeY, 0.9);
    if (!pos.visible) return;
    ctx.save();
    ctx.font = `600 ${Math.max(8, Math.round(9 * this._z))}px system-ui, sans-serif`;
    const text = (actor.name || 'Pegawai') + ' · ' + (actor.presenceLabel || 'terakhir terlihat');
    this.drawLabelPill(pos.x, pos.y, text, dark ? 'rgba(11, 23, 19, 0.90)' : 'rgba(255, 255, 255, 0.92)', 'rgba(148, 163, 184, 0.6)', dark ? '#cbd5d1' : '#475569');
    ctx.restore();
  }

  // Lambang studio prosedural (panji geometris zamrud-emas + kompas di sudut lantai).
  drawStudioFlag(gx, gy, dark) {
    const ctx = this.ctx;
    const z = this._z;
    const base = this.iso(gx, gy, 0);
    const top = this.iso(gx, gy, 2.1);
    if (!base.visible || !top.visible) return;
    ctx.save();
    ctx.strokeStyle = dark ? '#d8cdb2' : '#8a7a52';
    ctx.lineWidth = Math.max(1.4, 2 * z);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();
    // Panji studio geometris: perisai zamrud + aksen berlian emas.
    const hx = top.x, hy = top.y - 2 * z;
    ctx.fillStyle = '#0f766e';
    ctx.beginPath();
    ctx.moveTo(hx, hy - 9 * z);
    ctx.lineTo(hx + 16 * z, hy - 5 * z);
    ctx.lineTo(hx, hy - 1 * z);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f5b301';
    ctx.beginPath();
    ctx.arc(hx + 5.5 * z, hy - 5 * z, 2.1 * z, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  drawCompassRose(gx, gy, dark) {
    const ctx = this.ctx;
    const z = this._z;
    const pos = this.iso(gx, gy, 0.02);
    if (!pos.visible) return;
    ctx.save();
    ctx.strokeStyle = '#0f766e';
    ctx.fillStyle = '#0f766e';
    ctx.lineWidth = Math.max(1.2, 1.6 * z);
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 11 * z, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y - 9 * z);
    ctx.lineTo(pos.x + 2.6 * z, pos.y);
    ctx.lineTo(pos.x, pos.y + 9 * z);
    ctx.lineTo(pos.x - 2.6 * z, pos.y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f5b301';
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 2.2 * z, 0, TAU);
    ctx.fill();
    ctx.fillStyle = dark ? '#e6f2ef' : '#14655a';
    ctx.font = `700 ${Math.max(8, Math.round(8.5 * z))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', pos.x, pos.y - 15 * z);
    ctx.restore();
  }

  // Gelombang B §1.4/§1.7: SATU fungsi badge untuk 2D + WebGL overlay
  // (fallback 2D acuan; 0 perbedaan konten). accent = warna palet A zona.
  drawZoneBadges(dark, t) {
    const activeCount = [...this.sim.actors.values()].filter(a => !a.isOwner && (a.working || a.speaking)).length;
    const serverSub = activeCount ? activeCount + ' PEGAWAI BEKERJA' : '3×42U · revisi ' + (this.sim.revision ?? '—');
    const serverGz = this.useWebGL() ? 2.38 : 0.02;
    this.drawZoneBadge(2.6, 4.35, 'RUANG DIREKTUR', this.sim.reviewCount ? this.sim.reviewCount + ' siap tinjau' : '', dark, Boolean(this.sim.reviewCount), 0.02, ZONE_ACCENTS.director);
    this.drawZoneBadge(11.3, 4.45, this.sim.activeMeeting ? '● RAPAT LIVE' : 'RUANG RAPAT KACA', this.sim.activeMeeting ? shortStr(this.sim.activeMeeting.topic, 20) : '', dark, Boolean(this.sim.activeMeeting), 0.02, ZONE_ACCENTS.meeting);
    this.drawZoneBadge(0.65, 9.75, 'RUANG MESIN · RAK SERVER AI', serverSub, dark, activeCount > 0, serverGz, ZONE_ACCENTS.server);
    this.drawZoneBadge(5.6, 11.48, 'AREA BILIK TIM', '', dark, false, 0.02, ZONE_ACCENTS.workfloor);
    this.drawZoneBadge(13.5, 11.48, 'LOUNGE & OTAK STUDIO', '', dark, false, 0.02, ZONE_ACCENTS.lounge);
    // Garis aksen tepi lantai per zona (palet A, alpha rendah).
    const ctx = this.ctx, z = this._z;
    ctx.save();
    ctx.lineWidth = Math.max(1, 1.4 * z);
    for (const zn of OFFICE_ZONES) {
      const a = this.iso(zn.x0, zn.y1), b = this.iso(zn.x1, zn.y1);
      ctx.strokeStyle = ZONE_ACCENTS[zn.id] || '#0f766e';
      ctx.globalAlpha = 0.45;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    ctx.restore();
  }

  drawZoneBadge(gx, gy, title, sub, dark, highlight = false, gz = 0.02, accent = '') {
    const ctx = this.ctx;
    const z = this._z;
    const p = this.iso(gx, gy, gz);
    if (p.visible === false) return;
    const compact = this.width < 540;
    const label = (!compact && sub) ? title + ' · ' + sub : title;
    ctx.save();
    ctx.font = `700 ${Math.max(8.5, Math.round(9.4 * z))}px system-ui, sans-serif`;
    const tw = ctx.measureText(label).width;
    const pw = tw + Math.max(11, 15 * z);
    const ph = Math.max(14, 15.5 * z);
    drawRoundedRect(ctx, p.x - pw * 0.5, p.y - ph * 0.5, pw, ph, Math.max(6, 7 * z));
    ctx.fillStyle = highlight ? '#157a58' : (dark ? 'rgba(12, 23, 20, 0.84)' : 'rgba(255, 255, 255, 0.90)');
    ctx.fill();
    ctx.strokeStyle = highlight ? '#6ee7b7' : (accent || (dark ? 'rgba(255,255,255,0.14)' : 'rgba(22,50,40,0.14)'));
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = highlight ? '#ffffff' : (dark ? '#b6d3c9' : '#334b43');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, p.x, p.y + 0.5);
    ctx.restore();
  }

  drawCleanSpeechBubbles(dark, t) {
    const ctx = this.ctx;
    const z = this._z;
    const candidates = [];
    for (const actor of this.sim.actors.values()) {
      if (!actor.isOwner && actor.visible === false) continue;
      if (!actor.bubbleText) continue;
      const isFocused = this.sim.selectedId === actor.id;
      if (actor.bubbleUntil <= t) continue;
      const score = (isFocused ? 10 : 0) + (actor.speaking ? 5 : 0) + (actor.bubblePriority || 0);
      candidates.push({ actor, score });
    }
    if (!candidates.length) return;
    candidates.sort((a, b) => b.score - a.score);
    const top = candidates.slice(0, this.width < 540 ? 1 : 2);

    const fontSize = Math.max(10, Math.round(10.6 * z));
    ctx.font = `600 ${fontSize}px system-ui, sans-serif`;
    const maxW = Math.min(this.width - 28, Math.max(132, 162 * z));
    const boxes = top.map(({ actor }) => {
      const p = this.useWebGL()
        ? this.iso(actor.x, actor.y, (actor.posture === 'sit' || actor.posture === 'sofa') ? 1.68 : 1.92)
        : this.iso(actor.x, actor.y, 0);
      const words = shortStr(actor.bubbleText, 48).split(' ');
      const lines = [];
      let cur = '';
      for (const w of words) {
        const test = cur ? cur + ' ' + w : w;
        if (ctx.measureText(test).width > maxW && cur) {
          lines.push(cur); cur = w;
          if (lines.length >= 2) break;
        } else cur = test;
      }
      if (cur && lines.length < 2) lines.push(cur);
      const bw = Math.min(maxW, Math.max(...lines.map(l => ctx.measureText(l).width))) + 18 * z;
      const lh = fontSize * 1.32;
      const bh = lines.length * lh + 11 * z;
      return {
        actor, lines, lh,
        anchorX: p.x,
        x: clamp(p.x - bw * 0.5, 10, this.width - bw - 10),
        y: Math.max(10, this.useWebGL() ? (p.y - bh - 12) : (p.y - 54 * z - bh)),
        w: bw,
        h: bh,
      };
    });

    const resolved = resolveBubbleBoxes(boxes, 10, this.width - 10, 10);
    for (const b of resolved) {
      ctx.save();
      ctx.font = `600 ${fontSize}px system-ui, sans-serif`;
      drawRoundedRect(ctx, b.x, b.y, b.w, b.h, 9.5 * z);
      ctx.fillStyle = b.actor.speaking
        ? (dark ? '#143c30' : '#f0fdf7')
        : (dark ? 'rgba(15, 28, 24, 0.95)' : 'rgba(255, 255, 255, 0.97)');
      ctx.fill();
      ctx.strokeStyle = b.actor.speaking ? '#10b981' : (dark ? 'rgba(255,255,255,0.22)' : 'rgba(22,50,40,0.22)');
      ctx.lineWidth = b.actor.speaking ? 1.7 : 1.1;
      ctx.stroke();

      const tipX = clamp(b.anchorX, b.x + 11 * z, b.x + b.w - 11 * z);
      ctx.beginPath();
      ctx.moveTo(tipX - 4.5 * z, b.y + b.h);
      ctx.lineTo(tipX, b.y + b.h + 5.5 * z);
      ctx.lineTo(tipX + 4.5 * z, b.y + b.h);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = dark ? '#eef8f4' : '#142620';
      ctx.textBaseline = 'top';
      b.lines.forEach((line, i) => ctx.fillText(line, b.x + 9 * z, b.y + 5.5 * z + i * b.lh));
      ctx.restore();
    }
  }

  // Kartu hover: satu penggambar kotak (dipakai pegawai + rak server).
  drawHoverCardBox(title, sub, px, py, dark) {
    const ctx = this.ctx;
    const z = this._z;
    ctx.save();
    ctx.font = `700 11.5px system-ui, sans-serif`;
    const w1 = ctx.measureText(title).width;
    ctx.font = `500 10.5px system-ui, sans-serif`;
    const w2 = ctx.measureText(sub).width;
    const cw = Math.max(w1, w2) + 22, ch = 42;
    const cx = clamp(px - cw * 0.5, 10, this.width - cw - 10);
    const cy = clamp(py + 24 * z, 10, this.height - ch - 10);
    drawRoundedRect(ctx, cx, cy, cw, ch, 10);
    ctx.fillStyle = dark ? 'rgba(11, 22, 19, 0.96)' : 'rgba(20, 38, 32, 0.94)';
    ctx.fill();
    ctx.strokeStyle = '#34d399'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.font = `700 11.5px system-ui, sans-serif`; ctx.textBaseline = 'top';
    ctx.fillText(title, cx + 11, cy + 7);
    ctx.fillStyle = '#a7f3d0'; ctx.font = `500 10.5px system-ui, sans-serif`;
    ctx.fillText(sub, cx + 11, cy + 23);
    ctx.restore();
  }

  // Kartu Inspeksi Instan saat kursor diarahkan ke karakter di peta
  drawHoverCard(dark) {
    const hv = this.sim.hovered;
    if (!hv) return;
    // Gelombang B §3.5: hover rak server — kursor pointer + kartu info.
    if (hv.type === 'server') {
      const p = this.iso(0.58, 8.28, 0);
      this.drawHoverCardBox('Rak Server AI — klik untuk info',
        'Ruang Mesin · 3×42U · revisi ' + (this.sim.revision ?? '—'), p.x, p.y, dark);
      return;
    }
    if (hv.type !== 'member') return;
    const actor = this.sim.actors.get(hv.id);
    if (!actor) return;
    const p = this.iso(actor.x, actor.y, 0);
    const title = `${actor.fullName || actor.name} · ${actor.role} (Lv.${actor.xpLevel || 1})`;
    const sub = actor.activeTaskTitle
      ? `📋 ${shortStr(actor.activeTaskTitle, 34)}`
      : `📍 ${actor.zoneLabel || 'Siap menerima tugas'}`;
    this.drawHoverCardBox(title, sub, p.x, p.y, dark);
  }
}

let sharedSim = null;
let sharedCtrl = null;

export function getSharedOfficeSimulation() {
  if (!sharedSim) sharedSim = new OfficeSimulation();
  return sharedSim;
}

export function mountIsoOffice(canvas, s, pulse, opts = {}) {
  if (!canvas || typeof window === 'undefined') return null;
  const sim = getSharedOfficeSimulation();
  sim.syncState(s, pulse, opts.now || Date.now(), opts);
  if (!sharedCtrl) {
    sharedCtrl = new OfficeCanvasController(sim, opts.callbacks || {});
  } else if (opts.callbacks) {
    sharedCtrl.callbacks = opts.callbacks;
  }
  if (opts.camMode && sharedCtrl.camMode !== opts.camMode) {
    sharedCtrl.setCameraMode(opts.camMode);
  }
  if (opts.ambiance) sharedCtrl.setAmbiance(opts.ambiance);
  if (typeof opts.dragOrbitMode === 'boolean') sharedCtrl.toggleDragOrbit(opts.dragOrbitMode);
  sharedCtrl.attach(canvas, { dark: opts.dark === true, now: opts.now || Date.now() });
  return { sim, controller: sharedCtrl };
}

export function syncIsoOffice(s, pulse, opts = {}) {
  if (!sharedSim) return;
  sharedSim.syncState(s, pulse, opts.now || Date.now(), opts);
  if (sharedCtrl) sharedCtrl.setTheme(opts.dark === true, opts.now || Date.now());
  // Gelombang C §6.8: aria-label kanvas tiap sync; repaintOnce = 1 frame statis saat loop dijeda.
  if (sharedCtrl?.canvas) {
    const loads = pulse?.memberLoad || [];
    const open = (s.tasks || []).filter(t => t.status !== 'done').length;
    const review = (s.tasks || []).filter(t => t.status === 'review').length;
    sharedCtrl.canvas.setAttribute('aria-label', 'Kantor virtual: ' + loads.filter(m => m.tier === 'active').length + ' dari ' + loads.length + ' pegawai aktif, ' + open + ' tugas terbuka, ' + review + ' siap tinjau');
    sharedCtrl.repaintOnce();
  }
}

export function flyIsoToMeeting(done) {
  if (!sharedCtrl) { done?.(); return; }
  sharedCtrl.flyToMeeting(done);
}
export function flyIsoFromMeeting() {
  if (sharedCtrl) sharedCtrl.flyToMeeting(null, true);
}

// Burst mengetik direktur 0,5 dtk sesudah owner kirim pesan (ui.js).
// No-op bila sim belum dibuat — jangan bangun sim hanya untuk burst.
export function ownerTypeBurst() {
  if (sharedSim) sharedSim.ownerTypeBurst();
}

export function unmountIsoOffice() {
  if (sharedCtrl) sharedCtrl.detach();
}

export function controlIsoOffice(action, payload) {
  if (!sharedCtrl || !sharedSim) return;
  let out;
  if (action === 'zoomIn') sharedCtrl.setZoom(sharedCtrl.targetZoom + 0.18);
  else if (action === 'zoomOut') sharedCtrl.setZoom(sharedCtrl.targetZoom - 0.18);
  else if (action === 'rotateLeft') sharedCtrl.rotateYaw(-0.22);
  else if (action === 'rotateRight') sharedCtrl.rotateYaw(0.22);
  else if (action === 'toggleAutoOrbit') out = sharedCtrl.toggleAutoOrbit(payload);
  else if (action === 'toggleDirector') out = sharedCtrl.toggleDirector(payload);
  else if (action === 'setCalm') out = sharedCtrl.setCalm(payload);
  else if (action === 'setQuality') out = sharedCtrl.setQuality(payload);
  else if (action === 'toggleFollow') out = sharedCtrl.toggleFollow(payload);
  else if (action === 'toggleRoof') out = sharedCtrl.toggleRoof(payload);
  else if (action === 'toggleDragOrbit') out = sharedCtrl.toggleDragOrbit(payload);
  else if (action === 'setAmbiance') out = sharedCtrl.setAmbiance(payload);
  else if (action === 'setCamera') sharedCtrl.setCameraMode(payload);
  else if (action === 'fitAll') sharedCtrl.fitAll();
  else if (action === 'reset') sharedCtrl.resetCamera();
  else if (action === 'resize') sharedCtrl.resize();
  else if (action === 'focusZone') sharedCtrl.focusZone(payload);
  else if (action === 'selectMember') {
    sharedCtrl._dirOff();
    sharedSim.selectedId = payload || '';
    const a = sharedSim.actors.get(payload);
    if (a) {
      sharedSim.addRipple(a.x, a.y, '#0f766e');
      sharedCtrl.focusPoint(a.x, a.y, 1.18);
    }
  }
  // S-5: bila loop dijeda (tab hidden / prefers-reduced-motion), gambar satu
  // frame statis agar kontrol kamera tetap memberi umpan balik visual.
  sharedCtrl.repaintOnce();
  return out;
}
