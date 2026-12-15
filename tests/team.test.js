import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fresh,change,snapshot} from '../dist/team.js';
test('Tiga sampai tujuh pegawai, penamaan unik, status historis',()=>{
 for(const n of [2,8])assert.throws(()=>fresh(n));for(let n=3;n<=7;n++)assert.equal(fresh(n).members.length,n);
 const s=fresh(7),m=s.members[6];assert.throws(()=>change(s,{type:'member',name:'X',role:'X',brief:'X'}));
 change(s,{type:'retire',id:m.id});assert.equal(s.members.filter(x=>x.active).length,6);
 assert.throws(()=>change(s,{type:'member',name:'Nara',role:'QA',brief:'Tes'}));
 change(s,{type:'member',name:'Ari',role:'QA',brief:'Tes'});assert.equal(s.rooms[0].members.length,7);
});
test('Riset menyerahkan ke Produk, Editor meninjau, pemilik menyetujui',()=>{
 const s=fresh(5),[a,b,c]=s.members.map(x=>x.id);change(s,{type:'task',room:'studio',title:'Cari sumber',assignee:a});const t=s.tasks[0];
 for(const [actor,to] of [[a,b],[b,c]]){change(s,{type:'start',id:t.id},actor);change(s,{type:'handoff',id:t.id,to,note:'Dokumen hasil'},actor)}
 change(s,{type:'start',id:t.id},c);change(s,{type:'review',id:t.id,note:'Diperiksa'},c);
 assert.throws(()=>change(s,{type:'approve',id:t.id},c));change(s,{type:'approve',id:t.id});assert.equal(t.status,'done');assert.equal(s.messages.filter(m=>m.task===t.id).length,8);
});
test('Grup privat, cursor, hak tindakan, dan hash token',()=>{
 const s=fresh(4),[a,b]=s.members.map(x=>x.id);s.members[0].tokenHash='private';
 change(s,{type:'room',name:'Riset',members:[a]});const room=s.rooms.at(-1).id;
 change(s,{type:'message',room,body:'Internal'},a);assert.throws(()=>change(s,{type:'message',room,body:'Akses lain'},b));
 assert.equal(snapshot(s,b).messages.length,0);assert.equal(snapshot(s,a,1).messages.length,0);assert(!JSON.stringify(snapshot(s,a)).includes('private'));
 change(s,{type:'task',room,title:'Review',assignee:a});assert.throws(()=>change(s,{type:'start',id:s.tasks[0].id},b));
 for(let i=0;i<105;i++)change(s,{type:'message',room,body:'Update'},a);const page=snapshot(s,a,0);assert.equal(page.messages.length,100);assert(page.hasMore);assert.equal(snapshot(s,a,page.cursor).messages.length,7);
});

test('Nama panggilan terlihat dalam grup dan konteks kerja privat bertahan setelah pembaruan',()=>{
 const s=fresh(4);
 const [m,peer]=s.members;
 change(s,{type:'member',id:m.id,name:'Raka Nugraha',nickname:'Aka',role:'Riset',brief:'Periksa sumber',address:'Pak Direktur',specialties:'Analisis',deliverables:'Sertakan data dan sumber'});
 change(s,{type:'member',id:m.id,name:'Raka Nugraha',role:'Riset',brief:'Bandingkan sumber'});
 assert.equal(snapshot(s,m.id).workInstructions.nickname,'Aka');
 assert.equal(snapshot(s,m.id).workInstructions.address,'Pak Direktur');
 assert.equal(snapshot(s,m.id).workInstructions.deliverables,'Sertakan data dan sumber');
 const other=snapshot(s,peer.id).members.find(p=>p.id===m.id);
 assert.equal(other.nickname,'Aka');
 assert.equal(other.address,undefined);
 assert.throws(()=>change(s,{type:'member',id:m.id,name:'Raka',role:'Riset',brief:'Periksa',nickname:'a'.repeat(25)}));
 m.tokenHash='test-revoke';
 change(s,{type:'room',name:'Riset',description:'Analisis sumber',members:[m.id,peer.id]});
 change(s,{type:'retire',id:m.id});
 assert.throws(()=>change(s,{type:'restoreMember',id:m.id},peer.id));
 change(s,{type:'restoreMember',id:m.id});
 assert.ok(s.rooms[0].members.includes(m.id));
 assert.ok(!s.rooms[1].members.includes(m.id));
 assert.equal(m.tokenHash,undefined);
 assert.equal(m.nickname,'Aka');
});

test('Pemilik bisa mengubah prioritas dan tenggat tanpa mengubah status atau ruang tugas',()=>{
 const s=fresh();
 const [{id:assignee}]=s.members;
 change(s,{type:'task',room:'studio',title:'Ringkas data',assignee,priority:'high',dueAt:Date.now()+60_000});
 const [task]=s.tasks;
 const edit={type:'editTask',id:task.id,title:'Ringkas hasil',detail:'Buat tabel',output:'CSV',priority:'low',dueAt:null};
 assert.throws(()=>change(s,edit,assignee),/pemilik/);
 assert.throws(()=>change(s,{...edit,dueAt:'besok'}),/Tenggat/);
 assert.equal(task.priority,'high');
 change(s,edit);
 assert.deepEqual([task.priority,task.dueAt,task.room,task.status,task.assignee],['low',null,'studio','queued',assignee]);
 assert.equal(s.messages.at(-1).task,task.id);
 change(s,{type:'room',id:'studio',name:'Meja tim',description:'Awal hari',members:[]});
 assert.equal(s.rooms[0].name,'Meja tim');
 assert.equal(s.rooms[0].members.length,5);
});
test('Perubahan keanggotaan mempertahankan penanggung jawab tugas aktif',()=>{
 const s=fresh(3),[a,b]=s.members.map(m=>m.id);
 change(s,{type:'room',name:'Diskusi',members:[a,b]});const r=s.rooms.at(-1);
 change(s,{type:'task',room:r.id,title:'Tes',assignee:a});
 assert.throws(()=>change(s,{type:'room',id:r.id,name:'QA',members:[b]}));
 change(s,{type:'handoff',id:s.tasks[0].id,to:b,note:'Lanjut'});change(s,{type:'room',id:r.id,name:'QA',members:[b]});assert.deepEqual(r.members,[b]);
});
