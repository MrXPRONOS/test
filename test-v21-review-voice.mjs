import {DatabaseSync} from 'node:sqlite';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {webcrypto,createHash} from 'node:crypto';
globalThis.crypto ||= webcrypto;
const root=new URL('.',import.meta.url);
const src=readFileSync(new URL('cloudflare/worker.js',root),'utf8').replace(/^import \{ ASSETS \} from.*\n/,'');
const temporary=new URL('cloudflare/worker-test-v20.mjs',root);
writeFileSync(temporary,'const ASSETS={};\n'+src);
const worker=(await import(temporary.href+'?'+Date.now())).default;
const sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('cloudflare/schema.sql',root),'utf8'));
class Stmt{constructor(s){this.s=s;this.a=[]}bind(...args){this.a=args;return this}first(){return Promise.resolve(this.s.get(...this.a)||null)}all(){return Promise.resolve({results:this.s.all(...this.a)})}run(){return Promise.resolve(this.s.run(...this.a))}}
const DB={prepare(q){return new Stmt(sql.prepare(q))},async batch(arr){sql.exec('BEGIN');try{const out=[];for(const s of arr)out.push(await s.run());sql.exec('COMMIT');return out}catch(e){sql.exec('ROLLBACK');throw e}}};
const files=new Map(),TASK_FILES={async put(k,d){files.set(k,Buffer.from(d))},async get(k){const b=files.get(k);return b?b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength):null},async delete(k){files.delete(k)}};
const env={DB,TASK_FILES};
async function request(path,{token,method='GET',payload,file}={}){const headers=token?{Authorization:'Bearer '+token}:{};let body;if(file){body=new FormData();body.append('file',new Blob([file.bytes],{type:file.mime}),file.name)}else if(payload!==undefined){headers['Content-Type']='application/json';body=JSON.stringify(payload)}return worker.fetch(new Request('https://gw-suivi.pages.dev'+path,{method,headers,...(body?{body}:{})}),env,{waitUntil(){}})}
async function json(path,opts){const r=await request(path,opts);return {code:r.status,...await r.json()}}
const ownerCode='owner-test-v20';const digest=createHash('sha256').update(ownerCode).digest('hex');
sql.prepare("INSERT INTO settings(key,value) VALUES('setup_code_hash',?)").run(digest);
let r=await json('/api/auth/signup',{method:'POST',payload:{email:'owner@demo.test',password:'owner-password-secret-123',bootstrapCode:ownerCode}});assert.equal(r.code,201,JSON.stringify(r));
r=await json('/api/auth/login',{method:'POST',payload:{identifier:'owner@demo.test',password:'owner-password-secret-123'}});assert.equal(r.code,200);const owner=r.access_token;
const users=[];for(const [name,phone] of [['Designer','+22890000241'],['Autre collaborateur','+22890000242']]){const id=crypto.randomUUID();r=await json('/api/ops',{method:'POST',token:owner,payload:{op:{type:'person_upsert',person:{id,name,phone}}}});assert.equal(r.code,201,JSON.stringify(r));const invite=new URL(r.link).hash.split('=')[1];r=await json('/api/auth/signup',{method:'POST',payload:{inviteToken:invite,password:'employee-password-12345'}});assert.equal(r.code,201);r=await json('/api/auth/login',{method:'POST',payload:{identifier:phone,password:'employee-password-12345'}});assert.equal(r.code,200);users.push({id,token:r.access_token});}
const [designer,stranger]=users;
const create=async(name)=>{const id=crypto.randomUUID();const task={id,title:name,description:'Créer un visuel',employee_id:designer.id,due_at:new Date(Date.now()+86400000).toISOString(),priority:'normal',bonus_amount:0};const z=await json('/api/ops',{method:'POST',token:owner,payload:{op:{type:'task_upsert',task}}});assert.equal(z.code,200,JSON.stringify(z));return id};
const simple=await create('Répondre aux clients');
r=await json('/api/ops',{method:'POST',token:designer.token,payload:{op:{type:'submit_task',id:simple,note:''}}});assert.equal(r.code,400,'checkbox must be checked');
r=await json('/api/ops',{method:'POST',token:designer.token,payload:{op:{type:'submit_task',id:simple,note:'',done:true}}});assert.equal(r.code,200,JSON.stringify(r));assert.equal(sql.prepare('SELECT status,employee_note FROM tasks WHERE id=?').get(simple).status,'submitted');assert.equal(sql.prepare('SELECT employee_note FROM tasks WHERE id=?').get(simple).employee_note,'');
assert.equal(sql.prepare("SELECT COUNT(*) as n FROM notifications WHERE recipient_id=(SELECT id FROM people WHERE is_superadmin=1) AND resource_id=? AND title='Travail livré pour validation'").get(simple).n,1,'Requester is notified');
r=await json('/api/ops',{method:'POST',token:designer.token,payload:{op:{type:'submit_task',id:simple,note:'',done:true}}});assert.equal(r.code,200,'idempotent submit');
assert.equal(sql.prepare("SELECT COUNT(*) as n FROM notifications WHERE resource_id=? AND title='Travail livré pour validation'").get(simple).n,1,'No double notification');
const t=await create('Livrer affiche en HD');
const bytes=crypto.getRandomValues(new Uint8Array(40005));bytes[0]=0x89;bytes[1]=0x50;bytes[2]=0x4e;bytes[3]=0x47;
const upload=(token,purpose='delivery',name='affiche-originale.png',data=bytes,mime='image/png')=>request(`/api/files/upload?kind=task&id=${t}&purpose=${purpose}`,{token,method:'POST',file:{name,bytes:data,mime}});
assert.equal((await upload(owner)).status,403,'Owner cannot impersonate designer uploading deliverable');
assert.equal((await upload(stranger.token)).status,403,'Colleague cannot upload');
assert.equal((await upload(designer.token,'reference')).status,403,'Designer cannot create references');
assert.equal((await upload(designer.token,'unknown')).status,400);
const uploaded=await upload(designer.token);assert.equal(uploaded.status,201,await uploaded.clone().text());const record=(await uploaded.json()).attachment;
assert.equal(record.purpose,'delivery');assert.equal(record.size,bytes.length);assert(!JSON.stringify(record).includes('storage_key'));
const direct=await request('/api/files/'+record.id,{token:owner});assert.equal(direct.status,200);assert.equal(direct.headers.get('content-type'),'application/octet-stream');assert.equal(direct.headers.get('cache-control'),'private, no-store, max-age=0');
const downloaded=Buffer.from(await direct.arrayBuffer());assert.equal(createHash('sha256').update(downloaded).digest('hex'),createHash('sha256').update(bytes).digest('hex'),'byte-perfect upload/download');
assert.equal((await request('/api/files/'+record.id,{token:stranger.token})).status,403,'No access for unrelated employee');
assert.equal((await request('/api/files/'+record.id,{token:designer.token})).status,200,'Designer can download own');
const snapshot=await json('/api/snapshot',{token:owner});assert.equal(snapshot.code,200);assert.equal(snapshot.attachments.find(f=>f.id===record.id).purpose,'delivery');
r=await json('/api/ops',{method:'POST',token:designer.token,payload:{op:{type:'submit_task',id:t,note:'Voici le fichier HD.',done:true}}});assert.equal(r.code,200,JSON.stringify(r));
assert.equal((await request('/api/files/'+record.id,{method:'DELETE',token:designer.token})).status,403,'Designer cannot delete after submission');
assert.equal((await request('/api/files/'+record.id,{token:owner})).status,200,'Requester downloads after submission');
const r2=await create('Soumission sans note mais PDF');
const pdfBytes=Buffer.from('%PDF-1.7\n\0 original PDF data ...\n%%EOF','utf8');
const file=await request(`/api/files/upload?kind=task&id=${r2}&purpose=delivery`,{method:'POST',token:designer.token,file:{name:'dossier.pdf',mime:'application/pdf',bytes:pdfBytes}});assert.equal(file.status,201);
const result=(await file.json()).attachment;assert.deepEqual(Buffer.from(await(await request('/api/files/'+result.id,{token:owner})).arrayBuffer()),pdfBytes);
assert.equal((await json('/api/ops',{token:designer.token,method:'POST',payload:{op:{type:'submit_task',id:r2,note:'',done:true}}})).code,200,'PDF plus checkbox works');
const previous=await create('Ancien client hors ligne');
assert.equal((await json('/api/ops',{token:designer.token,method:'POST',payload:{op:{type:'submit_task',id:previous,note:'Ancien message de compte rendu'}}})).code,200,'Old pending submissions still valid');

