import {base,key} from './config.js';
export {base,key};
export const endpoint=base+'/functions/v1/muse-team';
const authKey='ruang-muse.auth',verifierKey='ruang-muse.pkce';
const b64=data=>btoa(String.fromCharCode(...new Uint8Array(data))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');

// A-03: Sesi Google disimpan EKSKLUSIF di sessionStorage agar otomatis berakhir saat tab ditutup.
export async function login(){
 const settings=await fetch(base+'/auth/v1/settings',{headers:{apikey:key},cache:'no-store'});
 if(!settings.ok)throw Error('Supabase belum dapat memeriksa layanan login. Coba lagi.');
 if(!(await settings.json()).external?.google)throw Error('Login Google belum aktif. Administrator perlu mengaktifkan Google di Supabase Authentication.');
 const routes=['/','/ruang','/ringkasan','/agenda','/tugas','/tim','/berkas','/koneksi','/drive'];
 const path=location.pathname.replace(/\/$/,'')||'/';
 const group=new URLSearchParams(location.search).get('grup');
 const target=routes.includes(path)?path:'/';
 sessionStorage.setItem('ruang-muse.return',target+(['/','/ruang'].includes(target)&&group?'?grup='+encodeURIComponent(group):''));
 const verifier=b64(crypto.getRandomValues(new Uint8Array(48)));
 sessionStorage.setItem(verifierKey,verifier);
 const challenge=b64(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));
 const auth=new URL(base+'/auth/v1/authorize');
 auth.search=new URLSearchParams({provider:'google',redirect_to:location.origin+'/masuk',code_challenge:challenge,code_challenge_method:'s256'});location.assign(auth);
}
async function exchange(grant,payload){
 const r=await fetch(base+'/auth/v1/token?grant_type='+grant,{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify(payload)});
 const s=await r.json();if(!r.ok)throw Error(s.msg||s.error_description||'Sesi Google belum tersedia.');
 const saved={...s,expires_at:Date.now()/1000+s.expires_in};
 sessionStorage.setItem(authKey,JSON.stringify(saved));
 return saved;
}
export function session(){return JSON.parse(sessionStorage.getItem(authKey)||'null')}
export async function callback(){
 const q=new URLSearchParams(location.search),h=new URLSearchParams(location.hash.slice(1));
 const error=q.get('error_description')||h.get('error_description');
 if(error||q.has('code'))history.replaceState(null,'',location.pathname);
 if(error)throw Error(error);
 if(q.has('code')){
  const verifier=sessionStorage.getItem(verifierKey);if(!verifier)throw Error('Mulai ulang login Google di tab ini.');
  await exchange('pkce',{auth_code:q.get('code'),code_verifier:verifier});sessionStorage.removeItem(verifierKey);
  const saved=sessionStorage.getItem('ruang-muse.return')||'/';
  sessionStorage.removeItem('ruang-muse.return');
  const target=new URL(saved,location.origin);
  history.replaceState(null,'',target.origin===location.origin?target.pathname+target.search:'/');
 }
}
let refreshing;
export async function access(){
 const s=session();if(!s)throw Error('Masuk dengan Google terlebih dahulu.');
 if(s.expires_at>Date.now()/1000+60)return s.access_token;
 refreshing??=exchange('refresh_token',{refresh_token:s.refresh_token}).finally(()=>{refreshing=null});
 return (await refreshing).access_token;
}
export async function signout(){
 const s=session();sessionStorage.removeItem(authKey);sessionStorage.removeItem(verifierKey);
 if(s)await fetch(base+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+s.access_token}}).catch(()=>{});
}
export const snapshotURL=revision=>Number.isSafeInteger(revision)?endpoint+'?sinceRevision='+revision:endpoint;
// Paging web (tindak lanjut Fase 2, R-8): muat awal + sinkronisasi memakai
// halaman capped (?tail=1&limit=100) agar snapshot pemilik tidak lagi
// menarik seluruh riwayat tanpa batas. Server sudah mendukungnya sejak
// Fase 2 (backend/index.ts: tail/limit di GET /agent, /wait, /stream;
// pegawai default 100, pemilik tanpa batas bila limit tidak dikirim).
export const PAGE_LIMIT=100;
export async function apiPage({after=0,tail=false,limit=PAGE_LIMIT,sinceRevision}={}){
 const qs=new URLSearchParams();
 if(Number.isSafeInteger(after)&&after>0)qs.set('after',String(after));
 if(tail)qs.set('tail','1');
 if(Number.isSafeInteger(limit))qs.set('limit',String(limit));
 if(Number.isSafeInteger(sinceRevision))qs.set('sinceRevision',String(sinceRevision));
 const headers={apikey:key,Authorization:'Bearer '+await access()};
 const r=await fetch(endpoint+(qs.toString()?'?'+qs:''),{method:'GET',cache:'no-store',headers});
 const data=await r.json();
 if(!r.ok)throw Error(data.error||'Tidak dapat menyinkronkan ruang kerja.');
 return data;
}
export async function api(action,revision){
 const headers={apikey:key,Authorization:'Bearer '+await access()};
 if(action)headers['Content-Type']='application/json';
 const r=await fetch(snapshotURL(revision),{method:action?'POST':'GET',cache:'no-store',headers,body:action?JSON.stringify(action):undefined});const data=await r.json();
 if(!r.ok)throw Error(data.error||'Tidak dapat menyinkronkan ruang kerja.');return data;
}

// Klien Server-Sent Events (SSE) dengan header Authorization Bearer aman (tidak lewat query string).
// tail/limit diteruskan ke /stream agar tiap event membawa halaman capped, bukan snapshot penuh.
export async function connectStream({sinceRevision,tail=false,limit,onReady,onUpdate,onClose,signal}){
 const qs=new URLSearchParams();
 if(Number.isSafeInteger(sinceRevision))qs.set('sinceRevision',String(sinceRevision));
 if(tail)qs.set('tail','1');
 if(Number.isSafeInteger(limit))qs.set('limit',String(limit));
 const token=await access();
 const res=await fetch(endpoint+'/stream'+(qs.toString()?'?'+qs:''),{
  method:'GET',
  cache:'no-store',
  headers:{apikey:key,Authorization:'Bearer '+token,Accept:'text/event-stream'},
  signal
 });
 const ct=res.headers?.get?.('content-type')||'';
 if(!res.ok||!res.body||!ct.includes('text/event-stream'))throw Error('Stream sinkronisasi tidak tersedia ('+res.status+').');
 const reader=res.body.getReader(),dec=new TextDecoder();
 let buf='',eventName='message',dataLines=[];
 const flush=()=>{
  if(!dataLines.length){eventName='message';return}
  const raw=dataLines.join('\n');dataLines=[];
  let parsed=null;try{parsed=JSON.parse(raw)}catch{parsed=raw}
  if(eventName==='ready')onReady?.(parsed);
  else if(eventName==='update')onUpdate?.(parsed);
  else if(eventName==='reconnect')onClose?.('cycle');
  eventName='message';
 };
 while(true){
  const {done,value}=await reader.read();
  if(done)break;
  buf+=dec.decode(value,{stream:true});
  let idx;
  while((idx=buf.indexOf('\n'))>=0){
   const line=buf.slice(0,idx).replace(/\r$/,'');
   buf=buf.slice(idx+1);
   if(!line){flush();continue}
   if(line.startsWith(':'))continue;
   if(line.startsWith('event:'))eventName=line.slice(6).trim();
   else if(line.startsWith('data:'))dataLines.push(line.slice(5).trimStart());
  }
 }
 flush();
 onClose?.('eof');
}
