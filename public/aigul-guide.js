'use strict';
// Shared, fixed navigation vocabulary. Neither page content nor AI replies are commands.
const AigulGuide = (() => {
  const all = ['student','teacher','operator','admin'], learners = ['student','teacher'];
  const catalog = {
    home: {roles:all, title:['Главная','Home','Басты бет'], aliases:'главная|главную|домой|начало|home|басты бет', help:['Начните с доступных разделов меню. Я могу открыть нужный раздел или объяснить, что в нём делать.','Start with the sections in your menu. I can open a section or explain how to use it.','Мәзірдегі қолжетімді бөлімнен бастаңыз. Қажетті бөлімді ашып, оны қалай пайдалану керегін түсіндіре аламын.']},
    playlists: {roles:learners, title:['Курсы','Courses','Курстар'], aliases:'курсы|курс|курсов|урок|уроки|уроков|courses|lessons|курстар|курстарды|сабақтар|сабақтарды', help:['Выберите курс и откройте урок. Внутри находятся материал, видео, тест и домашнее задание, если их добавил преподаватель.','Choose a course and open a lesson. Materials, videos, quizzes and homework appear when provided by the teacher.','Курсты таңдап, сабақты ашыңыз. Оқытушы қосқан материал, видео, тест және үй тапсырмасы сабақ ішінде болады.']},
    grades: {roles:learners, title:['Оценки','Grades','Бағалар'], aliases:'оценки|оценок|журнал|grades|gradebook|бағалар|бағаларды|баға', help:['Здесь показаны оценки и комментарии. Для уточнения оценки обратитесь к преподавателю. Я могу объяснить раздел, но не меняю оценки.','View grades and feedback here. Ask your teacher about a grade. I can explain this section but cannot change grades.','Мұнда бағалар мен пікірлер көрсетіледі. Бағаны нақтылау үшін оқытушыға жүгініңіз. Бөлімді түсіндіремін, бірақ бағаларды өзгертпеймін.']},
    quizzes: {roles:learners, title:['Тесты','Quizzes','Тесттер'], aliases:'тесты|тест|quizzes|quiz|tests|тесттер|тесттерді', help:['Откройте нужный тест и проверьте условия и число попыток. Начало и отправку попытки вы подтверждаете сами.','Open a quiz and check its rules and attempt limit. You choose when to start and submit an attempt.','Қажетті тестті ашып, шарттары мен әрекет санын тексеріңіз. Тестті бастау мен жауаптарды жіберуді өзіңіз растайсыз.']},
    schedule: {roles:all, title:['Расписание','Schedule','Сабақ кестесі'], aliases:'расписание|расписания|schedule|timetable|кесте|кестені|сабақ кестесі|сабақ кестесін', help:['В расписании найдите занятие по дате и группе. Ссылка на онлайн-занятие появляется, когда преподаватель его запускает.','Find a class by date and group. The online class link appears when the teacher starts the session.','Кестеден сабақты күні мен тобы бойынша табыңыз. Онлайн сабақ сілтемесі оқытушы сабақты бастағанда пайда болады.']},
    library: {roles:all, title:['Библиотека','Library','Кітапхана'], aliases:'библиотека|библиотеку|книги|library|books|кітапхана|кітапхананы|кітаптар|кітаптарды', help:['Найдите книгу по названию, откройте доступный материал или скачайте его. Доступ к книгам определяется вашей ролью и назначениями.','Search for a book, then open or download an available file. Access depends on your role and assignments.','Кітапты атауы бойынша тауып, қолжетімді материалды ашыңыз немесе жүктеңіз. Қолжетімділік рөліңіз бен тағайындауларға байланысты.']},
    profile: {roles:all, title:['Профиль','Profile','Профиль'], aliases:'профиль|аккаунт|profile|account|профильді', help:['В профиле можно проверить свои данные и изменить пароль. Заполните нужные поля и нажмите кнопку сохранения самостоятельно.','Review your details and change your password in your profile. Fill in the fields and save the changes yourself.','Профильде деректеріңізді тексеріп, құпиясөзді өзгертуге болады. Өрістерді толтырып, өзгертулерді өзіңіз сақтаңыз.']},
    homework: {roles:['teacher'], title:['Проверка работ','Review work','Жұмыстарды тексеру'], aliases:'проверка работ|проверку работ|проверка домашних|проверку домашних|работы студентов|homework|review work|жұмыстарды тексеру', help:['Выберите работу в очереди проверки, изучите файл и комментарий студента. Результат ИИ — подсказка; итоговую оценку выставляет преподаватель.','Select a submission and review the file and student note. AI feedback is advisory; the teacher assigns the final grade.','Кезектен жұмысты таңдап, файл мен студент пікірін қараңыз. ЖИ нәтижесі — көмекші ұсыныс, қорытынды бағаны оқытушы қояды.']},
    users: {roles:['operator','admin'], title:['Пользователи','Users','Пайдаланушылар'], aliases:'пользователи|пользователей|users|пайдаланушылар|пайдаланушыларды', help:['Найдите пользователя поиском и откройте его карточку. Изменение данных и доступов выполняется вручную в пределах вашей роли.','Search for a user and open their details. Account and access changes are made manually within your role permissions.','Пайдаланушыны іздеп, карточкасын ашыңыз. Деректер мен рұқсаттар рөліңізге сәйкес қолмен өзгертіледі.']},
    orgstructure: {roles:['operator','admin'], title:['Структура','Structure','Құрылым'], aliases:'структура|структуру|оргструктура|оргструктуру|structure|құрылым|құрылымды', help:['Здесь собраны факультеты, кафедры, специальности и группы. Выберите нужный уровень структуры для просмотра.','Browse faculties, departments, specialties and groups. Select the level of the structure you need.','Мұнда факультеттер, кафедралар, мамандықтар және топтар жинақталған. Қажетті құрылым деңгейін таңдаңыз.']},
    faculties: {roles:['operator'], title:['Факультеты','Faculties','Факультеттер'], aliases:'факультеты|факультет|faculties|факультеттер|факультеттерді', help:['Выберите факультет, чтобы посмотреть связанные кафедры и специальности.','Select a faculty to view its departments and specialties.','Кафедралар мен мамандықтарды көру үшін факультетті таңдаңыз.']},
    groups: {roles:['operator'], title:['Группы','Groups','Топтар'], aliases:'группы|группу|groups|топтар|топтарды', help:['Выберите группу, чтобы посмотреть её состав и назначения. Изменения подтверждаются кнопками в разделе.','Select a group to view members and assignments. Confirm any changes using the section controls.','Құрамы мен тағайындауларын көру үшін топты таңдаңыз. Өзгертулер бөлімдегі түймелермен расталады.']},
    performance: {roles:['operator','admin'], title:['Успеваемость','Performance','Үлгерім'], aliases:'успеваемость|performance|үлгерім|үлгерімді', help:['Выберите группу и период для просмотра результатов обучения.','Choose a group and period to review learning results.','Оқу нәтижелерін көру үшін топ пен кезеңді таңдаңыз.']},
    stats: {roles:['admin'], title:['Статистика','Statistics','Статистика'], aliases:'статистика|статистику|statistics|статистиканы', help:['Здесь показаны сводные показатели портала. Уточняйте отдельные записи в соответствующих разделах.','View portal totals here. Find individual records in their respective sections.','Мұнда порталдың жиынтық көрсеткіштері берілген. Жеке жазбаларды тиісті бөлімдерден қараңыз.']},
    system: {roles:['admin'], title:['Система','System','Жүйе'], aliases:'система|систему|настройки|settings|system|жүйе|жүйені|баптаулар', help:['Здесь находятся настройки портала, резервные копии и журнал действий. Создание, восстановление и изменение настроек выполняет администратор.','Find portal settings, backups and the audit log here. Administrators carry out backup, restore and configuration actions.','Мұнда портал баптаулары, сақтық көшірмелер және әрекеттер журналы бар. Көшіру, қалпына келтіру және баптауды әкімші орындайды.']},
    'ai-helper': {roles:['teacher'], title:['Помощь преподавателю','Teacher assistant','Оқытушы көмекшісі'], aliases:'помощь преподавателю|помощник преподавателя|teacher assistant|оқытушы көмекшісі', help:['Выберите задачу для подготовки плана, сводки или текста. Проверьте ответ ИИ перед использованием.','Choose a task to draft a plan, summary or text. Review AI output before using it.','Жоспар, қорытынды немесе мәтін дайындау тапсырмасын таңдаңыз. ЖИ жауабын қолданар алдында тексеріңіз.']},
    labs: {roles:learners, page:'labs.html', title:['Лаборатория','Labs','Зертхана'], aliases:'ar|ар|лаборатория|лабораторию|лаборатории|практикумы|практикум|labs|lab|laboratory|зертхана|зертхананы', help:['Выберите предмет и практикум либо 3D-модель. Изменяйте параметры, проверяйте результат и формулируйте вывод. Камера и VR включаются отдельными кнопками.','Choose a subject activity or 3D model. Change parameters, check the result and write your conclusion. Camera and VR modes have separate start buttons.','Пән практикумын немесе 3D-модельді таңдаңыз. Параметрлерді өзгертіп, нәтижені тексеріп, қорытынды жасаңыз. Камера мен VR бөлек түймелермен қосылады.']},
    assistant: {roles:learners, page:'ar-assistant.html', title:['Учебный диалог','Learning chat','Оқу диалогы'], aliases:'учебный диалог|чат|ar помощник|ар помощник|learning chat|chat|оқу диалогы', help:['В учебном диалоге можно разобрать тему, выбрать материал и задать вопрос по снимку. Фото отправляется только после вашего выбора и отправки.','Use the learning chat to explore a topic, choose a material or ask about an image. An image is sent only when you choose and submit it.','Оқу диалогында тақырыпты талдап, материалды таңдап, сурет бойынша сұрақ қоюға болады. Сурет тек өзіңіз таңдап, жібергенде жолданады.']},
    vr: {roles:learners, title:['VR-уроки','VR lessons','VR сабақтар'], aliases:'vr|виар|вр|vr уроки|vr урок|виртуальная реальность|виртуальную реальность|vr сабақтар', help:['Откройте курс и урок с VR-видео, затем «Открыть 360° / VR». В плеере нажмите «Настройка очков»: там проверка совместимости и инструкции подключения.','Open a course and a lesson with a VR video, then choose “Open 360° / VR”. Select “Headset setup” in the player to check compatibility and connection instructions.','Курстағы VR-видеосы бар сабақты ашып, «360° / VR ашу» түймесін басыңыз. Плеердегі көзілдірікті баптау бөлімінде үйлесімділік пен қосылу нұсқаулығы бар.']}
  };
  const special = {
    lesson:['Откройте вкладку «Материал», «Тест» или «Д/З». Перед переходом в другой раздел завершите работу в этом окне.','Open Materials, Quiz or Homework. Finish working in this window before navigating elsewhere.','«Материал», «Тест» немесе «Үй тапсырмасы» қойындысын ашыңыз. Басқа бөлімге өтпес бұрын осы терезедегі жұмысты аяқтаңыз.'],
    'submit-work':['Откройте нужный урок → «Д/З». Прикрепите PDF или Word, добавьте комментарий и нажмите «Отправить работу». Дождитесь подтверждения.','Open the lesson → Homework. Attach a PDF or Word file, add a note and select Submit work. Wait for confirmation.','Қажетті сабақтан «Үй тапсырмасы» қойындысын ашыңыз. PDF немесе Word файлын тіркеп, пікір қосып, жұмысты жіберіңіз. Растауды күтіңіз.'],
    practice:['Прочитайте цель и шаги, ответьте на вопросы и запишите собственный вывод. Отправку результата вы подтверждаете сами.','Read the goal and steps, answer the questions and write your own conclusion. You choose when to submit the result.','Мақсат пен қадамдарды оқып, сұрақтарға жауап беріңіз және өз қорытындыңызды жазыңыз. Нәтижені жіберуді өзіңіз растайсыз.'],
    'practice-editor':['Заполните цель, шаги и вопросы практикума. Проверьте задание перед сохранением; несохранённые изменения могут потеряться при уходе.','Fill in the activity goal, steps and questions. Review before saving; unsaved changes may be lost when leaving.','Практикум мақсатын, қадамдары мен сұрақтарын толтырыңыз. Сақтау алдында тексеріңіз; беттен шықсаңыз, сақталмаған өзгерістер жоғалуы мүмкін.']
  };
  const teacherHelp = {
    grades:['Выберите группу и курс в журнале. Проверьте работы и внесите оценки вручную. Итоговую оценку и её изменение подтверждает преподаватель.','Select a group and course in the gradebook. Review submissions and enter grades yourself. The teacher confirms final grades and any changes.','Журналдан топ пен курсты таңдаңыз. Жұмыстарды тексеріп, бағаларды өзіңіз енгізіңіз. Қорытынды баға мен оның өзгерісін оқытушы растайды.'],
    quizzes:['Создайте тест или откройте существующий. Добавьте вопросы и варианты ответов, отметьте правильные и проверьте настройки перед сохранением.','Create a quiz or open an existing one. Add questions and answer options, mark correct answers and review the settings before saving.','Тест жасаңыз немесе бар тестті ашыңыз. Сұрақтар мен жауап нұсқаларын қосып, дұрыс жауаптарды белгілеңіз және сақтау алдында баптауларды тексеріңіз.'],
    playlists:['Выберите или создайте курс, затем добавьте урок. В уроке можно подготовить материалы, видео, тест и практикум. Сохранение и публикацию заданий подтверждайте самостоятельно.','Choose or create a course, then add a lesson. Prepare lesson materials, video, a quiz and an activity. Confirm saving and publishing tasks yourself.','Курсты таңдаңыз немесе жасаңыз, содан кейін сабақ қосыңыз. Сабақ материалдарын, видеоны, тест пен практикумды дайындаңыз. Сақтау мен жариялауды өзіңіз растаңыз.']
  };
  const text = (value,lang='ru') => value?.[{ru:0,en:1,kk:2}[lang] ?? 0] || '';
  const available = role => Object.keys(catalog).filter(id=>catalog[id].roles.includes(role));
  const home = role => ({student:'home',teacher:'playlists',operator:'orgstructure',admin:'users'})[role];
  const destination = (id,role) => !available(role).includes(id)?null:catalog[id].page||`${role}.html#${id==='home'?home(role):id==='vr'?'playlists':id}`;
  const help = (id,role,lang) => text((role==='teacher'&&teacherHelp[id]) || special[id] || (available(role).includes(id)?catalog[id].help:catalog.home.help),lang);
  const normalize = value => String(value||'').normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}'’\s-]/gu,' ').replace(/\s+/g,' ').trim();
  function parse(value,role){
    if(/https?:|javascript:|\/\/|www\./i.test(String(value)))return {type:'manual'};
    let input=normalize(value).replace(/^(?:(?:эй|hey) )?(?:айгуль|айгүл|айгул|aigul)(?: |$)/,'').replace(/^(?:пожалуйста|please) /,'');
    if(!input)return {type:'empty'};
    const nav=/^(?:открой(?:те)?|покажи(?:те)?|перейди(?:те)?|переключись|запусти(?:те)?|можешь открыть|open|show(?: me)?|go to|take me to|аш|көрсет)(?: |$)/.test(input)||/(?:^| )(?:аш|ашшы|ашыңыз|көрсет|көрсетші|көрсетіңіз)$/.test(input);
    if(/(?:^| )(?:не|нет|not|don't|don’t|ашпа|ашпаңыз|өтпе)(?: |$)/.test(input)&&/откр|покаж|перей|open|show|ашпа|өтпе/.test(input))return {type:'negated'};
    if(/^(?:удал|отправ|измени|поменя|постав|выстав|создай|сохрани|оплат|сброс|delete|submit|save|change|create|send|pay|reset|жой|өзгерт|жібер|сақта)/.test(input))return {type:'manual'};
    if(/^(?:закрой(?:те)? (?:айгуль|помощника)|close (?:aigul|assistant)|айгүлді жап)$/.test(input))return {type:'close'};
    if(!nav && learners.includes(role) && /домашн|сдать|отправить работу|submit.*(?:work|homework)|үй тапсырма/.test(input))return {type:'help',id:role==='teacher'?'homework':'submit-work'};
    if(!nav && /парол|password|құпиясөз/.test(input))return {type:'help',id:'profile'};
    if(!nav && /как.*(?:vr|виар|очк)|подключ.*(?:vr|очк)|how.*(?:vr|headset)|көзілдірік/.test(input))return {type:'help',id:'vr'};
    if(/^(?:помоги|помощь|что здесь делать|что на этой странице|как здесь работать|help|help me|көмектес|көмек)$/.test(input))return {type:'help'};
    if(/^(?:что ты умеешь|что умеешь|что можешь|what can you do|не істей аласың)$/.test(input))return {type:'menu'};
    const matches=Object.entries(catalog).filter(([,entry])=>new RegExp('(?:^| )(?:'+entry.aliases+')(?: |$)','u').test(input));
    const exact=matches.some(([,entry])=>new RegExp('^(?:'+entry.aliases+')$','u').test(input));
    if(nav||exact){const allowed=matches.map(([id])=>id).filter(id=>available(role).includes(id));if(matches.length>1&&allowed.length)return {type:'choose',ids:allowed};if(allowed.length===1)return {type:'navigate',id:allowed[0]};return {type:matches.length?'unavailable':'menu'};}
    if(matches.length===1&&available(role).includes(matches[0][0])&&/как|где|how|where|қалай|қайда/.test(input))return {type:'help',id:matches[0][0]};
    return {type:'question'};
  }
  class Voice {
    constructor({Recognition,onText,onState,timeout=20000}){Object.assign(this,{Recognition,onText,onState,timeout});this.generation=0;}
    start(lang){if(this.current||!this.Recognition)return;const generation=++this.generation;
      try{const recognition=new this.Recognition();this.current=recognition;recognition.lang={ru:'ru-RU',en:'en-US',kk:'kk-KZ'}[lang]||'ru-RU';recognition.continuous=false;recognition.interimResults=false;
        recognition.onresult=event=>{if(generation!==this.generation)return;const value=event.results?.[0]?.[0]?.transcript?.trim();this.stop();if(value)this.onText(value);else this.onState('no-speech');};
        recognition.onerror=event=>{if(generation!==this.generation)return;this.stop();this.onState(event.error||'error');};
        recognition.onend=()=>{if(generation!==this.generation)return;this.stop();this.onState('no-speech');};
        recognition.onaudiostart=()=>{if(generation!==this.generation)return;this.state='listening';this.onState('listening');};
        this.state='requesting';this.onState('requesting');this.timer=setTimeout(()=>{if(generation!==this.generation)return;this.stop();this.onState('timeout');},this.timeout);recognition.start();
      }catch{this.stop();this.onState('error');}
    }
    finish(){if(!this.current)return;this.state='processing';this.onState('processing');try{this.current.stop();}catch{this.stop();this.onState('error');}}
    stop(){this.generation++;clearTimeout(this.timer);const current=this.current;this.current=null;this.state='idle';if(current){try{current.abort();}catch{}this.onState('idle');}}
  }
  class Speaker {
    constructor({synthesis,Utterance,onChange=()=>{}}){Object.assign(this,{synthesis,Utterance,onChange});this.current=null;}
    speak(text,language='ru'){
      if(!this.synthesis||!this.Utterance)return;this.stop();
      const line=new this.Utterance(text);line.lang={ru:'ru-RU',en:'en-US',kk:'kk-KZ'}[language]||'ru-RU';this.current=line;
      const finished=()=>{if(this.current!==line)return;this.current=null;this.onChange(false);};line.onend=line.onerror=finished;
      this.onChange(true);try{this.synthesis.speak(line);}catch{this.stop();}
    }
    stop(){const line=this.current;if(!line)return;this.current=null;line.onend=line.onerror=null;try{this.synthesis.cancel();}catch{}this.onChange(false);}
  }
  class HelpRequest {
    constructor(request,timeout=55000){this.request=request;this.timeout=timeout;this.generation=0;}
    async send(payload){
      if(this.controller)throw Object.assign(new Error('busy'),{status:409});
      const generation=++this.generation,controller=new AbortController();this.controller=controller;
      this.timer=setTimeout(()=>controller.abort(),this.timeout);
      try{const result=await this.request(payload,controller.signal);return generation===this.generation?result:null;}
      catch(error){if(generation!==this.generation)return null;throw error;}
      finally{if(generation===this.generation){clearTimeout(this.timer);this.controller=null;}}
    }
    cancel(){this.generation++;clearTimeout(this.timer);this.controller?.abort();this.controller=null;}
  }
  return {catalog,available,destination,home,help,text,parse,Voice,Speaker,HelpRequest};
})();
if(typeof module!=='undefined')module.exports=AigulGuide;