// V1.11 — reviewer is the actual requester, regardless of admin role.
const makeTask=async(token,assignee,title,bonus=0)=>{
 const id=crypto.randomUUID(),due=new Date(Date.now()+86400000).toISOString();
 const response=await json('/api/ops',{method:'POST',token,payload:{op:{type:'task_upsert',task:{id,title,description:'Instructions',employee_id:assignee,due_at:due,bonus_before:due,bonus_amount:bonus,priority:'normal'}}}});
 assert.equal(response.code,200,JSON.stringify(response));return id;
};
const review=(token,id,status,admin_note='',other={})=>json('/api/ops',{method:'POST',token,payload:{op:{type:'task_patch',id,patch:{status,admin_note,...other}}}});
const nonAdminRequesterTask=await makeTask(stranger.token,designer.id,'Employé demande au designer');
assert.equal((await json('/api/ops',{method:'POST',token:designer.token,payload:{op:{type:'submit_task',id:nonAdminRequesterTask,note:'Fait',done:true}}})).code,200);
let z=await review(owner,nonAdminRequesterTask,'approved');assert.equal(z.code,403,'Superadmin not creator cannot approve');
z=await review(owner,nonAdminRequesterTask,'changes_requested','Refaire');assert.equal(z.code,403,'Superadmin cannot request change');
z=await review(designer.token,nonAdminRequesterTask,'approved');assert.equal(z.code,403,'Executor cannot approve');
z=await review(stranger.token,nonAdminRequesterTask,'approved');assert.equal(z.code,200,'Employee requester can validate');
assert.equal(sql.prepare('SELECT status FROM tasks WHERE id=?').get(nonAdminRequesterTask).status,'approved');
assert.equal(sql.prepare("SELECT count(*) n FROM notifications WHERE resource_id=? AND title='Travail validé'").get(nonAdminRequesterTask).n,1,'executor notified of approval');

