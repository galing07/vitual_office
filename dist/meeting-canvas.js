// Photorealistic 2.5D Executive Boardroom Canvas Engine untuk Arena Rapat Virtual (/rapat).
// - Proyeksi 2.5D Perspektif Ruangan Eksekutif (jendela panorama skyline + awan/lampu kota, panel kayu walnut akustik,
//   layar LED 4K dengan visualizer spektrum suara hidup, lampu gantung kuningan, meja oval walnut bevel 3D,
//   laptop, cangkir kopi, mikrofon konferensi bercahaya, & karakter berartikulasi berjalan masuk + berbicara!)
// - Mode kamera ganda: '25d' (Perspektif Ruang Konferensi) & 'top' (Denah Arsitektural Atas)
// - 0 dependensi eksternal, 0 inline style (CSP-safe), responsif DPR 1:1 di Desktop & Smartphone.

import {presenceTier, shortStr, clamp, lerp, drawRoundedRect} from './ux-helpers.js';
import {personCharacterKey} from './avatars.js';


const PALETTES = [
  { shirt: '#21785d', shirtDark: '#144d3b', skin: '#f6d1b3', hair: '#271e19', accent: '#34d399', acc: 'lanyard' },
  { shirt: '#d97706', shirtDark: '#9a4f04', skin: '#efc39f', hair: '#1f2937', accent: '#fbbf24', acc: 'glasses' },
  { shirt: '#2563eb', shirtDark: '#1d4ed8', skin: '#f8d8be', hair: '#3b2416', accent: '#60a5fa', acc: 'none' },
  { shirt: '#7c3aed', shirtDark: '#5b21b6', skin: '#eab995', hair: '#171c26', accent: '#a78bfa', acc: 'headphones' },
  { shirt: '#dc2626', shirtDark: '#991b1b', skin: '#f5cfb0', hair: '#362217', accent: '#fb7185', acc: 'glasses' },
  { shirt: '#ca8a04', shirtDark: '#854d0e', skin: '#e8b690', hair: '#231c18', accent: '#fde047', acc: 'none' },
  { shirt: '#0d9488', shirtDark: '#115e59', skin: '#f6d3b6', hair: '#2d2420', accent: '#2dd4bf', acc: 'lanyard' },
];
const OWNER_PAL = { shirt: '#D97706', shirtDark: '#b45309', skin: '#f3caa8', hair: '#1d2421', accent: '#f5b301', acc: 'dashboard' };
// Palet kursi per pegawai — kunci yang sama dengan avatars.js (bukan indeks avatar).
const PERSON_PALETTES = {
  guardian: { shirt: '#2563EB', shirtDark: '#1d4ed8', skin: '#f8d8be', hair: '#3b2416', accent: '#60a5fa', acc: 'shield' },
  creator: { shirt: '#DB2777', shirtDark: '#9d174d', skin: '#f5cfb0', hair: '#171c26', accent: '#f472b6', acc: 'megaphone' },
  architect: { shirt: '#059669', shirtDark: '#047857', skin: '#f6d1b3', hair: '#271e19', accent: '#34d399', acc: 'server' },
  lead: { shirt: '#D97706', shirtDark: '#b45309', skin: '#efc39f', hair: '#1f2937', accent: '#fbbf24', acc: 'dashboard' },
};

// 8 kursi orbital presisi mengelilingi meja konferensi oval (sudut dalam radian)
// Kepala meja atas (-PI/2) untuk Pemilik/Direktur, 7 kursi lain untuk peserta tim.
export const BOARDROOM_SEAT_ANGLES = [
  -Math.PI * 0.5, // owner (kepala meja belakang)
  -Math.PI * 0.80,
  -Math.PI * 0.20,
  Math.PI * 0.96,
  Math.PI * 0.04,
  Math.PI * 0.72,
  Math.PI * 0.50,
  Math.PI * 0.28,
];


export function boardroomAmbiance(now = Date.now(), dark = false) {
  const hr = new Date(now).getHours();
  if (dark || hr >= 18 || hr < 5) {
    return {
      key: 'night',
      skyTop: '#071321',
      skyBot: '#18374a',
      wallTop: '#162421',
      wallBot: '#0f1a17',
      floorLight: '#28221c',
      floorDark: '#181410',
      sunAlpha: 0.04,
      pendantGlow: 0.42,
      nightCity: true,
    };
  }
  if (hr >= 5 && hr < 11) {
    return {
      key: 'morning',
      skyTop: '#70b8ee',
      skyBot: '#fce3b4',
      wallTop: '#f5efe5',
      wallBot: '#e5dac7',
      floorLight: '#d8bc97',
      floorDark: '#b39068',
      sunAlpha: 0.22,
      pendantGlow: 0.16,
      nightCity: false,
    };
  }
  if (hr >= 15 && hr < 18) {
    return {
      key: 'sunset',
      skyTop: '#8aa4c8',
      skyBot: '#f5b884',
      wallTop: '#f2e6da',
      wallBot: '#dfcbb8',
      floorLight: '#cca880',
      floorDark: '#9e7a56',
      sunAlpha: 0.24,
      pendantGlow: 0.28,
      nightCity: false,
    };
  }
  return {
    key: 'day',
    skyTop: '#5aaae8',
    skyBot: '#d9f0fc',
    wallTop: '#f6f3ec',
    wallBot: '#e4ded0',
    floorLight: '#d6ba95',
    floorDark: '#b2916a',
    sunAlpha: 0.18,
    pendantGlow: 0.12,
    nightCity: false,
  };
}

