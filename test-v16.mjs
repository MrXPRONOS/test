import {DatabaseSync} from 'node:sqlite';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
globalThis.crypto ||= webcrypto;
const source=readFileSync(new URL('cloudflare/worker.js',import.meta.url),'utf8').replace(/^import \{ ASSETS \} from.*\n/,'');
writeFileSync(new URL('cloudflare/worker-test-v16.mjs',import.meta.url),'const ASSETS={};\n'+source);
const worker=(await import(new URL('cloudflare/worker-test-v16.mjs',import.meta.url).href+'?v16')).default;
const conn=new DatabaseSync(':memory:');conn.exec(readFileSync(new URL('cloudflare/schema.sql',import.meta.url),'utf8'));
class Stmt{constructor(stmt){this.stmt=stmt;this.args=[]}bind(...a){this.args=a;return this}first(){return Promise.resolve(this.stmt.get(...this.args)||null)}all(){return Promise.resolve({results:this.stmt.all(...this.args)})}run(){return Promise.resolve(this.stmt.run(...this.args))}}
const DB={prepare(sql){return new Stmt(conn.prepare(sql))},async batch(xs){conn.exec('BEGIN');try{const out=[];for(const x of xs)out.push(await x.run());conn.exec('COMMIT');return out}catch(e){conn.exec('ROLLBACK');throw e}}};
const env={DB};
async function call(path,body={},token='',method='POST'){
 const req=new Request('https://gw-suivi.pages.dev'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(method==='POST'?{body:JSON.stringify(body)}:{})});
 const response=await worker.fetch(req,env,{waitUntil(){}});return {code:response.status,...await response.json()};
}
async function signupOwner(){const code='test-owner-token',digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code));conn.prepare('INSERT INTO settings(key,value) VALUES (?,?)').run('setup_code_hash',Buffer.from(digest).toString('hex'));let r=await call('/api/auth/signup',{name:'Propriétaire',email:'owner@company.test',password:'owner-secret-password-123',bootstrapCode:code});assert.equal(r.code,201,JSON.stringify(r));r=await call('/api/auth/login',{identifier:'owner@company.test',password:'owner-secret-password-123'});assert.equal(r.code,200);return r.access_token;}
async function signupAdmin(owner){let r=await call('/api/super/invite',{name:'Direction',email:'boss@company.test',phone:'+22890001000'},owner);assert.equal(r.code,201,JSON.stringify(r));r=await call('/api/auth/signup',{inviteToken:new URL(r.link).hash.slice('#invite='.length),password:'manager-password-123'});assert.equal(r.code,201,JSON.stringify(r));r=await call('/api/auth/login',{identifier:'boss@company.test',password:'manager-password-123'});return r.access_token;}
async function signupEmp(admin,name,phone){let r=await call('/api/ops',{op:{type:'person_upsert',person:{id:crypto.randomUUID(),name,phone}}},admin);assert.equal(r.code,201,JSON.stringify(r));r=await call('/api/auth/signup',{inviteToken:new URL(r.link).hash.slice('#invite='.length),password:'employee-secret-123'});assert.equal(r.code,201,JSON.stringify(r));r=await call('/api/auth/login',{identifier:phone,password:'employee-secret-123'});assert.equal(r.code,200);return r.access_token;}
const owner=await signupOwner(),admin=await signupAdmin(owner),emp=await signupEmp(admin,'Aide A','+22890002000'),outsider=await signupEmp(admin,'Aide B','+22890003000');
const all=(await call('/api/snapshot',{},owner,'GET')).people;
const manager=all.find(x=>x.role==='admin'&&x.email==='boss@company.test'),worker1=all.find(x=>x.phone==='+22890002000'),worker2=all.find(x=>x.phone==='+22890003000');assert(manager&&worker1&&worker2);
const tid=crypto.randomUUID();const due=new Date(Date.now()+86400000).toISOString();let r=await call('/api/ops',{op:{type:'task_upsert',task:{id:tid,title:'Répondre à une demande',employee_id:manager.id,priority:'high',due_at:due,assignment_message:'Merci de m’envoyer une confirmation.'},notify_app:true}},emp);
assert.equal(r.code,200,JSON.stringify(r));assert.equal(conn.prepare('SELECT created_by FROM tasks WHERE id=?').get(tid).created_by,worker1.id);
assert.equal(conn.prepare('SELECT assignment_message FROM tasks WHERE id=?').get(tid).assignment_message,'Merci de m’envoyer une confirmation.');
r=await call('/api/snapshot',{},admin,'GET');assert.equal(r.notifications.length,1);assert.equal(r.notifications[0].kind,'task');
assert.equal((await call('/api/snapshot',{},outsider,'GET')).notifications.length,0);
const noticeId=r.notifications[0].id;
assert.equal((await call('/api/ops',{op:{type:'notification_read',id:noticeId}},outsider)).code,200);
assert.equal(conn.prepare('SELECT read_at FROM notifications WHERE id=?').get(noticeId).read_at,null);
assert.equal((await call('/api/ops',{op:{type:'notification_read',id:noticeId}},admin)).code,200);
assert(conn.prepare('SELECT read_at FROM notifications WHERE id=?').get(noticeId).read_at);
const t2=crypto.randomUUID();r=await call('/api/ops',{op:{type:'task_upsert',task:{id:t2,title:'Sans notification',employee_id:manager.id,due_at:due},notify_app:false}},emp);assert.equal(r.code,200);assert.equal(conn.prepare('SELECT count(*) n FROM notifications WHERE recipient_id=?').get(manager.id).n,1);
const permanentId=crypto.randomUUID();r=await call('/api/ops',{op:{type:'permanent_create',task:{id:permanentId,title:'Assistance clientèle',description:'Répondre aux clients en continu',employee_id:worker1.id,priority:'normal',assignment_message:'Merci de rester disponible.'},notify_app:true}},admin);assert.equal(r.code,200,JSON.stringify(r));
assert.equal(conn.prepare('SELECT status FROM permanent_tasks WHERE id=?').get(permanentId).status,'active');
assert.equal((await call('/api/snapshot',{},emp,'GET')).permanent.length,1);assert.equal((await call('/api/snapshot',{},outsider,'GET')).permanent.length,0);
assert.equal((await call('/api/snapshot',{},emp,'GET')).notifications.length,1);
const logId=crypto.randomUUID();r=await call('/api/ops',{op:{type:'permanent_log',id:permanentId,entry_id:logId,note:'12 clients assistés'}},emp);assert.equal(r.code,200,JSON.stringify(r));
r=await call('/api/ops',{op:{type:'permanent_log',id:permanentId,entry_id:crypto.randomUUID(),note:'Tentative non autorisée'}},outsider);assert.equal(r.code,403);
assert.equal(conn.prepare('SELECT count(*) n FROM permanent_updates WHERE task_id=?').get(permanentId).n,1);
r=await call('/api/ops',{op:{type:'permanent_toggle',id:permanentId,status:'paused'}},outsider);assert.equal(r.code,403);
r=await call('/api/ops',{op:{type:'permanent_toggle',id:permanentId,status:'paused'}},admin);assert.equal(r.code,200);
r=await call('/api/ops',{op:{type:'permanent_log',id:permanentId,entry_id:crypto.randomUUID(),note:'Paused'}},emp);assert.equal(r.code,409);
r=await call('/api/ops',{op:{type:'permanent_toggle',id:permanentId,status:'active'}},owner);assert.equal(r.code,200);
// Current-password protection and unique contact rules.
r=await call('/api/profile',{name:'Aide A',email:'aide@example.org',phone:'+22890004000',password:'wrong'},emp);assert.equal(r.code,403);
r=await call('/api/profile',{name:'Aide A Modifié',email:'aide@example.org',phone:'+22890003000',password:'employee-secret-123'},emp);assert.equal(r.code,409);
r=await call('/api/profile',{name:'Aide A Modifié',email:'aide@example.org',phone:'+22890004000',password:'employee-secret-123'},emp);assert.equal(r.code,200,JSON.stringify(r));
r=await call('/api/auth/login',{identifier:'aide@example.org',password:'employee-secret-123'});assert.equal(r.code,200);
r=await call('/api/auth/login',{identifier:'+22890004000',password:'employee-secret-123'});assert.equal(r.code,200);
r=await call('/api/auth/login',{identifier:'+22890002000',password:'employee-secret-123'});assert.equal(r.code,401);
// Recipients' private contact details are not exposed in the public directory.
const directory=(await call('/api/snapshot',{},emp,'GET')).people.find(x=>x.id===manager.id);assert.equal(directory.phone,'');
r=await call('/api/share/prepare',{id:tid,kind:'task'},emp);assert.equal(r.code,200,JSON.stringify(r));assert(r.whatsapp.startsWith('https://wa.me/22890001000?text='));assert(r.email.startsWith('mailto:boss%40company.test?subject='));assert(decodeURIComponent(r.whatsapp).includes('*GW SUIVI'));
r=await call('/api/share/prepare',{id:tid,kind:'task'},outsider);assert.equal(r.code,403);
r=await call('/api/share/prepare',{id:permanentId,kind:'permanent'},admin);assert.equal(r.code,200);assert(r.whatsapp.includes('text='));
const config=await call('/api/push/config',{},emp,'GET');assert.equal(config.code,200);assert.equal(config.available,false,'push activation only after private secrets configured');
assert.equal(conn.prepare('SELECT count(*) n FROM people').get().n,4);
console.log('PASS V1.6: task inbox, opt-out, confidentiality, permanent ownership/activity/pause, profile password and uniqueness, WhatsApp/email composer.');