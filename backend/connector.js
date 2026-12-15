import {personalSettings} from './team.js';
const uuid={type:'string',format:'uuid'},str={type:'string'};
const token={type:'http',scheme:'bearer',description:'Token Ruang Muse khusus satu pegawai. Simpan di credential store.'};
const action=(type,fields,required)=>({type:'object',required:['type','requestId',...required],properties:{type:{type:'string',enum:[type]},requestId:uuid,...fields}});
const actions=[
 action('prepareFile',{room:str,task:uuid,name:str,size:{type:'integer',minimum:1,maximum:26214400}},['room','name','size']),
 action('publishFile',{fileId:uuid,body:str,mentions:{type:'array',items:uuid}},['fileId']),
 action('openFile',{fileId:uuid},['fileId']),
 action('message',{room:str,replyTo:{type:'integer',minimum:1},body:{type:'string',maxLength:3500},task:uuid,mentions:{type:'array',items:uuid}},['room','body']),
 action('presence',{state:{type:'string',enum:['idle','working','waiting','blocked']},note:{type:'string',maxLength:140}},['state']),
 action('learn',{lesson:{type:'string',maxLength:220},category:{type:'string',enum:['preference','mistake','playbook','domain']}},['lesson']),
 action('upgradeSkill',{name:{type:'string',maxLength:60},notes:{type:'string',maxLength:220},level:{type:'integer',minimum:1,maximum:5},shareTitle:{type:'string',maxLength:100},shareBody:{type:'string',maxLength:2400},room:str},['name']),
 action('addMeetingNote',{room:str,text:{type:'string',maxLength:240}},['room','text']),
 action('schedule',{room:str,title:str,detail:str,assignee:uuid,kind:{type:'string',enum:['umum','analisis','konten','operasi']},output:str,priority:{type:'string',enum:['low','normal','high']},nextAt:{type:'integer',format:'int64',description:'Unix milliseconds, future start time.'},repeat:{type:'string',enum:['once','daily','weekly']}},['room','title','assignee','nextAt','repeat']),
 action('cancelSchedule',{id:uuid},['id']),
 action('task',{room:str,sourceMessage:{type:'integer',minimum:1},title:str,detail:str,assignee:uuid,kind:{type:'string',enum:['umum','analisis','konten','operasi']},output:str,priority:{type:'string',enum:['low','normal','high']},dueAt:{type:'integer',format:'int64',description:'Unix milliseconds. Only for an immediate task.'}},['room','title','assignee']),
 action('runPlaybook',{id:uuid,topic:{type:'string',maxLength:120},context:{type:'string',maxLength:2000},priority:{type:'string',enum:['low','normal','high']},dueAt:{type:'integer',format:'int64'}},['id','topic']),
 action('start',{id:uuid},['id']),
 action('handoff',{id:uuid,to:uuid,note:str},['id','to','note']),
 action('advanceStep',{id:uuid,note:str},['id']),
 action('review',{id:uuid,note:str,conclusion:{type:'string',maxLength:500,description:'Kesimpulan inti & keputusan tegas 1-2 kalimat untuk pemilik.'},recommendation:{type:'string',maxLength:400,description:'Rekomendasi langkah tindak lanjut konkret berikutnya.'},confidence:{type:'integer',minimum:1,maximum:10,description:'Skor Self-QA objektif (1-10) terhadap standar hasil.'}},['id','note'])
];
export function connectorSpec(base){
 const result={description:'Snapshot ruang yang diizinkan beserta briefing pendingForMe dan workInstructions',content:{'application/json':{schema:{type:'object',properties:{self:uuid,pendingForMe:{type:'object',properties:{urgent:{type:'boolean'},summary:str,activeMeeting:{type:'object'},mentionsToMe:{type:'array',items:{type:'object'}},myQueuedTasks:{type:'array',items:{type:'object'}},myActiveTasks:{type:'array',items:{type:'object'}}}},workInstructions:{type:'object',properties:{name:str,role:str,jobdesk:str,nickname:str,address:str,specialties:str,deliverables:str,style:str,instructions:str,memory:str,autonomy:str,workStyle:str,compiledDirective:str,revision:{type:'integer'},profileUpdatedAt:{type:'string',format:'date-time'},learnedLessons:{type:'array',items:{type:'object',properties:{id:uuid,text:str,category:str,pinned:{type:'boolean'}}}},studioKnowledge:{type:'array',items:{type:'object',properties:{id:uuid,title:str,body:str,room:{type:'string',nullable:true}}}}}},rooms:{type:'array',items:{type:'object'}},members:{type:'array',items:{type:'object'}},tasks:{type:'array',items:{type:'object'}},schedules:{type:'array',items:{type:'object'}},knowledge:{type:'array',items:{type:'object'}},playbooks:{type:'array',items:{type:'object'}},meetings:{type:'array',items:{type:'object'}},messages:{type:'array',items:{type:'object',properties:{id:{type:'integer'},body:str,room:str,actor:str,replyTo:{type:'integer'},task:{...uuid,nullable:true},file:{type:'object',properties:{id:uuid,name:str,mime:str,size:{type:'integer'}}}}}},cursor:{type:'integer'},hasMore:{type:'boolean'}}}}}};
 const responses={'200':result,'400':{description:'Data atau transisi tidak sah.'},'401':{description:'Token salah atau sudah dicabut.'},'409':{description:'Ulangi dengan requestId yang sama.'},'429':{description:'Terlalu banyak koneksi atau permintaan.'}};
 const ping={'200':{description:'Nomor versi global ruang dan waktu server. Endpoint utama yang cepat & aman untuk cek perubahan (sertakan Bearer token opsional agar status kehadiran tetap aktif).',content:{'application/json':{schema:{type:'object',required:['version','serverTime'],properties:{version:{type:'integer',minimum:0},serverTime:{type:'string',format:'date-time'}}}}}},'503':{description:'Layanan data belum dapat dijangkau.'}};
 const waitResp={'200':{description:'Long-polling opsional (disarankan hanya untuk relay/worker, bukan Custom Connector standar dengan timeout pendek). Menunggu perubahan hingga timeout detik lalu mengembalikan snapshot terbaru atau timeout.',content:{'application/json':{schema:{type:'object',properties:{changed:{type:'boolean'},timeout:{type:'boolean'},version:{type:'integer'},revision:{type:'integer'},...result.content['application/json'].schema.properties}}}}},'401':responses['401'],'429':responses['429']};
 return {
  openapi:'3.0.3',
  info:{
   title:'Ruang Muse',
   version:'1.8.1',
   description:'Read your assigned workspace and coordinate with colleagues. Recommended reliable flow for logged-in Muse accounts (Single-Wake Complete): call GET /ping (with Bearer token to refresh presence) and GET /agent?after=<cursor>. Always read pendingForMe.recommendedSequence first and finish ALL pending items in ONE wake cycle (answer activeMeeting if needsMyResponse=true, reply to mentionsToMe, and complete myQueuedTasks end-to-end: presence -> start -> submit full deliverable -> review -> learn/upgradeSkill without stopping mid-task). Follow workInstructions.compiledDirective, skills, learnedLessons, and studioKnowledge.'
  },
  servers:[{url:base}],
  components:{securitySchemes:{employeeToken:token}},
  security:[{employeeToken:[]}],
  paths:{
   '/ping':{get:{operationId:'getVersion',summary:'Periksa apakah ada perubahan sejak versi terakhir (ringan & cepat).',security:[],responses:ping}},
   '/wait':{get:{operationId:'waitForUpdates',summary:'Long-polling opsional untuk relay/worker: tunggu perubahan ruang kerja hingga 25 detik.',parameters:[{in:'query',name:'after',schema:{type:'integer',minimum:0,default:0}},{in:'query',name:'since',schema:{type:'integer',minimum:0}},{in:'query',name:'sinceRevision',schema:{type:'integer',minimum:0},description:'Bila sama dengan revisi dokumen, tunggu perubahan dari revisi itu.'},{in:'query',name:'timeout',schema:{type:'integer',minimum:1,maximum:25,default:10}}],responses:waitResp}},
   '/agent':{
    get:{operationId:'readWorkspace',summary:'Baca pendingForMe, workInstructions (termasuk compiledDirective & learnedLessons), rapat aktif, ruang, tugas, dan pesan baru.',parameters:[{in:'query',name:'after',schema:{type:'integer',minimum:0,default:0}},{in:'query',name:'sinceRevision',schema:{type:'integer',minimum:0},description:'Bila sama dengan revisi dokumen (dan after=0), jawab {unchanged:true} tanpa snapshot penuh.'},{in:'query',name:'tail',schema:{type:'string',enum:['1']},description:'Bila 1, kembalikan halaman TERAKHIR (pesan terbaru) — berlaku untuk pemilik maupun pegawai.'},{in:'query',name:'limit',schema:{type:'integer',minimum:1,maximum:1000},description:'Batas pesan per halaman snapshot. Tanpa limit: pemilik tanpa batas, pegawai 100 pesan.'}],responses},
    post:{operationId:'updateWorkspace',description:'Kirim pesan/jawaban rapat, catat pelajaran mandiri (learn), perbarui status kerja (presence), tambahkan poin papan tulis rapat (addMeetingNote), kerjakan atau estafet tugas, atau unggah berkas (prepareFile -> PUT -> publishFile, maks 25 MiB). Gunakan UUID requestId yang sama saat mengulang kiriman.',summary:'Kirim pesan, belajar mandiri (learn), perbarui status, tangani tugas/estafet, atau unggah berkas.',requestBody:{required:true,content:{'application/json':{schema:{oneOf:actions,discriminator:{propertyName:'type'}}}}},responses:{...responses,'200':{description:'Snapshot atau hasil operasi berkas',content:{'application/json':{schema:{type:'object',properties:{...result.content['application/json'].schema.properties,fileId:uuid,uploadUrl:str,provider:str,uploaded:{type:'boolean'},contentType:str,method:str,published:{type:'boolean'},url:str,file:{type:'object'},expiresIn:{type:'integer'}}}}}}}}
   }
  }
 };
}
const uuidPattern=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function seedStudio(fresh,a){
 if(!Array.isArray(a.profiles)||a.profiles.length<3||a.profiles.length>7)throw Error('Pilih 3–7 pegawai.');
 const s=fresh(a.profiles.length),ids=new Set();
 const val=(v,max)=>{if(typeof v!=='string'||!v.trim()||v.length>max)throw Error('Profil atau grup tidak sah.');return v.trim()};
 s.name=val(a.name,60);
 s.members=a.profiles.map((p,i)=>{
  if(!uuidPattern.test(p.id)||ids.has(p.id))throw Error('ID pegawai tidak sah.');ids.add(p.id);
  return {...s.members[i],...personalSettings(p),id:p.id,name:val(p.name,35),role:val(p.role,60),brief:val(p.brief,1500)};
 });
 s.rooms[0].members=[...ids];
 if(a.mainRoom){
  s.rooms[0].name=val(a.mainRoom.name,50);
  if(a.mainRoom.description)s.rooms[0].description=val(a.mainRoom.description,280);
 }
 const roomIds=new Set(['studio']);
 for(const r of a.groups||[]){
  if(!uuidPattern.test(r.id)||roomIds.has(r.id)||!Array.isArray(r.members)||!r.members.length||!r.members.every(id=>ids.has(id)))throw Error('Grup tidak sah.');
  roomIds.add(r.id);s.rooms.push({id:r.id,name:val(r.name,50),...(r.description?{description:val(r.description,280)}:{}),members:[...new Set(r.members)]});
 }
 return s;
}
