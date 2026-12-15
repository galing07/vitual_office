import { fresh, change, snapshot, extractSmartMentions, synthesizeMeetingConclusion } from "./team.js";

import {verifyOwner} from "./bridge.js";
import {driveContext,driveAction,driveRedirect,syncDrive,serveFile,seal,directDrive,allowedOrigins} from './google-drive.js';
import {handleMedia,mediaStore,requireRoom} from "./media.js";
import publicKey from "./owner-key.js";
import {connectorSpec,seedStudio} from "./connector.js";
import {parseOwnerEmails,ownerAllowed,parseWebhookAllowedHosts,allowedOrigin,corsHeaders,tokenExpiry,employeeTokenStatus,validISODate,messageLimitReached,sha256Hex,constantTimeEqual,trimReceipts,validWebhookUrl,resolveAndVerifyWebhookHost,TOKEN_TTL_MS} from "./security.js";
import {publishStudioEvent,classifyActionEvent,dispatchWebhooks,deliverSignedWebhook,acquireRealtimeSlot,sharedRevisionProbe,waitForStudioChange,createStudioStream,recordConnectionEvent,getStudioDiagnostics,canPingHeartbeat,acquireInboundSlot,recordWebhookDelivery,getStudioWebhookLogs,WEBHOOK_FORMATS,LAST_SEEN_BEAT_MS} from "./realtime.js";
import {aiEnginePublicStatus,planAutoExecutions,runAutoWave,runSelfUpgradeForMember,generatePlaybookSmart,orchestrateGoalSmart,runSmartLocalWave} from "./ai-engine.js";
import {validTelegramToken,normalizeTelegramChatIds,normalizeTelegramMirrorMode,escapeTgHtml,bytesToBase64,mediaMethodForMime,downloadTelegramFile,getTelegramBotInfo,setTelegramWebhook,deleteTelegramWebhook,setTelegramCommands,getTelegramWebhookInfo,sendTelegramChatAction,answerTelegramCallback,sendTelegramHtml,sendTelegramMedia,sendTelegramPosterSvg,dispatchTelegramMessages,recordTelegramMessageLinks,buildMenuKeyboard,buildTaskReviewKeyboard,handleTelegramUpdate} from "./telegram.js";

// S-06 — KEPUTUSAN verify_jwt=false (lihat scripts/prepare-deploy.mjs):
// gateway Supabase TIDAK memvalidasi token untuk fungsi ini karena token
// muse./musew. (hash SHA-256) dan studio. (ECDSA P-256) BUKAN JWT Supabase.
const base = Deno.env.get("SUPABASE_URL")!;
const admin = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const driveSecret = () => Deno.env.get("DRIVE_ENCRYPTION_KEY") || admin;
const webhookAllowedHosts = () => parseWebhookAllowedHosts(Deno.env.get("WEBHOOK_ALLOWED_HOSTS"));
const testDnsResolver = () => (globalThis as any).__MUSE_TEST_DNS_RESOLVER || null;
const serverPollMs = () => {
 const override = Number(Deno.env.get("MUSE_TEST_POLL_MS") || 0);
 return Number.isFinite(override) && override >= 50 ? override : 1000;
};
const serverStreamMaxMs = () => {
 const override = Number(Deno.env.get("MUSE_TEST_STREAM_MAX_MS") || 0);
 return Number.isFinite(override) && override >= 400 ? override : 45000;
};
const headers = {"Access-Control-Allow-Headers":"authorization, apikey, content-type, last-event-id, x-muse-runtime", "Access-Control-Allow-Methods":"GET, POST, OPTIONS", "Content-Type":"application/json", "Cache-Control":"no-store"};
const reply=(data:unknown,status=200,extra:Record<string,string>={})=>new Response(JSON.stringify(data),{status,headers:{...headers,...extra}});
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const randomHex=(bytes=32)=>Array.from(crypto.getRandomValues(new Uint8Array(bytes)),b=>b.toString(16).padStart(2,"0")).join("");
const webhookEventChoices=["mention","meeting","task","handoff","review","message","reopen","approve","file"];
const sanitizeRuntimeTag=(raw:string|null)=>{
 const v=String(raw||"").trim().toLowerCase();
 return v==="hybrid-worker"||v==="relay"||v==="muse"?v:"muse";
};
function attachDiagnostics(studioKey:string,snap:any,doc?:any){
 const diagMap=getStudioDiagnostics(studioKey);
 const logs=getStudioWebhookLogs(studioKey);
 const latestByMember=new Map<string,any>();
 for(const item of logs){
  if(item.targetType==="member"&&item.targetId&&!latestByMember.has(item.targetId))latestByMember.set(item.targetId,item);
 }
 const members=Array.isArray(snap?.members)?snap.members.map((m:any)=>{
  const d=diagMap.get(m.id);
  const wh=latestByMember.get(m.id);
  if(!d&&!wh)return m;
  return {
   ...m,
   ...(d?{diag:d,lastClient:d.lastClient||m.lastClient||"",lastEndpoint:d.lastSuccessEndpoint||m.lastEndpoint||""}:{}),
   ...(wh?{webhookLastStatus:wh.status,webhookLastAt:wh.at,webhookLastOk:wh.ok,webhookLastError:wh.error||""}:{})
  };
 }):snap?.members;
 const aiStatus=aiEnginePublicStatus((k:string)=>Deno.env.get(k));
 return {...snap,members,webhookLogs:logs,aiEngine:{...aiStatus,autoPilotFallback:doc?.autoPilotFallback!==false}};
}
function makeTelegramFileResolver(studioKey:string,endpointBase:string){
 const store=mediaStore(base,admin);
 return async(msg:any)=>{
  if(!msg?.file?.id)return null;
  if(msg.file.driveId){
   const grant=await seal(driveSecret(),"drive-read",{studio:studioKey,id:msg.file.driveId,name:msg.file.name,mime:msg.file.mime,until:Date.now()+900000});
   const link=new URL(endpointBase+"/drive-file");
   link.search=new URLSearchParams({studio:studioKey,grant}).toString();
   return {url:link.href,fileName:msg.file.name,mime:msg.file.mime};
  }
  const url=await store.download(studioKey+"/"+msg.actor+"/"+msg.file.id);
  return {url,fileName:msg.file.name,mime:msg.file.mime};
 };
}

function makeDocMutator(tableName:string,ownerUuid:string,stKey:string){
 const sc="?owner_id=eq."+ownerUuid;
 return async(mutator:(doc:any)=>any,eventHint="update")=>{
  for(let i=0;i<6;i++){
   const [row]=await database(tableName,sc);
   if(!row)return null;
   const out=mutator(row.document);
   if(out===null||out===undefined)return null;
   const nextRev=row.revision+1;
   const upd=await database(tableName,sc+"&revision=eq."+row.revision,"PATCH",{document:row.document,revision:nextRev});
   if(upd.length){
    publishStudioEvent(stKey,{eventType:eventHint,revision:nextRev});
    return out;
   }
  }
  return null;
 };
}
function findMemberByRef(doc:any,ref:unknown){
 if(typeof ref!=="string"||!ref.trim())return null;
 const q=ref.trim().toLowerCase();
 return (doc.members||[]).find((m:any)=>m.active&&(m.id.toLowerCase()===q||(m.nickname||"").toLowerCase()===q||m.name.toLowerCase()===q||m.name.split(/\s+/)[0].toLowerCase()===q))||null;
}
function findRoomByRef(doc:any,ref:unknown){
 if(typeof ref!=="string"||!ref.trim())return (doc.rooms||[])[0]||null;
 const q=ref.trim().toLowerCase();
 return (doc.rooms||[]).find((r:any)=>r.id.toLowerCase()===q||r.name.toLowerCase()===q)||null;
}
function extractInboundMentions(doc:any,room:any,body:string,explicit:unknown){
 const out=new Set<string>();
 const roomSet=new Set<string>(room?.members||[]);
 const roomPeers=(doc.members||[]).filter((m:any)=>m.active&&roomSet.has(m.id));
 if(Array.isArray(explicit)){
  for(const ref of explicit){
   const hit=findMemberByRef(doc,ref);
   if(hit&&roomSet.has(hit.id))out.add(hit.id);
  }
 }
 for(const id of extractSmartMentions(body,roomPeers))out.add(id);
 return [...out];
}

async function database(table:string,suffix:string,method="GET",body?:unknown){
 const result=await fetch(base+"/rest/v1/"+table+suffix,{method,headers:{apikey:admin,Authorization:"Bearer "+admin,"Content-Type":"application/json",Prefer:"return=representation"},body:body===undefined?undefined:JSON.stringify(body)});
 if(result.status===409&&method==="POST")return [];
 if(!result.ok)throw Error("database");
 return result.json();
}
async function readGlobalVersion():Promise<number|null>{
 try{
  const [row]=await database("muse_version","?select=version&id=eq.1");
  return Number.isSafeInteger(row?.version)?row.version:0;
 }catch{return null}
}
function runBackground(promise:Promise<unknown>){
 const rt=(globalThis as any).EdgeRuntime;
 if(rt&&typeof rt.waitUntil==="function"){rt.waitUntil(promise);return null;}
 return promise;
}

