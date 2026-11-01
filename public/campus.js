'use strict';
// Shared shell behavior. Course-specific workflows remain in the role pages.
document.addEventListener('DOMContentLoaded', () => {
  const header = document.querySelector('.main-header');
  const body = document.querySelector('.page-body');
  if (!header || !body) return;
  body.id = 'main-workspace'; body.setAttribute('role','main'); body.tabIndex = -1;
  const skip = document.createElement('a'); skip.className='skip-link'; skip.href='#main-workspace'; skip.textContent='Перейти к содержимому'; document.body.prepend(skip);
  const controls = document.querySelector('.app-controls'); if (controls) header.append(controls);
  const date = document.createElement('span'); date.className='header-date'; date.textContent=eduFormatDate(new Date(),{day:'numeric',month:'long'}); header.prepend(date);document.addEventListener('i18n:changed',()=>date.textContent=eduFormatDate(new Date(),{day:'numeric',month:'long'}));
  document.querySelector('.hamburger')?.setAttribute('aria-label','Открыть меню');
  document.querySelector('.sidebar-nav')?.setAttribute('aria-label','Основная навигация');
  document.querySelectorAll('input[placeholder*="Поиск"],input[type="search"]').forEach(e=>{e.type='search';e.autocomplete='off';});
  const profile = eduReadUser() || {};
  if (['student','teacher'].includes(profile.role)) {
    const ai = document.createElement('a'); ai.className='nav-item'; ai.href='ar-assistant.html'; ai.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z"/></svg><span>Помощница Айгуль</span>';
    document.querySelector('.nav-divider')?.before(ai);
    const section=document.querySelector('#section-playlists');
    if(section){
      const intro=document.createElement('div'); intro.className='campus-intro';
      const text=document.createElement('div');
      const eyebrow=document.createElement('div');eyebrow.className='campus-eyebrow';eyebrow.textContent=profile.role==='student'?'Ваше пространство обучения':'Пространство преподавателя';
      const title=document.createElement('h2');title.textContent=profile.role==='student'?'Следующий шаг — новые знания':'Знания начинаются с хорошего урока';
      const desc=document.createElement('p');desc.textContent=profile.role==='student'?'Уроки, практика и обратная связь — всё для вашего следующего шага.':'Собирайте материалы, следите за прогрессом и помогайте студентам двигаться дальше.';
      text.append(eyebrow,title,desc);intro.append(text);
      const link=document.createElement('a');link.className='btn';link.href='ar-assistant.html';link.textContent='Спросить Айгуль ↗';intro.append(link);section.prepend(intro);
      const list=document.getElementById('playlistsList');
      if(list){const toolbar=document.createElement('form');toolbar.className='course-toolbar';toolbar.autocomplete='off';toolbar.onsubmit=e=>e.preventDefault(); const search=document.createElement('input');search.type='search';search.name='course-search';search.autocomplete='off';search.placeholder='Найти курс по названию';search.setAttribute('aria-label','Поиск учебных курсов');const count=document.createElement('small');
        toolbar.append(search,count);list.before(toolbar);
        const filter=()=>{const cards=[...list.children].filter(e=>e.classList.contains('playlist-card')||e.classList.contains('card'));let shown=0;for(const card of cards){const match=card.textContent.toLocaleLowerCase().includes(search.value.toLocaleLowerCase());card.hidden=!match;if(match)shown++}count.textContent=search.value?`${eduTranslate('Найдено')}: ${shown}`:cards.length?`${eduTranslate('Курсов')}: ${cards.length}`:'';};search.addEventListener('input',filter);document.addEventListener('i18n:changed',filter);new MutationObserver(filter).observe(list,{childList:true});filter();
      }
    }
  }
  // Deep links survive page reloads and browser Back/Forward.
  if(typeof window.showSection==='function'){
    const original=window.showSection;
    const fallback=document.querySelector('.nav-item.active[id^="nav-"]')?.id.slice(4) || 'playlists';
    let current=location.hash.slice(1);
    if(!document.getElementById('section-'+current))current=fallback;
    const mark=name=>document.querySelectorAll('.nav-item[id^="nav-"]').forEach(e=>e.setAttribute('aria-current',e.id==='nav-'+name?'page':'false'));
    window.showSection=function(name,...args){
      if(!document.getElementById('section-'+name))return;
      const result=original(name,...args);
      if(location.hash!=='#'+name)history.pushState(null,'','#'+name);
      current=name;mark(name);document.dispatchEvent(new CustomEvent('edu:section',{detail:{name}}));return result;
    };
    original(current);mark(current);history.replaceState(null,'','#'+current);
    const restore=()=>{const name=location.hash.slice(1)||fallback;if(name!==current&&document.getElementById('section-'+name)){original(name);current=name;mark(name);document.dispatchEvent(new CustomEvent('edu:section',{detail:{name}}));}};
    window.addEventListener('popstate',restore);window.addEventListener('hashchange',restore);
  }
  // Keyboard activation for the legacy course/lesson rows.
  const enhance=()=>{document.querySelectorAll('.playlist-header,.lesson-row').forEach(e=>{e.tabIndex=0;e.setAttribute('role','button');if(!e.dataset.keyboard){e.dataset.keyboard='1';e.addEventListener('keydown',ev=>{if(ev.target===e&&(ev.key==='Enter'||ev.key===' ')){ev.preventDefault();e.click();}});}});};
  new MutationObserver(enhance).observe(body,{childList:true,subtree:true});enhance();
  const sidebar=document.querySelector('.sidebar');if(sidebar){const media=matchMedia('(max-width: 768px)'),update=()=>{sidebar.inert=media.matches&&!sidebar.classList.contains('open');};new MutationObserver(update).observe(sidebar,{attributes:true,attributeFilter:['class']});media.addEventListener('change',update);update();}
  eduEnhanceFormsAndDialogs();
  fetch('/api/me',{headers:{Authorization:'Bearer '+sessionStorage.getItem('token')}}).then(r=>{if(r.status===401){sessionStorage.clear();location.replace('index.html');}}).catch(()=>{});
});
function eduEnhanceFormsAndDialogs(){
  const visible=e=>e.getClientRects().length>0&&!e.closest('.hidden,[hidden]');
  const focusable=root=>[...root.querySelectorAll('button,input,select,textarea,a[href],[tabindex="0"]')].filter(e=>!e.disabled&&visible(e));
  let top=null,previous=null;
  const refresh=()=>{
    document.querySelectorAll('.form-group').forEach(group=>{
      const label=group.querySelector('label'),field=group.querySelector('input[id],select[id],textarea[id]');
      if(label&&field&&!label.htmlFor)label.htmlFor=field.id;
    });
    const overlays=[...document.querySelectorAll('.modal-overlay,.quiz-screen')].filter(visible);
    overlays.sort((a,b)=>Number(getComputedStyle(a).zIndex)-Number(getComputedStyle(b).zIndex));
    const next=overlays.at(-1)||null;
    for(const overlay of overlays){
      overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');
      const heading=overlay.querySelector('.modal-title');
      if(heading){if(!heading.id)heading.id=overlay.id+'-title';overlay.setAttribute('aria-labelledby',heading.id);}
      overlay.querySelectorAll('.modal-header .btn-icon').forEach(b=>{if(!b.getAttribute('aria-label'))b.setAttribute('aria-label','Закрыть окно');});
    }
    if(next!==top){
      if(next){if(!top)previous=document.activeElement;top=next;if(!next.contains(document.activeElement))focusable(next)[0]?.focus({preventScroll:true});}
      else{top=null;if(previous?.isConnected&&visible(previous))previous.focus({preventScroll:true});previous=null;}
    }
    const toggle=document.querySelector('.hamburger'),sidebar=document.getElementById('sidebar');
    if(toggle&&sidebar){toggle.setAttribute('aria-expanded',String(sidebar.classList.contains('open')));toggle.setAttribute('aria-controls','sidebar');}
  };
  new MutationObserver(refresh).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden']});refresh();
  document.addEventListener('keydown',e=>{
    if(!top)return;
    if(e.key==='Escape'){
      if(document.querySelector('.aigul-companion:not([hidden]) .aigul-panel:not([hidden])'))return;
      e.preventDefault();e.stopImmediatePropagation();
      if(top.id==='quizScreen')window.exitQuiz?.();else top.click();
    }else if(e.key==='Tab'){
      const fields=focusable(top),first=fields[0],last=fields.at(-1);
      if(!first){e.preventDefault();return;}
      if(e.shiftKey&&(document.activeElement===first||!top.contains(document.activeElement))){e.preventDefault();last.focus();}
      else if(!e.shiftKey&&(document.activeElement===last||!top.contains(document.activeElement))){e.preventDefault();first.focus();}
    }
  },true);
}
async function eduLogout(){try{await fetch('/api/logout',{method:'POST',headers:{Authorization:'Bearer '+sessionStorage.getItem('token')}});}catch{}sessionStorage.clear();location.replace('index.html');}
let eduIcePromise;
function getRtcConfig(){return eduIcePromise ||= fetch('/api/rtc-config',{signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+sessionStorage.getItem('token')}}).then(async r=>{if(!r.ok)throw new Error('Не удалось получить настройки звонка');return r.json();}).catch(e=>{eduIcePromise=null;throw e;});}

// ICE may arrive before SDP; retain it until the remote description is ready.
const eduIceQueues=new WeakMap();
async function eduAddIce(pc,candidate){
  if(pc.remoteDescription)return pc.addIceCandidate(candidate);
  const pending=eduIceQueues.get(pc)||[];if(pending.length<128)pending.push(candidate);eduIceQueues.set(pc,pending);
}
async function eduFlushIce(pc){
  const pending=eduIceQueues.get(pc)||[];eduIceQueues.delete(pc);
  for(const candidate of pending)try{await pc.addIceCandidate(candidate);}catch(e){console.warn('ICE:',e.message);}
}
