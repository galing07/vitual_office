// Chime studio lembut via Web Audio API murni (0 KB berkas audio, tanpa dependensi).
// Dimatikan otomatis di lingkungan non-browser dan bisa di-mute 1 klik oleh pemilik.
const KEY = 'ruang-muse.sound';
let muted = false;
try { muted = localStorage.getItem(KEY) === '0'; } catch {}
let ctx = null;

export function isSoundMuted() { return muted; }

export function toggleSoundMute() {
  muted = !muted;
  try { localStorage.setItem(KEY, muted ? '0' : '1'); } catch {}
  if (!muted) playChime('message');
  return muted;
}

export function playChime(kind = 'message') {
  if (muted) return;
  const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (typeof AudioCtx !== 'function') return;
  try {
    ctx ??= new AudioCtx();
    if (ctx.state === 'suspended') { void ctx.resume().catch(() => {}); }
    const now = ctx.currentTime;
    const notes = kind === 'review' ? [523.25, 659.25, 783.99] : [587.33, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.085);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.085);
      gain.gain.exponentialRampToValueAtTime(0.055, now + idx * 0.085 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.085 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.085);
      osc.stop(now + idx * 0.085 + 0.3);
    });
  } catch {}
}
