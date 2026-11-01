'use strict';
const templates=require('./practice-templates');
const translations=require('./practice-locales.json');
const requestLanguage=req=>['ru','en','kk'].includes(req.get('X-Edu-Language'))?req.get('X-Edu-Language'):'ru';
const translate=(text,lang)=>lang==='ru'?text:translations[text]?.[lang]||text;
function translateActivity(activity,lang){return{...activity,subject:translate(activity.subject,lang),title:translate(activity.title,lang),goal:translate(activity.goal,lang),steps:activity.steps.map(s=>translate(s,lang)),reflection:translate(activity.reflection,lang),questions:activity.questions.map(q=>({...q,prompt:translate(q.prompt,lang),options:q.options.map(o=>translate(o,lang)),explanation:translate(q.explanation,lang)}))};}
function translateReport(report,key,lang){if(!key.startsWith('template:'))return report;return{...report,title:translate(report.title,lang),subject:translate(report.subject,lang),reflectionPrompt:translate(report.reflectionPrompt,lang),items:report.items.map(item=>({...item,prompt:translate(item.prompt,lang),selected:translate(item.selected,lang),correctAnswer:translate(item.correctAnswer,lang),explanation:translate(item.explanation,lang)}))};}
const fail=(status,message)=>Object.assign(new Error(message),{status});
function text(value,max,label){if(typeof value!=='string'||!value.trim()||value.trim().length>max)throw fail(400,'Проверьте поле «'+label+'»');return value.trim();}
function validateActivity(a){
 if(!a||typeof a!=='object'||Array.isArray(a))throw fail(400,'Заполните практикум');
 if(!Array.isArray(a.steps)||!a.steps.length||a.steps.length>8||!Array.isArray(a.questions)||!a.questions.length||a.questions.length>8)throw fail(400,'Нужно от 1 до 8 шагов и вопросов');
 if(!['','queue','molecule','gears'].includes(a.model||''))throw fail(400,'Неизвестная модель');
 const questions=a.questions.map(q=>{
  if(!q||!Array.isArray(q.options)||q.options.length<2||q.options.length>6||!Number.isInteger(q.correct)||q.correct<0||q.correct>=q.options.length)throw fail(400,'Для вопроса нужны 2–6 вариантов и правильный ответ');
  const options=q.options.map(v=>text(v,300,'Вариант ответа'));if(new Set(options).size!==options.length)throw fail(400,'Варианты ответа должны различаться');
  return{prompt:text(q.prompt,600,'Вопрос'),options,correct:q.correct,explanation:text(q.explanation,1600,'Объяснение')};
 });
 return{subject:text(a.subject,80,'Предмет'),title:text(a.title,160,'Название'),goal:text(a.goal,1200,'Цель'),minutes:Number.isInteger(a.minutes)&&a.minutes>=1&&a.minutes<=120?a.minutes:10,model:a.model||'',steps:a.steps.map(s=>text(s,1600,'Шаг')),questions,reflection:text(a.reflection,800,'Вопрос для вывода')};
}
const publicActivity=a=>a&&({...a,questions:a.questions.map(({correct,explanation,...q})=>q)});
function grade(a,answers,conclusion){
 if(!Array.isArray(answers)||answers.length!==a.questions.length||answers.some((v,i)=>!Number.isInteger(v)||v<0||v>=a.questions[i].options.length))throw fail(400,'Ответьте на каждый вопрос');
 const reflection=text(conclusion,2400,'Ваш вывод');
 const items=a.questions.map((q,i)=>({prompt:q.prompt,selected:q.options[answers[i]],correctAnswer:q.options[q.correct],correct:answers[i]===q.correct,explanation:q.explanation}));
 return{title:a.title,subject:a.subject,score:items.filter(q=>q.correct).length,total:items.length,items,conclusion:reflection,reflectionPrompt:a.reflection};
}
function installPracticeRoutes(app,{db,requireAuth,lessonFor}){
 db.exec(`CREATE TABLE IF NOT EXISTS lesson_practices(lesson_id INTEGER PRIMARY KEY REFERENCES lessons(id) ON DELETE CASCADE,activity TEXT,revision INTEGER NOT NULL DEFAULT 1,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE IF NOT EXISTS practice_attempts(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,lesson_id INTEGER REFERENCES lessons(id) ON DELETE CASCADE,source_key TEXT NOT NULL,revision INTEGER NOT NULL,request_id TEXT NOT NULL,payload TEXT NOT NULL,report TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(user_id,request_id));
 CREATE INDEX IF NOT EXISTS idx_practice_lesson ON practice_attempts(lesson_id,user_id,id);`);
 const route=fn=>(req,res)=>{try{fn(req,res);}catch(e){res.status(e.status||500).json({error:e.status?e.message:'Не удалось выполнить действие с практикумом. Повторите.'});}};
 const config=id=>{const row=db.prepare('SELECT * FROM lesson_practices WHERE lesson_id=?').get(id);return{activity:row?.activity?JSON.parse(row.activity):null,revision:row?.revision||0};};
 function source(user,input){
  if(!input||typeof input!=='object')throw fail(400,'Выберите практикум');
  if(input.lesson_id!==undefined&&input.lesson_id!==null){
   if(!Number.isSafeInteger(input.lesson_id)||input.lesson_id<1||input.template_id)throw fail(400,'Некорректный урок');
   lessonFor(user,input.lesson_id);const saved=config(input.lesson_id);if(!saved.activity)throw fail(404,'Практикум пока не назначен');return{...saved,lesson_id:input.lesson_id,key:'lesson:'+input.lesson_id};
  }
  const template=templates.find(t=>t.id===input.template_id);if(!template)throw fail(404,'Практикум не найден');
  return{activity:validateActivity(template),revision:1,lesson_id:null,key:'template:'+template.id};
 }
 app.get('/api/practice/templates',requireAuth('student','teacher'),route((req,res)=>res.json(templates.map(t=>({id:t.id,subject:t.subject,title:t.title,goal:t.goal,minutes:t.minutes,model:t.model})))));
 app.get('/api/practice/templates/:id',requireAuth('student','teacher'),route((req,res)=>{const s=source(req.user,{template_id:req.params.id});res.json({activity:req.user.role==='teacher'?translateActivity(s.activity,requestLanguage(req)):publicActivity(s.activity),revision:s.revision});}));
 app.get('/api/lessons/:id/practice',requireAuth('student','teacher'),route((req,res)=>{lessonFor(req.user,Number(req.params.id));const c=config(Number(req.params.id));res.json({...c,activity:req.user.role==='teacher'?c.activity:publicActivity(c.activity)});}));
 app.put('/api/lessons/:id/practice',requireAuth('teacher'),route((req,res)=>{
  const lesson=lessonFor(req.user,Number(req.params.id));const activity=req.body.activity===null?null:validateActivity(req.body.activity);
  const revision=db.transaction(()=>{const saved=config(lesson.id);if(!Number.isSafeInteger(req.body.revision)||req.body.revision!==saved.revision)throw fail(409,'Практикум изменён в другом окне. Загрузите актуальную версию перед сохранением.');
   const next=saved.revision+1;db.prepare('INSERT INTO lesson_practices(lesson_id,activity,revision) VALUES(?,?,?) ON CONFLICT(lesson_id) DO UPDATE SET activity=excluded.activity,revision=excluded.revision,updated_at=CURRENT_TIMESTAMP').run(lesson.id,activity?JSON.stringify(activity):null,next);return next;
  })();res.json({activity,revision});
 }));
 app.post('/api/practice/submit',requireAuth('student','teacher'),route((req,res)=>{
  const s=source(req.user,req.body),requestId=text(req.body.request_id,80,'Идентификатор отправки'),payload=JSON.stringify({revision:req.body.revision,answers:req.body.answers,conclusion:req.body.conclusion});
  const prior=db.prepare('SELECT * FROM practice_attempts WHERE user_id=? AND request_id=?').get(req.user.id,requestId);
  if(prior){if(prior.source_key!==s.key||prior.payload!==payload)throw fail(409,'Этот запрос уже использован для других ответов');return res.json({...translateReport(JSON.parse(prior.report),s.key,requestLanguage(req)),id:prior.id,created_at:prior.created_at,saved:true,revision:prior.revision});}
  if(req.body.revision!==s.revision)throw fail(409,'Преподаватель обновил практикум. Откройте новую версию перед отправкой.');
  const report=grade(s.activity,req.body.answers,req.body.conclusion);
  if(req.user.role==='teacher')return res.json({...translateReport(report,s.key,requestLanguage(req)),saved:false,revision:s.revision,preview:true});
  const row=db.prepare('INSERT INTO practice_attempts(user_id,lesson_id,source_key,revision,request_id,payload,report) VALUES(?,?,?,?,?,?,?) RETURNING id,created_at').get(req.user.id,s.lesson_id,s.key,s.revision,requestId,payload,JSON.stringify(report));
  res.json({...translateReport(report,s.key,requestLanguage(req)),...row,saved:true,revision:s.revision});
 }));
 app.get('/api/practice/history',requireAuth('student','teacher'),route((req,res)=>{
  const s=source(req.user,req.query.lesson_id?{lesson_id:Number(req.query.lesson_id)}:{template_id:req.query.template_id});
  res.json(db.prepare('SELECT id,revision,report,created_at FROM practice_attempts WHERE user_id=? AND source_key=? ORDER BY id DESC LIMIT 10').all(req.user.id,s.key).map(r=>({...translateReport(JSON.parse(r.report),s.key,requestLanguage(req)),id:r.id,revision:r.revision,created_at:r.created_at,saved:true})));
 }));
 app.get('/api/lessons/:id/practice/results',requireAuth('teacher'),route((req,res)=>{
  const lesson=lessonFor(req.user,Number(req.params.id));const rows=db.prepare(`SELECT p.*,u.full_name,(SELECT COUNT(*) FROM practice_attempts n WHERE n.user_id=p.user_id AND n.lesson_id=p.lesson_id) AS attempts FROM practice_attempts p JOIN users u ON u.id=p.user_id WHERE p.lesson_id=? AND p.id=(SELECT MAX(n.id) FROM practice_attempts n WHERE n.user_id=p.user_id AND n.lesson_id=p.lesson_id) ORDER BY p.id DESC LIMIT 200`).all(lesson.id);
  res.json(rows.map(r=>({id:r.id,student:r.full_name,attempts:r.attempts,revision:r.revision,created_at:r.created_at,...JSON.parse(r.report)})));
 }));
 function contextFor(user,input){const s=source(user,input);if(input.revision!==s.revision)throw fail(409,'Практикум обновлён. Откройте новую версию.');const a=publicActivity(s.activity);return{lesson_id:s.lesson_id,text:JSON.stringify({subject:a.subject,title:a.title,goal:a.goal,steps:a.steps,questions:a.questions,reflection:a.reflection})};}
 return{contextFor};
}
module.exports={installPracticeRoutes,validateActivity,publicActivity,grade};
