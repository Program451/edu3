'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const templates=require('../utils/practice-templates'),{validateActivity,publicActivity,grade}=require('../utils/practice');
test('lesson practices: all nine starters are valid and answer keys stay server-side',()=>{
 assert.equal(templates.length,9);assert.equal(new Set(templates.map(t=>t.subject)).size,9);
 for(const template of templates){const a=validateActivity(template),visible=publicActivity(a);assert.ok(visible.questions.every(q=>!('correct' in q)&&!('explanation' in q)));const report=grade(a,a.questions.map(q=>q.correct),'Мой обоснованный вывод');assert.equal(report.score,a.questions.length);assert.equal(a.questions[0].correct,template.questions[0].correct);}
});
test('lesson practices: incorrect choices receive explanations and free reflection is not graded',()=>{
 const a=validateActivity(templates[0]),report=grade(a,a.questions.map(q=>(q.correct+1)%q.options.length),'  Проверю порядок обработки.  ');
 assert.equal(report.score,0);assert.equal(report.conclusion,'Проверю порядок обработки.');assert.ok(report.items.every(i=>i.explanation&&i.correctAnswer&&!i.correct));assert.ok(!('grade' in report));
});
test('lesson practices: malformed, missing and out-of-range answers are rejected',()=>{
 const a=validateActivity(templates[0]);for(const answers of [null,[],[null,null],[999,0],['0',0]])assert.throws(()=>grade(a,answers,'Вывод'),{status:400});
 assert.throws(()=>grade(a,a.questions.map(q=>q.correct),'  '),{status:400});assert.throws(()=>validateActivity({...a,questions:[{...a.questions[0],options:['Повтор','Повтор']}]}),{status:400});assert.throws(()=>validateActivity({...a,steps:[]}),{status:400});assert.throws(()=>validateActivity({...a,model:'untrusted'}),{status:400});
});
