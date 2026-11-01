'use strict';
(async () => {
  const $ = id => document.getElementById(id), token = sessionStorage.getItem('token');
  let user; try { user = JSON.parse(sessionStorage.getItem('user') || 'null'); } catch {}
  if (!token || !user || !['student','teacher'].includes(user.role)) { location.replace('index.html?next='+encodeURIComponent(location.pathname+location.search)); return; }
  const params = new URLSearchParams(location.search), lessonId = Number(params.get('lesson_id')) || null;
  const headers = {Authorization:'Bearer ' + token};
  let scene, video, camera, lesson, lastSaved = 0, destroyed = false, loadTimer, connection, phoneView;
  let threadId, request, image, pendingQuestion;
  $('returnLesson').href = user.role + '.html' + (lessonId ? '?lesson_id=' + lessonId : '');
  const clock = t => Number.isFinite(t) ? `${Math.floor(t / 60)}:${Math.floor(t % 60).toString().padStart(2,'0')}` : '0:00';
  const hint = text => $('vrHint').textContent = text;
  if(typeof VRConnect!=='undefined')connection=new VRConnect({button:$('enterVR'),setup:$('vrSetup'),ready:()=>!!scene?.renderer&&scene.hasLoaded&&video?.readyState>=2,session:()=>scene?.renderer?.xr?.getSession()||null,enter:()=>{phoneView?.stop();toggleTutor(false);const pending=scene.enterVR();video.play().catch(()=>{});return pending;},phone:()=>{try{phoneView?.start();}catch(error){hint(error.message);}},onState:(state,message)=>{if(!destroyed)$('vrSupport').textContent=message;}});
  function toggleTutor(open) {
    $('vrTutor').hidden = !open; $('toggleTutor').setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('tutor-open',open);
    if (open) { video?.pause(); $('vrQuestion').focus(); } else $('toggleTutor').focus();
  }
  $('toggleTutor').onclick = () => toggleTutor($('vrTutor').hidden);
  $('closeTutor').onclick = () => toggleTutor(false);
  function addAnswer(role,text,sources=[]) {
    const article = document.createElement('article'); article.className = 'vr-answer ' + role;
    const label = document.createElement('strong'); label.textContent = role === 'user' ? 'Вы' : 'Айгуль';
    const content = document.createElement('div'); if(role==='assistant')EduAIText.render(content,text);else {content.textContent=text;content.setAttribute('data-user-content','');} article.append(label,content);
    for (const source of sources) {
      if (!/^\/uploads\/[\w.-]+(?:#page=\d+)?$/.test(source.url) && !/^(student|teacher)\.html\?lesson_id=\d+$/.test(source.url)) continue;
      const link = document.createElement('a'); link.href = source.url; link.target = '_blank'; link.rel = 'noopener'; link.textContent = '[' + source.id + '] ' + source.title; article.append(link);
    }
    $('vrAnswers').append(article); $('vrAnswers').scrollTop = $('vrAnswers').scrollHeight;
  }
  function clearFrame() { image = null; $('vrFramePreview').hidden = true; $('vrFrameImage').removeAttribute('src'); }
  $('removeVRFrame').onclick = clearFrame;
  $('captureVRFrame').onclick = () => {
    try { image = EduVision.capture(video); $('vrFrameImage').src = image; $('vrFramePreview').hidden = false; $('vrAIStatus').textContent = 'Кадр выбран. Он отправится только по кнопке «Спросить».'; }
    catch (error) { $('vrAIStatus').textContent = error.message; }
  };
  document.querySelectorAll('[data-vr-question]').forEach(button => button.onclick = () => { $('vrQuestion').value = eduTranslate(button.dataset.vrQuestion); $('vrQuestion').focus(); });
  $('vrQuestionForm').onsubmit = async event => {
    event.preventDefault(); if (request) return;
    const question = $('vrQuestion').value.trim() || (image ? eduTranslate('Объясни, что показано на кадре урока.') : ''); if (!question) return;
    const frame = image, position = clock(video?.currentTime || 0);
    const fullQuestion = `${question}\n\n[Момент видео: ${position}. ${frame ? 'Приложен один панорамный кадр.' : 'Кадр видео не приложен; не делай выводов о том, что сейчас показано.'}]`;
    if (fullQuestion.length > 4000) { $('vrAIStatus').textContent = 'Сократите вопрос до 3800 символов.'; return; }
    const controller = new AbortController(); request = controller;
    $('vrAsk').disabled = $('vrQuestion').disabled = $('captureVRFrame').disabled = $('removeVRFrame').disabled = true;
    document.querySelectorAll('[data-vr-question]').forEach(button=>button.disabled=true);
    $('vrAIStatus').textContent = 'Айгуль готовит объяснение…'; $('vrAnswers').setAttribute('aria-busy','true');
    addAnswer('user',question + ' · ' + position + (frame ? ' · со снимком' : ''));
    const timer = setTimeout(() => controller.abort(),55000);
    try {
      if (!threadId) { const thread = await eduRequest('/api/ai/threads',{method:'POST',signal:controller.signal,body:JSON.stringify({lesson_id:lessonId})});if(destroyed||controller.signal.aborted)return;threadId = thread.id; }
      const same = pendingQuestion?.question === fullQuestion && pendingQuestion?.image === frame;
      pendingQuestion = {question:fullQuestion,image:frame,request_id:same ? pendingQuestion.request_id : crypto.randomUUID()};
      const data = await eduRequest('/api/ai/ask',{method:'POST',signal:controller.signal,body:JSON.stringify({...pendingQuestion,thread_id:threadId})});
      if (destroyed) return;
      addAnswer('assistant',data.answer,data.sources); $('vrQuestion').value = ''; clearFrame(); pendingQuestion = null;
      $('vrAIStatus').textContent = data.sources?.length ? 'Ответ содержит ссылки на материалы урока.' : 'Проверьте объяснение ИИ по материалам урока.';
    } catch (error) { if (!destroyed) $('vrAIStatus').textContent = error.name === 'AbortError' ? 'Ответ задерживается. Попробуйте ещё раз; диалог доступен в истории Айгуль.' : error.message; }
    finally { clearTimeout(timer); request = null;if(!destroyed){$('vrAsk').disabled = $('vrQuestion').disabled = $('removeVRFrame').disabled = false;document.querySelectorAll('[data-vr-question]').forEach(button=>button.disabled=false);$('captureVRFrame').disabled = !video || video.readyState < 2; $('vrAnswers').setAttribute('aria-busy','false');} }
  };
  $('fullscreen').onclick = async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
    catch { hint('Полноэкранный режим не поддерживается. Просмотр доступен в окне.'); }
  };
  document.addEventListener('fullscreenchange',() => $('fullscreen').textContent = document.fullscreenElement ? 'Свернуть' : 'На весь экран');
  addEventListener('pagehide',() => { destroyed = true; connection?.close();phoneView?.close();clearTimeout(loadTimer); request?.abort(); clearFrame(); pendingQuestion = null; video?.pause(); if (video) { video.removeAttribute('src'); video.load(); } scene?.renderer?.xr?.getSession()?.end().catch(()=>{});scene?.pause(); scene?.renderer?.dispose(); });
  addEventListener('pageshow',event => { if (event.persisted && destroyed) location.reload(); });
  try {
    let url = params.get('file');
    if (lessonId) { lesson = await eduRequest('/api/lessons/' + lessonId);if(destroyed)return;url = lesson.video_vr_path; $('vrTitle').textContent = lesson.title; }
    else $('vrTitle').textContent = 'Панорамное видео';
    if (!url || !/^\/uploads\/[a-zA-Z0-9_.-]+$/.test(url)) throw new Error('Для этого урока ещё не загружено 360° видео. Вернитесь к уроку или задайте Айгуль вопрос по теме.');
    const access = await fetch(url,{method:'HEAD',headers,signal:AbortSignal.timeout(15000)});
    if(destroyed)return;
    if (!access.ok) throw new Error('Не удалось открыть видео. Проверьте доступ к уроку.');
    if (!window.AFRAME) throw new Error('Просмотрщик не загрузился. Обновите страницу.');
    scene = document.createElement('a-scene'); scene.setAttribute('embedded','');
    scene.setAttribute('xr-mode-ui','enterVREnabled:false;enterAREnabled:false');
    scene.setAttribute('webxr','referenceSpaceType:local;requiredFeatures:local;optionalFeatures:local-floor,bounded-floor');
    scene.setAttribute('renderer','colorManagement:true;antialias:true'); scene.setAttribute('device-orientation-permission-ui','enabled:false');
    const assets = document.createElement('a-assets'); video = document.createElement('video');
    video.id = 'panoramaVideo'; video.playsInline = true; video.crossOrigin = 'anonymous'; video.preload = 'auto'; video.volume = .7; assets.append(video); scene.append(assets);
    const sphere = document.createElement('a-videosphere'); sphere.setAttribute('src','#panoramaVideo'); sphere.setAttribute('rotation','0 -90 0'); scene.append(sphere);
    const rig = document.createElement('a-entity'); camera = document.createElement('a-camera'); camera.setAttribute('wasd-controls','enabled:false'); camera.setAttribute('look-controls','reverseMouseDrag:true'); rig.append(camera); scene.append(rig);
    // In-headset gaze and controller controls supplement the HTML toolbar.
    const gaze = document.createElement('a-cursor'); gaze.setAttribute('fuse','true'); gaze.setAttribute('fuse-timeout','1200'); gaze.setAttribute('raycaster','objects:.xr-action;enabled:false'); gaze.setAttribute('visible','false'); camera.append(gaze);
    const hud = document.createElement('a-entity'); hud.setAttribute('position','0 1.05 -1.6'); hud.setAttribute('visible','false'); rig.append(hud);
    const xrButtons = [];
    for (const [x,label,action] of [[-.825,'-10s',() => skip(-10)],[-.275,'PLAY / PAUSE',() => togglePlayback()],[.275,'+10s',() => skip(10)],[.825,'EXIT',()=>phoneView?.active?phoneView.stop():scene.exitVR()]]) {
      const button = document.createElement('a-plane'); button.classList.add('xr-action'); button.setAttribute('position',`${x} 0 0`); button.setAttribute('width','.5'); button.setAttribute('height','.22'); button.setAttribute('material','color:#12364b;shader:flat;opacity:.94'); button.setAttribute('text',`value:${label};align:center;width:1.4;color:#c5ffea`); button.addEventListener('click',action); hud.append(button); xrButtons.push(button);
    }
    for (const hand of ['left','right']) { const controller = document.createElement('a-entity'); controller.setAttribute('laser-controls','hand:' + hand); controller.setAttribute('raycaster','objects:.xr-action;far:4'); rig.append(controller); }
    const showHeadsetControls=() => {
      const T=window.AFRAME.THREE, head=camera.object3D.getWorldPosition(new T.Vector3()), direction=camera.object3D.getWorldDirection(new T.Vector3()).negate();
      direction.y=0; direction.normalize(); hud.object3D.position.copy(head).addScaledVector(direction,1.6); hud.object3D.position.y-=.55; hud.object3D.lookAt(head);
      gaze.setAttribute('visible','true'); gaze.setAttribute('raycaster','enabled',true); hud.setAttribute('visible','true');
    };scene.addEventListener('enter-vr',showHeadsetControls);
    const hideHeadsetControls=()=>{gaze.setAttribute('visible','false');gaze.setAttribute('raycaster','enabled',false);hud.setAttribute('visible','false');};
    scene.addEventListener('exit-vr',()=>{hideHeadsetControls();connection?.access.check();});
    if(typeof PhoneView!=='undefined')phoneView=new PhoneView({scene,play:()=>togglePlayback(),recenter:()=>recenter(),onStart:()=>{toggleTutor(false);showHeadsetControls();video.play().catch(()=>{});},onStop:()=>{hideHeadsetControls();video.pause();}});
    const refreshVR=()=>connection?.refresh();scene.addEventListener('loaded',refreshVR);scene.addEventListener('renderstart',refreshVR);$('sceneMount').append(scene);
    function ready() {
      connection?.refresh();clearTimeout(loadTimer); $('retryVideo').hidden = true;
      for (const id of ['playVideo','seek','skipBack','skipForward']) $(id).disabled = false;
      $('timeLabel').textContent = clock(video.currentTime) + ' / ' + clock(video.duration); $('captureVRFrame').disabled = !!request || video.readyState < 2;
      hint('Нажмите «Смотреть». Поворачивайте обзор мышью или пальцем.');
    }
    function load() {
      clearTimeout(loadTimer); hint('Загружаем панораму…'); $('retryVideo').hidden = true;
      loadTimer = setTimeout(() => { hint('Видео загружается дольше обычного. Проверьте соединение или повторите.'); $('retryVideo').hidden = false; },20000);
      video.src = url; video.load();
    }
    $('retryVideo').onclick = load; video.addEventListener('loadedmetadata',ready); video.addEventListener('loadeddata',ready);
    video.addEventListener('canplay',() => { $('captureVRFrame').disabled = !!request;connection?.refresh(); });
    video.addEventListener('waiting',() => hint('Буферизация… Подождите загрузки следующего фрагмента.'));
    video.addEventListener('playing',() => hint('Осматривайтесь вокруг. Айгуль поможет разобраться в теме.'));
    video.addEventListener('error',() => { clearTimeout(loadTimer); hint('Не удалось воспроизвести видео. Проверьте соединение; поддерживаются MP4 H.264 и WebM.'); $('retryVideo').hidden = false; for (const id of ['playVideo','seek','captureVRFrame','skipBack','skipForward']) $(id).disabled = true; });
    async function save() {
      if (!lessonId || user.role !== 'student' || lesson?.video_2d_path || !Number.isFinite(video.duration) || video.duration <= 0) return;
      try { await EduProgress.send(lessonId,{watched_seconds:video.currentTime,duration_seconds:video.duration}); }
      catch(error) { if (!destroyed) hint(error.localSaved===false?'Не удалось сохранить прогресс: хранилище браузера недоступно. Оставьте страницу открытой и восстановите связь.':[401,403,404,423].includes(error.status)?error.message:'Прогресс сохранён на устройстве и отправится после восстановления связи.'); }
    }
    video.addEventListener('timeupdate',() => { $('seek').value = video.duration ? video.currentTime / video.duration * 100 : 0; $('timeLabel').textContent = clock(video.currentTime) + ' / ' + clock(video.duration); if (Date.now()-lastSaved > 15000) { lastSaved = Date.now(); save(); } });
    video.addEventListener('play',() => { $('playVideo').textContent = 'Ⅱ Пауза'; xrButtons[1].setAttribute('text','value:PAUSE'); });
    video.addEventListener('pause',() => { $('playVideo').textContent = '▶ Смотреть'; xrButtons[1].setAttribute('text','value:PLAY'); save(); });
    video.addEventListener('ended',() => { save(); hint('Просмотр завершён. Задайте Айгуль вопрос или вернитесь к уроку.'); });
    async function togglePlayback() { if (!video || video.readyState < 1) return; try { if (video.paused) await video.play(); else video.pause(); } catch { hint('Не удалось начать воспроизведение. Нажмите «Повторить загрузку».'); $('retryVideo').hidden = false; } }
    function skip(delta) { if (Number.isFinite(video.duration)) video.currentTime = Math.max(0,Math.min(video.duration,video.currentTime + delta)); }
    function recenter() {
      const look = camera.components['look-controls']; if (look?.yawObject) look.yawObject.rotation.y = 0; if (look?.pitchObject) look.pitchObject.rotation.x = 0;
      camera.object3D.rotation.set(0,0,0); rig.object3D.rotation.set(0,0,0); hint('Направление взгляда сброшено.');
    }
    $('playVideo').onclick = togglePlayback; $('skipBack').onclick = () => skip(-10); $('skipForward').onclick = () => skip(10); $('recenter').onclick = recenter;
    $('seek').oninput = () => { if (Number.isFinite(video.duration)) video.currentTime = Number($('seek').value) / 100 * video.duration; };
    const updateVolume = () => { const muted = video.muted || video.volume === 0; $('muteVideo').textContent = muted ? 'Без звука' : 'Звук'; $('muteVideo').setAttribute('aria-pressed',String(muted)); $('muteVideo').setAttribute('aria-label',muted ? 'Включить звук' : 'Выключить звук'); };
    $('volume').oninput = () => { video.volume = Number($('volume').value); video.muted = false; updateVolume(); };
    $('muteVideo').onclick = () => { video.muted = !video.muted; if (!video.muted && video.volume === 0) { video.volume = .7; $('volume').value = '.7'; } updateVolume(); };
    $('playbackRate').onchange = () => video.playbackRate = Number($('playbackRate').value);
    document.addEventListener('keydown',event => {
      if(event.key==='Escape'&&phoneView?.active){phoneView.stop();return;}
      if (/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(event.target.tagName) || event.target.isContentEditable || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.code === 'Space') { event.preventDefault(); togglePlayback(); }
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); skip(event.key === 'ArrowLeft' ? -10 : 10); }
      else if (event.code === 'KeyR') recenter(); else if (event.key === 'Escape' && !$('vrTutor').hidden) toggleTutor(false);
    });
    load();
    if (lessonId && user.role === 'student') eduRequest('/api/lessons/' + lessonId + '/progress').then(progress => {
      const resume = () => { const saved = Math.max(progress.watched_seconds || 0,EduProgress.local(lessonId)?.watched_seconds || 0); if (!progress.is_completed && saved > 0 && saved < video.duration && video.currentTime < 1) { video.currentTime = saved; hint('Продолжим с ' + clock(saved) + '. Нажмите «Смотреть».'); } };
      if (video.readyState >= 1) resume(); else video.addEventListener('loadedmetadata',resume,{once:true});
    }).catch(() => {});
    document.addEventListener('visibilitychange',() => { if (document.hidden && !scene.is('vr-mode')) video.pause(); });
  } catch (error) { if(!destroyed){$('vrTitle').textContent = 'Просмотр недоступен'; hint(error.message || 'Не удалось загрузить видео'); $('vrSupport').textContent = 'Материалы урока доступны в кампусе';} }
})();
