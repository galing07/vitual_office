// J-6 (Fase 2): housekeeping dokumen — EKSPOR riwayat lalu pangkas, MURNI
// (asal tidak diubah; kembalikan {archive, pruned, archivedIds}). TIDAK PERNAH
// diarsipkan: N pesan terbaru (keepLast), utas tugas (m.task), berberkas
// (m.file), bukan-chat. Pangkas dokumen LIVE hanya sesudah arsip terverifikasi
// + instruksi eksplisit owner (skrip: scripts/arsip-riwayat.mjs); tanpa
// beforeId/beforeAt -> lempar (tanpa batas eksplisit, tidak ada yang diarsipkan).
//
// PINDAH Tahap 5 (S-T4-2, hemat bundle tayang): fungsi ini HANYA dipakai skrip
// pemeliharaan lokal scripts/arsip-riwayat.mjs + tes — tidak pernah dipakai
// Edge Function (index.ts) maupun browser. Sebelumnya tinggal di
// backend/team.js sehingga ikut terkirim ke browser di dist/team.js (+1.295 B
// minified) dan ikut ter-bundle Edge. Dipindah ke sini tanpa perubahan logika;
// perilaku skrip + tes tidak berubah.
export function archiveOldMessages(doc, {beforeId=null, beforeAt=null, keepLast=1000}={}){
 if(beforeId===null&&beforeAt===null)throw Error('Tentukan batas arsip: beforeId atau beforeAt.');
 const cutoffMs=beforeAt===null?null:Date.parse(beforeAt);
 if(beforeAt!==null&&!Number.isFinite(cutoffMs))throw Error('beforeAt bukan tanggal ISO yang sah.');
 const keep=Math.max(0,Number.isSafeInteger(keepLast)?keepLast:1000);
 const msgs=Array.isArray(doc?.messages)?doc.messages:[];
 const newestFloor=new Set(keep>0?msgs.slice(-keep).map(m=>m.id):[]);
 const archived=[];
 for(const m of msgs){
  if(newestFloor.has(m.id))continue;
  if(m.kind!=='chat'||m.task||m.file)continue;
  const oldById=beforeId!==null&&Number.isSafeInteger(m.id)&&m.id<beforeId;
  const oldByAt=cutoffMs!==null&&Number.isFinite(Date.parse(m.at))&&Date.parse(m.at)<cutoffMs;
  if(oldById||oldByAt)archived.push(m);
 }
 const archivedIds=new Set(archived.map(m=>m.id));
 const pruned=structuredClone(doc);
 pruned.messages=(pruned.messages||[]).filter(m=>!archivedIds.has(m.id));
 return {
  archive:{studio:doc?.name||'Ruang Muse',exportedAt:new Date().toISOString(),cutoff:{beforeId,beforeAt,keepLast:keep},count:archived.length,firstId:archived[0]?.id??null,lastId:archived.at(-1)?.id??null,messages:archived},
  pruned,archivedIds:[...archivedIds]
 };
}
