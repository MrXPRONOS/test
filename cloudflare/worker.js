import { ASSETS } from './asset-bundle.js';
// Greatness Winner — Cloudflare Worker + D1. Authorization happens on the server.
const json = (data, status=200) => Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail = (message,status=400) => json({error:message},status);
const now = () => new Date().toISOString();
const nowSec = () => Math.floor(Date.now()/1000);
const uuid = () => crypto.randomUUID();
const hex = (buf) => [...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('');
const unhex = (str) => new Uint8Array(str.match(/.{2}/g).map(x=>parseInt(x,16)));
async function digest(value){return hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));}
const PBKDF2_ITERATIONS = 100000; // Workers WebCrypto refuses iteration counts above 100,000.
async function hashPassword(password,salt,iterations=PBKDF2_ITERATIONS){
 if(!Number.isSafeInteger(iterations) || iterations<1 || iterations>100000) throw new Error('PBKDF2 iteration limit');const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:unhex(salt),iterations,hash:'SHA-256'},key,256));}
function safeText(v,max=3000){return String(v??'').trim().slice(0,max);}
function validEmail(s){return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <=250;}
// Le schéma historique impose une adresse non nulle. Les utilisateurs « téléphone seul »
// reçoivent un identifiant interne non distribuable, jamais exposé comme contact réel.
const PHONE_DOMAIN='gw-suivi.invalid';
const internalEmail=phone=>'phone-'+phone.replace(/\D/g,'')+'@'+PHONE_DOMAIN;
const publicEmail=email=>(String(email||'').endsWith('@'+PHONE_DOMAIN)?'':String(email||''));
function normalizePhone(value){
 let raw=String(value||'').trim().replace(/[\s.()\-]/g,'');
 if(!raw)return '';
 if(raw.startsWith('00'))raw='+'+raw.slice(2);
 if(/^\d{8}$/.test(raw))raw='+228'+raw;
 else if(/^\d{11,15}$/.test(raw))raw='+'+raw;
 if(!/^\+[1-9]\d{7,14}$/.test(raw))throw new Error('Numéro de téléphone invalide : indique +228XXXXXXXX ou le code pays.');
 return raw;
}
function contacts(obj){
 const originalEmail=safeText(obj.email,250).toLowerCase(),email=originalEmail||'';
 const phone=normalizePhone(obj.phone);
 if(email&&(!validEmail(email)||email.endsWith('@'+PHONE_DOMAIN)))throw new Error('Adresse e-mail invalide.');
 if(!email&&!phone)throw new Error('Indique une adresse e-mail et/ou un numéro WhatsApp.');
 return {email:email||internalEmail(phone),phone,displayEmail:email};
}
function publicPerson(p){return {...p,email:publicEmail(p.email),phone:p.phone||''};}
const PROFILE_GENDERS=new Set(['','male','female','other','prefer_not_to_say']);
const RESERVED_USERNAMES=new Set(['admin','superadmin','administrator','support','system','help','owner','gw-suivi','greatnesswinner']);
function normalizeUsername(input){
 const value=String(input??'').trim().replace(/^@/,'').toLowerCase();
 if(!value)return '';
 if(!/^[a-z][a-z0-9._-]{2,23}$/.test(value)||RESERVED_USERNAMES.has(value))throw new Error('Nom d’utilisateur invalide : 3 à 24 caractères, commence par une lettre (a-z, chiffres, point, tiret ou _).');
 return value;
}

const INVITE_DAYS=7*86400;
const invitationURL=token=>'https://gw-suivi.pages.dev/#invite='+encodeURIComponent(token);
const newToken=()=>hex(crypto.getRandomValues(new Uint8Array(24)));
function inviteResult(token,person,role){return {ok:true,link:invitationURL(token),role,name:person.name,email:publicEmail(person.email),phone:person.phone||'',expires_at:nowSec()+INVITE_DAYS};}
async function checkContactsUnique(db,c,excludePerson=''){
 const emails=await db.prepare('SELECT id FROM people WHERE email=? AND id<>?').bind(c.email,excludePerson).first();
 if(emails)return 'Adresse e-mail déjà utilisée.';
 if(c.phone){const phones=await db.prepare('SELECT id FROM people WHERE phone=? AND id<>?').bind(c.phone,excludePerson).first();if(phones)return 'Numéro déjà utilisé.';}
 const account=await db.prepare('SELECT id FROM accounts WHERE email=? OR (phone IS NOT NULL AND phone=?)').bind(c.email,c.phone||'').first();
 if(account)return 'Un compte existe déjà avec ces coordonnées.';
 return '';
}

