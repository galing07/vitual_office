import {describe} from './file-types.js';
import {base} from './auth.js';
export function sizeLabel(bytes){return bytes<1048576?Math.max(1,Math.ceil(bytes/1024))+' KB':(bytes/1048576).toLocaleString('id-ID',{maximumFractionDigits:1})+' MiB'}
export function storageURL(value){
 const url=new URL(value);
 if(url.origin!==base||(!url.pathname.startsWith('/storage/v1/object/')&&url.pathname!=='/functions/v1/muse-team/drive-file'))throw Error('Alamat berkas tidak sah.');
 return url;
}
export async function uploadFile(api,file,room,task,body,requestId,hooks={}){
 const meta=describe(file.name,file.size);
 const p=await api({type:'prepareFile',name:meta.name,size:meta.size,room,task,requestId});
 if(p.published)return;
 if(!p.uploaded){
 const target=p.provider==='drive'?new URL(p.uploadUrl):storageURL(p.uploadUrl);
 if(p.provider==='drive'&&(target.origin!=='https://www.googleapis.com'||!target.pathname.startsWith('/upload/drive/')))throw Error('Alamat unggahan Drive tidak sah.');
 await putBytes(target,file,p.contentType,hooks);
 }
 await api({type:'publishFile',requestId:crypto.randomUUID(),fileId:p.fileId,body});
}
// PUT dengan progres + pembatalan (T-03). Di luar peramban (mis. Node) pakai fetch tanpa progres.
function putBytes(target,file,contentType,hooks){
 if(typeof XMLHttpRequest==='undefined')return putFetch(target,file,contentType);
 return new Promise((resolve,reject)=>{
  const xhr=new XMLHttpRequest();
  xhr.open('PUT',target.href);
  xhr.setRequestHeader('Content-Type',contentType);
  xhr.upload.onprogress=e=>{if(e.lengthComputable)hooks.onProgress?.(e.loaded,e.total)};
  xhr.onload=()=>{
   // F-07: XHR tidak punya opsi redirect:'error' (tidak seperti fetch di
   // putFetch). URL target sudah divalidasi SEBELUM dikirim (storageURL /
   // pemeriksaan origin googleapis.com di uploadFile), jadi redirect hanya
   // bisa diterbitkan penyedia storage terpercaya itu sendiri. Sebagai
   // pengaman, tolak hasil bila respons akhir berasal dari origin lain —
   // dicek di sini karena tubuh berkas sudah terkirim ke tujuan redirect,
   // sehingga pemeriksaan ini deteksi, bukan pencegahan. Mengembalikan ke
   // redirect:'error' akan mematikan progres + pembatalan (T-03).
   if(xhr.responseURL){let final;try{final=new URL(xhr.responseURL)}catch{}if(final&&final.origin!==target.origin)return reject(Error('Unggahan dialihkan ke alamat tak dikenal. Hasil unggahan ditolak.'))}
   if(xhr.status>=200&&xhr.status<300)return resolve();
   let reason={};try{reason=JSON.parse(xhr.responseText||'{}')}catch{}
   if(xhr.status===409||/duplicate|already exists/i.test([reason.error,reason.message].join(' ')))return resolve();
   reject(Error('Unggah gagal ('+xhr.status+'). Berkas belum dikirim.'));
  };
  xhr.onerror=()=>reject(Error('Unggahan terputus. Periksa koneksi internet Anda, lalu coba lagi.'));
  xhr.onabort=()=>reject(Error('Unggahan dibatalkan.'));
  hooks.onCancel?.(()=>xhr.abort());
  xhr.send(file);
 });
}
async function putFetch(target,file,contentType){
 const uploaded=await fetch(target,{method:'PUT',credentials:'omit',redirect:'error',headers:{'Content-Type':contentType},body:file});
 if(!uploaded.ok){
  const reason=await uploaded.json().catch(()=>({}));
  if(uploaded.status!==409&&!/duplicate|already exists/i.test([reason.error,reason.message].join(' ')))throw Error('Unggah gagal ('+uploaded.status+'). Berkas belum dikirim.');
 }
}