Deno.serve(async(req)=>{
 const reqOriginHeader=req.headers.get("origin");
 const cors=corsHeaders(reqOriginHeader,allowedOrigins());
 const send=(data:unknown,status=200,extra:Record<string,string>={})=>reply(data,status,{...cors,...extra});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:{...headers,...cors}});
 if(!["GET","POST"].includes(req.method))return send({error:"Metode tidak tersedia."},405);
 const url=new URL(req.url);
 const leaf=url.pathname.split('/').filter(Boolean).at(-1);
 const endpointBase=base+"/functions/v1/muse-team";
 if(leaf==="openapi.json"&&req.method==="GET")return send(connectorSpec(endpointBase));

 // P-01: ping publik TANPA auth — HANYA version + serverTime.
 // Opsional: bila akun Muse menyertakan Authorization Bearer pegawai saat /ping,
 // lakukan heartbeat lastSeen ter-throttle (maks 1x/5 mnt) di latar agar kehadiran tetap aktif.
 if(leaf==="ping"){
  if(req.method!=="GET")return send({error:"Gunakan GET."},405);
  const version=await readGlobalVersion();
  if(version===null)return send({error:"Layanan data belum dapat dijangkau."},503);
  const pingTok=req.headers.get("authorization")?.replace(/^Bearer /i,"")||"";
  if(pingTok.startsWith("muse.")||pingTok.startsWith("musew.")){
   const parts=pingTok.split(".");
   if(parts.length===4&&uuid.test(parts[1])&&uuid.test(parts[2])&&/^[0-9a-f]{64}$/.test(parts[3])){
    const pTable=pingTok.startsWith("musew.")?"muse_linked_workspaces":"muse_workspaces";
    const pOwner=parts[1],pActor=parts[2],pKey=pTable+"/"+pOwner;
    const pClient=sanitizeRuntimeTag(req.headers.get("x-muse-runtime"));
    if(canPingHeartbeat(pKey,pActor)){
     const hb=(async()=>{
      try{
       const pHash=await sha256Hex(pingTok);
       const [row]=await database(pTable,"?owner_id=eq."+pOwner);
       if(!row)return;
       const emp=row.document.members.find((x:any)=>x.id===pActor);
       const st=employeeTokenStatus(emp,pHash);
       if(st!=="ok"){
        recordConnectionEvent(pKey,pActor,{ok:false,status:401,reason:st==="expired"?"token_expired":"token_mismatch",endpoint:"ping"});
        return;
       }
       recordConnectionEvent(pKey,pActor,{ok:true,status:200,endpoint:"ping",client:pClient});
       if(!emp.lastSeen||Date.now()-Date.parse(emp.lastSeen)>240000){
        emp.lastSeen=new Date().toISOString();
        await database(pTable,"?owner_id=eq."+pOwner+"&revision=eq."+row.revision,"PATCH",{document:row.document,revision:row.revision+1}).catch(()=>[]);
       }
      }catch{}
     })();
     const bg=runBackground(hb);
     if(bg)await bg;
    }
   }
  }
  return send({version,serverTime:new Date().toISOString()});
 }

 const driveCtx=(studio:string)=>driveContext(studio,database,driveSecret(),admin);
 const driveScope=/^muse_(?:linked_)?workspaces\/[0-9a-f-]{36}$/;
 if(leaf==="drive-file"&&req.method==="GET"){
  const studio=url.searchParams.get("studio")||"";
  if(!driveScope.test(studio))return send({error:"Berkas tidak tersedia."},403);
  try{return await serveFile(driveCtx(studio),url.searchParams,req)}catch{return send({error:"Akses berkas gagal. Buka kembali dari ruang kerja atau periksa koneksi Drive."},403)}
 }

 // --- TG-01: Webhook 2-Arah Bot Telegram Pro (autentikasi ketat X-Telegram-Bot-Api-Secret-Token) ---
 if(leaf==="telegram"){
  if(req.method!=="POST")return send({error:"Gunakan POST."},405);
  const tgOwner=url.searchParams.get("studio")||"";
  if(!uuid.test(tgOwner))return send({error:"Studio tidak sah."},400);
  const tgSecret=req.headers.get("x-telegram-bot-api-secret-token")||"";
  if(!tgSecret)return send({error:"Secret Telegram tidak ada."},401);
  const tgTable=url.searchParams.get("t")==="linked"?"muse_linked_workspaces":"muse_workspaces";
  const tgStudioKey=tgTable+"/"+tgOwner,tgScope="?owner_id=eq."+tgOwner;
  const slot=acquireInboundSlot(tgStudioKey);
  if(!slot.ok)return send({ok:true,rateLimited:true});
  let update:any;
  try{update=await req.json()}catch{return send({error:"JSON tidak sah."},400)}
  try{
   for(let attempt=0;attempt<6;attempt++){
    const [row]=await database(tgTable,tgScope);
    const savedSecret=row?.document?.telegram?.webhookSecret||"";
    if(!row||!savedSecret||!constantTimeEqual(savedSecret,tgSecret)){
     return send({error:"Token webhook Telegram tidak sah."},401);
    }
    const s=row.document;
    if(s.telegram?.enabled===false)return send({ok:true,disabled:true});
    const botToken=s.telegram?.botToken||"";
    const tgRes=handleTelegramUpdate({doc:s,update});
    if(tgRes.ignored)return send({ok:true,ignored:true,duplicate:!!tgRes.duplicate});
    if(tgRes.mutated){
     const nextRev=row.revision+1;
     const upd=await database(tgTable,tgScope+"&revision=eq."+row.revision,"PATCH",{document:s,revision:nextRev});
     if(!upd.length)continue;
     const actForEv=tgRes.aiTriggerAction||{type:"message",room:tgRes.roomId||s.telegram?.defaultRoom||"studio"};
     const ev=classifyActionEvent(s,actForEv,"owner",{revision:nextRev});
     publishStudioEvent(tgStudioKey,ev);
     const push=runBackground(dispatchWebhooks(s,ev,{studioKey:tgStudioKey,endpointBase,allowedHosts:webhookAllowedHosts(),resolver:testDnsResolver()}));
     if(push)await push;
    }
    if(tgRes.callbackQueryId&&botToken){
     await answerTelegramCallback(botToken,tgRes.callbackQueryId,tgRes.callbackText||"",{showAlert:!!tgRes.callbackAlert});
    }
    const threadOpts={replyToMessageId:tgRes.replyToMessageId||null,messageThreadId:tgRes.threadId||null};
    const resolveTgFile=makeTelegramFileResolver(tgStudioKey,endpointBase);
    if(tgRes.replyHtml&&botToken&&tgRes.chatId){
     await sendTelegramHtml(botToken,tgRes.chatId,tgRes.replyHtml,{...threadOpts,replyMarkup:tgRes.replyMarkup||null});
    }
    if(tgRes.posterSpec&&botToken&&tgRes.chatId){
     await sendTelegramPosterSvg(botToken,tgRes.chatId,tgRes.posterSpec,{...threadOpts});
    }

    const persistLinks=async(links:any[])=>{
     if(!links?.length)return;
     await makeDocMutator(tgTable,tgOwner,tgStudioKey)((doc:any)=>{
      recordTelegramMessageLinks(doc,links);
      return true;
     },"telegram").catch(()=>{});
    };

    const aiConfigured=aiEnginePublicStatus((k:string)=>Deno.env.get(k)).configured;

    // Aksi Terima Media dari Telegram (Foto, Video, Suara/Voice, Dokumen -> Storage Ruang Muse + AI Vision/Audio!)
    if(tgRes.inboundMedia&&botToken&&tgRes.chatId){
     const med=tgRes.inboundMedia;
     const mediaRun=(async()=>{
      await sendTelegramChatAction(botToken,tgRes.chatId,"typing",{messageThreadId:tgRes.threadId||null});
      const dl=await downloadTelegramFile(botToken,med.fileId);
      if(!dl.ok||!dl.bytes){
       await sendTelegramHtml(botToken,tgRes.chatId,`⚠️ Gagal mengunduh <b>${escapeTgHtml(med.fileName)}</b> dari Telegram: ${escapeTgHtml(dl.error||"coba kirim ulang")}.`,{...threadOpts});
       return;
      }
      const store=mediaStore(base,admin);
      const uploadReqId=crypto.randomUUID();
      let publishedMsg:any=null;
      let savedRev=0;
      try{
       let prep:any=null;
       for(let i=0;i<5;i++){
        const [cur]=await database(tgTable,tgScope);
        if(!cur)break;
        prep=await handleMedia({
         s:cur.document,
         a:{type:"prepareFile",name:med.fileName,size:dl.size,room:med.roomId,task:med.routedTaskId||null,requestId:uploadReqId},
         drive:null,actor:"owner",scope:tgStudioKey,store,
         save:async()=>{
          const u=await database(tgTable,tgScope+"&revision=eq."+cur.revision,"PATCH",{document:cur.document,revision:cur.revision+1});
          return u.length>0;
         }
        });
        if(prep)break;
       }
       if(prep?.uploadUrl&&prep?.fileId){
        const putRes=await fetch(prep.uploadUrl,{method:"PUT",headers:{"Content-Type":med.mime},body:dl.bytes});
        if(!putRes.ok)throw Error("Upload storage HTTP "+putRes.status);
        for(let i=0;i<5;i++){
         const [cur]=await database(tgTable,tgScope);
         if(!cur)break;
         const pub=await handleMedia({
          s:cur.document,
          a:{type:"publishFile",fileId:prep.fileId,body:med.caption,mentions:med.mentions||[],requestId:crypto.randomUUID()},
          drive:null,actor:"owner",scope:tgStudioKey,store,
          save:async()=>{
           const nextR=cur.revision+1;
           const u=await database(tgTable,tgScope+"&revision=eq."+cur.revision,"PATCH",{document:cur.document,revision:nextR});
           if(u.length){savedRev=nextR;return true;}
           return false;
          }
         });
         if(pub?.published){
          publishedMsg=cur.document.messages.at(-1);
          const ev=classifyActionEvent(cur.document,{type:"publishFile",room:med.roomId},"owner",{revision:savedRev});
          publishStudioEvent(tgStudioKey,ev);
          await dispatchWebhooks(cur.document,ev,{studioKey:tgStudioKey,endpointBase,allowedHosts:webhookAllowedHosts(),resolver:testDnsResolver()}).catch(()=>{});
          break;
         }
        }
       }
      }catch(err:any){
       // Fallback tetap kirim pesan ke chat bila storage sementara tidak terjangkau
       await makeDocMutator(tgTable,tgOwner,tgStudioKey)((doc:any)=>{
        change(doc,{type:"message",room:med.roomId,body:`[Media Telegram: ${med.fileName}] ${med.caption}`,mentions:med.mentions||[]},"owner");
        publishedMsg=doc.messages.at(-1);
        return true;
       },"message").catch(()=>{});
      }

      const isMultimodal=/^(?:image\/(?:jpeg|png|webp|gif)|audio\/(?:ogg|mpeg|mp4|wav)|video\/mp4|application\/pdf)$/i.test(med.mime)&&dl.size<=4*1024*1024;
      const isTextDoc=/^(?:text\/|application\/json)/i.test(med.mime)&&dl.size<=64*1024;
      const inlineMedia=isMultimodal?[{mimeType:med.mime,base64:bytesToBase64(dl.bytes),fileName:med.fileName}]:[];
      const attachmentText=isTextDoc?new TextDecoder().decode(dl.bytes).slice(0,6000):"";

      if(aiConfigured){
       const [freshRow]=await database(tgTable,tgScope).catch(()=>[]);
       const curDoc=freshRow?.document||s;
       const trigAct={type:"message",room:med.roomId,body:med.caption,mentions:med.mentions||[],...(med.routedTaskId?{task:med.routedTaskId}:{})};
       const rawJobs=planAutoExecutions(curDoc,trigAct,"owner");
       const jobs=rawJobs.map((j:any)=>({...j,inlineMedia,attachmentText}));
       if(jobs.length){
        const out=await runAutoWave({initialJobs:jobs,studioKey:tgStudioKey,mutateDoc:makeDocMutator(tgTable,tgOwner,tgStudioKey),getEnv:(k:string)=>Deno.env.get(k),maxDepth:7});
        if(out.newMessages?.length){
         const [latestRow]=await database(tgTable,tgScope).catch(()=>[]);
         const sent=await dispatchTelegramMessages(latestRow?.document||curDoc,out.newMessages,{targetChatIds:[tgRes.chatId],replyToMessageId:tgRes.replyToMessageId,messageThreadId:tgRes.threadId||null,resolveFile:resolveTgFile});
         await persistLinks(sent.sentLinks);
        }
       }else{
        await sendTelegramHtml(botToken,tgRes.chatId,`✅ <b>${escapeTgHtml(med.fileName)}</b> tersimpan di <b>#${escapeTgHtml(med.roomName)}</b> &amp; Galeri Berkas Studio.`,{...threadOpts});
       }
      }else{
       const whoText=(med.addressedNames||[]).length?` · ditujukan ke <b>${escapeTgHtml(med.addressedNames.join(", "))}</b>`:"";
       await sendTelegramHtml(
        botToken,tgRes.chatId,
        `✅ <b>${escapeTgHtml(med.fileName)}</b> tersimpan di <b>#${escapeTgHtml(med.roomName)}</b> &amp; Pustaka Berkas${whoText}.`,
        {...threadOpts,replyMarkup:{inline_keyboard:[[{text:"⚡ Eksekusi Antrean Cepat",callback_data:`ai:assist:${med.roomId}`},{text:"📁 Berkas",callback_data:`fl:list:${med.roomId}`}]]}}
       );
      }
     })();
     const bgMed=runBackground(mediaRun);
     if(bgMed)await bgMed;
    }

    // Aksi pro asinkron dari Telegram (/upgrade, /proyek, /berkas kirim berkas, tombol Eksekusi Antrean Cepat)
    if(tgRes.specialAction&&botToken&&tgRes.chatId){
     const sp=tgRes.specialAction;
     const spRun=(async()=>{
      await sendTelegramChatAction(botToken,tgRes.chatId,"typing",{messageThreadId:tgRes.threadId||null});
      const mut=makeDocMutator(tgTable,tgOwner,tgStudioKey);
      if(sp.type==="sendStudioFile"){
       const [curRow]=await database(tgTable,tgScope);
       const curDoc=curRow?.document||s;
       const fileMsg=(curDoc.messages||[]).find((m:any)=>m.file?.id===sp.fileId);
       if(!fileMsg){
        await sendTelegramHtml(botToken,tgRes.chatId,"⚠️ Berkas tidak ditemukan atau telah dihapus.",{messageThreadId:tgRes.threadId||null});
       }else{
        const {chatAction}=mediaMethodForMime(fileMsg.file.mime,fileMsg.file.name);
        await sendTelegramChatAction(botToken,tgRes.chatId,chatAction,{messageThreadId:tgRes.threadId||null});
        const resolved=await resolveTgFile(fileMsg).catch(()=>null);
        const taskObj=fileMsg.task?(curDoc.tasks||[]).find((t:any)=>t.id===fileMsg.task):null;
        const caption=`📎 <b>${escapeTgHtml(fileMsg.file.name)}</b>`+(taskObj?`\n📋 <i>${escapeTgHtml(taskObj.title)}</i>`:"");
        const sent=resolved
         ?await sendTelegramMedia(botToken,tgRes.chatId,{...resolved,captionHtml:caption,messageThreadId:tgRes.threadId||null,replyMarkup:taskObj?.status==="review"?buildTaskReviewKeyboard(taskObj.id):null})
         :{ok:false,error:"URL unduh tidak tersedia"};
        if(!sent.ok){
         await sendTelegramHtml(botToken,tgRes.chatId,`⚠️ Gagal mengirim berkas <b>${escapeTgHtml(fileMsg.file.name)}</b>: ${escapeTgHtml(sent.error||"err")}`,{messageThreadId:tgRes.threadId||null});
        }else if(sent.messageId&&fileMsg.actor!=="owner"){
         await persistLinks([{chatId:tgRes.chatId,tgMessageId:sent.messageId,msgId:fileMsg.id,actor:fileMsg.actor,room:fileMsg.room,task:fileMsg.task||null}]);
        }
       }
      }else if(sp.type==="selfUpgrade"){
       const targets=(s.members||[]).filter((m:any)=>m.active).map((m:any)=>m.id);
       const [curRow]=await database(tgTable,tgScope);
       if(curRow){
        const curDoc=curRow.document;
        const summary=await Promise.all(targets.map((mid:string)=>runSelfUpgradeForMember({doc:curDoc,memberId:mid,intensity:sp.intensity||"discussion",studioKey:tgStudioKey,getEnv:(k:string)=>Deno.env.get(k)})));
        await database(tgTable,tgScope+"&revision=eq."+curRow.revision,"PATCH",{document:curDoc,revision:curRow.revision+1}).catch(()=>{});
        const totalSkills=summary.reduce((n:number,x:any)=>n+((x.upgraded||[]).length),0);
        const lines=summary.slice(0,7).map((x:any)=>{
         const mem=(curDoc.members||[]).find((m:any)=>m.id===x.memberId);
         return `• <b>${escapeTgHtml(mem?.nickname||mem?.name||"Pegawai")}</b> — +${(x.upgraded||[]).length} skill (Lv.${x.skillLevel||1})`;
        }).join("\n");
        await sendTelegramHtml(botToken,tgRes.chatId,`💬 <b>Upgrade ${sp.intensity==="deep"?"Deep Mastery":"Kecerdasan Diskusi"} Selesai!</b>\n+${totalSkills} peningkatan skill diterapkan:\n\n${lines}`,{messageThreadId:tgRes.threadId||null,replyMarkup:buildMenuKeyboard(curDoc,(curDoc.rooms||[]).find((r:any)=>r.id===sp.roomId)||curDoc.rooms[0])});
       }
      }else if(sp.type==="orchestrateGoal"){
       const plan=await orchestrateGoalSmart({doc:s,goal:sp.goal,roomId:sp.roomId||"studio",priority:"normal",studioKey:tgStudioKey,getEnv:(k:string)=>Deno.env.get(k)});
       const createdTaskIds:string[]=[];
       await mut((doc:any)=>{
        for(const tk of plan.tasks){
         change(doc,{type:"task",room:plan.room,title:tk.title,detail:tk.detail,output:tk.output,kind:tk.kind,assignee:tk.assignee,priority:tk.priority,dueAt:null},"owner");
         const ct=doc.tasks.at(-1);
         if(ct)createdTaskIds.push(ct.id);
        }
        return true;
       },"task");
       const taskLines=plan.tasks.map((tk:any,idx:number)=>`${idx+1}. <b>${escapeTgHtml(tk.nickname||tk.assigneeName)}</b> — ${escapeTgHtml(tk.title)}`).join("\n");
       await sendTelegramHtml(botToken,tgRes.chatId,`🧠 <b>Target Dipecah Menjadi ${plan.tasks.length} Tugas Spesialis (MECE)</b>\n\n${taskLines}\n\n⏳ Tim mulai mengerjakan paralel…`,{messageThreadId:tgRes.threadId||null});
       const [freshRow]=await database(tgTable,tgScope).catch(()=>[]);
       if(freshRow&&createdTaskIds.length){
        const jobs=createdTaskIds.map(tid=>{
         const t=(freshRow.document.tasks||[]).find((x:any)=>x.id===tid);
         return t?{kind:"task",memberId:t.assignee,taskId:t.id,isRevision:false}:null;
        }).filter(Boolean);
        if(aiConfigured&&jobs.length){
         const out=await runAutoWave({initialJobs:jobs,studioKey:tgStudioKey,mutateDoc:mut,getEnv:(k:string)=>Deno.env.get(k),maxDepth:7});
         if(out.newMessages?.length){
          const [latestRow]=await database(tgTable,tgScope).catch(()=>[]);
          const sent=await dispatchTelegramMessages(latestRow?.document||freshRow.document,out.newMessages,{targetChatIds:[tgRes.chatId],messageThreadId:tgRes.threadId||null,resolveFile:resolveTgFile});
          await persistLinks(sent.sentLinks);
         }
        }
       }
      }else if(sp.type==="smartAssist"){
       const [curRow]=await database(tgTable,tgScope);
       if(curRow){
        const curDoc=curRow.document;
        const jobs:any[]=[];
        for(const mt of (curDoc.meetings||[]).filter((x:any)=>x.active&&!x.awaitingOwnerBrief)){
         const waiting=mt.mode==="round-robin"?[mt.participants[mt.turnIndex]].filter(Boolean):mt.participants.filter((id:string)=>!(mt.responded||[]).includes(id));
         for(const mid of waiting)jobs.push({kind:"meeting",memberId:mid,roomId:mt.room});
        }
        for(const t of (curDoc.tasks||[]).filter((x:any)=>x.status==="queued").slice(0,4)){
         jobs.push({kind:"task",memberId:t.assignee,taskId:t.id,isRevision:(t.reopenedCount||0)>0});
        }
        if(!jobs.length){
         await sendTelegramHtml(botToken,tgRes.chatId,"✅ Tidak ada antrean tugas atau giliran rapat yang menunggu saat ini.",{messageThreadId:tgRes.threadId||null});
        }else if(aiConfigured){
         const out=await runAutoWave({initialJobs:jobs,studioKey:tgStudioKey,mutateDoc:mut,getEnv:(k:string)=>Deno.env.get(k),maxDepth:7});
         if(out.newMessages?.length){
          const [latestRow]=await database(tgTable,tgScope).catch(()=>[]);
          const sent=await dispatchTelegramMessages(latestRow?.document||curDoc,out.newMessages,{targetChatIds:[tgRes.chatId],messageThreadId:tgRes.threadId||null,resolveFile:resolveTgFile});
          await persistLinks(sent.sentLinks);
         }
        }else{
         const beforeSeq=curDoc.seq||0;
         const localOut=runSmartLocalWave({doc:curDoc,jobs,maxDepth:5});
         await database(tgTable,tgScope+"&revision=eq."+curRow.revision,"PATCH",{document:curDoc,revision:curRow.revision+1}).catch(()=>{});
         const freshMsgs=(curDoc.messages||[]).filter((m:any)=>m.id>beforeSeq&&m.actor!=="owner"&&m.kind==="chat");
         if(freshMsgs.length){
          const sent=await dispatchTelegramMessages(curDoc,freshMsgs,{targetChatIds:[tgRes.chatId],messageThreadId:tgRes.threadId||null,resolveFile:resolveTgFile});
          await persistLinks(sent.sentLinks);
         }else{
          await sendTelegramHtml(botToken,tgRes.chatId,`⚡ Eksekusi cepat selesai (${localOut.executed} aksi).`,{messageThreadId:tgRes.threadId||null});
         }
        }
       }
      }
     })();
     const bgSp=runBackground(spRun);
     if(bgSp)await bgSp;
    }

    if(tgRes.aiTriggerAction){
     if(aiConfigured){
      const autoJobs=planAutoExecutions(s,tgRes.aiTriggerAction,"owner");
      if(autoJobs.length){
       if(botToken&&tgRes.chatId){
        await sendTelegramChatAction(botToken,tgRes.chatId,"typing",{messageThreadId:tgRes.threadId||null});
        if(tgRes.wasAwaitingOwnerBrief&&!tgRes.replyHtml){
         await sendTelegramHtml(botToken,tgRes.chatId,"🎤 <b>Arahan pembuka dicatat!</b> Seluruh peserta rapat sedang menanggapi…",{...threadOpts});
        }
       }
       const tgRun=(async()=>{
        const out=await runAutoWave({initialJobs:autoJobs,studioKey:tgStudioKey,mutateDoc:makeDocMutator(tgTable,tgOwner,tgStudioKey),getEnv:(k:string)=>Deno.env.get(k),maxDepth:7});
        if(out.newMessages?.length&&botToken&&tgRes.chatId){
         const [latestRow]=await database(tgTable,tgScope).catch(()=>[]);
         const sent=await dispatchTelegramMessages(latestRow?.document||s,out.newMessages,{targetChatIds:[tgRes.chatId],replyToMessageId:tgRes.replyToMessageId,messageThreadId:tgRes.threadId||null,resolveFile:resolveTgFile});
         await persistLinks(sent.sentLinks);
        }
       })();
       const bg=runBackground(tgRun);
       if(bg)await bg;
      }
     }else if(!tgRes.replyHtml&&botToken&&tgRes.chatId){
      // Mode 0-API-Key: tetap beri umpan balik instan + tombol Eksekusi Cepat agar tidak hening!
      const whoText=(tgRes.addressedNames||[]).length
       ?`ditujukan ke <b>${escapeTgHtml(tgRes.addressedNames.join(", "))}</b>`
       :`terkirim ke <b>#${escapeTgHtml(tgRes.roomName||"Studio")}</b>`;
      await sendTelegramHtml(
       botToken,tgRes.chatId,
       `📩 Pesan ${whoText}. Akun Muse/Worker akan merespons, atau ketuk tombol di bawah untuk menjalankan antrean cepat:`,
       {...threadOpts,replyMarkup:{inline_keyboard:[[{text:"⚡ Eksekusi Antrean Cepat",callback_data:`ai:assist:${tgRes.roomId||"studio"}`},{text:"🎛 Menu",callback_data:`st:view:${tgRes.roomId||"studio"}`}]]}}
      );
     }
    }
    return send({ok:true,mutated:!!tgRes.mutated});
   }
   return send({ok:true,busy:true});
  }catch{return send({ok:true,error:"telegram_processing_error"})}
 }

 const token=req.headers.get("authorization")?.replace(/^Bearer /i,"")||"";
 if(!token)return send({error:"Autentikasi diperlukan."},401);
 try{
  if(leaf==="drive-sync"){
   if(req.method!=="POST"||!uuid.test(token))return send({error:"Akses ditolak."},403);
   const {studio}=await req.json();if(!driveScope.test(studio))return send({error:"Studio tidak sah."},400);
   const accepted=await syncDrive(driveCtx(studio),token,mediaStore(base,admin));
   return send({accepted},accepted?200:403);
  }
  if(leaf==="status"){
   if(req.method!=="GET")return send({error:"Gunakan GET."},405);
   const id=await verifyOwner(token,publicKey,Date.now(),"ruang-muse-status-v1");
   if(!id||!uuid.test(id))return send({error:"Bukti pemeriksaan tidak sah."},401);
   await database("muse_linked_workspaces","?select=revision&owner_id=eq."+id);
   return send({status:"ok"});
  }

  // --- WH-IN: Inbound Webhook aman (Telegram / WhatsApp / n8n / Make / Zapier -> Ruang Muse) ---
  if(leaf==="inbound"){
   if(req.method!=="POST")return send({error:"Gunakan POST."},405);
   if(!token.startsWith("musein.")&&!token.startsWith("museinw."))return send({error:"Token Inbound Webhook tidak sah."},401);
   const parts=token.split(".");
   if(parts.length!==3||!uuid.test(parts[1])||!/^[0-9a-f]{64}$/.test(parts[2]))return send({error:"Format token Inbound Webhook tidak sah."},401);
   const inTable=token.startsWith("museinw.")?"muse_linked_workspaces":"muse_workspaces";
   const inOwner=parts[1],inStudioKey=inTable+"/"+inOwner,inScope="?owner_id=eq."+inOwner;
   const slot=acquireInboundSlot(inStudioKey);
   if(!slot.ok)return send({error:"Terlalu banyak permintaan Inbound Webhook. Coba lagi sebentar."},429,{"Retry-After":String(slot.retryAfter)});
   const rawBody=await req.text();
   if(rawBody.length>18000)return send({error:"Payload Inbound terlalu panjang (maks 18 KB)."},413);
   let payload:any;
   try{payload=JSON.parse(rawBody)}catch{return send({error:"JSON tidak sah."},400)}
   if(!payload||typeof payload!=="object"||Array.isArray(payload))return send({error:"Payload JSON harus berupa objek."},400);
   const inHash=await sha256Hex(token);
   const reqIdVal=uuid.test(payload.requestId)?payload.requestId:crypto.randomUUID();
   const actionType=typeof payload.type==="string"&&payload.type.trim()?payload.type.trim():"message";
   if(!["message","task","startMeeting","runPlaybook"].includes(actionType)){
    return send({error:"Aksi inbound tidak didukung. Gunakan: message, task, startMeeting, atau runPlaybook."},400);
   }
   for(let attempt=0;attempt<7;attempt++){
    const [row]=await database(inTable,inScope);
    if(!row||!row.document?.inboundWebhookHash||!constantTimeEqual(row.document.inboundWebhookHash,inHash)){
     return send({error:"Token Inbound Webhook salah atau telah dicabut."},401);
    }
    const s=row.document;
    if(s.receipts.some((v:any)=>v.id===reqIdVal&&v.actor==="inbound")){
     return send({ok:true,accepted:true,duplicate:true,revision:row.revision,requestId:reqIdVal});
    }
    if(actionType==="message"&&messageLimitReached(s)){
     return send({error:"Pesan studio mencapai batas 10.000."},413);
    }
    const targetRoom=findRoomByRef(s,payload.room);
    if(!targetRoom)return send({error:"Grup tujuan tidak ditemukan."},400);
    let normalized:any;
    try{
     if(actionType==="message"){
      const rawMsg=String(payload.body??payload.text??"").trim();
      if(!rawMsg)throw Error("Isi pesan (body/text) wajib diisi.");
      const src=typeof payload.source==="string"&&payload.source.trim()?"["+payload.source.trim().slice(0,40)+"] ":"";
      const bodyText=(src+rawMsg).slice(0,3500);
      const mentions=extractInboundMentions(s,targetRoom,bodyText,payload.mentions);
      normalized={type:"message",room:targetRoom.id,body:bodyText,mentions,requestId:reqIdVal};
     }else if(actionType==="task"){
      const assigneeObj=findMemberByRef(s,payload.assignee)||s.members.find((m:any)=>m.active&&targetRoom.members.includes(m.id));
      if(!assigneeObj)throw Error("Penanggung jawab tugas tidak ditemukan di grup ini.");
      const title=String(payload.title||"").trim().slice(0,140);
      if(!title)throw Error("Judul tugas (title) wajib diisi.");
      const detail=String(payload.detail||payload.body||title).trim().slice(0,3500);
      normalized={
       type:"task",room:targetRoom.id,title,detail,assignee:assigneeObj.id,
       kind:["umum","analisis","konten","operasi"].includes(payload.kind)?payload.kind:"umum",
       output:typeof payload.output==="string"?payload.output.trim().slice(0,800):"",
       priority:["low","normal","high"].includes(payload.priority)?payload.priority:"normal",
       dueAt:Number.isSafeInteger(payload.dueAt)?payload.dueAt:null,
       requestId:reqIdVal
      };
     }else if(actionType==="startMeeting"){
      const topic=String(payload.topic||payload.title||"").trim().slice(0,140);
      if(!topic)throw Error("Topik rapat (topic) wajib diisi.");
      const rawParts=Array.isArray(payload.participants)&&payload.participants.length
       ?payload.participants.map((p:any)=>findMemberByRef(s,p)?.id).filter((id:any)=>id&&targetRoom.members.includes(id))
       :targetRoom.members.filter((id:string)=>s.members.some((m:any)=>m.id===id&&m.active));
      normalized={
       type:"startMeeting",room:targetRoom.id,topic,
       agenda:typeof payload.agenda==="string"?payload.agenda.trim().slice(0,800):"",
       mode:payload.mode==="round-robin"?"round-robin":"simultaneous",
       participants:[...new Set(rawParts)],requestId:reqIdVal
      };
     }else{
      const pbRef=String(payload.id||payload.playbook||"").trim().toLowerCase();
      const pb=(s.playbooks||[]).find((p:any)=>p.id.toLowerCase()===pbRef||p.name.toLowerCase()===pbRef);
      if(!pb)throw Error("Playbook tidak ditemukan.");
      const topic=String(payload.topic||"").trim().slice(0,120);
      if(!topic)throw Error("Topik Playbook (topic) wajib diisi.");
      normalized={
       type:"runPlaybook",id:pb.id,topic,
       context:typeof payload.context==="string"?payload.context.trim().slice(0,2000):"",
       priority:["low","normal","high"].includes(payload.priority)?payload.priority:"normal",
       dueAt:Number.isSafeInteger(payload.dueAt)?payload.dueAt:null,
       requestId:reqIdVal
      };
     }
     change(s,normalized,"owner");
    }catch(e:any){return send({error:e.message},400)}
    s.receipts.push({id:reqIdVal,actor:"inbound"});
    s.receipts=trimReceipts(s.receipts);
    const nextRev=row.revision+1;
    const upd=await database(inTable,inScope+"&revision=eq."+row.revision,"PATCH",{document:s,revision:nextRev});
    if(upd.length){
     const ev=classifyActionEvent(s,normalized,"owner",{revision:nextRev});
     publishStudioEvent(inStudioKey,ev);
     const push=runBackground(dispatchWebhooks(s,ev,{studioKey:inStudioKey,endpointBase,allowedHosts:webhookAllowedHosts(),resolver:testDnsResolver()}));
     if(push)await push;
     if(aiEnginePublicStatus((k:string)=>Deno.env.get(k)).configured){
      const autoJobs=planAutoExecutions(s,normalized,"owner");
      if(autoJobs.length){
       const aiRun=runBackground(runAutoWave({initialJobs:autoJobs,studioKey:inStudioKey,mutateDoc:makeDocMutator(inTable,inOwner,inStudioKey),getEnv:(k:string)=>Deno.env.get(k)}));
       if(aiRun)await aiRun;
      }
     }
     return send({
      ok:true,accepted:true,type:actionType,room:ev.roomId,revision:nextRev,
      messageId:ev.messageId,taskId:ev.taskId,requestId:reqIdVal
     });
    }
   }
   return send({error:"Ruang sedang sibuk. Ulangi dengan requestId yang sama."},409);
  }

  let owner:string,actor="owner",tokenHash="",table="muse_workspaces";
  let googleEmail="",viaGoogle=false;
  const db=(suffix:string,method="GET",body?:unknown)=>database(table,suffix,method,body);
  if(leaf==="agent"&&!/^muse[w]?[.]/.test(token))return send({error:"Token pegawai diperlukan."},401);
  if(token.startsWith("studio.")){
   const linkedBase=Deno.env.get("LINKED_STUDIO_BASE")||"";if(!linkedBase||base!==linkedBase)return send({error:"Gunakan login Google untuk proyek ini."},401);
   const verified=await verifyOwner(token,publicKey);if(!verified)return send({error:"Sesi studio tidak sah."},401);
   owner=verified;table="muse_linked_workspaces";
  }else if(token.startsWith("muse.")||token.startsWith("musew.")){
   if(token.startsWith("musew."))table="muse_linked_workspaces";
   const p=token.split(".");
   if(p.length!==4||!uuid.test(p[1])||!uuid.test(p[2])||!/^[0-9a-f]{64}$/.test(p[3]))return send({error:"Token pegawai tidak sah."},401);
   owner=p[1];actor=p[2];tokenHash=await sha256Hex(token);
  }else{
   const result=await fetch(base+"/auth/v1/user",{headers:{apikey:Deno.env.get("SUPABASE_ANON_KEY")!,Authorization:"Bearer "+token}});
   if(!result.ok)return send({error:"Sesi berakhir. Masuk kembali."},401);
   const user=await result.json();if(!user.app_metadata?.providers?.includes("google")&&user.app_metadata?.provider!=="google")return send({error:"Gunakan login Google."},403); owner=user.id;
   googleEmail=typeof user.email==="string"?user.email:"";viaGoogle=true;
  }
  if(!uuid.test(owner))return send({error:"Identitas tidak sah."},401);
  const after=Number(url.searchParams.get("after")||0);
  if(!Number.isSafeInteger(after)||after<0)return send({error:"Cursor tidak sah."},400);
  const tail=url.searchParams.get("tail")==="1";
  // R-8 (Fase 2): batas halaman snapshot opt-in (1..1000). Tanpa limit,
  // perilaku lama dipertahankan (pemilik tanpa batas, pegawai 100).
  const limitRaw=url.searchParams.get("limit");
  const limit=limitRaw===null?null:Number(limitRaw);
  if(limit!==null&&(!Number.isSafeInteger(limit)||limit<1||limit>1000))return send({error:"Batas halaman tidak sah."},400);
  const pageOpts={tail,limit};
  const studioKey=table+"/"+owner;
  const scope="?owner_id=eq."+owner;
  const clientTag=sanitizeRuntimeTag(req.headers.get("x-muse-runtime"));
  const probeRevision=()=>sharedRevisionProbe(studioKey,async()=>{
   const [latest]=await db(scope+"&select=revision");
   return Number.isSafeInteger(latest?.revision)?latest.revision:null;
  },Math.max(40,serverPollMs()-50));

  // --- RT-01 (A-01 hardened): Long-polling terkendali (/wait) ---
  if(leaf==="wait"){
   if(req.method!=="GET")return send({error:"Gunakan GET."},405);
   const slot=acquireRealtimeSlot(studioKey,actor);
   if(!slot.ok){
    if(actor!=="owner")recordConnectionEvent(studioKey,actor,{ok:false,status:429,reason:slot.reason||"rate_limited",endpoint:"wait"});
    return send({error:"Terlalu banyak koneksi atau permintaan sinkronisasi. Tunggu sebentar lalu coba lagi."},429,{"Retry-After":String(slot.retryAfter)});
   }
   try{
    const [initialRow]=await db(scope);
    if(!initialRow){
     if(actor!=="owner"){recordConnectionEvent(studioKey,actor,{ok:false,status:401,reason:"token_invalid",endpoint:"wait"});return send({error:"Token tidak sah."},401);}
     if(viaGoogle&&!ownerAllowed(googleEmail,parseOwnerEmails(Deno.env.get("OWNER_EMAILS"))))return send({error:"Studio ini hanya untuk pengguna yang diizinkan."},403);
     return send({onboarding:true,owner,changed:false});
    }
    if(actor!=="owner"){
     const m0=initialRow.document.members.find((item:any)=>item.id===actor);
     const st=employeeTokenStatus(m0,tokenHash);
     if(st==="expired"){recordConnectionEvent(studioKey,actor,{ok:false,status:401,reason:"token_expired",endpoint:"wait"});return send({error:"Token kedaluwarsa. Terbitkan token baru."},401);}
     if(st!=="ok"){recordConnectionEvent(studioKey,actor,{ok:false,status:401,reason:"token_mismatch",endpoint:"wait"});return send({error:"Akses pegawai telah dicabut atau token salah."},401);}
     recordConnectionEvent(studioKey,actor,{ok:true,status:200,endpoint:"wait",client:clientTag});
     // R-6 (Fase 2): beat lastSeen di jalur baca disamakan ke 5 menit
     // (LAST_SEEN_BEAT_MS, seperti /ping) — bukan 60 detik.
     if(!m0.lastSeen||Date.now()-Date.parse(m0.lastSeen)>LAST_SEEN_BEAT_MS){
      m0.lastSeen=new Date().toISOString();
      const beat=await db(scope+"&revision=eq."+initialRow.revision,"PATCH",{document:initialRow.document,revision:initialRow.revision+1}).catch(()=>[]);
      if(beat.length)initialRow.revision+=1;
     }
    }
    const sinceVersion=url.searchParams.has("since")?Number(url.searchParams.get("since")):null;
    const sinceRev=url.searchParams.has("sinceRevision")?Number(url.searchParams.get("sinceRevision")):null;
    if(sinceVersion!==null&&(!Number.isSafeInteger(sinceVersion)||sinceVersion<0))return send({error:"Versi tidak sah."},400);
    if(sinceRev!==null&&(!Number.isSafeInteger(sinceRev)||sinceRev<0))return send({error:"Revisi tidak sah."},400);
    const timeoutSec=Number(url.searchParams.get("timeout")||20);
    const minTimeoutMs=Deno.env.get("MUSE_TEST_POLL_MS")?250:1000;
    const timeoutMs=Math.max(minTimeoutMs,Math.min(25000,Number.isFinite(timeoutSec)?timeoutSec*1000:20000));
    // A-01: pollMs dikunci di sisi server (mengabaikan query klien yang bisa membanjiri DB).
    const pollMs=serverPollMs();
    let lastKnownRev=initialRow.revision;
    let lastVer=await readGlobalVersion();
    const baselineRevision=sinceRev!==null?sinceRev:initialRow.revision;
    const baselineVersion=sinceVersion!==null?sinceVersion:lastVer;

    // Cek awal dari initialRow (tanpa baca DB ulang bila sudah ada pesan baru atau revisi berbeda).
    const initialSnap=snapshot(initialRow.document,actor,after,pageOpts);
    const initialHasNew=(actor!=="owner"&&initialSnap.messages.length>0)
     ||(sinceRev!==null&&initialRow.revision!==sinceRev)
     ||(sinceVersion!==null&&lastVer!==null&&lastVer>sinceVersion);
    if(initialHasNew){
     const out=actor==="owner"?attachDiagnostics(studioKey,initialSnap,initialRow.document):initialSnap;
     return send({changed:true,version:lastVer??0,revision:initialRow.revision,...out,...(actor==="owner"?{owner}:{self:actor})});
    }

    const hit=await waitForStudioChange({
     studioKey,timeoutMs,pollMs,signal:req.signal,
     checkNow:async()=>{
      // A-01: Probe ringan HANYA select=revision (singleflight per studio) —
      // document JSONB penuh TIDAK dibaca kecuali revision benar-benar berubah!
      const curRev=await probeRevision();
      if(curRev===null||curRev===lastKnownRev)return null;
      lastKnownRev=curRev;
      const [row]=await db(scope);
      if(!row)return null;
      const curVer=await readGlobalVersion();
      if(curVer!==null)lastVer=curVer;
      if(actor!=="owner"){
       const m=row.document.members.find((item:any)=>item.id===actor);
       if(employeeTokenStatus(m,tokenHash)!=="ok")return {revoked:true};
      }
      const snap=snapshot(row.document,actor,after,pageOpts);
      const hasNewMsgs=actor!=="owner"&&snap.messages.length>0;
      const verChanged=baselineVersion!==null&&curVer!==null&&curVer>baselineVersion;
      const revChanged=row.revision!==baselineRevision;
      if(hasNewMsgs||verChanged||revChanged){
       const out=actor==="owner"?attachDiagnostics(studioKey,snap,row.document):snap;
       return {changed:true,version:curVer??0,revision:row.revision,...out,...(actor==="owner"?{owner}:{self:actor})};
      }
      return null;
     }
    });
    if(hit&&(hit as any).revoked)return send({error:"Akses pegawai telah dicabut atau token salah."},401);
    if(hit)return send(hit);
    return send({changed:false,timeout:true,version:lastVer??0,revision:lastKnownRev,cursor:after,...(actor==="owner"?{owner}:{self:actor})});
   }finally{
    slot.release();
   }
  }

  // --- RT-02 (A-01 hardened): Server-Sent Events terkendali (/stream) ---
  if(leaf==="stream"){
   if(req.method!=="GET")return send({error:"Gunakan GET."},405);
   const slot=acquireRealtimeSlot(studioKey,actor);
   if(!slot.ok){
    if(actor!=="owner")recordConnectionEvent(studioKey,actor,{ok:false,status:429,reason:slot.reason||"rate_limited",endpoint:"stream"});
    return send({error:"Terlalu banyak koneksi stream aktif. Tunggu sebentar lalu coba lagi."},429,{"Retry-After":String(slot.retryAfter)});
   }
   let streamCreated=false;
   try{
    const [initialRow]=await db(scope);
    if(!initialRow){
     if(actor!=="owner"){recordConnectionEvent(studioKey,actor,{ok:false,status:401,reason:"token_invalid",endpoint:"stream"});return send({error:"Token tidak sah."},401);}
     if(viaGoogle&&!ownerAllowed(googleEmail,parseOwnerEmails(Deno.env.get("OWNER_EMAILS"))))return send({error:"Studio ini hanya untuk pengguna yang diizinkan."},403);
     return send({onboarding:true,owner},409);
    }
    if(actor!=="owner"){
     const m0=initialRow.document.members.find((item:any)=>item.id===actor);
     const st=employeeTokenStatus(m0,tokenHash);
     if(st==="expired"){recordConnectionEvent(studioKey,actor,{ok:false,status:401,reason:"token_expired",endpoint:"stream"});return send({error:"Token kedaluwarsa. Terbitkan token baru."},401);}
     if(st!=="ok"){recordConnectionEvent(studioKey,actor,{ok:false,status:401,reason:"token_mismatch",endpoint:"stream"});return send({error:"Akses pegawai telah dicabut atau token salah."},401);}
     recordConnectionEvent(studioKey,actor,{ok:true,status:200,endpoint:"stream",client:clientTag});
    }
    let lastSentRev=url.searchParams.has("sinceRevision")?Number(url.searchParams.get("sinceRevision")):-1;
    let curAfter=after;
    // A-01: durasi dan interval probe dikunci di server (tidak dikendalikan query klien).
    const maxDurationMs=serverStreamMaxMs();
    const pollMs=serverPollMs();
    const stream=createStudioStream({
     studioKey,maxDurationMs,pollMs,signal:req.signal,onEnd:slot.release,
     readState:async(initial)=>{
      let row:any;
      if(initial){
       row=initialRow;
      }else{
       const curRev=await probeRevision();
       if(curRev===null||curRev===lastSentRev)return null;
       const [freshRow]=await db(scope);
       row=freshRow;
      }
      if(!row)return null;
      if(actor!=="owner"){
       const m=row.document.members.find((item:any)=>item.id===actor);
       if(employeeTokenStatus(m,tokenHash)!=="ok")throw Error("Akses dicabut.");
      }
      if(!initial&&row.revision===lastSentRev)return null;
      lastSentRev=row.revision;
      const curVer=await readGlobalVersion();
      const rawSnap=snapshot(row.document,actor,actor==="owner"?0:curAfter,pageOpts);
      const snap=actor==="owner"?attachDiagnostics(studioKey,rawSnap,row.document):rawSnap;
      if(actor!=="owner"&&snap.cursor>curAfter)curAfter=snap.cursor;
      return {revision:row.revision,version:curVer??0,...snap,...(actor==="owner"?{owner}:{self:actor})};
     }
    });
    streamCreated=true;
    return new Response(stream,{status:200,headers:{...cors,"Content-Type":"text/event-stream; charset=utf-8","Cache-Control":"no-cache, no-transform","X-Accel-Buffering":"no"}});
   }finally{
    if(!streamCreated)slot.release();
   }
  }

  const write=req.method==="POST";let a:any;
  if(write){const body=await req.text();if(body.length>(actor==="owner"?80000:18000))return send({error:"Permintaan terlalu panjang."},413);
   try{a=JSON.parse(body)}catch{return send({error:"JSON tidak sah."},400)}
   if(!a||!uuid.test(a.requestId))return send({error:"requestId UUID wajib untuk setiap operasi."},400);
  }
  // R-3 (Fase 2): short-circuit sinceRevision — SUDAH ADA untuk pemilik,
  // kini berlaku juga untuk pegawai (hook/konektor jalan sebagai pegawai).
  // Probe murah select=revision; bila revisi sama, jawab {unchanged:true}
  // tanpa baca snapshot penuh. Gerbang after===0 dipertahankan sesuai
  // kontrak yang didokumentasikan (rencana §2.1 R-3).
  // R1 (tindak lanjut): cek status token pegawai DULU sebelum short-circuit.
  // Token pegawai kedaluwarsa/dicabut yang menebak revisi saat ini sebelumnya
  // mendapat 200 {unchanged:true} (oracle 1-bit) — kini 401. Status token
  // tersimpan di dalam dokumen, jadi jalur pegawai memakai baca baris penuh
  // (bukan probe select=revision); jalur pemilik tetap memakai probe murah
  // karena auth pemilik sudah terverifikasi di atas (studio./Google JWT).
  if(!write&&after===0&&url.searchParams.has("sinceRevision")){
   const expected=Number(url.searchParams.get("sinceRevision"));
   if(!Number.isSafeInteger(expected)||expected<0)return send({error:"Revisi tidak sah."},400);
   if(actor!=="owner"){
    const [row]=await db(scope);
    if(!row)return send({error:"Token tidak sah."},401);
    const em=row.document?.members?.find((item:any)=>item.id===actor);
    const emStatus=employeeTokenStatus(em,tokenHash);
    if(emStatus==="expired"){recordConnectionEvent(studioKey,actor,{ok:false,status:401,reason:"token_expired",endpoint:leaf||"agent"});return send({error:"Token kedaluwarsa. Terbitkan token baru."},401);}
    if(emStatus!=="ok"){recordConnectionEvent(studioKey,actor,{ok:false,status:401,reason:"token_mismatch",endpoint:leaf||"agent"});return send({error:"Akses pegawai telah dicabut atau token salah."},401);}
    recordConnectionEvent(studioKey,actor,{ok:true,status:200,endpoint:leaf||"agent",client:clientTag});
    if(row.revision===expected)return send({self:actor,revision:expected,unchanged:true});
    // Revisi berubah: jatuh ke loop utama (baca ulang + snapshot penuh).
   }else{
    const [latest]=await db(scope+"&select=revision");
    if(latest?.revision===expected)return send({owner,revision:expected,unchanged:true});
   }
  }

  for(let attempt=0;attempt<7;attempt++){
   const [row]=await db(scope);
   if(!row){
    if(actor!=="owner")return send({error:"Token tidak sah."},401);
    if(viaGoogle&&!ownerAllowed(googleEmail,parseOwnerEmails(Deno.env.get("OWNER_EMAILS"))))return send({error:"Studio ini hanya untuk pengguna yang diizinkan."},403);
    if(!write)return send({onboarding:true,owner});
    if(a.type!=="init")return send({error:"Bentuk tim terlebih dahulu."},409);
    let document;try{document=table==="muse_linked_workspaces"?seedStudio(fresh,a):fresh(a.count)}catch(e:any){return send({error:e.message},400)}
    document.name=String(a.name||"Studio Muse").trim().slice(0,60)||"Studio Muse";
    document.receipts.push({id:a.requestId,actor});
    const inserted=await db("","POST",{owner_id:owner,document});if(!inserted.length)continue;
    const rev=Number.isSafeInteger(inserted[0]?.revision)?inserted[0].revision:1;
    publishStudioEvent(studioKey,{eventType:"init",revision:rev});
    return send({...attachDiagnostics(studioKey,snapshot(document),document),owner,revision:rev});
   }
   const s=row.document;
   const m=s.members.find((item:any)=>item.id===actor);
   if(actor!=="owner"){
    const status=employeeTokenStatus(m,tokenHash);
    if(status==="expired"){recordConnectionEvent(studioKey,actor,{ok:false,status:401,reason:"token_expired",endpoint:leaf||"agent"});return send({error:"Token kedaluwarsa. Terbitkan token baru."},401);}
    if(status!=="ok"){recordConnectionEvent(studioKey,actor,{ok:false,status:401,reason:"token_mismatch",endpoint:leaf||"agent"});return send({error:"Akses pegawai telah dicabut atau token salah."},401);}
    recordConnectionEvent(studioKey,actor,{ok:true,status:200,endpoint:leaf||"agent",client:clientTag});
    const expiry=tokenExpiry(m);
    if(expiry.needsStamp)m.tokenExpiresAt=new Date(expiry.expiresAt).toISOString();
   }
   const response=(rev:number,paging?:{tail:boolean,limit:number|null})=>{
    const baseSnap=snapshot(s,actor,after,paging);
    const enriched=actor==="owner"?attachDiagnostics(studioKey,baseSnap,s):baseSnap;
    // R-3 (Fase 2): revision ikut dikembalikan ke pegawai — tanpa ini
    // pegawai tidak bisa memakai sinceRevision (dulu hanya /wait & /stream
    // yang memberinya revision; GET /agent tidak). Aditif, tanpa ubah isi.
    return {...enriched,...(actor==="owner"?{owner,revision:rev}:{self:actor,revision:rev})};
   };
   // R-6 (Fase 2): GET "hanya baca" hanya menambal lastSeen bila sudah
   // >5 menit (LAST_SEEN_BEAT_MS, seperti /ping) — bukan tiap >=60 detik.
   const shouldPing=!!m&&(!m.lastSeen||Date.now()-Date.parse(m.lastSeen)>LAST_SEEN_BEAT_MS);
   if(write&&["driveStatus","driveConnect","driveFinish","driveRetry"].includes(a.type)){
    if(actor!=="owner")return send({error:"Khusus pemilik studio."},403);
    try{return send({owner,...await driveAction(driveCtx(studioKey),a,s.name,driveRedirect(reqOriginHeader))})}catch(e:any){return send({error:e.message},400)}
   }
   if(write&&a.type==="runAgentNow"){
    if(actor!=="owner")return send({error:"Khusus pemilik studio."},403);
    const aiSt=aiEnginePublicStatus((k:string)=>Deno.env.get(k));
    if(!aiSt.configured){
     return send({error:"Mesin AI Built-in belum aktif di Supabase. Setel 1 secret: supabase secrets set GEMINI_API_KEY=... (atau nyalakan Worker VPS / akun Muse)."},400);
    }
    const jobs:any[]=[];
    if(a.taskId){
     const t=s.tasks.find((x:any)=>x.id===a.taskId&&x.status!=="done");
     if(!t)return send({error:"Tugas tidak ditemukan atau sudah selesai."},400);
     jobs.push({kind:"task",memberId:t.assignee,taskId:t.id,isRevision:(t.reopenedCount||0)>0});
    }else if(a.roomId){
     const mt=(s.meetings||[]).find((x:any)=>x.room===a.roomId&&x.active);
     if(mt){
      const waiting=mt.mode==="round-robin"?[mt.participants[mt.turnIndex]].filter(Boolean):mt.participants.filter((id:string)=>!(mt.responded||[]).includes(id));
      for(const mid of waiting)jobs.push({kind:"meeting",memberId:mid,roomId:mt.room});
     }else{
      const lastChat=s.messages.findLast((x:any)=>x.room===a.roomId&&x.kind==="chat"&&!x.task);
      const rObj=s.rooms.find((r:any)=>r.id===a.roomId);
      const targetId=a.memberId||rObj?.members?.[0];
      if(targetId)jobs.push({kind:"chat",memberId:targetId,roomId:a.roomId,messageId:lastChat?.id||null});
     }
    }else if(a.memberId){
     const queued=s.tasks.find((x:any)=>x.assignee===a.memberId&&x.status==="queued");
     if(queued)jobs.push({kind:"task",memberId:a.memberId,taskId:queued.id,isRevision:(queued.reopenedCount||0)>0});
     else{
      const activeMt=(s.meetings||[]).find((x:any)=>x.active&&x.participants.includes(a.memberId)&&!(x.responded||[]).includes(a.memberId));
      if(activeMt)jobs.push({kind:"meeting",memberId:a.memberId,roomId:activeMt.room});
      else jobs.push({kind:"chat",memberId:a.memberId,roomId:"studio",messageId:s.messages.findLast((x:any)=>x.room==="studio"&&x.kind==="chat"&&!x.task)?.id||null});
     }
    }else{
     // Bangunkan semua tugas antrean (maks 4) & rapat aktif!
     for(const mt of (s.meetings||[]).filter((x:any)=>x.active&&!x.awaitingOwnerBrief)){
      const waiting=mt.mode==="round-robin"?[mt.participants[mt.turnIndex]].filter(Boolean):mt.participants.filter((id:string)=>!(mt.responded||[]).includes(id));
      for(const mid of waiting)jobs.push({kind:"meeting",memberId:mid,roomId:mt.room});
     }
     for(const t of s.tasks.filter((x:any)=>x.status==="queued").slice(0,4)){
      jobs.push({kind:"task",memberId:t.assignee,taskId:t.id,isRevision:(t.reopenedCount||0)>0});
     }
    }
    if(!jobs.length)return send({...response(row.revision),executed:0});
    const out=await runAutoWave({initialJobs:jobs,studioKey,mutateDoc:makeDocMutator(table,owner,studioKey),getEnv:(k:string)=>Deno.env.get(k),maxDepth:7});
    const [latestRow]=await db(scope);
    if(out.newMessages?.length&&latestRow?.document?.telegram?.botToken&&latestRow.document.telegram.enabled!==false){
     const tgPush=runBackground(dispatchTelegramMessages(latestRow.document,out.newMessages,{resolveFile:makeTelegramFileResolver(studioKey,endpointBase)}));
     if(tgPush)await tgPush;
    }
    const snapOut=latestRow?attachDiagnostics(studioKey,snapshot(latestRow.document,"owner",0),latestRow.document):response(row.revision);
    return send({...snapOut,owner,revision:latestRow?.revision??row.revision,executed:out.executed});
   }
   if(write&&a.type==="smartAssist"){
    if(actor!=="owner")return send({error:"Khusus pemilik studio."},403);
    const aiSt=aiEnginePublicStatus((k:string)=>Deno.env.get(k));
    const jobs:any[]=[];
    if(a.taskId){
     const t=s.tasks.find((x:any)=>x.id===a.taskId&&x.status!=="done");
     if(!t)return send({error:"Tugas tidak ditemukan atau sudah selesai."},400);
     jobs.push({kind:"task",memberId:t.assignee,taskId:t.id,isRevision:(t.reopenedCount||0)>0});
    }else if(a.roomId){
     const mt=(s.meetings||[]).find((x:any)=>x.room===a.roomId&&x.active);
     if(mt){
      const waiting=mt.mode==="round-robin"?[mt.participants[mt.turnIndex]].filter(Boolean):mt.participants.filter((id:string)=>!(mt.responded||[]).includes(id));
      for(const mid of waiting)jobs.push({kind:"meeting",memberId:mid,roomId:mt.room});
     }
    }else if(a.memberId){
     const openTask=s.tasks.find((x:any)=>x.assignee===a.memberId&&["queued","active"].includes(x.status));
     if(openTask)jobs.push({kind:"task",memberId:a.memberId,taskId:openTask.id,isRevision:(openTask.reopenedCount||0)>0});
     else{
      const activeMt=(s.meetings||[]).find((x:any)=>x.active&&x.participants.includes(a.memberId)&&!(x.responded||[]).includes(a.memberId));
      if(activeMt)jobs.push({kind:"meeting",memberId:a.memberId,roomId:activeMt.room});
     }
    }else{
     for(const mt of (s.meetings||[]).filter((x:any)=>x.active&&!x.awaitingOwnerBrief)){
      const waiting=mt.mode==="round-robin"?[mt.participants[mt.turnIndex]].filter(Boolean):mt.participants.filter((id:string)=>!(mt.responded||[]).includes(id));
      for(const mid of waiting)jobs.push({kind:"meeting",memberId:mid,roomId:mt.room});
     }
     for(const t of s.tasks.filter((x:any)=>x.status==="queued").slice(0,4)){
      jobs.push({kind:"task",memberId:t.assignee,taskId:t.id,isRevision:(t.reopenedCount||0)>0});
     }
    }
    if(!jobs.length)return send({...response(row.revision),executed:0,mode:aiSt.configured?"ai":"smart-local"});
    if(aiSt.configured){
     const out=await runAutoWave({initialJobs:jobs,studioKey,mutateDoc:makeDocMutator(table,owner,studioKey),getEnv:(k:string)=>Deno.env.get(k),maxDepth:7});
     const [latestRow]=await db(scope);
     if(out.newMessages?.length&&latestRow?.document?.telegram?.botToken&&latestRow?.document?.telegram?.enabled!==false){
      const tgMirror=runBackground(dispatchTelegramMessages(latestRow.document,out.newMessages,{resolveFile:makeTelegramFileResolver(studioKey,endpointBase)}));
      if(tgMirror)await tgMirror;
     }
     const snapOut=latestRow?attachDiagnostics(studioKey,snapshot(latestRow.document,"owner",0),latestRow.document):response(row.revision);
     return send({...snapOut,owner,revision:latestRow?.revision??row.revision,executed:out.executed,mode:"ai"});
    }
    if(s.receipts.some((v:any)=>v.id===a.requestId&&v.actor===actor))return send({...response(row.revision),executed:0,mode:"smart-local"});
    const beforeLocalSeq=s.seq||0;
    const localOut=runSmartLocalWave({doc:s,jobs,maxDepth:5});
    s.receipts.push({id:a.requestId,actor});
    s.receipts=trimReceipts(s.receipts);
    const nextRev=row.revision+1;
    const upd=await db(scope+"&revision=eq."+row.revision,"PATCH",{document:s,revision:nextRev});
    if(!upd.length)continue;
    publishStudioEvent(studioKey,{eventType:"review",revision:nextRev});
    if(s.telegram?.botToken&&s.telegram?.enabled!==false){
     const freshLocal=(s.messages||[]).filter((m:any)=>m.id>beforeLocalSeq&&m.actor!=="owner"&&m.kind==="chat");
     if(freshLocal.length){
      const tgLocal=runBackground(dispatchTelegramMessages(s,freshLocal,{resolveFile:makeTelegramFileResolver(studioKey,endpointBase)}));
      if(tgLocal)await tgLocal;
     }
    }
    return send({...response(nextRev),executed:localOut.executed,mode:"smart-local"});
   }
   if(write&&a.type==="meetingConclusion"){
    if(actor!=="owner")return send({error:"Khusus pemilik studio."},403);
    return send({owner,meetingConclusion:synthesizeMeetingConclusion(s,a.room||"studio"),meetingConclusionSource:"template-local"});
   }
    if(write&&a.type==="telegramStatus"){
     if(actor!=="owner")return send({error:"Khusus pemilik studio."},403);
     const tg=s.telegram;
     if(!tg?.botToken||!validTelegramToken(tg.botToken))return send({owner,configured:false,ok:false,error:"Bot Telegram belum dikonfigurasi."});
     const info=await getTelegramWebhookInfo(tg.botToken);
     return send({
      owner,configured:true,botUsername:tg.botUsername||"",enabled:tg.enabled!==false,
      mirrorMode:tg.mirrorMode||"all",allowedChatIdsCount:(tg.allowedChatIds||[]).length,
      commandsSynced:!!tg.commandsSynced,lastUpdateAt:tg.lastUpdateAt||null,
      webhookInfo:info
     });
    }
    if(write&&a.type==="testTelegramBot"){
     if(actor!=="owner")return send({error:"Khusus pemilik studio."},403);
     const tg=s.telegram;
     if(!tg?.botToken||!validTelegramToken(tg.botToken))return send({error:"Bot Telegram belum dikonfigurasi."},400);
     const chatIds=normalizeTelegramChatIds(tg.allowedChatIds||[]);
     if(!chatIds.length)return send({error:"Belum ada Chat ID Telegram terdaftar. Isi Chat ID Anda atau kirim /pair "+String(tg.pairingCode||"")+" ke bot."},400);
     const defRoom=(s.rooms||[]).find((r:any)=>r.id===(tg.defaultRoom||"studio"))||s.rooms[0];
     let sent=0,lastErr="";
     for(const cid of chatIds){
      const r=await sendTelegramHtml(
       tg.botToken,cid,
       "⚡ <b>Uji Koneksi Bot Telegram Pro · "+escapeTgHtml(s.name||"Ruang Muse")+"</b>\nSemua pegawai siap berdiskusi langsung dari Telegram! Ketik nama pegawai tanpa <code>@</code>, swipe-reply pesan mereka, atau gunakan tombol cepat di bawah:",
       {replyMarkup:buildMenuKeyboard(s,defRoom)}
      );
      if(r.ok)sent+=1;else lastErr=r.error||"gagal";
     }
     return send({owner,ok:sent>0,sent,error:sent>0?"":lastErr});
    }
    if(write&&a.type==="testWebhook"){
    if(actor!=="owner")return send({error:"Khusus pemilik studio."},403);
    const isOwnerTarget=a.target==="owner";
    const targetMember=isOwnerTarget?null:s.members.find((x:any)=>x.active&&x.id===a.id);
    const targetUrl=isOwnerTarget?s.ownerWebhookUrl:targetMember?.webhookUrl;
    const targetSecret=isOwnerTarget?s.ownerWebhookSecret:targetMember?.webhookSecret;
    const targetFormat=isOwnerTarget?(s.ownerWebhookFormat||"standard"):(targetMember?.webhookFormat||"standard");
    if(!targetUrl||!validWebhookUrl(targetUrl,webhookAllowedHosts()))return send({error:"URL webhook belum diatur atau tidak diizinkan."},400);
    const deliveryId=crypto.randomUUID();
    const res=await deliverSignedWebhook({
     url:targetUrl,secret:targetSecret,eventName:"test",deliveryId,format:targetFormat,maxRetries:0,
     payload:{event:"test",deliveryId,studio:s.name,room:"studio",roomName:s.rooms?.[0]?.name||"Studio utama",actor:{id:"owner",name:"Pemilik"},target:isOwnerTarget?{owner:true}:{id:targetMember.id,name:targetMember.name},message:"Uji koneksi webhook Ruang Muse berhasil!",summary:"Uji koneksi webhook Ruang Muse berhasil!",at:new Date().toISOString()},
     allowedHosts:webhookAllowedHosts(),resolver:testDnsResolver(),timeoutMs:4500,
    });
    recordWebhookDelivery(studioKey,{
     deliveryId,targetType:isOwnerTarget?"owner":"member",targetId:isOwnerTarget?null:targetMember?.id,
     targetName:isOwnerTarget?"Pemilik Studio":targetMember?.name||"Pegawai",
     event:"test",format:targetFormat,...res,at:new Date().toISOString(),
    });
    return send({owner,...res,webhookLogs:getStudioWebhookLogs(studioKey)});
   }
   if(write&&a.type==="openFile"){
    const msg=s.messages.find((m:any)=>m.file?.id===a.fileId);
    if(msg?.file.driveId){
     try{requireRoom(s,actor,msg.room);
      const grant=await seal(driveSecret(),"drive-read",{studio:studioKey,id:msg.file.driveId,name:msg.file.name,mime:msg.file.mime,until:Date.now()+900000});
      const link=new URL(endpointBase+"/drive-file");link.search=new URLSearchParams({studio:studioKey,grant}).toString();
      return send({url:link.href,file:msg.file,expiresIn:900,...(actor==="owner"?{owner}:{self:actor})});
     }catch(e:any){return send({error:e.message},403)}
    }
   }
   if(write&&["prepareFile","publishFile","openFile"].includes(a.type)){
    try{
     const validOrigin=allowedOrigin(reqOriginHeader,allowedOrigins())||undefined;
     const drive=(a.type==="prepareFile"||s.uploads?.some((p:any)=>p.id===a.fileId&&p.provider==="drive"))?await directDrive(driveCtx(studioKey),validOrigin):null;
     let savedRevision=row.revision;
     const result=await handleMedia({s,a,drive,actor,scope:studioKey,store:mediaStore(base,admin),save:async()=>{
      if(shouldPing)m.lastSeen=new Date().toISOString();
      const upd=await db(scope+"&revision=eq."+row.revision,"PATCH",{document:s,revision:row.revision+1});
      if(upd.length){savedRevision=row.revision+1;return true;}
      return false;
     }});
     if(!result)continue;
     if(a.type==="publishFile"&&(result as any).published){
      const ev=classifyActionEvent(s,a,actor,{revision:savedRevision});
      publishStudioEvent(studioKey,ev);
      const push=runBackground(dispatchWebhooks(s,ev,{studioKey,endpointBase,allowedHosts:webhookAllowedHosts(),resolver:testDnsResolver()}));
      if(push)await push;
      // Kirim langsung foto/video/suara/dokumen yang diterbitkan pegawai ke Telegram pemilik!
      if(actor!=="owner"&&s.telegram?.botToken&&s.telegram?.enabled!==false){
       const newestFileMsg=s.messages.findLast((x:any)=>x.file?.id===a.fileId)||s.messages.at(-1);
       if(newestFileMsg&&newestFileMsg.actor===actor&&newestFileMsg.file){
        const tgFilePush=runBackground((async()=>{
         const sent=await dispatchTelegramMessages(s,[newestFileMsg],{resolveFile:makeTelegramFileResolver(studioKey,endpointBase)});
         if(sent.sentLinks?.length){
          await makeDocMutator(table,owner,studioKey)((doc:any)=>{recordTelegramMessageLinks(doc,sent.sentLinks);return true;},"telegram").catch(()=>{});
         }
        })());
        if(tgFilePush)await tgFilePush;
       }
      }
     }
     return send({...result,...(actor==="owner"?{owner,revision:savedRevision}:{self:actor})});
    }catch(e:any){return send({error:e.message},400)}
   }
   if(!write&&!shouldPing)return send(response(row.revision,pageOpts));
   let extraReply:Record<string,unknown>={};
   if(write){
    if(s.receipts.some((v:any)=>v.id===a.requestId&&v.actor===actor))return send(response(row.revision));
    if(a.type==="message"&&messageLimitReached(s))return send({error:"Pesan studio mencapai batas 10.000. Hapus pesan lama atau ekspor riwayat sebelum menulis pesan baru."},413);
    try{
     if(a.type==="credential"){
      const target=s.members.find((x:any)=>x.active&&x.id===a.id);
      if(actor!=="owner"||!target||!(a.hash===null||/^[0-9a-f]{64}$/.test(a.hash)))throw Error("Perubahan kredensial ditolak.");
      if(a.hash===null){delete target.tokenHash;delete target.tokenIssuedAt;delete target.tokenExpiresAt;}
      else{
       target.tokenHash=a.hash;
       target.tokenIssuedAt=validISODate(a.tokenIssuedAt)||new Date().toISOString();
       target.tokenExpiresAt=validISODate(a.tokenExpiresAt)||new Date(Date.now()+TOKEN_TTL_MS).toISOString();
      }
      target.lastSeen=null;
     }else if(a.type==="setWebhook"){
      const target=s.members.find((x:any)=>x.active&&x.id===a.id);
      if(actor!=="owner"||!target)throw Error("Khusus pemilik studio untuk pegawai aktif.");
      const rawUrl=typeof a.url==="string"?a.url.trim():"";
      if(!rawUrl){
       delete target.webhookUrl;delete target.webhookSecret;delete target.webhookEvents;delete target.webhookFormat;delete target.webhookLastStatus;delete target.webhookLastAt;
      }else{
       // A-02: cek sintaksis ketat + resolusi DNS anti-SSRF sebelum menyimpan.
       const check=await resolveAndVerifyWebhookHost(rawUrl,{allowedHosts:webhookAllowedHosts(),resolver:testDnsResolver()});
       if(!check.ok)throw Error("URL webhook ditolak ("+check.reason+"). Gunakan domain HTTPS publik port 443 yang tidak mengarah ke jaringan privat.");
       const events=Array.isArray(a.events)&&a.events.length?a.events.filter((e:any)=>webhookEventChoices.includes(e)):webhookEventChoices.slice(0,6);
       if(!events.length)throw Error("Pilih minimal satu jenis pemicu webhook.");
       const format=WEBHOOK_FORMATS.includes(a.format)?a.format:(target.webhookFormat||"standard");
       // A-04: cek keberadaan secret lama SEBELUM menimpa target.webhookSecret.
       const hadSecret=!!target.webhookSecret;
       const keep=a.keepSecret===true&&hadSecret;
       const secret=keep?target.webhookSecret:randomHex(32);
       target.webhookUrl=rawUrl;target.webhookSecret=secret;target.webhookEvents=events;target.webhookFormat=format;
       if(!keep)extraReply={webhookSecret:secret,secretRotated:hadSecret};
      }
     }else if(a.type==="setOwnerWebhook"){
      if(actor!=="owner")throw Error("Khusus pemilik studio.");
      const rawUrl=typeof a.url==="string"?a.url.trim():"";
      if(!rawUrl){delete s.ownerWebhookUrl;delete s.ownerWebhookSecret;delete s.ownerWebhookFormat;}
      else{
       const check=await resolveAndVerifyWebhookHost(rawUrl,{allowedHosts:webhookAllowedHosts(),resolver:testDnsResolver()});
       if(!check.ok)throw Error("URL webhook pemilik ditolak ("+check.reason+"). Gunakan domain HTTPS publik port 443.");
       const format=WEBHOOK_FORMATS.includes(a.format)?a.format:(s.ownerWebhookFormat||"standard");
       const hadSecret=!!s.ownerWebhookSecret;
       const keep=a.keepSecret===true&&hadSecret;
       const secret=keep?s.ownerWebhookSecret:randomHex(32);
       s.ownerWebhookUrl=rawUrl;s.ownerWebhookSecret=secret;s.ownerWebhookFormat=format;
       if(!keep)extraReply={ownerWebhookSecret:secret,secretRotated:hadSecret};
      }
     }else if(a.type==="setTelegramBot"){
      if(actor!=="owner")throw Error("Khusus pemilik studio.");
      if(a.disconnect===true){
       if(s.telegram?.botToken)await deleteTelegramWebhook(s.telegram.botToken).catch(()=>{});
       delete s.telegram;
      }else{
       const rawTok=typeof a.botToken==="string"?a.botToken.trim():"";
       const tokenToUse=rawTok||s.telegram?.botToken||"";
       if(!validTelegramToken(tokenToUse))throw Error("Token Bot Telegram tidak sah. Salin token persis dari @BotFather (format 123456789:ABC...).");
       let botUsername=s.telegram?.botUsername||"";
       if(rawTok||!botUsername){
        const info=await getTelegramBotInfo(tokenToUse);
        if(!info.ok)throw Error("Token Bot Telegram ditolak oleh Telegram API: "+(info.error||"tidak sah"));
        botUsername=info.username||botUsername;
       }
       const allowedChatIds=a.allowedChatIds!==undefined
        ?normalizeTelegramChatIds(a.allowedChatIds)
        :(s.telegram?.allowedChatIds||[]);
       const defaultRoom=s.rooms.some((r:any)=>r.id===a.defaultRoom)?a.defaultRoom:(s.telegram?.defaultRoom||"studio");
       const mirrorMode=normalizeTelegramMirrorMode(a.mirrorMode!==undefined?a.mirrorMode:(s.telegram?.mirrorMode||"all"));
       const enabled=a.enabled!==false;
       const webhookSecret=(a.rotateSecret===true||!s.telegram?.webhookSecret)?randomHex(24):s.telegram.webhookSecret;
       const pairingCode=(a.rotatePair===true||!s.telegram?.pairingCode)?String(100000+(crypto.getRandomValues(new Uint32Array(1))[0]%900000)):s.telegram.pairingCode;
       const webhookUrl=endpointBase+"/telegram?studio="+owner+(table==="muse_linked_workspaces"?"&t=linked":"");
       let webhookActive=!!s.telegram?.webhookActive;
       let webhookError="";
       if(a.registerWebhook!==false&&enabled){
        const wh=await setTelegramWebhook(tokenToUse,webhookUrl,webhookSecret);
        webhookActive=wh.ok;
        if(!wh.ok)webhookError=wh.error||"gagal mendaftarkan webhook";
       }else if(a.registerWebhook===false||!enabled){
        await deleteTelegramWebhook(tokenToUse).catch(()=>{});
        webhookActive=false;
       }
       const cmdRes=enabled?await setTelegramCommands(tokenToUse).catch(()=>({ok:false})):{ok:!!s.telegram?.commandsSynced};
       const commandsSynced=!!cmdRes.ok;
       s.telegram={
        ...(s.telegram||{}),
        botToken:tokenToUse,botUsername,allowedChatIds,defaultRoom,mirrorMode,enabled,
        webhookSecret,webhookActive,commandsSynced,pairingCode,
        lastUpdateAt:s.telegram?.lastUpdateAt||null
       };
       extraReply={telegramSetup:{botUsername,webhookUrl,webhookActive,commandsSynced,mirrorMode,webhookError,pairingCode,...(a.includeSecret?{webhookSecret}:{})}};
      }
     }else if(a.type==="setInboundWebhook"){
      if(actor!=="owner")throw Error("Khusus pemilik studio.");
      if(a.enabled===false){
       delete s.inboundWebhookHash;delete s.inboundWebhookCreatedAt;
      }else{
       const prefix=table==="muse_linked_workspaces"?"museinw.":"musein.";
       const rawTok=prefix+owner+"."+randomHex(32);
       s.inboundWebhookHash=await sha256Hex(rawTok);
       s.inboundWebhookCreatedAt=new Date().toISOString();
       extraReply={inboundToken:rawTok};
      }
     }else if(a.type==="setAutoPilot"){
      if(actor!=="owner")throw Error("Khusus pemilik studio.");
      s.autoPilotFallback=a.enabled!==false;
     }else if(a.type==="generatePlaybook"){
      if(actor!=="owner")throw Error("Khusus pemilik studio.");
      const gen=await generatePlaybookSmart({doc:s,goal:a.goal||"",roomId:a.room||"studio",preset:a.preset||"",studioKey,getEnv:(k:string)=>Deno.env.get(k)});
      change(s,{type:"playbook",...gen.playbook},"owner");
      const createdPb=(s.playbooks||[]).at(-1);
      if(a.runNow&&createdPb){
       change(s,{type:"runPlaybook",id:createdPb.id,topic:String(a.topic||a.goal||createdPb.name).slice(0,120),context:String(a.context||"").slice(0,2000),priority:a.priority||"normal"},"owner");
      }
      extraReply={generatedMode:gen.mode,playbookId:createdPb?.id||null};
     }else if(a.type==="orchestrateGoal"){
      if(actor!=="owner")throw Error("Khusus pemilik studio.");
      const plan=await orchestrateGoalSmart({doc:s,goal:a.goal||"",roomId:a.room||"studio",priority:a.priority||"normal",studioKey,getEnv:(k:string)=>Deno.env.get(k)});
      const createdIds:string[]=[];
      for(const tk of plan.tasks){
       change(s,{type:"task",room:plan.room,title:tk.title,detail:tk.detail,output:tk.output,kind:tk.kind,assignee:tk.assignee,priority:tk.priority,dueAt:null},"owner");
       const last=s.tasks.at(-1);
       if(last)createdIds.push(last.id);
      }
      const mentionIds=[...new Set(plan.tasks.map((t:any)=>t.assignee).filter((id:string)=>id!==plan.coordinatorId))];
      if(!messageLimitReached(s)){
       change(s,{type:"message",room:plan.room,body:plan.summaryMarkdown,mentions:mentionIds},plan.coordinatorId);
      }
      extraReply={orchestratedMode:plan.mode,createdTaskIds:createdIds,taskCount:createdIds.length};
     }else if(a.type==="selfUpgrade"){
      if(actor!=="owner")throw Error("Khusus pemilik studio.");
      const targets=a.id?[a.id]:s.members.filter((x:any)=>x.active).map((x:any)=>x.id);
      const intensity=a.intensity==="discussion"?"discussion":(a.intensity==="deep"||a.intensity==="mastery"?"deep":"standard");
      const summary=await Promise.all(targets.map((mid:string)=>runSelfUpgradeForMember({doc:s,memberId:mid,intensity,studioKey,getEnv:(k:string)=>Deno.env.get(k)})));
      extraReply={upgradedSummary:summary};
     }else if(a.type==="init"){if(actor!=="owner")throw Error("Khusus pemilik.");return send({error:"Studio sudah dibuat. Buka studio yang ada."},409);}
     else change(s,a,actor);
    }catch(e:any){return send({error:e.message},400)}
    s.receipts.push({id:a.requestId,actor});
    s.receipts=trimReceipts(s.receipts);
   }
   if(shouldPing)m.lastSeen=new Date().toISOString();
   const nextRev=row.revision+1;
   const updated=await db(scope+"&revision=eq."+row.revision,"PATCH",{document:s,revision:nextRev});
   if(updated.length){
    if(write){
     const ev=classifyActionEvent(s,a,actor,{revision:nextRev});
     publishStudioEvent(studioKey,ev);
     if(!["credential","setWebhook","setOwnerWebhook","setInboundWebhook","setTelegramBot","setRuntime","setAutoPilot","selfUpgrade","workspace"].includes(a.type)){
      const push=runBackground(dispatchWebhooks(s,ev,{studioKey,endpointBase,allowedHosts:webhookAllowedHosts(),resolver:testDnsResolver()}));
      if(push)await push;
      // Cerminkan pesan/hasil kerja pegawai (baik dari Worker Hybrid maupun akun muse.ai) langsung ke Bot Telegram pemilik!
      if(actor!=="owner"&&["message","publishFile"].includes(a.type)&&s.telegram?.botToken&&s.telegram?.enabled!==false){
       const newestEmpMsg=s.messages.at(-1);
       if(newestEmpMsg&&newestEmpMsg.actor===actor&&newestEmpMsg.kind==="chat"){
        const tgMirror=runBackground((async()=>{
         const sent=await dispatchTelegramMessages(s,[newestEmpMsg],{resolveFile:makeTelegramFileResolver(studioKey,endpointBase)});
         if(sent.sentLinks?.length){
          await makeDocMutator(table,owner,studioKey)((doc:any)=>{recordTelegramMessageLinks(doc,sent.sentLinks);return true;},"telegram").catch(()=>{});
         }
        })());
        if(tgMirror)await tgMirror;
       }
      }
     }
     if(actor==="owner"&&aiEnginePublicStatus((k:string)=>Deno.env.get(k)).configured){
      let autoJobs:any[]=[];
      if(a.type==="orchestrateGoal"&&Array.isArray((extraReply as any).createdTaskIds)){
       for(const tid of (extraReply as any).createdTaskIds.slice(0,4)){
        const tk=s.tasks.find((x:any)=>x.id===tid&&x.status==="queued");
        if(tk)autoJobs.push({kind:"task",memberId:tk.assignee,taskId:tk.id,isRevision:false});
       }
      }else{
       const triggerAction=a.type==="generatePlaybook"&&a.runNow?{type:"runPlaybook",room:a.room||"studio"}:a;
       autoJobs=planAutoExecutions(s,triggerAction,actor);
      }
      if(autoJobs.length){
       const aiRun=runBackground((async()=>{
        const out=await runAutoWave({initialJobs:autoJobs,studioKey,mutateDoc:makeDocMutator(table,owner,studioKey),getEnv:(k:string)=>Deno.env.get(k),maxDepth:7});
        if(out.newMessages?.length&&s.telegram?.botToken&&s.telegram?.enabled!==false){
         const [latestRow]=await database(table,scope).catch(()=>[]);
         const sent=await dispatchTelegramMessages(latestRow?.document||s,out.newMessages,{resolveFile:makeTelegramFileResolver(studioKey,endpointBase)});
         if(sent.sentLinks?.length){
          await makeDocMutator(table,owner,studioKey)((doc:any)=>{recordTelegramMessageLinks(doc,sent.sentLinks);return true;},"telegram").catch(()=>{});
         }
        }
       })());
       if(aiRun)await aiRun;
      }
     }
    }
    return send({...response(nextRev,write?undefined:pageOpts),...extraReply});
   }
  }
  return send({error:"Ruang sedang sibuk. Ulangi dengan requestId yang sama."},409);
 }catch{return send({error:"Layanan data belum dapat dijangkau."},503)}
});
