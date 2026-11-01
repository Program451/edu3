'use strict';
window.EduPractice={
 async request(path,options={}){const controller=new AbortController(),parent=options.signal;let timedOut=false;const abort=()=>controller.abort();if(parent?.aborted)abort();else parent?.addEventListener('abort',abort,{once:true});const timer=setTimeout(()=>{timedOut=true;controller.abort();},25000);try{return await eduRequest(path,{...options,signal:controller.signal});}catch(error){if(timedOut)throw Error('Сервер не ответил вовремя. Данные остаются в форме; повторите отправку.');throw error;}finally{clearTimeout(timer);parent?.removeEventListener('abort',abort);}},
 element(tag,text,className){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(className)e.className=className;return e;},
 content(tag,text){const element=document.createElement(tag);element.textContent=text;element.setAttribute('data-user-content','');return element;},
 user(){const user=eduReadUser();if(!sessionStorage.getItem('token')||!['student','teacher'].includes(user?.role)){location.replace('index.html');return null;}return user;},
 source(){const p=new URLSearchParams(location.search),id=Number(p.get('lesson_id'));return Number.isSafeInteger(id)&&id>0?{lesson_id:id}:{template_id:p.get('template')||'queue'};},
 query(s){return s.lesson_id?'lesson_id='+s.lesson_id:'template_id='+encodeURIComponent(s.template_id);},
 date(s){return eduFormatDate(s.includes('T')?s:s.replace(' ','T')+'Z',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});},
 status(el,message,error=false){el.textContent=message;el.classList.toggle('error',error);},
 report(root,report){const e=this.element,c=this.content;root.replaceChildren();root.dataset.attemptId=String(report.id||'');root.append(e('span',report.saved?'РЕЗУЛЬТАТ СОХРАНЁН':'ПРОВЕРКА ПРИМЕРА','practice-eyebrow'),c('h2',report.title),e('div',report.score+' / '+report.total,'practice-result-score'),e('p',report.score===report.total?'Все ответы верны. Сравните свой вывод с объяснениями.':'Разберите объяснения и попробуйте ещё раз.','practice-note'));
  const answer=(label,value)=>{const line=e('p');line.append(e('span',label+' '),c('span',value));return line;};
  report.items.forEach(item=>{const box=e('div',undefined,'practice-result-item'+(item.correct?' correct':''));box.append(c('strong',(item.correct?'✓ ':'↻ ')+item.prompt),answer('Ваш ответ:',item.selected));if(!item.correct)box.append(answer('Правильный ответ:',item.correctAnswer));box.append(c('p',item.explanation));root.append(box);});
  root.append(e('h3','Ваш вывод'),c('p',report.conclusion),e('p','Свободный вывод сохраняется для обсуждения с преподавателем. Автоматическая проверка относится только к вопросам с вариантами; оценка в журнал не выставляется.','practice-note'));root.hidden=false;
 }
};
