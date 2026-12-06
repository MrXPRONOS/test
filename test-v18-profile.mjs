import {DatabaseSync} from 'node:sqlite';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
globalThis.crypto ||= webcrypto;
const root=new URL('.',import.meta.url);
const source=readFileSync(new URL('cloudflare/worker.js',root),'utf8').replace(/^import \{ ASSETS \} from.*\n/,'');
const dest=new URL('cloudflare/worker-test-v18.mjs',root);
writeFileSync(dest,'const ASSETS={};\n'+source);
const worker=(await import(dest.href+'?test=profile18')).default;
const conn=new DatabaseSync(':memory:');conn.exec(readFileSync(new URL('cloudflare/schema.sql',root),'utf8'));
class Stmt {constructor(s){this.s=s;this.args=[]} bind(...xs){this.args=xs;return this} first(){return Promise.resolve(this.s.get(...this.args)||null)} all(){return Promise.resolve({results:this.s.all(...this.args)})} run(){return Promise.resolve(this.s.run(...this.args))}}
const DB={prepare(sql){return new Stmt(conn.prepare(sql))},async batch(stmts){conn.exec('BEGIN');try{const result=[];for(const s of stmts)result.push(await s.run());conn.exec('COMMIT');return result}catch(e){conn.exec('ROLLBACK');throw e}}};
const env={DB};
async function call(path,body={},token='',method='POST'){
 const req=new Request('https://gw-suivi.pages.dev'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(method==='POST'?{body:JSON.stringify(body)}:{})});
 const res=await worker.fetch(req,env,{waitUntil(){}});return {code:res.status,...await res.json()};
}
const ownerCode='v18-test-owner'; const digest=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ownerCode))).toString('hex');
conn.prepare("INSERT INTO settings(key,value) VALUES('setup_code_hash',?)").run(digest);
let r=await call('/api/auth/signup',{name:'Gestionnaire Principal',email:'owner@example.org',password:'owner-password-secret-123',bootstrapCode:ownerCode});assert.equal(r.code,201,JSON.stringify(r));
r=await call('/api/auth/login',{identifier:'owner@example.org',password:'owner-password-secret-123'});assert.equal(r.code,200);const owner=r.access_token;
const pId=crypto.randomUUID();r=await call('/api/ops',{op:{type:'person_upsert',person:{id:pId,name:'Employé Ancien',phone:'+22890000001'}}},owner);assert.equal(r.code,201,JSON.stringify(r));
r=await call('/api/auth/signup',{inviteToken:new URL(r.link).hash.split('=')[1],password:'worker-password-secret-123'});assert.equal(r.code,201,JSON.stringify(r));
r=await call('/api/auth/login',{identifier:'+22890000001',password:'worker-password-secret-123'});assert.equal(r.code,200);const emp=r.access_token;
const snap=await call('/api/snapshot',{},owner,'GET');const own=snap.people.find(p=>p.role==='superadmin');const employee=snap.people.find(p=>p.id===pId);assert(own&&employee);
// Owner can set all profile fields; self identity persists; no role tampering.
r=await call('/api/profile',{first_name:'Marie-Claire',last_name:'Kossi-Dossou',username:'Directrice_01',gender:'female',email:'direction@example.org',phone:'+22890000002',password:'owner-password-secret-123',person_id:pId,role:'employee'},owner);
assert.equal(r.code,200,JSON.stringify(r));assert.deepEqual([r.profile.first_name,r.profile.last_name,r.profile.username,r.profile.gender,r.profile.email,r.profile.phone],['Marie-Claire','Kossi-Dossou','directrice_01','female','direction@example.org','+22890000002']);
const saved=conn.prepare('SELECT * FROM people WHERE id=?').get(own.id);assert.equal(saved.name,'Marie-Claire Kossi-Dossou');assert.equal(saved.gender,'female');assert.equal(saved.is_superadmin,1);
assert.equal(conn.prepare('SELECT name FROM people WHERE id=?').get(pId).name,'Employé Ancien');
// Can log in using username, phone or new email; old email is invalid.
for(const identifier of ['@Directrice_01','directrice_01','+22890000002','direction@example.org']){r=await call('/api/auth/login',{identifier,password:'owner-password-secret-123'});assert.equal(r.code,200,identifier+' '+JSON.stringify(r));}
r=await call('/api/auth/login',{identifier:'owner@example.org',password:'owner-password-secret-123'});assert.equal(r.code,401);
// Private profile data only appears for account owner; no gender exposure to colleagues.
const employeeDirectory=(await call('/api/snapshot',{},emp,'GET')).people.find(p=>p.id===own.id);
assert.equal(employeeDirectory.gender,'');assert.equal(employeeDirectory.username,'');assert.equal(employeeDirectory.first_name,'');assert.equal(employeeDirectory.phone,'');
// Duplicate username is forbidden, and missing valid contact is blocked.
r=await call('/api/profile',{first_name:'Annie',last_name:'A',username:'DIRECTRICE_01',email:'annie@example.org',phone:'+22890000001',gender:'other',password:'worker-password-secret-123'},emp);assert.equal(r.code,409,JSON.stringify(r));
r=await call('/api/profile',{first_name:'Annie',last_name:'A',username:'annies',email:'',phone:'',gender:'',password:'worker-password-secret-123'},emp);assert.equal(r.code,400);
r=await call('/api/profile',{first_name:'Annie',last_name:'A',username:'annies',email:'annie@example.org',phone:'',gender:'other',password:'incorrect'},emp);assert.equal(r.code,403);
r=await call('/api/profile',{first_name:'Annie',last_name:'A',username:'admin',email:'annie@example.org',phone:'',gender:'other',password:'worker-password-secret-123'},emp);assert.equal(r.code,400);
r=await call('/api/profile',{first_name:'Annie',last_name:'A',username:'annie_87',email:'annie@example.org',phone:'',gender:'other',password:'worker-password-secret-123'},emp);assert.equal(r.code,200,JSON.stringify(r));
r=await call('/api/auth/login',{identifier:'@ANNIE_87',password:'worker-password-secret-123'});assert.equal(r.code,200);
// Gender change can be cleared, and legacy profile forms still work.
r=await call('/api/profile',{name:'Marie Renommée',email:'direction@example.org',phone:'+22890000002',password:'owner-password-secret-123'},owner);assert.equal(r.code,200);assert.equal(r.profile.gender,'female');assert.equal(r.profile.username,'directrice_01');
r=await call('/api/profile',{first_name:'Marie',last_name:'Renommée',username:'directrice_01',gender:'',email:'direction@example.org',phone:'+22890000002',password:'owner-password-secret-123'},owner);assert.equal(r.code,200);assert.equal(r.profile.gender,'');
// Changing password rejects wrong old password, reuses current session but revokes others.
r=await call('/api/auth/login',{identifier:'direction@example.org',password:'owner-password-secret-123'});const secondSession=r.access_token;
r=await call('/api/profile/password',{current_password:'bad',new_password:'another-strong-password-123'},owner);assert.equal(r.code,403);
r=await call('/api/profile/password',{current_password:'owner-password-secret-123',new_password:'another-strong-password-123'},owner);assert.equal(r.code,200,JSON.stringify(r));
assert.equal((await call('/api/snapshot',{},owner,'GET')).code,200);
assert.equal((await call('/api/snapshot',{},secondSession,'GET')).code,401);
assert.equal((await call('/api/auth/login',{identifier:'direction@example.org',password:'owner-password-secret-123'})).code,401);
assert.equal((await call('/api/auth/login',{identifier:'@directrice_01',password:'another-strong-password-123'})).code,200);
assert.equal(conn.prepare('SELECT count(*) AS n FROM people').get().n,2);
console.log('PASS V1.8 profile: own identity and privacy, username/email/phone login, unique aliases, legacy payload, optional gender, password change and revoked sessions.');