'use strict';
const assert=require('node:assert/strict');
module.exports=async function(t,{api,db,ids,assessmentCourse}){
 const {lesson}=await assessmentCourse(),url='/api/lessons/'+lesson.id+'/practice';let activity,revision,submission;
 await t.test('practice catalog works without a course and does not disclose solutions',async()=>{
  const list=await api('GET','/api/practice/templates','student');assert.equal(list.status,200);assert.equal(list.data.length,9);assert.ok(list.data.every(v=>!v.questions));
  const teacher=await api('GET','/api/practice/templates/queue','teacher');activity=teacher.data.activity;assert.ok(Number.isInteger(activity.questions[0].correct));
  const student=await api('GET','/api/practice/templates/queue','student');assert.ok(student.data.activity.questions.every(q=>!('correct' in q)&&!('explanation' in q)));
  assert.equal((await api('GET','/api/practice/templates')).status,401);
 });
 await t.test('practice feedback follows the selected language without changing grading or written answers',async()=>{
  const body={template_id:'queue',revision:1,request_id:'localized-practice',answers:[0,1],conclusion:'Все предметы'};
  const english=await api('POST','/api/practice/submit','student',body,{'X-Edu-Language':'en'});assert.equal(english.status,200);assert.equal(english.data.score,2);assert.equal(english.data.title,'How a task queue works');assert.equal(english.data.conclusion,'Все предметы');assert.match(english.data.items[0].explanation,/FIFO preserves/);
  const kazakh=await api('POST','/api/practice/submit','student',body,{'X-Edu-Language':'kk'});assert.equal(kazakh.data.id,english.data.id);assert.match(kazakh.data.items[0].explanation,/келіп түсу/);assert.equal(kazakh.data.conclusion,'Все предметы');
  const history=await api('GET','/api/practice/history?template_id=queue','student',undefined,{'X-Edu-Language':'ru'});assert.equal(history.data[0].title,'Как работает очередь задач');assert.equal(history.data[0].score,2);
  const teacher=await api('GET','/api/practice/templates/queue','teacher',undefined,{'X-Edu-Language':'en'});assert.equal(teacher.data.activity.title,'How a task queue works');assert.equal(teacher.data.activity.questions[1].correct,1);
  const student=await api('GET','/api/practice/templates/queue','student',undefined,{'X-Edu-Language':'kk'});assert.ok(student.data.activity.questions.every(q=>!('explanation' in q)&&!('correct' in q)));
 });
 await t.test('teacher assigns practice to owned lesson; student and unassigned user cannot edit or inspect',async()=>{
  assert.equal((await api('GET',url,'student')).data.activity,null);
  const saved=await api('PUT',url,'teacher',{revision:0,activity});assert.equal(saved.status,200);revision=saved.data.revision;
  assert.equal((await api('PUT',url,'teacher',{revision:0,activity})).status,409);
  assert.equal((await api('PUT',url,'student',{revision,activity})).status,403);
  assert.equal((await api('GET',url,'other')).status,403);
  assert.ok((await api('GET',url,'student')).data.activity.questions.every(q=>!('correct' in q)));
 });
 await t.test('practice grading is authoritative, persists once on retry, and leaves course grades alone',async()=>{
  submission={lesson_id:lesson.id,revision,request_id:'practice-once',answers:activity.questions.map(q=>q.correct),conclusion:'Очередь обрабатывает первое добавленное сообщение первым.',score:999};
  const report=await api('POST','/api/practice/submit','student',submission);assert.equal(report.status,200);assert.equal(report.data.score,activity.questions.length);assert.equal(report.data.saved,true);
  assert.deepEqual((await api('POST','/api/practice/submit','student',submission)).data,report.data);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM practice_attempts WHERE lesson_id=?').get(lesson.id).n,1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM grades WHERE lesson_id=?').get(lesson.id).n,0);
  assert.equal((await api('POST','/api/practice/submit','student',{...submission,conclusion:'Изменённый вывод'})).status,409);
  assert.equal((await api('POST','/api/practice/submit','student',{...submission,request_id:'invalid-practice',answers:[]})).status,400);
  assert.equal((await api('POST','/api/practice/submit','other',submission)).status,403);
 });
 await t.test('practice enforces course ownership and lesson deadlines',async()=>{
  const owner=db.prepare('SELECT teacher_id FROM playlists WHERE id=?').get(lesson.playlist_id).teacher_id;
  try{db.prepare('UPDATE playlists SET teacher_id=? WHERE id=?').run(ids.admin,lesson.playlist_id);
   assert.equal((await api('GET',url,'teacher')).status,403);assert.equal((await api('GET',url+'/results','teacher')).status,403);assert.equal((await api('PUT',url,'teacher',{revision,activity})).status,403);
  }finally{db.prepare('UPDATE playlists SET teacher_id=? WHERE id=?').run(owner,lesson.playlist_id);}
  try{db.prepare('UPDATE lessons SET deadline=? WHERE id=?').run('2000-01-01T00:00:00Z',lesson.id);
   assert.equal((await api('GET',url,'student')).status,423);assert.equal((await api('POST','/api/practice/submit','student',{...submission,request_id:'locked-practice'})).status,423);
  }finally{db.prepare('UPDATE lessons SET deadline=NULL WHERE id=?').run(lesson.id);}
 });
 await t.test('practice history is private and teacher previews are not student attempts',async()=>{
  const preview=await api('POST','/api/practice/submit','teacher',submission);assert.equal(preview.status,200);assert.equal(preview.data.preview,true);assert.equal(preview.data.saved,false);
  assert.equal((await api('GET','/api/practice/history?lesson_id='+lesson.id,'student')).data.length,1);
  assert.equal((await api('GET','/api/practice/history?lesson_id='+lesson.id,'teacher')).data.length,0);
  assert.equal((await api('GET','/api/practice/history?lesson_id='+lesson.id,'other')).status,403);
  assert.equal((await api('GET',url+'/results','student')).status,403);
  let rows=(await api('GET',url+'/results','teacher')).data;assert.equal(rows.length,1);assert.equal(rows[0].attempts,1);assert.equal(rows[0].conclusion,submission.conclusion);
  await api('POST','/api/practice/submit','student',{...submission,request_id:'practice-second',conclusion:'Второй вывод'});
  rows=(await api('GET',url+'/results','teacher')).data;assert.equal(rows.length,1);assert.equal(rows[0].attempts,2);assert.equal(rows[0].conclusion,'Второй вывод');
 });
 await t.test('practice changes invalidate stale submissions; disabling retains teacher results',async()=>{
  const saved=await api('PUT',url,'teacher',{revision,activity:{...activity,title:'Новая версия'}});assert.equal(saved.status,200);revision=saved.data.revision;
  assert.equal((await api('POST','/api/practice/submit','student',{...submission,request_id:'stale-practice'})).status,409);
  const disabled=await api('PUT',url,'teacher',{revision,activity:null});assert.equal(disabled.status,200);
  assert.equal((await api('GET',url,'student')).data.activity,null);
  assert.equal((await api('POST','/api/practice/submit','student',{...submission,request_id:'disabled-practice'})).status,404);
  assert.equal((await api('GET',url+'/results','teacher')).data.length,1);
 });
};
