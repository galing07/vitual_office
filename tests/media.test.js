import test from 'node:test';
import assert from 'node:assert/strict';
import {fresh,change,snapshot} from '../dist/team.js';
import {handleMedia,requireRoom} from '../backend/media.js';
import {describe,maxBytes} from '../dist/file-types.js';

test('Berkas hanya muncul setelah terunggah dan hanya anggota ruang boleh membacanya',async()=>{
 let s=fresh(3);const [a,b,c]=s.members.map(m=>m.id);
 change(s,{type:'room',name:'Konten',members:[a,b]});const room=s.rooms.at(-1).id;
 change(s,{type:'task',room,title:'Brief',assignee:a});const task=s.tasks[0].id;
 const objects=new Map();
 const store={upload:async p=>'upload:'+p,inspect:async p=>{if(!objects.has(p))throw Error('Belum ada berkas')},download:async p=>'download:'+p,clean:async()=>{}};
 async function call(actor,action){
  const draft=structuredClone(s);
  return handleMedia({s:draft,actor,a:action,scope:'t/s',store,save:async()=>{s=structuredClone(draft);return true}});
 }
 const prepare={type:'prepareFile',room,task,name:'brief.pdf',size:25,requestId:crypto.randomUUID()};
 const p=await call(a,prepare);assert.ok(p.uploadUrl);assert.equal((await call(a,prepare)).fileId,p.fileId);
 assert(!JSON.stringify(snapshot(s,b)).includes(p.fileId));
 await assert.rejects(call(b,{type:'publishFile',fileId:p.fileId}));
 await assert.rejects(call(a,{type:'publishFile',fileId:p.fileId}));assert.equal(s.messages.length,1);
 objects.set(p.uploadUrl.slice(7),true);
 const published=await call(a,{type:'publishFile',fileId:p.fileId,body:'Cek halaman 2.'});assert(published.published);
 await call(a,{type:'publishFile',fileId:p.fileId});assert.equal(s.messages.length,2);
 assert.equal((await call(a,prepare)).published,true);
 assert.equal(snapshot(s,b).messages.at(-1).task,task);
 assert.match((await call(b,{type:'openFile',fileId:p.fileId})).url,/^download:/);
 await assert.rejects(call(c,{type:'openFile',fileId:p.fileId}));
 await assert.rejects(call(c,prepare));assert.throws(()=>requireRoom(s,a,'studio',task));
});
test('Batas ukuran, format dan nama berkas diperiksa',()=>{
 for(const name of ['file.svg','../file.jpg','data.html','malware.exe'])assert.throws(()=>describe(name,20));
 for(const size of [0,-1,maxBytes+1])assert.throws(()=>describe('clip.mp4',size));
 assert.equal(describe('Foto.WEBP',maxBytes).mime,'image/webp');
});
