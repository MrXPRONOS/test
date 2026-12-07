import {DatabaseSync} from 'node:sqlite';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
globalThis.crypto ||= webcrypto;
const root=new URL('.',import.meta.url);
const script=readFileSync(new URL('cloudflare/worker.js',root),'utf8').replace(/^import \{ ASSETS \} from.*\n/,'');
const temp=new URL('cloudflare/worker-test-v19.mjs',root);
writeFileSync(temp,'const ASSETS={};\n'+script);
const worker=(await import(temp.href+'?v19='+Date.now())).default;
const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync(new URL('cloudflare/schema.sql',root),'utf8'));
class Stmt {constructor(s){this.s=s;this.args=[]}bind(...args){this.args=args;return this}first(){return Promise.resolve(this.s.get(...this.args)||null)}all(){return Promise.resolve({results:this.s.all(...this.args)})}run(){return Promise.resolve(this.s.run(...this.args))}}
const DB={prepare(query){return new Stmt(sqlite.prepare(query))},async batch(statements){sqlite.exec('BEGIN');try{const r=[];for(const q of statements)r.push(await q.run());sqlite.exec('COMMIT');return r}catch(e){sqlite.exec('ROLLBACK');throw e}}};
const binary=new Map();
const TASK_FILES={async put(key,data){binary.set(key,Buffer.from(data))},async get(key,type){assert.equal(type,'arrayBuffer');const b=binary.get(key);return b?b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength):null},async delete(key){binary.delete(key)}};
const env={DB,TASK_FILES};
async function request(path,{token,method='GET',payload,file}={}){
 const headers=token?{Authorization:'Bearer '+token}:{};
 let body;
 if(file){body=new FormData();body.append('file',file[0],file[1]);}
 else if(payload!==undefined){headers['Content-Type']='application/json';body=JSON.stringify(payload);}
 const req=new Request('https://gw-suivi.pages.dev'+path,{method,headers,...(body?{body}:{})});
 return await worker.fetch(req,env,{waitUntil(){}});
}
async function json(path,opts){const r=await request(path,opts);return {code:r.status,...await r.json()}}
const ownerCode='test-v19-owner';const digest=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ownerCode))).toString('hex');
sqlite.prepare("INSERT INTO settings(key,value) VALUES('setup_code_hash',?)").run(digest);
let r=await json('/api/auth/signup',{method:'POST',payload:{email:'owner@example.org',password:'owner-password-secret-123',bootstrapCode:ownerCode}});assert.equal(r.code,201,JSON.stringify(r));
r=await json('/api/auth/login',{method:'POST',payload:{identifier:'owner@example.org',password:'owner-password-secret-123'}});assert.equal(r.code,200);const owner=r.access_token;
const people=[];
for(const [name,phone] of [['Employé A','+22890000120'],['Employé B','+22890000121']]){
 const id=crypto.randomUUID(),invite=await json('/api/ops',{method:'POST',token:owner,payload:{op:{type:'person_upsert',person:{id,name,phone}}}});assert.equal(invite.code,201,JSON.stringify(invite));const token=new URL(invite.link).hash.split('=')[1];assert.equal((await json('/api/auth/signup',{method:'POST',payload:{inviteToken:token,password:'employee-password-12345'}})).code,201);const logged=await json('/api/auth/login',{method:'POST',payload:{identifier:phone,password:'employee-password-12345'}});assert.equal(logged.code,200);people.push({id,token:logged.access_token,name});
}
const [a,b]=people;const taskId=crypto.randomUUID();
const task={id:taskId,title:'Création affiche GW',description:'Préparer une affiche pour l’événement.',brief_text:'NOËL POUR LES ENFANTS\nEntrée gratuite\n25 décembre',instructions:'Format carré 1080 x 1080. Couleurs bleu et blanc. Logo en haut.',employee_id:a.id,due_at:new Date(Date.now()+86400000).toISOString(),priority:'high',bonus_amount:0};
r=await json('/api/ops',{method:'POST',token:owner,payload:{op:{type:'task_upsert',task}}});assert.equal(r.code,200,JSON.stringify(r));
assert.equal(sqlite.prepare('SELECT brief_text,instructions FROM tasks WHERE id=?').get(taskId).instructions,task.instructions);
function uploadFile({task=taskId,kind='task',token=owner,name='reference.png',content='PNG demo',type='image/png'}={}){return request(`/api/files/upload?kind=${kind}&id=${task}`,{method:'POST',token,file:[new Blob([content],{type}),name]});}
let upload=await uploadFile();assert.equal(upload.status,201,await upload.clone().text());const item=(await upload.json()).attachment;
assert.equal(item.filename,'reference.png');assert(!JSON.stringify(item).includes('storage_key'));
let data=await request('/api/files/'+item.id,{token:a.token});assert.equal(data.status,200);assert.equal(await data.text(),'PNG demo');assert.match(data.headers.get('content-disposition'),/attachment/);assert.equal(data.headers.get('cache-control'),'private, no-store, max-age=0');
assert.equal((await request('/api/files/'+item.id,{token:b.token})).status,403);
const snapA=await json('/api/snapshot',{token:a.token});assert.equal(snapA.code,200);assert.equal(snapA.attachments.filter(x=>x.task_id===taskId).length,1);
const snapB=await json('/api/snapshot',{token:b.token});assert.equal(snapB.attachments.some(x=>x.id===item.id),false);
assert.equal((await json('/api/files/'+item.id,{token:a.token,method:'DELETE'})).code,403);
assert.equal((await json('/api/files/'+item.id,{token:owner,method:'DELETE'})).code,200);
assert.equal((await json('/api/files/'+item.id,{token:owner})).code,404);
assert.equal((await uploadFile({name:'malicious.html',content:'<script>hi</script>',type:'text/html'})).status,415);
assert.equal((await uploadFile({name:'x.png',content:new Uint8Array(8*1024*1024+1)})).status,413);
// An employee can create a task for a superior and attach the design brief.
const employeeTaskId=crypto.randomUUID();const ownId=sqlite.prepare('SELECT id FROM people WHERE is_superadmin=1').get().id;
r=await json('/api/ops',{method:'POST',token:b.token,payload:{op:{type:'task_upsert',task:{...task,id:employeeTaskId,employee_id:ownId,bonus_amount:0}}}});assert.equal(r.code,200,JSON.stringify(r));
upload=await uploadFile({task:employeeTaskId,token:b.token,name:'plan.docx',content:'DOC demo',type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});assert.equal(upload.status,201);const employeeFile=(await upload.json()).attachment;
assert.equal((await request('/api/files/'+employeeFile.id,{token:a.token})).status,403);
assert.equal((await request('/api/files/'+employeeFile.id,{token:owner})).status,200);
// Permanent tasks use the same form / attachment system.
const permanentId=crypto.randomUUID();r=await json('/api/ops',{method:'POST',token:b.token,payload:{op:{type:'permanent_create',task:{id:permanentId,title:'Gestion clientèle',description:'',brief_text:'Répondre aux messages',instructions:'Noter les cas urgents',employee_id:a.id,priority:'normal'}}}});assert.equal(r.code,200,JSON.stringify(r));
upload=await uploadFile({task:permanentId,kind:'permanent',token:b.token,name:'guide.pdf',content:'PDF demo',type:'application/pdf'});assert.equal(upload.status,201,await upload.clone().text());const permanentFile=(await upload.json()).attachment;
const permSnap=await json('/api/snapshot',{token:a.token});assert.equal(permSnap.attachments.filter(x=>x.task_kind==='permanent').length,1);assert.equal(permSnap.permanent.find(x=>x.id===permanentId).instructions,'Noter les cas urgents');
assert.equal((await request('/api/files/'+permanentFile.id,{token:owner})).status,200);
console.log('PASS V1.9: new briefs, files on punctual/permanent tasks, authorized downloads, private metadata, delete permissions, 8MiB limit, HTML blocked.');