function dateISO(value){const n=Date.parse(value); if(!Number.isFinite(n))throw new Error('Date invalide');return new Date(n).toISOString();}
function validateTask(t){const title=safeText(t.title,130),desc=safeText(t.description,3000),employee_id=String(t.employee_id||'');const due_at=dateISO(t.due_at),bonus_before=dateISO(t.bonus_before||t.due_at);const priority=['low','normal','high'].includes(t.priority)?t.priority:'normal';const brief_text=safeText(t.brief_text,12000),instructions=safeText(t.instructions,5000);const bonus_amount=Number(t.bonus_amount||0);if(!title||!employee_id||bonus_before>due_at||!Number.isInteger(bonus_amount)||bonus_amount<0||bonus_amount>100000000)throw new Error('Informations de tâche invalides');return {title,description:desc,brief_text,instructions,employee_id,due_at,bonus_before,priority,bonus_amount};}
async function readBody(request){const size=Number(request.headers.get('content-length')||0);if(size>30000)throw new Error('Requête trop volumineuse');const t=await request.text();if(t.length>30000)throw new Error('Requête trop volumineuse');return JSON.parse(t||'{}');}
async function auth(req,db){const raw=(req.headers.get('authorization')||'').match(/^Bearer ([a-zA-Z0-9_-]{30,})$/)?.[1];if(!raw)return null;const token_hash=await digest(raw);return await db.prepare(`SELECT a.id AS user_id, a.email AS email, a.phone AS phone, p.id AS person_id, CASE WHEN p.is_superadmin=1 THEN 'superadmin' ELSE p.role END AS role, p.name AS name FROM sessions s JOIN accounts a ON a.id=s.user_id JOIN people p ON p.user_id=a.id WHERE s.token_hash=? AND s.expires_at>? AND p.active=1`).bind(token_hash,nowSec()).first();}
async function makeSession(db,user){const raw=hex(crypto.getRandomValues(new Uint8Array(32)));const exp=nowSec()+14*86400;await db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').bind(await digest(raw),user.id,exp).run();return {access_token:raw,expires_at:exp,user:{id:user.id,email:publicEmail(user.email),phone:user.phone||''}};}
async function invitePreview(db,req){
 const b=await readBody(req),token=safeText(b.token,180);
 if(!/^[a-f0-9]{48}$/.test(token))return fail('Lien d’activation invalide.',400);
 const hash=await digest(token);
 const a=await db.prepare('SELECT id,name,email,phone,expires_at FROM admin_invites WHERE code_hash=? AND consumed_at IS NULL AND expires_at>?').bind(hash,nowSec()).first();
 if(a)return json({role:'admin',name:a.name,email:publicEmail(a.email),phone:a.phone||'',expires_at:a.expires_at});
 const p=await db.prepare("SELECT id,name,email,phone,invite_expires_at AS expires_at FROM people WHERE role='employee' AND active=1 AND user_id IS NULL AND invite_code_hash=? AND invite_expires_at>?").bind(hash,nowSec()).first();
 if(p)return json({role:'employee',name:p.name,email:publicEmail(p.email),phone:p.phone||'',expires_at:p.expires_at});
 return fail('Invitation expirée ou déjà utilisée. Demande un nouveau lien.',404);
}
async function register(db,req){
 const b=await readBody(req),password=String(b.password||'');
 if(password.length<12||password.length>128)return fail('Le mot de passe doit contenir 12 à 128 caractères.');
 const owner=await db.prepare('SELECT id FROM people WHERE is_superadmin=1 LIMIT 1').first();
 let role,person,invite,contact;
 if(!owner){
  const setting=await db.prepare("SELECT value FROM settings WHERE key='setup_code_hash'").first();
  const code=safeText(b.bootstrapCode,120);
  if(!setting||!code||await digest(code)!==setting.value)return fail('Code Super administrateur incorrect.',403);
  contact=contacts(b);role='superadmin';
 }else if(b.inviteToken){
  const token=safeText(b.inviteToken,180);
  if(!/^[a-f0-9]{48}$/.test(token))return fail('Invitation invalide.',403);
  const hashed=await digest(token);
  invite=await db.prepare('SELECT * FROM admin_invites WHERE code_hash=? AND consumed_at IS NULL AND expires_at>?').bind(hashed,nowSec()).first();
  if(invite){role='admin';contact={email:invite.email,phone:invite.phone||''};}
  else{
   person=await db.prepare("SELECT * FROM people WHERE role='employee' AND active=1 AND user_id IS NULL AND invite_code_hash=? AND invite_expires_at>?").bind(hashed,nowSec()).first();
   if(!person)return fail('Invitation expirée ou déjà utilisée.',403);
   role='employee';contact={email:person.email,phone:person.phone||''};
  }
 }else if(b.adminInviteCode){
  const email=safeText(b.email,250).toLowerCase();
  const codeHash=await digest(safeText(b.adminInviteCode,120));
  invite=await db.prepare('SELECT * FROM admin_invites WHERE email=? AND code_hash=? AND consumed_at IS NULL AND expires_at>?').bind(email,codeHash,nowSec()).first();
  if(!invite)return fail('Invitation responsable invalide ou expirée.',403);
  role='admin';contact={email:invite.email,phone:invite.phone||''};
 }else{
  const email=safeText(b.email,250).toLowerCase();
  person=await db.prepare("SELECT * FROM people WHERE email=? AND active=1 AND role='employee' AND user_id IS NULL").bind(email).first();
  if(!person||!person.invite_code||safeText(b.inviteCode,100)!==person.invite_code)return fail('Invitation employé invalide.',403);
  role='employee';contact={email:person.email,phone:person.phone||''};
 }
 if(await db.prepare('SELECT id FROM accounts WHERE email=? OR (phone IS NOT NULL AND phone=?)').bind(contact.email,contact.phone||'').first())return fail('Ce compte existe déjà.',409);
 const id=uuid(),stamp=now(),salt=hex(crypto.getRandomValues(new Uint8Array(16))),iterations=PBKDF2_ITERATIONS,hash=await hashPassword(password,salt,iterations);
 const stmts=[db.prepare('INSERT INTO accounts(id,email,phone,password_hash,salt,iterations) VALUES(?,?,?,?,?,?)').bind(id,contact.email,contact.phone||null,hash,salt,iterations)];
 if(role==='superadmin'){
  stmts.push(db.prepare('INSERT INTO people(id,user_id,name,email,phone,role,is_superadmin,active,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(uuid(),id,safeText(b.name,100)||'Propriétaire GW',contact.email,contact.phone||null,'admin',1,1,stamp,stamp));
  stmts.push(db.prepare("DELETE FROM settings WHERE key='setup_code_hash'"));
 }else if(role==='admin'){
  stmts.push(db.prepare('INSERT INTO people(id,user_id,name,email,phone,role,is_superadmin,active,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(uuid(),id,invite.name,contact.email,contact.phone||null,'admin',0,1,stamp,stamp));
  stmts.push(db.prepare('UPDATE admin_invites SET consumed_at=? WHERE id=? AND consumed_at IS NULL').bind(stamp,invite.id));
 }else{
  stmts.push(db.prepare('UPDATE people SET user_id=?,invite_code=NULL,invite_code_hash=NULL,invite_expires_at=NULL,updated_at=? WHERE id=? AND user_id IS NULL').bind(id,stamp,person.id));
 }
 await db.batch(stmts);
 return json({success:true},201);
}
async function login(db,req){
 const b=await readBody(req),identifier=safeText(b.identifier||b.email||b.phone,250).toLowerCase(),password=String(b.password||'');
 if(!identifier||!password)return fail('Identifiants incorrects.',401);
 let phone='',username='';
 if(identifier.startsWith('@')){try{username=normalizeUsername(identifier);}catch{return fail('Identifiants incorrects.',401);}}
 else if(identifier.includes('@')){if(!validEmail(identifier))return fail('Identifiants incorrects.',401);}
 else{try{phone=normalizePhone(identifier);}catch{try{username=normalizeUsername(identifier);}catch{return fail('Identifiants incorrects.',401);}}}
 const key=phone||username||identifier;
 const failures=await db.prepare('SELECT count(*) AS n FROM login_failures WHERE email=? AND occurred_at>?').bind(key,nowSec()-900).first();
 if(failures?.n>=7)return fail('Trop de tentatives. Réessaie dans 15 minutes.',429);
 const u=await db.prepare(`SELECT a.* FROM accounts a LEFT JOIN people p ON p.user_id=a.id AND p.active=1
  WHERE a.email=? OR (a.phone IS NOT NULL AND a.phone=?) OR (p.username IS NOT NULL AND p.username=? COLLATE NOCASE) LIMIT 1`).bind(phone?internalEmail(phone):identifier,phone||'',username).first();
 let ok=false;
 if(u){const hashed=await hashPassword(password,u.salt,u.iterations);ok=hashed===u.password_hash;}
 if(!ok){await db.prepare('INSERT INTO login_failures(email,occurred_at) VALUES(?,?)').bind(key,nowSec()).run();return fail('Identifiants incorrects.',401);}
 const p=await db.prepare('SELECT id FROM people WHERE user_id=? AND active=1').bind(u.id).first();if(!p)return fail('Compte désactivé.',403);
 await db.prepare('DELETE FROM login_failures WHERE email=?').bind(key).run();return json(await makeSession(db,u));
}
// -- GW Suivi V1.6: permanent responsibilities, inbox, profile and browser push --
const v16Enc = new TextEncoder();
const v16Bytes = (...arrays) => {const out=new Uint8Array(arrays.reduce((s,a)=>s+a.length,0));let pos=0;for(const a of arrays){out.set(a,pos);pos+=a.length;}return out;};
const v16B64url = input => btoa(String.fromCharCode(...new Uint8Array(input))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const v16FromB64 = input => Uint8Array.from(atob(String(input).replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-String(input).length%4)%4)),c=>c.charCodeAt(0));
async function v16Hmac(key,data){const k=await crypto.subtle.importKey('raw',key,{name:'HMAC',hash:'SHA-256'},false,['sign']);return new Uint8Array(await crypto.subtle.sign('HMAC',k,data));}
async function v16Expand(key,info,len){let prev=new Uint8Array(),out=new Uint8Array();for(let i=1;out.length<len;i++){prev=await v16Hmac(key,v16Bytes(prev,info,new Uint8Array([i])));out=v16Bytes(out,prev);}return out.slice(0,len);}
function safePushEndpoint(endpoint){try{const u=new URL(endpoint);if(u.protocol!=='https:'||u.username||u.password||u.port||u.pathname.length>900)return false;const h=u.hostname.toLowerCase();return h==='fcm.googleapis.com'||h.endsWith('.push.apple.com')||h==='updates.push.services.mozilla.com'||h.endsWith('.push.services.mozilla.com')||h.endsWith('.notify.windows.com')||h.endsWith('.wns.windows.com');}catch{return false;}}
async function sendPushOne(env,subscription,payload){
 if(!env.GW_VAPID_PRIVATE_KEY||!env.GW_VAPID_PUBLIC_KEY||!safePushEndpoint(subscription.endpoint))return null;
 const privateJwk=JSON.parse(env.GW_VAPID_PRIVATE_KEY),pub=v16FromB64(env.GW_VAPID_PUBLIC_KEY),receiver=v16FromB64(subscription.p256dh),authSecret=v16FromB64(subscription.auth_secret);
 if(receiver.length!==65||authSecret.length<16)return null;
 const vapidKey=await crypto.subtle.importKey('jwk',privateJwk,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 const exp=Math.floor(Date.now()/1000)+3600;
 const jwtHead=v16B64url(v16Enc.encode(JSON.stringify({typ:'JWT',alg:'ES256'})));
 const jwtBody=v16B64url(v16Enc.encode(JSON.stringify({aud:new URL(subscription.endpoint).origin,exp,sub:'https://gw-suivi.pages.dev'})));
 const data=v16Enc.encode(jwtHead+'.'+jwtBody);
 const signature=new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},vapidKey,data));
 const jwt=jwtHead+'.'+jwtBody+'.'+v16B64url(signature);
 const eph=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
 const sender=new Uint8Array(await crypto.subtle.exportKey('raw',eph.publicKey));
 const receiverKey=await crypto.subtle.importKey('raw',receiver,{name:'ECDH',namedCurve:'P-256'},false,[]);
 const shared=new Uint8Array(await crypto.subtle.deriveBits({name:'ECDH',public:receiverKey},eph.privateKey,256));
 const prk=await v16Hmac(authSecret,shared);
 const ikm=await v16Expand(prk,v16Bytes(v16Enc.encode('WebPush: info\0'),receiver,sender),32);
 const salt=crypto.getRandomValues(new Uint8Array(16));
 const prkContent=await v16Hmac(salt,ikm);
 const key=await v16Expand(prkContent,v16Enc.encode('Content-Encoding: aes128gcm\0'),16);
 const nonce=await v16Expand(prkContent,v16Enc.encode('Content-Encoding: nonce\0'),12);
 const plain=v16Bytes(v16Enc.encode(JSON.stringify(payload)),new Uint8Array([2]));
 const aes=await crypto.subtle.importKey('raw',key,'AES-GCM',false,['encrypt']);
 const ciphertext=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce},aes,plain));
 const content=v16Bytes(salt,new Uint8Array([0,0,16,0,sender.length]),sender,ciphertext);
 const response=await fetch(subscription.endpoint,{method:'POST',headers:{'Content-Type':'application/octet-stream','Content-Encoding':'aes128gcm','TTL':'86400','Urgency':'high','Authorization':'vapid t='+jwt+', k='+env.GW_VAPID_PUBLIC_KEY},body:content,redirect:'error'});
 return response.status;
}
async function sendPushToPerson(env,personId,payload){if(!env.GW_VAPID_PRIVATE_KEY)return;const subs=(await env.DB.prepare('SELECT * FROM push_subscriptions WHERE person_id=? LIMIT 8').bind(personId).all()).results;await Promise.all(subs.map(async s=>{try{const status=await sendPushOne(env,s,payload);if(status===404||status===410)await env.DB.prepare('DELETE FROM push_subscriptions WHERE id=? AND person_id=?').bind(s.id,personId).run();}catch(e){console.error('GW WebPush delivery failed',String(e?.message||e).slice(0,120));}}));}
async function createV16Notice(db,env,ctx,{recipient,actor,kind,resourceId,title,message}){
 if(!recipient||recipient===actor)return null;
 const row={id:uuid(),title:safeText(title,130),message:safeText(message,900),kind,resourceId};
 await db.prepare('INSERT INTO notifications(id,recipient_id,actor_id,kind,resource_id,title,message,priority,created_at) VALUES(?,?,?,?,?,?,?,?,?)').bind(row.id,recipient,actor,kind,resourceId,row.title,row.message,'high',now()).run();
 if(env?.GW_VAPID_PRIVATE_KEY){const task=sendPushToPerson(env,recipient,{id:row.id,title:'GW Suivi · '+row.title,body:row.message||'Une nouvelle mission t’attend.',url:'/#notifications',urgency:'high'});if(ctx?.waitUntil)ctx.waitUntil(task);else await task;}
 return row;
}
async function updateV16Profile(db,user,req){
 const data=await readBody(req),password=String(data.password||'');
 const original=await db.prepare('SELECT name,first_name,last_name,username,gender FROM people WHERE id=? AND user_id=?').bind(user.person_id,user.user_id).first();
 if(!original)return fail('Profil introuvable.',404);
 // Compatibilité avec la V1.7 mise en cache : ancien champ « name » unique.
 const legacy=data.first_name===undefined&&data.last_name===undefined&&data.name!==undefined;
 const split=legacy?String(data.name||'').trim().replace(/\s+/g,' ').split(' '):[];
 const firstName=String(legacy?split[0]||'':data.first_name||'').trim().replace(/\s+/g,' ');
 const lastName=String(legacy?split.slice(1).join(' '):data.last_name||'').trim().replace(/\s+/g,' ');
 if(!firstName||(!legacy&&!lastName)||firstName.length>60||lastName.length>60)return fail('Indique ton prénom et ton nom (60 caractères maximum chacun).');
 const name=[firstName,lastName].filter(Boolean).join(' ');
 if(name.length>100)return fail('Le nom complet ne doit pas dépasser 100 caractères.');
 if(!password)return fail('Mot de passe actuel requis.',400);
 const username=data.username===undefined?original.username||'':normalizeUsername(data.username);
 const gender=String(data.gender===undefined?original.gender||'':data.gender||'').trim();
 if(!PROFILE_GENDERS.has(gender))return fail('Choix de genre invalide.');
 const existing=await db.prepare('SELECT * FROM accounts WHERE id=?').bind(user.user_id).first();if(!existing)return fail('Compte introuvable.',404);
 const secret=await hashPassword(password,existing.salt,existing.iterations);if(secret!==existing.password_hash)return fail('Mot de passe actuel incorrect.',403);
 let contact;try{contact=contacts({email:data.email,phone:data.phone});}catch(e){return fail(String(e?.message||'Coordonnées invalides.'),400);}
 const other=await db.prepare('SELECT id FROM accounts WHERE id<>? AND (email=? OR (phone IS NOT NULL AND phone=?))').bind(user.user_id,contact.email,contact.phone||'').first();
 const reserved=await db.prepare('SELECT id FROM people WHERE id<>? AND (email=? OR (phone IS NOT NULL AND phone=?))').bind(user.person_id,contact.email,contact.phone||'').first();
 if(other||reserved)return fail('E-mail ou numéro déjà utilisé.',409);
 if(username){const conflict=await db.prepare('SELECT id FROM people WHERE username=? COLLATE NOCASE AND id<>?').bind(username,user.person_id).first();if(conflict)return fail('Nom d’utilisateur déjà utilisé.',409);}
 const pending=await db.prepare('SELECT id FROM admin_invites WHERE consumed_at IS NULL AND expires_at>? AND (email=? OR (phone IS NOT NULL AND phone=?))').bind(nowSec(),contact.email,contact.phone||'').first();
 if(pending)return fail('Coordonnées déjà réservées par une invitation en attente.',409);
 await db.batch([
  db.prepare('UPDATE accounts SET email=?,phone=? WHERE id=?').bind(contact.email,contact.phone||null,user.user_id),
  db.prepare('UPDATE people SET name=?,first_name=?,last_name=?,username=?,gender=?,email=?,phone=?,updated_at=? WHERE id=? AND user_id=?').bind(name,firstName,lastName,username||null,gender||null,contact.email,contact.phone||null,now(),user.person_id,user.user_id)
 ]);
 return json({ok:true,profile:{name,first_name:firstName,last_name:lastName,username,gender,email:publicEmail(contact.email),phone:contact.phone||''}});
}
async function changeProfilePassword(db,user,req){
 const b=await readBody(req),current=String(b.current_password||''),fresh=String(b.new_password||'');
 if(fresh.length<12||fresh.length>128)return fail('Le nouveau mot de passe doit contenir entre 12 et 128 caractères.');
 if(!current||current===fresh)return fail('Indique ton mot de passe actuel et choisis un mot de passe différent.');
 const a=await db.prepare('SELECT password_hash,salt,iterations FROM accounts WHERE id=?').bind(user.user_id).first();if(!a)return fail('Compte introuvable.',404);
 if(await hashPassword(current,a.salt,a.iterations)!==a.password_hash)return fail('Mot de passe actuel incorrect.',403);
 const salt=hex(crypto.getRandomValues(new Uint8Array(16))),hashed=await hashPassword(fresh,salt,PBKDF2_ITERATIONS);
 const raw=req.headers.get('authorization')?.slice(7)||'';
 if(!raw)return fail('Session invalide.',401);
 await db.batch([
  db.prepare('UPDATE accounts SET password_hash=?,salt=?,iterations=? WHERE id=?').bind(hashed,salt,PBKDF2_ITERATIONS,user.user_id),
  db.prepare('DELETE FROM sessions WHERE user_id=? AND token_hash<>?').bind(user.user_id,await digest(raw))
 ]);
 return json({ok:true});
}
async function v16Share(db,user,req){
 const b=await readBody(req),id=safeText(b.id,100),kind=String(b.kind||'task');if(!['task','permanent'].includes(kind))return fail('Type de tâche inconnu.',400);
 const sql=kind==='permanent'?'SELECT * FROM permanent_tasks WHERE id=?':'SELECT * FROM tasks WHERE id=?';
 const t=await db.prepare(sql).bind(id).first();if(!t)return fail('Tâche introuvable.',404);
 if(t.created_by!==user.person_id && user.role==='employee')return fail('Seul le demandeur peut partager ce lien.',403);
 const to=await db.prepare('SELECT name,email,phone,active FROM people WHERE id=?').bind(t.employee_id).first();if(!to||!to.active)return fail('Le destinataire n’est plus actif.',404);
 const actor=await db.prepare('SELECT name FROM people WHERE id=?').bind(t.created_by).first();const sender=actor?.name||'Un collègue';
 const title=safeText(t.title,130),details=safeText(t.assignment_message||t.description||'',650);
 const deadline=kind==='permanent'?'*Permanente* (sans date de fin)':new Intl.DateTimeFormat('fr-FR',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Lome'}).format(new Date(t.due_at));
 const waText=`📋 *GW SUIVI — ${kind==='permanent'?'RESPONSABILITÉ PERMANENTE':'NOUVELLE TÂCHE'}*\n\nBonjour ${to.name} 👋\n\n*Mission :* ${title}\n*Demandée par :* ${sender}\n*Échéance :* ${deadline}\n*Priorité :* ${t.priority==='high'?'🔴 Urgente':t.priority==='low'?'🟢 Basse':'🟠 Normale'}\n${details?'\n*Message personnel :*\n_'+details.replace(/[*_~`]/g,'')+'_\n':''}\n🔔 Consulte ton espace GW Suivi :\nhttps://gw-suivi.pages.dev/#${kind==='permanent'?'permanentes':'tasks'}\n\n_Merci pour ton suivi !_`;
 const emailBody=`GW SUIVI — ${kind==='permanent'?'RESPONSABILITÉ PERMANENTE':'NOUVELLE TÂCHE'}\n\nBonjour ${to.name},\n\nUne mission t’a été attribuée dans GW Suivi.\n\nObjet : ${title}\nDemandée par : ${sender}\nÉchéance : ${kind==='permanent'?'Permanente (sans date de fin)':deadline}\nPriorité : ${t.priority==='high'?'Urgente':t.priority==='low'?'Basse':'Normale'}\n\n${details?'MESSAGE PERSONNEL\n'+details+'\n\n':''}Ouvrir GW Suivi : https://gw-suivi.pages.dev/#${kind==='permanent'?'permanentes':'tasks'}\n\nBonne journée.`;
 return json({whatsapp:to.phone?'https://wa.me/'+to.phone.replace(/\D/g,'')+'?text='+encodeURIComponent(waText):null,email:publicEmail(to.email)?'mailto:'+encodeURIComponent(publicEmail(to.email))+'?subject='+encodeURIComponent('GW Suivi : '+title)+'&body='+encodeURIComponent(emailBody):null,hasWhatsapp:Boolean(to.phone),hasEmail:Boolean(publicEmail(to.email)),formattedWhatsapp:waText});
}
async function v16Subscribe(db,user,req){
 const b=await readBody(req),s=b.subscription||{},endpoint=String(s.endpoint||'');
 const key=String(s.keys?.p256dh||''),secret=String(s.keys?.auth||'');
 if(!safePushEndpoint(endpoint)||endpoint.length>1200||key.length<70||key.length>140||secret.length<16||secret.length>65)return fail('Abonnement Push invalide.',400);
 if(v16FromB64(key).length!==65||v16FromB64(secret).length<16)return fail('Clés de notification invalides.',400);
 const matches=await db.prepare('SELECT id FROM push_subscriptions WHERE person_id=? AND endpoint=?').bind(user.person_id,endpoint).first();
 if(matches)await db.prepare('UPDATE push_subscriptions SET p256dh=?,auth_secret=?,updated_at=? WHERE id=?').bind(key,secret,now(),matches.id).run();
 else{const count=await db.prepare('SELECT count(*) n FROM push_subscriptions WHERE person_id=?').bind(user.person_id).first();if(count?.n>=8)return fail('Huit appareils maximum. Supprime une ancienne installation.',409);await db.prepare('INSERT INTO push_subscriptions(id,person_id,endpoint,p256dh,auth_secret,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').bind(uuid(),user.person_id,endpoint,key,secret,now(),now()).run();}
 return json({ok:true});
}
// -- End GW V1.6 --

