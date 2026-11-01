'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const settle=()=>new Promise(r=>setImmediate(r));
function deferred(){let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j;});return{promise,resolve,reject};}
function harness(file,search=''){
 const nodes=new Map(),events={},store=new Map(),calls=[],timers=new Map();let timerId=0,requestHandler=async url=>url.endsWith('/threads')||url.endsWith('/materials')?[]:{},fetchHandler=async()=>({ok:true,status:200,json:async()=>({ai:true})});
 function element(tag='div'){
  return{tagName:tag.toUpperCase(),children:[],value:'',textContent:'',hidden:false,disabled:false,style:{},dataset:{},classList:{toggle(){},add(){},remove(){}},setAttribute(){},removeAttribute(){},append(...items){this.children.push(...items);},replaceChildren(...items){this.children=items;},add(item){this.children.push(item);},focus(){},addEventListener(type,fn){this['event_'+type]=fn;},click(){return this.onclick?.({preventDefault(){}});}};
 }
 const get=id=>{if(!nodes.has(id))nodes.set(id,element());return nodes.get(id);};
 const c={console,URLSearchParams,AbortController,AbortSignal,crypto:require('node:crypto').webcrypto,Option:class{constructor(text,value){this.textContent=text;this.value=value;}},navigator:{},location:{search,replace(){},reload(){}},sessionStorage:{getItem:key=>key==='user'?'{"id":7,"role":"student"}':'token',clear(){}},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},document:{documentElement:{dataset:{}},body:element(),getElementById:get,querySelector:()=>get('brand'),querySelectorAll:()=>[],createElement:element,addEventListener:(name,fn)=>events['document:'+name]=fn},addEventListener:(name,fn)=>events[name]=fn,setTimeout:fn=>{timers.set(++timerId,fn);return timerId;},clearTimeout:id=>timers.delete(id),eduRequest:(url,opts)=>{calls.push({url,opts});return requestHandler(url,opts);},fetch:(url,opts)=>fetchHandler(url,opts),eduTranslate:s=>s,i18nGetLang:()=> 'ru',EduAIText:{render:(el,text)=>el.textContent=text},AssistantCamera:class{stop(){}},EduVision:{},EduProgress:{local(){},send:async()=>({})}};
 c.window=c;vm.createContext(c);
 return{c,get,events,store,calls,timers,request:fn=>requestHandler=fn,fetch:fn=>fetchHandler=fn,run:()=>vm.runInContext(fs.readFileSync(path.join(__dirname,'../public/'+file),'utf8'),c)};
}
test('cancelling an AI request retains the question even before thread creation finishes',async()=>{
 const h=harness('assistant.js');h.run();await settle();const pending=deferred();h.request(url=>url==='/api/ai/threads'?pending.promise:Promise.resolve([]));
 h.get('question').value='Объясни FIFO';h.get('chatForm').onsubmit({preventDefault(){}});assert.equal(h.get('question').disabled,true);h.get('cancelAnswer').click();
 assert.equal(h.get('question').value,'Объясни FIFO');assert.equal(h.get('question').disabled,false);assert.equal(JSON.parse(h.store.get('edu-chat-question:7')).question,'Объясни FIFO');
 pending.resolve({id:'late'});await settle();assert.equal(h.calls.some(c=>c.url==='/api/ai/ask'),false);assert.equal(h.timers.size,0);
});
test('switching AI histories quickly displays only the latest selected conversation',async()=>{
 const h=harness('assistant.js');h.run();await settle();const first=deferred(),second=deferred();h.request(url=>url.endsWith('/one')?first.promise:second.promise);
 h.get('threadSelect').value='one';const a=h.get('threadSelect').onchange();h.get('threadSelect').value='two';const b=h.get('threadSelect').onchange();
 second.resolve({lesson_id:null,messages:[{role:'assistant',content:'Second conversation'}]});await b;first.resolve({lesson_id:null,messages:[{role:'assistant',content:'Stale first conversation'}]});await a;
 assert.equal(h.get('threadSelect').value,'two');assert.equal(h.get('messages').children[0].children[1].textContent,'Second conversation');assert.equal(h.get('sendQuestion').disabled,false);
});
test('starting a new chat invalidates a pending history response',async()=>{
 const h=harness('assistant.js');h.run();await settle();const pending=deferred();h.request(()=>pending.promise);h.get('threadSelect').value='old';const loading=h.get('threadSelect').onchange();h.get('clearChat').click();pending.resolve({lesson_id:null,messages:[{role:'assistant',content:'Old'}]});await loading;
 assert.equal(h.get('threadSelect').value,'');assert.notEqual(h.get('messages').children[0].children[1].textContent,'Old');assert.match(h.get('chatStatus').textContent,/новый диалог/);
});
test('leaving the VR page during lesson loading cannot mount a late scene',async()=>{
 const h=harness('vr.js','?lesson_id=1'),pending=deferred();h.request(()=>pending.promise);let checks=0;h.fetch(async()=>{checks++;return{ok:true};});const loading=h.run();h.events.pagehide();pending.resolve({title:'Late lesson',video_vr_path:'/uploads/video.mp4'});await loading;
 assert.equal(checks,0);assert.equal(h.get('sceneMount').children.length,0);
});
test('VR freezes the sent question and never asks AI after leaving during thread creation',async()=>{
 const h=harness('vr.js');await h.run();const pending=deferred();h.request(()=>pending.promise);h.get('vrQuestion').value='Explain this lesson';const sending=h.get('vrQuestionForm').onsubmit({preventDefault(){}});
 assert.equal(h.get('vrQuestion').disabled,true);assert.equal(h.get('vrQuestion').value,'Explain this lesson');h.events.pagehide();pending.resolve({id:'late'});await sending;
 assert.equal(h.calls.some(c=>c.url==='/api/ai/ask'),false);assert.equal(h.timers.size,0);
});
test('opening AI from a lesson does not restore an unrelated conversation or its draft',async()=>{
 const h=harness('assistant.js','?lesson_id=22');h.store.set('edu-chat-question:7',JSON.stringify({question:'Old topic',thread_id:'old'}));
 h.request(async url=>url.endsWith('/old')?{lesson_id:11,messages:[{role:'assistant',content:'Old lesson'}]}:url.includes('/lessons/')?{title:'Old lesson'}:[]);h.fetch(async url=>({ok:true,status:200,json:async()=>url.includes('/lessons/')?{title:'Requested lesson'}:{ai:true}}));h.run();await settle();await settle();assert.equal(h.get('question').value,'');assert.equal(h.calls.some(c=>c.url.endsWith('/old')),false);assert.equal(h.get('chatContext').textContent,'Requested lesson');
});
test('changing the selected material creates a fresh AI request after a failed response',async()=>{
 const h=harness('assistant.js');h.run();await settle();h.request(async()=>({id:'thread'}));const bodies=[];h.fetch(async(url,opts)=>{bodies.push(JSON.parse(opts.body));return{ok:false,json:async()=>({error:'Retry'})};});
 h.get('question').value='Explain this';h.get('bookSelect').value='1';h.get('chatForm').onsubmit({preventDefault(){}});await settle();h.get('bookSelect').value='2';h.get('chatForm').onsubmit({preventDefault(){}});await settle();assert.equal(bodies.length,2);assert.notEqual(bodies[0].request_id,bodies[1].request_id);
});

test('choosing a lesson conversation keeps its unsent question in that lesson draft',async()=>{
 const h=harness('assistant.js');h.run();await settle();h.request(async url=>url.includes('/threads/')?{lesson_id:22,messages:[]}:{title:'Chosen lesson'});h.get('question').value='Question for lesson 22';h.get('threadSelect').value='chosen';await h.get('threadSelect').onchange();assert.equal(JSON.parse(h.store.get('edu-chat-question:7:lesson:22')).question,'Question for lesson 22');assert.equal(h.store.has('edu-chat-question:7'),false);
});
