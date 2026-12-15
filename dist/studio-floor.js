// Kantor Virtual Isometrik 2.5D Hidup + Panel Kerja Samping Live (0 token AI, 100% CSP-safe tanpa inline style).
// - Hero Stage: Peta Kantor Isometrik 2.5D interaktif (<canvas id="iso-office-canvas">) dengan 4 zona nyata
// - Panel Kerja Samping Live (#iso-side-panel): Obrolan langsung + Interkom, Detail Pegawai terpilih,
//   Tugas & Tinjauan 1-klik, dan Rapat Virtual + Otak Studio tanpa perlu pindah halaman
// - Daftar Bilik Cepat aksesibel (<details class="iso-roster-drawer">) di bawah peta sebagai fallback keyboard/tabel
import {escapeHtml, renderMarkdown} from './markdown.js';
import {renderCharacterAvatar} from './avatars.js';
import {relativeTime, officeAmbiance, QUICK_MEETING_PRESETS, shortStr} from './ux-helpers.js';
import {skillRank, matchExpertFramework, recommendBestAssignee, synthesizeTaskConclusion, synthesizeMeetingConclusion} from './team.js';

// officeAmbiance didefinisikan di ux-helpers.js (S-2); diekspor ulang di sini
// agar impor lama (termasuk tes) tetap bekerja.
export {officeAmbiance};


function latestMessageBy(s, memberId) {
  for (let i = (s.messages || []).length - 1; i >= 0; i--) {
    const m = s.messages[i];
    if (m.actor === memberId && m.kind === 'chat') return m;
  }
  return null;
}

const taskStatusLabel = { queued: 'Antrean', active: 'Dikerjakan', review: 'Siap Tinjau', done: 'Selesai' };

// Gelombang B §3.5: panel info Ruang Mesin (rak server). SEMUA field berlabel
// sumber; versi + waktu server dari GET /ping (opts.ping), sisanya snapshot.
// Rilis + jejak deploy = catatan deploy statis (bukan live) — dilabeli begitu.
// Tidak ada field tanpa sumber; tidak ada angka tanpa sumber.
export function renderServerPanel(s, pulse, now = Date.now(), opts = {}) {
  const ml = pulse?.memberLoad || [];
  const byTier = t => ml.filter(m => m.tier === t);
  const nameOf = id => {
    if (id === 'owner') return 'Anda';
    const m = (s.members || []).find(x => x.id === id);
    return m?.nickname || m?.name || 'Pegawai';
  };
  const hhmmss = ms => {
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? '—' : [d.getHours(), d.getMinutes(), d.getSeconds()].map(v => String(v).padStart(2, '0')).join(':');
  };
  const ping = opts.ping || null;
  const verVal = ping?.error ? 'versi tidak dapat dimuat' : (Number.isSafeInteger(ping?.version) ? String(ping.version) : '—');
  const srvTime = ping?.error ? '—' : (ping?.serverTime ? hhmmss(Date.parse(ping.serverTime)) + ' (jam server)' : '—');
  const working = (s.tasks || []).filter(t => t.status === 'active').slice(0, 5);
  const openTasks = (s.tasks || []).filter(t => t.status !== 'done');
  const reviewTasks = openTasks.filter(t => t.status === 'review');
  const files = (s.messages || []).filter(m => m.file);
  const totalBytes = files.reduce((a, m) => a + (Number(m.file.size) || 0), 0);
  const totalMB = (totalBytes / 1048576).toFixed(1);
  const row = (label, val, src) => `<div class="iso-server-row"><div><strong>${escapeHtml(label)}</strong><span>${val}</span></div><small>${escapeHtml(src)}</small></div>`;
  const tierNames = t => byTier(t).map(m => escapeHtml(m.nickname || m.name)).join(', ') || '—';
  return `<div class="iso-side-scroll">
    <div class="iso-framework-pill"><strong>🖥 Ruang Mesin — Rak Server AI — 3×42U</strong><small>Rak server = pusat infrastruktur studio — diklik untuk melihat info mesin. ${ping?.at ? 'Versi diperbarui ' + hhmmss(ping.at) + ' · ' : ''}Data snapshot sudah ada di klien; hanya /ping yang diambil baru (maks 1×/30 dtk saat panel terbuka).</small></div>
    ${row('Versi global ruang', '<b>' + escapeHtml(verVal) + '</b>', 'GET /ping publik, tanpa auth — respons hanya {version, serverTime}')}
    ${row('Waktu server', '<b>' + escapeHtml(srvTime) + '</b>', 'GET /ping (sama)')}
    ${row('Revisi snapshot', '<b>' + escapeHtml(String(s.revision ?? '—')) + '</b>', 'Snapshot live (GET /agent / SSE — revision di payload)')}
    ${row('Rilis yang sedang berjalan', '<b>v3.9 · main 8ef9655d · Edge Function v31</b>', 'Rilis tercatat (deploy 7 Des ~01:10 WIB) — dari catatan deploy, bukan dari /ping')}
    ${row('Terakhir deploy tercatat', '<b>7 Des 2026 ~01:10 WIB</b>', 'Catatan deploy repo (deploy/LAPORAN-DEPLOY-TINDAK-LANJUT.md)')}
    ${row('Pegawai aktif', '<b>' + byTier('active').length + ' aktif (&lt;10 mnt) · ' + byTier('recent').length + ' terlihat &lt;1 jam · ' + byTier('quiet').length + ' hening</b><br><small>Aktif: ' + tierNames('active') + '<br>Terlihat: ' + tierNames('recent') + '<br>Hening: ' + tierNames('quiet') + '</small>', 'Snapshot members + presenceTier (aktif &lt;10 / terlihat &lt;60 / hening ≥60 mnt)')}
    ${row('Yang sedang bekerja', working.length ? working.map(t => escapeHtml(nameOf(t.assignee)) + ' — ' + escapeHtml(shortStr(t.title, 40))).join('<br>') : '—', 'Snapshot tasks status active + members (maks 5)')}
    ${row('Pesan & tugas', '<b>' + (s.messages || []).length + ' pesan · ' + openTasks.length + ' tugas terbuka · ' + reviewTasks.length + ' siap tinjau</b>', 'Snapshot messages.length + tasks (computeStudioPulse)')}
    ${row('Ukuran data', '<b>' + files.length + ' berkas terunggah · total ' + totalMB + ' MB · ' + (s.messages || []).length + ' pesan</b>', 'Ukuran dari data snapshot saat ini (messages[].file.size dijumlah)')}
    ${row('Kesehatan koneksi', '<b>' + (opts.rtMode === 'live' ? 'Terhubung (SSE)' : 'Terhubung (polling)') + ' · revisi ' + escapeHtml(String(s.revision ?? '—')) + ' · pembaruan terakhir ' + hhmmss(opts.lastSyncAt || now) + '</b>', 'Status polling/SSE klien — data klien, bukan data server')}
    <h3 class="iso-subhead sp-mt">Jejak deploy (catatan deploy, bukan live)</h3>
    <div class="iso-list"><small>v3.9 · main 8ef9655d · Edge Function v31 — 7 Des ~01:10 WIB · tes 156/156<br>v3.8 — rilis sebelumnya, tersimpan sebagai rollback</small></div>
  </div>`;
}