export class BoardroomSimulation {
  constructor() {
    this.time = 0;
    this.camera = '25d';
    this.camTilt = 1; // 1 = 2.5D perspektif, 0 = top-down denah atas
    this._brT = 0; // 3D-3: bias kemiringan dari seret sentuhan (orbit boardroom)
    this.seats = new Map();
    this.activeMeeting = null;
    this.studioName = 'Ruang Muse';
    this.spotlightId = null;
    this.hoveredId = '';
    this.selectedId = '';
    this.waves = [];
  }

  syncState(s, now = Date.now(), opts = {}) {
    this.studioName = s?.name || 'Ruang Muse';
    this.camera = opts.camera === 'top' ? 'top' : '25d';
    const activeMeetings = (s?.meetings || []).filter(mt => mt.active);
    const mt = activeMeetings.find(m => m.room === opts.roomId) || activeMeetings[0] || null;
    this.activeMeeting = mt;
    const recentSpeakers = opts.recentSpeakers || new Map();

    const activeMembers = (s?.members || []).filter(m => m.active);
    const participants = mt
      ? (mt.participants || []).map(id => activeMembers.find(m => m.id === id)).filter(Boolean)
      : activeMembers.slice(0, 7);

    const responded = new Set(mt?.responded || []);
    const turnSpeakerId = mt && mt.mode === 'round-robin' ? mt.participants?.[mt.turnIndex] : null;
    const recentRoomChats = mt
      ? (s?.messages || []).filter(m => m.room === mt.room && m.kind === 'chat' && !m.task).slice(-14)
      : [];
    const lastNonOwner = recentRoomChats.findLast(m => m.actor !== 'owner') || null;
    this.spotlightId = turnSpeakerId || lastNonOwner?.actor || (mt ? (mt.participants || []).find(id => !responded.has(id)) : null);

    const seenIds = new Set(['owner']);
    const ensureSeat = (id, slotIdx, info) => {
      seenIds.add(id);
      let seat = this.seats.get(id);
      if (!seat) {
        seat = {
          id,
          slotIdx,
          angle: BOARDROOM_SEAT_ANGLES[slotIdx % BOARDROOM_SEAT_ANGLES.length],
          arriveProgress: id === 'owner' || info.arrived ? 1 : 0.08,
          talkEnergy: 0,
          blinkSeed: (slotIdx + 1) * 1.37,
          ...info,
        };
        this.seats.set(id, seat);
      } else {
        const wasSpeaking = seat.speaking;
        Object.assign(seat, info, {
          slotIdx,
          angle: BOARDROOM_SEAT_ANGLES[slotIdx % BOARDROOM_SEAT_ANGLES.length],
        });
        if (!wasSpeaking && info.speaking) {
          this.waves.push({ seatId: id, r: 0.1, alpha: 0.9 });
          if (this.waves.length > 8) this.waves.shift();
        }
      }
    };

    ensureSeat('owner', 0, {
      isOwner: true,
      name: 'Anda',
      role: 'Pemimpin Rapat',
      palette: OWNER_PAL,
      arrived: true,
      hasSpoken: true,
      speaking: false,
      working: false,
      quote: mt ? `Memimpin: ${shortStr(mt.topic, 32)}` : 'Siap memulai rapat',
    });

    participants.slice(0, 7).forEach((m, idx) => {
      const p = presenceTier(m, now);
      const hasSpoken = responded.has(m.id);
      const isTurn = mt ? (mt.mode === 'round-robin' ? turnSpeakerId === m.id : !hasSpoken) : false;
      const lastSpeech = mt ? recentRoomChats.findLast(msg => msg.actor === m.id) : null;
      const spokeRecently = Boolean(
        (lastSpeech && (now - Date.parse(lastSpeech.at)) < 120000) ||
        (recentSpeakers.has(m.id) && (now - recentSpeakers.get(m.id)) < 90000)
      );
      const speaking = Boolean(mt && (spokeRecently || (isTurn && (p.tier === 'active' || m.statusState === 'working'))));
      const arrived = Boolean(!mt ? (p.tier === 'active' || p.tier === 'recent') : (hasSpoken || speaking || isTurn || p.tier === 'active' || p.tier === 'recent'));
      const pal = PERSON_PALETTES[personCharacterKey(m)] || PALETTES[(Number(m.avatar ?? m.color) || idx) % PALETTES.length];
      ensureSeat(m.id, idx + 1, {
        isOwner: false,
        name: m.nickname || m.name.split(/\s+/)[0],
        fullName: m.name,
        role: m.role,
        palette: pal,
        arrived,
        hasSpoken,
        isTurn,
        speaking,
        working: m.statusState === 'working',
        quote: lastSpeech ? shortStr(lastSpeech.body, 52) : (speaking ? (m.statusNote || '') : ''),
      });
    });

    for (const id of [...this.seats.keys()]) {
      if (!seenIds.has(id)) this.seats.delete(id);
    }
  }

  step(dtRaw = 0.016, reducedMotion = false) {
    const dt = Math.min(0.05, Math.max(0.001, dtRaw));
    this.time += dt;
    const targetTilt = clamp((this.camera === 'top' ? 0 : 1) + this._brT, 0, 1);
    this.camTilt = reducedMotion ? targetTilt : lerp(this.camTilt, targetTilt, 1 - Math.exp(-dt * 7.5));

    for (const seat of this.seats.values()) {
      const targetArr = seat.arrived ? 1 : 0.55;
      seat.arriveProgress = reducedMotion
        ? targetArr
        : lerp(seat.arriveProgress, targetArr, 1 - Math.exp(-dt * 2.8));
      const targetTalk = seat.speaking ? 1 : 0;
      seat.talkEnergy = reducedMotion
        ? targetTalk
        : lerp(seat.talkEnergy, targetTalk, 1 - Math.exp(-dt * 6));
    }

    if (!reducedMotion && this.activeMeeting && Math.random() < dt * 1.4) {
      const spk = [...this.seats.values()].find(x => x.speaking) || this.seats.get(this.spotlightId);
      if (spk) {
        this.waves.push({ seatId: spk.id, r: 0.12, alpha: 0.72 });
        if (this.waves.length > 8) this.waves.shift();
      }
    }
    for (const w of this.waves) {
      w.r += dt * 0.95;
      w.alpha -= dt * 0.55;
    }
    this.waves = this.waves.filter(w => w.alpha > 0.02);
  }
}

