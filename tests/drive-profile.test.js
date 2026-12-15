import test from 'node:test';
import assert from 'node:assert/strict';
import {fresh,snapshot,change} from '../dist/team.js';
import {seedStudio} from '../backend/connector.js';
import {seal,unseal,archive,directDrive,driveAction,driveRedirect,redirect,syncDrive} from '../backend/google-drive.js';
import {handleMedia} from '../backend/media.js';

test('Brief kerja bertahan setelah aktivasi, khusus pegawai, dan mengikuti revisi pemilik',()=>{
 const local=fresh(3),m=local.members[0],peer=local.members[1].id;
 change(local,{type:'member',id:m.id,name:m.name,role:m.role,brief:m.brief,memory:'Informasi khusus',instructions:'Tunggu persetujuan',style:'Ringkas'});
 const s=seedStudio(fresh,{profiles:local.members,groups:[],name:'Studio Uji'});
 assert.equal(snapshot(s,m.id).workInstructions.memory,'Informasi khusus');
 assert(!JSON.stringify(snapshot(s,peer)).includes('Informasi khusus'));
 assert(!JSON.stringify(archive(s)).includes('Informasi khusus'));
 change(s,{type:'member',id:m.id,name:m.name,role:'Editor',brief:'Reviu video'});
 assert.equal(snapshot(s,m.id).workInstructions.style,'Ringkas');
 assert.equal(snapshot(s,m.id).workInstructions.revision,2);
 assert.throws(()=>change(s,{type:'member',id:m.id,name:'Saya',role:'Editor',brief:'X'},peer));
});

test('Google OAuth memakai persetujuan offline, PKCE, state dan rahasia terikat studio',async()=>{
 let row;
 const ctx={studio:'studio-a',secret:'sample',read:async()=>row,db:async()=>{row={}},patch:async body=>{Object.assign(row,body);return [row]}};
 const login=await driveAction(ctx,{type:'driveConnect',clientId:'123-example.apps.googleusercontent.com',clientSecret:'test-secret',folderName:'Studio'},'Studio');
 const uri=new URL(login.url);
 assert.equal(uri.searchParams.get('scope'),'https://www.googleapis.com/auth/drive.file');
 assert.equal(uri.searchParams.get('code_challenge_method'),'S256');
 assert.equal(uri.searchParams.get('redirect_uri'),redirect);
 assert.equal(uri.searchParams.get('access_type'),'offline');
 assert(!login.url.includes('test-secret')); assert(!JSON.stringify(row).includes('test-secret'));
 await assert.rejects(driveAction(ctx,{type:'driveFinish',code:'code',state:'different'}));
 await assert.rejects(unseal('sample','studio-b',row.pending.box));
 const grant=await seal('sample','drive-read',{until:123});
 await assert.rejects(unseal('sample','studio-a',grant));
});

test('OAuth Drive memilih origin yang diizinkan dan mempertahankan callback saat bertukar kode',async t=>{
 const current='https://studio.example.com',legacy=new URL(redirect).origin;
 const callback=driveRedirect(current,[current,legacy]);
 assert.equal(callback,current+'/drive');
 assert.equal(driveRedirect(legacy,[current,legacy]),redirect);
 assert.equal(driveRedirect('https://contoh.invalid',[current,legacy]),null);
 assert.equal(driveRedirect(current+'/drive',[current]),null);
 let row;
 const ctx={studio:'studio-uji',secret:'sample',read:async()=>row,db:async()=>{row={folder:'folder123',archive_id:'archive123'}},patch:async body=>{Object.assign(row,body);return [row]}};
 const action={type:'driveConnect',clientId:'123-example.apps.googleusercontent.com',clientSecret:'test-secret'};
 await assert.rejects(driveAction(ctx,action,'Studio',null),/belum diizinkan/);
 const url=new URL((await driveAction(ctx,action,'Studio',callback)).url);
 assert.equal(url.searchParams.get('redirect_uri'),callback);
 const finish={type:'driveFinish',state:url.searchParams.get('state'),code:'test-code'};
 await assert.rejects(driveAction(ctx,finish,'Studio',redirect),/alamat studio yang memulainya/);
 t.mock.method(globalThis,'fetch',async(input,options)=>{
  if(new URL(input).host==='oauth2.googleapis.com'){
   assert.equal(options.body.get('redirect_uri'),callback);
   return Response.json({access_token:'test-access',refresh_token:'test-refresh'});
  }
  return Response.json({id:'folder123',name:'Studio',mimeType:'application/vnd.google-apps.folder',capabilities:{canAddChildren:true}});
 });
 assert.deepEqual(await driveAction(ctx,finish,'Studio',callback),{connected:true});
});