// Private, authenticated task attachments. Backed by dedicated Workers KV (R2-compatible design).
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_FILE_COUNT = 12;
const MAX_TASK_FILE_BYTES = 48 * 1024 * 1024;
const FILE_EXTENSIONS = new Set(['png','jpg','jpeg','webp','gif','pdf','doc','docx','txt','csv','xls','xlsx','ppt','pptx','zip','psd','ai','svg','webm','ogg','mp3','m4a','wav','aac','opus','mp4']);
const IMAGE_EXTENSIONS = new Set(['png','jpg','jpeg','webp','gif']);
function safeFileName(value){return String(value||'fichier').split(/[\\/]/).pop().replace(/[\x00-\x1f\x7f"<>]/g,'_').trim().slice(0,145) || 'fichier';}
function fileExt(name){return String(name).split('.').pop().toLowerCase();}
function attachmentPublic(a){return {id:a.id,task_id:a.task_id,task_kind:a.task_kind,filename:a.filename,mime_type:a.mime_type,size:a.size,created_at:a.created_at,uploader_id:a.uploader_id,purpose:a.purpose||'reference',voice_context:a.voice_context||null};}
async function attachmentTask(db,user,kind,taskId){
 if(!['task','permanent'].includes(kind)||!/^[0-9a-zA-Z-]{8,100}$/.test(String(taskId||'')))return null;
 const table=kind==='task'?'tasks':'permanent_tasks';
 const task=await db.prepare(`SELECT id,created_by,employee_id,status FROM ${table} WHERE id=?`).bind(taskId).first();
 if(!task)return null;
 const canRead=['admin','superadmin'].includes(user.role)||task.created_by===user.person_id||task.employee_id===user.person_id;
 return canRead?{task,canEdit:['admin','superadmin'].includes(user.role)||task.created_by===user.person_id,canDeliver:kind==='task'&&task.employee_id===user.person_id&&['todo','in_progress','changes_requested'].includes(task.status)}:null;
}
async function taskFileUpload(env,user,req){
 if(!env.TASK_FILES)return fail('Stockage des fichiers indisponible. Réessaie plus tard.',503);
 const url=new URL(req.url),kind=url.searchParams.get('kind'),taskId=url.searchParams.get('id'),purpose=url.searchParams.get('purpose')||'reference',voiceContext=url.searchParams.get('voice_context')||'';
 if(voiceContext&&!['brief','submission','correction'].includes(voiceContext))return fail('Contexte vocal invalide.',400);
 if(!['reference','delivery'].includes(purpose))return fail('Catégorie de fichier invalide.',400);
 if(purpose==='delivery'&&kind!=='task')return fail('Les livrables sont réservés aux tâches ponctuelles.',400);
 const access=await attachmentTask(env.DB,user,kind,taskId);
 if(!access)return fail('Tâche inaccessible.',403);
 if(purpose==='reference'&&!access.canEdit)return fail('Seul le demandeur ou un administrateur peut joindre des fichiers de référence.',403);
 if(purpose==='delivery'&&!access.canDeliver)return fail('Seul le destinataire peut déposer un livrable avant la soumission.',403);
 const length=Number(req.headers.get('content-length')||0);
 if(length>MAX_FILE_BYTES+200000)return fail('Fichier trop volumineux (8 Mo maximum).',413);
 const body=await req.formData(),file=body.get('file');
 if(!file || typeof file.arrayBuffer!=='function'||!file.name)return fail('Choisis un fichier valide.',400);
 if(file.size<=0||file.size>MAX_FILE_BYTES)return fail('Chaque fichier doit être compris entre 1 octet et 8 Mo.',413);
 const name=safeFileName(file.name),ext=fileExt(name);
 if(voiceContext){const isAudio=['webm','ogg','mp3','m4a','wav','aac','opus','mp4'].includes(ext);if(!isAudio)return fail('La note vocale doit être un fichier audio.',415);if(kind!=='task'&&voiceContext!=='brief')return fail('Contexte vocal réservé aux tâches ponctuelles.',400);if(voiceContext==='submission'&&purpose!=='delivery')return fail('Une note de livraison doit être déposée par l’exécutant.',400);if(['brief','correction'].includes(voiceContext)&&purpose!=='reference')return fail('Une note du demandeur doit être déposée en référence.',400);if(voiceContext==='correction'&&(access.task.created_by!==user.person_id||access.task.status!=='submitted'))return fail('Seul le demandeur peut joindre une note de correction à un travail soumis.',403);}
 if(!FILE_EXTENSIONS.has(ext))return fail('Type de fichier non pris en charge. Images, PDF, Office, ZIP et fichiers graphiques sont acceptés.',415);
 const existing=await env.DB.prepare('SELECT count(*) AS n,COALESCE(sum(size),0) AS total FROM task_attachments WHERE task_kind=? AND task_id=?').bind(kind,taskId).first();
 if(Number(existing.n)>=MAX_FILE_COUNT)return fail('12 pièces jointes maximum par tâche.',409);
 if(Number(existing.total)+file.size>MAX_TASK_FILE_BYTES)return fail('Total des pièces jointes limité à 48 Mo par tâche.',413);
 const mime=String(file.type||'application/octet-stream').slice(0,120);
 const id=uuid(),key=`gw-task-file/${kind}/${taskId}/${purpose}/${id}`,stamp=now();
 const buffer=await file.arrayBuffer();
 await env.TASK_FILES.put(key,buffer);
 try{await env.DB.prepare('INSERT INTO task_attachments(id,task_id,task_kind,filename,mime_type,size,storage_key,uploader_id,created_at,purpose,voice_context) VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind(id,taskId,kind,name,mime,file.size,key,user.person_id,stamp,purpose,voiceContext||null).run();}
 catch(e){await env.TASK_FILES.delete(key).catch(()=>{});throw e;}
 return json({attachment:attachmentPublic({id,task_id:taskId,task_kind:kind,filename:name,mime_type:mime,size:file.size,uploader_id:user.person_id,created_at:stamp,purpose,voice_context:voiceContext||null})},201);
}
async function taskFileAccess(env,user,id,method){
 if(!/^[a-f0-9-]{25,80}$/.test(id))return fail('Pièce jointe invalide.',400);
 const f=await env.DB.prepare('SELECT * FROM task_attachments WHERE id=?').bind(id).first();
 if(!f)return fail('Fichier introuvable.',404);
 const access=await attachmentTask(env.DB,user,f.task_kind,f.task_id);
 if(!access)return fail('Accès refusé à ce fichier.',403);
 if(method==='DELETE'){
  const admin=['admin','superadmin'].includes(user.role);
  const ownerCanDeleteDelivery=f.purpose==='delivery'&&f.uploader_id===user.person_id&&access.canDeliver;
  if(!admin&&!(f.purpose==='reference'&&access.canEdit)&&!ownerCanDeleteDelivery)return fail('Suppression non autorisée pour ce livrable.',403);
  if(!env.TASK_FILES)return fail('Stockage temporairement indisponible.',503);
  await env.TASK_FILES.delete(f.storage_key);
  await env.DB.prepare('DELETE FROM task_attachments WHERE id=?').bind(id).run();
  return json({ok:true});
 }
 if(!env.TASK_FILES)return fail('Stockage temporairement indisponible.',503);
 const binary=await env.TASK_FILES.get(f.storage_key,'arrayBuffer');
 if(!binary)return fail('Fichier en cours de disponibilité sur le réseau. Réessaie dans quelques instants.',503);
 const fileName=String(f.filename||'fichier').replace(/[\\"\r\n]/g,'_').replace(/[^\x20-\x7e]/g,'_');
 return new Response(binary,{headers:{'Content-Type':'application/octet-stream','Content-Disposition':`attachment; filename="${fileName}"; filename*=UTF-8''${encodeURIComponent(f.filename)}`,'Content-Length':String(f.size),'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Cross-Origin-Resource-Policy':'same-origin'}});
}
async function snapshot(db,user){
 // Directory visible to every logged-in member: names/roles only for colleagues.
 // Personal contact details and login IDs remain private from other employees.
 const allPeople=(await db.prepare("SELECT id,user_id,name,first_name,last_name,username,gender,email,phone,role,is_superadmin,active,created_at,updated_at FROM people WHERE active=1 ORDER BY name").all()).results;
 const people=allPeople.map(p=>{
  const role=p.is_superadmin?'superadmin':p.role;
  const own=p.id===user.person_id;
  const maySeeContacts=own||user.role==='superadmin'||(user.role==='admin'&&role==='employee');
  return {id:p.id,name:p.name,role,active:p.active,
   first_name:own?p.first_name||'':'',last_name:own?p.last_name||'':'',username:own?p.username||'':'',gender:own?p.gender||'':'',
   email:maySeeContacts?publicEmail(p.email):'',phone:maySeeContacts?p.phone||'':'',
   user_id:maySeeContacts?p.user_id:null,created_at:p.created_at,updated_at:p.updated_at};
 });
 const incidents=(user.role==='admin'||user.role==='superadmin')
  ?(await db.prepare('SELECT * FROM incidents ORDER BY updated_at DESC LIMIT 200').all()).results
  :(await db.prepare('SELECT * FROM incidents WHERE target_id=? OR reporter_id=? ORDER BY updated_at DESC LIMIT 200').bind(user.person_id,user.person_id).all()).results;
 const tasks=(user.role==='admin'||user.role==='superadmin')
  ?(await db.prepare('SELECT * FROM tasks ORDER BY due_at').all()).results
  :(await db.prepare('SELECT * FROM tasks WHERE employee_id=? OR created_by=? ORDER BY due_at').bind(user.person_id,user.person_id).all()).results;
 const permanent=(user.role==='admin'||user.role==='superadmin')
   ?(await db.prepare('SELECT * FROM permanent_tasks ORDER BY created_at DESC LIMIT 500').all()).results
   :(await db.prepare('SELECT * FROM permanent_tasks WHERE employee_id=? OR created_by=? ORDER BY created_at DESC LIMIT 300').bind(user.person_id,user.person_id).all()).results;
 const pIds=permanent.map(x=>x.id);let permanentUpdates=[];
 if(pIds.length){const placeholders=pIds.map(()=>'?').join(',');permanentUpdates=(await db.prepare('SELECT * FROM permanent_updates WHERE task_id IN ('+placeholders+') ORDER BY created_at DESC LIMIT 200').bind(...pIds).all()).results;}
 const notifications=(await db.prepare('SELECT id,recipient_id,actor_id,kind,resource_id,title,message,priority,created_at,read_at FROM notifications WHERE recipient_id=? ORDER BY created_at DESC LIMIT 80').bind(user.person_id).all()).results;
 let attachments=[];
 for(const [kind,items] of [['task',tasks],['permanent',permanent]]){
  const visibleIds=items.map(t=>t.id);
  for(let start=0;start<visibleIds.length;start+=75){const ids=visibleIds.slice(start,start+75);const query=`SELECT id,task_id,task_kind,filename,mime_type,size,created_at,uploader_id,purpose,voice_context FROM task_attachments WHERE task_kind=? AND task_id IN (${ids.map(()=>'?').join(',')}) ORDER BY created_at ASC`;
   attachments.push(...(await db.prepare(query).bind(kind,...ids).all()).results);
  }
 }
 return json({people,tasks,incidents,permanent,permanentUpdates,notifications,attachments});
}
async function operate(db,user,req,env,ctx){const b=await readBody(req),op=b.op||{},type=op.type;const admin=user.role==='admin'||user.role==='superadmin';const stamp=now();
 if(type==='person_upsert'){
  if(!admin)return fail('Administrateur requis.',403);
  const p=op.person||{},id=String(p.id||''),name=safeText(p.name,100);
  if(!id||!name)return fail('Nom de l’employé requis.');
  const old=await db.prepare('SELECT id,user_id FROM people WHERE id=?').bind(id).first();
  if(old)return json({ok:true,existing:true});
  const contact=contacts(p);const duplicate=await checkContactsUnique(db,contact);
  if(duplicate)return fail(duplicate,409);
  const token=newToken(),expires=nowSec()+INVITE_DAYS;
  await db.prepare('INSERT INTO people(id,name,email,phone,role,active,invite_code,invite_code_hash,invite_expires_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
   .bind(id,name,contact.email,contact.phone||null,'employee',1,null,await digest(token),expires,stamp,stamp).run();
  return json(inviteResult(token,{...contact,name},'employee'),201);
 }
 if(type==='incident_create'){
  const i=op.incident||{},id=String(i.id||''),title=safeText(i.title,130),description=safeText(i.description,3000),category=safeText(i.category,30),target_id=String(i.target_id||''),count=Number(i.occurrence_count||1);
  if(!id||id.length>100||!title||!description||!['tasks','communication','procedure','quality','other'].includes(category)||!Number.isInteger(count)||count<1||count>99)return fail('Renseigne une situation, une catégorie et une fréquence valides.');
  if(target_id===user.person_id)return fail('Choisis un collègue pour ce signalement.',400);
  const target=await db.prepare('SELECT id FROM people WHERE id=? AND active=1').bind(target_id).first();if(!target)return fail('Destinataire introuvable.',404);
  const prior=await db.prepare('SELECT reporter_id FROM incidents WHERE id=?').bind(id).first();if(prior){return prior.reporter_id===user.person_id?json({ok:true,existing:true}):fail('Identifiant déjà utilisé.',409);}
  const daily=await db.prepare('SELECT COUNT(*) AS total FROM incidents WHERE reporter_id=? AND created_at>?').bind(user.person_id,new Date(Date.now()-86400000).toISOString()).first();if(Number(daily?.total)>25)return fail('Trop de signalements en 24 heures.',429);
  await db.prepare(`INSERT INTO incidents(id,reporter_id,target_id,title,description,category,occurrence_count,status,response_note,prevention_plan,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'open','','',?,?)`).bind(id,user.person_id,target_id,title,description,category,count,stamp,stamp).run();
  return json({ok:true});
 }
 if(type==='incident_update'){
  const id=String(op.id||''),patch=op.patch||{};
  const i=await db.prepare('SELECT * FROM incidents WHERE id=?').bind(id).first();if(!i)return fail('Incident introuvable.',404);
  if(i.target_id===user.person_id&&!admin){
   if(Object.keys(patch).length!==1||!Object.hasOwn(patch,'response_note'))return fail('Seule une réponse personnelle est autorisée.',403);
   const response=safeText(patch.response_note,3000);if(!response)return fail('Une réponse est requise.');
   await db.prepare('UPDATE incidents SET response_note=?,updated_at=? WHERE id=?').bind(response,stamp,id).run();return json({ok:true});
  }
  if(!admin)return fail('Suivi réservé aux administrateurs ou à la personne concernée.',403);
  if(Object.keys(patch).some(k=>!['status','prevention_plan','response_note'].includes(k)))return fail('Modification non autorisée.',403);
  const status=String(patch.status||i.status);if(!['open','in_progress','resolved'].includes(status))return fail('Statut invalide.');
  // The response belongs to the subject, even administrators should not overwrite it.
  if(Object.hasOwn(patch,'response_note')&&i.target_id!==user.person_id)return fail('Seule la personne concernée peut rédiger sa réponse.',403);
  const response=Object.hasOwn(patch,'response_note')?safeText(patch.response_note,3000):i.response_note;
  const plan=Object.hasOwn(patch,'prevention_plan')?safeText(patch.prevention_plan,3000):i.prevention_plan;
  if(status==='resolved'&&!plan)return fail('Ajoute une mesure de prévention avant de clôturer cet incident.');
  const resolved=status==='resolved'?(i.resolved_at||stamp):null;
  await db.prepare('UPDATE incidents SET status=?,response_note=?,prevention_plan=?,resolved_at=?,updated_at=? WHERE id=?').bind(status,response,plan,resolved,stamp,id).run();return json({ok:true});
 }
 if(type==='incident_repeat'){
  const id=String(op.id||''),i=await db.prepare('SELECT id,reporter_id,status,occurrence_count FROM incidents WHERE id=?').bind(id).first();if(!i)return fail('Incident introuvable.',404);
  if(!admin&&i.reporter_id!==user.person_id)return fail('Signalement non autorisé.',403);
  if(i.status==='resolved')return fail('Cet incident est clôturé : crée un nouveau signalement si le problème reprend.',409);
  if(Number(i.occurrence_count)>=99)return fail('Nombre maximal de répétitions atteint.',409);
  await db.prepare('UPDATE incidents SET occurrence_count=occurrence_count+1,updated_at=? WHERE id=?').bind(stamp,id).run();return json({ok:true});
 }
 if(type==='permanent_create'){
  const t=op.task||{},id=String(t.id||''),title=safeText(t.title,130),desc=safeText(t.description,3000),target=String(t.employee_id||''),priority=['low','normal','high'].includes(t.priority)?t.priority:'normal',message=safeText(t.assignment_message,800),brief_text=safeText(t.brief_text,12000),instructions=safeText(t.instructions,5000);
  if(!id||id.length>100||!title||!target)return fail('Indique la mission et son destinataire.');
  const prev=await db.prepare('SELECT created_by FROM permanent_tasks WHERE id=?').bind(id).first();if(prev)return prev.created_by===user.person_id?json({ok:true,existing:true}):fail('Identifiant déjà attribué.',409);
  const p=await db.prepare('SELECT id FROM people WHERE id=? AND active=1').bind(target).first();if(!p)return fail('Destinataire introuvable.',404);
  const daily=await db.prepare('SELECT COUNT(*) n FROM permanent_tasks WHERE created_by=? AND created_at>?').bind(user.person_id,new Date(Date.now()-86400000).toISOString()).first();if(daily?.n>=60)return fail('Trop de responsabilités attribuées aujourd’hui.',429);
  await db.prepare("INSERT INTO permanent_tasks(id,title,description,employee_id,created_by,priority,assignment_message,status,created_at,updated_at,brief_text,instructions) VALUES(?,?,?,?,?,?,?,'active',?,?,?,?)").bind(id,title,desc,target,user.person_id,priority,message,stamp,stamp,brief_text,instructions).run();
  if(op.notify_app!==false)await createV16Notice(db,env,ctx,{recipient:target,actor:user.person_id,kind:'permanent',resourceId:id,title:'Responsabilité permanente : '+title,message:message||desc||'Une nouvelle responsabilité te concerne.'});
  return json({ok:true});
 }
 if(type==='permanent_toggle'){
  const t=await db.prepare('SELECT * FROM permanent_tasks WHERE id=?').bind(String(op.id||'')).first();if(!t)return fail('Responsabilité introuvable.',404);
  if(!admin&&t.created_by!==user.person_id)return fail('Modification réservée au demandeur ou à un responsable.',403);
  const next=String(op.status||'');if(!['active','paused'].includes(next))return fail('Statut invalide.',400);
  await db.prepare('UPDATE permanent_tasks SET status=?,updated_at=? WHERE id=?').bind(next,stamp,t.id).run();return json({ok:true});
 }
 if(type==='permanent_log'){
  const t=await db.prepare('SELECT * FROM permanent_tasks WHERE id=?').bind(String(op.id||'')).first();if(!t)return fail('Responsabilité introuvable.',404);
  if(t.employee_id!==user.person_id)return fail('Seul le titulaire peut consigner son activité.',403);
  if(t.status!=='active')return fail('Cette responsabilité est en pause.',409);
  const note=safeText(op.note,2000),entry=String(op.entry_id||'');if(!note||!entry||entry.length>100)return fail('Renseigne une activité.',400);
  const prior=await db.prepare('SELECT id FROM permanent_updates WHERE id=?').bind(entry).first();if(prior)return json({ok:true,existing:true});
  await db.batch([db.prepare('INSERT INTO permanent_updates(id,task_id,author_id,note,created_at) VALUES(?,?,?,?,?)').bind(entry,t.id,user.person_id,note,stamp),db.prepare('UPDATE permanent_tasks SET last_update_at=?,updated_at=? WHERE id=?').bind(stamp,stamp,t.id)]);return json({ok:true});
 }
 if(type==='notification_read'){
  const id=String(op.id||'');await db.prepare('UPDATE notifications SET read_at=COALESCE(read_at,?) WHERE id=? AND recipient_id=?').bind(stamp,id,user.person_id).run();return json({ok:true});
 }
 if(type==='task_upsert'){
  const t=op.task||{},id=String(t.id||'');
  if(!id||id.length>100)return fail('Identifiant manquant ou invalide.');
  const old=await db.prepare('SELECT id,created_by FROM tasks WHERE id=?').bind(id).first();
  if(old){if(old.created_by===user.person_id||admin)return json({ok:true,existing:true});return fail('Identifiant de tâche déjà utilisé.',409);}
  const v=validateTask(t);
  const assignee=await db.prepare('SELECT id,role,is_superadmin FROM people WHERE id=? AND active=1').bind(v.employee_id).first();
  if(!assignee)return fail('Destinataire introuvable ou désactivé.',404);
  if(v.bonus_amount>0 && (!admin||assignee.role!=='employee'||assignee.is_superadmin))return fail('Les primes sont réservées aux tâches des employés et aux administrateurs.',403);
  const personal=safeText(t.assignment_message,800);
  await db.prepare(`INSERT INTO tasks(id,title,description,employee_id,created_by,due_at,priority,bonus_amount,bonus_before,status,created_at,updated_at,assignment_message,brief_text,instructions) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
   .bind(id,v.title,v.description,v.employee_id,user.person_id,v.due_at,v.priority,v.bonus_amount,v.bonus_before,'todo',stamp,stamp,personal,v.brief_text,v.instructions).run();
  if(op.notify_app!==false)await createV16Notice(db,env,ctx,{recipient:v.employee_id,actor:user.person_id,kind:'task',resourceId:id,title:'Nouvelle tâche : '+v.title,message:personal||v.description||'Une tâche t’a été attribuée.'});
  return json({ok:true});}
 if(type==='task_patch'){
  const id=String(op.id||op.task?.id||''),patch=op.patch||op.task||{};
  const t=await db.prepare('SELECT * FROM tasks WHERE id=?').bind(id).first();if(!t)return fail('Tâche introuvable.',404);
  const requester=t.created_by===user.person_id;
  const reviewing=Object.prototype.hasOwnProperty.call(patch,'status')&&patch.status!==t.status&&['approved','changes_requested'].includes(patch.status);
  if(reviewing&&!requester)return fail('Seul le demandeur de la tâche peut la valider ou demander une modification.',403);
  if(!admin&&!requester)return fail('Modification non autorisée.',403);
  if(!admin&&(!reviewing||Object.keys(patch).some(k=>!['status','admin_note'].includes(k))))return fail('Le demandeur peut seulement valider ou demander une modification.',403);
  if(reviewing&&Object.keys(patch).some(k=>!['status','admin_note','bonus_override'].includes(k)))return fail('Une validation ne peut pas modifier les autres informations de la tâche.',403);
  if(patch.status!==undefined&&patch.status!==t.status&&!reviewing)return fail('Transition d’état non autorisée.',403);
  if(reviewing&&patch.status==='approved'&&patch.bonus_override&&!admin)return fail('Dérogation de prime réservée à un administrateur.',403);
  const v=validateTask({...t,...patch});const person=await db.prepare('SELECT id,role,is_superadmin FROM people WHERE id=? AND active=1').bind(v.employee_id).first();if(!person)return fail('Destinataire invalide.',404);
  if(v.bonus_amount>0&&(person.role!=='employee'||person.is_superadmin))return fail('Prime réservée à un employé.',403);
  const reassign=v.employee_id!==t.employee_id;const personal=safeText(patch.assignment_message??t.assignment_message,800);let status=t.status, submitted_at=t.submitted_at,client_submitted_at=t.client_submitted_at,employee_note=t.employee_note,admin_note=t.admin_note,approved_at=t.approved_at,bonus_awarded=t.bonus_awarded,bonus_override=t.bonus_override;
  if(reassign){status='todo';submitted_at=null;client_submitted_at=null;employee_note='';admin_note='';approved_at=null;bonus_awarded=0;bonus_override=0;}
  else if(patch.status==='approved'){
   if(t.status!=='submitted')return fail('La tâche doit être soumise avant validation.',409);status='approved';approved_at=t.approved_at||stamp;bonus_override=admin&&patch.bonus_override?1:0;bonus_awarded=(t.submitted_at && (t.submitted_at<=v.bonus_before||bonus_override))?v.bonus_amount:0;admin_note='';
  } else if(patch.status==='changes_requested'){
   if(t.status!=='submitted')return fail('La tâche n’est pas soumise.',409);status='changes_requested';admin_note=safeText(patch.admin_note,3000);if(!admin_note){const voice=await db.prepare("SELECT id FROM task_attachments WHERE task_kind='task' AND task_id=? AND purpose='reference' AND voice_context='correction' AND uploader_id=? AND created_at>=? LIMIT 1").bind(id,user.person_id,t.submitted_at||'').first();if(!voice)return fail('Ajoute un commentaire ou une note vocale pour demander une modification.',400);admin_note='🎙️ Consignes vocales jointes.';}bonus_awarded=0;bonus_override=0;approved_at=null;
  }else if(t.status==='approved'&&(v.bonus_amount!==t.bonus_amount||v.bonus_before!==t.bonus_before)){bonus_awarded=(t.submitted_at&&(t.submitted_at<=v.bonus_before||bonus_override))?v.bonus_amount:0;}
  await db.prepare(`UPDATE tasks SET title=?,description=?,employee_id=?,due_at=?,priority=?,bonus_amount=?,bonus_before=?,status=?,submitted_at=?,client_submitted_at=?,employee_note=?,admin_note=?,approved_at=?,bonus_awarded=?,bonus_override=?,updated_at=?,assignment_message=?,brief_text=?,instructions=? WHERE id=?`).bind(v.title,v.description,v.employee_id,v.due_at,v.priority,v.bonus_amount,v.bonus_before,status,submitted_at,client_submitted_at,employee_note,admin_note,approved_at,bonus_awarded,bonus_override,stamp,personal,v.brief_text,v.instructions,id).run();if(reviewing)await createV16Notice(db,env,ctx,{recipient:t.employee_id,actor:user.person_id,kind:'task',resourceId:id,title:status==='approved'?'Travail validé':'Modification demandée',message:status==='approved'?'La tâche « '+safeText(t.title,110)+' » a été validée par le demandeur.':(admin_note||'Une modification est demandée pour « '+safeText(t.title,110)+' ».')});return json({ok:true});}
 if(type==='start_task'||type==='submit_task'){
  const id=String(op.id||'');const t=await db.prepare('SELECT * FROM tasks WHERE id=? AND employee_id=?').bind(id,user.person_id).first();if(!t)return fail('Tâche non autorisée.',403);
  if(type==='start_task'){
   if(t.status==='in_progress')return json({ok:true});if(!['todo','changes_requested'].includes(t.status))return fail('Transition refusée.',409);await db.prepare("UPDATE tasks SET status='in_progress',updated_at=? WHERE id=? AND status IN ('todo','changes_requested')").bind(stamp,id).run();return json({ok:true});}
  const note=safeText(op.note,3000);
  // Compatibilité : une ancienne soumission hors ligne pouvait avoir une note mais pas la case « fait ».
  if(op.done!==true&&!note)return fail('Coche « C’est fait » pour soumettre le travail.',400);
  if(t.status==='submitted'&&t.employee_note===note)return json({ok:true});
  if(!['todo','in_progress','changes_requested'].includes(t.status))return fail('Cette tâche n’accepte plus de soumission.',409);
  let clientTime=null;try{clientTime=dateISO(op.clientTime);}catch{};await db.prepare("UPDATE tasks SET status='submitted',submitted_at=?,client_submitted_at=?,employee_note=?,updated_at=? WHERE id=? AND status IN ('todo','in_progress','changes_requested')").bind(stamp,clientTime,note,stamp,id).run();
  await createV16Notice(db,env,ctx,{recipient:t.created_by,actor:user.person_id,kind:'task',resourceId:id,title:'Travail livré pour validation',message:'La mission « '+safeText(t.title,110)+' » est prête. Ouvre la tâche pour consulter les fichiers livrables et la valider.'});
  return json({ok:true});}
 return fail('Opération inconnue.',400);
}
async function reinviteEmployee(db,req){
 const b=await readBody(req),id=safeText(b.id,100),p=await db.prepare("SELECT * FROM people WHERE id=? AND role='employee' AND active=1").bind(id).first();
 if(!p)return fail('Employé introuvable.',404);
 if(p.user_id)return fail('Ce collaborateur possède déjà un compte.',409);
 const token=newToken();await db.prepare('UPDATE people SET invite_code=NULL,invite_code_hash=?,invite_expires_at=?,updated_at=? WHERE id=?').bind(await digest(token),nowSec()+INVITE_DAYS,now(),id).run();
 await logEvent(db,'audit','Invitation employé renouvelée');
 return json(inviteResult(token,p,'employee'));
}
async function logEvent(db,kind,action,info=''){await db.prepare('INSERT INTO ops_events(id,kind,action,actor_id,detail,created_at) VALUES(?,?,?,?,?,?)').bind(uuid(),kind,action,'',safeText(info,120),now()).run();}
async function superOverview(db){const day=new Date(Date.now()-86400000).toISOString();const stats=await db.prepare(`SELECT (SELECT count(*) FROM people WHERE role='admin' AND is_superadmin=0) admins,(SELECT count(*) FROM people WHERE role='employee') employees,(SELECT count(*) FROM tasks) tasks,(SELECT count(*) FROM tasks WHERE status='submitted') pending,(SELECT count(*) FROM ops_events WHERE kind='error' AND created_at>?) errors_24h`).bind(day).first();const admins=(await db.prepare("SELECT id,name,email,phone,active,user_id,created_at FROM people WHERE role='admin' AND is_superadmin=0 ORDER BY created_at DESC").all()).results;const pendingInvites=(await db.prepare('SELECT id,name,email,phone,expires_at,created_at FROM admin_invites WHERE consumed_at IS NULL AND expires_at>? ORDER BY created_at DESC').bind(nowSec()).all()).results;const events=(await db.prepare('SELECT kind,action,detail,created_at FROM ops_events ORDER BY created_at DESC LIMIT 40').all()).results;return json({stats,admins:admins.map(publicPerson),pendingInvites:pendingInvites.map(publicPerson),events,checked_at:now(),system:{database:'ok',api:'ok'}});}
async function inviteAdmin(db,req){
 const b=await readBody(req),name=safeText(b.name,100);
 if(!name)return fail('Nom du responsable requis.');
 const contact=contacts(b);const dup=await checkContactsUnique(db,contact);if(dup)return fail(dup,409);
 const pending=await db.prepare('SELECT id FROM admin_invites WHERE (email=? OR (phone IS NOT NULL AND phone=?)) AND consumed_at IS NULL AND expires_at>?').bind(contact.email,contact.phone||'',nowSec()).first();
 if(pending)return fail('Une invitation active existe déjà pour ce contact.',409);
 const token=newToken(),expires=nowSec()+INVITE_DAYS;
 await db.prepare('INSERT INTO admin_invites(id,name,email,phone,code_hash,created_by,expires_at,created_at) VALUES(?,?,?,?,?,?,?,?)').bind(uuid(),name,contact.email,contact.phone||null,await digest(token),'owner',expires,now()).run();
 await logEvent(db,'audit','Invitation administrateur');
 return json(inviteResult(token,{...contact,name},'admin'),201);
}
async function reinviteAdmin(db,req){
 const b=await readBody(req),id=safeText(b.id,100);const invite=await db.prepare('SELECT * FROM admin_invites WHERE id=? AND consumed_at IS NULL').bind(id).first();
 if(!invite)return fail('Invitation introuvable.',404);
 const token=newToken();await db.prepare('UPDATE admin_invites SET code_hash=?,expires_at=? WHERE id=? AND consumed_at IS NULL').bind(await digest(token),nowSec()+INVITE_DAYS,id).run();
 return json(inviteResult(token,invite,'admin'));
}
async function toggleAdmin(db,req){const b=await readBody(req);const p=await db.prepare("SELECT user_id FROM people WHERE id=? AND role='admin' AND is_superadmin=0").bind(String(b.id||'')).first();if(!p)return fail('Responsable introuvable.',404);await db.prepare('UPDATE people SET active=?,updated_at=? WHERE id=? AND is_superadmin=0').bind(b.active===true?1:0,now(),String(b.id)).run();if(b.active!==true&&p.user_id)await db.prepare('DELETE FROM sessions WHERE user_id=?').bind(p.user_id).run();await logEvent(db,'audit',b.active===true?'Responsable réactivé':'Responsable désactivé');return json({ok:true});}
function staticAsset(path){const file=ASSETS[path] || (path==='/'?ASSETS['/index.html']:null);if(!file)return null;const [type,b64]=file;const raw=atob(b64);const bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);return new Response(bytes,{headers:{'Content-Type':type,'Cache-Control':path==='/sw.js'?'no-cache':'public, max-age=60','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; img-src 'self' data:; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; font-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"}});}
export default { async fetch(request,env,ctx){ const url=new URL(request.url);const path=url.pathname;try{
 if(!path.startsWith('/api/')){if(request.method!=='GET')return fail('Méthode non autorisée.',405);return staticAsset(path)||fail('Page introuvable.',404);}
 if(!env.DB)return fail('Base D1 non configurée.',503);
 if(path==='/api/health' && request.method==='GET'){const v=await env.DB.prepare('SELECT 1 AS ok').first();return json({ok:v?.ok===1,app:'GW Suivi',database:'D1'});}
 if(path==='/api/auth/signup'&&request.method==='POST')return await register(env.DB,request);
 if(path==='/api/auth/invite/preview'&&request.method==='POST')return await invitePreview(env.DB,request);
 if(path==='/api/auth/login'&&request.method==='POST')return await login(env.DB,request);
 const user=await auth(request,env.DB);if(!user)return fail('Session invalide. Reconnecte-toi.',401);
 if(path==='/api/auth/logout'&&request.method==='POST'){const raw=request.headers.get('authorization').slice(7);await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await digest(raw)).run();return json({ok:true});}
 if(path==='/api/snapshot'&&request.method==='GET')return await snapshot(env.DB,user);
 if(path==='/api/files/upload'&&request.method==='POST')return await taskFileUpload(env,user,request);
 if(path.startsWith('/api/files/')&&['GET','DELETE'].includes(request.method))return await taskFileAccess(env,user,path.slice('/api/files/'.length),request.method);
 if(path==='/api/notifications'&&request.method==='GET'){const rows=(await env.DB.prepare('SELECT id,recipient_id,actor_id,kind,resource_id,title,message,priority,created_at,read_at FROM notifications WHERE recipient_id=? ORDER BY created_at DESC LIMIT 80').bind(user.person_id).all()).results;return json({notifications:rows});}
 if(path==='/api/profile'&&request.method==='POST')return await updateV16Profile(env.DB,user,request);
 if(path==='/api/profile/password'&&request.method==='POST')return await changeProfilePassword(env.DB,user,request);
 if(path==='/api/share/prepare'&&request.method==='POST')return await v16Share(env.DB,user,request);
 if(path==='/api/push/config'&&request.method==='GET')return json({available:!!(env.GW_VAPID_PUBLIC_KEY&&env.GW_VAPID_PRIVATE_KEY),publicKey:env.GW_VAPID_PUBLIC_KEY||''});
 if(path==='/api/push/subscribe'&&request.method==='POST')return await v16Subscribe(env.DB,user,request);
 if(path==='/api/push/unsubscribe'&&request.method==='POST'){const b=await readBody(request);await env.DB.prepare('DELETE FROM push_subscriptions WHERE person_id=? AND endpoint=?').bind(user.person_id,String(b.endpoint||'')).run();return json({ok:true});}
 if(path.startsWith('/api/super/')){if(user.role!=='superadmin')return fail('Super administrateur requis.',403);if(path==='/api/super/overview'&&request.method==='GET')return await superOverview(env.DB);if(path==='/api/super/invite'&&request.method==='POST')return await inviteAdmin(env.DB,request);if(path==='/api/super/reinvite'&&request.method==='POST')return await reinviteAdmin(env.DB,request);if(path==='/api/super/toggle'&&request.method==='POST')return await toggleAdmin(env.DB,request);return fail('Route inconnue',404);}
 if(path==='/api/people/reinvite'&&request.method==='POST'){if(user.role!=='admin'&&user.role!=='superadmin')return fail('Administrateur requis.',403);return await reinviteEmployee(env.DB,request);}
 if(path==='/api/ops'&&request.method==='POST')return await operate(env.DB,user,request,env,ctx);
 return fail('Route inconnue.',404);
 }catch(e){const msg=String(e?.message||e);if(/UNIQUE constraint failed/.test(msg))return fail('Enregistrement déjà existant.',409);if(/constraint|invalid|invalide|Date invalide|numéro de téléphone/i.test(msg))return fail('Vérifie les informations saisies.',400);console.error('GW API error',e);if(path.startsWith('/api/')&&env.DB)await logEvent(env.DB,'error','server_exception',path).catch(()=>{});return fail('Erreur du serveur. Réessaie ou contacte le responsable.',500);}
 }};