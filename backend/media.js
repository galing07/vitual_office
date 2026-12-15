import {describe,formats,maxBytes} from './file-types.js';
import {change} from './team.js';
const bucket='ruang-muse-media-v1',day=86400000;
export function requireRoom(s,actor,id,task){
 const r=s.rooms.find(r=>r.id===id);
 if(!r||(actor!=='owner'&&!r.members.includes(actor)))throw Error('Akses ruang ditolak.');
 if(task&&!s.tasks.some(t=>t.id===task&&t.room===id))throw Error('Tugas tidak ada di ruang ini.');
}
export function mediaStore(base,admin){
 const root=base+'/storage/v1', auth={apikey:admin,Authorization:'Bearer '+admin};
 async function request(path,method='GET',body){
  const r=await fetch(root+path,{method,headers:{...auth,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
  if(!r.ok)throw Error('Penyimpanan berkas belum dapat menyelesaikan operasi ('+r.status+').');
  return r.json();
 }
 async function ensureBucket(){
  const r=await fetch(root+'/bucket/'+bucket,{headers:auth});if(r.ok){const b=await r.json();if(b.public)throw Error('Penyimpanan harus privat.');return}
  await r.body?.cancel();
  try{await request('/bucket','POST',{id:bucket,name:bucket,public:false,file_size_limit:maxBytes,allowed_mime_types:[...new Set(Object.values(formats))]})}
  catch(e){const again=await request('/bucket/'+bucket);if(again.public!==false)throw e}
 }
 function signedURL(path){const full=new URL(path.startsWith('/storage/v1/')?path:root+'/'+path.replace(/^\//,''),base);if(full.origin!==new URL(base).origin)throw Error('Alamat penyimpanan tidak sah.');return full.href}
 return {
  async upload(path){await ensureBucket();const r=await request('/object/upload/sign/'+bucket+'/'+path,'POST',{expiresIn:3600});return signedURL(r.url)},
  async inspect(path,meta){
   const r=await fetch(root+'/object/authenticated/'+bucket+'/'+path,{headers:{...auth,Range:'bytes=0-0'}});
   const size=Number(r.status===206?r.headers.get('content-range')?.split('/').pop():r.headers.get('content-length'));
   const mime=r.headers.get('content-type')?.split(';')[0];await r.body?.cancel();
   if(!r.ok||size!==meta.size||mime!==meta.mime)throw Error('Unggahan belum lengkap atau tipe berkas berbeda.');
  },
  async download(path){const r=await request('/object/sign/'+bucket+'/'+path,'POST',{expiresIn:900});return signedURL(r.signedURL)},
  async clean(paths){if(paths.length)await request('/object/'+bucket,'DELETE',{prefixes:paths})}
 };
}
export async function handleMedia({s,a,actor,scope,store,drive,save,now=Date.now()}){
 const pending=s.uploads??=[],messages=s.messages;
 const findFile=id=>messages.find(m=>m.file?.id===id);
 const object=(who,fileId)=>scope+'/'+who+'/'+fileId;
 if(a.type==='openFile'){
  const m=findFile(a.fileId);if(!m)throw Error('Berkas tidak ditemukan.');requireRoom(s,actor,m.room);
  return {url:await store.download(object(m.actor,m.file.id)),file:m.file,expiresIn:900};
 }
 if(a.type==='prepareFile'){
  const meta=describe(a.name,a.size);requireRoom(s,actor,a.room,a.task);
  const done=messages.find(m=>m.actor===actor&&m.file?.uploadId===a.requestId);
  if(done){if(done.room!==a.room||done.file.name!==meta.name||done.file.size!==meta.size||(done.task||null)!==(a.task||null))throw Error('ID unggahan telah digunakan.');return {published:true,file:done.file}}
  const expired=pending.filter(x=>now-x.touched>day);
  s.uploads=pending.filter(x=>now-x.touched<=day);
  let record=s.uploads.find(x=>x.actor===actor&&x.uploadId===a.requestId);
  if(!record){
   if(s.uploads.length>=64)throw Error('Terlalu banyak unggahan tertunda.');
   record={...meta,...(drive?{provider:'drive'}:{}),id:crypto.randomUUID(),actor,uploadId:a.requestId,room:a.room,task:a.task||null};s.uploads.push(record);
  }else if(record.name!==meta.name||record.size!==meta.size||record.room!==a.room||record.task!==(a.task||null))throw Error('ID unggahan telah digunakan.');
  record.touched=now;if(!await save())return null;
  if(expired.length)await store.clean(expired.filter(x=>x.provider!=='drive').map(x=>object(x.actor,x.id))).catch(()=>console.error('media cleanup failed'));
  if(record.provider==='drive'){
   if(!drive)throw Error('Hubungkan kembali Google Drive.');
   return {fileId:record.id,provider:'drive',method:'PUT',contentType:record.mime,...await drive.prepare(record)};
  }
  return {fileId:record.id,uploadUrl:await store.upload(object(actor,record.id)),method:'PUT',contentType:record.mime};
 }
 const done=findFile(a.fileId);
 if(done){requireRoom(s,actor,done.room);if(done.actor!==actor)throw Error('Unggahan bukan milik pengirim.');return {published:true,file:done.file}}
 const p=pending.find(p=>p.id===a.fileId&&p.actor===actor);
 if(!p||now-p.touched>day)throw Error('Unggahan tidak ditemukan atau kedaluwarsa.');requireRoom(s,actor,p.room,p.task);
 const caption=a.body||p.name;
 change(s,{type:'message',room:p.room,task:p.task,body:caption,mentions:a.mentions||[]},actor);
 let driveId;
 if(p.provider==='drive'){if(!drive)throw Error('Hubungkan kembali Google Drive.');driveId=await drive.inspect(p)}else await store.inspect(object(actor,p.id),p);
 const file={...(driveId?{driveId}:{}),id:p.id,name:p.name,size:p.size,mime:p.mime,uploadId:p.uploadId};
 messages.at(-1).file=file;s.uploads=pending.filter(x=>x.id!==p.id);
 if(!await save())return null;
 return {published:true,file};
}
