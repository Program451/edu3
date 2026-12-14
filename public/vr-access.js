'use strict';
// Feature detection, not a list of brands. No session starts without a user action.
class VRAccess {
 constructor({xr,secure=true,ready=()=>true,enter,session=()=>null,onChange=()=>{},timeout=6000}){Object.assign(this,{xr,secure,ready,enter,session,onChange,timeout});this.state='checking';this.generation=0;this.closed=false;this.pending=false;}
 update(state,error){if(this.closed)return;this.state=state;this.error=error;this.onChange(this);}
 async check(){
  if(this.closed||this.pending||this.activeSession)return;const generation=++this.generation;this.update('checking');
  if(!this.secure){this.update('insecure');return;}if(!this.xr?.isSessionSupported){this.update('browser');return;}
  let timer;try{const supported=await Promise.race([this.xr.isSessionSupported('immersive-vr'),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),this.timeout);})]);if(generation===this.generation)this.update(supported?'ready':'unavailable');}
  catch(error){if(generation===this.generation)this.update(error.name==='SecurityError'?'blocked':'unknown');}finally{clearTimeout(timer);}
 }
 async start(){
  if(this.closed||this.pending||this.state!=='ready'||!this.ready())return false;
  const generation=++this.generation;this.pending=true;this.update('connecting');
  try{
   // Keep enter() in the original click task so browsers retain user activation.
   await this.enter();const session=this.session();
   if(this.closed||generation!==this.generation){await session?.end().catch(()=>{});return false;}
   if(!session)throw Object.assign(Error('No immersive session'),{name:'NotSupportedError'});
   this.activeSession=session;
   session.addEventListener('end',()=>{if(this.activeSession!==session)return;this.activeSession=null;if(!this.closed){this.update('ready');this.check();}},{once:true});this.update('active');return true;
  }catch(error){if(!this.closed&&generation===this.generation)this.update('failed',error.name);return false;}
  finally{this.pending=false;if(!this.closed)this.onChange(this);}
 }
 close(){this.closed=true;this.generation++;}
}
function vrShareURL(current,configured){
 try{
  const here=new URL(current),base=new URL(configured||here.origin);
  const host=base.hostname.toLowerCase();if(base.protocol!=='https:'||base.username||base.password||host==='localhost'||host.endsWith('.localhost')||/^127\./.test(host)||['[::1]','0.0.0.0'].includes(host))return null;
  if(!['/vr.html','/vr-classroom.html','/ar-pc.html','/labs.html'].includes(here.pathname))return null;
  const target=new URL(here.pathname,base.origin);
  for(const key of ['lesson_id','lab','practice','file'])if(here.searchParams.has(key))target.searchParams.set(key,here.searchParams.get(key));
  if(here.hash==='#experiment')target.hash=here.hash;
  const login=new URL('/index.html',base.origin);login.searchParams.set('next',target.pathname+target.search+target.hash);return login.href;
 }catch{return null;}
}
if(typeof module!=='undefined')module.exports={VRAccess,vrShareURL};
