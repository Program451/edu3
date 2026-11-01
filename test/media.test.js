'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'../public',name),'utf8');
function callHarness() {
 const sockets=[];
 class Socket {
  constructor(){this.sent=[];this.closed=false;sockets.push(this);}
  send(data){this.sent.push(JSON.parse(data));}
  close(){this.closed=true;}
  receive(data){this.onmessage?.({data:JSON.stringify(data)});}
 }
 const scope=vm.createContext({WebSocket:Socket,DOMException,setTimeout,clearTimeout});
 vm.runInContext(read('call-connection.js'),scope);
 return {scope,sockets};
}
const turn=()=>new Promise(resolve=>setImmediate(resolve));
test('call admission rejects early close, malformed replies and a stalled server',async()=>{
 for(const mode of ['close','json','timeout','room-denied']){
  const {scope,sockets}=callHarness();
  const pending=scope.eduOpenCall({url:'ws://test',token:'test',message:{type:'join-room',room_id:1},onMessage:()=>{},timeoutMs:20});
  const rejected=assert.rejects(pending);
  const ws=sockets[0];
  if(mode==='close')ws.onclose();
  if(mode==='json')ws.onmessage({data:'invalid JSON'});
  if(mode==='room-denied'){ws.receive({type:'auth-ok'});ws.receive({type:'error',error:'Звонок завершён'});}
  await rejected;assert.equal(ws.closed,true);
 }
});
test('call waits for room admission, serializes events and cancels without a false disconnect',async()=>{
 const {scope,sockets}=callHarness(),events=[],controller=new AbortController();let disconnected=0,admitted=false;
 const pending=scope.eduOpenCall({url:'ws://test',token:'test',message:{type:'join-room',room_id:1},signal:controller.signal,onClose:()=>disconnected++,onMessage:async m=>{await turn();events.push(m.type);}}).then(ws=>{admitted=true;return ws;});
 const ws=sockets[0];ws.onopen();assert.equal(ws.sent[0].type,'auth');
 ws.receive({type:'auth-ok'});await turn();assert.equal(admitted,false);assert.equal(ws.sent[1].type,'join-room');
 ws.receive({type:'room-state'});ws.receive({type:'offer'});await pending;await turn();await turn();
 assert.deepEqual(events,['room-state','offer']);controller.abort();assert.equal(ws.closed,true);assert.equal(disconnected,0);
});
test('call media releases late camera grants after cancellation or timeout',async()=>{
 for(const mode of ['abort','timeout']){
  const {scope}=callHarness(),controller=new AbortController();let grant,stopped=0;
  const media={getUserMedia:()=>new Promise(resolve=>{grant=resolve;})};
  const pending=scope.eduCallMedia(controller.signal,media,15),rejected=assert.rejects(pending);
  if(mode==='abort')controller.abort();await rejected;
  grant({getTracks:()=>[{stop:()=>stopped++}]});await turn();assert.equal(stopped,1);
 }
});
test('ICE arriving before SDP is retained in order and flushed once',async()=>{
 const scope=vm.createContext({console}),script=read('campus.js');vm.runInContext(script.slice(script.indexOf('const eduIceQueues')),scope);
 const received=[],pc={remoteDescription:null,addIceCandidate:async c=>received.push(c)};
 await scope.eduAddIce(pc,{candidate:'first'});await scope.eduAddIce(pc,{candidate:'second'});assert.equal(received.length,0);
 pc.remoteDescription={type:'offer'};await scope.eduFlushIce(pc);await scope.eduFlushIce(pc);await scope.eduAddIce(pc,{candidate:'third'});
 assert.deepEqual(received.map(c=>c.candidate),['first','second','third']);
});
test('teacher-only screen is never relayed; stop cancels forwarding and late tracks',()=>{
 const script=read('teacher.html'),start=script.indexOf('function callOnRemoteScreenShareStarted('),end=script.indexOf('function endVideoCall()',start);
 const added=[],removed=[],peers=new Map();const source={fullName:'Demo',screenRelaySenders:new Map(),cameraStream:{id:'camera'}};
 peers.set(1,source);peers.set(2,{pc:{addTrack:(t,s)=>{const sender={t,s};added.push(sender);return sender;},removeTrack:s=>removed.push(s)}});
 const scope=vm.createContext({callPeers:peers,showToast:()=>{},renderCallTile:()=>{}});vm.runInContext(script.slice(start,end),scope);
 const screen={getVideoTracks:()=>[{readyState:'live'}]};
 scope.callOnRemoteScreenShareStarted(1,'teacher-only');source.screenStream=screen;scope.callRelayScreen(1);assert.equal(added.length,0);
 scope.callOnRemoteScreenShareStarted(1,'all');source.screenStream=screen;scope.callRelayScreen(1);scope.callRelayScreen(1);assert.equal(added.length,1);
 scope.callOnRemoteScreenShareStopped(1);assert.equal(removed.length,1);assert.equal(source.pendingScreenRelay,false);
 source.screenStream=screen;scope.callRelayScreen(1);assert.equal(added.length,1);
});
test('teacher keeps student microphone playing when the video tile switches to a screen',()=>{
 const script=read('teacher.html'),start=script.indexOf('function renderCallTile('),end=script.indexOf('function toggleStudentSelect(',start);
 const elements=new Map(),element=()=>({style:{},classList:{toggle(){}},querySelector:()=>null});
 for(const id of ['callTile-1','callTileAudio-1','callTileVideo-1','callTileAvatar-1','callTileMic-1','callTileCam-1'])elements.set(id,element());
 const microphone={id:'microphone'},camera={id:'camera'},screen={id:'screen'},peers=new Map([[1,{fullName:'Demo',audioStream:microphone}]]);
 const scope=vm.createContext({callPeers:peers,document:{getElementById:id=>elements.get(id)}});vm.runInContext(script.slice(start,end),scope);
 scope.renderCallTile(1,camera);scope.renderCallTile(1,screen);
 assert.equal(elements.get('callTileVideo-1').srcObject,screen);assert.equal(elements.get('callTileAudio-1').srcObject,microphone);
});
