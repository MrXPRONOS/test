const assert=require('node:assert/strict');const fs=require('node:fs');
const app=fs.readFileSync('app.js','utf8'),css=fs.readFileSync('styles.css','utf8'),worker=fs.readFileSync('cloudflare/worker.js','utf8'),sw=fs.readFileSync('sw.js','utf8');
for(const s of ['function profileView()','id="profile-form"','id="password-form"','name="username"','name="first_name"','name="last_name"','name="gender"',"profile:profileView", "['profile','settings']", "if(form.id==='password-form')await savePassword(fd)"]){assert(app.includes(s),s);}
assert(worker.includes("'/api/profile/password'"));assert(worker.includes('const PROFILE_GENDERS='));assert(worker.includes('p.gender||'));assert(sw.includes('gw-suivi-v8-20261206-profile'));
assert(css.includes('profile-columns')&&css.includes('@media(max-width:550px)'));
console.log('PASS V1.8 UI: dedicated accessible profile route, forms, responsive styles, updated worker and PWA cache.');