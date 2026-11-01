'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const domain=require('../public/lab-domain'),{LabProgress}=require('../public/lab-progress');
function fixture(options={}){
 const storage=options.storage||new Map(),remote=options.remote||new Map(),timers=new Map(),statuses=[];let online=true,calls=0,nextTimer=0,delay=null,failure=null;
 const request=async(url,opts={})=>{
  if(!online)throw Error('offline');if(failure)throw failure;
  if(!opts.method)return [...remote.values()].map(v=>structuredClone(v));
  calls++;if(delay)await delay;
  const id=url.split('/')[3],body=JSON.parse(opts.body),old=remote.get(id);
  if(old&&JSON.stringify(body.state)===JSON.stringify(old.state))return structuredClone(old);
  if(body.revision!==(old?.revision||0))throw Object.assign(Error('Conflict'),{status:409,data:{progress:old||{lab:id,state:domain.initial(id),revision:0}}});
  const row={lab:id,state:body.state,completed:!!old?.completed||domain.result(id,body.state).completed,revision:(old?.revision||0)+1};remote.set(id,row);return structuredClone(row);
 };
 const p=new LabProgress({userId:7,domain,storage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},request,onStatus:(...s)=>statuses.push(s),online:()=>online,setTimer:fn=>{timers.set(++nextTimer,fn);return nextTimer;},clearTimer:id=>timers.delete(id)});
 return{p,storage,remote,statuses,timers,calls:()=>calls,setOnline:v=>online=v,setDelay:v=>delay=v,setFailure:v=>failure=v};
}
test('lab domain rejects impossible queue order, duplicate IDs and injected data',()=>{
 for(const state of [{items:[2,1],next:3},{items:[1,1],next:2},{items:[4],next:4},{items:['<img>'],next:2},{items:[],next:Infinity},{items:[],next:1,answer:{}},{items:[],next:1,checked:'true'}])assert.throws(()=>domain.validate('queue',state));
 assert.deepEqual(domain.validate('molecule',{hydrogen:2,oxygen:1,extra:'discarded'}),{hydrogen:2,oxygen:1,checked:false});
 assert.equal(domain.result('molecule',{hydrogen:2,oxygen:1}).completed,false);assert.equal(domain.result('molecule',{hydrogen:2,oxygen:1,checked:true}).completed,true);
});
test('corrupt local practice becomes usable defaults without a page crash',()=>{
 for(const raw of ['bad','[]','{"entries":{"queue":{"state":{"items":"bad"}},"molecule":{"state":{"hydrogen":999}}}}']){
  const h=fixture({storage:new Map([['edu-labs-v2:7',raw]])});assert.deepEqual(h.p.get('queue').state,domain.initial('queue'));assert.equal(h.p.get('molecule').state.hydrogen,0);
 }
});
test('offline checked practice survives reconstruction and syncs on reconnect',async()=>{
 const h=fixture();await h.p.load();h.setOnline(false);h.p.change('molecule',{hydrogen:2,oxygen:1,checked:true});h.p.close();
 const next=fixture({storage:h.storage});assert.equal(next.p.get('molecule').dirty,true);await next.p.load();assert.equal(next.remote.get('molecule').completed,true);assert.equal(next.p.get('molecule').dirty,false);assert.equal(next.p.get('molecule').revision,1);
});
test('an edit during a save is sent at the next revision without losing either completion or the last state',async()=>{
 const h=fixture();await h.p.load();h.p.change('molecule',{hydrogen:2,oxygen:1,checked:true});let release;h.setDelay(new Promise(r=>release=r));const first=h.p.sync();await Promise.resolve();h.p.change('molecule',{hydrogen:3,oxygen:1,checked:false});release();await first;
 assert.equal(h.p.get('molecule').dirty,true);assert.equal(h.p.get('molecule').completed,true);h.setDelay(null);await h.p.sync();assert.equal(h.remote.get('molecule').state.hydrogen,3);assert.equal(h.remote.get('molecule').revision,2);assert.equal(h.remote.get('molecule').completed,true);
});
test('another device causes a conflict and needs an explicit local or remote choice',async()=>{
 const h=fixture();await h.p.load();h.p.change('gears',{driver:12,driven:36,direction:'same'});h.remote.set('gears',{lab:'gears',state:domain.validate('gears',{driver:12,driven:24,direction:'opposite',checked:true}),revision:1,completed:true});await h.p.sync();
 assert.ok(h.p.get('gears').conflict);assert.equal(h.p.get('gears').state.driven,36);const calls=h.calls();await h.p.sync();assert.equal(h.calls(),calls);
 h.p.resolve('gears',true);await h.p.sync();assert.equal(h.remote.get('gears').state.driven,36);assert.equal(h.remote.get('gears').completed,true);
 h.p.get('gears').conflict={state:domain.initial('gears'),revision:3,completed:true};h.p.resolve('gears',false);assert.equal(h.p.get('gears').state.driven,24);assert.equal(h.p.get('gears').dirty,false);
});
test('a committed save with a lost response is recognized after reload',async()=>{
 const h=fixture();await h.p.load();const state=domain.validate('molecule',{hydrogen:2,oxygen:1,checked:true});h.p.change('molecule',state);
 const remote=new Map([['molecule',{lab:'molecule',state,revision:1,completed:true}]]),next=fixture({storage:h.storage,remote});await next.p.load();assert.equal(next.p.get('molecule').dirty,false);assert.equal(next.p.get('molecule').conflict,null);assert.equal(next.calls(),0);
});
test('authentication failures stop automatic retry and preserve local work',async()=>{
 const h=fixture();await h.p.load();h.p.change('molecule',{hydrogen:1,oxygen:1});h.setFailure(Object.assign(Error('Expired'),{status:401}));await h.p.sync();const calls=h.calls();await h.p.sync();assert.equal(h.calls(),calls);assert.equal(h.p.get('molecule').dirty,true);assert.equal(h.p.get('molecule').blocked,true);h.setFailure(null);await h.p.retry();assert.equal(h.p.get('molecule').dirty,false);
});
test('closing during a slow response never schedules background work or deletes the pending change',async()=>{
 const h=fixture();await h.p.load();h.p.change('molecule',{hydrogen:1,oxygen:0});let release;h.setDelay(new Promise(r=>release=r));const saving=h.p.sync();await Promise.resolve();h.p.close();release();await saving;assert.equal(h.timers.size,0);assert.equal(h.p.get('molecule').dirty,true);
});
test('unavailable browser storage is reported instead of claiming a local save',()=>{
 const p=new LabProgress({userId:1,domain,storage:{getItem(){throw Error();},setItem(){throw Error();}},request:async()=>[],setTimer:()=>1,clearTimer(){}});p.change('molecule',{hydrogen:1,oxygen:1});assert.equal(p.storageError,true);p.close();
});
test('browser timers retain their global receiver and autosave without a reload',async()=>{
 const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');let callback,calls=0;
 const scope=vm.createContext({module:{exports:{}},AbortController,setTimeout:function(fn){assert.ok(!this?.entries,'timer called with a LabProgress receiver');callback=fn;return 1;},clearTimeout:function(){assert.ok(!this?.entries,'timer called with a LabProgress receiver');}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../public/lab-progress.js'),'utf8'),scope);
 const p=new scope.module.exports.LabProgress({userId:1,domain,storage:{getItem:()=>null,setItem(){}},request:async(_url,opts)=>{if(!opts)return [];calls++;return{revision:1,completed:true};}});
 await p.load();p.change('molecule',{hydrogen:2,oxygen:1,checked:true});await callback();assert.equal(calls,1);assert.equal(p.get('molecule').dirty,false);p.close();
});
test('initial lab loads are shared so a late duplicate cannot undo a newly saved state',async()=>{
 const h=fixture();let release,reads=0;const original=h.p.request;h.p.request=(url,opts)=>opts?original(url,opts):(reads++,new Promise(r=>release=()=>r([])));
 const first=h.p.load();h.p.change('molecule',{hydrogen:2,oxygen:1,checked:true});const retry=h.p.retry();assert.equal(reads,1);release();await Promise.all([first,retry]);assert.equal(h.p.get('molecule').revision,1);assert.equal(h.p.get('molecule').completed,true);assert.equal(h.p.get('molecule').dirty,false);h.p.close();
});
