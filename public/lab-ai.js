'use strict';
class LabTutor {
  constructor({getState,request,video}){
    Object.assign(this,{getState,request,video});this.$=id=>document.getElementById(id);this.threads=new Map();this.messages=new Map();this.pending=new Map();this.version=0;this.cameraLive=false;
    this.$('labAIForm').onsubmit=e=>{e.preventDefault();this.send();};
    this.$('labCancelAI').onclick=()=>{this.cancel();this.status('Ожидание остановлено. Ответ может сохраниться в истории Айгуль.');};
    this.$('labCapture').onclick=()=>{try{this.attach(EduVision.capture(video));}catch(e){this.status(e.message);}};
    this.$('labUpload').onclick=()=>this.$('labImageFile').click();
    this.$('labImageFile').onchange=async()=>{const file=this.$('labImageFile').files[0],version=++this.version;if(!file)return;try{const image=await EduVision.fromFile(file);if(!this.closed&&!this.controller&&this.version===version)this.attach(image);}catch(e){if(this.version===version)this.status(e.message);}};
    this.$('labRemoveImage').onclick=()=>this.clearImage();
    document.querySelectorAll('[data-ai-question]').forEach(button=>button.onclick=()=>{if(this.controller)return;this.$('labAIQuestion').value=eduTranslate(button.dataset.aiQuestion);this.send();});
  }
  status(text){this.$('labAIStatus').textContent=text;}
  setCamera(live){this.cameraLive=live;this.$('labCapture').disabled=!live||!!this.controller;}
  busy(value){for(const id of ['labAsk','labUpload','labRemoveImage','labAIQuestion'])this.$(id).disabled=value;this.$('labCapture').disabled=value||!this.cameraLive;this.$('labCancelAI').hidden=!value;this.$('labAIAnswers').setAttribute('aria-busy',String(value));}
  clearImage(){this.image=null;this.version++;this.$('labImageAttachment').hidden=true;this.$('labImagePreview').removeAttribute('src');this.$('labImageFile').value='';}
  attach(image){this.image=image;this.version++;this.$('labImagePreview').src=image;this.$('labImageAttachment').hidden=false;this.status('Снимок выбран. Он отправится в Gemini вместе с вопросом по кнопке «Спросить».');}
  select(id){this.cancel();this.clearImage();this.lab=id;this.$('labAIQuestion').value='';this.render();this.status('Текущие параметры эксперимента будут приложены к вопросу.');}
  render(){const root=this.$('labAIAnswers');root.replaceChildren();for(const message of this.messages.get(this.lab)||[])this.draw(message);if(!root.childElementCount)this.draw({role:'assistant',text:eduTranslate('Попробуйте изменить модель. Я помогу понять, что получилось, и подскажу следующий шаг.')});}
  draw({role,text,sources=[]}){const root=this.$('labAIAnswers'),article=document.createElement('article');article.className='lab-ai-answer '+role;const label=document.createElement('strong');label.textContent=role==='user'?'Вы':'Айгуль';const body=document.createElement('div');if(role==='assistant')EduAIText.render(body,text);else{body.textContent=text;body.setAttribute('data-user-content','');}article.append(label,body);for(const source of sources){if(!/^\/uploads\/[\w.-]+(?:#page=\d+)?$/.test(source.url))continue;const link=document.createElement('a');link.href=source.url;link.target='_blank';link.rel='noopener';link.textContent='['+source.id+'] '+source.title;article.append(link);}root.append(article);root.scrollTop=root.scrollHeight;}
  add(message){const history=this.messages.get(this.lab)||[];history.push(message);if(history.length>30)history.splice(0,history.length-30);this.messages.set(this.lab,history);this.draw(message);}
  async send(){
    if(this.controller||this.closed)return;
    const question=this.$('labAIQuestion').value.trim()||(this.image?eduTranslate('Помоги связать снимок с моим учебным экспериментом.'):'');if(!question)return;
    const lab=this.lab,state=LabDomain.validate(lab,this.getState()),image=this.image;
    const identity=JSON.stringify({question,state,image});const previous=this.pending.get(lab),requestId=previous?.identity===identity?previous.requestId:crypto.randomUUID();
    this.pending.set(lab,{identity,requestId});
    const controller=new AbortController();this.controller=controller;this.busy(true);this.status('Айгуль изучает параметры эксперимента…');
    const userText=question+(image?'\n[Со снимком]':''),last=this.messages.get(lab)?.at(-1);if(last?.role!=='user'||last.text!==userText)this.add({role:'user',text:userText});
    const timer=setTimeout(()=>controller.abort(),55000);
    try{
      let threadId=this.threads.get(lab);
      if(!threadId){const thread=await this.request('/api/ai/threads',{method:'POST',signal:controller.signal,body:JSON.stringify({title:'Лаборатория: '+LabDomain.titles[lab]})});if(this.controller!==controller||this.closed)return;threadId=thread.id;this.threads.set(lab,threadId);}
      const data=await this.request('/api/ai/ask',{method:'POST',signal:controller.signal,body:JSON.stringify({question,thread_id:threadId,request_id:requestId,lab_context:{lab,state},image:image||undefined})});
      if(this.controller!==controller||this.closed)return;
      if(typeof data.answer!=='string'||!data.answer.trim())throw Error('ИИ вернул пустой ответ. Повторите вопрос.');
      this.add({role:'assistant',text:data.answer,sources:data.sources||[]});this.$('labAIQuestion').value='';this.clearImage();this.pending.delete(lab);this.status('Ответ относится к параметрам на момент отправки. ИИ не выставляет оценку.');
    }catch(error){if(this.controller===controller&&!this.closed)this.status(error.name==='AbortError'?'Ответ задерживается. Вопрос сохранён в поле ввода; можно повторить.':error.message);}
    finally{clearTimeout(timer);if(this.controller===controller){this.controller=null;this.busy(false);}}
  }
  cancel(){const controller=this.controller;this.controller=null;controller?.abort();this.busy(false);}
  close(){this.closed=true;this.cancel();this.clearImage();this.pending.clear();}
}
