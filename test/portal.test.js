'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
process.env.DATA_DIR=fs.mkdtempSync(path.join(os.tmpdir(),'edu-portal-test-'));process.env.PORT='0';process.env.GEMINI_API_KEY='';process.env.R2_BUCKET='';process.env.JWT_SECRET='integration-test-secret-not-used-outside-tests';process.env.ADMIN_DEFAULT_PASSWORD='Test-Admin-Only-2026!';
const {httpServer,db,wss}=require('../server');const {seedDemo}=require('../scripts/demo-data');const {signSession}=require('../middleware/session');const {UPLOADS}=require('../config');const WebSocket=require('ws');
const ids=seedDemo(db,UPLOADS,'Test-Student-Only-2026!');
const session=id=>signSession(db.prepare('SELECT * FROM users WHERE id=?').get(id));
const tokens={student:session(ids.student),teacher:session(ids.teacher),operator:session(ids.operator),admin:session(ids.admin),other:session(ids.otherStudent)};
let base,apiResumeAt=0;const sockets=[];
async function api(method,url,who,body,extra={}){
 // The integration suite can exceed 300 calls/minute. Honor the real limiter
 // rather than weakening production protection or masking failed requests.
 if(apiResumeAt>Date.now())await new Promise(resolve=>setTimeout(resolve,apiResumeAt-Date.now()));
 const headers={...extra};if(who)headers.Authorization='Bearer '+(tokens[who]||who);const opts={method,headers};
 if(body instanceof FormData)opts.body=body;else if(body!==undefined){headers['Content-Type']='application/json';opts.body=JSON.stringify(body);}
 const res=await fetch(base+url,opts);
 if(res.headers.get('ratelimit-limit')==='300'&&Number(res.headers.get('ratelimit-remaining'))<=2)apiResumeAt=Date.now()+Number(res.headers.get('ratelimit-reset'))*1000+100;
 let data;const text=await res.text();try{data=JSON.parse(text);}catch{data=text;}return {status:res.status,data,headers:res.headers};
}
function homework(lesson=ids.lesson){const f=new FormData();f.set('lesson_id',String(lesson));f.set('file',new Blob([fs.readFileSync(path.join(__dirname,'../demo/demo-guide.pdf'))],{type:'application/pdf'}),'report.pdf');return f;}
async function createQuiz(lessonId) {
 const form=new FormData();form.set('title','Regression quiz');if(lessonId)form.set('lesson_id',String(lessonId));
 form.set('questions',JSON.stringify([{question_text:'2 + 2?',options:[{option_text:'4',is_correct:true},{option_text:'5',is_correct:false}]}]));
 const created=await api('POST','/api/quizzes','teacher',form);assert.equal(created.status,201);
 return (await api('GET',`/api/quizzes/${created.data.id}`,'teacher')).data;
}
async function assessmentCourse() {
 const course=await api('POST','/api/playlists','teacher',{title:'Assessment regression'});assert.equal(course.status,201);
 assert.equal((await api('POST',`/api/groups/${ids.group}/teachers`,'operator',{teacher_id:ids.teacher,playlist_id:course.data.id})).status,201);
 const form=new FormData();form.set('playlist_id',String(course.data.id));form.set('title','Assessment lesson');
 const lesson=await api('POST','/api/lessons','teacher',form);assert.equal(lesson.status,201);
 return {course:course.data,lesson:lesson.data};
}
function waitMessage(ws,type){return new Promise((resolve,reject)=>{const timeout=setTimeout(()=>{ws.off('message',listener);reject(new Error('Missing WS message: '+type));},5000);function listener(raw){const m=JSON.parse(raw);if(m.type===type){clearTimeout(timeout);ws.off('message',listener);resolve(m);}}ws.on('message',listener);});}
async function connect(who){const ws=new WebSocket(base.replace('http:','ws:')+'/ws/video');sockets.push(ws);await new Promise((r,j)=>{ws.once('open',r);ws.once('error',j);});const reply=waitMessage(ws,'auth-ok');ws.send(JSON.stringify({type:'auth',token:tokens[who]}));await reply;return ws;}
after(async()=>{for(const ws of sockets)ws.terminate();await new Promise(r=>wss.close(r));await new Promise(r=>httpServer.close(r));db.close();fs.rmSync(process.env.DATA_DIR,{recursive:true,force:true});});
test('EduPortal: complete role and learning workflows',async t=>{
 if(!httpServer.listening)await new Promise(r=>httpServer.once('listening',r));base='http://127.0.0.1:'+httpServer.address().port;
 await t.test('portal guide requires authentication, validates input, and fails honestly without AI for each role',async()=>{
  assert.equal((await api('POST','/api/guide/help',null,{question:'Help'})).status,401);
  assert.equal((await api('POST','/api/guide/help','student',{question:{bad:true}})).status,400);
  for(const who of ['student','teacher','operator','admin'])assert.equal((await api('POST','/api/guide/help',who,{question:'Help',context:'profile',language:'en'})).status,503);
 });
 await t.test('voice endpoint authenticates, validates WAV, handles silence and reports missing AI honestly',async()=>{
  const wav=require('../public/aigul-audio').wav,make=samples=>({audio:Buffer.from(wav([samples],16000)).toString('base64'),language:'ru'});
  assert.equal((await api('POST','/api/guide/transcribe',null,{})).status,401);
  assert.equal((await api('POST','/api/guide/transcribe','student',{audio:'broken'})).status,400);
  for(const who of ['student','teacher','operator','admin'])assert.deepEqual((await api('POST','/api/guide/transcribe',who,make(new Float32Array(4000)))).data,{transcript:''});
  const spoken=Float32Array.from({length:4000},(_,i)=>Math.sin(i*.1)*.2);assert.equal((await api('POST','/api/guide/transcribe','student',make(spoken))).status,503);
 });
 await t.test('malformed and oversized JSON return readable errors without exposing internals',async()=>{
  for(const [body,status] of [['{"broken":',400],[JSON.stringify({question:'x'.repeat(5*1024*1024)}),413]]){
   const response=await fetch(base+'/api/ai/ask',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+tokens.student},body});assert.equal(response.status,status);assert.match(response.headers.get('content-type'),/application\/json/);const result=await response.json();assert.equal(typeof result.error,'string');assert.ok(!result.error.includes('SyntaxError'));
  }
 });
 await t.test('explicit media authorization takes precedence over a stale cookie',async()=>{
  assert.equal((await api('HEAD','/uploads/demo-guide.pdf','student',undefined,{Cookie:'edu_session=expired'})).status,200);
  assert.equal((await api('HEAD','/uploads/demo-guide.pdf','other',undefined,{Cookie:'edu_session='+tokens.student})).status,403);
 });
 await t.test('login issues protected media cookie; rejects bad credentials',async()=>{const r=await api('POST','/api/login',null,{username:'demo.student',password:'Test-Student-Only-2026!'});assert.equal(r.status,200);assert.match(r.headers.get('set-cookie'),/HttpOnly/);assert.match(r.headers.get('set-cookie'),/SameSite=Strict/);assert.equal((await api('GET','/api/me',r.data.token)).data.id,ids.student);assert.equal((await api('POST','/api/login',null,{username:'demo.student',password:'wrong'})).status,401);assert.equal((await api('POST','/api/login',null,{username:{},password:'wrong'})).status,400);});
 await t.test('roles protect administration and sensitive profiles',async()=>{assert.equal((await api('GET','/api/users','student')).status,403);assert.equal((await api('GET',`/api/users/${ids.student}/profile`,'teacher')).status,403);assert.equal((await api('GET',`/api/users/${ids.student}/profile`,'other')).status,403);assert.equal((await api('GET','/api/users','admin')).status,200);assert.equal((await api('POST','/api/users','operator',{username:'eviladmin',password:'test-password',role:'admin',full_name:'No'})).status,403);});
 await t.test('operator creates organizational hierarchy and schedule',async()=>{const f=await api('POST','/api/faculties','operator',{name:'Test faculty'});assert.equal(f.status,201);const d=await api('POST','/api/departments','operator',{name:'Test department',faculty_id:f.data.id});assert.equal(d.status,201);const s=await api('POST','/api/specialties','operator',{name:'Test specialty',department_id:d.data.id});assert.equal(s.status,201);const g=await api('POST','/api/groups','operator',{name:'Test group',specialty_id:s.data.id,course:1});assert.equal(g.status,201);assert.equal((await api('GET','/api/org/tree','operator')).status,200);const sched=await api('GET','/api/schedule','student');assert.equal(sched.status,200);assert.ok(sched.data.length);});
 await t.test('assigned courses and raw files enforce access including Range requests',async()=>{assert.equal((await api('GET','/api/playlists','student')).data.length,3);assert.equal((await api('GET','/api/playlists','other')).data.length,0);assert.equal((await api('GET',`/api/lessons/${ids.lesson}`,'other')).status,403);assert.equal((await api('GET','/uploads/demo-guide.pdf')).status,401);assert.equal((await api('GET','/uploads/demo-guide.pdf','other')).status,403);const file=await api('GET','/uploads/demo-guide.pdf','student',undefined,{Range:'bytes=0-7'});assert.equal(file.status,206);assert.equal(file.data,'%PDF-1.4');assert.match(file.headers.get('cache-control'),/no-store/);assert.equal((await api('GET','/uploads/demo-360.mp4','student',undefined,{Range:'bytes=0-31'})).status,206);});
 await t.test('teacher creates course and uploads lesson material',async()=>{const pl=await api('POST','/api/playlists','teacher',{title:'Test authoring',description:'New course'});assert.equal(pl.status,201);const f=new FormData();f.set('playlist_id',String(pl.data.id));f.set('title','New lesson');f.set('material',new Blob(['Test lesson text'],{type:'text/plain'}),'notes.txt');const l=await api('POST','/api/lessons','teacher',f);assert.equal(l.status,201);assert.equal((await api('GET',l.data.material_path,'teacher')).data,'Test lesson text');assert.equal((await api('GET',l.data.material_path,'student')).status,403);});
 await t.test('teacher journal lists only assigned students; mislabeled PDF is rejected',async()=>{
   const roster=await api('GET','/api/grades/students','teacher');assert.equal(roster.status,200);assert.deepEqual(roster.data.map(u=>u.id),[ids.student]);assert.equal((await api('GET','/api/grades/students','student')).status,403);
   const form=new FormData();form.set('playlist_id',String(ids.course));form.set('title','Invalid attachment');form.set('material',new Blob(['<script>bad</script>'],{type:'application/pdf'}),'fake.pdf');assert.equal((await api('POST','/api/lessons','teacher',form)).status,400);
 });
 await t.test('quiz hides solutions, grades valid submissions and enforces attempt count',async()=>{const q=await api('GET',`/api/quizzes/${ids.quiz}`,'student');assert.equal(q.status,200);assert.ok(q.data.questions[0].options.every(o=>!Object.hasOwn(o,'is_correct')));const answer={answers:[{question_id:ids.question,selected_option_ids:[ids.correct]}]};const result=await api('POST',`/api/quizzes/${ids.quiz}/submit`,'student',answer);assert.equal(result.status,200);assert.equal(result.data.percent,100);assert.equal((await api('POST',`/api/quizzes/${ids.quiz}/submit`,'student',answer)).status,200);assert.equal((await api('POST',`/api/quizzes/${ids.quiz}/submit`,'student',answer)).status,403);assert.equal((await api('POST',`/api/quizzes/${ids.quiz}/submit`,'student',{answers:[null]})).status,400);assert.equal((await api('GET',`/api/quizzes/${ids.quiz}/results`,'teacher')).data.length,2);});
 await t.test('homework upload -> teacher mark -> journal -> notification, no replacement after review',async()=>{const r=await api('POST','/api/homework','student',homework());assert.equal(r.status,201);const id=r.data.id;assert.equal((await api('GET',r.data.file_path,'other')).status,403);assert.equal((await api('GET',r.data.file_path,'teacher')).status,200);assert.equal((await api('PUT',`/api/homework/${id}/grade`,'teacher',{grade:'invalid'})).status,400);const grade=await api('PUT',`/api/homework/${id}/grade`,'teacher',{grade:88,comment:'Понятный отчёт'});assert.equal(grade.status,200);assert.equal(grade.data.grade,88);assert.equal(grade.data.graded_by,'teacher');const record=db.prepare("SELECT value FROM grades WHERE student_id=? AND lesson_id=? AND control_type='weekly'").get(ids.student,ids.lesson);assert.equal(record.value,88);assert.equal((await api('GET','/api/notifications','student')).status,200);assert.equal((await api('POST','/api/homework','student',homework())).status,409);assert.equal((await api('GET',`/api/grades/journal?group_id=${ids.group}&playlist_id=${ids.course}`,'teacher')).status,200);});
 await t.test('deadline locks direct lesson/file and can be reopened by its teacher',async()=>{const id=ids.lessons[2];fs.copyFileSync(path.join(UPLOADS,'demo-guide.pdf'),path.join(UPLOADS,'deadline-only.pdf'));db.prepare('UPDATE lessons SET material_path=? WHERE id=?').run('/uploads/deadline-only.pdf',id);db.prepare('UPDATE lessons SET deadline=? WHERE id=?').run('2000-01-01T00:00:00Z',id);assert.equal((await api('GET',`/api/lessons/${id}`,'student')).status,423);assert.equal((await api('GET','/uploads/deadline-only.pdf','student')).status,403);assert.equal((await api('POST','/api/homework','student',homework(id))).status,423);assert.equal((await api('POST',`/api/lessons/${id}/progress`,'student',{watched_seconds:2,duration_seconds:4})).status,423);const reopen=await api('POST',`/api/lessons/${id}/reopen`,'teacher',{student_id:ids.student});assert.equal(reopen.status,200);assert.equal((await api('GET',`/api/lessons/${id}`,'student')).status,200);assert.equal((await api('GET','/uploads/deadline-only.pdf','student')).status,200);});
 await t.test('private library grants and revocation affect the actual file',async()=>{assert.equal((await api('GET',`/api/library/books/${ids.book}`,'other')).status,403);assert.equal((await api('POST',`/api/library/books/${ids.book}/access`,'teacher',{target_type:'student',target_id:ids.otherStudent})).status,201);assert.equal((await api('GET','/uploads/demo-guide.pdf','other')).status,200);const grant=db.prepare('SELECT id FROM library_book_access WHERE book_id=? AND target_id=? AND target_type=?').get(ids.book,ids.otherStudent,'student');assert.equal((await api('DELETE',`/api/library/books/${ids.book}/access/${grant.id}`,'teacher')).status,200);assert.equal((await api('GET','/uploads/demo-guide.pdf','other')).status,403);});
 await t.test('AI missing key fails honestly; lesson context cannot escape assignment',async()=>{assert.equal((await api('GET','/api/capabilities')).data.ai,false);assert.equal((await api('POST','/api/ai-assistant','student',{question:'Объясни тему',lesson_id:ids.lesson})).status,503);assert.equal((await api('POST','/api/ai-assistant','other',{question:'Объясни тему',lesson_id:ids.lesson})).status,403);assert.equal((await api('GET','/api/rtc-config','student')).status,200);});
 await t.test('WebSocket classroom: authorize, join, raise hand, signal, deny outsider, end',async()=>{const teacher=await connect('teacher');let reply=waitMessage(teacher,'room-created');teacher.send(JSON.stringify({type:'create-room',group_ids:[ids.group],title:'Test class'}));const room=(await reply).room_id;const student=await connect('student');reply=waitMessage(student,'room-state');student.send(JSON.stringify({type:'join-room',room_id:room}));await reply;reply=waitMessage(teacher,'hand-raised');student.send(JSON.stringify({type:'raise-hand',room_id:room}));assert.equal((await reply).user_id,ids.student);reply=waitMessage(student,'offer');teacher.send(JSON.stringify({type:'offer',room_id:room,to_user_id:ids.student,payload:{type:'offer',sdp:'test'}}));assert.equal((await reply).from_user_id,ids.teacher);reply=waitMessage(teacher,'screen-share-started');student.send(JSON.stringify({type:'screen-share-start',room_id:room,stream_id:'demo-screen'}));assert.equal((await reply).scope,'teacher-only');reply=waitMessage(teacher,'screen-share-stopped');student.send(JSON.stringify({type:'screen-share-stop',room_id:room}));await reply;const outsider=await connect('other');reply=waitMessage(outsider,'error');outsider.send(JSON.stringify({type:'join-room',room_id:room}));assert.match((await reply).error,/Нет доступа/);reply=waitMessage(student,'room-ended');teacher.send(JSON.stringify({type:'end-room',room_id:room}));await reply;assert.equal(db.prepare('SELECT status FROM video_rooms WHERE id=?').get(room).status,'ended');});
 await t.test('completed lesson remains accessible after replay past its deadline',async()=>{
   const id=ids.lessons[1];
   assert.equal((await api('POST',`/api/lessons/${id}/progress`,'student',{watched_seconds:95,duration_seconds:100})).status,200);
   db.prepare("UPDATE lesson_progress SET completed_at='2020-01-01 10:00:00',updated_at='2020-01-01 10:00:00' WHERE lesson_id=?").run(id);
   db.prepare("UPDATE lessons SET deadline='2020-01-02T00:00:00Z' WHERE id=?").run(id);
   assert.equal((await api('POST',`/api/lessons/${id}/progress`,'student',{watched_seconds:100,duration_seconds:100})).status,200);
   assert.equal((await api('GET',`/api/lessons/${id}`,'student')).status,200);
   assert.equal(db.prepare('SELECT completed_at FROM lesson_progress WHERE lesson_id=?').get(id).completed_at,'2020-01-01 10:00:00');
 });
 await t.test('lesson edits preserve shared files and allow clearing description; rejected uploads leave no files',async()=>{
   const form=new FormData();form.set('playlist_id',String(ids.course));form.set('title','Shared material');form.set('description','Clear this');
   const lesson=await api('POST','/api/lessons','teacher',form);assert.equal(lesson.status,201);
   db.prepare('UPDATE lessons SET material_path=? WHERE id=?').run('/uploads/demo-guide.pdf',lesson.data.id);
   const edit=new FormData();edit.set('description','');edit.set('material',new Blob(['Replacement notes']),'notes.txt');
   const updated=await api('PUT',`/api/lessons/${lesson.data.id}`,'teacher',edit);assert.equal(updated.status,200);assert.equal(updated.data.description,'');
   assert.equal(fs.existsSync(path.join(UPLOADS,'demo-guide.pdf')),true);
   assert.equal((await api('DELETE',`/api/lessons/${lesson.data.id}`,'teacher')).status,200);
   assert.equal(fs.existsSync(path.join(UPLOADS,path.basename(updated.data.material_path))),false);
   assert.equal((await api('GET','/uploads/demo-guide.pdf','student')).status,200);
   const before=fs.readdirSync(UPLOADS).sort();const bad=new FormData();bad.set('playlist_id','-1');bad.set('title','Rejected');bad.set('material',new Blob(['Unused file']),'unused.txt');
   assert.equal((await api('POST','/api/lessons','teacher',bad)).status,403);assert.deepEqual(fs.readdirSync(UPLOADS).sort(),before);
 });
 await t.test('operator import cannot create privileged accounts; password reset enforces role boundary',async()=>{
   const form=new FormData();form.set('file',new Blob(['ФИО,Логин,Роль,Пароль\nИмпорт тест,import.student,student,Test-Import-2026!\nЗапрещено,import.admin,admin,Test-Import-2026!']),'users.csv');
   const imported=await api('POST','/api/users/import','operator',form);assert.equal(imported.status,200);
   assert.ok(db.prepare('SELECT id FROM users WHERE username=?').get('import.student'));
   assert.equal(db.prepare('SELECT id FROM users WHERE username=?').get('import.admin'),undefined);
   assert.equal((await api('POST','/api/password-reset-request',null,{username:'demo.admin'})).status,200);
   const request=db.prepare("SELECT id FROM password_reset_requests WHERE user_id=? AND status='pending'").get(ids.admin);
   assert.equal((await api('GET','/api/admin/password-reset-requests','operator')).data.some(r=>r.id===request.id),false);
   assert.equal((await api('POST',`/api/admin/password-reset-requests/${request.id}/resolve`,'operator',{})).status,403);
   assert.equal((await api('DELETE',`/api/admin/password-reset-requests/${request.id}`,'operator')).status,403);
   assert.equal((await api('GET','/api/me','admin')).status,200);
   assert.equal((await api('POST','/api/password-reset-request',null,{username:'import.student'})).status,200);
   const reset=db.prepare("SELECT id FROM password_reset_requests WHERE username='import.student'").get();
   const resolved=await api('POST',`/api/admin/password-reset-requests/${reset.id}/resolve`,'operator',{});assert.equal(resolved.status,200);
   assert.equal((await api('POST','/api/login',null,{username:'import.student',password:resolved.data.new_password})).status,200);
 });
 await t.test('schedule validates times and assignments and supports edit/delete',async()=>{
   const entry={group_id:ids.group,teacher_id:ids.teacher,playlist_id:ids.course,day_of_week:2,start_time:'10:00',end_time:'11:00',room:'A2'};
   assert.equal((await api('POST','/api/schedule','operator',{...entry,end_time:'09:00'})).status,400);
   assert.equal((await api('POST','/api/schedule','operator',{...entry,day_of_week:9})).status,400);
   const created=await api('POST','/api/schedule','operator',entry);assert.equal(created.status,201);
   assert.equal((await api('PUT',`/api/schedule/${created.data.id}`,'operator',{end_time:'09:00'})).status,400);
   const edit=await api('PUT',`/api/schedule/${created.data.id}`,'operator',{room:'A3',teacher_id:null,playlist_id:null});assert.equal(edit.status,200);assert.equal(edit.data.teacher_id,null);assert.equal(edit.data.room,'A3');
   assert.equal((await api('GET','/api/schedule','student')).data.some(r=>r.id===created.data.id),true);
   assert.equal((await api('DELETE',`/api/schedule/${created.data.id}`,'operator')).status,200);
 });
 await t.test('quiz authoring is validated and failed edits are atomic',async()=>{
   const count=db.prepare('SELECT COUNT(*) n FROM quizzes').get().n;
   for(const questions of [{bad:true},[],[null],[{question_text:'Invalid',options:[{option_text:'A'},{option_text:'B'}]}]]){
     const f=new FormData();f.set('title','Invalid quiz');f.set('questions',JSON.stringify(questions));assert.equal((await api('POST','/api/quizzes','teacher',f)).status,400);
   }
   assert.equal(db.prepare('SELECT COUNT(*) n FROM quizzes').get().n,count);
   const questions=[{question_text:'2+2?',options:[{option_text:'4',is_correct:true},{option_text:'5',is_correct:false}]}];
   const f=new FormData();f.set('title','New quiz');f.set('questions',JSON.stringify(questions));const created=await api('POST','/api/quizzes','teacher',f);assert.equal(created.status,201);
   const invalid=new FormData();invalid.set('title','Must roll back');invalid.set('questions','[null]');assert.equal((await api('PUT',`/api/quizzes/${created.data.id}`,'teacher',invalid)).status,400);
   const actual=await api('GET',`/api/quizzes/${created.data.id}`,'teacher');assert.equal(actual.data.title,'New quiz');assert.equal(actual.data.questions.length,1);
   questions[0].question_image_path='/uploads/demo-guide.pdf';const stolen=new FormData();stolen.set('questions',JSON.stringify(questions));assert.equal((await api('PUT',`/api/quizzes/${created.data.id}`,'teacher',stolen)).status,400);
   assert.equal((await api('DELETE',`/api/quizzes/${created.data.id}`,'teacher')).status,200);
 });
 await t.test('grade notifications are delivered and isolated; library collections retain access rules',async()=>{
   const gradeId=db.prepare("SELECT id FROM grades WHERE student_id=? AND lesson_id=? AND control_type='weekly'").get(ids.student,ids.lesson).id;
   const notices=await api('GET','/api/notifications','student');const grade=notices.data.notifications.find(n=>n.related_grade_id===gradeId);assert.ok(grade);assert.match(grade.message,/88/);
   assert.equal((await api('POST',`/api/notifications/${grade.id}/read`,'other',{})).status,403);
   assert.equal((await api('POST',`/api/notifications/${grade.id}/read`,'student',{})).status,200);
   assert.equal((await api('POST','/api/notifications/read-all','student',{})).status,200);assert.equal((await api('GET','/api/notifications','student')).data.unread,0);
   const collection=await api('POST','/api/library/playlists','teacher',{title:'Reading list'});assert.equal(collection.status,201);
   assert.equal((await api('POST',`/api/library/playlists/${collection.data.id}/books`,'teacher',{book_id:ids.book})).status,201);
   assert.equal((await api('GET',`/api/library/playlists/${collection.data.id}`,'student')).data.books.length,1);
   assert.equal((await api('GET',`/api/library/playlists/${collection.data.id}`,'other')).data.books.length,0);
   assert.equal((await api('PUT','/api/settings/public-url','admin',{url:'javascript:alert(1)'})).status,400);
 });
 await t.test('spreadsheet export/template and quiz CSV preserve nonadjacent answer columns',async()=>{
   const XLSX=require('xlsx');
   for(const route of ['/api/users/export','/api/users/import-template']){
     const response=await fetch(base+route,{headers:{Authorization:'Bearer '+tokens.admin}});assert.equal(response.status,200);
     const workbook=XLSX.read(Buffer.from(await response.arrayBuffer()),{type:'buffer'});assert.ok(workbook.SheetNames.length);
   }
   const lesson=ids.lessons[2];const form=new FormData();form.set('lesson_id',String(lesson));form.set('title','CSV quiz');
   form.set('file',new Blob(['Вопрос,A,B,C,D,Ответ\nСколько будет два плюс два?,3,,4,,C']),'quiz.csv');
   const imported=await api('POST','/api/quizzes/import','teacher',form);assert.equal(imported.status,201);
   const quiz=(await api('GET',`/api/quizzes/${imported.data.id}`,'teacher')).data;
   assert.equal(quiz.questions[0].options.find(o=>o.is_correct).option_text,'4');
   assert.equal((await api('DELETE',`/api/quizzes/${quiz.id}`,'teacher')).status,200);
 });
 await t.test('user/profile management, enrolment, assignment, access removal and course deletion',async()=>{
   const student=await api('POST','/api/users','operator',{username:'test.new.student',password:'New-Test-2026!',full_name:'Test student',role:'student'});assert.equal(student.status,201);
   const token=session(student.data.id);assert.equal((await api('PUT',`/api/users/${student.data.id}/profile`,token,{phone:'+77000000000',address:'Synthetic test'})).status,200);
   assert.equal((await api('GET',`/api/users/${student.data.id}/profile`,token)).data.address,'Synthetic test');
   assert.equal((await api('POST',`/api/groups/${ids.group}/students`,'operator',{student_id:student.data.id})).status,201);
   assert.equal((await api('POST',`/api/groups/${ids.group}/students`,'operator',{student_id:student.data.id})).status,409);
   const course=await api('POST','/api/playlists','teacher',{title:'Assignment test'});assert.equal(course.status,201);
   const assigned=await api('POST',`/api/groups/${ids.group}/teachers`,'operator',{teacher_id:ids.teacher,playlist_id:course.data.id});assert.equal(assigned.status,201);
   assert.equal((await api('GET','/api/playlists',token)).data.some(p=>p.id===course.data.id),true);
   assert.equal((await api('DELETE',`/api/groups/${ids.group}/teachers/${assigned.data.id}`,'operator')).status,200);
   assert.equal((await api('GET','/api/playlists',token)).data.some(p=>p.id===course.data.id),false);
   assert.equal((await api('DELETE',`/api/playlists/${course.data.id}`,'teacher')).status,200);
   assert.equal((await api('DELETE',`/api/groups/${ids.group}/students/${student.data.id}`,'operator')).status,200);
   assert.equal((await api('DELETE',`/api/users/${student.data.id}`,'admin')).status,200);
 });
 await t.test('deleting a lesson/course removes attached quizzes and files without dangling access',async()=>{
   for(const deleteCourse of [false,true]){
     const course=await api('POST','/api/playlists','teacher',{title:'Delete fixture'});
     const form=new FormData();form.set('playlist_id',String(course.data.id));form.set('title','Delete lesson');form.set('material',new Blob(['Temporary material']),'delete.txt');
     const lesson=await api('POST','/api/lessons','teacher',form);assert.equal(lesson.status,201);
     const quizForm=new FormData();quizForm.set('title','Attached quiz');quizForm.set('lesson_id',String(lesson.data.id));quizForm.set('questions',JSON.stringify([{question_text:'2+2?',options:[{option_text:'4',is_correct:true},{option_text:'5',is_correct:false}]}]));
     const quiz=await api('POST','/api/quizzes','teacher',quizForm);assert.equal(quiz.status,201);
     assert.equal((await api('DELETE',deleteCourse?`/api/playlists/${course.data.id}`:`/api/lessons/${lesson.data.id}`,'teacher')).status,200);
     assert.equal((await api('GET',`/api/quizzes/${quiz.data.id}`,'teacher')).status,404);
     assert.equal(fs.existsSync(path.join(UPLOADS,path.basename(lesson.data.material_path))),false);
   }
 });
 await t.test('teachers cannot read another teacher homework and grade records',async()=>{
   const teacher=await api('POST','/api/users','admin',{username:'test.other.teacher',password:'Other-Test-2026!',full_name:'Other teacher',role:'teacher'});assert.equal(teacher.status,201);
   const token=session(teacher.data.id);
   assert.deepEqual((await api('GET',`/api/homework/student/${ids.student}`,token)).data,[]);
   assert.deepEqual((await api('GET',`/api/grades/student/${ids.student}`,token)).data,[]);
 });
 await t.test('standalone quiz can be taken; stale, duplicate and foreign answers consume no attempts',async()=>{
   const quiz=await createQuiz();const question=quiz.questions[0];const option=question.options.find(o=>o.is_correct);
   assert.equal((await api('GET',`/api/quizzes/${quiz.id}`,'student')).status,200);
   const answer={question_id:question.id,selected_option_ids:[option.id]};
   for(const answers of [[answer,answer],[{...answer,question_id:-1}],[{...answer,selected_option_ids:[-1]}],[{...answer,selected_option_ids:[option.id,option.id]}]]) assert.equal((await api('POST',`/api/quizzes/${quiz.id}/submit`,'student',{answers})).status,400);
   assert.equal((await api('GET',`/api/quizzes/${quiz.id}/my-result`,'student')).data.attempts_used,0);
   const result=await api('POST',`/api/quizzes/${quiz.id}/submit`,'student',{answers:[answer]});assert.equal(result.status,200);assert.equal(result.data.percent,100);
   assert.equal((await api('GET','/api/quizzes/999999/my-result','student')).status,404);
 });
 await t.test('VR-only lessons enforce the same completion gate for quiz and homework as 2D lessons',async()=>{
   const {lesson}=await assessmentCourse(),quiz=await createQuiz(lesson.id);
   db.prepare('UPDATE lessons SET video_vr_path=? WHERE id=?').run('/uploads/demo-360.mp4',lesson.id);
   const answers=[{question_id:quiz.questions[0].id,selected_option_ids:[quiz.questions[0].options.find(o=>o.is_correct).id]}];
   assert.equal((await api('GET',`/api/quizzes/${quiz.id}`,'student')).status,403);
   assert.equal((await api('POST',`/api/quizzes/${quiz.id}/submit`,'student',{answers})).status,403);
   assert.equal((await api('POST','/api/homework','student',homework(lesson.id))).status,403);
   assert.equal((await api('POST',`/api/lessons/${lesson.id}/progress`,'student',{watched_seconds:100,duration_seconds:100})).status,200);
   assert.equal((await api('GET',`/api/quizzes/${quiz.id}`,'student')).status,200);
   assert.equal((await api('POST',`/api/quizzes/${quiz.id}/submit`,'student',{answers})).status,200);
   assert.equal((await api('POST','/api/homework','student',homework(lesson.id))).status,201);
 });
 await t.test('teacher mark survives quiz retake; repeated marking does not duplicate a journal cell',async()=>{
   const {lesson}=await assessmentCourse(),quiz=await createQuiz(lesson.id);
   const question=quiz.questions[0],option=question.options.find(o=>o.is_correct);
   const answers=[{question_id:question.id,selected_option_ids:[option.id]}];
   assert.equal((await api('POST',`/api/quizzes/${quiz.id}/submit`,'student',{answers})).status,200);
   const homeworkResult=await api('POST','/api/homework','student',homework(lesson.id));assert.equal(homeworkResult.status,201);
   const grade=await api('POST','/api/grades','teacher',{student_id:ids.student,lesson_id:lesson.id,value:78,comment:'Reviewed manually'});assert.equal(grade.status,200);
   assert.equal((await api('POST',`/api/quizzes/${quiz.id}/submit`,'student',{answers})).status,200);
   assert.equal(db.prepare('SELECT value FROM grades WHERE id=?').get(grade.data.id).value,78);
   const changed=await api('PUT',`/api/grades/${grade.data.id}`,'teacher',{value:81,comment:'Updated feedback'});assert.equal(changed.status,200);assert.equal(changed.data.graded_by,'teacher');
   const hw=db.prepare('SELECT * FROM homework_submissions WHERE id=?').get(homeworkResult.data.id);assert.equal(hw.grade,81);assert.equal(hw.comment,'Updated feedback');assert.ok(hw.graded_at);assert.equal(hw.teacher_overridden,1);
   assert.equal(db.prepare("SELECT COUNT(*) n FROM grades WHERE lesson_id=? AND student_id=? AND control_type='weekly'").get(lesson.id,ids.student).n,1);
 });
 await t.test('automatic session grade follows checkpoint edits and respects manual override',async()=>{
   const {lesson,course}=await assessmentCourse();
   assert.equal((await api('POST','/api/grades','teacher',{student_id:ids.student,lesson_id:lesson.id,value:80})).status,201);
   const mark=(type,value)=>api('POST','/api/grades/checkpoint','teacher',{student_id:ids.student,playlist_id:course.id,control_type:type,value});
   const cp1=await mark('checkpoint1',60);assert.equal(cp1.status,200);
   const cp2=await mark('checkpoint2',80);assert.equal(cp2.data.session_grade.value,70);
   const changed=await mark('checkpoint1',100);assert.equal(changed.data.session_grade.value,90);
   assert.equal((await api('PUT',`/api/grades/${cp2.data.grade.id}`,'teacher',{value:60})).status,200);
   const report=await api('GET',`/api/grades/my-report/${course.id}`,'student');assert.equal(report.data.session.value,80);
   assert.equal((await api('PUT',`/api/grades/${report.data.session.id}`,'teacher',{value:95})).status,200);
   await mark('checkpoint2',90);assert.equal((await api('GET',`/api/grades/my-report/${course.id}`,'student')).data.session.value,95);
   assert.equal((await api('GET',`/api/grades/my-report/${course.id}`,'other')).status,403);
   const unrelated=db.prepare("SELECT id FROM groups WHERE id!=? LIMIT 1").get(ids.group).id;
   assert.equal((await api('GET',`/api/grades/journal?playlist_id=${course.id}&group_id=${unrelated}`,'teacher')).status,403);
   assert.equal((await api('GET',`/api/grades/journal/export?playlist_id=${course.id}&group_id=${unrelated}`,'teacher')).status,403);
 });
 await t.test('classroom deduplicates groups and reconnects without leaving stale peers or closing the room',async()=>{
   const teacher=await connect('teacher');
   let reply=waitMessage(teacher,'error');teacher.send(JSON.stringify({type:'create-room',group_ids:[ids.group],title:{bad:true}}));await reply;
   reply=waitMessage(teacher,'room-created');teacher.send(JSON.stringify({type:'create-room',group_ids:[ids.group,ids.group],title:'Reconnect test'}));
   const room=(await reply).room_id;assert.equal(db.prepare('SELECT COUNT(*) n FROM video_room_groups WHERE room_id=?').get(room).n,1);
   const student=await connect('student');reply=waitMessage(student,'room-state');student.send(JSON.stringify({type:'join-room',room_id:room}));await reply;
   reply=waitMessage(teacher,'screen-share-started');student.send(JSON.stringify({type:'screen-share-start',room_id:room,scope:'all',stream_id:'old-screen'}));await reply;
   const replacement=await connect('student'),events=[];teacher.on('message',raw=>events.push(JSON.parse(raw).type));
   const closed=new Promise(resolve=>student.once('close',resolve));
   reply=waitMessage(replacement,'room-state');replacement.send(JSON.stringify({type:'join-room',room_id:room}));await reply;await closed;
   assert.deepEqual(events.slice(0,3),['screen-share-stopped','participant-left','participant-joined']);
   assert.equal(db.prepare('SELECT status FROM video_rooms WHERE id=?').get(room).status,'active');
   const nextTeacher=await connect('teacher'),teacherClosed=new Promise(resolve=>teacher.once('close',resolve));
   reply=waitMessage(nextTeacher,'room-state');nextTeacher.send(JSON.stringify({type:'join-room',room_id:room}));await reply;await teacherClosed;
   reply=waitMessage(nextTeacher,'hand-raised');replacement.send(JSON.stringify({type:'raise-hand',room_id:room}));assert.equal((await reply).user_id,ids.student);
   assert.equal(db.prepare('SELECT status FROM video_rooms WHERE id=?').get(room).status,'active');
   reply=waitMessage(replacement,'room-ended');nextTeacher.send(JSON.stringify({type:'end-room',room_id:room}));await reply;
 });
 await t.test('oversized WebSocket frame closes only its connection and keeps HTTP healthy',async()=>{
   const ws=await connect('student');const closed=new Promise(resolve=>ws.once('close',resolve));
   ws.send('x'.repeat(150000));await closed;
   assert.equal((await api('GET','/api/me','student')).status,200);
 });
 await t.test('rejected account edit preserves the original name and credentials',async()=>{
   const before=db.prepare('SELECT full_name,password_hash FROM users WHERE id=?').get(ids.student);
   assert.equal((await api('PUT',`/api/users/${ids.student}`,'admin',{full_name:'Should not save',password:'x'})).status,400);
   assert.equal((await api('PUT',`/api/users/${ids.student}`,'admin',{full_name:'   '})).status,400);
   assert.deepEqual(db.prepare('SELECT full_name,password_hash FROM users WHERE id=?').get(ids.student),before);
 });
 await t.test('quiz attempt limit is an integer and admin can attach a quiz to its author lesson',async()=>{
   for(const limit of ['1.5','2x','0','9007199254740992']){
     const form=new FormData();form.set('title','Invalid attempts');form.set('max_attempts',limit);
     assert.equal((await api('POST','/api/quizzes','teacher',form)).status,400);
   }
   const quiz=await createQuiz();const {lesson}=await assessmentCourse();
   const invalid=new FormData();invalid.set('max_attempts','1.5');
   assert.equal((await api('PUT',`/api/quizzes/${quiz.id}`,'teacher',invalid)).status,400);
   assert.equal(db.prepare('SELECT max_attempts FROM quizzes WHERE id=?').get(quiz.id).max_attempts,null);
   const attach=new FormData();attach.set('lesson_id',String(lesson.id));
   assert.equal((await api('PUT',`/api/quizzes/${quiz.id}`,'admin',attach)).status,200);
   assert.equal(db.prepare('SELECT lesson_id FROM quizzes WHERE id=?').get(quiz.id).lesson_id,lesson.id);
 });
 await require('./practice-workflows')(t,{api,db,ids,assessmentCourse});
 await require('./learning-workflows')(t,{api,db,ids,assessmentCourse,createQuiz,homework,UPLOADS});
 await t.test('logout revokes one session; password change revokes all earlier sessions',async()=>{const old=session(ids.student);assert.equal((await api('POST','/api/logout',old)).status,200);assert.equal((await api('GET','/api/me',old)).status,401);assert.equal((await api('GET','/api/me','student')).status,200);const r=await api('PUT','/api/me/credentials','student',{current_password:'Test-Student-Only-2026!',new_password:'New-Student-Test-2026!'});assert.equal(r.status,200);assert.equal((await api('GET','/api/me','student')).status,401);assert.equal((await api('GET','/api/me',r.data.token)).status,200);});
 await t.test('database backup is consistent and unknown APIs are JSON 404',async()=>{const backup=await api('POST','/api/admin/backups','admin',{});assert.equal(backup.status,201);assert.equal((await api('GET','/api/admin/backups','admin')).status,200);assert.equal((await api('GET','/api/missing','admin')).status,404);assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);});
 await t.test('certificates are issued only after completion and keep an immutable verifiable snapshot',async()=>{
   tokens.student=session(ids.student);tokens.teacher=session(ids.teacher);tokens.other=session(ids.otherStudent);tokens.admin=session(ids.admin);
   db.prepare('DELETE FROM lesson_progress WHERE student_id=? AND lesson_id IN (SELECT id FROM lessons WHERE playlist_id=?)').run(ids.student,ids.course);
   const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nWQAAAAASUVORK5CYII=';
   const template=await api('POST','/api/certificate/templates','teacher',{name:'Main certificate',playlist_id:ids.course,image_data:image,fields:{}});
   assert.equal(template.status,201);
   assert.equal((await api('POST','/api/certificates/issue','teacher',{student_id:ids.student,playlist_id:ids.course,template_id:template.data.id})).status,409);
   const insert=db.prepare('INSERT INTO lesson_progress(student_id,lesson_id,watched_seconds,duration_seconds,is_completed,completed_at) VALUES(?,?,?,?,1,CURRENT_TIMESTAMP)');
   for(const lessonId of ids.lessons.slice(0,3))insert.run(ids.student,lessonId,100,100);
   const issued=await api('POST','/api/certificates/issue','teacher',{student_id:ids.student,playlist_id:ids.course,template_id:template.data.id});
   assert.equal(issued.status,201);assert.match(issued.data.serial_number,/^EDU-\d{4}-[A-F0-9]{8}$/);
   const mine=await api('GET','/api/certificates/mine','student');assert.equal(mine.status,200);assert.ok(mine.data.some(item=>item.id===issued.data.id));
   db.prepare("INSERT INTO app_settings(key,value) VALUES('public_url',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run('https://portal.example.test');
   const rendered=await api('GET',`/api/certificates/${issued.data.id}/render-data`,'student');assert.equal(rendered.status,200);assert.match(rendered.data.verify_url,/^https:\/\/portal\.example\.test\//);
   assert.equal((await api('GET',`/api/certificates/${issued.data.id}/render-data`,'other')).status,403);
   const verified=await api('GET',`/api/certificates/verify/${issued.data.serial_number}?code=${issued.data.verification_code}`);
   assert.equal(verified.status,200);assert.equal(verified.data.valid,true);assert.equal(verified.data.teacher_name,'Александр · демо-преподаватель');
   db.prepare('DELETE FROM certificate_templates WHERE id=?').run(template.data.id);
   const snapshot=await api('GET',`/api/certificates/${issued.data.id}/render-data`,'student');assert.equal(snapshot.status,200);assert.equal(snapshot.data.image_data,image);
   assert.equal((await api('GET',`/api/certificates/verify/${issued.data.serial_number}?code=wrong`)).status,404);
 });

});
