import {createHash} from 'node:crypto';
import {corsHeaders} from './security.js';
const google='https://www.googleapis.com';
const files=google+'/drive/v3/files';
const scope='https://www.googleapis.com/auth/drive.file';
export const site=globalThis.Deno?.env?.get('APP_ORIGIN') || 'https://alt.studio.example.com';
export const redirect=site+'/drive';
const additionalOrigins=(globalThis.Deno?.env?.get('APP_ALLOWED_ORIGINS')||'').split(',').map(value=>value.trim());
// S-02: daftar origin yang diizinkan untuk CORS + OAuth Drive.
// Dipakai backend/index.ts (semua daun JSON) dan serveFile di bawah.
export function allowedOrigins(){
 return [site,...additionalOrigins].filter(Boolean);
}
export function driveRedirect(requestOrigin, allowedOrigins=[site,...additionalOrigins]){
 if(!requestOrigin)return redirect;
 if(!allowedOrigins.includes(requestOrigin))return null;
 try{
  const url=new URL(requestOrigin);
  return url.protocol==='https:'&&url.origin===requestOrigin?url.origin+'/drive':null;
 }catch{return null}
}
const enc=new TextEncoder();
const encode=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const decode=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const digest=async value=>encode(await crypto.subtle.digest('SHA-256',enc.encode(value)));
const googleId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{5,200}$/.test(id);
export async function seal(secret,purpose,value){
 const key=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',enc.encode('drive-v1:'+secret)),{name:'AES-GCM'},false,['encrypt','decrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 return encode(iv)+'.'+encode(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(purpose)},key,enc.encode(JSON.stringify(value))));
}
export async function unseal(secret,purpose,value){
 const [iv,data]=value.split('.');
 const key=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',enc.encode('drive-v1:'+secret)),{name:'AES-GCM'},false,['decrypt']);
 return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(iv),additionalData:enc.encode(purpose)},key,decode(data))));
}
async function tokenExchange(body){
 const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams(body)});
 if(!r.ok){await r.body?.cancel();throw Error('Google menolak izin. Periksa kredensial, akun uji, dan alamat pengalihan lalu hubungkan ulang.')}
 return r.json();
}
async function googleFetch(token,url,init={}){
 return fetch(url,{...init,headers:{...init.headers,Authorization:'Bearer '+token}});
}
async function jsonResult(r){
 if(!r.ok){await r.body?.cancel();throw Error('Google Drive belum menyelesaikan operasi (HTTP '+r.status+'). Periksa izin folder dan kuota Drive.')}
 return r.json();
}
const generateId=async token=>(await jsonResult(await googleFetch(token,files+'/generateIds?count=1&space=drive'))).ids[0];
const metadata=async(token,id)=>jsonResult(await googleFetch(token,files+'/'+id+'?supportsAllDrives=true&fields=id,name,size,mimeType,sha256Checksum,trashed,parents,capabilities(canAddChildren)'));
const bodyJSON=obj=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(obj)});
async function makeFolder(token,name,parent){
 if(parent){
  if(!googleId(parent))throw Error('ID folder tidak sah.');
  const f=await metadata(token,parent);
  if(f.trashed||f.mimeType!=='application/vnd.google-apps.folder'||!f.capabilities?.canAddChildren)throw Error('Folder belum dapat digunakan oleh aplikasi.');
  return f;
 }
 return jsonResult(await googleFetch(token,files+'?fields=id,name',bodyJSON({name,mimeType:'application/vnd.google-apps.folder'})));
}
export function driveContext(studio,db,secret,fallbackSecret=''){
 const where='?studio=eq.'+encodeURIComponent(studio);
 const links=(suffix='',method='GET',body)=>db('muse_drive_links',where+suffix,method,body);
 const patch=(body,extra='')=>links(extra,'PATCH',body);
 const read=async()=>(await links())[0];
 const openSecret=async(purpose,box)=>{
  try{return await unseal(secret,purpose,box)}
  catch(err){if(fallbackSecret&&fallbackSecret!==secret)return unseal(fallbackSecret,purpose,box);throw err}
 };
 const access=async row=>{
  const cred=await openSecret(studio,row.credentials);
  return (await tokenExchange({...cred,grant_type:'refresh_token'})).access_token;
 };
 return {studio,secret,fallbackSecret,openSecret,db,where,links,patch,read,access};
}
export async function driveAction(ctx,action,title,redirectUri=redirect){
 const {studio,secret,db,read,patch}=ctx;
 let row=await read();
 if(action.type==='driveStatus')return {connected:!!row?.credentials,folder:row?.folder,name:row?.folder_name,lastSync:row?.last_sync,error:row?.error,redirectUri};
 if(action.type==='driveConnect'){
  if(!redirectUri)throw Error('Alamat studio ini belum diizinkan untuk OAuth Drive. Periksa APP_ORIGIN dan APP_ALLOWED_ORIGINS di Supabase.');
  const client_id=String(action.clientId||'').trim(),client_secret=String(action.clientSecret||'').trim();
  if(!/^[\w.-]{3,180}\.apps\.googleusercontent\.com$/.test(client_id)||!client_secret||client_secret.length>300)throw Error('Isi OAuth client ID dan client secret aplikasi web Google.');
  const state=encode(crypto.getRandomValues(new Uint8Array(32))),verifier=encode(crypto.getRandomValues(new Uint8Array(48)));
  const pending={nonce:await digest(state),until:Date.now()+600000,box:await seal(secret,studio,{client_id,client_secret,verifier,redirectUri,folder:row?.folder||String(action.folderId||'').trim(),name:String(action.folderName||title).trim().slice(0,110)})};
  if(!row)await db('muse_drive_links','','POST',{studio});
  await patch({pending});
  const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search=new URLSearchParams({client_id,redirect_uri:redirectUri,response_type:'code',scope,state,access_type:'offline',prompt:'consent select_account',code_challenge:await digest(verifier),code_challenge_method:'S256'}).toString();
  return {url:url.href};
 }
 if(action.type==='driveFinish'){
  const nonce=await digest(String(action.state||''));
  if(!row?.pending||row.pending.nonce!==nonce||row.pending.until<Date.now()||!action.code)throw Error('Izin Google kedaluwarsa. Mulai koneksi kembali.');
  const p=ctx.openSecret?await ctx.openSecret(studio,row.pending.box):await unseal(secret,studio,row.pending.box);
  const initiatedRedirect=p.redirectUri||redirect;
  if(redirectUri!==initiatedRedirect)throw Error('Selesaikan koneksi Drive dari alamat studio yang memulainya.');
  const claimed=await patch({pending:null},'&pending->>nonce=eq.'+nonce);
  if(!claimed.length)throw Error('Permintaan izin sudah diproses.');
  const res=await tokenExchange({client_id:p.client_id,client_secret:p.client_secret,code:action.code,code_verifier:p.verifier,grant_type:'authorization_code',redirect_uri:initiatedRedirect});
  if(!res.refresh_token)throw Error('Izin akses latar belakang belum diberikan oleh Google.');
  const folder=await makeFolder(res.access_token,p.name,p.folder);
  const credentials=await seal(secret,studio,{client_id:p.client_id,client_secret:p.client_secret,refresh_token:res.refresh_token});
  await patch({credentials,folder:folder.id,folder_name:folder.name,archive_id:row.archive_id||await generateId(res.access_token),next_try:new Date().toISOString(),error:null,last_revision:-1});
  return {connected:true};
 }
 if(action.type==='driveRetry'){if(!row?.credentials)throw Error('Hubungkan Drive dahulu.');await patch({next_try:new Date().toISOString(),last_revision:-1});return {queued:true}}
 throw Error('Operasi penyimpanan tidak dikenal.');
}
export function archive(s){
 const members=s.members.map(({id,name,nickname,role,brief,active})=>({id,name,nickname,role,brief,active}));
 const messages=s.messages.map(({file,...msg})=>({...msg,...(file?{file:{id:file.id,name:file.name,size:file.size,mime:file.mime,driveId:file.driveId||null}}:{})}));
 return {studio:s.name,members,rooms:s.rooms,tasks:s.tasks,schedules:s.schedules||[],messages};
}
async function ensureRemoteId(ctx,token,fileId){
 const read=()=>ctx.db('muse_drive_files',ctx.where+'&local_id=eq.'+fileId);
 let [plan]=await read();
 if(!plan){
  await ctx.db('muse_drive_files','','POST',{studio:ctx.studio,local_id:fileId,remote_id:await generateId(token)});
  [plan]=await read();
 }
 return plan.remote_id;
}
export async function directDrive(ctx,browserOrigin=site){
 const row=await ctx.read();
 if(!row?.credentials)return null;
 let access;
 const getToken=()=>access??=ctx.access(row);
 const uploadOrigin=allowedOrigins().includes(browserOrigin)?browserOrigin:site;
 return {
  async prepare(p){
   const token=await getToken(),id=await ensureRemoteId(ctx,token,p.id);
   const remote=await exists(token,id);
   if(remote){
    if(Number(remote.size)!==p.size||remote.mimeType!==p.mime)throw Error('Berkas Drive berbeda dari permintaan.');
    return {uploaded:true};
   }
   return {uploadUrl:await uploadSession(token,id,row.folder,p.name,p.mime,p.size,false,uploadOrigin)};
  },
  async inspect(p){
   const token=await getToken(),id=await ensureRemoteId(ctx,token,p.id);
   const f=await metadata(token,id);
   if(f.trashed||Number(f.size)!==p.size||f.mimeType!==p.mime)throw Error('Unggahan Google Drive belum lengkap.');
   return id;
  }
 };
}
async function uploadSession(token,id,folder,name,mime,length,overwrite,browserOrigin=false){
 const base=google+'/upload/drive/v3/files';
 const originHeader=browserOrigin===true?site:typeof browserOrigin==='string'&&browserOrigin?browserOrigin:'';
 const init=await googleFetch(token,base+(overwrite?'/'+id:'')+'?uploadType=resumable&supportsAllDrives=true',{
  method:overwrite?'PATCH':'POST',headers:{...(originHeader?{Origin:originHeader}:{}),'Content-Type':'application/json','X-Upload-Content-Type':mime,'X-Upload-Content-Length':String(length)},
  body:JSON.stringify(overwrite?{name}:{id,name,mimeType:mime,parents:[folder]})
 });
 if(!init.ok){await init.body?.cancel();throw Error('Drive gagal menyiapkan unggahan (HTTP '+init.status+').')}
 const target=new URL(init.headers.get('location'));
 if(target.origin!==google)throw Error('Alamat unggahan Google tidak sah.');
 return target.href;
}
async function upload(token,id,folder,name,mime,length,stream,overwrite){
 const target=await uploadSession(token,id,folder,name,mime,length,overwrite);
 const r=await fetch(target,{method:'PUT',headers:{'Content-Type':mime,'Content-Length':String(length)},body:stream,duplex:'half'});
 return jsonResult(r);
}
async function exists(token,id){
 const r=await googleFetch(token,files+'/'+id+'?supportsAllDrives=true&fields=id,size,mimeType,sha256Checksum,trashed');
 if(r.status===404){await r.body?.cancel();return null}
 const item=await jsonResult(r);if(item.trashed)throw Error('Berkas tujuan ada di sampah Google Drive. Pulihkan dahulu.');return item;
}
export async function syncDrive(ctx,lease,store){
 const {studio,patch,access,db,where}=ctx;
 const guard='&lease=eq.'+lease;
 const [row]=await patch({started:true},guard+'&started=eq.false&lease_until=gt.'+encodeURIComponent(new Date().toISOString()));
 if(!row)return false;
 try{
  const [table,owner]=studio.split('/');
  const ownerWhere='?owner_id=eq.'+owner;
  const [ws]=await db(table,ownerWhere);
  const s=ws.document;
  let revision=ws.revision;
  let syncMark=Number.isSafeInteger(ws.content_version)?ws.content_version:revision;
  const backlog=s.messages.filter(m=>m.file&&(!m.file.driveId||m.file.staged));
  const initialData=JSON.stringify(archive(s),null,2),initialHash=await digest(initialData);
  // Optimasi penting: jika tidak ada berkas tertunda DAN isi arsip belum berubah
  // (mis. revision naik hanya karena heartbeat lastSeen), JANGAN tukar token OAuth Google!
  if(!backlog.length&&row.last_digest===initialHash){
   await patch({last_revision:syncMark,error:null,lease:null,lease_until:null,next_try:new Date().toISOString()},guard);
   return true;
  }
  const token=await access(row);
  const save=async()=>{
   const updated=await db(table,ownerWhere+'&revision=eq.'+revision,'PATCH',{document:s,revision:revision+1});
   if(!updated.length)throw Error('Ruang berubah saat sinkronisasi. Sistem mencoba lagi.');
   revision++;
   syncMark=Number.isSafeInteger(updated[0]?.content_version)?updated[0].content_version:revision;
  };
  for(const msg of backlog.slice(0,3)){
   const f=msg.file,path=studio+'/'+msg.actor+'/'+f.id;
   if(!f.driveId){
    const remoteId=await ensureRemoteId(ctx,token,f.id);
    let remote=await exists(token,remoteId);
    const signed=await store.download(path),source=await fetch(signed);
    if(!source.ok||!source.body){await source.body?.cancel();throw Error('Bahan unggahan belum dapat dibaca.')}
    const hash=createHash('sha256');
    if(!remote){
     const checked=source.body.pipeThrough(new TransformStream({transform(bytes,out){hash.update(bytes);out.enqueue(bytes)}}));
     await upload(token,remoteId,row.folder,f.name,f.mime,f.size,checked,false);
     remote=await metadata(token,remoteId);
    }else{
     for await(const bytes of source.body)hash.update(bytes);
    }
    if(Number(remote.size)!==f.size||remote.mimeType!==f.mime||remote.sha256Checksum!==hash.digest('hex'))throw Error('Salinan Drive belum cocok dengan berkas asal.');
    f.driveId=remoteId;f.staged=true;await save();
   }
   await store.clean([path]);delete f.staged;await save();
  }
  const data=backlog.length?JSON.stringify(archive(s),null,2):initialData;
  const hash=backlog.length?await digest(data):initialHash;
  if(row.last_digest!==hash){
   const bytes=enc.encode(data);
   await upload(token,row.archive_id,row.folder,'Aktivitas studio.json','application/json',bytes.length,bytes,!!(await exists(token,row.archive_id)));
  }
  await patch({last_revision:backlog.length>3?-1:syncMark,last_digest:hash,last_sync:new Date().toISOString(),error:null,lease:null,lease_until:null,next_try:new Date().toISOString()},guard);
 }catch(e){
  await patch({error:e.message.slice(0,210),lease:null,lease_until:null,next_try:new Date(Date.now()+120000).toISOString()},guard);
 }
 return true;
}
export async function serveFile(ctx,params,req){
 const grant=ctx.openSecret?await ctx.openSecret('drive-read',params.get('grant')||''):await unseal(ctx.secret,'drive-read',params.get('grant')||'');
 if(!grant||grant.studio!==ctx.studio||!Number.isSafeInteger(grant.until)||grant.until<Date.now()||!googleId(grant.id))throw Error('Tautan berkas kedaluwarsa.');
 const row=await ctx.read(),token=await ctx.access(row),range=req.headers.get('range');
 const response=await googleFetch(token,files+'/'+grant.id+'?alt=media&supportsAllDrives=true',{headers:range?{Range:range}:{}});
 // S-02: CORS drive-file memakai allowlist yang sama (bukan '*').
 // Pemutaran media tidak butuh CORS (dipakai sebagai src <img>/<video>/
 // <audio> di dist/ui.js showFile), jadi allowlist aman di sini.
 const h=new Headers({...corsHeaders(req.headers.get('origin'),allowedOrigins()),'Cache-Control':'private, no-store','Content-Type':grant.mime,'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Accept-Ranges':'bytes'});
 for(const key of ['Content-Length','Content-Range'])if(response.headers.has(key))h.set(key,response.headers.get(key));
 const inline=/^(image|audio|video)\//.test(grant.mime)&&!params.has('download');
 h.set('Content-Disposition',(inline?'inline':'attachment')+"; filename*=UTF-8''"+encodeURIComponent(grant.name).replace(/'/g,'%27'));
 if(!response.ok&&response.status!==416){await response.body?.cancel();throw Error('Google Drive belum dapat membuka berkas.')}
 return new Response(response.body,{status:response.status,headers:h});
}