export function renderLiveTicker(s, now = Date.now()) {
  const nameOf = id => {
    if (id === 'owner') return 'Anda';
    const m = (s.members || []).find(x => x.id === id);
    return m?.nickname || m?.name || 'Pegawai';
  };
  const roomName = id => (s.rooms || []).find(r => r.id === id)?.name || 'Studio';
  const evIcon = m => {
    if (m.kind !== 'event') return '💬';
    for (const [re, ic] of [['^Hasil', '✓'], ['^Rapat', '🎙'], ['Playbook', '🔁'], ['Hening', '🤫'], ['dihapus', '🗑'], ['diperbarui', '✏️'], ['terjadwal', '📅'], ['^Tugas baru', '📋']]) if (new RegExp(re, 'i').test(m.body || '')) return ic;
    return '•';
  };
  const latest = (s.messages || []).slice(-5).reverse();
  if (!latest.length) return '<div id="iso-ticker-slot" class="vo-ticker-strip"><span class="vo-ticker-label">Aktivitas terbaru</span><small class="sp-muted">Klik lantai kantor untuk berjalan, klik pegawai untuk langsung memberi arahan.</small></div>';
  const items = latest.map(m => {
    const targetOp = m.task ? 'taskDetail' : 'jumpMessage';
    const targetId = m.task || m.id;
    const isNew = !lastTickerIds.has(m.id); // Animasi masuk hanya item baru.
    return `<button type="button" class="vo-ticker-item${isNew ? ' is-new' : ''}" data-op="${targetOp}" data-id="${escapeHtml(targetId)}" data-mid="${m.id}">
      <span class="vo-ticker-icon" aria-hidden="true">${evIcon(m)}</span>
      <span class="vo-ticker-who">${escapeHtml(nameOf(m.actor))}</span>
      <span class="vo-ticker-room">#${escapeHtml(roomName(m.room))}</span>
      <span class="vo-ticker-body">${escapeHtml(shortStr(m.body, 52))}</span>
      <time>${escapeHtml(relativeTime(m.at, now))}</time>
    </button>`;
  }).join('');
  lastTickerIds = new Set(latest.map(m => m.id));
  return `<section id="iso-ticker-slot" class="vo-ticker-strip" aria-label="Aktivitas terbaru kantor">
    <span class="vo-ticker-label">Aktivitas terbaru</span>
    <div class="vo-ticker-list">${items}</div>
  </section>`;
}

let lastTickerIds = new Set();

