'use strict';
class LabProgress {
  constructor({userId,storage,request,domain,onChange=()=>{},onStatus=()=>{},online=()=>true,setTimer=(callback,ms)=>setTimeout(callback,ms),clearTimer=id=>clearTimeout(id)}) {
    Object.assign(this,{storage,request,domain,onChange,onStatus,online,setTimer,clearTimer});
    this.key='edu-labs-v2:'+userId;this.oldKey='edu-labs:'+userId;this.entries={};this.loaded=false;this.closed=false;this.delay=3000;
    let stored;try{stored=JSON.parse(storage.getItem(this.key)||'null');}catch{}
    let old={},pending=[];if(!stored){try{old=JSON.parse(storage.getItem(this.oldKey)||'{}')||{};pending=JSON.parse(storage.getItem(this.oldKey+':pending')||'[]');}catch{}}
    for(const id of domain.ids){
      const raw=stored?.entries?.[id];const state=domain.normalize(id,raw?.state??old[id]);
      this.entries[id]={state,completed:raw?.completed===true,revision:Number.isSafeInteger(raw?.revision)&&raw.revision>=0?raw.revision:null,dirty:raw?.dirty===true||Array.isArray(pending)&&pending.includes(id),serial:0,conflict:null,blocked:false};
    }
  }
  get(id){return this.entries[id];}
  persist(){try{this.storage.setItem(this.key,JSON.stringify({version:2,entries:this.entries}));this.storageError=false;return true;}catch{this.storageError=true;this.onStatus(null,'Не удалось сохранить на устройстве. Не закрывайте страницу до отправки в профиль.','storage');return false;}}
  change(id,state){const e=this.entries[id];e.state=this.domain.validate(id,state);e.serial++;e.dirty=true;e.blocked=false;this.persist();this.onChange(id,e);this.onStatus(id,this.online()?'Изменения ожидают сохранения':'Нет сети · изменения сохранены на устройстве','pending');this.schedule(650);}
  schedule(ms){this.clearTimer(this.timer);if(!this.closed)this.timer=this.setTimer(()=>this.sync(),ms);}
  async load(){
    if(this.loading)return this.loading;
    this.loading=this.loadProfile();
    try{return await this.loading;}finally{this.loading=null;}
  }
  async loadProfile(){
    if(this.closed)return;
    try{
      const rows=await this.request('/api/labs/progress');if(this.closed)return;if(!Array.isArray(rows))throw Error('Invalid progress');
      for(const id of this.domain.ids){
        const e=this.entries[id],row=rows.find(r=>r.lab===id),revision=Number.isSafeInteger(row?.revision)?row.revision:0;
        e.completed=e.completed||!!row?.completed;
        if(e.dirty){
          if(row&&JSON.stringify(e.state)===JSON.stringify(this.domain.normalize(id,row.state))){e.revision=revision;e.dirty=false;e.conflict=null;}
          else if(e.revision===null&&!row)e.revision=0;
          else if(e.revision!==revision){e.conflict=row||{lab:id,state:this.domain.initial(id),completed:false,revision:0};this.onStatus(id,'Есть изменения на другом устройстве. Выберите, какую версию сохранить.','conflict');}
        }else{e.state=row?this.domain.normalize(id,row.state):e.state;e.revision=revision;e.conflict=null;}
        this.onChange(id,e);
      }
      this.loaded=true;this.persist();await this.sync();
    }catch(error){if(!this.closed){this.onStatus(null,error.status===401?'Сессия завершена. Войдите снова; локальная практика сохранена.':'Не удалось загрузить профиль. Локальная практика доступна.',error.status===401?'blocked':'offline');if(this.online()&&![400,401,403,404].includes(error.status)){this.schedule(this.delay);this.delay=Math.min(this.delay*2,30000);}}}
  }
  async sync(){
    if(this.closed||this.sending)return;
    if(!this.online()){this.onStatus(null,'Нет сети · изменения сохранены на устройстве','offline');return;}
    if(!this.loaded){await this.load();return;}
    this.sending=true;let retry=false;
    try{for(const id of this.domain.ids){
      const e=this.entries[id];if(!e.dirty||e.conflict||e.blocked||this.closed)continue;
      const serial=e.serial,state=JSON.parse(JSON.stringify(e.state));this.controller=new AbortController();
      const controller=this.controller,timeout=this.setTimer(()=>controller.abort(),20000);
      this.onStatus(id,'Сохраняю в профиль…','saving');
      try{
        const response=await this.request('/api/labs/'+id+'/progress',{method:'PUT',signal:this.controller.signal,body:JSON.stringify({state,revision:e.revision})});
        if(this.closed)return;
        if(!Number.isSafeInteger(response.revision))throw Error('Invalid revision');
        e.revision=response.revision;e.completed=e.completed||response.completed;e.dirty=e.serial!==serial;this.delay=3000;
        this.persist();this.onChange(id,e);this.onStatus(id,e.dirty?'Сохраняю последние изменения…':e.completed?'Практика выполнена · сохранено в профиле':'Сохранено в профиле',e.dirty?'pending':'saved');
        retry=retry||e.dirty;
      }catch(error){
        if(this.closed)return;
        if(error.status===409&&error.data?.progress){e.conflict=error.data.progress;this.onStatus(id,'Практика изменена на другом устройстве. Выберите версию.','conflict');}
        else if([400,401,403,404,423].includes(error.status)){e.blocked=true;this.onStatus(id,error.status===401?'Сессия завершена. Войдите снова; локальная практика сохранена.':error.message,'blocked');}
        else{retry=true;this.onStatus(id,'Не удалось связаться с сервером. Изменения сохранены на устройстве.','offline');}
        this.persist();this.onChange(id,e);
      }finally{this.clearTimer(timeout);}
    }}finally{this.sending=false;this.controller=null;if(retry&&!this.closed&&this.online()){this.schedule(this.delay);this.delay=Math.min(this.delay*2,30000);}}
  }
  resolve(id,useLocal){const e=this.entries[id],remote=e.conflict;if(!remote)return;e.revision=Number.isSafeInteger(remote.revision)?remote.revision:0;e.completed=e.completed||!!remote.completed;if(!useLocal){e.state=this.domain.normalize(id,remote.state);e.dirty=false;}e.conflict=null;e.serial++;e.blocked=false;this.persist();this.onChange(id,e);this.onStatus(id,useLocal?'Сохраняю выбранную локальную версию…':'Загружена версия из профиля',useLocal?'pending':'saved');if(useLocal)this.schedule(0);}
  retry(){for(const e of Object.values(this.entries))e.blocked=false;return this.sync();}
  close(){this.closed=true;this.persist();this.clearTimer(this.timer);this.controller?.abort();}
}
if(typeof module!=='undefined')module.exports={LabProgress};
