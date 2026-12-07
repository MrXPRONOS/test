const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const code=fs.readFileSync(__dirname+'/app.js','utf8').replace(/boot\(\)\.catch\([\s\S]*?\);\s*$/,'');
const root={innerHTML:''},handlers={};
const document={querySelector:s=>s==='#app'?root:null,body:{append(){},classList:{toggle(){}}},createElement:()=>({className:'',textContent:'',append(){},remove(){}}),addEventListener(name,fn){handlers[name]=fn},hidden:false};
for(const role of ['employee','admin','superadmin']){
 const ctx=vm.createContext({window:{GW_CONFIG:{cloudflareApi:true},addEventListener(){},scrollTo(){}},document,navigator:{onLine:true,clipboard:{writeText:async()=>{}}},localStorage:{getItem(){return null},setItem(){},removeItem(){}},crypto:require('node:crypto').webcrypto,Date,Intl,Promise,JSON,String,Number,Boolean,Math,Array,Object,Set,URL,URLSearchParams,console,confirm(){return true},setTimeout(){},setInterval(){},indexedDB:undefined});
 vm.runInContext(code,ctx);
 vm.runInContext(`app.ready=true;app.session={user:{id:'user1'},access_token:'token'};app.meId='p1';app.people=[{id:'p1',user_id:'user1',name:'Chef Jean',role:'${role}',active:1},{id:'p2',name:'Graphiste Marie',role:'employee',active:1},{id:'p3',name:'Collegue',role:'employee',active:1}];app.tasks=[{id:'task-a',title:'Créer une affiche',description:'Dessiner une affiche carrée',brief_text:'NOËL POUR LES ENFANTS\\n25 DÉCEMBRE',instructions:'Style épuré et logo GW',employee_id:'p2',created_by:'p1',due_at:new Date(Date.now()+86400000).toISOString(),priority:'high',bonus_amount:0,status:'todo'}];app.attachments=[{id:'file-a',task_id:'task-a',task_kind:'task',filename:'reference.png',mime_type:'image/png',size:1000,uploader_id:'p1',created_at:new Date().toISOString()}];app.view='tasks';app.scope='sent';render();`,ctx);
 assert(root.innerHTML.includes('Copier le brief'),role);
 assert(root.innerHTML.includes('Télécharger'),role);
 assert(root.innerHTML.includes('reference.png'),role);
 assert(root.innerHTML.includes('NOËL POUR LES ENFANTS'),role);
 assert(root.innerHTML.includes('Style épuré'),role);
 vm.runInContext("app.modal={type:'task'};render()",ctx);
 assert(root.innerHTML.includes('id="task-files"'),role);
 assert(root.innerHTML.includes('multiple'),role);
 assert(root.innerHTML.includes('name="brief_text"'),role);
 assert(root.innerHTML.includes('name="instructions"'),role);
 assert.equal(vm.runInContext("fullBrief('task','task-a')",ctx).includes('NOËL POUR LES ENFANTS'),true);
 assert.equal(vm.runInContext("fullBrief('task','task-a')",ctx).includes('reference.png'),true);
 console.log('PASS V1.9 UI form, task copy, file list, role',role);
}