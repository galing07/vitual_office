import test from 'node:test';
import assert from 'node:assert/strict';
import {fresh, change, snapshot} from '../dist/team.js';

// Tahap 5: tickLocal DIHAPUS (0 pemanggil produksi — jadwal tidak pernah
// ditick di produksi). Tes ini mengunci perilaku API jadwal yang TETAP HIDUP:
// pembuatan jadwal via change() + pembatalan via cancelSchedule. Bila suatu
// hari tick loop server dibuat, kembalikan tickLocal dari git + tes ticking-nya.
test('Jadwal dibuat via change() dan terlihat di snapshot anggota grup; batal hanya oleh pembuat/pemilik', () => {
  const s = fresh(3);
  const due = Date.now() + 60000;
  const [creator, recipient, other] = s.members.map(m => m.id);
  change(s, {type: 'room', name: 'Produksi', members: [creator, recipient]});
  const room = s.rooms.at(-1).id;
  for (const repeat of ['once', 'daily', 'weekly']) {
    change(s, {type: 'schedule', room, assignee: recipient, title: repeat, kind: 'konten', output: 'Naskah video', nextAt: due, repeat}, creator);
  }
  assert.equal(s.schedules.length, 3, '3 jadwal tersimpan');
  assert.ok(s.schedules.every(j => j.active && j.nextAt === due && j.creator === creator));
  assert.equal(snapshot(s, other).schedules.length, 0, 'bukan anggota grup: jadwal tidak terlihat');
  assert.equal(snapshot(s, creator).schedules.length, 3, 'anggota grup: jadwal terlihat');
  assert.equal(snapshot(s, recipient).schedules.length, 3, 'penerima tugas: jadwal terlihat');
  const cancel = {type: 'cancelSchedule', id: s.schedules[1].id};
  assert.throws(() => change(s, cancel, recipient), /Hanya pembuat atau pemilik/, 'penerima (bukan pembuat) tidak boleh membatalkan');
  change(s, cancel, creator);
  assert.equal(s.schedules[1].active, false, 'jadwal batal = active false');
  assert.equal(s.schedules[1].cancelled, true, 'jadwal batal = cancelled true');
  assert.equal(s.schedules.filter(j => j.active).length, 2, '2 jadwal tersisa aktif');
  assert.equal(s.tasks.length, 0, 'tanpa tick: belum ada tugas yang dihasilkan dari jadwal');
});
