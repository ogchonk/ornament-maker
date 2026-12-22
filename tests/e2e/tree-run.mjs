// Independent public-UI decorator gate. Run only after the builder completes.
// Browser init scripts below deliberately simulate unavailable/failed storage.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../../',import.meta.url));
const results=join(root,'tests/results-tree'), scratch=mkdtempSync(join(tmpdir(),'tree-e2e-'));
const session=`tree-e2e-${process.pid}`, outcomes=[];
let server;
let activeSession=session;
const ab=args=>execFileSync('agent-browser',args,{env:{...process.env,AGENT_BROWSER_SESSION:activeSession},encoding:'utf8',maxBuffer:1<<26});
const read=js=>{let v=JSON.parse(ab(['eval',js]));if(typeof v==='string'){try{return JSON.parse(v);}catch{}}return v;};
const wait=js=>ab(['wait','--fn',js]);
const click=s=>ab(['click',s]);
const count=()=>read('document.querySelector("#tree-placed").options.length - 1');
const orientation=()=>read('document.querySelector("#tree-orientation").textContent');
const choose=()=>{click('#tree-catalog [data-catalog-id]:first-child');wait('!document.querySelector("#tree-hang").disabled && document.querySelector("#tree-anchor").options.length > 0');};
const hang=()=>{const before=count();choose();click('#tree-hang');wait(`document.querySelector('#tree-placed').options.length === ${before+2}`);};
const check=async(name,fn)=>{try{if(read('!!document.querySelector("#tree-cancel") && !document.querySelector("#tree-cancel").disabled'))click('#tree-cancel');await fn();outcomes.push({name,pass:true});console.log(`PASS ${name}`);}catch(error){outcomes.push({name,pass:false,error:String(error.stack??error)});console.error(`FAIL ${name}: ${error.message}`);}};
try{
 mkdirSync(results,{recursive:true});
 execFileSync('node',['src/scripts/build.mjs'],{cwd:root,stdio:'inherit'});
 const port=execFileSync('ports',['next'],{cwd:root,encoding:'utf8'}).trim();assert.match(port,/^\d+$/);
 server=spawn('node',['src/scripts/serve.mjs',port,join(root,'dist')],{cwd:root,stdio:['ignore','pipe','inherit']});
 const url=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Server startup timed out')),10000);server.once('error',reject);server.once('exit',code=>reject(new Error(`Server exited ${code}`)));server.stdout.once('data',data=>{clearTimeout(timer);resolve(String(data).trim());});});
 const open=()=>{ab(['open',url]);wait('document.querySelector("#tree-open")');click('#tree-open');wait('document.querySelector("#tree-catalog [data-catalog-id]") && !document.querySelector("#tree-custom").disabled');};
 ab(['set','viewport','1440','900']);ab(['set','media','light','reduced-motion']);open();
 await check('three collections expose 55 unique choices and working thumbnails each',async()=>{
  const styles=read('[...document.querySelectorAll("#tree-styles [data-style]")].map(e=>e.dataset.style)');assert.equal(styles.length,3);const ids=[];
  for(const style of styles){click(`#tree-styles [data-style="${style}"]`);wait('document.querySelectorAll("#tree-catalog [data-catalog-id]").length === 55');const entries=read('[...document.querySelectorAll("#tree-catalog [data-catalog-id]")].map(e=>({id:e.dataset.catalogId,src:e.querySelector("img").src}))');ids.push(...entries.map(e=>e.id));for(const e of entries){const response=await fetch(e.src);assert.ok(response.ok,`${e.id}: thumbnail ${response.status}`);assert.ok((await response.arrayBuffer()).byteLength>0);}}
  assert.equal(new Set(ids).size,165);
 });
 await check('hang, cancel, remove and undo preserve public placed list',()=>{hang();const n=count();choose();click('#tree-cancel');assert.equal(count(),n);click('#tree-remove');assert.equal(count(),n-1);click('#tree-undo');wait(`document.querySelector('#tree-placed').options.length === ${n+1}`);assert.equal(count(),n);});
 await check('keyboard turns tree and placement locks orientation',()=>{ab(['focus','#tree-stage']);ab(['press','ArrowRight']);const angle=orientation();choose();ab(['focus','#tree-stage']);ab(['press','ArrowRight']);assert.equal(orientation(),angle);click('#tree-cancel');});
 await check('move cancellation preserves selected instance',()=>{const n=count();ab(['select','#tree-placed',read('document.querySelector("#tree-placed").options[1].value')]);click('#tree-move');wait('!document.querySelector("#tree-hang").disabled');click('#tree-cancel');assert.equal(count(),n);});
 await check('mobile 320 and 390 have no horizontal overflow',()=>{for(const width of [320,390]){ab(['set','viewport',String(width),'844']);assert.ok(read('document.documentElement.scrollWidth <= innerWidth'));ab(['screenshot',join(results,`mobile-${width}.png`)]);}});

 await check('front and back placement, full turn, reveal and view return retain instances',()=>{
  ab(['set','viewport','1440','900']);const before=count();hang();const first=read('document.querySelector("#tree-placed").value');
  const start=orientation();for(let i=0;i<4;i++)click('#tree-right');assert.notEqual(orientation(),start);hang();
  for(let i=0;i<4;i++)click('#tree-right');assert.equal(orientation(),start);assert.equal(count(),before+2);
  ab(['select','#tree-placed',first]);click('#tree-reveal');assert.ok(read('!document.querySelector("#tree-move").disabled'));
  click('#tree-view');assert.match(read('document.querySelector("#tree-view").textContent'),/Back/);click('#tree-view');assert.equal(count(),before+2);
 });
 await check('keyboard selects branch and commits, then cancels without changing count',()=>{
  const before=count();choose();const original=read('document.querySelector("#tree-anchor").value');ab(['focus','#tree-stage']);ab(['press','ArrowDown']);assert.notEqual(read('document.querySelector("#tree-anchor").value'),original);ab(['press','Enter']);assert.equal(count(),before+1);choose();ab(['focus','#tree-stage']);ab(['press','Escape']);assert.equal(count(),before+1);
 });
 await check('custom maker artwork survives reload with baked placements',()=>{
  click('#tree-maker');wait('!document.querySelector("#svg").disabled && !document.querySelector("#glb").disabled');
  const file=join(scratch,'review-custom.svg');writeFileSync(file,'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#e0a52c"/><text x="10" y="60" font-size="30">REVIEW</text></svg>');
  ab(['upload','#file',file]);wait('document.querySelector("#dl-name").textContent.includes("Review Custom") && !document.querySelector("#glb").disabled');
  click('#tree-open');const before=count();click('#tree-custom');wait('!document.querySelector("#tree-hang").disabled');click('#tree-hang');
  wait('document.querySelector("#tree-save-status").textContent === "Saved on this device"');
  const labels=read('[...document.querySelector("#tree-placed").options].map(o=>o.textContent)');assert.equal(count(),before+1);assert.ok(labels.some(s=>/review custom/i.test(s)));
  open();wait('document.querySelector("#tree-save-status").textContent.includes("restored")');assert.deepEqual(read('[...document.querySelector("#tree-placed").options].map(o=>o.textContent)'),labels);
  ab(['screenshot',join(results,'custom-restored.png')]);
 });

 await check('page errors empty before deliberate failures',()=>assert.equal(ab(['errors']).trim(),''));
 await check('a failed uncached asset leaves existing placements intact',()=>{
  const before=count();ab(['network','route','**/tree/catalog/**/*.glb','--abort']);
  try{click('#tree-catalog [data-catalog-id]:nth-child(20)');wait('document.querySelector("#tree-message").textContent.includes("could not load")');assert.equal(count(),before);assert.ok(read('document.querySelector("#tree-cancel").disabled'));}
  finally{ab(['network','unroute']);}
 });
 await check('mobile tap controls complete hang and remove without dragging',()=>{
  ab(['set','viewport','390','844']);const before=count();ab(['tap','#tree-catalog [data-catalog-id]:first-child']);wait('!document.querySelector("#tree-hang").disabled');ab(['tap','#tree-hang']);assert.equal(count(),before+1);ab(['tap','#tree-remove']);assert.equal(count(),before);
 });


 // Each storage simulation receives a fresh browser profile and no live user's draft.
 for(const mode of ['unavailable','write-failure','future-version'])await check(`simulated ${mode}: editable tree and honest saving`,()=>{
  ab(['close']);activeSession=`${session}-${mode}`;
  const init=join(scratch,`${mode}.js`);
  const code=mode==='unavailable'?'Object.defineProperty(window,"indexedDB",{get:()=>undefined});':mode==='write-failure'?'const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(){throw new DOMException("Simulated full storage","QuotaExceededError")};':' ';writeFileSync(init,code);
  ab(['open','--init-script',init,url]);
  if(mode==='future-version'){
   read(`(async()=>{const db=await new Promise((ok,no)=>{const r=indexedDB.open('ornament-tree-drafts',1);r.onupgradeneeded=()=>r.result.createObjectStore('drafts');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});await new Promise((ok,no)=>{const t=db.transaction('drafts','readwrite');t.objectStore('drafts').put({version:999,treeId:'future',instances:[],customAssets:[]},'current');t.oncomplete=ok;t.onerror=()=>no(t.error)});db.close();return true})()`);
  }
  click('#tree-open');wait('document.querySelector("#tree-catalog [data-catalog-id]") && !document.querySelector("#tree-custom").disabled');hang();
  wait('/Not saved/.test(document.querySelector("#tree-save-status").textContent)');assert.equal(count(),1);click('#tree-remove');assert.equal(count(),0);click('#tree-undo');wait('document.querySelector("#tree-placed").options.length === 2');
  if(mode==='future-version')assert.equal(read(`(async()=>{const db=await new Promise(ok=>{const r=indexedDB.open('ornament-tree-drafts',1);r.onsuccess=()=>ok(r.result)});return await new Promise(ok=>{const r=db.transaction('drafts').objectStore('drafts').get('current');r.onsuccess=()=>{db.close();ok(r.result.version)}})})()`),999);
  ab(['screenshot',join(results,`${mode}.png`)]);
 });
}catch(error){
 outcomes.push({name:'runner startup or orchestration',pass:false,error:String(error.stack??error)});process.exitCode=1;
}finally{
 try{ab(['close']);}catch{}
 server?.kill();rmSync(scratch,{recursive:true,force:true});
 writeFileSync(join(results,'checks.json'),JSON.stringify({session,outcomes},null,2));
}
process.exitCode=process.exitCode || (outcomes.some(x=>!x.pass)?1:0);