export function renderIsoSidePanel(s, pulse, now = Date.now(), opts = {}) {
  const rooms = s.rooms || [];
  const floorRoom = opts.floorRoom && rooms.some(r => r.id === opts.floorRoom) ? opts.floorRoom : 'all';
  const selectedRoomObj = floorRoom === 'all' ? (rooms[0] || { id: 'studio', name: 'Studio utama', members: [] }) : rooms.find(r => r.id === floorRoom);
  const intercomRoomId = selectedRoomObj?.id || 'studio';
  const activeMembers = (s.members || []).filter(m => m.active);
  const memberById = id => activeMembers.find(m => m.id === id);
  const nameOf = id => id === 'owner' ? 'Anda' : (memberById(id)?.nickname || memberById(id)?.name || 'Pegawai');
  const activeMeeting = (s.meetings || []).find(mt => mt.active) || null;
  const openTasks = (s.tasks || []).filter(t => t.status !== 'done');
  const reviewTasks = openTasks.filter(t => t.status === 'review');
  const aiReady = Boolean(s.aiEngine?.configured);
  // Ronde 3D-4: baris tugas dipakai tab Pegawai (mb=true: ringkas) + tab
  // Tugas (mb=false: + penugas + "Tinjau →" + label panjang).
  const taskRow = (t, mb) => {
    const conc = t.status === 'review' ? synthesizeTaskConclusion(s, t.id) : null;
    return `
            <div class="iso-task-row ${t.status === 'review' ? 'is-review' : ''}">
              <button type="button" class="iso-task-hit" data-op="taskDetail" data-id="${escapeHtml(t.id)}">
                ${mb ? '' : `<div class="between">`}
                <span class="tag ${t.status}">${taskStatusLabel[t.status] || t.status}</span>
                ${mb ? '' : `<small>${escapeHtml(nameOf(t.assignee))}${t.pipeline ? ' · Tahap ' + (t.pipeline.stepIndex + 1) + '/' + t.pipeline.totalSteps : ''}${conc?.confidence ? ' · QA ' + conc.confidence + '/10' : ''}</small>
                </div>`}
                <strong>${escapeHtml(shortStr(t.title, mb ? 44 : 48))}</strong>
                ${conc?.summary ? `<span class="iso-conc-snippet">💡 ${mb ? '' : '<strong>Kesimpulan:</strong> '}${escapeHtml(shortStr(conc.summary, mb ? 88 : 94))}</span>` : ''}
              </button>
              <div class="actions wrap">
                ${t.status === 'review' ? `${mb ? '' : `<button type="button" class="primary" data-op="taskDetail" data-id="${escapeHtml(t.id)}">Tinjau →</button>`}<button type="button" class="${mb ? 'primary' : 'soft'}" data-op="approve" data-id="${escapeHtml(t.id)}">✓ Setujui</button>` : ''}
                ${t.status === 'queued' ? (aiReady
                  ? `<button type="button" class="soft" data-op="runAgentTask" data-id="${escapeHtml(t.id)}">⚡ ${mb ? 'Jalan' : 'Jalankan'}</button>`
                  : `<button type="button" class="soft" data-op="smartAssistTask" data-id="${escapeHtml(t.id)}">⚡ ${mb ? 'Kerjakan' : 'Kerjakan Cepat'}</button><button type="button" class="btn" data-op="wakeMuseTask" data-id="${escapeHtml(t.id)}">📋 Muse</button>`) : ''}
              </div>
            </div>`;
  };

  let tab = opts.sideTab || 'chat';
  if (!['chat', 'member', 'tasks', 'meeting', 'server'].includes(tab)) tab = 'chat';
  const selMember = memberById(opts.selectedMemberId) || activeMembers[0] || null;

  const tabsHtml = `
    <nav class="iso-side-tabs" role="tablist" aria-label="Panel kerja kantor virtual">
${[['chat', '💬 Obrolan', ''], ['member', '👤 Pegawai', ''], ['tasks', '📋 Tugas', reviewTasks.length ? ' <span class="iso-tab-badge">' + reviewTasks.length + '</span>' : ''], ['meeting', '🎙 Rapat', activeMeeting ? ' <span class="iso-tab-badge live">●</span>' : ''], ['server', '⚓ Server', '']].map(([id, label, badge]) => `<button type="button" class="iso-tab ${tab === id ? 'active' : ''}" data-op="isoTab" data-id="${id}">${label}${badge}</button>`).join('')}
    </nav>`;

  let bodyHtml = '';

  if (tab === 'server') {
    bodyHtml = renderServerPanel(s, pulse, now, opts);
  } else if (tab === 'member' && selMember) {
    const ld = (pulse.memberLoad || []).find(x => x.id === selMember.id);
    const rank = skillRank(selMember.xp || 0);
    const fw = matchExpertFramework(selMember);
    const mTasks = openTasks.filter(t => t.assignee === selMember.id);
    const inMt = Boolean(activeMeeting && (activeMeeting.participants || []).includes(selMember.id));
    const locLabel = inMt
      ? '🎙 Di Ruang Rapat Kaca'
      : (ld?.tier === 'quiet' && !mTasks.length ? '☕ Istirahat · di Lounge' : '💻 Di Meja Kerja');
    const depthShort = { sharp: 'Tajam 80/20', deep: 'Pakar Kritis', boardroom: 'Dewan Direksi', architect: 'Arsitek First-Principles', unlimited: 'Tanpa Batas (Polymath)' }[selMember.cognitiveDepth || 'deep'] || 'Pakar Kritis';
    const skills = (selMember.skills || []).slice().sort((a, b) => (b.level || 1) - (a.level || 1)).slice(0, 6);
    const wakeBtn = aiReady
      ? `<button type="button" class="soft" data-op="runAgentMember" data-id="${escapeHtml(selMember.id)}">⚡ Bangunkan</button>`
      : `<button type="button" class="soft" data-op="smartAssistMember" data-id="${escapeHtml(selMember.id)}">⚡ Kerjakan Cepat</button><button type="button" class="btn" data-op="wakeMuseMember" data-id="${escapeHtml(selMember.id)}">📋 Muse</button>`;
    // F-1: tombol Ingatkan (tier Hening) = nudge via pesan owner biasa (op nudgeMember).
    const nudgeIds = new Set(opts.nudgeSending || []);
    const nudgeSendingNow = nudgeIds.has(selMember.id);
    const nudgeBtn = ld?.tier === 'quiet'
      ? `<button type="button" class="btn" data-op="nudgeMember" data-id="${escapeHtml(selMember.id)}"${nudgeSendingNow ? ' disabled' : ''}>${nudgeSendingNow ? 'Mengirim…' : 'Ingatkan'}</button>`
      : '';
    const memberPicker = activeMembers.map(m =>
      `<button type="button" class="iso-mini-chip ${m.id === selMember.id ? 'active' : ''}" data-op="isoSelectMember" data-id="${escapeHtml(m.id)}"><span class="presence-dot ${(pulse.memberLoad || []).find(x => x.id === m.id)?.tier || 'quiet'}"></span>${escapeHtml(m.nickname || m.name)}</button>`
    ).join('');

    bodyHtml = `
      <div class="iso-side-scroll">
        <div class="iso-chip-strip" aria-label="Pilih pegawai di peta">${memberPicker}</div>
        <div class="iso-member-hero">
          ${renderCharacterAvatar(selMember, { size: 'md', working: ld?.tier === 'active', quiet: ld?.tier === 'quiet' })}
          <div class="iso-member-meta">
            <strong>${escapeHtml(selMember.name)}</strong>
            <small>${escapeHtml(selMember.role)} · Lv.${rank.level} ${escapeHtml(rank.title)} (${rank.xp} XP · ${(selMember.skills || []).length} skill)</small>
            <div class="iso-loc-row">
              <span class="iso-loc-pill">${locLabel}</span>
              <span class="iso-loc-pill">${escapeHtml(ld?.presenceLabel || 'Menunggu')}</span>
            </div>
          </div>
        </div>
        <div class="iso-framework-pill"><strong>🎓 ${escapeHtml(fw.title)}</strong><small>Pola Pikir: ${escapeHtml(depthShort)} · Self-QA ≥ 8/10</small></div>
        ${selMember.statusNote ? '<p class="tip sp-mt-xs"><strong>Status:</strong> ' + escapeHtml(selMember.statusNote) + '</p>' : ''}
        ${(() => {
          const lastMsg = (s.messages || []).filter(mm => mm.actor === selMember.id).at(-1);
          const activeTask = mTasks.find(t => t.status === 'active') || mTasks[0];
          const hhmm = v => new Date(v).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
          return '<div class="iso-monitor-detail" aria-label="Detail monitor pegawai">'
            + '<div><strong>Tugas:</strong> ' + escapeHtml(activeTask ? String(activeTask.title || '').slice(0, 28) : 'Siap menerima arahan') + '</div>'
            + '<div><strong>Pesan terakhir:</strong> ' + (lastMsg ? escapeHtml(String(lastMsg.body || '').slice(0, 60)) + ' · ' + hhmm(lastMsg.at) : '—') + '</div>'
            + (selMember.lastSeen ? '<div><strong>Terakhir aktif:</strong> ' + hhmm(selMember.lastSeen) + '</div>' : '')
            + '</div>';
        })()}
        <div class="actions wrap sp-mt-sm">
          <button type="button" class="primary" data-op="assignDesk" data-id="${escapeHtml(selMember.id)}">+ Beri Tugas</button>
          ${wakeBtn}
          ${nudgeBtn}
          <button type="button" class="btn" data-op="isoFollowMember" data-id="${escapeHtml(selMember.id)}">👁 Ikuti di 3D</button>
          <button type="button" class="soft" data-op="selfUpgradeMemberDeep" data-id="${escapeHtml(selMember.id)}">🚀 Deep Upgrade (+5)</button>
          <button type="button" class="btn" data-op="selfUpgradeMember" data-id="${escapeHtml(selMember.id)}">🧠 Upgrade Skill</button>
          <button type="button" class="textbtn" data-op="employeeDesk" data-id="${escapeHtml(selMember.id)}">Profil &amp; Skill →</button>
        </div>
        <form id="isoMemberChat" class="iso-quick-form sp-mt-sm" aria-label="Kirim arahan langsung ke ${escapeHtml(selMember.name)}">
          <input type="hidden" name="room" value="${escapeHtml(intercomRoomId)}">
          <input type="hidden" name="target" value="${escapeHtml(selMember.id)}">
          <input name="body" maxlength="3000" required placeholder="Sapa atau beri arahan langsung ke @${escapeHtml(selMember.nickname || selMember.name)}…">
          <button type="submit" class="primary">Kirim</button>
        </form>
        ${skills.length ? '<div class="iso-skill-row sp-mt-sm">' + skills.map(sk => '<span class="tag">' + escapeHtml(sk.name) + ' · Lv.' + (sk.level || 1) + '</span>').join('') + '</div>' : ''}
        <h3 class="iso-subhead sp-mt">Tugas ${escapeHtml(selMember.nickname || selMember.name)} (${mTasks.length})</h3>
        <div class="iso-list">
          ${mTasks.length ? mTasks.slice(0, 6).map(t => taskRow(t, true)).join('') : '<p class="empty">Belum ada tugas terbuka. Klik <strong>+ Beri Tugas</strong> di atas.</p>'}
        </div>
      </div>`;
  } else if (tab === 'tasks') {
    const sorted = openTasks.slice().sort((a, b) => {
      const rankOrd = { review: 0, active: 1, queued: 2 };
      return (rankOrd[a.status] ?? 3) - (rankOrd[b.status] ?? 3);
    });
    bodyHtml = `
      <div class="iso-side-scroll">
        <div class="actions wrap sp-mb-sm">
          <button type="button" class="primary" data-op="newTask">+ Tugas</button>
          <button type="button" class="soft" data-op="orchestrateModal">🧠 Pecah Tim</button>
          <button type="button" class="btn" data-op="autoPlaybookModal">✨ Playbook</button>
          <button type="button" class="textbtn" data-op="board">Papan →</button>
        </div>
        ${reviewTasks.length ? `<div class="diag-box ok sp-mb-sm"><strong>${reviewTasks.length} berkas menunggu tinjauan di Meja Direktur</strong><small class="sp-block">Klik untuk membuka Review Studio layar belah.</small></div>` : ''}
        <div class="iso-list">
          ${sorted.length ? sorted.slice(0, 10).map(t => taskRow(t, false)).join('') : '<p class="empty">Semua pekerjaan tuntas! Klik <strong>+ Tugas Baru</strong> atau jalankan <strong>Auto-Playbook</strong>.</p>'}
        </div>
      </div>`;
  } else if (tab === 'meeting') {
    const docs = (s.knowledge || []).slice(0, 4);
    if (activeMeeting) {
      const responded = activeMeeting.responded || [];
      const participants = activeMeeting.participants || [];
      const mtRoom = rooms.find(r => r.id === activeMeeting.room)?.name || 'Studio';
      const seatsMini = participants.map(pid => {
        const done = responded.includes(pid);
        return `<button type="button" class="iso-mini-chip ${done ? 'done' : 'waiting'}" data-op="isoSelectMember" data-id="${escapeHtml(pid)}">${done ? '✓' : '●'} ${escapeHtml(nameOf(pid))}</button>`;
      }).join('');
      const mtConc = synthesizeMeetingConclusion(s, activeMeeting.room);
      const awaitingOwn = Boolean(activeMeeting.awaitingOwnerBrief);
      bodyHtml = `
        <div class="iso-side-scroll">
          <div class="diag-box ok">
            <strong>${awaitingOwn ? '🎤 Menunggu Arahan Pembuka Pemilik' : '● Rapat Berlangsung'} · #${escapeHtml(mtRoom)}</strong>
            <p class="sp-mt-xs"><strong>${escapeHtml(activeMeeting.topic)}</strong></p>
            <small class="sp-block">${awaitingOwn ? 'Seluruh ' + participants.length + ' peserta sudah duduk menyimak. Kirim arahan pembuka di tab Obrolan / Arena Rapat!' : 'Putaran #' + (activeMeeting.round || 1) + ' · ' + responded.length + '/' + participants.length + ' menjawab · ' + (activeMeeting.mode === 'round-robin' ? 'Mode Giliran' : 'Mode Serentak')}</small>
          </div>
          ${activeMeeting.ownerBrief ? `<div class="iso-framework-pill"><strong>🎤 Arahan Anda:</strong><small>${escapeHtml(shortStr(activeMeeting.ownerBrief, 120))}</small></div>` : ''}
          ${mtConc?.summary ? `<div class="iso-framework-card"><strong>🧠 Sintesis Kesimpulan Sementara (Templat Lokal)</strong><p>${escapeHtml(shortStr(mtConc.summary, 210))}</p></div>` : ''}
          <div class="iso-chip-strip sp-mt-sm">${seatsMini}</div>
          <div class="actions wrap sp-mt-sm">
            ${awaitingOwn
              ? `<button type="button" class="primary" data-op="openMeetingFloor" data-id="${escapeHtml(activeMeeting.room)}">▶ Persilakan Tim Bicara</button>`
              : (aiReady
                ? `<button type="button" class="primary" data-op="runAgentMeeting" data-id="${escapeHtml(activeMeeting.room)}">⚡ Jawabkan Peserta</button>`
                : `<button type="button" class="primary" data-op="smartAssistMeeting" data-id="${escapeHtml(activeMeeting.room)}">⚡ Jawab Cepat</button><button type="button" class="soft" data-op="wakeMuseMeeting" data-id="${escapeHtml(activeMeeting.room)}">📋 Tab Muse</button>`)}
            <button type="button" class="soft" data-op="meeting">Arena Penuh 2.5D →</button>
            <button type="button" class="btn" data-op="isoFollowMember" data-id="${escapeHtml(selMember.id)}">👁 Ikuti di 3D</button>
            <button type="button" class="btn" data-op="nextMeetingRoundModal" data-id="${escapeHtml(activeMeeting.room)}">Putaran Berikut</button>
            <button type="button" class="textbtn danger-text" data-op="endMeetingModal" data-id="${escapeHtml(activeMeeting.room)}">Tutup Rapat</button>
          </div>
          <h3 class="iso-subhead sp-mt">Papan Tulis Keputusan (${(activeMeeting.notes || []).length})</h3>
          <div class="iso-list">
            ${(activeMeeting.notes || []).length
              ? activeMeeting.notes.map(n => `<div class="whiteboard-item"><span>• ${escapeHtml(n.text)}</span><button type="button" class="soft" data-op="noteToTask" data-id="${escapeHtml(n.text)}">→ Tugas</button></div>`).join('')
              : '<small class="sp-muted">Belum ada catatan keputusan. Klik tombol di bawah untuk mencatat.</small>'}
          </div>
          <div class="actions wrap sp-mt-sm">
            <button type="button" class="btn" data-op="addMeetingNoteModal" data-id="${escapeHtml(activeMeeting.room)}">+ Catat Keputusan</button>
          </div>
        </div>`;
    } else {
      bodyHtml = `
        <div class="iso-side-scroll">
          <p class="sp-muted">Mulai rapat 1-klik — seluruh peserta otomatis berdiri dari meja dan <strong>berjalan masuk ke Ruang Rapat Kaca</strong> di peta!</p>
          <div class="iso-preset-stack sp-mt-sm">
            ${QUICK_MEETING_PRESETS.map(p => `
              <button type="button" class="iso-preset-btn" data-op="quickMeetingFloor" data-id="${escapeHtml(p.id)}">
                <strong>${escapeHtml(p.title)}</strong>
                <small>${escapeHtml(p.topic)} · ${p.mode === 'round-robin' ? 'Giliran' : 'Serentak'}</small>
              </button>`).join('')}
          </div>
          <div class="actions wrap sp-mt-sm">
            <button type="button" class="soft" data-op="startMeetingModal">Buat Rapat Kustom</button>
            <button type="button" class="btn" data-op="meeting">Buka Arena 2.5D →</button>
          </div>
          <div class="between sp-mt">
            <h3 class="iso-subhead">📚 Otak Studio &amp; SOP (${(s.knowledge || []).length})</h3>
            <button type="button" class="textbtn" data-op="newKnowledge">+ Tambah</button>
          </div>
          <div class="iso-list">
            ${docs.length
              ? docs.map(k => `<button type="button" class="iso-task-hit iso-sop-row" data-op="editKnowledge" data-id="${escapeHtml(k.id)}"><strong>${escapeHtml(k.title)}</strong><small>${escapeHtml(shortStr(k.body, 74))}</small></button>`).join('')
              : '<small class="sp-muted">Tambahkan SOP studio di Lounge agar otomatis dibaca seluruh tim.</small>'}
          </div>
        </div>`;
    }
  } else {
    // Tab default: Obrolan Langsung Studio + Hasil Tugas/Poster Utuh + Interkom Direktur (#floorIntercom)
    const roomMsgsAll = (s.messages || []).filter(m => floorRoom === 'all' || m.room === floorRoom);
    const tasksWithChatDeliverable = new Set(
      roomMsgsAll.filter(m => m.kind === 'chat' && m.task && m.actor !== 'owner').map(m => m.task)
    );
    const chatMsgs = roomMsgsAll
      .filter(m => m.kind === 'chat' || (m.kind === 'event' && !m.task && /^(?:🤫 Mode Hening|▶ Pembahasan diaktifkan)/u.test(m.body || '')) || (m.kind === 'event' && m.task && /^Hasil untuk ditinjau/i.test(m.body || '') && !tasksWithChatDeliverable.has(m.task)))
      .slice(-16);
    const intercomTargets = activeMembers
      .filter(m => !selectedRoomObj?.members?.length || selectedRoomObj.members.includes(m.id))
      .map(m => `<option value="${escapeHtml(m.id)}">@${escapeHtml(m.nickname || m.name)} (${escapeHtml(m.role)})</option>`)
      .join('');

    const workingMembers = activeMembers.filter(m => m.statusState === 'working');
    const typingHtml = workingMembers.length
      ? `<div class="typing-pill" role="status" aria-live="polite"><span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span><span><strong>${escapeHtml(workingMembers.map(m => m.nickname || m.name.split(/\s+/)[0]).slice(0, 3).join(', '))}</strong> ${escapeHtml(shortStr(workingMembers[0]?.statusNote || 'sedang menyusun jawaban…', 56))}</span></div>`
      : '';

    const renderFloorFile = m => {
      if (!m.file) return '';
      const f = m.file;
      if ((f.mime || '').startsWith('image/')) {
        return `<figure class="inline-media-card"><button type="button" class="inline-media-thumb" data-op="openMedia" data-id="${escapeHtml(f.id)}"><img class="auto-media-img" data-file-id="${escapeHtml(f.id)}" alt="${escapeHtml(f.name)}" loading="lazy"></button><figcaption class="inline-media-bar"><span>🖼 <strong>${escapeHtml(shortStr(f.name, 28))}</strong></span><button type="button" class="soft" data-op="openMedia" data-id="${escapeHtml(f.id)}">🔍 Review</button></figcaption></figure>`;
      }
      return `<button type="button" class="tinycard attachment" data-op="openMedia" data-id="${escapeHtml(f.id)}"><strong>📎 ${escapeHtml(f.name)}</strong><small>Pratinjau &amp; buka berkas</small></button>`;
    };

    const isQuietRoom = Boolean(selectedRoomObj?.quiet);
    const memCount = (selectedRoomObj?.memory || []).length;
    const quietFloorBanner = isQuietRoom
      ? `<div class="quiet-room-banner compact" role="status"><span>🤫 <strong>Mode Hening</strong> — pegawai berhenti membahas</span><button type="button" class="soft" data-op="toggleRoomQuiet" data-id="${escapeHtml(intercomRoomId)}">▶ Lanjutkan</button></div>`
      : '';

    bodyHtml = `
      <div class="iso-chat-pane">
        ${quietFloorBanner}
        <div id="iso-chat-feed" class="iso-chat-feed">
          ${chatMsgs.length ? chatMsgs.map(m => {
            const linkedTask = m.task ? (s.tasks || []).find(t => t.id === m.task) : null;
            const isRichDeliverable = Boolean(linkedTask || m.file || /```poster/i.test(m.body || ''));
            const msgText = isRichDeliverable ? String(m.body || '') : shortStr(m.body, 520);
            const taskBar = linkedTask
              ? `<div class="chat-task-bar">
                  <span class="tag ${linkedTask.status}">📋 ${escapeHtml(shortStr(linkedTask.title, 34))}</span>
                  <div class="actions wrap">
                    ${linkedTask.status === 'review' ? `<button type="button" class="primary" data-op="approve" data-id="${escapeHtml(linkedTask.id)}">✓ Setujui</button>` : ''}
                    <button type="button" class="soft" data-op="taskDetail" data-id="${escapeHtml(linkedTask.id)}">🔍 Tinjau</button>
                  </div>
                </div>`
              : '';
            return `
            <article class="iso-chat-msg ${m.actor === 'owner' ? 'by-owner' : ''} ${isRichDeliverable ? 'is-deliverable' : ''}">
              <div class="iso-chat-head">
                <button type="button" class="iso-chat-who" data-op="${m.actor === 'owner' ? 'isoFocusZone' : 'isoSelectMember'}" data-id="${escapeHtml(m.actor === 'owner' ? 'director' : m.actor)}">${escapeHtml(nameOf(m.actor))}</button>
                <time>${escapeHtml(relativeTime(m.at, now))}</time>
              </div>
              <div class="bodycopy">${renderMarkdown(msgText)}</div>
              ${renderFloorFile(m)}
              ${taskBar}
            </article>`;
          }).join('')
            : '<p class="empty">Belum ada obrolan di ruangan ini. Ketik arahan di bawah agar karakter langsung merespons di peta!</p>'}
          ${typingHtml}
        </div>
        <form id="floorIntercom" class="iso-intercom-form" aria-label="Interkom Cepat Direktur">
          <input type="hidden" name="room" value="${escapeHtml(intercomRoomId)}">
          <div id="floor-target-hint" class="live-target-hint" hidden></div>
          <div class="iso-intercom-row">
            <select name="target" aria-label="Tujuan interkom">
              <option value="">Semua di #${escapeHtml(selectedRoomObj?.name || 'Studio utama')}</option>
              ${intercomTargets}
            </select>
            <button type="button" class="${isQuietRoom ? 'primary' : 'btn'}" data-op="toggleRoomQuiet" data-id="${escapeHtml(intercomRoomId)}">${isQuietRoom ? '▶ Lanjutkan' : '🤫 Heningkan'}</button>
            <button type="button" class="btn" data-op="roomMemoryModal" data-id="${escapeHtml(intercomRoomId)}" title="Kelola memori & topik dihentikan di grup ini">🧠${memCount ? ' ' + memCount : ''}</button>
            <button type="button" class="textbtn" data-op="channel" data-id="${escapeHtml(intercomRoomId)}">Ruang penuh ↗</button>
          </div>
          <div class="iso-quick-form">
            <input name="body" maxlength="3000" required placeholder="Cukup ketik nama pegawai (tanpa @) atau beri arahan…">
            <button type="submit" class="primary">Kirim →</button>
          </div>
        </form>
      </div>`;
  }

  return `${tabsHtml}${bodyHtml}`;
}

export function renderStudioFloor(s, pulse, now = Date.now(), opts = {}) {
  const allDesks = pulse.memberLoad || [];
  const rooms = s.rooms || [];
  const floorRoom = opts.floorRoom && rooms.some(r => r.id === opts.floorRoom) ? opts.floorRoom : 'all';
  const office25d = opts.office25d !== false;
  const recentSpeakers = opts.recentSpeakers || new Map();
  const recentArrivals = opts.recentArrivals || new Set();
  const selectedRoomObj = floorRoom === 'all' ? (rooms[0] || { id: 'studio', name: 'Studio utama', members: [] }) : rooms.find(r => r.id === floorRoom);
  const visibleMemberSet = floorRoom === 'all' ? null : new Set(selectedRoomObj?.members || []);
  const desks = visibleMemberSet ? allDesks.filter(m => visibleMemberSet.has(m.id)) : allDesks;

  const memberById = id => (s.members || []).find(m => m.id === id);
  const nameOf = id => {
    const m = memberById(id);
    return m?.nickname || m?.name || 'Pegawai';
  };
  const amb = officeAmbiance(now);
  const activeMeeting = (s.meetings || []).find(mt => mt.active) || null;
  const inMeetingIds = new Set(activeMeeting ? activeMeeting.participants : []);
  const activePipelines = (s.tasks || []).filter(t => t.status !== 'done' && (t.pipeline || t.hops > 0));
  // J-4: pill "X/Y aktif" hanya menghitung tier Aktif <10 mnt.
  const onlineCount = pulse.activeCount ?? allDesks.filter(m => m.tier === 'active').length;

  const pipelineRibbon = activePipelines.length
    ? `<section class="vo-flow-ribbon" aria-label="Alur estafet tugas berjalan">
        <span class="vo-ticker-label">ESTAFET AKTIF</span>
        <div class="vo-flow-tracks">${activePipelines.slice(0, 2).map(t => {
          const steps = t.pipeline?.steps || [];
          const curIdx = t.pipeline?.stepIndex ?? 0;
          const chain = steps.length
            ? steps.map((st, i) => `<span class="vo-flow-node ${i < curIdx ? 'done' : i === curIdx ? 'active' : ''}">${escapeHtml(nameOf(st.assignee))}</span>`).join('<span class="vo-flow-beam" aria-hidden="true"></span>') + '<span class="vo-flow-beam" aria-hidden="true"></span><span class="vo-flow-node">Direktur</span>'
            : `<span class="vo-flow-node active">${escapeHtml(nameOf(t.assignee))}</span><span class="vo-flow-beam" aria-hidden="true"></span><span class="vo-flow-node">Direktur</span>`;
          return `<button type="button" class="vo-flow-row" data-op="taskDetail" data-id="${escapeHtml(t.id)}"><strong>${escapeHtml(shortStr(t.title, 34))}</strong><span class="vo-flow-chain">${chain}</span></button>`;
        }).join('')}</div>
      </section>`
    : '';

  const roomTabs = rooms.length > 1
    ? `<div class="vo-room-filter" role="tablist" aria-label="Filter zona grup kantor">
        <button type="button" class="vo-zone-btn ${floorRoom === 'all' ? 'active' : ''}" data-op="floorRoom" data-id="all">Seluruh Kantor (${allDesks.length})</button>
        ${rooms.map(r => `<button type="button" class="vo-zone-btn ${floorRoom === r.id ? 'active' : ''}" data-op="floorRoom" data-id="${escapeHtml(r.id)}"># ${escapeHtml(r.name)} (${(r.members || []).length})</button>`).join('')}
      </div>`
    : '';

  // Daftar Bilik Aksesibel (tertutup rapi secara default agar fokus 100% di Peta Kantor Isometrik Hidup!)
  const workstationRows = desks.map(m => {
    const fullMember = memberById(m.id);
    const inMeeting = inMeetingIds.has(m.id);
    const task = m.activeTask;
    const recentChat = latestMessageBy(s, m.id);
    const isWorking = m.tier === 'active' || task?.status === 'active';
    const isSpeaking = Boolean(
      (inMeeting && !(activeMeeting?.responded || []).includes(m.id)) ||
      (recentChat && (now - Date.parse(recentChat.at)) < 120000) ||
      (recentSpeakers.has(m.id) && (now - recentSpeakers.get(m.id)) < 90000)
    );
    const isArriving = recentArrivals.has(m.id);
    return `
      <article class="vo-workstation tier-${m.tier} ${isWorking ? 'is-working' : ''} ${isSpeaking ? 'just-spoke' : ''} ${isArriving ? 'just-arrived' : ''} ${inMeeting ? 'in-meeting' : ''}">
        <button type="button" class="vo-desk-hit" data-op="isoSelectMember" data-id="${escapeHtml(m.id)}">
          <div class="between">
            <span class="line">${renderCharacterAvatar(fullMember, { size: 'xs', speaking: isSpeaking, arriving: isArriving, working: isWorking, quiet: m.tier === 'quiet' })}<strong>${escapeHtml(m.nickname || m.name)}</strong></span>
            ${isSpeaking ? '<span class="vo-wave" aria-hidden="true"><i></i><i></i><i></i></span>' : '<span class="presence-dot ' + m.tier + '"></span>'}
          </div>
          <small>${escapeHtml(m.role)} · ${escapeHtml(inMeeting ? 'Di Ruang Rapat' : m.presenceLabel)}</small>
          <small class="sp-muted">${m.openCount} tugas terbuka${task ? ' · ' + escapeHtml(shortStr(task.title, 26)) : ''}</small>
        </button>
        <div class="vo-desk-actions" aria-label="Aksi cepat untuk ${escapeHtml(m.nickname || m.name)}">
          <button type="button" class="vo-act-btn" data-op="quickCall" data-id="${escapeHtml(m.id)}">Panggil</button>
          <button type="button" class="vo-act-btn" data-op="assignDesk" data-id="${escapeHtml(m.id)}">+ Tugas</button>
          <button type="button" class="vo-act-btn" data-op="employeeDesk" data-id="${escapeHtml(m.id)}">Meja</button>
        </div>
      </article>`;
  }).join('');

  // Strip Avatar Cepat Khusus Mobile (1 ketuk fokus karakter di peta 2.5D + buka panel pegawai!)
  const mobileRosterStrip = desks.length
    ? `<div class="iso-mobile-roster" aria-label="Pilih pegawai cepat di peta">
        ${desks.map(m => {
          const fullMember = memberById(m.id);
          const isWorking = m.tier === 'active' || m.activeTask?.status === 'active' || fullMember?.statusState === 'working';
          const isSel = opts.selectedMemberId === m.id;
          return `<button type="button" class="iso-mobile-av ${isSel ? 'active' : ''} ${isWorking ? 'is-working' : ''}" data-op="isoSelectMember" data-id="${escapeHtml(m.id)}">
            ${renderCharacterAvatar(fullMember, { size: 'xs', working: isWorking, quiet: m.tier === 'quiet' })}
            <span class="iso-mobile-av-name">${escapeHtml(m.nickname || m.name.split(/\s+/)[0])}</span>
            ${m.openCount ? '<span class="iso-mobile-av-count">' + m.openCount + '</span>' : '<span class="presence-dot ' + m.tier + '"></span>'}
          </button>`;
        }).join('')}
      </div>`
    : '';

  const camMode = opts.camMode || 'cinematic3d';
  const ambianceMode = opts.ambiance || 'auto';
  const ambIcon = { auto: '🌓 Auto', morning: '🌅 Pagi', day: '☀️ Siang', sunset: '🌇 Sore', night: '🌙 Malam' }[ambianceMode] || '🌓 Auto';
  // Tahap 5.2: label kualitas render (DPR + bayangan + partikel + jarak pandang).
  const qualityLabel = { auto: 'Otomatis', low: 'Rendah', medium: 'Sedang', high: 'Tinggi' }[opts.quality] || 'Otomatis';
  const busyCount = desks.filter(m => inMeetingIds.has(m.id) || m.openCount > 0 || m.tier === 'active').length;
  const relaxCount = Math.max(0, desks.length - busyCount);

  return `
    <section class="vo-canvas ambiance-${amb.key} panel" aria-label="Kantor Virtual 3D Interaktif Ruang Muse">
      <div class="vo-window-strip">
        <div class="vo-window-sky" aria-hidden="true">
          <span class="vo-celestial"></span>
          <span class="vo-cloud c1"></span>
          <span class="vo-cloud c2"></span>
        </div>
        <div class="vo-top-meta">
          <div>
            <span class="floor-kicker">KANTOR VIRTUAL ${office25d ? '2.5D / 3D PENTHOUSE' : '2D'} INTERAKTIF · ${escapeHtml(s.name.toUpperCase())}</span>
            <h2>${escapeHtml(amb.label)}</h2>
          </div>
          <div class="actions wrap">
            <span class="floor-pill" id="iso-online-pill">${onlineCount}/${allDesks.length} aktif</span>
            <span class="floor-pill vo-desktop-only" id="iso-activity-pill">💻 ${busyCount} kerja · ☕ ${relaxCount} santai</span>
            ${activeMeeting ? '<span class="floor-pill is-live-pill"><span class="vo-wave" aria-hidden="true"><i></i><i></i><i></i></span> RAPAT BERLANGSUNG · ' + escapeHtml(shortStr(activeMeeting.topic, 26)) + '</span>' : ''}
            <button type="button" class="primary vo-desktop-only" data-op="meeting">${activeMeeting ? '● Arena Rapat 2.5D' : 'Arena Rapat 2.5D'}</button>
            <button type="button" class="soft" data-op="newTask">+ Beri Tugas</button>
            <button type="button" class="btn vo-desktop-only" data-op="toggleFloor">Mode kartu</button>
          </div>
        </div>
      </div>

      <div class="iso-office-shell ${office25d ? 'office-25d' : ''}" data-mobile-pane="${escapeHtml(opts.mobilePane || 'both')}">
        <form id="smartDispatchForm" class="iso-smart-dispatch" aria-label="Delegasi Cerdas 1-Klik">
          <input type="hidden" name="room" value="${escapeHtml(selectedRoomObj?.id || 'studio')}">
          <span class="iso-dispatch-badge">⚡ TANGKAS</span>
          <input id="smartDispatchInput" name="goal" maxlength="240" required placeholder="Ketik target kerja singkat (mis. Analisis 3 kompetitor minggu ini) — spesialis &amp; brief dipilih otomatis…">
          <span id="smart-dispatch-hint" class="iso-dispatch-hint">${(() => {
            const rec = recommendBestAssignee(s, { room: selectedRoomObj?.id || 'studio' });
            return rec ? '🎯 ' + escapeHtml(rec.nickname) + ' · ' + escapeHtml(rec.role) : '🎯 Auto-Spesialis';
          })()}</span>
          <div class="iso-dispatch-actions">
            <button type="submit" class="primary">⚡ Delegasi →</button>
            <button type="button" class="soft" data-op="orchestrateFromBar">🧠 Pecah ke Tim</button>
          </div>
        </form>
        <div class="iso-mobile-mode-bar" role="tablist" aria-label="Mode tampilan kantor mobile">