// Reviewer with a bonus still allowed: bonus is calculated server side.
const bonusTask=await makeTask(owner,designer.id,'Création visuel avec prime',1500);
assert.equal((await json('/api/ops',{method:'POST',token:designer.token,payload:{op:{type:'submit_task',id:bonusTask,note:'Fait',done:true}}})).code,200);
assert.equal((await review(stranger.token,bonusTask,'approved')).code,403);
assert.equal((await review(owner,bonusTask,'approved')).code,200,'Requester admin with bonus can approve');
assert.equal(sql.prepare('SELECT bonus_awarded FROM tasks WHERE id=?').get(bonusTask).bonus_awarded,1500);

// Correction request may be explained by an AUDIO message only; audio is private and bytes unchanged.
const correctionTask=await makeTask(owner,designer.id,'Refaire affiche');
assert.equal((await json('/api/ops',{method:'POST',token:designer.token,payload:{op:{type:'submit_task',id:correctionTask,note:'',done:true}}})).code,200);
assert.equal((await review(owner,correctionTask,'changes_requested')).code,400,'Requires text or voice');
const voiceBytes=Buffer.from('OggS GW Suivi voice audio bytes \0\x01\x02', 'binary');
const uploadVoice=async(token,context,purpose='reference',taskId=correctionTask)=>await request(`/api/files/upload?kind=task&id=${taskId}&purpose=${purpose}&voice_context=${context}`,{method:'POST',token,file:{name:'note-vocale.ogg',bytes:voiceBytes,mime:'audio/ogg'}});
assert.equal((await uploadVoice(designer.token,'correction')).status,403,'Executor cannot pretend to be requester');
assert.equal((await uploadVoice(stranger.token,'correction')).status,403,'Unrelated colleague cannot upload correction audio');
assert.equal((await uploadVoice(owner,'correction','delivery')).status,403,'Correction notes must be requester references and cannot be deposited as delivery by the requester');
const voiceRes=await uploadVoice(owner,'correction');assert.equal(voiceRes.status,201,await voiceRes.clone().text());
const voiceInfo=(await voiceRes.json()).attachment;assert.equal(voiceInfo.voice_context,'correction');assert.equal(voiceInfo.purpose,'reference');
const voiceSnapshot=await json('/api/snapshot',{token:owner});assert.equal(voiceSnapshot.attachments.find(x=>x.id===voiceInfo.id).voice_context,'correction','Sync carries the correction voice label');
assert.deepEqual(Buffer.from(await(await request('/api/files/'+voiceInfo.id,{token:designer.token})).arrayBuffer()),voiceBytes,'Voice is unmodified');
assert.equal((await request('/api/files/'+voiceInfo.id,{token:stranger.token})).status,403,'Unrelated staff cannot listen');
assert.equal((await review(owner,correctionTask,'changes_requested')).code,200,'Audio-only correction accepted');
assert.equal(sql.prepare('SELECT status FROM tasks WHERE id=?').get(correctionTask).status,'changes_requested');
assert.match(sql.prepare('SELECT admin_note FROM tasks WHERE id=?').get(correctionTask).admin_note,/vocales/);
assert.equal(sql.prepare("SELECT count(*) n FROM notifications WHERE resource_id=? AND title='Modification demandée'").get(correctionTask).n,1,'Executor notified about change request');
const wrongContext=await uploadVoice(owner,'submission','delivery',correctionTask);assert.equal(wrongContext.status,403,'Only assignee uploads voice on deliverables');
const deliveryVoice=await uploadVoice(designer.token,'submission','delivery',correctionTask);assert.equal(deliveryVoice.status,201,await deliveryVoice.clone().text());
const deliveryInfo=(await deliveryVoice.json()).attachment;assert.equal(deliveryInfo.voice_context,'submission');
assert.deepEqual(Buffer.from(await(await request('/api/files/'+deliveryInfo.id,{token:owner})).arrayBuffer()),voiceBytes);
assert.equal((await json('/api/ops',{method:'POST',token:designer.token,payload:{op:{type:'submit_task',id:correctionTask,note:'',done:true}}})).code,200,'Resubmitted with voice only');
assert.equal((await review(owner,correctionTask,'approved')).code,200,'Requester finally approves correction');

const briefTask=await makeTask(owner,designer.id,'Note initiale');
const voiceBrief=await uploadVoice(owner,'brief','reference',briefTask);assert.equal(voiceBrief.status,201,'Requester can attach initial instruction voice');
const briefInfo=(await voiceBrief.json()).attachment;assert.equal(briefInfo.voice_context,'brief');
assert.equal((await uploadVoice(designer.token,'brief','reference',briefTask)).status,403,'Assignee cannot tamper with requester voice');

console.log('PASS V1.11: only requester approves or requests correction (even with bonuses); audio-only correction, voice brief and delivery; exact audio bytes; isolated access; notifications; resubmission.');