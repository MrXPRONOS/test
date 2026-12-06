const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync(__dirname+'/app.js','utf8').replace(/boot\(\)\.catch\([\s\S]*?\);\s*$/,'');
const root={innerHTML:''},listeners={};
const doc={querySelector:s=>s==='#app'?root:null,body:{append(){},classList:{toggle(){}}},createElement:()=>({className:'',textContent:'',append(){},remove(){}}),addEventListener(k,f){listeners[k]=f},hidden:false};
for(const role of ['employee','admin','superadmin']){
 const ctx=vm.createContext({window:{GW_CONFIG:{cloudflareApi:true},addEventListener(){},scrollTo(){}},document:doc,navigator:{onLine:true},localStorage:{getItem(){return null},setItem(){},removeItem(){}},crypto:require('node:crypto').webcrypto,Date,Intl,Promise,JSON,String,Number,Boolean,Math,Array,Object,Set,URL,URLSearchParams,console,confirm(){return true},setTimeout(){},setInterval(){},indexedDB:undefined});
 vm.runInContext(src,ctx);
 vm.runInContext(`app.ready=true;app.session={user:{id:'u1'},access_token:'token'};app.people=[{id:'u1',user_id:'u1',name:'Alice Kossi',first_name:'Alice',last_name:'Kossi',username:'alice01',email:'alice@example.org',phone:'+22890123456',gender:'female',role:'${role}',active:1}];app.meId='u1';app.view='profile';render();`,ctx);
 assert(root.innerHTML.includes('Mon profil'),role);assert(root.innerHTML.includes('name="first_name"'));assert(root.innerHTML.includes('name="last_name"'));assert(root.innerHTML.includes('value="alice01"'));assert(root.innerHTML.includes('value="alice@example.org"'));assert(root.innerHTML.includes('value="+22890123456"'));assert(root.innerHTML.includes('<option value="female" selected>'));
 assert(root.innerHTML.includes('id="password-form"'));
 vm.runInContext('app.menuOpen=true;render()',ctx);
 assert(root.innerHTML.includes('data-id="profile"'));
 assert(root.innerHTML.includes('Mon compte'));
 console.log('PASS profile render for',role);
}