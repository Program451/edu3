'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function runtime(){
 let language='ru';const context={Intl,NodeFilter:{SHOW_TEXT:4},i18nGetLang:()=>language,document:{createTreeWalker(root){const nodes=[];const walk=node=>{for(const child of node.childNodes||[]){if(child.nodeType===3)nodes.push(child);else walk(child);}};walk(root);let i=-1;return{nextNode(){this.currentNode=nodes[++i];return!!this.currentNode;}};}}};context.window=context;
 vm.createContext(context);for(const file of ['locale-data.js','locale-runtime.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../public',file),'utf8'),context);return{context,lang(value){language=value;}};
}
function element(tag='div',attrs={},parent=null){return{tagName:tag.toUpperCase(),nodeType:1,parentElement:parent,childNodes:[],attrs:{...attrs},getAttribute(key){return this.attrs[key]??null;},setAttribute(key,value){this.attrs[key]=value;},hasAttribute(key){return key in this.attrs;},closest(selector){for(let el=this;el;el=el.parentElement)if(selector.split(',').some(raw=>{const s=raw.trim();return s[0]==='['?el.hasAttribute(s.slice(1,-1).split('=')[0]):s[0]==='.'?String(el.attrs.class||'').split(' ').includes(s.slice(1)):el.tagName===s.toUpperCase();}))return el;return null;},querySelectorAll(){const result=[];function walk(node){for(const child of node.childNodes||[]){if(child.nodeType===1){result.push(child);walk(child);}}}walk(this);return result;}};}
const text=(root,value)=>{const node={nodeType:3,nodeValue:value,parentElement:root};root.childNodes.push(node);return node;};
test('UI translations preserve whitespace and support dynamic counts in all three languages',()=>{
 const r=runtime(),t=r.context.eduTranslate;r.lang('en');assert.equal(t('  Все предметы '),'  All subjects ');assert.equal(t('1. Какое действие соответствует FIFO?'),'1. Which action follows FIFO?');assert.equal(t('Ответы: 2 / 8'),'Answers: 2 / 8');assert.equal(t('Последние 1 попыток'),'Last 1 attempt');r.lang('kk');assert.equal(t('Ответы: 2 / 8'),'Жауаптар: 2 / 8');r.lang('ru');assert.equal(t('Последние 2 попыток'),'Последние 2 попытки');assert.equal(t('Последние 5 попыток'),'Последние 5 попыток');assert.equal(t('Это мой собственный текст'),'Это мой собственный текст');
});
test('language round trips restore the source and do not overwrite author content or keyed copy',()=>{
 const r=runtime(),root=element(),label=text(root,'  Все предметы '),author=element('p',{'data-user-content':''},root),locked=text(author,'Все предметы'),keyed=element('span',{'data-i18n':'test'},root),keyedText=text(keyed,'Все предметы'),input=element('textarea',{placeholder:'Объясните своими словами…'},root);input.value='Все предметы';root.childNodes.push(author,keyed,input);
 for(const [lang,expected] of [['en','  All subjects '],['kk','  Барлық пәндер '],['ru','  Все предметы '],['en','  All subjects ']]){r.lang(lang);r.context.eduTranslateTree(root);assert.equal(label.nodeValue,expected);assert.equal(locked.nodeValue,'Все предметы');assert.equal(keyedText.nodeValue,'Все предметы');assert.equal(input.value,'Все предметы');}
 assert.equal(input.attrs.placeholder,'Explain in your own words…');label.nodeValue='Ваш вывод';r.context.eduTranslateTree(label);assert.equal(label.nodeValue,'Your conclusion');r.lang('ru');r.context.eduTranslateTree(label);assert.equal(label.nodeValue,'Ваш вывод');
});
test('lesson-row controls translate while lesson titles remain authored content',()=>{
 const r=runtime(),row=element('div',{class:'lesson-row'}),name=element('div',{class:'lesson-title'},row),title=text(name,'Все предметы'),button=element('a',{},row),label=text(button,'Практикум');row.childNodes.push(name,button);r.lang('en');r.context.eduTranslateTree(row);assert.equal(title.nodeValue,'Все предметы');assert.equal(label.nodeValue,'Activity');
});
test('Kazakh dates use readable month names even in browsers without Kazakh month data',()=>{
 const r=runtime();r.lang('kk');assert.equal(r.context.eduFormatDate('2026-11-01T15:04:00',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}),'1 қараша, 15:04');assert.equal(r.context.eduFormatDate('2026-01-05T00:00:00',{day:'2-digit',month:'2-digit',year:'numeric'}),'05.01.2026');assert.equal(r.context.eduFormatDate('invalid'),'');
});
test('theme and language still switch when browser storage is blocked',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../public/i18n.js'),'utf8'),attrs={};const c={window:{},document:{readyState:'loading',addEventListener(){},documentElement:{setAttribute:(k,v)=>attrs[k]=v},getElementById:()=>null,querySelectorAll:()=>[]},localStorage:{getItem(){throw Error('Blocked');},setItem(){throw Error('Blocked');}}};vm.createContext(c);vm.runInContext(source,c);assert.equal(c.i18nGetTheme(),'light');c.i18nSetTheme('dark');assert.equal(c.i18nGetTheme(),'dark');assert.equal(attrs['data-theme'],'dark');c.i18nToggleTheme();assert.equal(c.i18nGetTheme(),'light');
});
test('all starter practice content has English and Kazakh translations; feedback stays on the server',()=>{
 const r=runtime(),publicStrings=r.context.EDU_LOCALE.strings,privateStrings=require('../utils/practice-locales.json');
 for(const template of require('../utils/practice-templates')){
  const values=[template.subject,template.title,template.goal,...template.steps,template.reflection,...template.questions.flatMap(q=>[q.prompt,...q.options,q.explanation])];
  for(const value of values)if(/[А-Яа-яЁё]/u.test(value)){const translated=privateStrings[value]||publicStrings[value];assert.ok(translated?.en&&translated?.kk,'Missing translation: '+value);}
  for(const q of template.questions)assert.ok(!publicStrings[q.explanation],'Feedback exposed before submission: '+q.explanation);
 }
});