export class BoardroomCanvasController {
  constructor(sim, callbacks = {}) {
    this.sim = sim;
    this.callbacks = callbacks;
    this.canvas = null;
    this.ctx = null;
    this.rafId = 0;
    this.lastTs = 0;
    this.width = 760;
    this.height = 420;
    this.dark = false;
    this.now = Date.now();
    this._hitZones = [];
    this._listeners = [];
    this._resizeObs = null;
    // 3D-3: sentuhan boardroom — orbit (seret 1 jari = kemiringan) + pinch zoom.
    this._ptrs = new Map(); this._dragPt = null; this._pinchD = 0; this._brZ = 1;
    this._boundLoop = this.loop.bind(this);
    this._boundResize = this.resize.bind(this);
  }

  attach(canvas, { dark = false, now = Date.now() } = {}) {
    this.dark = dark;
    this.now = now;
    if (this.canvas === canvas) {
      this.resize();
      return;
    }
    this.detach();
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.resize();

    const on = (el, ev, fn, opts) => {
      el.addEventListener(ev, fn, opts);
      this._listeners.push([el, ev, fn, opts]);
    };
    on(canvas, 'pointermove', e => this.onPointerMove(e));
    on(canvas, 'pointerdown', e => this.onPointerDown(e));
    on(canvas, 'pointerup', e => this.onPointerUp(e));
    on(canvas, 'pointercancel', e => this.onPointerUp(e));
    on(canvas, 'pointerleave', () => { this.sim.hoveredId = ''; this.canvas?.classList.remove('is-pointer'); this._ptrs.clear(); this._dragPt = null; });
    on(window, 'resize', this._boundResize);
    on(window, 'orientationchange', () => setTimeout(this._boundResize, 90));
    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObs = new ResizeObserver(() => this.resize());
      this._resizeObs.observe(canvas.parentElement || canvas);
    }

