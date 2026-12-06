const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const code=fs.readFileSync(__dirname+'/app.js','utf8').replace(/boot\(\)\.catch\([\s\S]*?\);\s*$/,'');
const root={innerHTML:''},listeners={},cl=new Set();
const document={querySelector:s=>s==='#app'?root:null,body:{append(){},classList:{toggle(k,on){on?cl.add(k):cl.delete(k)}}},createElement:()=>({className:'',textContent:'',append(){},remove(){}}),addEventListener(name,fn){listeners[name]=fn},hidden:false};
const makeCtx=(role)=>{const ctx=vm.createContext({window:{GW_CONFIG:{cloudflareApi:true},addEventListener(){},scrollTo(){}},document,navigator:{onLine:false},localStorage:{getItem(){return null},setItem(){},removeItem(){}},crypto:require('node:crypto').webcrypto,Date,Intl,Promise,JSON,String,Number,Boolean,Math,Array,Object,Set,URL,URLSearchParams,console,confirm(){return true},setTimeout(){},setInterval(){},indexedDB:undefined});vm.runInContext(code,ctx);vm.runInContext(`app.ready=true;app.session={user:{id:'u1'},access_token:'t'};app.people=[{id:'u1',user_id:'u1',name:'Testeur',role:'${role}',active:1}];app.meId='u1';render();`,ctx);return ctx;};
(async()=>{
for(const role of ['employee','admin','superadmin']){
 const ctx=makeCtx(role),ex=s=>vm.runInContext(s,ctx);
 const mobile=()=>root.innerHTML.match(/<nav class="mobile-nav"[\s\S]*?<\/nav>/)?.[0]||'';
 const sidebar=()=>root.innerHTML.match(/<nav aria-label="Navigation principale"[\s\S]*?<\/nav>/)?.[0]||'';
 assert.equal((mobile().match(/data-action="view"/g)||[]).length,4,'Four primary mobile routes');
 assert.equal((mobile().match(/data-action="toggle-menu"/g)||[]).length,1,'Mobile burger');
 assert.equal((sidebar().match(/data-action="view"/g)||[]).length,4,'Four desktop routes');
 assert(!sidebar().includes('Paramètres'),'Settings behind burger');
 assert(root.innerHTML.includes('class="icon-btn notify-bell"'),'Mobile topbar retains bell');
 assert(root.innerHTML.includes('id="gw-more-menu" hidden'),'Hidden menu target exists');
 assert(root.innerHTML.includes('Nouvelle tâche')&&root.innerHTML.includes('Signaler un incident'),'Dashboard quick actions');
 ex('app.menuOpen=true;render()');
 assert(cl.has('menu-open'),'Body scroll locked');
 assert(root.innerHTML.includes('role="dialog" aria-modal="true"'),'Accessible drawer');
 assert(root.innerHTML.includes('Mon travail')&&root.innerHTML.includes('Mon compte'),'Grouped menu');
 assert(root.innerHTML.includes('Notifications')&&root.innerHTML.includes('Paramètres'),'Secondary routes accessible');
 assert.equal(root.innerHTML.includes('Erreurs et événements'),role==='superadmin','Role-safe supervision navigation');
 assert.equal(root.innerHTML.includes('Équipe et employés')||root.innerHTML.includes('Équipe</span>'),role!=='employee','Role-safe employee directory');
 ex("setView('tasks')");
 assert(!cl.has('menu-open'),'Changing route closes menu');
 assert.equal(ex('app.menuOpen'),false);
 assert(root.innerHTML.includes('aria-current="page"'),'Active aria state');
 ex('app.menuOpen=true;render()');
 const event={key:'Escape'};listeners.keydown(event);
 assert(!cl.has('menu-open'),'Escape closes menu');
 assert(!root.innerHTML.includes('class="menu-drawer"'),'Drawer is not focusable when closed');
 console.log('PASS V1.7 menu role',role);
}
})().catch(e=>{console.error(e);process.exitCode=1;});