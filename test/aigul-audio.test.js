'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const audio=require('../public/aigul-audio'),server=require('../utils/voice');
const speech=(length=4800)=>Float32Array.from({length},(_,i)=>Math.sin(i*.12)*.2);
const payload=samples=>({audio:Buffer.from(audio.wav([samples],16000)).toString('base64'),language:'ru'});
test('PCM is converted to bounded 16 kHz mono WAV accepted by the server',()=>{
 const input=audio.wav([speech(4800),speech(4800)],48000),bytes=Buffer.from(input);
 assert.equal(bytes.readUInt32LE(24),16000);assert.equal(bytes.length,6444);assert.equal(bytes.readUInt32LE(40),6400);
 assert.equal(server.audioInput({audio:bytes.toString('base64'),language:'kk'}).language,'kk');
 assert.throws(()=>audio.wav([],16000));assert.throws(()=>audio.wav([speech()],0));assert.throws(()=>audio.wav([speech(16000*22)],16000));
});
test('Malformed, compressed, oversized and inconsistent audio is rejected before contacting AI',()=>{
 for(const body of [null,{}, {audio:12},{audio:'a'.repeat(900004)},{audio:'AA=='}, {audio:'!!!!'}])assert.throws(()=>server.audioInput(body),e=>e.status===400);
 const bytes=Buffer.from(audio.wav([speech()],16000));for(const offset of [0,4,8,12,16,20,22,24,28,32,34,36,40]){const changed=Buffer.from(bytes);changed[offset]^=255;assert.throws(()=>server.audioInput({audio:changed.toString('base64')}),e=>e.status===400);}
 assert.equal(server.audioInput(payload(new Float32Array(4800))).quiet,true);assert.equal(server.audioInput(payload(speech())).quiet,false);
 for(const answer of ['Open grades','{}','{"transcript":45}',JSON.stringify({transcript:'x'.repeat(1201)})])assert.throws(()=>server.transcript(answer));
 assert.equal(server.transcript('```json\n{"transcript":" Айгуль, открой расписание "}\n```'),'Айгуль, открой расписание');
});
function rig(options={}){
 const contexts=[],nodes=[],tracks=[],texts=[],states=[],levels=[];let resolvePermission;
 function stream(){const track=new EventEmitter();track.stops=0;track.stop=()=>{track.stops++;};track.addEventListener=track.on.bind(track);tracks.push(track);return{getTracks:()=>[track],getAudioTracks:()=>[track]};}
 class Node{constructor(){this.port={};this.gain={};nodes.push(this);}connect(){}disconnect(){this.disconnected=true;}}
 class Context{constructor(){this.sampleRate=16000;this.destination={};this.audioWorklet={addModule:async name=>assert.equal(name,'aigul-pcm-worklet.js')};contexts.push(this);}resume(){return Promise.resolve();}close(){this.closed=true;return Promise.resolve();}createMediaStreamSource(){return new Node();}createGain(){return new Node();}}
 const mediaDevices={getUserMedia:options.delayed?()=>new Promise(r=>{resolvePermission=r;}):async()=>stream()};
 const voice=new audio.Voice({mediaDevices,AudioContext:Context,AudioWorkletNode:Node,transcribe:options.transcribe||(async()=>({transcript:'открой расписание'})),onText:text=>texts.push(text),onState:state=>states.push(state),onLevel:level=>levels.push(level),...options});
 return {voice,contexts,nodes,tracks,texts,states,levels,resolve:()=>resolvePermission(stream())};
}
test('Recorder starts after permission, releases hardware before transcription, and accepts one transcript',async()=>{
 const r=rig({transcribe:async wav=>{assert.equal(r.tracks[0].stops,1);assert.equal(r.contexts[0].closed,true);assert.equal(r.voice.state,'processing');assert.equal(server.audioInput({audio:Buffer.from(wav).toString('base64')}).quiet,false);return{transcript:'открой расписание'};}});
 await r.voice.start('ru');assert.deepEqual(r.states,['requesting','listening']);const job=r.voice.current;r.voice.chunk(job,speech());await r.voice.finish();
 assert.deepEqual(r.texts,['открой расписание']);assert.equal(r.voice.current,null);r.voice.chunk(job,speech());assert.equal(r.texts.length,1);assert.ok(r.levels.some(v=>v>0));
});
test('Silence never calls AI; microphone shutdown and late permission are safe',async()=>{
 const r=rig({transcribe:()=>assert.fail('Silence must not be sent')});await r.voice.start();r.voice.chunk(r.voice.current,new Float32Array(4800));await r.voice.finish();assert.equal(r.states.at(-1),'no-speech');assert.equal(r.tracks[0].stops,1);
 const late=rig({delayed:true});const opening=late.voice.start();late.voice.stop();late.resolve();await opening;assert.equal(late.tracks[0].stops,1);assert.equal(late.voice.current,null);assert.equal(late.contexts[0].closed,true);
});
test('Closing during transcription aborts the request and ignores a late result',async()=>{
 let resolve,signal;const r=rig({transcribe:(_audio,_lang,s)=>{signal=s;return new Promise(r=>{resolve=r;});}});
 await r.voice.start();r.voice.chunk(r.voice.current,speech());const pending=r.voice.finish();r.voice.stop();assert.equal(signal.aborted,true);resolve({transcript:'late navigation'});await pending;assert.deepEqual(r.texts,[]);
 await r.voice.start();const second=r.voice.current;assert.ok(second);r.voice.stop();assert.equal(r.tracks[1].stops,1);
});
test('Permission, provider and timeout errors terminate capture with useful state',async()=>{
 for(const [name,state] of [['NotAllowedError','not-allowed'],['NotFoundError','audio-capture'],['NotReadableError','audio-capture']]){const r=rig({mediaDevices:{getUserMedia:async()=>{throw Object.assign(Error('device'),{name});}}});await r.voice.start();assert.equal(r.states.at(-1),state);assert.equal(r.voice.current,null);assert.equal(r.contexts[0].closed,true);}
 const slow=rig({delayed:true,permissionTimeout:5});const pending=slow.voice.start();await new Promise(r=>setTimeout(r,15));assert.equal(slow.states.at(-1),'permission-timeout');slow.resolve();await pending;assert.equal(slow.tracks[0].stops,1);
 const provider=rig({transcribe:async()=>{throw Object.assign(Error('unavailable'),{status:503});}});await provider.voice.start();provider.voice.chunk(provider.voice.current,speech());await provider.voice.finish();assert.equal(provider.states.at(-1),'provider-unavailable');assert.equal(provider.voice.current,null);
});
test('A pause ends recording once; sample bound never exceeds 20 seconds',async()=>{
 let calls=0;const r=rig({transcribe:async()=>{calls++;return{transcript:'command'};}});await r.voice.start();let job=r.voice.current;r.voice.chunk(job,speech());r.voice.chunk(job,new Float32Array(24000));await new Promise(r=>setImmediate(r));assert.equal(calls,1);assert.equal(r.voice.current,null);
 await r.voice.start();job=r.voice.current;r.voice.chunk(job,speech(400000));await new Promise(r=>setImmediate(r));assert.equal(job.samples,320000);assert.equal(calls,2);assert.equal(r.voice.current,null);
});
test('Voice route sends only audio and language, guards concurrency, and stores no files',async()=>{
 let handler,resolveAI,seen;server.installVoice({post:(_path,...args)=>{handler=args.at(-1);}},{requireAuth:(...roles)=>{assert.equal(roles.length,4);return()=>{};},limiter:()=>{},completeAI:(messages,options)=>{seen={messages,options};return new Promise(resolve=>{resolveAI=resolve;});}});
 const response=()=>Object.assign(new EventEmitter(),{code:200,status(n){this.code=n;return this;},json(data){this.body=data;this.writableEnded=true;}}),req={user:{id:8,role:'student'},body:{...payload(speech()),password:'do-not-send',context:'do-not-send'}};
 const first=response(),pending=handler(req,first),duplicate=response();await handler(req,duplicate);assert.equal(duplicate.code,429);assert.equal(seen.options.audio,true);assert.equal(seen.options.json,true);assert.doesNotMatch(JSON.stringify(seen.messages),/do-not-send/);assert.equal(seen.messages[1].content[1].input_audio.format,'wav');
 resolveAI('{"transcript":"открой курсы"}');await pending;assert.equal(first.body.transcript,'открой курсы');assert.equal(first.listenerCount('close'),0);
 const closed=response(),cancelled=handler(req,closed);closed.destroyed=true;closed.emit('close');assert.equal(seen.options.signal.aborted,true);resolveAI('{"transcript":"late"}');await cancelled;assert.equal(closed.body,undefined);
 const quiet=response();await handler({...req,body:payload(new Float32Array(4800))},quiet);assert.equal(quiet.body.transcript,'');
});
