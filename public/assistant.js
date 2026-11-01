'use strict';
(() => {
  try { document.documentElement.dataset.theme = localStorage.getItem('appTheme') === 'dark' ? 'dark' : 'light'; } catch {}
  const $ = id => document.getElementById(id), token = sessionStorage.getItem('token');
  let user; try { user = JSON.parse(sessionStorage.getItem('user') || 'null'); } catch {}
  if (!token || !user || !['student', 'teacher'].includes(user.role)) { location.replace('index.html'); return; }
  const requestedLessonId = Number(new URLSearchParams(location.search).get('lesson_id')) || null;
  let lessonId = requestedLessonId;
  const draftKey = lesson => `edu-chat-question:${user.id}` + (lesson ? ':lesson:' + lesson : '');
  let key = draftKey(requestedLessonId);
  let history=[],threadId=null,pendingQuestion=null,threadVersion=0,listVersion=0,loadingThread=false,closed=false;
  try {pendingQuestion=JSON.parse(localStorage.getItem(key)||'null');if(pendingQuestion){$('question').value=pendingQuestion.question||'';threadId=pendingQuestion.thread_id||null;pendingQuestion.imageVersion=pendingQuestion.hasImage?null:0;}}catch{}
  let avatar, surfaceAR, recognition, request, attachment = null, attachmentVersion = 0, aiAvailable = true, cameraState = 'idle', facing = 'environment';
  $('backLink').href = user.role + '.html' + (lessonId ? '?lesson_id=' + lessonId : '#playlists');
  document.querySelector('.xr-brand').href = user.role + '.html';
  const headers = {'Content-Type': 'application/json', Authorization: 'Bearer ' + token};
  const status = text => $('chatStatus').textContent = text;
  const camera = new AssistantCamera({video: $('cameraVideo'), mediaDevices: navigator.mediaDevices, secure: window.isSecureContext, onState(state, message) {
    cameraState = state;
    $('cameraStage').classList.toggle('is-live', state === 'live');
    $('cameraStage').classList.toggle('camera-error', state === 'error');
    $('cameraStatus').textContent = state === 'live' ? '● Камера включена' : state === 'pending' ? 'Ожидание разрешения' : '3D-пространство';
    $('cameraHelp').textContent = message;
    $('startCamera').textContent = state === 'pending' ? 'Отменить' : state === 'live' ? 'Выключить камеру' : state === 'error' ? 'Повторить запуск' : 'Включить камеру';
    $('flipCamera').hidden = state !== 'live';
    $('captureFrame').disabled = state !== 'live' || !!request;
  }});
  function saveQuestion(value){try{if(value)localStorage.setItem(key,JSON.stringify(value));else localStorage.removeItem(key);}catch{status('Не удалось сохранить вопрос на устройстве');}}
  function add(role, text, store = true, sources=[]) {
    const el=document.createElement('article');el.className='chat-message '+role;
    const label=document.createElement('span');label.className='message-author';label.textContent=window.eduTranslate?.(role==='user'?'Вы':'Айгуль')||(role==='user'?'Вы':'Айгуль');
    const body=document.createElement('div');if(role==='assistant')EduAIText.render(body,text);else body.textContent=text;el.append(label,body);
    if(sources.length){const links=document.createElement('div');links.className='source-links';for(const source of sources){if(!/^\/(?:uploads|api)\//.test(source.url)&&!/^student\.html\?lesson_id=\d+$/.test(source.url)&&!/^teacher\.html\?lesson_id=\d+$/.test(source.url))continue;const link=document.createElement('a');link.href=source.url;link.target='_blank';link.rel='noopener';link.textContent='['+source.id+'] '+source.title+(source.page?' · стр. '+source.page:'');links.append(link);}el.append(links);}
    $('messages').append(el);$('messages').scrollTop=$('messages').scrollHeight;if(store)history.push({role,content:text,sources});
  }
  async function threadList(){const version=++listVersion,rows=await eduRequest('/api/ai/threads');if(closed||version!==listVersion)return;const select=$('threadSelect');select.replaceChildren(new Option('Новый диалог',''));for(const row of rows){const option=new Option(row.title,row.id);option.setAttribute('data-user-content','');select.add(option);}select.value=threadId||'';}
  async function loadThread(id,preservePending=false){
    const version=++threadVersion;loadingThread=true;setBusy(!!request);
    try{
      const thread=await eduRequest('/api/ai/threads/'+id);if(closed||version!==threadVersion)return false;
      if(preservePending&&requestedLessonId&&Number(thread.lesson_id)!==requestedLessonId){threadId=null;pendingQuestion=null;$('question').value='';return false;}
      const lesson=thread.lesson_id?await eduRequest('/api/lessons/'+thread.lesson_id):null;if(closed||version!==threadVersion)return false;
      threadId=id;lessonId=thread.lesson_id;history=thread.messages;render();$('threadSelect').value=id;
      $('backLink').href=user.role+'.html'+(lessonId?'?lesson_id='+lessonId:'');$('chatContext').textContent=lesson?.title||'Учебный помощник';$('lessonContext').textContent=lesson?.title||'Учебный помощник';
      if(!preservePending){key=draftKey(lessonId);pendingQuestion=null;saveQuestion({question:$('question').value,thread_id:id});}return true;
    }catch(error){if(!closed&&version===threadVersion){$('threadSelect').value=threadId||'';throw error;}return false;}
    finally{if(version===threadVersion){loadingThread=false;if(!closed)setBusy(!!request);}}
  }
  $('threadSelect').onchange=async()=>{if(request)return;clearImage();const id=$('threadSelect').value;if(!id){$('clearChat').click();return;}try{if(await loadThread(id))status('История загружена с сервера');}catch(error){status(error.message);}};
  $('question').addEventListener('input',()=>saveQuestion({question:$('question').value,thread_id:threadId}));
  function render() { $('messages').replaceChildren(); if (history.length) history.forEach(m => add(m.role, m.content, false, m.sources||[])); else add('assistant', eduTranslate('Привет! Я Айгуль, ваш учебный помощник. Объясню тему, разберу пример или помогу проверить знания. С чего начнём?'), false); }
  function setBusy(busy) {
    $('sendQuestion').disabled = busy||loadingThread; $('question').disabled=busy||loadingThread;$('voiceButton').disabled=busy||loadingThread||!recognition;$('threadSelect').disabled=busy;$('bookSelect').disabled=busy||loadingThread; $('cancelAnswer').hidden = !busy;
    $('messages').setAttribute('aria-busy', String(busy));
    $('captureFrame').disabled = busy || cameraState !== 'live';
    $('uploadImage').disabled = $('removeImage').disabled = busy;
    if (avatar) avatar.state = busy ? 'thinking' : 'idle';
    $('robotStatus').textContent = busy ? 'Думаю над вашим вопросом…' : 'Рядом, чтобы помочь разобраться.';
  }
  function cancel() { const current = request; request = null; current?.abort(); setBusy(false); }
  async function init() {
    const version=threadVersion;
    try {
      const r = await fetch('/api/me', {headers,signal:AbortSignal.timeout(15000)});if(closed)return;
      if (r.status === 401 || r.status === 403) { sessionStorage.clear(); location.replace('index.html'); return; }
      if (!r.ok) throw new Error('Сервер временно недоступен. Обновите страницу.');
      const capsResponse = await fetch('/api/capabilities',{signal:AbortSignal.timeout(15000)});if(closed)return;
      if (!capsResponse.ok) throw new Error('Не удалось проверить подключение AI.');
      aiAvailable = !!(await capsResponse.json()).ai;
      $('enterSurfaceAR').hidden = !(window.isSecureContext && navigator.xr && await navigator.xr.isSessionSupported('immersive-ar').catch(() => false));
      if (!aiAvailable) { $('capabilityStatus').textContent = 'AI пока не подключён администратором. 3D-помощник и камера доступны.'; status('AI пока не подключён администратором.'); }
      const books=await eduRequest('/api/ai/materials');for(const book of books){const option=new Option(book.title,book.id);option.setAttribute('data-user-content','');$('bookSelect').add(option);}
      await threadList();if(closed||version!==threadVersion)return;if(threadId){try{await loadThread(threadId,true);}catch{threadId=null;}}
      if (lessonId) {
        const contextVersion=threadVersion,r = await fetch('/api/lessons/' + lessonId, {headers,signal:AbortSignal.timeout(15000)}), lesson = await r.json();if(closed||contextVersion!==threadVersion)return;
        if (!r.ok) throw new Error(lesson.error || 'Не удалось открыть урок');
        $('lessonContext').textContent = lesson.title; $('chatContext').textContent = lesson.title;
      }
    } catch (error) { if(!closed){$('capabilityStatus').textContent = error.message; status(error.message);} }
  }
  function mode(ar) {
    $('modeSelection').hidden = true; $('workspace').hidden = false; $('changeMode').hidden = false;
    $('cameraStage').hidden = !ar; $('workspace').classList.toggle('with-camera', ar); render();
    if (ar) {
      if (!avatar) {
        try { avatar = new AigulAvatar($('robotStage')); $('avatarFallback').hidden = true; }
        catch { $('avatarFallback').hidden = false; $('robotStatus').textContent = '3D недоступно в этом браузере. Камера и диалог работают с 2D-помощником.'; }
      }
      avatar?.fit();
    } else { camera.stop(); $('question').focus(); }
  }
  $('chooseChat').onclick = () => mode(false); $('chooseAR').onclick = () => mode(true);
  $('changeMode').onclick = () => {
    cancel();camera.stop(); clearImage(); recognition?.abort(); window.speechSynthesis?.cancel(); surfaceAR?.end(); avatar?.dispose(); avatar = null;
    $('workspace').hidden = true; $('modeSelection').hidden = false; $('changeMode').hidden = true;
  };
  $('startCamera').onclick = () => cameraState === 'pending' || cameraState === 'live' ? camera.stop() : camera.start(facing);
  $('flipCamera').onclick = () => { facing = facing === 'environment' ? 'user' : 'environment'; camera.start(facing); };
  function clearImage() {
    attachmentVersion++; attachment = null; $('imageAttachment').hidden = true;
    $('imagePreview').removeAttribute('src'); $('imageFile').value = '';
  }
  function attach(image) {
    attachmentVersion++; attachment = image; $('imagePreview').src = image; $('imageAttachment').hidden = false;
    status('Снимок выбран. Добавьте вопрос и нажмите «Отправить», чтобы передать его в Gemini.');
    $('question').focus();
  }
  $('captureFrame').onclick = () => { try { attach(EduVision.capture($('cameraVideo'))); } catch (e) { status(e.message); } };
  $('uploadImage').onclick = () => $('imageFile').click();
  $('imageFile').onchange = async () => {
    const version = ++attachmentVersion, file = $('imageFile').files[0]; if (!file) return;
    try { const image = await EduVision.fromFile(file); if (version === attachmentVersion && !request) attach(image); }
    catch (e) { if (version === attachmentVersion) status(e.message); }
  };
  $('removeImage').onclick = () => { clearImage(); status('Снимок убран. В Gemini будет отправлен только текст.'); };
  $('enterSurfaceAR').onclick = async () => {
    if (!avatar) { status('Для размещения в пространстве нужен браузер с поддержкой 3D.'); return; }
    camera.stop(); $('enterSurfaceAR').disabled = true;
    surfaceAR = new ImmersiveAR(avatar, {overlay:$('surfaceOverlay'), status:$('surfaceStatus')});
    $('surfaceReset').onclick = () => surfaceAR.reset();
    $('surfaceExit').onclick = () => surfaceAR.end();
    try { await surfaceAR.start(); } catch (e) { status(e.message); } finally { $('enterSurfaceAR').disabled = false; }
  };
  document.querySelectorAll('[data-visual-question]').forEach(button => button.onclick = () => {
    if (request) return;
    $('question').value = eduTranslate(button.dataset.visualQuestion);
    if (!attachment && cameraState === 'live') $('captureFrame').click();
    else if (!attachment) { status('Сначала сделайте снимок или добавьте фото.'); $('uploadImage').focus(); }
    else $('question').focus();
  });
  $('robotScale').oninput = () => { if (avatar) avatar.size = Number($('robotScale').value); };
  $('resetRobot').onclick = () => { avatar?.reset(); $('robotScale').value = '1'; };
  let dragging = false, lastX = 0;
  $('robotStage').onpointerdown = e => { dragging = true; lastX = e.clientX; $('robotStage').setPointerCapture(e.pointerId); };
  $('robotStage').onpointermove = e => { if (!dragging || !avatar) return; avatar.angle += (e.clientX - lastX) * .012; lastX = e.clientX; };
  $('robotStage').onpointerup = $('robotStage').onpointercancel = () => dragging = false;
  $('robotStage').onkeydown = e => {
    if (!avatar || !['ArrowLeft', 'ArrowRight', 'Home'].includes(e.key)) return;
    e.preventDefault(); if (e.key === 'Home') $('resetRobot').click(); else avatar.angle += e.key === 'ArrowLeft' ? -.15 : .15;
  };
  function speak(text) {
    if (!$('speakAnswers').checked || !window.speechSynthesis) return;
    window.speechSynthesis.cancel(); const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = /[әғқңөұүһі]/i.test(text) ? 'kk-KZ' : /[а-я]/i.test(text) ? 'ru-RU' : 'en-US';
    utterance.onstart = () => { if (avatar) avatar.state = 'speaking'; };
    utterance.onend = utterance.onerror = () => { if (avatar) avatar.state = request ? 'thinking' : 'idle'; };
    window.speechSynthesis.speak(utterance);
  }
  $('speakAnswers').disabled = !window.speechSynthesis;
  $('speakAnswers').onchange = () => { if (!$('speakAnswers').checked) { window.speechSynthesis?.cancel(); if (avatar) avatar.state = 'idle'; } };
  $('clearChat').onclick = () => { threadVersion++;loadingThread=false;cancel(); clearImage(); history=[];threadId=null;pendingQuestion=null;$('question').value='';saveQuestion(null);$('threadSelect').value='';render();window.speechSynthesis?.cancel();status('Начат новый диалог. Предыдущий доступен в истории.'); };
  $('cancelAnswer').onclick = () => { cancel(); status('Ожидание остановлено. Ответ может сохраниться в истории.'); };
  async function send() {
    if (request||loadingThread||closed) return;
    const image = attachment;
    const question = $('question').value.trim() || (image ? eduTranslate('Объясни, что на снимке, и помоги разобраться в учебной теме.') : ''); if (!question) return;
    if (!aiAvailable) { status('AI ещё не подключён администратором.'); return; }
    threadVersion++; // A late startup response must not replace an active conversation.
    const bookId=Number($('bookSelect').value)||null;
    const displayedQuestion = (image ? '[Со снимком; изображение не сохраняется]\n' : '') + question;
    if(history.at(-1)?.role!=='user'||history.at(-1)?.content!==displayedQuestion)add('user',displayedQuestion);
    $('question').value=question;recognition?.abort();saveQuestion({question,thread_id:threadId});
    const controller = new AbortController(); request = controller; setBusy(true); status('Айгуль готовит ответ…');
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 55000);
    try {
      if(!threadId){const thread=await eduRequest('/api/ai/threads',{method:'POST',signal:controller.signal,body:JSON.stringify({lesson_id:lessonId})});if(request!==controller)return;threadId=thread.id;}
      if (request !== controller || controller.signal.aborted) return;
      const requestId=pendingQuestion?.question===question&&pendingQuestion?.thread_id===threadId&&(pendingQuestion?.book_id||null)===bookId&&pendingQuestion?.imageVersion===attachmentVersion?pendingQuestion.request_id||crypto.randomUUID():crypto.randomUUID();pendingQuestion={question,thread_id:threadId,request_id:requestId,imageVersion:attachmentVersion,book_id:bookId};saveQuestion({...pendingQuestion,imageVersion:null,hasImage:!!image});
      const r = await fetch('/api/ai/ask', {method: 'POST', headers, signal: controller.signal, body: JSON.stringify({question, image:image||undefined, thread_id:threadId,request_id:requestId,book_id:bookId||undefined})});
      const data = await r.json(); if (request !== controller) return;
      if (!r.ok) throw new Error(data.error || 'Не удалось получить ответ');
      if (typeof data.answer !== 'string' || !data.answer.trim()) throw new Error('AI вернул пустой ответ. Попробуйте ещё раз.');
      add('assistant',data.answer,true,data.sources||[]);$('question').value='';clearImage();pendingQuestion=null;saveQuestion(null);status(data.sources?.length?'Ответ содержит ссылки на материалы':image?'Снимок разобран. Проверьте выводы ИИ по учебнику.':'Для этого ответа нет подтверждённых ссылок на материалы курса.');speak(data.answer);threadList().catch(()=>{});
    } catch (error) {
      if (request !== controller) return;
      status(timedOut ? 'Ответ задерживается. Попробуйте ещё раз.' : error.message || 'Не удалось связаться с сервером.');
      if (!$('question').value) $('question').value = question;
    } finally { clearTimeout(timer); if (request === controller) { request = null; setBusy(false); } }
  }
  $('chatForm').onsubmit = e => { e.preventDefault(); send(); };
  $('question').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } };
  document.querySelectorAll('[data-question]').forEach(b => b.onclick = () => { if (request) return; $('question').value = eduTranslate(b.dataset.question); send(); });
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { $('voiceButton').disabled = true; $('voiceButton').title = 'Голосовой ввод не поддерживается этим браузером'; }
  else {
    recognition = new SR(); recognition.lang = {ru:'ru-RU',kk:'kk-KZ',en:'en-US'}[i18nGetLang()]||'ru-RU'; recognition.interimResults = false;
    recognition.onresult = e => { $('question').value = e.results[0][0].transcript; status('Речь распознана. Проверьте текст и нажмите «Отправить».'); };
    recognition.onerror = e => status(e.error === 'not-allowed' ? 'Микрофон не разрешён. Введите вопрос текстом.' : 'Не удалось распознать речь. Повторите или введите текст.');
    recognition.onend = () => $('voiceButton').textContent = 'Микрофон';
    $('voiceButton').onclick = () => { try { recognition.lang={ru:'ru-RU',kk:'kk-KZ',en:'en-US'}[i18nGetLang()]||'ru-RU';recognition.start(); $('voiceButton').textContent = 'Слушаю…'; status('Браузер распознаёт вашу речь.'); } catch { recognition.stop(); } };
  }
  addEventListener('pagehide', () => { closed=true;threadVersion++;camera.stop(); clearImage(); cancel(); surfaceAR?.end(); recognition?.abort(); window.speechSynthesis?.cancel(); avatar?.dispose(); avatar = null; });
  addEventListener('pageshow', e => { if(e.persisted&&closed)location.reload(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { camera.stop('Камера выключена, пока вкладка скрыта. Нажмите «Включить камеру», чтобы продолжить.'); recognition?.abort(); window.speechSynthesis?.cancel(); }
  });
  init();
})();