    this.lastTs = performance.now();
    this.rafId = requestAnimationFrame(this._boundLoop);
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
    this.canvas = null;
    this.ctx = null;
  }

  setTheme(dark, now = Date.now()) {
    this.dark = dark;
    this.now = now;
  }

  resize() {
    if (!this.canvas) return;
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const w = Math.max(240, Math.round(rect?.width || 760));
    const h = Math.max(240, Math.round(rect?.height || 420));
    const dpr = Math.min(2.25, window.devicePixelRatio || 1);
    this.width = w;
    this.height = h;
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  coords(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  hitTest(x, y) {
    for (let i = this._hitZones.length - 1; i >= 0; i--) {
      const hz = this._hitZones[i];
      if (Math.hypot(x - hz.x, y - hz.y) <= hz.r) return hz;
    }
    return null;
  }

  onPointerMove(e) {
    const pt = this.coords(e);
    if (this._ptrs.has(e.pointerId)) {
      this._ptrs.set(e.pointerId, pt);
      if (this._ptrs.size >= 2) {
        const [a, b] = [...this._ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (!this._pinchD && d > 12) { this._pinchD = d; this._pinZ = this._brZ; return; }
        if (this._pinchD > 12 && d > 12) this._brZ = clamp(this._pinZ * (d / this._pinchD), 0.8, 1.6);
        return;
      }
      if (e.pointerType === 'touch' && this._dragPt) {
        this.sim._brT = clamp(this.sim._brT - (pt.y - this._dragPt.y) * 0.003, -0.6, 0.6);
        this._dragPt = pt;
        return;
      }
    }
    if (e.pointerType === 'touch') return;
    const hit = this.hitTest(pt.x, pt.y);
    this.sim.hoveredId = hit ? hit.id : '';
    this.canvas?.classList.toggle('is-pointer', Boolean(hit));
  }

  onPointerUp(e) {
    this._ptrs.delete(e.pointerId);
    if (this._ptrs.size < 2) { this._dragPt = null; this._pinchD = 0; }
  }

  onPointerDown(e) {
    const pt = this.coords(e);
    this._ptrs.set(e.pointerId, pt);
    if (e.pointerType === 'touch') this._dragPt = pt;
    const hit = this.hitTest(pt.x, pt.y);
    if (!hit) return;
    this.sim.selectedId = hit.id;
    if (!hit.isOwner) this.callbacks.onSelectMember?.(hit.id);
  }

  loop(ts) {
    if (!this.canvas?.isConnected) { this.detach(); return; }
    const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) * 0.001));
    this.lastTs = ts;
    if (!document.hidden) {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches || false;
      this.sim.step(dt, reduced);
      this.render();
    }
    this.rafId = requestAnimationFrame(this._boundLoop);
  }

  render() {
    const ctx = this.ctx;
    if (!ctx) return;
    const W = this.width, H = this.height;
    const tilt = this.sim.camTilt; // 1 = 2.5D perspektif, 0 = denah atas
    const dark = this.dark;
    const amb = boardroomAmbiance(this.now, dark);
    const t = this.sim.time;
    const mt = this.sim.activeMeeting;
    const compact = W < 500;
    const s = (compact
      ? clamp(Math.min(W / 540, H / 320), 0.74, 1.25)
      : clamp(Math.min(W / 720, H / 420), 0.60, 1.25)) * this._brZ;

    this._hitZones = [];
    ctx.clearRect(0, 0, W, H);

    // 1. Latar Ruang Arsitektural (Dinding Belakang + Jendela Skyline + Lantai Oak Perspektif)
    const wallH = lerp(H * 0.14, H * 0.36, tilt);
    const wallGrad = ctx.createLinearGradient(0, 0, 0, wallH);
    wallGrad.addColorStop(0, amb.wallTop);
    wallGrad.addColorStop(1, amb.wallBot);
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, W, wallH + 2);

    const floorGrad = ctx.createLinearGradient(0, wallH, 0, H);
    floorGrad.addColorStop(0, amb.floorLight);
    floorGrad.addColorStop(0.55, amb.floorDark);
    floorGrad.addColorStop(1, dark ? '#0d0b09' : '#8f6f4c');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, wallH, W, H - wallH);

    // Garis perspektif papan kayu oak lantai
    ctx.save();
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.045)' : 'rgba(64, 42, 20, 0.11)';
    ctx.lineWidth = 1;
    const vpX = W * 0.5;
    const vpY = wallH - H * 0.24 * tilt;
    for (let i = -8; i <= 8; i++) {
      const bx = W * 0.5 + i * (W * 0.11);
      ctx.beginPath();
      ctx.moveTo(lerp(bx, vpX + i * W * 0.032, tilt), wallH);
      ctx.lineTo(bx, H);
      ctx.stroke();
    }
    for (let r = 1; r <= 7; r++) {
      const f = Math.pow(r / 7, lerp(1, 1.45, tilt));
      const y = lerp(wallH, H, f);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    ctx.restore();

    // Ambient Occlusion bayangan pertemuan dinding & lantai + baseboard kayu walnut
    const aoGrad = ctx.createLinearGradient(0, wallH, 0, wallH + 26 * s);
    aoGrad.addColorStop(0, dark ? 'rgba(0,0,0,0.52)' : 'rgba(24, 18, 12, 0.24)');
    aoGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aoGrad;
    ctx.fillRect(0, wallH, W, 26 * s);
    ctx.fillStyle = dark ? '#332518' : '#6c4d30';
    ctx.fillRect(0, wallH - 5 * s, W, 6 * s);

    // Detail Dinding Belakang saat kamera 2.5D Perspektif
    if (tilt > 0.15) {
      ctx.save();
      ctx.globalAlpha = clamp((tilt - 0.15) / 0.85, 0, 1);

      // Jendela Panorama Skyline Kiri & Kanan
      const drawSkyWindow = (wx, wy, ww, wh) => {
        const sg = ctx.createLinearGradient(wx, wy, wx, wy + wh);
        sg.addColorStop(0, amb.skyTop);
        sg.addColorStop(1, amb.skyBot);
        drawRoundedRect(ctx, wx, wy, ww, wh, 5 * s);
        ctx.fillStyle = sg;
        ctx.fill();

        // Siluet gedung skyline & jendela malam berkedip lembut
        ctx.save();
        ctx.beginPath();
        drawRoundedRect(ctx, wx, wy, ww, wh, 5 * s);
        ctx.clip();
        const bldgCol = amb.nightCity ? '#0c1b29' : 'rgba(54, 88, 98, 0.34)';
        ctx.fillStyle = bldgCol;
        const bars = [0.22, 0.36, 0.28, 0.44, 0.31, 0.25];
        const bw = ww / bars.length;
        bars.forEach((bh, idx) => {
          const hPx = wh * bh;
          ctx.fillRect(wx + idx * bw + 1, wy + wh - hPx, bw - 2, hPx);
          if (amb.nightCity) {
            ctx.fillStyle = 'rgba(253, 224, 138, 0.58)';
            for (let wyi = 5; wyi < hPx - 4; wyi += 6 * s) {
              if (((idx * 7 + Math.floor(wyi)) % 3) !== 0) {
                ctx.fillRect(wx + idx * bw + 3, wy + wh - wyi, 2.2 * s, 2.2 * s);
              }
            }
            ctx.fillStyle = bldgCol;
          }
        });
        // Awan bergerak lambat
        if (!amb.nightCity) {
          const cx = wx + ((t * 5 + wx * 0.2) % (ww + 30)) - 15;
          ctx.fillStyle = 'rgba(255,255,255,0.68)';
          ctx.beginPath();
          ctx.ellipse(cx, wy + wh * 0.28, 16 * s, 5 * s, 0, 0, Math.PI * 2);
          ctx.ellipse(cx + 10 * s, wy + wh * 0.31, 11 * s, 4 * s, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        // Refleksi kaca miring
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.beginPath();
        ctx.moveTo(wx + ww * 0.14, wy);
        ctx.lineTo(wx + ww * 0.36, wy);
        ctx.lineTo(wx + ww * 0.18, wy + wh);
        ctx.lineTo(wx, wy + wh);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        ctx.strokeStyle = dark ? '#3c524b' : '#7b6854';
        ctx.lineWidth = 2;
        drawRoundedRect(ctx, wx, wy, ww, wh, 5 * s);
        ctx.stroke();
      };

      const winW = W * 0.21;
      const winH = wallH * 0.72;
      const winY = wallH * 0.13;
      drawSkyWindow(W * 0.04, winY, winW, winH);
      drawSkyWindow(W * 0.75, winY, winW, winH);

      // Panel kisi-kisi kayu walnut akustik (Acoustic Timber Slats) di kanan-kiri Layar 4K
      ctx.fillStyle = dark ? '#453120' : '#966c44';
      for (const sx of [W * 0.275, W * 0.292, W * 0.309, W * 0.686, W * 0.703, W * 0.720]) {
        ctx.fillRect(sx, winY - 4 * s, 5 * s, winH + 8 * s);
      }

      // Sorot cahaya matahari lembut dari jendela kiri ke lantai
      if (amb.sunAlpha > 0.05) {
        const ray = ctx.createLinearGradient(W * 0.05, wallH, W * 0.42, H * 0.82);
        ray.addColorStop(0, `rgba(255, 245, 210, ${amb.sunAlpha})`);
        ray.addColorStop(1, 'rgba(255, 245, 210, 0)');
        ctx.fillStyle = ray;
        ctx.beginPath();
        ctx.moveTo(W * 0.04, wallH);
        ctx.lineTo(W * 0.26, wallH);
        ctx.lineTo(W * 0.45, H * 0.85);
        ctx.lineTo(W * 0.12, H * 0.85);
        ctx.closePath();
        ctx.fill();
      }

      // Layar Presentasi 4K Executive LED di Dinding Tengah
      const scrW = W * 0.34;
      const scrH = wallH * 0.70;
      const scrX = (W - scrW) * 0.5;
      const scrY = wallH * 0.14;
      drawRoundedRect(ctx, scrX - 3, scrY - 3, scrW + 6, scrH + 6, 8 * s);
      ctx.fillStyle = '#0e1714';
      ctx.fill();
      const ledGrad = ctx.createLinearGradient(scrX, scrY, scrX + scrW, scrY + scrH);
      ledGrad.addColorStop(0, mt ? '#104435' : '#192b27');
      ledGrad.addColorStop(1, mt ? '#07221b' : '#0f1c19');
      drawRoundedRect(ctx, scrX, scrY, scrW, scrH, 6 * s);
      ctx.fillStyle = ledGrad;
      ctx.fill();
      ctx.strokeStyle = mt ? '#34d399' : 'rgba(148, 178, 168, 0.35)';
      ctx.lineWidth = mt ? 1.8 : 1.1;
      ctx.stroke();

      // Isi Layar 4K: Kicker, Topik Rapat, & Visualizer Gelombang Suara Live
      ctx.fillStyle = mt ? '#6ee7b7' : '#94b8ac';
      ctx.font = `700 ${Math.max(8, Math.round(9.2 * s))}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(mt ? `● LIVE BOARDROOM · PUTARAN #${mt.round || 1}` : 'EXECUTIVE BOARDROOM 2.5D', W * 0.5, scrY + 16 * s);

      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${Math.max(9.5, Math.round(12 * s))}px system-ui, sans-serif`;
      ctx.fillText(shortStr(mt ? mt.topic : this.sim.studioName, compact ? 22 : 34), W * 0.5, scrY + scrH * 0.48);

      // Pembicara giliran + jumlah responden (data nyata dari kursi rapat).
      if (mt) {
        const turnSeat = [...this.sim.seats.values()].find(s2 => s2.isTurn);
        const responded = [...this.sim.seats.values()].filter(s2 => s2.hasSpoken || s2.speaking).length;
        ctx.fillStyle = '#6ee7b7';
        ctx.font = `600 ${Math.max(8, Math.round(8.6 * s))}px system-ui, sans-serif`;
        ctx.fillText((turnSeat ? 'Giliran: ' + turnSeat.name : 'Menunggu giliran') + ' · ' + responded + '/' + this.sim.seats.size + ' sudah merespons', W * 0.5, scrY + scrH * 0.64);
      }

      // Spektrum Audio Visualizer hidup di bawah judul layar
      const barCount = 15;
      const barGap = 4.5 * s;
      const startBx = W * 0.5 - ((barCount - 1) * barGap) * 0.5;
      const baseBy = scrY + scrH - 12 * s;
      for (let i = 0; i < barCount; i++) {
        const amp = mt
          ? (4 + Math.abs(Math.sin(t * 4.5 + i * 0.65)) * 11) * s
          : (2.5 + Math.abs(Math.sin(t * 1.4 + i * 0.5)) * 3) * s;
        ctx.fillStyle = mt ? '#34d399' : 'rgba(148, 198, 180, 0.45)';
        drawRoundedRect(ctx, startBx + i * barGap - 1.5 * s, baseBy - amp, 3 * s, amp, 1.5 * s);
        ctx.fill();
      }

      // Lampu Gantung Arsitektural Kuningan & LED di Langit-Langit
      const pendW = W * 0.26;
      const pendY = Math.max(8, scrY - 12 * s);
      ctx.strokeStyle = dark ? '#64748b' : '#475569';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(W * 0.5 - pendW * 0.36, 0); ctx.lineTo(W * 0.5 - pendW * 0.36, pendY);
      ctx.moveTo(W * 0.5 + pendW * 0.36, 0); ctx.lineTo(W * 0.5 + pendW * 0.36, pendY);
      ctx.stroke();
      drawRoundedRect(ctx, W * 0.5 - pendW * 0.5, pendY, pendW, 5.5 * s, 3 * s);
      ctx.fillStyle = '#c49a52';
      ctx.fill();
      ctx.restore();
    }

    // 2. Geometri Meja Konferensi Oval 3D & Kursi Orbital
    const cx = W * 0.5;
    const cy = lerp(H * (compact ? 0.53 : 0.52), H * (compact ? 0.64 : 0.63), tilt);
    const tableRx = W * (compact ? 0.275 : 0.255);
    const tableRy = H * lerp(compact ? 0.23 : 0.25, compact ? 0.155 : 0.165, tilt);
    const seatOrbitX = tableRx * 1.42;
    const seatOrbitY = tableRy * lerp(compact ? 1.44 : 1.48, compact ? 1.56 : 1.62, tilt);

    // Karpet ruang konferensi zamrud berbingkai emas
    ctx.save();
    ctx.fillStyle = dark ? 'rgba(22, 84, 66, 0.36)' : 'rgba(24, 92, 72, 0.14)';
    ctx.strokeStyle = dark ? 'rgba(234, 185, 86, 0.32)' : 'rgba(184, 134, 48, 0.38)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 12 * s * tilt, tableRx * 1.68, tableRy * 1.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Pendar cahaya lampu gantung di lantai & meja
    const lightPool = ctx.createRadialGradient(cx, cy, 10, cx, cy, tableRx * 1.7);
    lightPool.addColorStop(0, `rgba(255, 240, 198, ${amb.pendantGlow})`);
    lightPool.addColorStop(1, 'rgba(255, 240, 198, 0)');
    ctx.fillStyle = lightPool;
    ctx.fillRect(0, wallH, W, H - wallH);

    // Pisahkan peserta belakang meja (sin < 0) dan depan meja (sin >= 0) untuk depth sorting akurat!
    const allSeats = [...this.sim.seats.values()].map(seat => {
      const ang = seat.angle;
      const sx = cx + Math.cos(ang) * seatOrbitX;
      const sy = cy + Math.sin(ang) * seatOrbitY;
      // Animasi datang dari pintu kaca sisi kanan saat belum duduk penuh
      const doorX = W * 0.92;
      const doorY = wallH + H * 0.14;
      const x = lerp(doorX, sx, seat.arriveProgress);
      const y = lerp(doorY, sy, seat.arriveProgress);
      return { seat, x, y, depth: y, isBack: Math.sin(ang) < 0.05 };
    });

    const backSeats = allSeats.filter(o => o.isBack).sort((a, b) => a.depth - b.depth);
    const frontSeats = allSeats.filter(o => !o.isBack).sort((a, b) => a.depth - b.depth);

    for (const item of backSeats) this.drawBoardroomSeat(item, s, tilt, dark, t, cx, cy);

    // 3. Meja Konferensi Oval Walnut Bevel 3D + Pedestal + Laptop + Mikrofon
    this.drawExecutiveTable(cx, cy, tableRx, tableRy, s, tilt, dark, t, mt, allSeats);

    // 4. Peserta Depan Meja (duduk di sisi depan meja)
    for (const item of frontSeats) this.drawBoardroomSeat(item, s, tilt, dark, t, cx, cy);

    // 5. Gelembung Ucapan Pembicara Aktif di atas panggung (maks 1-2 bersih tanpa tabrakan)
    this.drawActiveSpeechCallout(allSeats, s, dark);
  }

  drawExecutiveTable(cx, cy, rx, ry, s, tilt, dark, t, mt, allSeats) {
    const ctx = this.ctx;
    const thickness = 11 * s * tilt;

    ctx.save();
    // Bayangan ambient occlusion meja di atas karpet
    ctx.fillStyle = dark ? 'rgba(0,0,0,0.56)' : 'rgba(20, 16, 12, 0.24)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + (18 * s * tilt), rx * 1.03, ry * 1.04, 0, 0, Math.PI * 2);
    ctx.fill();

    // Kaki pedestal aluminium-walnut di bawah meja
    if (tilt > 0.2) {
      ctx.fillStyle = dark ? '#1f2926' : '#3a2c20';
      ctx.fillRect(cx - rx * 0.42, cy + ry * 0.25, rx * 0.84, 16 * s * tilt);
    }

    // Ketebalan samping kayu walnut 3D
    if (thickness > 1) {
      const edgeGrad = ctx.createLinearGradient(cx - rx, cy, cx + rx, cy);
      edgeGrad.addColorStop(0, dark ? '#3c2a1b' : '#6c492a');
      edgeGrad.addColorStop(0.5, dark ? '#63462d' : '#96693e');
      edgeGrad.addColorStop(1, dark ? '#342316' : '#593b21');
      ctx.fillStyle = edgeGrad;
      ctx.beginPath();
      ctx.ellipse(cx, cy + thickness, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Permukaan kayu walnut mengilap
    const topGrad = ctx.createRadialGradient(cx - rx * 0.25, cy - ry * 0.35, 8, cx, cy, rx * 1.15);
    if (dark) {
      topGrad.addColorStop(0, '#966c47');
      topGrad.addColorStop(0.65, '#66462b');
      topGrad.addColorStop(1, '#47301c');
    } else {
      topGrad.addColorStop(0, '#f3dcc0');
      topGrad.addColorStop(0.58, '#d5a877');
      topGrad.addColorStop(1, '#ab7c4d');
    }
    ctx.fillStyle = topGrad;
    ctx.strokeStyle = mt ? '#34d399' : (dark ? 'rgba(255,255,255,0.18)' : 'rgba(72, 46, 22, 0.38)');
    ctx.lineWidth = mt ? 2.4 : 1.4;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Garis serat kayu elips tipis & inlay marmer zamrud tengah
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 0.88, ry * 0.85, 0, 0, Math.PI * 2);
    ctx.stroke();

    const inlayGrad = ctx.createLinearGradient(cx - rx * 0.45, cy - ry * 0.3, cx + rx * 0.45, cy + ry * 0.3);
    inlayGrad.addColorStop(0, dark ? '#163c31' : '#e4f5ee');
    inlayGrad.addColorStop(1, dark ? '#0d261f' : '#c6e8da');
    ctx.fillStyle = inlayGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 0.44, ry * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();

    // Gelombang sonar suara di atas meja saat ada pembicara aktif
    for (const w of this.sim.waves) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, w.alpha);
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx * (0.18 + w.r * 0.42), ry * (0.16 + w.r * 0.38), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Speakerphone konferensi profesional di tengah meja
    ctx.fillStyle = '#182421';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 15 * s, 9 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = mt ? '#34d399' : '#64748b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 10 * s, 5.8 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = mt ? '#6ee7b7' : '#94a3b8';
    ctx.beginPath();
    ctx.arc(cx, cy, 2.4 * s, 0, Math.PI * 2);
    ctx.fill();

    // Laptop ultrabook & cangkir keramik di depan peserta yang hadir
    for (const { seat } of allSeats) {
      if (seat.arriveProgress < 0.85) continue;
      const lx = cx + Math.cos(seat.angle) * (rx * 0.72);
      const ly = cy + Math.sin(seat.angle) * (ry * 0.70);
      ctx.fillStyle = dark ? '#334155' : '#475569';
      drawRoundedRect(ctx, lx - 9 * s, ly - 5 * s, 18 * s, 10 * s, 2.5 * s);
      ctx.fill();
      ctx.fillStyle = seat.speaking ? '#34d399' : '#93c5fd';
      ctx.fillRect(lx - 7 * s, ly - 3.5 * s, 14 * s, 6 * s);

      // Cangkir kopi mini di sebelah laptop
      const mx = lx + 13 * s * (Math.cos(seat.angle) >= 0 ? -1 : 1);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(mx, ly + 1.5 * s, 3.2 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6f421f';
      ctx.beginPath();
      ctx.arc(mx, ly + 1.5 * s, 2 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawBoardroomSeat(item, s, tilt, dark, t, tableCx, tableCy) {
    const { seat, x, y } = item;
    const ctx = this.ctx;
    const pal = seat.palette;
    const bob = seat.speaking ? Math.sin(t * 7.2) * 1.8 * s : Math.sin(t * 1.9 + seat.blinkSeed) * 0.7 * s;
    const hovered = this.sim.hoveredId === seat.id;
    const isSpot = this.sim.spotlightId === seat.id;

    // 1. Sorot cahaya vertikal lembut pada pembicara aktif
    if (seat.speaking || isSpot) {
      ctx.save();
      const cone = ctx.createRadialGradient(x, y - 8 * s, 4, x, y, 42 * s);
      cone.addColorStop(0, seat.speaking ? 'rgba(52, 211, 153, 0.34)' : 'rgba(251, 191, 36, 0.22)');
      cone.addColorStop(1, 'rgba(52, 211, 153, 0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.ellipse(x, y + 6 * s, 36 * s, 18 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    // Bayangan kursi & tubuh
    ctx.fillStyle = dark ? 'rgba(0,0,0,0.44)' : 'rgba(20, 16, 12, 0.20)';
    ctx.beginPath();
    ctx.ellipse(x, y + 12 * s, 18 * s, 8 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sandaran kursi eksekutif kulit
    drawRoundedRect(ctx, x - 16 * s, y - 22 * s, 32 * s, 28 * s, 9 * s);
    ctx.fillStyle = seat.isOwner ? '#144d3b' : (dark ? '#253530' : '#3a4a44');
    ctx.fill();
    ctx.strokeStyle = hovered || seat.speaking ? '#34d399' : 'rgba(255,255,255,0.16)';
    ctx.lineWidth = hovered || seat.speaking ? 2 : 1;
    ctx.stroke();

    // Bahu & tubuh (blazer / kemeja rapi bergradasi)
    const bodyGrad = ctx.createLinearGradient(x - 13 * s, y - 16 * s, x + 13 * s, y + 10 * s);
    bodyGrad.addColorStop(0, pal.shirt);
    bodyGrad.addColorStop(1, pal.shirtDark);
    drawRoundedRect(ctx, x - 13.5 * s, y - 13 * s + bob, 27 * s, 21 * s, 9 * s);
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    // Kerah kemeja putih & dasi / lanyard
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(x - 4.5 * s, y - 12 * s + bob);
    ctx.lineTo(x + 4.5 * s, y - 12 * s + bob);
    ctx.lineTo(x, y - 5 * s + bob);
    ctx.closePath();
    ctx.fill();
    if (pal.acc === 'tie') {
      ctx.fillStyle = '#f5b942';
      ctx.beginPath();
      ctx.moveTo(x - 1.8 * s, y - 9 * s + bob);
      ctx.lineTo(x + 1.8 * s, y - 9 * s + bob);
      ctx.lineTo(x, y + 2 * s + bob);
      ctx.closePath();
      ctx.fill();
    }

    // Gestur tangan bergerak saat berbicara
    const gestureLift = seat.talkEnergy * (3.5 + Math.sin(t * 9 + seat.blinkSeed) * 2.5) * s;
    const toTableX = Math.sign(tableCx - x) * 3 * s;
    ctx.fillStyle = pal.skin;
    ctx.beginPath();
    ctx.arc(x - 11 * s + toTableX * 0.4, y - 1 * s - gestureLift + bob, 3.6 * s, 0, Math.PI * 2);
    ctx.arc(x + 11 * s + toTableX * 0.4, y - 1 * s - gestureLift * 0.7 + bob, 3.6 * s, 0, Math.PI * 2);
    ctx.fill();

    // Kepala & rambut bergradasi (angguk halus saat bicara)
    const hy = y - 24 * s + bob + (seat.talkEnergy > 0.25 ? Math.sin(t * 1.4) * 1.2 * s : 0);
    ctx.fillStyle = pal.skin;
    ctx.beginPath();
    ctx.arc(x, hy, 10.5 * s, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = pal.hair;
    ctx.beginPath();
    ctx.arc(x, hy - 2.2 * s, 10.8 * s, Math.PI * 1.05, Math.PI * 1.95);
    ctx.closePath();
    ctx.fill();

    // Mata berkedip + catchlight + mulut berbicara hidup
    const blink = ((t + seat.blinkSeed) % 4.6) > 4.46;
    ctx.fillStyle = '#1a202c';
    if (blink) {
      ctx.fillRect(x - 5.2 * s, hy - 0.5 * s, 3 * s, 1.1 * s);
      ctx.fillRect(x + 2.2 * s, hy - 0.5 * s, 3 * s, 1.1 * s);
    } else {
      ctx.beginPath();
      ctx.arc(x - 3.6 * s, hy - 0.6 * s, 1.45 * s, 0, Math.PI * 2);
      ctx.arc(x + 3.6 * s, hy - 0.6 * s, 1.45 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x - 3.2 * s, hy - 1.1 * s, 0.5 * s, 0, Math.PI * 2);
      ctx.arc(x + 4.0 * s, hy - 1.1 * s, 0.5 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    if (pal.acc === 'glasses') {
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.1 * s;
      ctx.strokeRect(x - 6.6 * s, hy - 2.6 * s, 5.2 * s, 3.8 * s);
      ctx.strokeRect(x + 1.4 * s, hy - 2.6 * s, 5.2 * s, 3.8 * s);
    }
    if (pal.acc === 'headphones') {
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 2.2 * s;
      ctx.beginPath();
      ctx.arc(x, hy - 1 * s, 11.4 * s, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
    }

    // Mulut: senyum ramah saat tenang, terbuka dinamis saat bicara
    ctx.strokeStyle = '#7c3f2c';
    ctx.fillStyle = '#7c3f2c';
    ctx.lineWidth = 1.3 * s;
    if (seat.talkEnergy > 0.25) {
      const openH = (1.5 + Math.abs(Math.sin(t * 9 + seat.blinkSeed)) * 2.4) * s;
      ctx.beginPath();
      ctx.ellipse(x, hy + 4.5 * s, 2.6 * s, openH, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(x, hy + 3.5 * s, 2.7 * s, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }

    // Pelat Nama + Status Kehadiran/Bicara
    const tagText = seat.isOwner
      ? 'Anda'
      : `${seat.name}${seat.speaking ? ' 🎙' : seat.hasSpoken ? ' ✓' : ''}`;
    ctx.font = `700 ${Math.max(10, Math.round(10.5 * s))}px system-ui, sans-serif`;
    const tw = ctx.measureText(tagText).width;
    const pw = tw + 14 * s;
    const ph = 17.5 * s;
    const py = clamp(y + 11 * s, 8, this.height - ph - 6);
    const px = clamp(x - pw * 0.5, 6, this.width - pw - 6);
    drawRoundedRect(ctx, px, py, pw, ph, 8 * s);
    ctx.fillStyle = seat.isOwner
      ? '#14655a'
      : seat.speaking
        ? '#0f766e'
        : (dark ? 'rgba(13, 25, 22, 0.90)' : 'rgba(255, 255, 255, 0.94)');
    ctx.fill();
    ctx.strokeStyle = seat.speaking ? '#5eead4' : (seat.hasSpoken ? '#34d399' : 'rgba(24,52,44,0.22)');
    ctx.lineWidth = seat.speaking ? 1.6 : 1;
    ctx.stroke();

    ctx.fillStyle = seat.isOwner || seat.speaking ? '#ffffff' : (dark ? '#eaf6f1' : '#162822');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tagText, px + pw * 0.5, py + ph * 0.52);
    ctx.restore();

    this._hitZones.push({ id: seat.id, isOwner: seat.isOwner, x, y: y - 8 * s, r: Math.max(26, 30 * s) });
  }

  drawActiveSpeechCallout(allSeats, s, dark) {
    const speaker = allSeats.find(o => o.seat.speaking && o.seat.quote)
      || allSeats.find(o => o.seat.id === this.sim.spotlightId && o.seat.quote);
    if (!speaker) return;
    const ctx = this.ctx;
    const label = `${speaker.seat.name}: “${shortStr(speaker.seat.quote, 46)}”`;
    ctx.save();
    ctx.font = `600 ${Math.max(10, Math.round(11 * s))}px system-ui, sans-serif`;
    const maxW = Math.min(this.width - 28, 320 * s);
    const tw = Math.min(maxW - 22, ctx.measureText(label).width);
    const bw = tw + 24;
    const bh = 28;
    const bx = clamp(speaker.x - bw * 0.5, 12, this.width - bw - 12);
    const by = clamp(speaker.y - 68 * s, 10, this.height - bh - 12);

    drawRoundedRect(ctx, bx, by, bw, bh, 11);
    ctx.fillStyle = dark ? 'rgba(14, 42, 34, 0.95)' : 'rgba(255, 255, 255, 0.96)';
    ctx.fill();
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = dark ? '#ecfdf5' : '#112a22';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(shortStr(label, 52), bx + 12, by + bh * 0.52, bw - 22);
    ctx.restore();
  }
}

let sharedBoardroomSim = null;
let sharedBoardroomCtrl = null;

export function mountMeetingBoardroom(canvas, s, opts = {}) {
  if (!canvas || typeof window === 'undefined') return null;
  if (!sharedBoardroomSim) sharedBoardroomSim = new BoardroomSimulation();
  sharedBoardroomSim.syncState(s, opts.now || Date.now(), opts);
  if (!sharedBoardroomCtrl) {
    sharedBoardroomCtrl = new BoardroomCanvasController(sharedBoardroomSim, opts.callbacks || {});
  } else if (opts.callbacks) {
    sharedBoardroomCtrl.callbacks = opts.callbacks;
  }
  sharedBoardroomCtrl.attach(canvas, { dark: opts.dark === true, now: opts.now || Date.now() });
  return { sim: sharedBoardroomSim, controller: sharedBoardroomCtrl };
}

export function syncMeetingBoardroom(s, opts = {}) {
  if (!sharedBoardroomSim) return;
  sharedBoardroomSim.syncState(s, opts.now || Date.now(), opts);
  if (sharedBoardroomCtrl) sharedBoardroomCtrl.setTheme(opts.dark === true, opts.now || Date.now());
}

export function unmountMeetingBoardroom() {
  if (sharedBoardroomCtrl) sharedBoardroomCtrl.detach();
}
