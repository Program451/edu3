'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../public/student.html'),'utf8');
const code=html.slice(html.indexOf('async function startQuiz('),html.indexOf('function openModal('));
const escapeCode=fs.readFileSync(path.join(__dirname,'../public/shared.js'),'utf8').split('// Escape separately')[1].split('function eduJsAttr')[0].split('\n').slice(1).join('\n');
const quiz={id:7,title:'Example',questions:[{id:10,question_text:'<img src=x onerror=alert(1)>',options:[{id:21,option_text:'<script>unsafe</script>'},{id:22,option_text:'Answer'}]}]};
function setup(){
 const elements=new Map(),messages=[],calls=[];
 function element(id){
   if(elements.has(id))return elements.get(id);
   const classes=new Set(),attrs={};
   const el={id,style:{},innerHTML:'',textContent:'',disabled:false,scrollTop:40,attrs,
     classList:{add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c),toggle(c,v){if(v===undefined)v=!classes.has(c);v?classes.add(c):classes.delete(c);return v;}},
     querySelector:s=>element(id+s),setAttribute:(k,v)=>attrs[k]=v,focus(){document.activeElement=el;}};
   elements.set(id,el);return el;
 }
 const document={getElementById:element,body:{style:{}},activeElement:null};
 element('quizScreen').classList.add('hidden');element('lessonModal').classList.add('hidden');
 const scope=vm.createContext({document,confirm:()=>true,setTimeout:()=>{},i18nT:k=>k,showToast:m=>messages.push(m),loadQuizzes:()=>{},openLesson:()=>{},api:async(...args)=>{calls.push(args);return structuredClone(quiz);}});
 vm.runInContext('let quizData=null,quizAnswers={},currentQIdx=0,quizEpoch=0,quizSending=false,quizFinished=false,activeLessonId=null;'+escapeCode+code,scope);
 return {scope,element,messages,calls};
}
test('quiz retake restores navigation; questions render as text and options are keyboard buttons',async()=>{
 const {scope,element}=setup();await scope.startQuiz(7);
 const body=element('quizScreenBody');assert.match(body.innerHTML,/&lt;img src=x onerror=alert\(1\)&gt;/);assert.match(body.innerHTML,/&lt;script&gt;unsafe&lt;\/script&gt;/);assert.doesNotMatch(body.innerHTML,/<script>/);assert.match(body.innerHTML,/<button type="button" aria-pressed="false"/);
 scope.toggleAnswer(10,22,0);assert.equal(element('opt-22').attrs['aria-pressed'],'true');assert.equal(element('opt-21').attrs['aria-pressed'],'false');
 scope.showQuizResult({percent:100,score:1,total:1,max_attempts:3,attempts_used:1});
 const footer=element('quizScreen.quiz-screen-footer');assert.equal(footer.classList.contains('hidden'),true);
 await scope.startQuiz(7);assert.equal(footer.classList.contains('hidden'),false);assert.match(element('quizNextBtn').textContent,/Завершить/);assert.equal(body.scrollTop,0);
 scope.showQuizResult({percent:100,score:1,total:1,max_attempts:3,attempts_used:3});assert.doesNotMatch(body.innerHTML,/Пройти снова/);assert.match(body.innerHTML,/Все попытки использованы/);
});
test('unanswered quiz can cancel submission; double click submits only once and locks answers',async()=>{
 const {scope,calls,element}=setup();await scope.startQuiz(7);scope.confirm=()=>false;await scope.submitQuiz();assert.equal(calls.length,1);
 scope.toggleAnswer(10,22,0);let finish;let submissions=0;scope.api=()=>{submissions++;return new Promise(r=>finish=r);};
 const pending=scope.submitQuiz();await scope.submitQuiz();scope.toggleAnswer(10,21,0);scope.exitQuiz();
 assert.equal(submissions,1);assert.equal(element('opt-22').attrs['aria-pressed'],'true');assert.equal(element('quizScreen').classList.contains('hidden'),false);
 finish({percent:100,score:1,total:1});await pending;assert.equal(element('quizNextBtn').disabled,false);
});
test('empty and stale quiz responses cannot open a broken quiz or replace a newer quiz',async()=>{
 const {scope,element,messages}=setup();scope.api=async()=>({id:1,title:'Empty',questions:[]});await scope.startQuiz(1);
 assert.equal(element('quizScreen').classList.contains('hidden'),true);assert.match(messages[0],/нет вопросов/);
 let first;scope.api=()=>new Promise(r=>first=r);const slow=scope.startQuiz(1);
 scope.api=async()=>({...quiz,title:'Newest'});await scope.startQuiz(7);first({...quiz,title:'Old'});await slow;
 assert.equal(element('quizTitleLabel').textContent,'Newest');
 let closed;scope.api=()=>new Promise(r=>closed=r);const stale=scope.startQuiz(9);scope.exitQuiz();closed(quiz);await stale;
 assert.equal(element('quizScreen').classList.contains('hidden'),true);
});
test('leaving an unfinished quiz asks before discarding answers and preserves the lesson overlay',async()=>{
 const {scope,element}=setup();await scope.startQuiz(7);scope.toggleAnswer(10,22,0);scope.confirm=()=>false;scope.exitQuiz();assert.equal(element('quizScreen').classList.contains('hidden'),false);
 element('lessonModal').classList.remove('hidden');scope.confirm=()=>true;scope.exitQuiz();assert.equal(element('quizScreen').classList.contains('hidden'),true);assert.equal(scope.document.body.style.overflow,'hidden');
});
