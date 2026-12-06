import {DatabaseSync} from 'node:sqlite';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const root=new URL('.',import.meta.url),wsrc=readFileSync(new URL('cloudflare/worker.js',root),'utf8');
const workerTest=new URL('cloudflare/worker-test-v15.mjs',root);
writeFileSync(workerTest,'const ASSETS={};\n'+wsrc.replace(/^import \{ ASSETS \} from.*\n/,''));
const worker=(await import(workerTest.href+'?v15')).default;
const conn=new DatabaseSync(':memory:');conn.exec(readFileSync(new URL('cloudflare/schema.sql',root),'utf8'));
class Statement{constructor(s){this.s=s;this.args=[]}bind(...a){this.args=a;return this}first(){return Promise.resolve(this.s.get(...this.args)||null)}all(){return Promise.resolve({results:this.s.all(...this.args)})}run(){return Promise.resolve(this.s.run(...this.args))}}
const DB={prepare(sql){return new Statement(conn.prepare(sql))},async batch(xs){conn.exec('BEGIN');try{const out=[];for(const x of xs)out.push(await x.run());conn.exec('COMMIT');return out}catch(e){conn.exec('ROLLBACK');throw e}}};
async function api(path,body={},token='',method='POST'){
 const req=new Request('https://gw-suivi.pages.dev'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(method==='POST'?{body:JSON.stringify(body)}:{})});
 const res=await worker.fetch(req,{DB});return {code:res.status,...await res.json()};
}
async function registerOwner(){const setup='owner-code-v15',d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(setup));conn.prepare('INSERT INTO settings(key,value) VALUES (?,?)').run('setup_code_hash',Buffer.from(d).toString('hex'));let r=await api('/api/auth/signup',{email:'owner@company.test',password:'password-secret-super',bootstrapCode:setup});assert.equal(r.code,201,JSON.stringify(r));r=await api('/api/auth/login',{identifier:'owner@company.test',password:'password-secret-super'});assert.equal(r.code,200);return r.access_token;}
async function registerAdmin(owner){let r=await api('/api/super/invite',{name:'Manager',phone:'+22890001111'},owner);assert.equal(r.code,201,JSON.stringify(r));r=await api('/api/auth/signup',{inviteToken:new URL(r.link).hash.slice('#invite='.length),password:'password-secret-admin'});assert.equal(r.code,201,JSON.stringify(r));r=await api('/api/auth/login',{identifier:'+22890001111',password:'password-secret-admin'});return r.access_token;}
async function registerEmployee(admin,name,phone){let r=await api('/api/ops',{op:{type:'person_upsert',person:{id:crypto.randomUUID(),name,phone}}},admin);assert.equal(r.code,201,JSON.stringify(r));r=await api('/api/auth/signup',{inviteToken:new URL(r.link).hash.slice('#invite='.length),password:'password-secret-employee'});assert.equal(r.code,201,JSON.stringify(r));r=await api('/api/auth/login',{identifier:phone,password:'password-secret-employee'});return r.access_token;}
const owner=await registerOwner(),admin=await registerAdmin(owner),employee=await registerEmployee(admin,'Salarié A','+22890002222'),outsider=await registerEmployee(admin,'Salarié B','+22890003333');
const people=(await api('/api/snapshot',{},owner,'GET')).people;
const manager=people.find(x=>x.role==='admin'&&!x.is_superadmin),subjectEmployee=people.find(x=>x.phone==='+22890002222'),other=people.find(x=>x.phone==='+22890003333');
assert(manager&&subjectEmployee&&other);
const issue=crypto.randomUUID();
let r=await api('/api/ops',{op:{type:'incident_create',incident:{id:issue,target_id:manager.id,reporter_id:other.id,title:'Retards de validation',description:'Le 2 et le 5 décembre : documents vérifiés trop tard.',category:'tasks',occurrence_count:2,status:'resolved',prevention_plan:'Auto-clôturé par attaquant'}}},employee);
assert.equal(r.code,200,JSON.stringify(r));
let row=conn.prepare('SELECT * FROM incidents WHERE id=?').get(issue);
assert.equal(row.reporter_id,subjectEmployee.id);assert.equal(row.target_id,manager.id);assert.equal(row.occurrence_count,2);assert.equal(row.status,'open');assert.equal(row.prevention_plan,'');
let snap=await api('/api/snapshot',{},employee,'GET');assert.equal(snap.incidents.length,1);snap=await api('/api/snapshot',{},admin,'GET');assert.equal(snap.incidents.length,1);snap=await api('/api/snapshot',{},owner,'GET');assert.equal(snap.incidents.length,1);snap=await api('/api/snapshot',{},outsider,'GET');assert.equal(snap.incidents.length,0,'unrelated staff must not see issue');
r=await api('/api/ops',{op:{type:'incident_update',id:issue,patch:{response_note:'Je reconnais le retard, le processus était flou.'}}},admin);assert.equal(r.code,200);
r=await api('/api/ops',{op:{type:'incident_update',id:issue,patch:{status:'resolved'}}},employee);assert.equal(r.code,403,'reporter cannot resolve');
r=await api('/api/ops',{op:{type:'incident_update',id:issue,patch:{status:'resolved'}}},admin);assert.equal(r.code,400,'closing needs prevention plan');
r=await api('/api/ops',{op:{type:'incident_update',id:issue,patch:{status:'in_progress',prevention_plan:'Checklist obligatoire + responsable de relecture.'}}},owner);assert.equal(r.code,200);
r=await api('/api/ops',{op:{type:'incident_repeat',id:issue}},outsider);assert.equal(r.code,403);
r=await api('/api/ops',{op:{type:'incident_repeat',id:issue}},employee);assert.equal(r.code,200);assert.equal(conn.prepare('SELECT occurrence_count FROM incidents WHERE id=?').get(issue).occurrence_count,3);
r=await api('/api/ops',{op:{type:'incident_update',id:issue,patch:{response_note:'Changement par tiers'}}},owner);assert.equal(r.code,403,'owners cannot impersonate subject');
r=await api('/api/ops',{op:{type:'incident_update',id:issue,patch:{status:'resolved'}}},admin);assert.equal(r.code,200);assert.equal(conn.prepare('SELECT status FROM incidents WHERE id=?').get(issue).status,'resolved');
r=await api('/api/ops',{op:{type:'incident_repeat',id:issue}},employee);assert.equal(r.code,409,'resolved incident cannot repeat');
r=await api('/api/ops',{op:{type:'incident_create',incident:{id:crypto.randomUUID(),target_id:subjectEmployee.id,title:'self',description:'same user',category:'other'}}},employee);assert.equal(r.code,400);
r=await api('/api/ops',{op:{type:'incident_create',incident:{id:crypto.randomUUID(),target_id:other.id,title:'fake',description:'illegal category',category:'fake'}}},employee);assert.equal(r.code,400);
// No bonus remains valid, and deadline is mandatory for every role.
const due=new Date(Date.now()+86400000).toISOString();let id=crypto.randomUUID();r=await api('/api/ops',{op:{type:'task_upsert',task:{id,title:'Demander un appui sans prime',employee_id:manager.id,due_at:due,priority:'normal',bonus_amount:0}}},employee);assert.equal(r.code,200,JSON.stringify(r));let task=conn.prepare('SELECT * FROM tasks WHERE id=?').get(id);assert.equal(task.bonus_amount,0);assert.equal(task.bonus_before,due);
id=crypto.randomUUID();r=await api('/api/ops',{op:{type:'task_upsert',task:{id,title:'Tâche sans date',employee_id:manager.id,bonus_amount:0}}},employee);assert.equal(r.code,400,'deadline is required');
console.log('PASS V1.5: incident private visibility, report any role, false-reporter protection, subject response, admin plan, resolution guard, recurrence, no-bonus tasks with required deadlines.');