'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {VRAccess,vrShareURL}=require('../public/vr-access');
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
function fixture(options={}){const session=new EventTarget();let ended=0,calls=0;session.end=async()=>{ended++;session.dispatchEvent(new Event('end'));};const access=new VRAccess({xr:{isSessionSupported:async()=>true},enter:async()=>{calls++;},session:()=>session,...options});return{access,session,get ended(){return ended;},get calls(){return calls;}};}
test('VR probes compatibility without requesting a session and diagnoses unavailable environments',async()=>{
 for(const [options,state] of [[{secure:false},'insecure'],[{xr:null},'browser'],[{xr:{isSessionSupported:async mode=>{assert.equal(mode,'immersive-vr');return false;}}},'unavailable'],[{xr:{isSessionSupported:async()=>{throw Object.assign(Error(),{name:'SecurityError'});}}},'blocked'],[{xr:{isSessionSupported:()=>new Promise(()=>{})},timeout:5},'unknown']]){const f=fixture(options);await f.access.check();assert.equal(f.access.state,state);assert.equal(f.calls,0);assert.equal(await f.access.start(),false);}
});
test('VR start preserves the click task, blocks duplicate requests, and can reconnect after session end',async()=>{
 const gate=deferred();let entered=0;const f=fixture({enter:()=>{entered++;return gate.promise;}});await f.access.check();assert.equal(f.access.state,'ready');const started=f.access.start();assert.equal(entered,1);assert.equal(f.access.state,'connecting');assert.equal(await f.access.start(),false);await f.access.check();assert.equal(f.access.state,'connecting');gate.resolve();assert.equal(await started,true);assert.equal(f.access.state,'active');await f.access.check();assert.equal(f.access.state,'active');assert.equal(await f.access.start(),false);
 // Renderer may still report the old session when the event arrives.
 await f.session.end();await Promise.resolve();assert.equal(f.access.state,'ready');assert.equal(await f.access.start(),true);assert.equal(entered,2);
});
test('VR waits for scene readiness and can recover from a denied entry',async()=>{
 let ready=false,deny=true;const f=fixture({ready:()=>ready,enter:async()=>{if(deny)throw Object.assign(Error(),{name:'NotAllowedError'});}});await f.access.check();assert.equal(await f.access.start(),false);ready=true;assert.equal(await f.access.start(),false);assert.equal(f.access.error,'NotAllowedError');assert.equal(f.access.pending,false);deny=false;await f.access.check();assert.equal(await f.access.start(),true);
});
test('VR does not mistake fullscreen fallback for an immersive session',async()=>{const f=fixture({session:()=>null});await f.access.check();assert.equal(await f.access.start(),false);assert.equal(f.access.state,'failed');assert.equal(f.access.error,'NotSupportedError');});
test('leaving during a VR permission request ends the late session and suppresses further UI updates',async()=>{
 const gate=deferred(),states=[];const f=fixture({enter:()=>gate.promise,onChange:a=>states.push(a.state)});await f.access.check();const started=f.access.start();f.access.close();const count=states.length;gate.resolve();assert.equal(await started,false);assert.equal(f.ended,1);assert.equal(states.length,count);
});
test('newer probes win over stale compatibility results',async()=>{const first=deferred();let i=0;const f=fixture({xr:{isSessionSupported:()=>++i===1?first.promise:Promise.resolve(true)}});const previous=f.access.check();await f.access.check();first.resolve(false);await previous;assert.equal(f.access.state,'ready');});
test('share links preserve the lesson through login without leaking session parameters',()=>{
 const link=new URL(vrShareURL('http://localhost:3030/vr.html?lesson_id=2&token=secret&next=https://outside.example','https://school.example'));
 assert.equal(link.origin,'https://school.example');assert.equal(link.pathname,'/index.html');assert.equal(link.searchParams.get('next'),'/vr.html?lesson_id=2');assert.ok(!link.href.includes('secret'));
 assert.equal(new URL(vrShareURL('https://school.example/labs.html?lab=molecule#experiment')).searchParams.get('next'),'/labs.html?lab=molecule#experiment');
 for(const base of ['http://school.example','https://localhost','https://vr.localhost','https://127.0.0.1','https://[::1]','https://u:p@school.example','invalid'])assert.equal(vrShareURL('http://localhost/vr.html',base),null);
 assert.equal(vrShareURL('https://school.example/admin.html'),null);
});
