'use strict';
// Translate interface copy locally. Author content and form values are never rewritten.
(() => {
 const originals=new WeakMap(),attributes=new WeakMap();
 const normalize=value=>String(value).replace(/\s+/g,' ').trim();
 const protectedContent='script,style,textarea,pre,code,[data-user-content],[translate="no"],[contenteditable],.chat-message,.ai-rich-text,.card-title,.lesson-title,.playlist-title,.sidebar-user-name';
 const patterns=(window.EDU_LOCALE?.patterns||[]).map(entry=>{
  const names=[];const escaped=entry.source.split(/(\{\w+\})/).map(part=>{
   if(/^\{\w+\}$/.test(part)){const name=part.slice(1,-1);names.push(name);return ['count','revision','index','total','id','h','o','teeth'].includes(name)?'(\\d+)':'(.+?)';}
   return part.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  }).join('');return{...entry,names,regex:new RegExp('^'+escaped+'$','u')};
 });
 function translated(source,lang,depth=0){
  const key=normalize(source),direct=window.EDU_LOCALE?.strings?.[key];
  if(direct)return lang==='ru'?(direct.ru||key):(direct[lang]||key);
  for(const entry of patterns){const match=key.match(entry.regex);if(!match)continue;const values=Object.fromEntries(entry.names.map((name,i)=>[name,match[i+1]]));let format=entry[lang]||entry.source;
   if(typeof format==='object'){const category=new Intl.PluralRules(lang).select(Number(values.count));format=format[category]||format.other;}
   return format.replace(/\{(\w+)\}/g,(_,name)=>{const value=values[name]??'';return depth<4&&['text','subject','answer','direction','items','other'].includes(name)?translated(value,lang,depth+1)??value:value;});
  }
  return null;
 }
 function localize(text,lang=i18nGetLang()){
  const source=String(text),result=translated(source,lang);if(result===null)return source;
  return(source.match(/^\s*/)?.[0]||'')+result+(source.match(/\s*$/)?.[0]||'');
 }
 window.eduTranslate=localize;
 window.eduLocale=()=>({ru:'ru-RU',en:'en-GB',kk:'kk-KZ'}[i18nGetLang()]||'ru-RU');
 // Some browser builds lack Kazakh month names. Use the same readable dates there too.
 window.eduFormatDate=(value,options={day:'numeric',month:'numeric',year:'numeric'})=>{
  const date=new Date(value);if(Number.isNaN(date.getTime()))return '';
  if(i18nGetLang()!=='kk')return new Intl.DateTimeFormat(window.eduLocale(),options).format(date);
  const months=['қаңтар','ақпан','наурыз','сәуір','мамыр','маусым','шілде','тамыз','қыркүйек','қазан','қараша','желтоқсан'];
  const pad=value=>String(value).padStart(2,'0'),named=options.month==='short'||options.month==='long';
  const parts=[];if(options.day)parts.push(options.day==='2-digit'?pad(date.getDate()):String(date.getDate()));
  if(options.month)parts.push(named?months[date.getMonth()]:options.month==='2-digit'?pad(date.getMonth()+1):String(date.getMonth()+1));
  if(options.year)parts.push(options.year==='2-digit'?String(date.getFullYear()).slice(-2):String(date.getFullYear()));
  let result=parts.join(named?' ':'.');
  if(options.hour){const time=pad(date.getHours())+(options.minute?':'+pad(date.getMinutes()):'')+(options.second?':'+pad(date.getSeconds()):'');result+=(result?', ':'')+time;}
  return result;
 };
 window.eduTranslateTree=function(root=document){
  const lang=i18nGetLang();
  function textNode(node){const parent=node.parentElement;if(!parent||parent.closest(protectedContent+', [data-i18n]'))return;const text=node.nodeValue,prior=originals.get(node),source=prior&&text===prior.last?prior.source:text;
   const next=localize(source,lang);if(next===source&&!originals.has(node)&&translated(source,lang)===null)return;originals.set(node,{source,last:next});if(next!==text)node.nodeValue=next;
  }
  if(root.nodeType===3){textNode(root);return;}
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);while(walker.nextNode())textNode(walker.currentNode);
  for(const element of [root,...root.querySelectorAll('[placeholder],[title],[aria-label],[alt]')]){
   if(!element.getAttribute||element.closest?.('[data-user-content],[translate="no"],[contenteditable]'))continue;
   let saved=attributes.get(element);if(!saved){saved={};attributes.set(element,saved);}
   for(const name of ['placeholder','title','aria-label','alt']){if(element.hasAttribute('data-i18n-'+name))continue;const value=element.getAttribute(name);if(!value)continue;const prior=saved[name],source=prior&&value===prior.last?prior.source:value,next=localize(source,lang);saved[name]={source,last:next};if(next!==value)element.setAttribute(name,next);}
  }
 };
})();
