'use strict';
window.EduProgress=(()=>{
 const uid=()=>{try{return JSON.parse(sessionStorage.getItem('user')).id;}catch{return 0;}};
 const key=owner=>`edu-video-progress:${owner}`,memory=new Map(),active=new Map(),unavailable=new Set();
 const valid=data=>data&&typeof data==='object'&&Number.isFinite(data.watched_seconds)&&data.watched_seconds>=0&&Number.isFinite(data.duration_seconds)&&data.duration_seconds>0;
 function read(owner=uid()){
  if(unavailable.has(owner))return memory.get(owner)||{};
  try{
   const raw=JSON.parse(localStorage.getItem(key(owner))||'{}'),queue={};
   if(raw&&typeof raw==='object'&&!Array.isArray(raw))for(const [id,data] of Object.entries(raw))if(/^\d+$/.test(id)&&Number(id)>0&&valid(data))queue[id]={watched_seconds:Math.min(data.watched_seconds,data.duration_seconds),duration_seconds:data.duration_seconds};
   memory.set(owner,queue);return queue;
  }catch{return memory.get(owner)||{};}
 }
 function store(owner,queue){memory.set(owner,queue);try{localStorage.setItem(key(owner),JSON.stringify(queue));unavailable.delete(owner);return true;}catch{unavailable.add(owner);return false;}}
 async function flush(id,data,owner,token){
  if(!Number.isSafeInteger(Number(id))||Number(id)<1||!valid(data))throw Object.assign(Error('Некорректный прогресс видео'),{status:400,localSaved:false});
  const queue=read(owner),old=queue[id],duration=data.duration_seconds;
  queue[id]={watched_seconds:Math.min(duration,Math.max(old?.duration_seconds===duration?old.watched_seconds:0,data.watched_seconds)),duration_seconds:duration};
  const localSaved=store(owner,queue),activeKey=owner+':'+id;
  if(active.has(activeKey))return active.get(activeKey).catch(()=>{}).then(()=>flush(id,data,owner,token));
  const snapshot={...queue[id]},pending=(async()=>{
   try{
    const r=await fetch(`/api/lessons/${id}/progress`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},signal:AbortSignal.timeout(12000),body:JSON.stringify(snapshot)});
    let result;try{result=await r.json();}catch{throw Error('Сервер временно недоступен');}
    const current=read(owner);
    if((r.ok&&current[id]?.duration_seconds===duration&&current[id]?.watched_seconds<=snapshot.watched_seconds)||[403,404,423].includes(r.status)){delete current[id];store(owner,current);}
    if(!r.ok)throw Object.assign(Error(result?.error||'Не удалось сохранить прогресс'),{status:r.status});
    if(owner===uid())document.dispatchEvent(new CustomEvent('edu:progress',{detail:{id:Number(id),...result}}));return result;
   }catch(error){error.localSaved=localSaved;throw error;}
  })();
  active.set(activeKey,pending);try{return await pending;}finally{active.delete(activeKey);}
 }
 const send=(id,data)=>flush(id,data,uid(),sessionStorage.getItem('token'));
 async function retry(){for(const [id,data] of Object.entries(read()))try{await send(id,data);}catch{}}
 addEventListener('online',retry);addEventListener('pageshow',retry);return{send,local:id=>read()[id]};
})();
