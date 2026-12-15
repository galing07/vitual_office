import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fresh, change} from '../dist/team.js';
import {renderCharacterAvatar, characterSvg} from '../dist/avatars.js';
import {renderMeetingArena, QUICK_MEETING_PRESETS} from '../dist/meeting-arena.js';
import {BoardroomSimulation, boardroomAmbiance, BOARDROOM_SEAT_ANGLES} from '../dist/meeting-canvas.js';
import {renderStudioFloor, renderIsoSidePanel} from '../dist/studio-floor.js';
import {project3D, unproject3D, CAMERA_PRESETS, zoneAt, isWalkable, computeOfficePath, resolveBubbleBoxes, OfficeSimulation, OfficeCanvasController, DESK_SLOTS, MEETING_TABLE, OFFICE_POIS} from '../dist/office-iso.js';
import {buildCamera3D, projectWorld3D, unprojectFloor3D} from '../dist/office-3d-gl.js';
import {computeStudioPulse, pageTitle, extractMentions} from '../dist/ux-helpers.js';
import {renderMarkdown} from '../dist/markdown.js';
import {renderPosterSvg, buildPosterMarkdownBlock, extractPosterSpecsFromText} from '../dist/poster-studio.js';
import worker from '../dist/server/index.js';

test('Avatar Karakter Hidup: kedipan mata, mulut berbicara, sonar, animasi datang & cache SVG', () => {
  const s = fresh(4);
  const m = s.members[1];
  assert.equal(characterSvg(1, false), characterSvg(1, false), 'Cache SVG harus deterministik');

  const speakingHtml = renderCharacterAvatar(m, {size: 'md', speaking: true, arriving: true, working: true});
  assert.match(speakingHtml, /is-speaking/);
  assert.match(speakingHtml, /is-arriving/);
  assert.match(speakingHtml, /is-working/);
  assert.match(speakingHtml, /char-sonar/);
  assert.match(speakingHtml, /char-eyes/);
  assert.match(speakingHtml, /char-mouth-talk/);
  assert.doesNotMatch(speakingHtml, /\sstyle="/i);
});

test('Arena Rapat Virtual 2.5D (/rapat): mode siap (4 templat 1-klik) & mode aktif (animasi bicara, datang, kamera 2.5D/Top, mikrofon, papan tulis)', () => {
  const now = Date.parse('2026-12-04T10:00:00+07:00');
  const s = fresh(5);
  const [nara, raka, alya] = s.members;
  nara.lastSeen = new Date(now - 60000).toISOString();
  raka.lastSeen = new Date(now - 30000).toISOString();
  const pulse0 = computeStudioPulse(s, now);

  // 1. Mode siap sebelum rapat dimulai
  const idleArena = renderMeetingArena(s, pulse0, now, {camera: '25d'});
  assert.equal(QUICK_MEETING_PRESETS.length, 4);
  assert.match(idleArena, /cam-25d/);
  assert.match(idleArena, /arena-table-3d idle/);
  assert.match(idleArena, /data-op="quickMeeting"/);
  assert.match(idleArena, /pos-owner/);
  assert.doesNotMatch(idleArena, /\sstyle="/i);

  // 2. Mode rapat aktif (Giliran / Round-Robin) + Nara menjawab + catatan papan tulis
  change(s, {type: 'startMeeting', room: 'studio', topic: 'Desain Produk 2026', agenda: 'Beri 2 prioritas', mode: 'round-robin', participants: [nara.id, raka.id, alya.id]});
  change(s, {type: 'message', room: 'studio', body: 'Saya usul kita fokus ke kecepatan onboarding dulu.'}, nara.id);
  change(s, {type: 'addMeetingNote', room: 'studio', text: 'Fokus percepatan onboarding Q1'});

  const pulse1 = computeStudioPulse(s, now);
  const liveArena = renderMeetingArena(s, pulse1, now, {
    camera: '25d',
    recentSpeakers: new Map([[nara.id, now]]),
    recentArrivals: new Set([raka.id]),
  });
  assert.match(liveArena, /LAYAR PROYEKTOR/);
  assert.match(liveArena, /Desain Produk 2026/);
  assert.match(liveArena, /arena-table-3d active/);
  assert.match(liveArena, /seat-speaking/);
  assert.match(liveArena, /char-sonar/);
  assert.match(liveArena, /id="arenaSpeak"/);
  assert.match(liveArena, /id="arena-feed"/);
  assert.match(liveArena, /data-op="noteToTask"/);
  assert.doesNotMatch(liveArena, /\sstyle="/i);

  // 3. Kamera denah atas (top-down)
  const topArena = renderMeetingArena(s, pulse1, now, {camera: 'top'});
  assert.match(topArena, /cam-top/);
});

test('Kantor Virtual 2.5D: perspektif 2.5D, pita estafet mengalir, indikator bicara, dan tombol langsung ke /rapat', () => {
  const now = Date.parse('2026-12-04T14:00:00+07:00');
  const s = fresh(4);
  const [nara, raka] = s.members;
  raka.lastSeen = new Date(now - 30000).toISOString();
  change(s, {
    type: 'playbook',
    name: 'Riset ke Konten',
    room: 'studio',
    steps: [
      {title: 'Riset', detail: 'Kumpulkan fakta', assignee: raka.id},
      {title: 'Naskah', detail: 'Susun naskah', assignee: nara.id},
    ],
  });
  change(s, {type: 'runPlaybook', id: s.playbooks[0].id, topic: 'Peluncuran V3'});
  change(s, {type: 'message', room: 'studio', body: 'Data riset sudah siap di meja saya!'}, raka.id);

  const pulse = computeStudioPulse(s, now);
  const floor = renderStudioFloor(s, pulse, now, {
    office25d: true,
    recentSpeakers: new Map([[raka.id, now]]),
    recentArrivals: new Set([raka.id]),
  });
  assert.match(floor, /KANTOR VIRTUAL 2\.5D/);
  assert.match(floor, /office-25d/);
  assert.match(floor, /vo-flow-ribbon/);
  assert.match(floor, /vo-flow-beam/);
  assert.match(floor, /just-spoke/);
  assert.match(floor, /data-op="meeting"/);
  assert.doesNotMatch(floor, /\sstyle="/i);
});

test('Rute SPA /rapat, judul halaman, aset /meeting-arena.js, dan zero inline style di semua modul UI', async () => {
  assert.equal(pageTitle('meeting'), 'Rapat Virtual · Ruang Muse');
  for (const route of ['/rapat', '/rapat/']) {
    const res = await worker.fetch(new Request('https://studio.example.com' + route), {});
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/html/);
    assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow');
  }
  const arenaJs = await worker.fetch(new Request('https://studio.example.com/meeting-arena.js'), {});
  assert.equal(arenaJs.status, 200);
  assert.ok(arenaJs.headers.get('etag'));

  const isoJs = await worker.fetch(new Request('https://studio.example.com/office-iso.js'), {});
  assert.equal(isoJs.status, 200);
  assert.ok(isoJs.headers.get('etag'));

  const mtCanvasJs = await worker.fetch(new Request('https://studio.example.com/meeting-canvas.js'), {});
  assert.equal(mtCanvasJs.status, 200);
  assert.ok(mtCanvasJs.headers.get('etag'));

  for (const rel of ['../dist/meeting-arena.js', '../dist/meeting-canvas.js', '../dist/studio-floor.js', '../dist/office-iso.js', '../dist/avatars.js', '../dist/ui.js', '../dist/markdown.js']) {
    const src = readFileSync(new URL(rel, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /\sstyle="/i, `Tidak boleh ada inline style di ${rel} (CSP strict)`);
    assert.ok(!src.includes('Pegawai AI'), `Tidak boleh ada frasa Pegawai AI di ${rel}`);
  }
});

test('Peta Kantor Isometrik 2.5D Hidup: proyeksi 2:1, pathfinding koridor, berjalan ke Ruang Rapat, kurir estafet & Panel Kerja Samping Live', () => {
  // 1. Proyeksi isometrik bolak-balik presisi — gridToIso/isoToGrid DIHAPUS
  // Tahap 3 (0 pemanggil produksi, hanya tes ini); jalur proyeksi hidup
  // (project3D/unproject3D) tercakup tes tahap-1-kamera.test.js.

  // 2. Deteksi 4 zona arsitektural, grid halangan, & A* pathfinding bebas tabrakan
  assert.equal(zoneAt(2.2, 2.0), 'director');
  assert.equal(zoneAt(11.0, 2.5), 'meeting');
  assert.equal(zoneAt(4.4, 6.5), 'workfloor');
  assert.equal(zoneAt(13.5, 8.5), 'lounge');
  assert.equal(isWalkable(MEETING_TABLE.cx, MEETING_TABLE.cy), false, 'Meja konferensi wajib jadi halangan solid');
  assert.equal(isWalkable(DESK_SLOTS[0].deskX, DESK_SLOTS[0].deskY), false, 'Meja kerja wajib jadi halangan solid');
  assert.equal(isWalkable(3.1, 4.6), true, 'Pintu Ruang Direktur wajib terbuka');
  assert.equal(isWalkable(10.2, 4.95), true, 'Pintu Ruang Rapat Kaca wajib terbuka');
  const pathToMt = computeOfficePath({x: 2.5, y: 2.6}, {x: 10.5, y: 1.45});
  assert.ok(pathToMt.length >= 2, 'Jalur A* antar-ruangan wajib melewati pintu & koridor');
  for (const wp of pathToMt) {
    assert.equal(isWalkable(wp.x, wp.y), true, `Waypoint A* (${wp.x},${wp.y}) tidak boleh menembus halangan`);
  }

  // 2b. Penata balon 2D anti-saling-timpa menjamin nol tabrakan kotak balon
  const resolved = resolveBubbleBoxes([
    {x: 100, y: 120, w: 130, h: 36},
    {x: 110, y: 125, w: 130, h: 36},
  ], 8, 860, 8);
  const [b1, b2] = resolved;
  const ovX = Math.min(b1.x + b1.w, b2.x + b2.w) - Math.max(b1.x, b2.x);
  const ovY = Math.min(b1.y + b1.h, b2.y + b2.h) - Math.max(b1.y, b2.y);
  assert.ok(ovX <= 0 || ovY <= 0, 'Dua balon ucapan tidak boleh saling bertumpuk');

  // 3. Simulasi karakter berjalan ke rapat, santai di lounge, & kurir paket estafet + review
  const now = Date.parse('2026-12-04T10:30:00+07:00');
  const s = fresh(4);
  const [nara, raka] = s.members;
  nara.lastSeen = new Date(now - 60000).toISOString();
  const sim = new OfficeSimulation();
  sim.syncState(s, computeStudioPulse(s, now), now);

  // Raka (idx=1) santai di Lounge, sementara rekan lain tetap mengisi meja kerja (kantor tidak kosong!),
  // dan rutinitas mikro otomatis menggerakkan pegawai secara alami menuju POI saat idle!
  assert.equal(zoneAt(sim.actors.get(raka.id).x, sim.actors.get(raka.id).y), 'lounge');
  assert.equal(zoneAt(sim.actors.get(nara.id).homeX, sim.actors.get(nara.id).homeY), 'workfloor');
  for (let i = 0; i < 160; i++) sim.step(0.05);
  assert.ok([...sim.actors.values()].some(a => !a.isOwner && a.roamState !== 'home'), 'Rutinitas mikro kantor harus membuat pegawai bergerak alami ke POI');

  // Beri tugas ke Raka -> paket 'brief' meluncur & Raka mulai berjalan kembali ke meja kerjanya!
  change(s, {type: 'task', room: 'studio', title: 'Analisis Q3', assignee: raka.id});
  sim.syncState(s, computeStudioPulse(s, now), now);
  assert.ok(sim.packets.some(pk => pk.kind === 'brief'), 'Penugasan baru harus meluncurkan sinyal brief di peta');
  assert.ok(sim.actors.get(raka.id).waypoints.length > 0, 'Raka harus berdiri & berjalan dari Lounge ke meja kerjanya');

  // Raka serahkan hasil ke review -> paket 'review' meluncur ke Inbox Ruang Direktur!
  const tid = s.tasks[0].id;
  change(s, {type: 'start', id: tid}, raka.id);
  change(s, {type: 'review', id: tid, note: 'Sudah tuntas'}, raka.id);
  sim.syncState(s, computeStudioPulse(s, now), now);
  assert.ok(sim.packets.some(pk => pk.kind === 'review'), 'Pengajuan review harus mengirim berkas bercahaya ke Ruang Direktur');

  // Mulai rapat -> seluruh peserta mendapat jalur berjalan masuk Ruang Rapat Kaca & bergerak saat step()
  change(s, {type: 'startMeeting', room: 'studio', topic: 'Sprint Q3', mode: 'simultaneous', participants: [nara.id, raka.id]});
  sim.syncState(s, computeStudioPulse(s, now), now);
  const beforeX = sim.actors.get(nara.id).x;
  for (let i = 0; i < 40; i++) sim.step(0.05);
  assert.notEqual(sim.actors.get(nara.id).x, beforeX, 'Karakter wajib benar-benar berjalan mendekati Ruang Rapat');

  // Klik lantai memindahkan Direktur + riak klik
  sim.moveDirectorTo(6.0, 7.5);
  assert.ok(sim.ripples.length >= 1);
  assert.ok(sim.actors.get('owner').waypoints.length >= 1);

  // 4. Panel Kerja Samping Live merender semua 4 tab tanpa inline style
  const pulse = computeStudioPulse(s, now);
  for (const sideTab of ['chat', 'member', 'tasks', 'meeting']) {
    const html = renderIsoSidePanel(s, pulse, now, {sideTab, selectedMemberId: raka.id});
    assert.ok(html.length > 100);
    assert.doesNotMatch(html, /\sstyle="/i);
  }
  const floorHtml = renderStudioFloor(s, pulse, now, {sideTab: 'chat'});
  assert.match(floorHtml, /id="iso-office-canvas"/);
  assert.match(floorHtml, /id="iso-side-panel"/);
  assert.match(floorHtml, /id="smartDispatchForm"/);
});

test('Cache-busting hash konten (?v=) di server statis mencegah Cloudflare/browser menyajikan JS/CSS basi setelah deploy', async () => {
  const rootRes = await worker.fetch(new Request('https://studio.example.com/'), {});
  assert.equal(rootRes.status, 200);
  assert.match(rootRes.headers.get('cache-control') || '', /no-store/);
  assert.equal(rootRes.headers.get('cdn-cache-control'), 'no-store');
  const html = await rootRes.text();
  assert.match(html, /\/style\.css\?v=[0-9a-f]{10}/);
  assert.match(html, /\/studio\.css\?v=[0-9a-f]{10}/);
  assert.match(html, /\/ui\.js\?v=[0-9a-f]{10}/);

  const uiMatch = html.match(/\/ui\.js\?v=([0-9a-f]{10})/);
  assert.ok(uiMatch);
  const uiRes = await worker.fetch(new Request('https://studio.example.com/ui.js?v=' + uiMatch[1]), {});
  assert.equal(uiRes.status, 200);
  assert.match(uiRes.headers.get('cache-control') || '', /immutable/);
  const uiBody = await uiRes.text();
  assert.match(uiBody, /\.\/studio-floor\.js\?v=[0-9a-f]{10}/, 'Sub-modul ES wajib memiliki hash versi ?v=');

  // Kamera smooth pan/zoom di controller kantor isometrik
  const sim = new OfficeSimulation();
  const s = fresh(4);
  sim.syncState(s, computeStudioPulse(s), Date.now());
  const ctrl = new OfficeCanvasController(sim);
  ctrl.focusZone('meeting');
  assert.ok(ctrl.targetZoom > 1.15, 'Fokus ke Ruang Rapat harus mengatur targetZoom kamera ke zona');
  assert.ok(ctrl.targetPanX !== 0 || ctrl.targetPanY !== 0);
  ctrl.resetCamera();
  assert.equal(ctrl.targetPanX, 0);
  assert.equal(ctrl.targetPanY, 0);

  // Proteksi responsivitas Smartphone (360px): rasio kanvas presisi, mode bar mobile, & CSS anti-overflow
  const mobileFloor = renderStudioFloor(s, computeStudioPulse(s), Date.now(), {mobilePane: 'map'});
  assert.match(mobileFloor, /data-mobile-pane="map"/);
  assert.match(mobileFloor, /iso-mobile-mode-bar/);
  assert.match(mobileFloor, /data-op="orchestrateFromBar"/);
  assert.doesNotMatch(mobileFloor, /\sstyle="/i);

  const styleCss = readFileSync(new URL('../dist/style.css', import.meta.url), 'utf8');
  const studioCss = readFileSync(new URL('../dist/studio.css', import.meta.url), 'utf8');
  assert.match(styleCss, /overflow-x:\s*clip/);
  assert.match(styleCss, /font-size:\s*16px/, 'Input mobile wajib 16px agar iOS Safari tidak auto-zoom paksa');
  assert.match(studioCss, /\.studio-search span,\s*\.studio-search kbd\s*\{\s*display:\s*none/, 'Teks tombol cari wajib disembunyikan di layar sempit agar topbar tidak jebol');
  assert.match(studioCss, /\.arena-table-edge,\s*\.arena-chair-back\s*\{\s*display:\s*none/, 'Sandaran kursi absolut wajib disembunyikan pada mode grid mobile');
});

test('Boardroom 2.5D Canvas Engine (meeting-canvas.js): simulasi kursi, transisi kamera 2.5D/Top, gelombang suara, & ekspor notulen', () => {
  const now = Date.parse('2026-12-05T10:00:00+07:00');
  const s = fresh(5);
  const [nara, raka] = s.members;
  nara.lastSeen = new Date(now - 30000).toISOString();
  change(s, {type: 'startMeeting', room: 'studio', topic: 'Strategi Produk 2026', mode: 'round-robin', participants: [nara.id, raka.id]});
  change(s, {type: 'message', room: 'studio', body: 'Kesimpulan saya: prioritaskan kecepatan UX mobile dulu.'}, nara.id);
  change(s, {type: 'addMeetingNote', room: 'studio', text: 'Fokus responsivitas mobile Q1'});

  assert.equal(BOARDROOM_SEAT_ANGLES.length, 8);
  assert.equal(boardroomAmbiance(now, false).key, 'morning');
  assert.equal(boardroomAmbiance(now, true).nightCity, true);

  const sim = new BoardroomSimulation();
  sim.syncState(s, now, {camera: '25d', recentSpeakers: new Map([[nara.id, now]])});
  assert.equal(sim.seats.size, 3); // owner + 2 peserta
  assert.equal(sim.seats.get(nara.id).speaking, true);
  for (let i = 0; i < 20; i++) sim.step(0.05);
  assert.ok(sim.seats.get(nara.id).talkEnergy > 0.5, 'Pembicara aktif harus memiliki energi bicara animasi');

  sim.syncState(s, now, {camera: 'top'});
  for (let i = 0; i < 30; i++) sim.step(0.05);
  assert.ok(sim.camTilt < 0.2, 'Transisi kamera ke mode Denah Atas (top) harus halus mendekati 0');

  const liveHtml = renderMeetingArena(s, computeStudioPulse(s, now), now, {camera: '25d'});
  assert.match(liveHtml, /id="meeting-arena-canvas"/);
  assert.match(liveHtml, /data-op="exportMeetingMinutes"/);
  assert.match(liveHtml, /data-op="notesToTasks"/);
  assert.doesNotMatch(liveHtml, /\sstyle="/i);

  // v7 Mobile-first checks: indikator mengetik live, strip avatar cepat mobile, kamera zoom dasar >= 0.68 & fitAll
  nara.statusState = 'working';
  nara.statusNote = 'Menyusun rekomendasi mobile…';
  const workingMtHtml = renderMeetingArena(s, computeStudioPulse(s, now), now, {camera: '25d'});
  assert.match(workingMtHtml, /typing-pill/);
  const workingFloor = renderStudioFloor(s, computeStudioPulse(s, now), now, {mobilePane: 'both', sideTab: 'chat'});
  assert.match(workingFloor, /iso-mobile-roster/);
  assert.match(workingFloor, /iso-mobile-av/);
  assert.match(workingFloor, /vo-desktop-only/);
  assert.match(workingFloor, /data-op="isoFitAll"/);
  assert.match(workingFloor, /typing-pill/);
  assert.doesNotMatch(workingFloor, /\sstyle="/i);

  const mobileSim = new OfficeSimulation();
  mobileSim.syncState(s, computeStudioPulse(s, now), now);
  const mobileCtrl = new OfficeCanvasController(mobileSim);
  mobileCtrl.width = 360;
  mobileCtrl.height = 265;
  assert.ok(mobileCtrl.computeBaseZoom() >= 0.68, 'Zoom dasar mobile 360px wajib >= 0.68 agar karakter jelas & mudah diketuk');
  mobileCtrl.fitAll();
  assert.equal(mobileCtrl.targetPanX, 0);
  assert.equal(mobileCtrl.targetPanY, 0);

  // v8 Near-3D Perspective Orbit Engine: round-trip project3D <-> unproject3D eksak di semua prasetel & rotasi yaw!
  for (const preset of Object.values(CAMERA_PRESETS)) {
    const cam = {ox: 450, oy: 300, z: 0.92, yaw: preset.yaw, pitch: preset.pitch, persp: preset.persp};
    const p3 = project3D(9.4, 4.2, 0, cam);
    const inv = unproject3D(p3.x, p3.y, cam);
    assert.ok(Math.abs(inv.gx - 9.4) < 1e-6 && Math.abs(inv.gy - 4.2) < 1e-6, `unproject3D gagal pada prasetel ${preset.id}`);
  }
  // Efek foreshortening 3D nyata: titik dekat di depan memiliki skala perspektif lebih besar daripada titik jauh di belakang!
  const cam3d = {ox: 450, oy: 300, z: 1, ...CAMERA_PRESETS.cinematic3d};
  assert.ok(project3D(14, 10, 0, cam3d).scale > project3D(2, 1, 0, cam3d).scale * 1.15, 'Mode 3D Sinematik wajib memberi efek foreshortening kedalaman sejati');

  // Kontrol orbit & ganti mode kamera 3D di controller & HUD
  mobileCtrl.setCameraMode('top');
  assert.equal(mobileCtrl.camMode, 'top');
  assert.ok(mobileCtrl.targetPitch > 1.0);
  const yaw0 = mobileCtrl.targetYaw;
  mobileCtrl.rotateYaw(-0.22);
  assert.ok(mobileCtrl.targetYaw < yaw0);

  assert.match(workingFloor, /data-op="isoCamMode"/);
  assert.match(workingFloor, /data-op="isoRotateLeft"/);
  assert.match(workingFloor, /data-op="isoRotateRight"/);
  const memberTabHtml = renderIsoSidePanel(s, computeStudioPulse(s, now), now, {sideTab: 'member', selectedMemberId: nara.id});
  assert.match(memberTabHtml, /selfUpgradeMemberDeep/);
});

test('v9 Visual Poster Studio, Pratinjau Gambar Langsung di Chat, Penthouse 3D Auto-Orbit, & Bottom-Sheet Mobile', async () => {
  // 1. Server statis menyajikan /poster-studio.js dengan ETag & bebas inline style
  const psRes = await worker.fetch(new Request('https://studio.example.com/poster-studio.js'), {});
  assert.equal(psRes.status, 200);
  assert.ok(psRes.headers.get('etag'));
  const psSrc = await psRes.text();
  assert.doesNotMatch(psSrc, /\sstyle\s*=\s*["']/i);
  assert.ok(!psSrc.includes('Pegawai AI'));

  // 2. Blok markdown ```poster otomatis dirender menjadi SVG poster beresolusi tinggi + tombol PNG HD & SVG
  const block = buildPosterMarkdownBlock({
    palette: 'luxury',
    aspect: 'portrait',
    kicker: 'PELUNCURAN PERDANA',
    badge: 'EKSKLUSIF',
    title: 'Kopi Nusantara Signature',
    subtitle: 'Seduhan single-origin pegunungan Gayo & Toraja.',
    bullets: ['Diskon 30% pekan pembukaan', 'Gratis ongkir seluruh kota'],
    cta: 'Pesan Sekarang →',
  });
  assert.equal(extractPosterSpecsFromText(block).length, 1);
  const rendered = renderMarkdown('Berikut desain poster siap tayang:\n' + block);
  assert.match(rendered, /class="poster-card\b/);
  assert.match(rendered, /class="poster-svg"/);
  assert.match(rendered, /data-op="downloadPosterPng"/);
  assert.match(rendered, /data-op="downloadPosterSvg"/);
  assert.doesNotMatch(rendered, /\sstyle="/i);

  // 3. Hasil tugas, poster, lampiran gambar, & event review mandiri tampil utuh langsung di chat kantor virtual (#iso-chat-feed) lengkap dengan tombol Setujui!
  const now = Date.parse('2026-12-05T11:00:00+07:00');
  const s = fresh(4);
  const [nara, raka] = s.members;
  change(s, {type: 'task', room: 'studio', title: 'Buat Poster Kopi Gayo', detail: 'Desain poster IG 4:5', assignee: nara.id});
  const t1 = s.tasks[0];
  change(s, {type: 'start', id: t1.id}, nara.id);
  change(s, {type: 'message', room: 'studio', task: t1.id, body: 'Poster siap ditinjau:\n' + block}, nara.id);
  change(s, {type: 'review', id: t1.id, note: 'Siap tayang'}, nara.id);
  // Simulasikan pula lampiran gambar pada pesan
  s.messages.push({
    id: 999,
    room: 'studio',
    task: t1.id,
    actor: nara.id,
    kind: 'chat',
    body: 'Mockup tambahan terlampir.',
    at: new Date(now).toISOString(),
    file: {id: 'file-img-1', name: 'mockup-kopi.png', mime: 'image/png', size: 128000},
  });
  // Simulasikan tugas ke-2 yang memanggil review tanpa pesan chat terpisah
  change(s, {type: 'task', room: 'studio', title: 'Audit Cepat Harga', detail: 'Cek margin', assignee: raka.id});
  const t2 = s.tasks[1];
  change(s, {type: 'start', id: t2.id}, raka.id);
  change(s, {type: 'review', id: t2.id, note: 'Margin sehat di angka 58%, siap jalan.'}, raka.id);

  const chatSideHtml = renderIsoSidePanel(s, computeStudioPulse(s, now), now, {sideTab: 'chat'});
  assert.match(chatSideHtml, /class="poster-card\b/, 'Poster wajib langsung tampil di kolom chat tanpa terpotong 280 karakter');
  assert.match(chatSideHtml, /auto-media-img/, 'Gambar lampiran wajib dirender sebagai thumbnail langsung');
  assert.match(chatSideHtml, /Margin sehat di angka 58%/, 'Event review mandiri wajib tetap muncul di kolom chat');
  assert.match(chatSideHtml, /data-op="approve"/, 'Tombol Setujui wajib tersedia langsung di chat');
  assert.doesNotMatch(chatSideHtml, /\sstyle="/i);

  // 4. Penthouse 3D Auto-Orbit showcase & CSS tanpa !important di studio.css
  const floorHtml = renderStudioFloor(s, computeStudioPulse(s, now), now, {sideTab: 'chat'});
  assert.match(floorHtml, /data-op="isoAutoOrbit"/);
  const sim = new OfficeSimulation();
  sim.syncState(s, computeStudioPulse(s, now), now);
  const ctrl = new OfficeCanvasController(sim);
  ctrl.setCameraMode('top');
  assert.equal(ctrl.toggleAutoOrbit(), true);
  assert.equal(ctrl.camMode, 'cinematic3d', 'Menyalakan Auto-Orbit dari mode top otomatis masuk ke 3D Sinematik');
  ctrl.rotateYaw(0.1);
  assert.equal(ctrl.autoOrbit, false, 'Interaksi putar manual wajib menghentikan Auto-Orbit seketika');

  const studioCss = readFileSync(new URL('../dist/studio.css', import.meta.url), 'utf8');
  const styleCss = readFileSync(new URL('../dist/style.css', import.meta.url), 'utf8');
  assert.ok(!studioCss.includes('!important'), 'studio.css wajib bebas !important');
  assert.match(styleCss, /border-radius:\s*20px 20px 0 0/, 'Dialog mobile wajib bergaya bottom-sheet modern');
});

test('v10 WebGL 3D Penthouse, Klaster 3x42U Rak Server AI, Aktivitas Santai/Ngopi Dinamis & Follow-Cam', async () => {
  // 1. Aset /office-3d-gl.js tersedia dari server statis dengan ETag, bebas inline style, & bebas "Pegawai AI"
  const glRes = await worker.fetch(new Request('https://studio.example.com/office-3d-gl.js'), {});
  assert.equal(glRes.status, 200);
  assert.ok(glRes.headers.get('etag'));
  const glSrc = readFileSync(new URL('../dist/office-3d-gl.js', import.meta.url), 'utf8');
  assert.doesNotMatch(glSrc, /\sstyle="/i, 'office-3d-gl.js wajib bebas inline style');
  assert.ok(!glSrc.includes('Pegawai AI'), 'office-3d-gl.js tidak boleh mengandung frasa Pegawai AI');

  // 2. Proyeksi matriks 3D WebGL (buildCamera3D -> projectWorld3D -> unprojectFloor3D) akurat bolak-balik (< 1e-3)
  const cam3d = buildCamera3D({targetGx: 8, targetGy: 6, yaw: 0.92, pitch: 0.45, dist: 18.5, width: 960, height: 590});
  for (const [gx, gy] of [[2.5, 2.5], [11.2, 2.45], [0.55, 8.28], [13.8, 7.3], [7.15, 6.55]]) {
    const scr = projectWorld3D(gx, gy, 0, cam3d);
    assert.equal(scr.visible, true);
    const back = unprojectFloor3D(scr.x, scr.y, cam3d, 0);
    assert.ok(Math.abs(back.gx - gx) < 1e-3 && Math.abs(back.gy - gy) < 1e-3, `Round-trip 3D (${gx},${gy}) -> (${back.gx},${back.gy}) meleset`);
  }

  // 3. Zona Rak Server AI, halangan fisik 3x42U, & titik inspeksi pegawai yang dapat dilalui
  assert.equal(zoneAt(0.7, 8.28), 'server', 'Zona Rak Server AI wajib terdeteksi');
  assert.equal(isWalkable(0.55, 8.28), false, 'Klaster Rak Server AI wajib menjadi halangan solid');
  assert.equal(isWalkable(1.44, 8.28), true, 'Titik inspeksi depan Rak Server AI wajib dapat dilalui');
  assert.ok(OFFICE_POIS.some(p => p.id === 'server' && p.activity === 'server_check'));
  assert.ok(OFFICE_POIS.some(p => p.id === 'sofa1' && p.posture === 'sofa'));
  assert.ok(OFFICE_POIS.some(p => p.id === 'coffee' && p.activity === 'coffee'));

  // 4. Kehidupan Dinamis: pegawai tanpa tugas aktif otomatis santai (ngopi/sofa/ngobrol/cek server) tanpa bertumpuk,
  //    lalu SEKETIKA kembali ke meja kerja saat diberi tugas baru!
  const now = Date.parse('2026-12-05T11:30:00+07:00');
  const s = fresh(5);
  const [nara, raka, alya] = s.members;
  const sim = new OfficeSimulation();
  sim.syncState(s, computeStudioPulse(s, now), now);
  for (let i = 0; i < 260; i++) sim.step(0.05);
  const roamers = [...sim.actors.values()].filter(a => !a.isOwner && a.roamState !== 'home');
  assert.ok(roamers.length >= 2, 'Beberapa pegawai idle wajib menikmati kegiatan santai/ngopi/cek server secara alami');
  const poiIds = roamers.map(a => a.poiId).filter(Boolean);
  assert.equal(new Set(poiIds).size, poiIds.length, 'Dua pegawai tidak boleh menempati slot POI yang persis sama');

  // Beri tugas ke pegawai yang sedang santai -> seketika kembali ke meja kerja (roamState: home, activity kosong)!
  const targetRoamer = roamers[0];
  change(s, {type: 'task', room: 'studio', title: 'Audit Arsitektur Server', assignee: targetRoamer.id});
  sim.syncState(s, computeStudioPulse(s, now), now);
  assert.equal(targetRoamer.roamState, 'home', 'Pegawai yang baru menerima tugas wajib langsung keluar dari mode santai');
  assert.equal(targetRoamer.activity, '', 'Aktivitas santai wajib dibersihkan saat mulai ada tugas');
  assert.ok(targetRoamer.waypoints.length > 0 || Math.hypot(targetRoamer.x - targetRoamer.homeX, targetRoamer.y - targetRoamer.homeY) < 0.6);

  // 5. Kontrol Kamera 3D (Follow-Cam, Ambiance Override, Drag-Orbit 360°, & Fokus Rak Server AI) + HTML HUD
  const ctrl = new OfficeCanvasController(sim);
  ctrl.focusZone('server');
  assert.ok(ctrl.targetZoom >= 1.45, 'Fokus Rak Server AI wajib memperbesar kamera secara sinematik');
  assert.equal(ctrl.toggleFollow(nara.id), nara.id);
  assert.equal(ctrl.toggleFollow(nara.id), '');
  assert.equal(ctrl.setAmbiance('sunset'), 'sunset');
  assert.equal(ctrl.toggleDragOrbit(true), true);

  const floorHtml = renderStudioFloor(s, computeStudioPulse(s, now), now, {sideTab: 'chat', ambiance: 'sunset', dragOrbit: true});
  assert.match(floorHtml, /id="iso-office-gl"/);
  assert.match(floorHtml, /data-op="isoFocusZone" data-id="server"/);
  assert.match(floorHtml, /data-op="isoFollowSelected"/);
  assert.match(floorHtml, /data-op="isoToggleDragOrbit"/);
  assert.match(floorHtml, /data-op="isoCycleAmbiance"/);
  assert.match(floorHtml, /data-op="roomMemoryModal"/);
  assert.doesNotMatch(floorHtml, /\sstyle="/i);
});

test('v11 UI Rapat Owner-First, Deteksi Nama Tanpa @ di Chat/Interkom, & Modal Telegram CSP-Safe', () => {
  const s = fresh(4);
  const [nara, raka, alya, bima] = s.members;
  const now = Date.parse('2026-12-05T12:15:00+07:00');

  // 1. Deteksi nama alami tanpa @, panggilan jabatan, & seluruh tim di sisi klien (dist/ux-helpers.js)
  assert.deepEqual(extractMentions('Raka dan Alya tolong cek ini', s.members), [raka.id, alya.id]);
  assert.ok(extractMentions('bagian riset dan engineer cek server', s.members).includes(raka.id));
  assert.ok(extractMentions('bagian riset dan engineer cek server', s.members).includes(bima.id));
  assert.equal(extractMentions('semua tim kumpul sebentar', s.members).length, 4);

  // 2. Arena Rapat & Panel Samping merender Protokol Owner-First, tombol Persilakan Tim Bicara, & live target hint tanpa inline style
  change(s, {type: 'startMeeting', room: 'studio', topic: 'Kickoff Strategi Q4', mode: 'simultaneous', participants: [nara.id, raka.id, alya.id], ownerFirst: true});
  const pulse = computeStudioPulse(s, now);
  const arenaHtml = renderMeetingArena(s, pulse, now, {roomId: 'studio'});
  assert.match(arenaHtml, /owner-first-banner/);
  assert.match(arenaHtml, /data-op="openMeetingFloor"/);
  assert.match(arenaHtml, /id="arena-target-hint"/);
  assert.match(arenaHtml, /data-op="selfUpgradeAllDiscussion"/);
  assert.doesNotMatch(arenaHtml, /\sstyle="/i);
  assert.ok(!arenaHtml.includes('Pegawai AI'));

  const sideMtHtml = renderIsoSidePanel(s, pulse, now, {sideTab: 'meeting'});
  assert.match(sideMtHtml, /Menunggu Arahan Pembuka Pemilik/);
  assert.match(sideMtHtml, /data-op="openMeetingFloor"/);
  assert.doesNotMatch(sideMtHtml, /\sstyle="/i);

  const sideChatHtml = renderIsoSidePanel(s, pulse, now, {sideTab: 'chat'});
  assert.match(sideChatHtml, /id="floor-target-hint"/);
  assert.doesNotMatch(sideChatHtml, /\sstyle="/i);

  // 3. Pastikan semua modul UI v11 bebas inline style & frasa Pegawai AI
  for (const rel of ['../dist/ux-helpers.js', '../dist/ui.js', '../dist/meeting-arena.js', '../dist/studio-floor.js']) {
    const src = readFileSync(new URL(rel, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /\sstyle="/i, `Tidak boleh ada inline style di ${rel}`);
    assert.ok(!src.includes('Pegawai AI'), `Tidak boleh ada frasa Pegawai AI di ${rel}`);
  }
});