${[['both', '📱 Gabungan'], ['map', '🗺 Peta 3D'], ['panel', '💬 Panel Kerja']].map(([id, label]) => `<button type="button" class="iso-mobile-mode-btn ${(opts.mobilePane || 'both') === id ? 'active' : ''}" data-op="isoMobilePane" data-id="${id}">${label}</button>`).join('')}
        </div>
        ${roomTabs}
        ${pipelineRibbon}

        <div class="iso-office-layout">
          <div class="iso-stage-card">
            <div class="iso-toolbar" aria-label="Navigasi ruangan & kontrol kamera 3D kantor">
              <div class="iso-hud-zones">
                ${[['', '🔍 Semua', 'isoFitAll', ''], ['director', '🏛 Direktur', 'isoFocusZone', ''], ['meeting', '🎙 Ruang Rapat', 'isoFocusZone', activeMeeting ? 'is-live' : ''], ['server', '🖥 Ruang Mesin', 'isoFocusZone', 'is-server-btn'], ['workfloor', '💻 Bilik Tim', 'isoFocusZone', ''], ['lounge', '☕ Lounge & SOP', 'isoFocusZone', '']].map(([id, label, op, cls]) => `<button type="button" class="iso-hud-btn${cls ? ' ' + cls : ''}" data-op="${op}"${id ? ` data-id="${id}"` : ''}>${label}</button>`).join('')}
              </div>
              <div class="iso-cam-bar" aria-label="Kontrol kamera 3D dan orbit peta">
                <button type="button" class="iso-cam-btn iso-immersive-only" data-op="isoDrawer" data-id="nav" title="Navigasi studio (drawer)" aria-label="Buka navigasi studio">☰</button>
                <div class="iso-cam-modes" role="group" aria-label="Sudut kamera 3D">
                  ${[['cinematic3d', '🧊 3D', 'Perspektif 3D WebGL'], ['iso', '📐 Iso', 'Sudut Isometrik 2.5D'], ['top', '🗺 Atas', 'Denah Atas'], ['meetingClose', '🎙 Rapat', 'Close-up meja rapat'], ['loungeLow', '🛋 Lounge', 'Low-angle lounge'], ['studioWide', '🔭 Wide', 'Wide sudut studio']].map(([id, label, title]) => `<button type="button" class="iso-cam-mode-btn ${camMode === id ? 'active' : ''}" data-op="isoCamMode" data-id="${id}" title="${title}">${label}</button>`).join('')}
                </div>
