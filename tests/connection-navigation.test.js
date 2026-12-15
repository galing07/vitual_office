import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../dist/server/index.js';
import {fresh,snapshot} from '../dist/team.js';

test('Halaman koneksi dapat dibuka langsung dan asetnya tersedia pada kedua bentuk URL',async()=>{
 for(const path of ['/koneksi','/koneksi/','/masuk','/ringkasan','/ruang','/tim','/tugas','/drive']){
  const page=await worker.fetch(new Request('https://studio.test'+path),{});
  assert.equal(page.status,200);
  for(const [,url] of (await page.text()).matchAll(/(?:href|src)="([^"]+)"/g)){
   const asset=await worker.fetch(new Request(new URL(url,'https://studio.test'+path)),{});
   assert.equal(asset.status,200);
  }
 }
});
test('Halaman masuk hanya menawarkan login Google; studio daring tanpa ruang contoh atau profil lokal',async t=>{
 const nodes=new Map(),events={};
 for(const selector of ['#app','#dialog','#notice','#connection-error'])nodes.set(selector,{innerHTML:'',addEventListener(){},close(){},showModal(){}});
 globalThis.document={querySelector:key=>nodes.get(key)||null,addEventListener:(key,fn)=>events[key]=fn};
 globalThis.window={addEventListener(){}};
 globalThis.location=new URL('https://studio.test/');
 globalThis.history={replaceState(a,b,path){location.pathname=path},pushState(a,b,path){location.pathname=path}};
 const store=()=>{const m=new Map();return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
 globalThis.localStorage=store();globalThis.sessionStorage=store();
 t.mock.method(globalThis,'setInterval',()=>0);
 const app=nodes.get('#app'),main=()=>app.innerHTML.split('<main')[1]||'';
 const click=async(op,id='')=>events.click({preventDefault(){},target:{closest:()=>({dataset:{op,id}})}});
 await import('../dist/ui.js?home');
 await t.waitFor(()=>assert.match(main(),/Masuk dengan Google/));
 assert.doesNotMatch(main(),/Lihat ruang contoh|Buka profil lokal|Buat profil lokal|Masuk lokal|Studio Rintis|Mode contoh|Simulasi/);
 const online=fresh(3);
 globalThis.sessionStorage.setItem('ruang-muse.auth',JSON.stringify({access_token:'test-access',expires_in:3600,expires_at:Date.now()/1000+3600}));
 t.mock.method(globalThis,'fetch',async url=>{
  assert.match(String(url),/supabase\.co\/functions\/v1\/muse-team/);
  return Response.json({...snapshot(online),owner:crypto.randomUUID()});
 });
 await import('../dist/ui.js?after-login');
 await t.waitFor(()=>assert.match(main(),/Perlu perhatian/));
 assert.doesNotMatch(app.innerHTML,/Lihat ruang contoh|Buka profil lokal|Buat profil lokal|Masuk lokal|Mode contoh|Simulasi tim|Arsip lokal|Aktifkan studio daring/);
 await click('studioSearch');assert.match(nodes.get('#dialog').innerHTML,/Cari grup, tugas, pegawai, atau berkas/);
 await click('overview');assert.equal(location.pathname,'/ringkasan');assert.match(main(),/tenggat terdekat/);
 await click('team');assert.equal(location.pathname,'/tim');assert.match(main(),/Cari pegawai/);
 await click('newMember');assert.match(nodes.get('#dialog').innerHTML,/Nama panggilan/);
 assert.match(nodes.get('#dialog').innerHTML,/Sapaan untuk pemilik/);
 await click('board');assert.equal(location.pathname,'/tugas');assert.match(main(),/Semua prioritas/);
 await click('newTask');assert.match(nodes.get('#dialog').innerHTML,/Tenggat/);
 await click('room');assert.equal(location.pathname,'/ruang');assert.match(main(),/Unduh riwayat grup/);
 await click('connections');assert.equal(location.pathname,'/koneksi');assert.match(main(),/Hubungkan akun Muse/);
 assert.doesNotMatch(main(),/Buat profil lokal|Masuk lokal|Aktifkan studio daring/);
 await click('connect',online.members[0].id);
 assert.match(nodes.get('#dialog').innerHTML,/Terbitkan token/);
});
