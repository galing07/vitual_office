import test from 'node:test';
import assert from 'node:assert/strict';
import {fresh,change} from '../dist/team.js';
import {pageTitle,friendlyError,validDriveClientId,tokenWarning,computeNotifications,MESSAGE_LIMIT} from '../dist/ux-helpers.js';
import handler from '../dist/server/index.js';

test('Judul halaman berubah per rute (T-01)',()=>{
 assert.equal(pageTitle('overview'),'Ringkasan · Ruang Muse');
 assert.equal(pageTitle('board'),'Tugas · Ruang Muse');
 assert.equal(pageTitle('agenda'),'Kalender tim · Ruang Muse');
 assert.equal(pageTitle('files'),'Berkas · Ruang Muse');
 assert.equal(pageTitle('team'),'Tim · Ruang Muse');
 assert.equal(pageTitle('connections'),'Koneksi Muse · Ruang Muse');
 assert.equal(pageTitle('drive'),'Google Drive · Ruang Muse');
 assert.equal(pageTitle('room','Produk & riset'),'Produk & riset · Ruang Muse');
 assert.equal(pageTitle('room'),'Ruang kerja · Ruang Muse');
});

test('Pesan error teknis dipetakan ke bahasa aksi (S-08)',()=>{
 assert.equal(friendlyError('Tidak dapat menyinkronkan ruang kerja.'),'Ruang kerja belum tersinkron. Periksa koneksi internet Anda, lalu coba lagi.');
 assert.equal(friendlyError('Sesi Google belum tersedia.'),'Sesi Google Anda sudah berakhir. Masuk kembali dengan Google.');
 assert.equal(friendlyError('Alamat berkas tidak sah.'),'Tautan berkas tidak dikenali. Buka berkas dari pustaka tim.');
 assert.equal(friendlyError('Unggah gagal (409). Berkas belum dikirim.'),'Berkas dengan nama ini sudah ada di studio. Ganti nama berkas, lalu unggah lagi.');
 assert.equal(friendlyError('Unggah gagal (500). Berkas belum dikirim.'),'Unggahan gagal. Periksa koneksi dan ukuran berkas (maksimum 25 MiB), lalu coba lagi.');
 assert.equal(friendlyError('Operasi tidak dikenal.'),'Aksi ini belum tersedia di server. Coba lagi setelah pembaruan backend berikutnya.');
 assert.match(friendlyError('Operasi tidak dikenal.','deleteMessage'),/deleteMessage/);
 assert.match(friendlyError('Operasi tidak dikenal.','deleteTask'),/deleteTask/);
 assert.match(friendlyError('Operasi tidak dikenal.','deleteRoom'),/deleteRoom/);
 assert.equal(friendlyError('Pesan sukses biasa.'),'Pesan sukses biasa.');
});

test('Validasi format OAuth client ID Drive (T-02)',()=>{
 assert.equal(validDriveClientId('123456789012-abcdef0123456789.apps.googleusercontent.com'),true);
 assert.equal(validDriveClientId('123456789012-abcdef0123456789.apps.googleusercontent.com '),true);
 assert.equal(validDriveClientId('abcdef.apps.googleusercontent.com'),false);
 assert.equal(validDriveClientId('123456789012-abcdef0123456789'),false);
 assert.equal(validDriveClientId(''),false);
});

test('Peringatan token: kedaluwarsa dan <=30 hari (S-12)',()=>{
 const now=Date.now(),day=86400000;
 const members=[
  {name:'Nara',linked:true,tokenExpiresAt:new Date(now-2*day).toISOString()},
  {name:'Raka',linked:true,tokenExpiresAt:new Date(now+5*day).toISOString()},
  {name:'Alya',linked:true,tokenExpiresAt:new Date(now+90*day).toISOString()},
  {name:'Bima',linked:false,tokenExpiresAt:new Date(now-9*day).toISOString()},
  {name:'Sena',linked:true,tokenExpiresAt:null},
 ];
 const warn=tokenWarning(members,now);
 assert.deepEqual(warn.expired,['Nara']);
 assert.equal(warn.expiring.length,1);
 assert.equal(warn.expiring[0].name,'Raka');
 assert.equal(warn.expiring[0].days,5);
});

test('Pemberitahuan dihitung dari snapshot: tinjauan, tenggat, token, Drive, batas pesan (T-06)',()=>{
 const now=Date.now(),day=86400000;
 const s=fresh(5),[a,b]=s.members.map(m=>m.id);
 change(s,{type:'task',room:'studio',title:'Laporan Q1',assignee:a,dueAt:now+12*3600000});
 change(s,{type:'task',room:'studio',title:'Riset harga',assignee:b,dueAt:now-3*day});
 change(s,{type:'task',room:'studio',title:'Draf konten',assignee:a});
 const [t1,t2,t3]=s.tasks;
 change(s,{type:'start',id:t3.id},a);
 change(s,{type:'review',id:t3.id,note:'Selesai diperiksa'},a);
 s.members[0].linked=true;s.members[0].tokenExpiresAt=new Date(now+10*day).toISOString();
 s.members[1].linked=true;s.members[1].tokenExpiresAt=new Date(now-day).toISOString();
 const notes=computeNotifications(s,{error:'Sinkronisasi gagal.'},now);
 const kinds=notes.map(n=>n.kind);
 assert.ok(kinds.includes('review'));
 assert.ok(kinds.includes('overdue'));
 assert.ok(kinds.includes('due'));
 assert.equal(notes.filter(n=>n.kind==='token').length,2);
 assert.ok(kinds.includes('drive'));
 const review=notes.find(n=>n.kind==='review');
 assert.equal(review.target,t3.id);
 assert.equal(review.view,'board');
 const empty=computeNotifications(fresh(3),{},now);
 assert.equal(empty.length,0);
});

test('Pemberitahuan batas pesan muncul saat mendekati 10.000 (T-06/T-07)',()=>{
 const s=fresh(3);
 s.messages=Array.from({length:MESSAGE_LIMIT-500},(_,i)=>({id:i+1,room:'studio',actor:'owner',body:'x',kind:'chat',mentions:[],at:new Date().toISOString()}));
 const notes=computeNotifications(s,{},Date.now());
 assert.equal(notes.filter(n=>n.kind==='limit').length,1);
 assert.match(notes.find(n=>n.kind==='limit').detail,/9\.500/);
});

test('Server: robots.txt Disallow, header X-Robots-Tag di HTML, sitemap tetap 404 (P-01)',async()=>{
 const robots=await handler.fetch(new Request('https://studio.example.com/robots.txt'));
 assert.equal(robots.status,200);
 assert.match(robots.headers.get('content-type'),/text\/plain/);
 assert.match(await robots.text(),/Disallow: \//);
 const home=await handler.fetch(new Request('https://studio.example.com/'));
 assert.equal(home.headers.get('x-robots-tag'),'noindex, nofollow');
 assert.match(await home.text(),/name="robots" content="noindex, nofollow"/);
 const ringkasan=await handler.fetch(new Request('https://studio.example.com/ringkasan'));
 assert.equal(ringkasan.headers.get('x-robots-tag'),'noindex, nofollow');
 const sitemap=await handler.fetch(new Request('https://studio.example.com/sitemap.xml'));
 assert.equal(sitemap.status,404);
});