${[['isoToggleDragOrbit', '🔄 Putar 3D', 'Aktifkan seret 1-jari untuk memutar kamera 360°', '', opts.dragOrbit ? 'active' : ''], ['isoFollowSelected', '👁 Ikuti', 'Ikuti pergerakan pegawai terpilih di 3D', '', opts.followId ? 'active' : '' ], ['isoToggleRoof', '🏠 Atap', 'Sembunyikan atap & dinding', '', opts.hideRoof ? 'active' : '' ], ['isoCycleAmbiance', ambIcon, 'Ganti suasana pencahayaan Penthouse 3D', '', ''], ['isoAutoOrbit', '✨ Orbit', 'Mode pameran orbit 3D otomatis', 'Mode pameran orbit 3D otomatis', ''], ['isoCalmToggle', '🌿 Gerakan: ' + (opts.calm ? 'Tenang' : 'Hidup'), 'Mode Tenang: 1 frame statis', 'Gerakan: ' + (opts.calm ? 'Tenang' : 'Hidup'), ''], ['isoDirectorToggle', '🎬 Sutradara: ' + (opts.director ? 'On' : 'Off'), 'Mode Sutradara: kamera mengikuti rapat mulai, tugas selesai & pembicara', 'Mode Sutradara: ' + (opts.director ? 'Aktif' : 'Mati'), opts.director ? 'active' : '' ], ['isoQualityCycle', '🎛 Kualitas: ' + qualityLabel, 'Kualitas render: DPR + bayangan + partikel + jarak pandang (Otomatis = DPR adaptif)', 'Kualitas: ' + qualityLabel, '']].map(([op, label, title, aria, act]) => `<button type="button" class="iso-cam-btn iso-orbit-btn ${act}" data-op="${op}" title="${title}"${aria ? ` aria-label="${aria}"` : ''}>${label}</button>`).join('')}
${[['isoRotateLeft', '↶', 'Putar 3D ke kiri'], ['isoRotateRight', '↷', 'Putar 3D ke kanan'], ['isoZoomOut', '−', 'Perkecil peta'], ['isoZoomIn', '+', 'Perbesar peta'], ['isoResetCam', '⟲', 'Reset kamera 3D'], ['isoFullscreen', '⛶', 'Mode layar penuh kantor']].map(([op, label, title]) => `<button type="button" class="iso-cam-btn" data-op="${op}" title="${title}" aria-label="${title}">${label}</button>`).join('')}
                <button type="button" class="iso-cam-btn iso-immersive-only" data-op="isoDrawer" data-id="panel" title="Panel Kerja (drawer)" aria-label="Buka atau tutup Panel Kerja">🗂</button>
              </div>
            </div>

            <div class="iso-canvas-wrap">
              <canvas id="iso-office-gl" class="iso-canvas-gl" aria-hidden="true"></canvas>
              <canvas id="iso-office-canvas" class="iso-canvas ${opts.dragOrbit ? 'is-orbit-drag' : ''}" role="img" aria-label="Peta Kantor Virtual 3D Penthouse Interaktif"></canvas>
              ${opts.isoReady ? '' : '<button type="button" class="iso-canvas-placeholder" data-op="loadIsoOffice"><span>🗺️ Peta kantor virtual</span><small>Dimuat hemat sesudah interaksi pertama — ketuk untuk memuat sekarang.</small></button>'}
            </div>

            ${mobileRosterStrip}
            ${renderLiveTicker(s, now)}
          </div>

          <aside id="iso-side-panel" class="iso-side-panel" aria-label="Panel Kerja Langsung Kantor Virtual">
            ${renderIsoSidePanel(s, pulse, now, opts)}
          </aside>
        </div>

        <details class="iso-roster-drawer">
          <summary><span>AREA BILIK TIM (${desks.length} MEJA${floorRoom !== 'all' ? ' · #' + escapeHtml(selectedRoomObj?.name || '') : ''})</span><small>Daftar cepat &amp; akses keyboard</small></summary>
          ${activeMeeting ? '<div class="vo-oval-table active sp-mt-sm"><div class="vo-table-core"><strong>RAPAT BERLANGSUNG: ' + escapeHtml(activeMeeting.topic) + '</strong><small>Putaran #' + (activeMeeting.round || 1) + ' · ' + (activeMeeting.responded || []).length + '/' + (activeMeeting.participants || []).length + ' menjawab</small></div></div>' : ''}
          <div class="vo-workstation-grid sp-mt-sm">${workstationRows || '<p class="empty">Belum ada anggota di zona grup ini.</p>'}</div>
        </details>
      </div>
    </section>`;
}