test('Unggahan Drive melewati storage studio dan baru terbit setelah Google mengonfirmasi metadata',async t=>{
 const s=fresh(3),actor=s.members[0].id;
 let exists=false,plan,remoteUploads=0,normalStorage=0;
 const ctx={studio:'example',where:'?studio=eq.example',read:async()=>({credentials:'sealed',folder:'folder123'}),access:async()=> 'google-token',db:async(table,where,method,body)=>{if(method==='POST')plan=body;return plan?[plan]:[]}};
 t.mock.method(globalThis,'fetch',async(url,init={})=>{
  const u=new URL(url);
  assert.equal(init.headers.Authorization,'Bearer google-token');
  if(u.pathname.endsWith('generateIds'))return Response.json({ids:['file123']});
  if(u.pathname.startsWith('/upload/')){remoteUploads++;return new Response(null,{headers:{location:'https://www.googleapis.com/upload/drive/v3/files?upload_id=test'}})}
  return exists?Response.json({id:'file123',size:'4',mimeType:'text/plain'}):new Response(null,{status:404});
 });
 const drive=await directDrive(ctx);
 const store={upload(){normalStorage++;throw Error()},inspect(){normalStorage++;throw Error()}};
 let state=s;
 const op=async a=>{const next=structuredClone(state);return handleMedia({s:next,scope:'example',store,drive,actor,a,save:async()=>{state=next;return true}})};
 const request={type:'prepareFile',room:'studio',name:'hasil.txt',size:4,requestId:crypto.randomUUID()};
 const p=await op(request);assert.equal(p.provider,'drive');assert.equal(remoteUploads,1);
 await assert.rejects(op({type:'publishFile',fileId:p.fileId}));assert.equal(state.messages.length,0);
 exists=true;assert((await op(request)).uploaded);
 const f=await op({type:'publishFile',fileId:p.fileId});assert.equal(f.file.driveId,'file123');
 assert.equal(state.messages.length,1);assert.equal(normalStorage,0);
});

test('Migrasi arsip tidak melepas salinan awal jika checksum Drive berbeda',async t=>{
 const owner=crypto.randomUUID(),id=crypto.randomUUID(),ws={revision:1,document:fresh(3)};
 ws.document.messages.push({actor:'owner',room:'studio',file:{id,name:'brief.txt',size:2,mime:'text/plain'}});
 const ctx={studio:'muse_workspaces/'+owner,where:'?studio=eq.studio',patch:async body=>{
  if(body.started)return [{folder:'folder1',archive_id:'archive1'}];
  assert.match(body.error,/belum cocok/);return [];
 },access:async()=> 't',db:async table=>table==='muse_workspaces'?[ws]:[{remote_id:'file-id'}]};
 t.mock.method(globalThis,'fetch',async url=>String(url).startsWith('https://www.googleapis.com/')?Response.json({size:2,mimeType:'text/plain',sha256Checksum:'different'}):new Response('AB'));
 let deleted=false;
 assert(await syncDrive(ctx,'lease',{download:async()=>'https://example.test/old',clean:async()=>{deleted=true}}));
 assert.equal(deleted,false);assert.equal(ws.document.messages[0].file.driveId,undefined);
});
