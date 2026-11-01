'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../utils/ai.js'),'utf8');
function client(fetch,key='test-key',env={}){
 const scope=vm.createContext({module:{exports:{}},require:()=>({GEMINI_API_KEY:key}),fetch,AbortSignal,process:{env}});
 vm.runInContext(source,scope);return scope.module.exports.complete;
}
test('Gemini sends chat history to Google with a server-side key and returns text',async()=>{
 let request;
 const complete=client(async(url,options)=>{request={url,options};return {ok:true,json:async()=>({choices:[{message:{content:' Ответ Айгуль '}}]})};});
 assert.equal(await complete([{role:'system',content:'Tutor'},{role:'user',content:'Question'}],{max_tokens:800,temperature:0.2}),'Ответ Айгуль');
 assert.equal(request.url,'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
 assert.equal(request.options.headers.Authorization,'Bearer test-key');assert.ok(request.options.signal);
 const body=JSON.parse(request.options.body);assert.equal(body.model,'gemini-3.5-flash-lite');assert.equal(body.max_tokens,800);assert.equal(body.messages[1].content,'Question');assert.equal(body.reasoning_effort,'low');assert.equal(body.temperature,0.2);
});

test('vision uses the configured image model and leaves image content intact',async()=>{
 let body;
 const complete=client(async(_url,options)=>{body=JSON.parse(options.body);return{ok:true,json:async()=>({choices:[{message:{content:'Image answer'},finish_reason:'length'}]})};},'test-key',{GEMINI_MODEL:'text-model',GEMINI_VISION_MODEL:'vision-model'});
 const parts=[{type:'text',text:'Explain'},{type:'image_url',image_url:{url:'data:image/png;base64,test'}}];
 assert.match(await complete([{role:'user',content:parts}],{vision:true}),/ограничения длины/);
 assert.equal(body.model,'vision-model');assert.deepEqual(body.messages[0].content,parts);
 await complete([{role:'user',content:'Hello'}]);assert.equal(body.model,'text-model');
});
test('Gemini failures, quota and timeouts are safe and do not expose provider bodies or keys',async()=>{
 for(const status of [400,401,403,429,503]){
   const complete=client(async()=>({ok:false,status,json:async()=>{throw new Error('must not expose raw provider body');}}));
   await assert.rejects(()=>complete([]),e=>e.status===503&&!e.message.includes('test-key'));
 }
 await assert.rejects(()=>client(async()=>{throw Object.assign(new Error('secret'),{name:'TimeoutError'});})([]),/слишком много времени/);
 await assert.rejects(()=>client(async()=>({ok:true,json:async()=>({choices:[]})}))([]),/не вернул ответ/);
 await assert.rejects(()=>client(async()=>{throw new Error('must not call provider');},'')([]),/не настроен/);
});
test('Audio transcription forwards WAV, uses an optional audio model and honors cancellation',async()=>{
 let request;const complete=client(async(_url,options)=>{request=options;return{ok:true,json:async()=>({choices:[{message:{content:'{"transcript":"hello"}'}}]})};},'test-key',{GEMINI_MODEL:'main',GEMINI_AUDIO_MODEL:'audio-model'});
 const controller=new AbortController(),parts=[{type:'input_audio',input_audio:{data:'test-wav',format:'wav'}}];await complete([{role:'user',content:parts}],{audio:true,json:true,signal:controller.signal});const body=JSON.parse(request.body);assert.equal(body.model,'audio-model');assert.deepEqual(body.response_format,{type:'json_object'});assert.deepEqual(body.messages[0].content,parts);controller.abort();assert.equal(request.signal.aborted,true);
});
