'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../public/progress-client.js'),'utf8');
function harness(){const store=new Map(),events={},calls=[];let offline=false,gate=null;const c={Map,Promise,AbortSignal,JSON,sessionStorage:{getItem:k=>k==='user'?'{"id":9}':'token'},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},addEventListener:(name,fn)=>events[name]=fn,document:{dispatchEvent(){}},CustomEvent:class{},fetch:async(url,options)=>{if(offline)throw Error('Offline');const data=JSON.parse(options.body);calls.push(data);if(gate){const g=gate;gate=null;await g;}return{ok:true,status:200,json:async()=>({is_completed:data.watched_seconds>=95})};}};c.window=c;vm.createContext(c);vm.runInContext(source,c);return{c,calls,events,store,offline:v=>offline=v,gate:p=>gate=p};}
test('offline video progress keeps the furthest point and replays on reconnect',async()=>{const h=harness();h.offline(true);await assert.rejects(()=>h.c.EduProgress.send(4,{watched_seconds:90,duration_seconds:100}));await assert.rejects(()=>h.c.EduProgress.send(4,{watched_seconds:10,duration_seconds:100}));assert.equal(h.c.EduProgress.local(4).watched_seconds,90);h.offline(false);await h.events.online();assert.equal(h.calls[0].watched_seconds,90);assert.equal(h.c.EduProgress.local(4),undefined);});
test('video completion during an in-flight update is sent and reaches the caller',async()=>{const h=harness();let release;h.gate(new Promise(r=>release=r));const first=h.c.EduProgress.send(4,{watched_seconds:70,duration_seconds:100});const final=h.c.EduProgress.send(4,{watched_seconds:100,duration_seconds:100});release();await first;assert.equal((await final).is_completed,true);assert.deepEqual(h.calls.map(c=>c.watched_seconds),[70,100]);assert.equal(h.c.EduProgress.local(4),undefined);});
test('corrupt saved video progress cannot break loading or future saves',async()=>{
 for(const raw of ['null','[]','42','"bad"','{"4":null}','{"4":{"watched_seconds":"oops","duration_seconds":100}}']){
  const h=harness();h.store.set('edu-video-progress:9',raw);await h.events.pageshow();assert.equal(h.calls.length,0);assert.equal(h.c.EduProgress.local(4),undefined);await h.c.EduProgress.send(4,{watched_seconds:10,duration_seconds:100});assert.equal(h.calls.at(-1).watched_seconds,10);
 }
});
test('unavailable storage retains in-memory video progress without claiming durable storage',async()=>{
 const h=harness();h.c.localStorage.setItem=()=>{throw Error('Quota');};h.offline(true);
 await assert.rejects(()=>h.c.EduProgress.send(4,{watched_seconds:80,duration_seconds:100}),e=>e.localSaved===false);
 await assert.rejects(()=>h.c.EduProgress.send(4,{watched_seconds:10,duration_seconds:100}));assert.equal(h.c.EduProgress.local(4).watched_seconds,80);
 h.offline(false);await h.events.online();assert.equal(h.calls[0].watched_seconds,80);assert.equal(h.c.EduProgress.local(4),undefined);
});
test('an old video response cannot remove the next signed-in user’s pending progress',async()=>{
 const h=harness();let release;h.gate(new Promise(r=>release=r));const pending=h.c.EduProgress.send(4,{watched_seconds:80,duration_seconds:100});
 h.c.sessionStorage.getItem=k=>k==='user'?'{"id":10}':'new-token';h.store.set('edu-video-progress:10',JSON.stringify({4:{watched_seconds:70,duration_seconds:100}}));release();await pending;
 assert.equal(h.c.EduProgress.local(4).watched_seconds,70);assert.equal(JSON.parse(h.store.get('edu-video-progress:9'))[4],undefined);
});
