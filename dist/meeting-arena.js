// Arena Ruang Rapat Virtual 2.5D Interaktif (CSS 3D Perspektif + Animasi Kedatangan & Berbicara).
// 0 token AI, 0 dependensi eksternal, 100% CSP-safe (nol inline style).
import {escapeHtml, renderMarkdown} from './markdown.js';
import {renderCharacterAvatar} from './avatars.js';
import {relativeTime, presenceTier, officeAmbiance, QUICK_MEETING_PRESETS, shortStr} from './ux-helpers.js';
import {synthesizeMeetingConclusion} from './team.js';

// Templat rapat didefinisikan di ux-helpers.js (S-2); diekspor ulang di sini
// agar impor lama (termasuk tes) tetap bekerja.
export {QUICK_MEETING_PRESETS};

function latestMeetingSpeechBy(s, roomId, memberId) {
  for (let i = (s.messages || []).length - 1; i >= 0; i--) {
    const m = s.messages[i];
    if (m.room === roomId && m.actor === memberId && m.kind === 'chat' && !m.task) return m;
  }
  return null;
}

export function renderMeetingArena(s, pulse, now = Date.now(), opts = {}) {
  const cam = opts.camera === 'top' ? 'top' : '25d';
  const activeMeetings = (s.meetings || []).filter(mt => mt.active);
  const selectedMt = activeMeetings.find(mt => mt.room === opts.roomId) || activeMeetings[0] || null;
  const activeMembers = (s.members || []).filter(m => m.active);
  const amb = officeAmbiance(now);
  const recentlySpokeMap = opts.recentSpeakers || new Map();
  const recentlyArrivedSet = opts.recentArrivals || new Set();
  const memberById = id => (s.members || []).find(m => m.id === id);
  const nameOf = id => {
    if (id === 'owner') return 'Anda (Pemimpin Rapat)';
    const m = memberById(id);
    return m?.nickname || m?.name || 'Pegawai';
  };
  const roomName = id => (s.rooms || []).find(r => r.id === id)?.name || 'Studio utama';

  const camToggle = `
    <div class="arena-cam-switch" role="group" aria-label="Sudut kamera ruang rapat">
      <button type="button" class="arena-cam-btn ${cam === '25d' ? 'active' : ''}" data-op="arenaCamera" data-id="25d">🎥 2.5D Perspektif</button>
      <button type="button" class="arena-cam-btn ${cam === 'top' ? 'active' : ''}" data-op="arenaCamera" data-id="top">📐 Denah Atas</button>
    </div>`;

  // === MODE SIAP RAPAT (BELUM ADA RAPAT AKTIF) ===
  if (!selectedMt) {
    const emptySeats = activeMembers.slice(0, 7).map((m, i) => {
      const p = presenceTier(m, now);
      const isOnline = p.tier === 'active' || p.tier === 'recent';
      const isHybrid = m.runtime === 'hybrid' || m.lastClient === 'hybrid-worker';
      return `
        <button type="button" class="arena-seat pos-${i} seat-standby ${isOnline ? 'seat-ready' : ''}" data-op="employeeDesk" data-id="${escapeHtml(m.id)}">
          <div class="arena-chair-back" aria-hidden="true"></div>
          ${renderCharacterAvatar(m, { size: 'md', arriving: isOnline && recentlyArrivedSet.has(m.id), quiet: !isOnline })}
          <div class="arena-seat-plate">
            <strong>${escapeHtml(m.nickname || m.name)}</strong>
            <small>${isHybrid ? '⚡ ' : ''}${escapeHtml(p.short)}</small>
          </div>
        </button>`;
    }).join('');

    const presetCards = QUICK_MEETING_PRESETS.map(p => `
      <button type="button" class="arena-preset-card" data-op="quickMeeting" data-id="${p.id}">
        <span class="vo-mode-pill">${escapeHtml(p.badge)}</span>
        <strong>${escapeHtml(p.title)}</strong>
        <small>${escapeHtml(p.agenda)}</small>
      </button>`).join('');

    return `
      <section class="arena-shell ambiance-${amb.key}" aria-label="Ruang Rapat Virtual 2.5D">
        <header class="arena-header panel">
          <div>
            <span class="floor-kicker">ARENA KONFERENSI 2.5D · ${escapeHtml(s.name.toUpperCase())}</span>
            <h1>Ruang Rapat Virtual Interaktif</h1>
            <small class="sp-muted">Panggil seluruh tim (akun Muse &amp; Worker Hybrid) ke meja konferensi 2.5D — lihat siapa yang hadir, giliran bicara, dan ubah keputusan rapat menjadi tugas dalam 1 klik.</small>
          </div>
          <div class="actions wrap">
            ${camToggle}
            <button type="button" class="primary" data-op="startMeetingModal">+ Rapat Kustom</button>
          </div>
        </header>

        <div class="arena-stage-wrap panel">
          <div class="arena-room-backdrop">
            <div class="vo-window-sky" aria-hidden="true">
              <span class="vo-celestial"></span>
              <span class="vo-cloud c1"></span>
              <span class="vo-cloud c2"></span>
            </div>
            <div class="arena-projector idle">
              <span class="arena-proj-kicker">LAYAR PROYEKTOR RAPAT · SIAP</span>
              <h2>Meja Konferensi Siap Digunakan</h2>
              <p>Pilih templat rapat 1-klik di bawah atau buat agenda kustom untuk memanggil ${activeMembers.length} pegawai ke meja.</p>
            </div>
          </div>

          <div class="arena-canvas-wrap">
            <canvas id="meeting-arena-canvas" class="arena-canvas" aria-label="Visualisasi 2.5D Ruang Rapat Eksekutif"></canvas>
            <div class="arena-canvas-hud">
              <span class="arena-canvas-pill">${cam === 'top' ? '📐 Denah Atas' : '🎥 2.5D Boardroom Live'}</span>
              <span class="arena-canvas-pill">${pulse.activeCount ?? 0}/${activeMembers.length} siap di meja</span>
            </div>
          </div>

          <div class="arena-viewport arena-dock cam-${cam}">
            <div class="arena-floor-plane">
              <div class="arena-table-3d idle">
                <div class="arena-table-top">
                  <div class="arena-holo-core">
                    <strong>Meja Konferensi Siap</strong>
                    <small>${pulse.activeCount ?? 0}/${activeMembers.length} pegawai siap bergabung</small>
                    <button type="button" class="primary" data-op="startMeetingModal">Mulai Rapat Sekarang</button>
                  </div>
                </div>
                <div class="arena-table-edge" aria-hidden="true"></div>
              </div>
              <div class="arena-seat pos-owner seat-owner">
                ${renderCharacterAvatar(null, { owner: true, size: 'sm', label: 'Anda (Pemimpin Rapat)' })}
                <div class="arena-seat-plate"><strong>Anda</strong><small>Pemimpin</small></div>
              </div>
              ${emptySeats}
            </div>
          </div>
        </div>

        <section class="panel subpanel">
          <div class="between wrap sp-mb-sm">
            <div>
              <h2>⚡ Mulai Rapat 1-Klik (Tanpa Menulis Prompt)</h2>
              <small class="sp-muted">Otomatis memanggil seluruh anggota Studio utama dan menyusun giliran bicara.</small>
            </div>
          </div>
          <div class="arena-presets-grid">${presetCards}</div>
        </section>
      </section>`;
  }

  // === MODE RAPAT AKTIF (2.5D LIVING ARENA) ===
  const responded = selectedMt.responded || [];
  const participants = selectedMt.participants || [];
  const awaitingOwner = Boolean(selectedMt.awaitingOwnerBrief);
  const turnSpeakerId = !awaitingOwner && selectedMt.mode === 'round-robin' ? participants[selectedMt.turnIndex] : null;
  const recentRoomChats = (s.messages || [])
    .filter(m => m.room === selectedMt.room && m.kind === 'chat' && !m.task)
    .slice(-18);
  const lastSpeakerMsg = recentRoomChats.findLast(m => m.actor !== 'owner') || null;
  const spotlightId = awaitingOwner ? null : (turnSpeakerId || lastSpeakerMsg?.actor || participants.find(id => !responded.includes(id)) || null);
  const spotlightName = awaitingOwner ? 'Anda (Arahan Pembuka Pemilik)' : (spotlightId ? nameOf(spotlightId) : 'Menunggu tanggapan');
  const mtRoomName = roomName(selectedMt.room);
  const pctDone = participants.length ? Math.round((responded.length / participants.length) * 100) : 0;

  const orbitalSeats = participants.slice(0, 7).map((pid, idx) => {
    const m = memberById(pid);
    const p = presenceTier(m, now);
    const hasSpoken = responded.includes(pid);
    const isMyTurn = !awaitingOwner && (selectedMt.mode === 'round-robin' ? turnSpeakerId === pid : !hasSpoken);
    const speech = latestMeetingSpeechBy(s, selectedMt.room, pid);
    const spokeRecently = !awaitingOwner && Boolean(
      (speech && (now - Date.parse(speech.at)) < 120000) ||
      (recentlySpokeMap.has(pid) && (now - recentlySpokeMap.get(pid)) < 90000)
    );
    const isSpeakingNow = !awaitingOwner && (spokeRecently || (isMyTurn && (p.tier === 'active' || m?.statusState === 'working')));
    const isApproaching = !awaitingOwner && !hasSpoken && !isSpeakingNow && (p.tier === 'active' || m?.statusState === 'working');
    const isArriving = recentlyArrivedSet.has(pid) || (hasSpoken && spokeRecently);
    const seatStateCls = awaitingOwner
      ? 'seat-arrived'
      : isSpeakingNow
        ? 'seat-speaking'
        : hasSpoken
          ? 'seat-arrived'
          : isApproaching
            ? 'seat-approaching'
            : isMyTurn
              ? 'seat-turn'
              : 'seat-waiting';

    const bubbleText = awaitingOwner
      ? 'Siap menyimak arahan pembuka Anda…'
      : isSpeakingNow && !hasSpoken
        ? (m?.statusNote || 'Sedang menyusun masukan rapat…')
        : speech && hasSpoken
          ? '“' + shortStr(speech.body, 72) + '”'
          : isApproaching
            ? 'Hadir di ruangan · bersiap berbicara…'
            : isMyTurn
              ? 'Giliran berbicara sekarang'
              : 'Menunggu giliran di meja';

    const statusBadge = awaitingOwner
      ? '🎯 Menyimak'
      : isSpeakingNow
        ? '<span class="vo-wave" aria-hidden="true"><i></i><i></i><i></i></span> Bicara'
        : hasSpoken
          ? '✓ Hadir'
          : isApproaching
            ? '● Datang'
            : isMyTurn
              ? '● Giliran'
              : '○ Menunggu';

    return `
      <button type="button" class="arena-seat pos-${idx} ${seatStateCls}" data-op="employeeDesk" data-id="${escapeHtml(pid)}" title="${escapeHtml((m?.name || 'Pegawai') + ' — ' + bubbleText)}">
        <div class="arena-speech-float ${isSpeakingNow ? 'is-live' : ''}">
          <span>${escapeHtml(bubbleText)}</span>
        </div>
        <div class="arena-chair-back" aria-hidden="true"></div>
        ${renderCharacterAvatar(m, {
          size: 'md',
          speaking: isSpeakingNow,
          arriving: isArriving || isApproaching,
          working: m?.statusState === 'working',
          quiet: !hasSpoken && p.tier === 'quiet',
        })}
        <div class="arena-seat-plate">
          <strong>${escapeHtml(m?.nickname || m?.name || 'Pegawai')}</strong>
          <span class="arena-seat-state">${statusBadge}</span>
        </div>
      </button>`;
  }).join('');

  const roomSwitcher = activeMeetings.length > 1
    ? '<div class="vo-room-filter">' + activeMeetings.map(mt => `<button type="button" class="vo-zone-btn ${mt.room === selectedMt.room ? 'active' : ''}" data-op="arenaRoom" data-id="${escapeHtml(mt.room)}"># ${escapeHtml(roomName(mt.room))}</button>`).join('') + '</div>'
    : '';

  const workingParticipants = participants
    .map(memberById)
    .filter(m => m && m.statusState === 'working');
  const mtTypingHtml = workingParticipants.length
    ? `<div class="typing-pill" role="status" aria-live="polite"><span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span><span><strong>${escapeHtml(workingParticipants.map(m => m.nickname || m.name.split(/\s+/)[0]).slice(0, 3).join(', '))}</strong> ${escapeHtml(shortStr(workingParticipants[0]?.statusNote || 'sedang menyusun masukan rapat…', 60))}</span></div>`
    : '';

  const transcriptHtml = (recentRoomChats.length
    ? recentRoomChats.map(m => {
      const own = m.actor === 'owner';
      return `<article class="arena-msg ${own ? 'by-owner' : ''}">
        ${renderCharacterAvatar(memberById(m.actor), { owner: own, size: 'xs', speaking: !own && (now - Date.parse(m.at)) < 90000 })}
        <div class="arena-msg-body">
          <header><strong>${escapeHtml(own ? 'Anda' : nameOf(m.actor))}</strong><time>${escapeHtml(relativeTime(m.at, now))}</time></header>
          <div class="bodycopy">${renderMarkdown(m.body)}</div>
        </div>
      </article>`;
    }).join('')
    : '<p class="empty">Rapat baru dimulai. Peserta yang aktif (Muse / Worker Hybrid) akan segera masuk dan menjawab di sini.</p>') + mtTypingHtml;

  const notes = selectedMt.notes || [];
  const mtConc = synthesizeMeetingConclusion(s, selectedMt.room);
  const wbHtml = notes.length
    ? notes.map(n => `<div class="whiteboard-item"><span>• ${escapeHtml(n.text)}</span><button type="button" class="soft" data-op="noteToTask" data-id="${escapeHtml(n.text)}">→ Tugas</button></div>`).join('')
    : '<small class="sp-muted">Catat kesepakatan penting di papan tulis ini, lalu ubah menjadi tugas dalam 1 klik.</small>';

  const micTargets = participants.map(pid => {
    const m = memberById(pid);
    return m ? `<option value="${escapeHtml(pid)}">@${escapeHtml(m.nickname || m.name)} (${escapeHtml(m.role)})</option>` : '';
  }).join('');

  return `
    <section class="arena-shell is-live ambiance-${amb.key}" aria-label="Ruang Rapat Virtual 2.5D Berlangsung">
      <header class="arena-header panel">
        <div>
          <div class="line wrap">
            <span class="arena-live-pill"><span class="rt-dot" aria-hidden="true"></span> LIVE RAPAT · #${escapeHtml(mtRoomName)}</span>
            <span class="vo-mode-pill">${selectedMt.mode === 'round-robin' ? 'Mode Giliran (Panel)' : 'Mode Serentak (Standup)'} · Putaran #${selectedMt.round || 1}</span>
          </div>
          <h1 class="sp-mt-xs">${escapeHtml(selectedMt.topic)}</h1>
          ${selectedMt.agenda ? '<small class="sp-muted">' + escapeHtml(selectedMt.agenda) + '</small>' : ''}
        </div>
        <div class="actions wrap">
          ${camToggle}
          ${awaitingOwner
            ? `<button type="button" class="primary" data-op="openMeetingFloor" data-id="${escapeHtml(selectedMt.room)}">▶ Persilakan Tim Bicara</button>`
            : (s.aiEngine?.configured
              ? `<button type="button" class="primary" data-op="runAgentMeeting" data-id="${escapeHtml(selectedMt.room)}">⚡ Jawabkan Peserta</button>`
              : `<button type="button" class="primary" data-op="smartAssistMeeting" data-id="${escapeHtml(selectedMt.room)}">⚡ Jawab Cepat</button><button type="button" class="soft" data-op="wakeMuseMeeting" data-id="${escapeHtml(selectedMt.room)}">📋 Panggil Peserta di Muse</button>`)}
          <button type="button" class="soft" data-op="nextMeetingRoundModal" data-id="${escapeHtml(selectedMt.room)}">Putaran Berikut</button>
          <button type="button" class="btn" data-op="selfUpgradeAllDiscussion">💬 Upgrade Diskusi</button>
          <button type="button" class="btn danger" data-op="endMeetingModal" data-id="${escapeHtml(selectedMt.room)}">Tutup Rapat</button>
        </div>
      </header>
      ${awaitingOwner ? `<div class="owner-first-banner" role="status"><div><strong>🎤 Giliran Anda (Pemilik) Membuka Rapat — Seluruh ${participants.length} pegawai sudah duduk &amp; siap menyimak!</strong><small>Sampaikan arahan pembuka Anda di kolom mikrofon sebelah kanan (atau sebut nama langsung tanpa @) agar seluruh tim mengikuti instruksi Anda dengan presisi.</small></div><button type="button" class="primary" data-op="openMeetingFloor" data-id="${escapeHtml(selectedMt.room)}">▶ Langsung Persilakan Tim Bicara</button></div>` : ''}
      ${!awaitingOwner && selectedMt.ownerBrief ? `<div class="owner-brief-strip" role="note"><strong>🎤 Arahan Pembuka Pemilik:</strong> <span>${escapeHtml(shortStr(selectedMt.ownerBrief, 220))}</span></div>` : ''}
      ${roomSwitcher}

      <div class="arena-live-grid">
        <div class="arena-stage-wrap panel">
          <div class="arena-room-backdrop">
            <div class="vo-window-sky" aria-hidden="true">
              <span class="vo-celestial"></span>
              <span class="vo-cloud c1"></span>
              <span class="vo-cloud c2"></span>
            </div>
            <div class="arena-projector is-live">
              <div class="between wrap">
                <span class="arena-proj-kicker">LAYAR PROYEKTOR · PUTARAN #${selectedMt.round || 1}</span>
                <span class="arena-proj-stat">${responded.length}/${participants.length} hadir menjawab (${pctDone}%)</span>
              </div>
              <h2>${escapeHtml(selectedMt.topic)}</h2>
              ${selectedMt.goal ? '<small class="sp-muted">🎯 Tujuan: ' + escapeHtml(selectedMt.goal) + '</small>' : ''}
              <div class="arena-spotlight-line">
                <span class="vo-wave" aria-hidden="true"><i></i><i></i><i></i></span>
                <span>Sorotan saat ini: <strong>${escapeHtml(spotlightName)}</strong>${lastSpeakerMsg ? ' · “' + escapeHtml(shortStr(lastSpeakerMsg.body, 78)) + '”' : ''}</span>
              </div>
            </div>
          </div>

          <div class="arena-canvas-wrap">
            <canvas id="meeting-arena-canvas" class="arena-canvas" aria-label="Visualisasi 2.5D Ruang Rapat Eksekutif Berlangsung"></canvas>
            <div class="arena-canvas-hud">
              <span class="arena-canvas-pill is-live">● LIVE · Putaran #${selectedMt.round || 1}</span>
              <span class="arena-canvas-pill">${responded.length}/${participants.length} menjawab (${pctDone}%)</span>
            </div>
          </div>

          <div class="arena-viewport arena-dock cam-${cam}">
            <div class="arena-floor-plane">
              <div class="arena-table-3d active">
                <div class="arena-table-top">
                  <div class="arena-holo-core">
                    <span class="arena-radar" aria-hidden="true"></span>
                    <strong>${responded.length}/${participants.length} Menjawab</strong>
                    <small>${escapeHtml(selectedMt.mode === 'round-robin' ? 'Giliran: ' + spotlightName : 'Semua bicara paralel')}</small>
                  </div>
                </div>
                <div class="arena-table-edge" aria-hidden="true"></div>
              </div>
              <div class="arena-seat pos-owner seat-owner">
                ${renderCharacterAvatar(null, { owner: true, size: 'sm', label: 'Anda (Pemimpin Rapat)' })}
                <div class="arena-seat-plate"><strong>Anda</strong><span class="arena-seat-state">Pemimpin</span></div>
              </div>
              ${orbitalSeats}
            </div>
          </div>
        </div>

        <aside class="arena-side-col">
          ${mtConc?.summary ? `<section class="conclusion-card" aria-label="Sintesis Kesimpulan Rapat">
            <div class="conclusion-head">
              <span class="conclusion-kicker">🧠 SINTESIS KESIMPULAN RAPAT · TEMPLAT LOKAL</span>
              <button type="button" class="soft" data-op="exportMeetingMinutes" data-id="${escapeHtml(selectedMt.room)}">📄 Notulen (.md)</button>
            </div>
            <p class="conclusion-summary">${escapeHtml(mtConc.summary)}</p>
          </section>` : ''}
          <section class="panel arena-transcript-panel">
            <div class="panelhead">
              <div><h2>💬 Jalannya Rapat Langsung</h2><small>Pesan di #${escapeHtml(mtRoomName)} muncul otomatis</small></div>
              <div class="actions">
                <button type="button" class="btn" data-op="exportMeetingMinutes" data-id="${escapeHtml(selectedMt.room)}">📄 Notulen</button>
                <button type="button" class="btn" data-op="attachMeeting" data-id="${escapeHtml(selectedMt.room)}">📎 Lampirkan</button>
                <button type="button" class="textbtn" data-op="channel" data-id="${escapeHtml(selectedMt.room)}">Ruang →</button>
              </div>
            </div>
            <div class="arena-transcript-feed" id="arena-feed">${transcriptHtml}</div>
            <form id="arenaSpeak" class="arena-mic-form">
              <input type="hidden" name="room" value="${escapeHtml(selectedMt.room)}">
              <div id="arena-target-hint" class="live-target-hint" hidden></div>
              <div class="arena-mic-row">
                <select name="target" aria-label="Arahkan bicara ke">
                  <option value="">${awaitingOwner ? 'Arahan Pembuka untuk Semua Peserta' : 'Semua peserta rapat (atau ketik nama tanpa @)'}</option>
                  ${micTargets}
                </select>
                <button type="submit" class="primary">${awaitingOwner ? '🎤 Sampaikan Arahan Pembuka →' : 'Kirim Suara →'}</button>
              </div>
              <textarea name="body" rows="2" maxlength="3000" required placeholder="${awaitingOwner ? 'Tulis arahan pembuka rapat Anda di sini (semua pegawai sedang menyimak & siap mengikuti instruksi Anda)…' : 'Sampaikan arahan rapat, atau sebut nama pegawai langsung tanpa @ (mis. Raka dan Alya…)…'}"></textarea>
            </form>
          </section>

          <section class="panel subpanel">
            <div class="between wrap sp-mb-sm">
              <h2>📋 Papan Tulis Keputusan (${notes.length})</h2>
              <div class="actions wrap">
                ${notes.length ? `<button type="button" class="primary" data-op="notesToTasks" data-id="${escapeHtml(selectedMt.room)}">⚡ Semua → Tugas</button>` : ''}
                <button type="button" class="soft" data-op="addMeetingNoteModal" data-id="${escapeHtml(selectedMt.room)}">+ Catat</button>
              </div>
            </div>
            <div class="meeting-whiteboard">${wbHtml}</div>
          </section>
        </aside>
      </div>
    </section>`;
}
