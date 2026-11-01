'use strict';
// Bounded PCM recording; no browser speech-recognition service is required.
const AigulAudio=(()=>{
  function wav(chunks,rate){
    if(!Number.isFinite(rate)||rate<8000||rate>192000)throw Error('sample-rate');
    const length=chunks.reduce((n,c)=>n+c.length,0);if(!length||length>rate*21)throw Error('audio-length');
    const source=new Float32Array(length);let at=0;for(const chunk of chunks){source.set(chunk,at);at+=chunk.length;}
    const size=Math.floor(length*16000/rate),buffer=new ArrayBuffer(44+size*2),view=new DataView(buffer);
    const word=(offset,text)=>{for(let i=0;i<text.length;i++)view.setUint8(offset+i,text.charCodeAt(i));};
    word(0,'RIFF');view.setUint32(4,36+size*2,true);word(8,'WAVE');word(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,16000,true);view.setUint32(28,32000,true);view.setUint16(32,2,true);view.setUint16(34,16,true);word(36,'data');view.setUint32(40,size*2,true);
    for(let i=0;i<size;i++){const p=i*rate/16000,j=Math.floor(p),fraction=p-j,value=source[j]*(1-fraction)+(source[Math.min(j+1,length-1)]||0)*fraction,sample=Math.max(-1,Math.min(1,Number.isFinite(value)?value:0));view.setInt16(44+i*2,Math.round(sample*(sample<0?32768:32767)),true);}
    return buffer;
  }
  function base64(buffer){let text='';const bytes=new Uint8Array(buffer);for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(text);}
  class Voice{
    constructor({mediaDevices,AudioContext,AudioWorkletNode,transcribe,onText,onState,onLevel=()=>{},permissionTimeout=15000,recordTimeout=20000,requestTimeout=50000}){Object.assign(this,{mediaDevices,AudioContext,AudioWorkletNode,transcribe,onText,onState,onLevel,permissionTimeout,recordTimeout,requestTimeout});this.generation=0;this.state='idle';}
    notify(state){this.state=state;this.onState(state);}
    async start(language='ru'){
      if(this.current)return;const job={generation:++this.generation,chunks:[],samples:0,voiced:0,lastVoice:0,language};this.current=job;
      this.notify('requesting');job.timer=setTimeout(()=>{if(this.current===job){this.stop();this.notify('permission-timeout');}},this.permissionTimeout);
      try{
        job.context=new this.AudioContext({sampleRate:16000});const resumed=job.context.resume();resumed.catch(()=>{});
        const stream=await this.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
        if(this.current!==job){stream.getTracks().forEach(t=>t.stop());return;}job.stream=stream;
        await resumed;if(this.current!==job)return;
        await job.context.audioWorklet.addModule('aigul-pcm-worklet.js');if(this.current!==job)return;
        job.rate=job.context.sampleRate;job.source=job.context.createMediaStreamSource(stream);job.node=new this.AudioWorkletNode(job.context,'edu-aigul-capture');job.gain=job.context.createGain();job.gain.gain.value=0;
        job.node.port.onmessage=event=>this.chunk(job,event.data);
        job.source.connect(job.node);job.node.connect(job.gain);job.gain.connect(job.context.destination);
        for(const track of stream.getAudioTracks())track.addEventListener('ended',()=>{if(this.current===job&&this.state==='listening'){this.stop();this.notify('audio-capture');}},{once:true});
        clearTimeout(job.timer);job.timer=setTimeout(()=>{if(this.current===job)this.finish();},this.recordTimeout);this.notify('listening');
      }catch(error){if(this.current!==job)return;this.stop();this.notify(['NotAllowedError','SecurityError'].includes(error.name)?'not-allowed':['NotFoundError','NotReadableError','OverconstrainedError'].includes(error.name)?'audio-capture':'audio-unavailable');}
    }
    chunk(job,data){
      if(this.current!==job||this.state!=='listening'||!(data instanceof Float32Array))return;
      const remaining=Math.floor(job.rate*20)-job.samples;if(remaining<=0){this.finish();return;}
      const chunk=data.slice(0,remaining);job.chunks.push(chunk);job.samples+=chunk.length;
      let energy=0;for(const sample of chunk)energy+=sample*sample;const rms=Math.sqrt(energy/chunk.length);this.onLevel(Math.min(1,rms*8));
      if(rms>=.008){job.voiced+=chunk.length;job.lastVoice=job.samples;}
      if(job.samples>=job.rate*20||(job.voiced>=job.rate*.2&&job.samples-job.lastVoice>job.rate*1.4))this.finish();
    }
    release(job){
      clearTimeout(job.timer);if(job.node)job.node.port.onmessage=null;
      for(const node of [job.source,job.node,job.gain])try{node?.disconnect();}catch{}
      for(const track of job.stream?.getTracks()||[])try{track.stop();}catch{}
      try{job.context?.close().catch(()=>{});}catch{}this.onLevel(0);
    }
    async finish(){
      const job=this.current;if(!job||this.state!=='listening')return;
      // Mark processing before stopping tracks so their ended events cannot cancel the upload.
      this.notify('processing');this.release(job);
      if(job.voiced<job.rate*.12){this.current=null;job.chunks=[];this.notify('no-speech');return;}
      job.controller=new AbortController();job.timer=setTimeout(()=>job.controller.abort(),this.requestTimeout);
      try{const audio=wav(job.chunks,job.rate);job.chunks=[];const result=await this.transcribe(audio,job.language,job.controller.signal);if(this.current!==job)return;
        clearTimeout(job.timer);this.current=null;this.notify('idle');const text=result?.transcript?.trim();if(text)this.onText(text);else this.notify('no-speech');
      }catch(error){if(this.current!==job)return;clearTimeout(job.timer);this.current=null;job.chunks=[];this.notify(error.status===401?'session-expired':error.status===429?'rate-limit':error.status===503?'provider-unavailable':error.name==='AbortError'?'request-timeout':'transcription-error');}
    }
    stop(){const job=this.current;this.current=null;this.generation++;if(job){job.controller?.abort();job.chunks=[];this.release(job);this.notify('idle');}}
  }
  return{wav,base64,Voice};
})();
if(typeof module!=='undefined')module.exports=AigulAudio;
