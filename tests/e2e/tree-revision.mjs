// Focused decorator revision checks against a running local preview.
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createTree } from '../../src/lib/tree-geometry.js';
const session=`tree-revision-${process.pid}`, evidence='tests/results-tree/revision';
const ab=args=>execFileSync('agent-browser',args,{encoding:'utf8',env:{...process.env,AGENT_BROWSER_SESSION:session},maxBuffer:1<<24});
const read=code=>{let v=JSON.parse(ab(['eval',code]));if(typeof v==='string'){try{return JSON.parse(v)}catch{}}return v};
const wait=code=>ab(['wait','--fn',code]),click=id=>ab(['click',id]);
const zoom=()=>read('Number(document.querySelector("#tree-stage").dataset.zoom)');
const count=()=>read('document.querySelector("#tree-placed").options.length-1');
const outcomes=[];
const check=(name,fn)=>{try{fn();outcomes.push({name,pass:true});console.log(`PASS ${name}`)}catch(e){outcomes.push({name,pass:false,error:String(e.stack)});console.error(`FAIL ${name}: ${e.message}`)}};
const previewUrl=process.env.TREE_PREVIEW_URL || 'http://127.0.0.1:20483/';
const open=()=>{ab(['open',previewUrl]);click('#tree-open');wait('!document.querySelector("#tree-custom").disabled')};
const choose=()=>{click('#tree-catalog [data-catalog-id]:first-child');wait('!document.querySelector("#tree-cancel").disabled || document.querySelector("#tree-message").textContent.includes("No free")');wait('!document.querySelector("#tree-hang").disabled || document.querySelector("#tree-message").textContent.includes("No free")')};
mkdirSync(evidence,{recursive:true});
try{
 ab(['set','viewport','1440','1000']);open();
 check('visible zoom controls clamp at 100–250 percent; Fit restores whole-tree framing',()=>{for(let i=0;i<6;i++)click('#tree-zoom-in');assert.equal(zoom(),2.5);assert.ok(read('document.querySelector("#tree-zoom-in").disabled'));click('#tree-fit');assert.equal(zoom(),1);assert.ok(read('document.querySelector("#tree-zoom-out").disabled'))});
 check('keyboard zoom, wheel scope, resize persistence and placement camera lock',()=>{ab(['focus','#tree-stage']);ab(['press','+']);assert.equal(zoom(),1.25);read('document.body.dispatchEvent(new WheelEvent("wheel",{deltaY:-100,bubbles:true}))');assert.equal(zoom(),1.25);read('document.querySelector("#tree-stage").dispatchEvent(new WheelEvent("wheel",{deltaY:-100,bubbles:true,cancelable:true}))');assert.ok(zoom()>1.25);const before=zoom();ab(['set','viewport','390','844']);assert.equal(zoom(),before);choose();const angle=read('document.querySelector("#tree-orientation").textContent');ab(['focus','#tree-stage']);ab(['press','+']);read('document.querySelector("#tree-stage").dispatchEvent(new WheelEvent("wheel",{deltaY:-500,bubbles:true,cancelable:true}))');assert.equal(zoom(),before);assert.equal(read('document.querySelector("#tree-orientation").textContent'),angle);assert.ok(read('document.querySelector("#tree-fit").disabled'));click('#tree-hang');click('#tree-fit')});
 check('two-contact browser touch pinch zooms without orbit and respects placement lock',()=>{
  ab(['scrollintoview','#tree-stage']);
  const runPinch=()=>{const box=read('(()=>{const r=document.querySelector("#tree-stage").getBoundingClientRect();return {x:r.x+100,y:r.y+100}})()');execFileSync(process.execPath,['tests/e2e/tree-touch.mjs',ab(['get','cdp-url']).trim(),String(box.x),String(box.y),previewUrl],{encoding:'utf8'});};
  const angle=read('document.querySelector("#tree-orientation").textContent');runPinch();assert.ok(zoom()>1.5);assert.equal(read('document.querySelector("#tree-orientation").textContent'),angle);click('#tree-fit');choose();ab(['scrollintoview','#tree-stage']);runPinch();assert.equal(zoom(),1);assert.equal(read('document.querySelector("#tree-orientation").textContent'),angle);click('#tree-cancel');
 });
 check('20 unique public branch choices fill all sides; 21st placement is refused',()=>{
  ab(['set','viewport','1440','1000']);const seen=new Set();let rotations=0;
  while(count()<20&&rotations<20){choose();const opts=read('[...document.querySelector("#tree-anchor").options].map(o=>o.value)');if(read('document.querySelector("#tree-hang").disabled')){click('#tree-right');rotations++;continue;}const anchor=read('document.querySelector("#tree-anchor").value');assert.ok(!seen.has(anchor));seen.add(anchor);click('#tree-hang');}
  assert.equal(count(),20);click('#tree-catalog [data-catalog-id]:first-child');assert.equal(count(),20);assert.ok(read('document.querySelector("#tree-hang").disabled'));assert.match(read('document.querySelector("#tree-message").textContent'),/20 or more/);wait('document.querySelector("#tree-save-status").textContent === "Saved on this device"');read('window.scrollTo({top:document.querySelector("#tree-stage").getBoundingClientRect().top+scrollY-10,behavior:"instant"})');ab(['screenshot',`${evidence}/revision20-desktop.png`]);
 });
 check('mobile 320/390 zoom controls fit viewport and preserve count',()=>{for(const width of [320,390]){ab(['set','viewport',String(width),'844']);assert.ok(read('document.documentElement.scrollWidth<=innerWidth'));click('#tree-zoom-in');assert.equal(zoom(),1.25);read('window.scrollTo({top:document.querySelector("#tree-stage").getBoundingClientRect().top+scrollY-10,behavior:"instant"})');ab(['screenshot',`${evidence}/revision20-mobile-${width}.png`]);click('#tree-fit');assert.equal(count(),20)}});
 check('legacy 30-instance draft retains inactive anchors and transforms through restore/save',()=>{
  const tree=createTree(), instances=tree.anchors.slice(0,30).map((anchor,i)=>({id:`legacy-${i}`,source:{catalogId:'classic/ball'},anchorId:anchor.id,transform:{position:anchor.position,rotation:[0,anchor.angle,0],scale:1}}));
  const draft={version:1,treeId:'fir-v1',instances,customAssets:[]};
  read(`(async()=>{const db=await new Promise(ok=>{const r=indexedDB.open('ornament-tree-drafts',1);r.onsuccess=()=>ok(r.result)});await new Promise(ok=>{const t=db.transaction('drafts','readwrite');t.objectStore('drafts').put(${JSON.stringify(draft)},'current');t.oncomplete=ok});db.close();return true})()`);
  open();wait('document.querySelector("#tree-placed").options.length===31');assert.equal(count(),30);click('#tree-catalog [data-catalog-id]:first-child');assert.equal(count(),30);ab(['select','#tree-placed','legacy-29']);click('#tree-remove');assert.equal(count(),29);click('#tree-undo');wait('document.querySelector("#tree-placed").options.length===31');wait('document.querySelector("#tree-save-status").textContent === "Saved on this device"');
  ab(['select','#tree-placed','legacy-29']);click('#tree-move');wait('!document.querySelector("#tree-hang").disabled');click('#tree-hang');assert.equal(count(),30);click('#tree-undo');wait('document.querySelector("#tree-save-status").textContent === "Saved on this device"');
  const saved=read(`(async()=>{const db=await new Promise(ok=>{const r=indexedDB.open('ornament-tree-drafts',1);r.onsuccess=()=>ok(r.result)});return await new Promise(ok=>{const r=db.transaction('drafts').objectStore('drafts').get('current');r.onsuccess=()=>{db.close();ok({serialized:JSON.stringify(r.result.instances)})}})})()`);assert.equal(saved.serialized,JSON.stringify(instances));
  tree.root.traverse(o=>{o.geometry?.dispose();o.material?.dispose()});
 });
 check('no page errors',()=>assert.equal(ab(['errors']).trim(),''));
}finally{ab(['close']);writeFileSync(`${evidence}/revision-checks.json`,JSON.stringify({session,outcomes,notes:'Wheel event dispatch exercises stage handler; CDP two-contact input exercises native browser pointer events. Physical phone remains pending.'},null,2));}
process.exitCode=outcomes.some(o=>!o.pass)?1:0;
