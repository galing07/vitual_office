import {readFile,writeFile,mkdir,readdir,copyFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {minifyByExt} from './minify.mjs';

// Single source of truth: sinkronkan aturan domain & validasi berkas dari backend/ ke dist/.
await copyFile('backend/team.js','dist/team.js');
await copyFile('backend/file-types.js','dist/file-types.js');

const mimeMap={
 js:'text/javascript; charset=utf-8',
 html:'text/html; charset=utf-8',
 css:'text/css; charset=utf-8',
 svg:'image/svg+xml; charset=utf-8',
 txt:'text/plain; charset=utf-8',
 webmanifest:'application/manifest+json; charset=utf-8',
};
const hashHex=buf=>createHash('sha256').update(buf).digest('hex');
const etagOf=buf=>'"'+hashHex(buf).slice(0,16)+'"';
const verOf=buf=>hashHex(buf).slice(0,10);

const rawAssets={};
const verMap={};
for(const name of await readdir('dist')){
 const ext=name.split('.').pop();
 if(!Object.hasOwn(mimeMap,ext))continue;
 const raw=await readFile('dist/'+name,'utf8');
 // S-3: minify JS/CSS di memori saat bundel dibangun (bukan di disk) — sumber
 // dist/ tetap terbaca, tes tetap berjalan di sumber asli, dan yang disajikan
 // worker adalah versi minify. `node scripts/minify.mjs --check` di
 // package.json build memverifikasi minifier sebelum langkah ini berjalan.
 rawAssets['/'+name]={ext,type:mimeMap[ext],raw:minifyByExt(name,raw)};
 verMap['/'+name]=verOf(rawAssets['/'+name].raw);
}
// S-4: font self-host (woff2 biner: base64 + decode saat tayang).
const binaryAssets={};
for(const f of await readdir('dist/fonts').catch(()=>[])){
 if(!f.endsWith('.woff2'))continue;
 const buf=await readFile('dist/fonts/'+f);
 verMap['/fonts/'+f]=verOf(buf);
 binaryAssets['/fonts/'+f]={buf,b64:buf.toString('base64')};
}

// Cache-busting otomatis berbasis content-hash TRANSITIF (3-pass fixpoint) pada bundel server
// sehingga bila sub-modul terdalam (mis. office-iso.js / meeting-canvas.js) berubah,
// hash ui.js di index.html otomatis ikut berubah & browser/Cloudflare selalu memuat versi terbaru!
const rewriteJsImports=(raw,map)=>raw.replace(/(from\s+['"]|import\s*\(\s*['"])(\.\/([a-zA-Z0-9._-]+\.js))(['"])/g,(full,pre,relPath,fileName,suf)=>{
 const v=map['/'+fileName];
 return v?`${pre}${relPath}?v=${v}${suf}`:full;
});
for(let pass=0;pass<3;pass++){
 for(const [file,item] of Object.entries(rawAssets)){
  if(item.ext!=='js')continue;
  verMap[file]=verOf(rewriteJsImports(item.raw,verMap));
 }
}
const assets={};
const bodies={};
for(const [file,item] of Object.entries(rawAssets)){
 if(file==='/index.html')continue; // HTML terakhir: butuh verMap final CSS/JS.
 let body=item.raw;
 if(item.ext==='js'){
  body=rewriteJsImports(item.raw,verMap);
 }else if(item.ext==='css'){
  // Samakan URL aset lokal di CSS (mis. font woff2) dengan hash versinya.
  body=body.replace(/url\(\s*(['"]?)(\/[a-zA-Z0-9._\/-]+\.(?:woff2|webp|svg|css|js))\1\s*\)/g,(full,q,p)=>{
   const v=verMap[p];
   return v?`url(${q}${p}?v=${v}${q})`:full;
  });
  verMap[file]=verOf(body); // hash final (sesudah URL font ditulis)
 }
 bodies[file]={type:item.type,body};
}
{
 // index.html: rujuk CSS/JS/font dengan hash finalnya.
 const item=rawAssets['/index.html'];
 let body=item.raw.replace(/(href|src)="\/([a-zA-Z0-9._\/-]+\.(?:css|js|webmanifest|woff2))"/g,(full,attr,fileName)=>{
  const v=verMap['/'+fileName];
  return v?`${attr}="/${fileName}?v=${v}"`:full;
 });
 bodies['/index.html']={type:item.type,body};
}
for(const [file,{type,body}] of Object.entries(bodies)){
 assets[file]={type,etag:etagOf(body),body};
}
for(const [file,{buf,b64}] of Object.entries(binaryAssets)){
 assets[file]={type:'font/woff2',encoded:true,etag:etagOf(buf),body:b64};
}

const handler=`
const assets=${JSON.stringify(assets)};
const decoded=new Map();
for(const [k,v] of Object.entries(assets)){
 if(v.encoded)decoded.set(k,Uint8Array.from(atob(v.body),c=>c.charCodeAt(0)));
}
const spaRoutes=new Set(['','/masuk','/koneksi','/ringkasan','/rapat','/ruang','/agenda','/tugas','/berkas','/tim','/drive']);
export default {async fetch(req,env){
 const url=new URL(req.url),path=url.pathname;
 const isSpa=spaRoutes.has(path.replace(/\\/$/,''));
 const file=isSpa?'/index.html':path;
 const asset=Object.hasOwn(assets,file)?assets[file]:null;
 if(!asset||!['GET','HEAD'].includes(req.method))return new Response('Tidak ditemukan.',{status:404});
 const versioned=!isSpa&&url.searchParams.has('v');
 const cacheCtrl=file==='/index.html'
  ?'no-cache, no-store, must-revalidate'
  :(versioned?'public, max-age=31536000, immutable':'no-cache, must-revalidate');
 const headers={
  'Content-Type':asset.type,
  'ETag':asset.etag,
  'Cache-Control':cacheCtrl,
  ...(versioned?{}:{'CDN-Cache-Control':'no-store'}),
  'X-Content-Type-Options':'nosniff',
  'X-Frame-Options':'SAMEORIGIN',
  'Referrer-Policy':'strict-origin-when-cross-origin',
  ...(file==='/index.html'?{'X-Robots-Tag':'noindex, nofollow'}:{})
 };
 if(req.headers?.get?.('if-none-match')===asset.etag){
  return new Response(null,{status:304,headers});
 }
 return new Response(req.method==='HEAD'?null:(asset.encoded?decoded.get(file):asset.body),{headers});
}};`;
await mkdir('dist/server',{recursive:true});
await writeFile('dist/server/index.js',handler);
