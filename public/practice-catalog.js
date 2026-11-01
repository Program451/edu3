'use strict';
(async()=>{
 const user=EduPractice.user();if(!user)return;const $=id=>document.getElementById(id),e=EduPractice.element;
 if(user.role==='teacher'){$('practiceTeacher').hidden=false;$('practiceTeacherLink').href='teacher.html#playlists';}
 try{
  const rows=await EduPractice.request('/api/practice/templates');for(const subject of new Set(rows.map(r=>r.subject)))$('practiceFilter').add(new Option(subject,subject));
  function render(){const query=$('practiceSearch').value.toLocaleLowerCase().trim(),subject=$('practiceFilter').value;const filtered=rows.filter(r=>(!subject||r.subject===subject)&&[r.title,r.subject,r.goal,...[r.title,r.subject,r.goal].map(text=>eduTranslate(text))].join(' ').toLocaleLowerCase().includes(query));$('practiceCatalogGrid').replaceChildren();
   for(const r of filtered){const card=e('a',undefined,'practice-catalog-card');card.href='practice.html?template='+encodeURIComponent(r.id);card.append(e('span',r.subject.toUpperCase()),e('h3',r.title),e('p',r.goal));const footer=e('footer');footer.append(e('span',r.minutes+' мин'+(r.model?' · 3D / AR':'')),e('span','Начать →'));card.append(footer);$('practiceCatalogGrid').append(card);}
   $('practiceCatalogStatus').textContent=filtered.length?'Цель → исследование → проверка → собственный вывод':'Подходящих практикумов нет. Измените запрос.';
  }
  $('practiceSearch').oninput=render;$('practiceFilter').onchange=render;document.addEventListener('i18n:changed',render);render();
 }catch(error){$('practiceCatalogStatus').textContent=error.message;$('practiceCatalogRetry').hidden=false;$('practiceCatalogRetry').onclick=()=>location.reload();}
 const p=new URLSearchParams(location.search);if(p.has('practice')||p.has('lesson_id')){const back=e('a','← Вернуться к заданию и записать вывод');const id=Number(p.get('lesson_id'));back.href=Number.isSafeInteger(id)&&id>0?'practice.html?lesson_id='+id:'practice.html?template='+encodeURIComponent(p.get('practice')||'queue');$('practiceModelReturn').append(back);$('practiceModelReturn').hidden=false;}
})();
