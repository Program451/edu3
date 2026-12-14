'use strict';
// VR classroom: the student stands at a desk, Aigul teaches the lesson topic at the board.
AFRAME.registerComponent('aigul-teacher', {
  init() { this.speaking = false; this.base = 0; this.cam = new AFRAME.THREE.Vector3(); this.me = new AFRAME.THREE.Vector3(); },
  tick(time) {
    const o = this.el.object3D, t = time / 1000, camera = this.el.sceneEl.camera; if (!camera) return;
    o.position.y = this.base + .12 + Math.sin(t * 1.6) * .04;
    camera.getWorldPosition(this.cam); o.getWorldPosition(this.me);
    const yaw = Math.atan2(this.cam.x - this.me.x, this.cam.z - this.me.z);
    o.rotation.y += (yaw - o.rotation.y) * .05;
    o.rotation.z = this.speaking ? Math.sin(t * 7) * .05 : Math.sin(t * .9) * .015;
  }
});

(() => {
  const $ = id => document.getElementById(id), token = sessionStorage.getItem('token');
  let user; try { user = JSON.parse(sessionStorage.getItem('user') || 'null'); } catch {}
  if (!token || !user || !['student', 'teacher'].includes(user.role)) { location.replace('index.html?next=' + encodeURIComponent(location.pathname + location.search)); return; }
  const params = new URLSearchParams(location.search), lessonId = Number(params.get('lesson_id')) || null;
  $('backLink').href = user.role + '.html' + (lessonId ? '?lesson_id=' + lessonId : '');
  $('labLink').href = 'ar-pc.html' + (lessonId ? '?lesson_id=' + lessonId : '');
  const scene = $('classScene'), T = AFRAME.THREE;
  const status = text => { $('status').textContent = text; };
  let board, slides = [], index = 0, mode = 'intro', quizCard = null, busy = null, lesson = {title: params.get('topic') || 'Устройство компьютера', description: ''};
  const tutor = new XRKit.Tutor({lessonId, title: 'VR-класс'}), panels = [], clickTargets = [];

  const FALLBACK = [
    {title: 'Что такое компьютер', body: 'Компьютер — устройство, которое получает данные, обрабатывает их по программе, хранит и показывает результат. Запомните цепочку: ввод → обработка → хранение → вывод. Клавиатура — ввод, процессор — обработка, SSD — хранение, монитор — вывод.'},
    {title: 'Процессор — «мозг»', body: 'Процессор (CPU) выполняет команды программ: складывает, сравнивает, переносит данные. Он делает миллиарды операций в секунду. Чтобы не перегреться, на нём стоит кулер с термопастой.'},
    {title: 'Два вида памяти', body: 'Оперативная память (ОЗУ) — быстрый «рабочий стол»: в ней то, с чем компьютер работает прямо сейчас, и она очищается при выключении. SSD — «шкаф»: хранит файлы и систему даже без питания.'},
    {title: 'Плата, видеокарта, питание', body: 'Материнская плата соединяет все детали в одну систему. Видеокарта строит изображение и ускоряет графику и ИИ. Блок питания превращает ток из розетки в напряжения 12, 5 и 3,3 В.'},
    {title: 'Попробуйте сами', body: 'Откройте AR-лабораторию: наведите телефон на стол, и перед вами появится системный блок. Разберите его руками по шагам — как настоящий мастер, — а потом соберите обратно на время.'}
  ];

  function button(parent, text, {width = .36, height = .12, onClick, color = '#173a5e'} = {}) {
    const panel = new XRKit.TextPanel(T, {width: 512, height: Math.round(512 * height / width), worldWidth: width, radius: 44, background: color}).label(text, {size: .42});
    const el = document.createElement('a-entity'); el.classList.add('clickable'); parent.append(el);
    const ready = () => { el.setObject3D('mesh', panel.mesh); panel.mesh.userData.onClick = onClick; clickTargets.push(panel.mesh); };
    el.hasLoaded ? ready() : el.addEventListener('loaded', ready, {once: true});
    el.addEventListener('click', () => onClick?.());
    el.addEventListener('mouseenter', () => el.object3D.scale.setScalar(1.08)); el.addEventListener('mouseleave', () => el.object3D.scale.setScalar(1));
    panels.push(panel); return {el, panel};
  }
  let roomLife = null, chalkCache = null;
  // Chalkboard surface with dust and old smudges, rendered once and reused for every slide.
  function chalkboard(ctx, w, h) {
    if (!chalkCache) {
      chalkCache = document.createElement('canvas'); chalkCache.width = w; chalkCache.height = h; const g = chalkCache.getContext('2d');
      const grad = g.createRadialGradient(w * .5, h * .45, 50, w * .5, h * .5, w * .7); grad.addColorStop(0, '#2a5a49'); grad.addColorStop(1, '#1b3f33'); g.fillStyle = grad; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(230,240,235,${.015 + Math.random() * .03})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 120 + Math.random() * 380, 30 + Math.random() * 90, Math.random() * 3, 0, 7); g.fill(); }
      for (let i = 0; i < 14000; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * .05})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    }
    ctx.drawImage(chalkCache, 0, 0);
  }
  AFRAME.registerComponent('classroom-life', {tick() { roomLife?.update(); }});

  function buildRoom() {
    // Soft shadows on desktops; standalone headsets and phones skip them to hold frame rate.
    const light = /Android|iPhone|iPad|OculusBrowser|Quest|Pico|Mobile/i.test(navigator.userAgent);
    if (!light) { scene.renderer.shadowMap.enabled = true; scene.renderer.shadowMap.type = T.PCFSoftShadowMap; }
    const room = ClassroomScene.build(T, {shadows: !light}); $('room').setObject3D('mesh', room.group); roomLife = room; $('room').setAttribute('classroom-life', '');

    board = new XRKit.TextPanel(T, {width: 2048, height: 1000, worldWidth: 4.5, background: '#1f4a3d', border: '', radius: 4, color: '#eef7f1', paint: chalkboard});
    $('board').setObject3D('mesh', board.mesh); board.material.transparent = false; board.material.depthWrite = true; panels.push(board);
    const tag = new XRKit.TextPanel(T, {width: 512, height: 128, worldWidth: .7, radius: 50}).label('Айгуль ✦ учитель', {size: .38}); $('aigulName').setObject3D('mesh', tag.mesh); panels.push(tag);

    const controls = $('controls');
    [['◀ Назад', () => go(-1)], ['Далее ▶', () => go(1)], ['↻ Повторить', repeat], ['? Проверь меня', quiz], ['🎤 Вопрос', voiceToggle]].forEach(([text, fn], i) => {
      const b = button(controls, text, {width: .3, height: .11, onClick: fn, color: i === 1 ? '#2563eb' : '#173a5e'}); b.el.setAttribute('position', `${(i - 2) * .33} 0 0`);
    });
    quizCard = [0, 1, 2].map(i => { const b = button($('quizButtons'), '—', {width: 1.4, height: .2, onClick: () => answer(i), color: '#24476b'}); b.el.setAttribute('position', `${(i - 1) * 1.5} 0 0`); return b; });
    setQuizButtons(false);
    buildRobot();
  }
  function buildRobot() {
    const aigul = $('aigul'), model = document.createElement('a-entity'); aigul.append(model);
    aigul.setAttribute('aigul-teacher', '');
    model.addEventListener('model-loaded', () => {
      const obj = model.getObject3D('mesh'), size = new T.Box3().setFromObject(obj).getSize(new T.Vector3()); const s = 1.35 / Math.max(size.y, .001);
      model.object3D.scale.setScalar(s); const box3 = new T.Box3().setFromObject(obj); model.object3D.position.y -= box3.min.y;
    }, {once: true});
    model.addEventListener('model-error', fallbackRobot, {once: true});
    model.setAttribute('gltf-model', '#robotModel');
    function fallbackRobot() {
      model.remove(); const add = (tag, attrs) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); aigul.append(e); };
      add('a-sphere', {radius: .38, position: '0 .55 0', scale: '1 1.15 .8', color: '#e9f4ff'}); add('a-sphere', {radius: .34, position: '0 1.15 0', scale: '1.25 .9 .85', color: '#e9f4ff'});
      add('a-sphere', {radius: .27, position: '0 1.14 .1', scale: '1.2 .75 .6', color: '#071b30'});
      for (const x of [-.12, .12]) add('a-sphere', {radius: .04, position: `${x} 1.17 .26`, scale: '.8 1.4 .4', color: '#82ffe2', material: 'shader: flat'});
    }
  }
  function setQuizButtons(on) { $('quizButtons').setAttribute('visible', on); for (const b of quizCard || []) b.el.classList.toggle('clickable', on); }

  // ---------- teaching ----------
  function render(slide, eyebrow) { board.page({eyebrow, title: slide.title, body: slide.body, footer: slide.footer || 'Айгуль ✦  «Далее» — следующий шаг · «Проверь меня» — вопрос · «Вопрос» — спросить голосом'}); }
  function say(text) {
    if (!$('speakToggle').checked) return; const teacher = $('aigul').components['aigul-teacher'];
    XRKit.speak(text, {onStart: () => teacher && (teacher.speaking = true), onEnd: () => teacher && (teacher.speaking = false)});
  }
  function show(i, {speak = true} = {}) {
    if (!slides.length) return; index = Math.max(0, Math.min(slides.length - 1, i)); mode = 'lesson'; setQuizButtons(false);
    const s = slides[index]; render(s, `${lesson.title} · шаг ${index + 1} из ${slides.length}`);
    status(`Шаг ${index + 1} из ${slides.length}: ${s.title || 'объяснение'}`); if (speak) say(`${s.title}. ${s.body}`);
    $('prevStep').disabled = index === 0; $('nextStep').textContent = index === slides.length - 1 ? '✓ Проверь меня' : 'Далее ▶';
  }
  function go(delta) { if (mode !== 'lesson') { show(index, {speak: true}); return; } if (delta > 0 && index === slides.length - 1) { quiz(); return; } show(index + delta); }
  function repeat() { if (mode === 'lesson') show(index); else if (board) say(XRKit.plain(lastSpoken)); }
  let lastSpoken = '';
  async function withAI(label, question) {
    if (busy) return null; busy = new AbortController(); const timer = setTimeout(() => busy?.abort(), 55000);
    status(label); const teacher = $('aigul').components['aigul-teacher'];
    try { return await tutor.ask(question, {signal: busy.signal}); }
    catch (error) { status(error.name === 'AbortError' ? 'Айгуль отвечает слишком долго. Попробуйте ещё раз.' : error.message); return null; }
    finally { clearTimeout(timer); busy = null; if (teacher) teacher.speaking = false; }
  }
  async function prepare() {
    try { if (lessonId) { const l = await eduRequest('/api/lessons/' + lessonId); lesson = {title: l.title, description: l.description || ''}; } }
    catch (error) { status(error.message); }
    $('lessonTitle').textContent = lesson.title; document.title = lesson.title + ' · VR-класс';
    render({title: lesson.title, body: 'Привет! Я Айгуль, сегодня я ваш учитель. Устраивайтесь поудобнее — я готовлю объяснение темы. Через несколько секунд начнём.'}, 'Сегодня на уроке');
    const answer = await withAI('Айгуль готовит объяснение темы…', `Ты ведёшь урок в виртуальном классе у доски. Тема урока: «${lesson.title}».${lesson.description ? ' Описание урока: ' + lesson.description.slice(0, 1500) : ''}\nОбъясни тему ученику за 5 шагов, от простого к сложному. Формат строго: каждый шаг с новой строки в виде «1. Короткий заголовок — 2–3 простых предложения с примером из жизни». Без вступления, без заключения и без вопроса в конце.`);
    slides = answer ? XRKit.steps(answer, 6) : [];
    if (slides.length < 2) {
      const own = String(lesson.description || '').split(/(?<=[.!?])\s+/).filter(Boolean);
      slides = !lessonId || /компьют/i.test(lesson.title) || own.length < 2 ? FALLBACK : own.reduce((acc, s, i) => { const k = Math.floor(i / 3); (acc[k] ||= {title: `Часть ${k + 1}`, body: ''}).body += s + ' '; return acc; }, []);
      if (!answer) status('ИИ сейчас недоступен — показываю подготовленный конспект.');
    }
    slides = slides.map((s, i) => ({title: s.title || `Шаг ${i + 1}`, body: s.body}));
    show(0, {speak: false}); status('Урок готов. Нажмите «Далее» или наденьте VR-очки. Айгуль озвучит каждый шаг.');
  }
  async function quiz() {
    const answerText = await withAI('Айгуль придумывает вопрос…', `Составь один вопрос для самопроверки по теме «${lesson.title}» с тремя вариантами ответа, один правильный. Формат строго:\nВОПРОС: текст вопроса\nA) вариант\nB) вариант\nC) вариант\nОТВЕТ: буква`);
    let card = answerText && XRKit.quiz(answerText);
    if (!card) card = {question: 'Какая деталь хранит файлы, даже когда компьютер выключен?', options: [{key: 'A', text: 'Оперативная память'}, {key: 'B', text: 'SSD-накопитель'}, {key: 'C', text: 'Процессор'}], correct: 'B'};
    mode = 'quiz'; quizCard.card = card;
    render({title: card.question, body: card.options.map(o => `${o.key}) ${o.text}`).join('\n'), footer: 'Выберите ответ кнопками под доской'}, 'Проверь себя');
    card.options.forEach((o, i) => quizCard[i].panel.label(`${o.key}) ${o.text}`, {size: .3})); quizCard.forEach((b, i) => b.el.setAttribute('visible', i < card.options.length));
    setQuizButtons(true); lastSpoken = card.question + ' ' + card.options.map(o => o.key + '. ' + o.text).join('. '); say(lastSpoken); status('Вопрос на доске. Выберите A, B или C.');
  }
  function answer(i) {
    const card = quizCard.card; if (mode !== 'quiz' || !card?.options[i]) return; const ok = card.options[i].key === card.correct, right = card.options.find(o => o.key === card.correct);
    mode = 'result'; setQuizButtons(false);
    const text = ok ? 'Верно! Отличная работа.' : `Не совсем. Правильный ответ: ${right.key}) ${right.text}.`;
    render({title: ok ? '✓ Верно!' : '✗ Почти', body: `${card.question}\n\n${text}\n\nНажмите «Далее», чтобы вернуться к уроку, или «Проверь меня» для нового вопроса.`}, 'Результат'); lastSpoken = text; say(text); status(text);
  }
  async function ask(question) {
    const reply = await withAI('Айгуль думает над вопросом…', `${question}\n\n[Ученик спрашивает в VR-классе на уроке «${lesson.title}». Ответь как учитель у доски: 3–5 коротких предложений, без списков и LaTeX.]`);
    if (!reply) return; mode = 'answer'; setQuizButtons(false);
    render({title: question.slice(0, 90), body: XRKit.plain(reply).slice(0, 900), footer: '«Далее» — вернуться к уроку'}, 'Ответ Айгуль'); lastSpoken = reply; say(reply); status('Айгуль ответила на доске.');
  }

  // ---------- voice questions (server transcription, same as the Aigul widget) ----------
  let voice = null;
  async function setupVoice() {
    try {
      const caps = await fetch('/api/capabilities', {signal: AbortSignal.timeout(5000)}).then(r => r.json()); const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!caps.voice || !isSecureContext || !navigator.mediaDevices?.getUserMedia || !Ctx || !window.AudioWorkletNode || typeof AigulAudio === 'undefined') return;
      voice = new AigulAudio.Voice({mediaDevices: navigator.mediaDevices, AudioContext: Ctx, AudioWorkletNode: window.AudioWorkletNode,
        transcribe: async (audio, language, signal) => { const res = await fetch('/api/guide/transcribe', {method: 'POST', signal, headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + token}, body: JSON.stringify({audio: AigulAudio.base64(audio), language})}); if (!res.ok) throw Object.assign(Error('transcribe'), {status: res.status}); return res.json(); },
        onText: text => { status('Вы спросили: ' + text); ask(text); },
        onState: state => { $('voiceAsk').setAttribute('aria-pressed', String(state === 'listening')); status({listening: 'Слушаю… Задайте вопрос, я пойму, когда вы закончите.', processing: 'Распознаю вопрос…', 'no-speech': 'Не расслышала. Нажмите «Вопрос» и скажите ещё раз.', 'not-allowed': 'Нет доступа к микрофону.'}[state] || $('status').textContent); }});
    } catch {}
  }
  function voiceToggle() {
    if (!voice) { status('Голосовой ввод недоступен на этом сервере. Напишите вопрос в поле внизу.'); $('askInput').focus(); return; }
    speechSynthesis?.cancel(); if (voice.state === 'listening') voice.finish(); else voice.start((typeof i18nGetLang === 'function' && i18nGetLang()) || 'ru');
  }

  // ---------- VR ----------
  let pointer = null;
  async function checkVR() {
    try { if (isSecureContext && navigator.xr && await navigator.xr.isSessionSupported('immersive-vr')) { $('vrSupport').textContent = 'VR-очки доступны'; return; } } catch {}
    $('enterVR').disabled = true; $('vrSupport').textContent = isSecureContext ? 'Откройте эту страницу в браузере VR-очков (Meta Quest, Pico)' : 'Для VR нужен HTTPS';
  }
  $('enterVR').onclick = () => { speechSynthesis?.getVoices(); scene.enterVR().catch?.(() => status('Не удалось войти в VR.')); };
  scene.addEventListener('enter-vr', () => {
    const session = scene.renderer.xr.getSession(); if (!session) return;
    const gaze = $('gaze'); const controllers = [...session.inputSources].some(s => s.targetRayMode === 'tracked-pointer');
    if (!controllers) { gaze.setAttribute('visible', true); gaze.setAttribute('raycaster', 'enabled', true); }
    pointer = new XRKit.Pointer({THREE: T, renderer: scene.renderer, targets: () => clickTargets.filter(m => m.parent?.el?.classList.contains('clickable') !== false), onHit: hit => hit.object.userData.onClick?.(), rig: () => $('rig').object3D, accept: src => !!src.hand});
    pointer.attach(session); say(slides[index] ? `${slides[index].title}. ${slides[index].body}` : '');
  });
  scene.addEventListener('exit-vr', () => { pointer?.detach(); pointer = null; $('gaze').setAttribute('visible', false); $('gaze').setAttribute('raycaster', 'enabled', false); });
  scene.addEventListener('controllerconnected', () => { $('gaze').setAttribute('visible', false); $('gaze').setAttribute('raycaster', 'enabled', false); });

  // ---------- HTML controls ----------
  $('prevStep').onclick = () => go(-1); $('nextStep').onclick = () => go(1); $('repeatStep').onclick = repeat; $('quizMe').onclick = quiz; $('voiceAsk').onclick = voiceToggle;
  $('speakToggle').onchange = () => { if (!$('speakToggle').checked) speechSynthesis?.cancel(); };
  $('askForm').onsubmit = e => { e.preventDefault(); const q = $('askInput').value.trim(); if (!q) return; $('askInput').value = ''; ask(q); };
  document.addEventListener('keydown', e => { if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return; if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); });
  addEventListener('pagehide', () => { busy?.abort(); voice?.stop(); speechSynthesis?.cancel(); pointer?.detach(); panels.forEach(p => p.dispose()); });

  const start = () => { buildRoom(); prepare(); setupVoice(); checkVR(); };
  scene.hasLoaded ? start() : scene.addEventListener('loaded', start, {once: true});
})();
