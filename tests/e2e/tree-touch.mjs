// Two real CDP touch contacts exercise the browser pointer pipeline, not app internals.
const [url,xText,yText,previewUrl]=process.argv.slice(2), x=Number(xText), y=Number(yText);
const socket=new WebSocket(url), pending=new Map();let sequence=0;
await new Promise((ok,no)=>{socket.onopen=ok;socket.onerror=no});
socket.onmessage=event=>{const value=JSON.parse(event.data);if(value.id){const p=pending.get(value.id);pending.delete(value.id);value.error?p.reject(new Error(value.error.message)):p.resolve(value.result)}};
const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}))});
try{
 const {targetInfos}=await send('Target.getTargets'), target=targetInfos.find(t=>t.type==='page'&&t.url.startsWith(previewUrl));
 const {sessionId}=await send('Target.attachToTarget',{targetId:target.targetId,flatten:true});
 await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2},sessionId);
 const points=(a,b)=>[{x:a,y,id:1},{x:b,y,id:2}];
 await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points(x,x+80)},sessionId);
 await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points(x-20,x+120)},sessionId);
 await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]},sessionId);
 await send('Emulation.setTouchEmulationEnabled',{enabled:false},sessionId);
}finally{socket.close()}
