'use strict';
const bcrypt=require('bcrypt'),fs=require('node:fs'),path=require('node:path');
function seedDemo(db,uploads,password){
 if(db.prepare("SELECT 1 FROM users WHERE username='demo.student'").get())throw new Error('Демонстрационные данные уже созданы');
 const ids={};const insertUser=db.prepare('INSERT INTO users (username,password_hash,full_name,role) VALUES (?,?,?,?)');
 const hash=bcrypt.hashSync(password,10);
 db.transaction(()=>{
   for(const [role,name] of Object.entries({student:'Дана · демо-студент',teacher:'Александр · демо-преподаватель',operator:'Деканат · демо',admin:'Администратор · демо'}))ids[role]=insertUser.run('demo.'+role,hash,name,role).lastInsertRowid;
   ids.otherStudent=insertUser.run('demo.other',hash,'Другой студент · демо','student').lastInsertRowid;
   ids.faculty=db.prepare('INSERT INTO faculties (name,description) VALUES (?,?)').run('Цифровые технологии','Демонстрационная структура для знакомства с платформой').lastInsertRowid;
   ids.department=db.prepare('INSERT INTO departments (name,faculty_id) VALUES (?,?)').run('Информационные системы',ids.faculty).lastInsertRowid;
   ids.specialty=db.prepare('INSERT INTO specialties (name,department_id) VALUES (?,?)').run('Программная инженерия',ids.department).lastInsertRowid;
   ids.group=db.prepare('INSERT INTO groups (name,faculty_id,specialty_id,course,curator_id) VALUES (?,?,?,?,?)').run('ИС-21 · демо',ids.faculty,ids.specialty,2,ids.teacher).lastInsertRowid;
   db.prepare('INSERT INTO group_students (group_id,student_id) VALUES (?,?)').run(ids.group,ids.student);
   ids.courses=[];ids.lessons=[];
   for(const [ci,title] of ['Знакомство с ЕдуПорталом','Архитектура программных систем','Данные и алгоритмы'].entries()){
     const pl=db.prepare('INSERT INTO playlists (title,description,teacher_id) VALUES (?,?,?)').run(title,['Ваш первый шаг: материалы, практика и обучение в 360°','От идеи до системы: связи, компоненты и понятные решения','Исследуйте данные и учитесь выбирать подходящий алгоритм'][ci],ids.teacher).lastInsertRowid;ids.courses.push(pl);
     db.prepare('INSERT INTO group_teachers (group_id,teacher_id,playlist_id) VALUES (?,?,?)').run(ids.group,ids.teacher,pl);
     for(let li=0;li<3;li++){
       const names=[['Навигация, материалы и первый результат','Пространственный урок: 360° и VR','Практика: ваш первый отчёт'],['Как устроена распределённая система','Компоненты и границы ответственности','Практика: схема взаимодействий'],['Модели и структуры данных','Как сравнивать алгоритмы','Практика: анализ задачи']];
       const lid=db.prepare('INSERT INTO lessons (playlist_id,title,description,order_index,material_path,video_vr_path) VALUES (?,?,?,?,?,?)').run(pl,names[ci][li],'Демонстрационный урок. Изучите материал, ответьте на вопросы и подготовьте краткий отчёт. Преподаватель может заменить содержание и загрузить собственные файлы.',li,'/uploads/demo-guide.pdf',ci===0&&li===1?'/uploads/demo-360.mp4':null).lastInsertRowid;ids.lessons.push(lid);
     }
   }
   ids.course=ids.courses[0];ids.lesson=ids.lessons[0];ids.vrLesson=ids.lessons[1];
   ids.quiz=db.prepare('INSERT INTO quizzes (title,teacher_id,playlist_id,lesson_id,control_type,max_attempts) VALUES (?,?,?,?,?,?)').run('Первый шаг · проверка знаний',ids.teacher,ids.course,ids.lesson,'lesson',2).lastInsertRowid;
   ids.question=db.prepare('INSERT INTO quiz_questions (quiz_id,question_text,order_index) VALUES (?,?,?)').run(ids.quiz,'Кто проверяет вашу практическую работу?',0).lastInsertRowid;
   ids.correct=db.prepare('INSERT INTO quiz_options (question_id,option_text,is_correct) VALUES (?,?,?)').run(ids.question,'Преподаватель курса',1).lastInsertRowid;
   db.prepare('INSERT INTO quiz_options (question_id,option_text,is_correct) VALUES (?,?,?)').run(ids.question,'Случайный посетитель портала',0);
   ids.book=db.prepare('INSERT INTO library_books (title,author,description,category,file_path,file_name,uploaded_by,access_mode) VALUES (?,?,?,?,?,?,?,?)').run('Путеводитель по цифровому кампусу','Команда ЕдуПортала','Демонстрационный материал для проверки читалки и прав доступа.','Учебные материалы','/uploads/demo-guide.pdf','campus-guide.pdf',ids.teacher,'private').lastInsertRowid;
   db.prepare('INSERT INTO library_book_access (book_id,target_type,target_id,granted_by) VALUES (?,?,?,?)').run(ids.book,'group',ids.group,ids.teacher);
   const collection=db.prepare('INSERT INTO library_playlists (title,description,owner_id) VALUES (?,?,?)').run('С чего начать','Материалы первого учебного модуля',ids.teacher).lastInsertRowid;
   db.prepare('INSERT INTO library_playlist_items (playlist_id,book_id) VALUES (?,?)').run(collection,ids.book);
   db.prepare('INSERT INTO schedule (group_id,playlist_id,teacher_id,day_of_week,start_time,end_time,room,subject_title) VALUES (?,?,?,?,?,?,?,?)').run(ids.group,ids.course,ids.teacher,1,'10:00','11:30','Онлайн','Введение в цифровой кампус');
   db.prepare('INSERT INTO notifications (user_id,type,title,message) VALUES (?,?,?,?)').run(ids.student,'system','Добро пожаловать в кампус','Это демонстрационные данные. Начните с первого курса, затем откройте библиотеку и помощницу Айгуль.');
 })();
 fs.mkdirSync(uploads,{recursive:true});
 for(const file of ['demo-guide.pdf','demo-360.mp4']){const source=path.join(__dirname,'../demo',file);if(fs.existsSync(source))fs.copyFileSync(source,path.join(uploads,file));}
 return ids;
}
module.exports={seedDemo};
