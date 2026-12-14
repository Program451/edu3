'use strict';
(() => {
  const $ = id => document.getElementById(id), token = sessionStorage.getItem('token');
  let user; try { user = JSON.parse(sessionStorage.getItem('user') || 'null'); } catch {}
  if (!token || !user || !['student', 'teacher'].includes(user.role)) { location.replace('index.html?next=' + encodeURIComponent(location.pathname + location.search)); return; }
  const params = new URLSearchParams(location.search), lessonId = Number(params.get('lesson_id')) || null;
  $('backLink').href = lessonId ? `${user.role}.html?lesson_id=${lessonId}` : 'labs.html';
  $('classLink').href = 'vr-classroom.html' + (lessonId ? '?lesson_id=' + lessonId : '');
  const xr = {session: null, hitSource: null, placed: false, grab: null};
  const buzz = pattern => { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(pattern); };
  const hint = text => { $('hint').textContent = text; if (xr.session) $('xrStatus').textContent = text; };
  if (!window.AFRAME?.THREE || typeof PCModel === 'undefined') { hint('3D-библиотека не загрузилась. Обновите страницу.'); return; }

  const T = AFRAME.THREE, stage = $('stage'), video = $('cameraVideo');
  const renderer = new T.WebGLRenderer({alpha: true, antialias: true});
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.outputColorSpace = T.SRGBColorSpace; renderer.setClearColor(0x000000, 0);
  renderer.domElement.setAttribute('role', 'img'); renderer.domElement.setAttribute('aria-label', 'Системный блок компьютера в 3D');
  video.after(renderer.domElement);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(40, 1, .01, 50);
  scene.add(new T.HemisphereLight(0xe7f4ff, 0x2a3b55, 2.4));
  const key = new T.DirectionalLight(0xffffff, 2.6); key.position.set(1.5, 3, 2.5); scene.add(key);
  const rim = new T.DirectionalLight(0x8effd7, 1.2); rim.position.set(-2, 1, -2); scene.add(rim);
  const world = new T.Group(); scene.add(world);
  const pc = new PCModel(T); world.add(pc.group);
  const table = new T.Mesh(new T.CircleGeometry(1.3, 64).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({color: 0x6b4a32, roughness: .7})); table.position.set(0, -.001, .2); world.add(table);
  pc.powered = true; // starts assembled; no "switched on" message on load
  window.EduARPC = {pc}; // inspection hook for tests
  pc.onStage = (id, text) => hint(text);
  pc.onPower = on => { if (on) { hint('Все детали на месте — компьютер включается: закрутились вентиляторы, загорелась подсветка. Сборка верная!'); buzz([20, 60, 20]); } };

  // Name tags (canvas text: A-Frame's default font has no Cyrillic).
  const panels = [];
  pc.setLabels(p => { const panel = new XRKit.TextPanel(T, {width: 512, height: 128, worldWidth: .095, radius: 40}).label(p.short, {size: .5}); panel.material.depthTest = false; panel.mesh.renderOrder = 10; panels.push(panel); return panel.mesh; });

  // In-world buttons for headsets and phones without DOM overlay.
  const xrButtons = new T.Group(); xrButtons.position.set(0, .62, 0); xrButtons.visible = false; world.add(xrButtons);
  [['explode', 'Разобрать', -.19], ['assemble', 'Собрать', 0], ['hint', 'Подсказка', .19]].forEach(([action, text, x]) => {
    const panel = new XRKit.TextPanel(T, {width: 512, height: 160, worldWidth: .17, radius: 50, background: '#173a5e'}).label(text, {size: .38});
    panel.mesh.position.x = x; panel.mesh.userData.action = action; xrButtons.add(panel.mesh); panels.push(panel);
  });
  const reticle = new T.Mesh(new T.RingGeometry(.07, .09, 40).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({color: 0x8effd7, side: T.DoubleSide}));
  reticle.matrixAutoUpdate = false; reticle.visible = false; scene.add(reticle);

  // ---------- state, rules, UI ----------
  let selected = null, training = null, busy = false;
  const tutor = new XRKit.Tutor({lessonId, title: 'AR: устройство компьютера'});
  const list = $('partList');
  for (const p of PCParts.parts) {
    const li = document.createElement('li'), b = document.createElement('button'); b.type = 'button'; b.dataset.part = p.id;
    b.innerHTML = '<i aria-hidden="true"></i><span></span>'; b.querySelector('span').textContent = p.short; b.onclick = () => { select(p.id); toggle(p.id); };
    li.append(b); list.append(li);
  }
  function refresh() {
    const removed = PCParts.ids.filter(id => !pc.state[id]).length; $('counter').textContent = `Снято ${removed} / ${PCParts.ids.length}`;
    for (const b of list.querySelectorAll('button')) { const on = pc.state[b.dataset.part]; b.classList.toggle('removed', !on); b.setAttribute('aria-label', `${PCParts.byId[b.dataset.part].name}: ${on ? 'установлена' : 'снята'}`); b.setAttribute('aria-current', String(b.dataset.part === selected)); }
    if (selected) $('toggleSelected').textContent = pc.state[selected] ? 'Снять деталь' : 'Установить деталь';
  }
  function select(id) {
    selected = id; pc.select(id); const p = PCParts.byId[id];
    $('partInfo').hidden = false; $('infoName').textContent = p.name; $('infoRole').textContent = p.role; $('infoHow').textContent = p.how; $('infoFact').textContent = p.fact; refresh();
  }
  const flash = id => pc.flash(id);
  // Animated: unscrew / open latches → pull out → lay on the ESD mat (or the reverse).
  function toggle(id) {
    const anim = pc.parts[id].anim; if (anim) return false;
    const was = pc.state[id], check = was ? PCParts.canRemove(pc.state, id) : PCParts.canInstall(pc.state, id);
    if (!check.ok) { hint(check.reason); if (check.blocker) flash(check.blocker); if (training) { training.mistakes++; trainingStatus(); } buzz([30, 40, 30]); return null; }
    buzz(15);
    const done = pc.animate(id, !was).then(() => { refresh(); if (training) trainingStatus(); if (was && !busy) hint(`Снято: ${PCParts.byId[id].name}. ${PCParts.byId[id].role}`); });
    refresh(); return done;
  }
  async function sequence(mode) {
    if (busy) return; busy = true; training = null; $('trainingStatus').hidden = true;
    for (const id of PCParts.plan(pc.state, mode)) { const done = toggle(id); if (done) await done; await new Promise(r => setTimeout(r, 120)); }
    if (mode === 'remove') hint('Компьютер разобран, все детали на коврике. Нажмите на деталь, чтобы узнать о ней, или соберите его обратно.'); busy = false;
  }
  function nextHint() {
    const removing = PCParts.ids.some(id => pc.state[id]) && !training; const order = PCParts.plan(pc.state, removing ? 'remove' : 'install');
    if (!order.length) { hint('Все детали на месте.'); return; }
    const p = PCParts.byId[order[0]]; flash(p.id); hint(`${removing ? 'Можно снять' : 'Следующей ставим'}: ${p.name}.`);
  }
  function startTraining() {
    if (busy) return; for (const id of PCParts.ids) pc.set(id, false);
    training = {mistakes: 0, start: performance.now()}; refresh(); trainingStatus();
    hint('Тренировка: соберите компьютер в правильном порядке. Начните с того, что ставится в корпус первым.');
  }
  function trainingStatus() {
    if (!training) return; const done = PCParts.ids.filter(id => pc.state[id]).length, el = $('trainingStatus'); el.hidden = false;
    if (done === PCParts.ids.length) {
      const s = Math.round((performance.now() - training.start) / 1000), time = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      const praise = training.mistakes === 0 ? 'Идеально — без единой ошибки!' : training.mistakes < 4 ? 'Отличный результат!' : 'Получилось! Попробуйте ещё раз с меньшим числом ошибок.';
      el.textContent = `Собрано за ${time}, ошибок: ${training.mistakes}. ${praise}`; XRKit.speak('Компьютер собран. ' + praise); training = null;
    } else el.textContent = `Тренировка: установлено ${done} из ${PCParts.ids.length} · ошибок: ${training.mistakes}`;
  }
  $('explodeAll').onclick = () => sequence('remove'); $('assembleAll').onclick = () => sequence('install'); $('training').onclick = startTraining;
  $('toggleSelected').onclick = () => selected && toggle(selected);
  $('speakPart').onclick = () => { if (!selected) return; const p = PCParts.byId[selected]; if (!XRKit.speak(`${p.name}. ${p.role} ${p.fact}`)) hint('Озвучивание не поддерживается этим браузером.'); };

  // ---------- Aigul ----------
  let asking = null;
  function addMessage(role, text) {
    const a = document.createElement('article'); a.className = role; const s = document.createElement('strong'); s.textContent = role === 'user' ? 'ВЫ' : 'АЙГУЛЬ';
    const d = document.createElement('div'); if (role === 'assistant' && window.EduAIText) EduAIText.render(d, text); else d.textContent = text;
    a.append(s, d); $('aiLog').append(a); $('aiLog').scrollTop = $('aiLog').scrollHeight;
  }
  const stateText = () => `Сейчас сняты: ${PCParts.ids.filter(id => !pc.state[id]).map(id => PCParts.byId[id].short).join(', ') || 'ничего'}.`;
  async function ask(question, shown = question) {
    if (asking) return; asking = new AbortController(); const timer = setTimeout(() => asking?.abort(), 55000);
    $('aiAsk').disabled = $('askPart').disabled = true; $('aiStatus').textContent = 'Айгуль думает…'; addMessage('user', shown);
    try {
      const answer = await tutor.ask(`${question}\n\n[Контекст: ученик в AR-лаборатории разбирает 3D-модель системного блока. ${stateText()} Отвечай коротко, 3–6 предложений, без LaTeX.]`, {signal: asking.signal});
      addMessage('assistant', answer); $('aiStatus').textContent = 'ИИ может ошибаться. Проверяйте важное по материалам урока.';
      if (xr.session) $('xrStatus').textContent = XRKit.plain(answer).slice(0, 260);
    } catch (error) { $('aiStatus').textContent = error.name === 'AbortError' ? 'Ответ задерживается. Попробуйте ещё раз.' : error.message; }
    finally { clearTimeout(timer); asking = null; $('aiAsk').disabled = $('askPart').disabled = false; }
  }
  $('aiForm').onsubmit = e => { e.preventDefault(); const q = $('aiQuestion').value.trim(); if (!q) return; $('aiQuestion').value = ''; ask(q); };
  $('askPart').onclick = () => { if (!selected) return; const p = PCParts.byId[selected]; ask(`Расскажи про деталь «${p.name}»: для чего она нужна, как её правильно снимать и устанавливать, какие бывают ошибки.`, `Расскажи про: ${p.name}`); };

  // ---------- 3D / camera view: orbit, zoom, tap ----------
  const view = {yaw: .18, pitch: .6, dist: 1.75, target: new T.Vector3(0, .1, .22)};
  function placeCamera() { const {yaw, pitch, dist, target} = view; camera.position.set(target.x + dist * Math.sin(yaw) * Math.cos(pitch), target.y + dist * Math.sin(pitch), target.z + dist * Math.cos(yaw) * Math.cos(pitch)); camera.lookAt(target); }
  function fit() { if (renderer.xr.isPresenting) return; const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = camera.aspect < .8 ? 52 : 40; camera.updateProjectionMatrix(); }
  new ResizeObserver(fit).observe(stage); fit(); placeCamera();
  const pointers = new Map(); let gesture = null; const raycaster = new T.Raycaster();
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, {x: e.clientX, y: e.clientY}); gesture = {x: e.clientX, y: e.clientY, t: performance.now(), moved: false, pinch: pointers.size > 1 ? null : undefined}; });
  canvas.addEventListener('pointermove', e => {
    const prev = pointers.get(e.pointerId); if (!prev) return;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()], before = Math.hypot(a.x - b.x, a.y - b.y); prev.x = e.clientX; prev.y = e.clientY;
      const [c, d] = [...pointers.values()], after = Math.hypot(c.x - d.x, c.y - d.y); if (before > 0) view.dist = Math.min(2.4, Math.max(.45, view.dist * before / after)); if (gesture) gesture.moved = true; placeCamera(); return;
    }
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y; prev.x = e.clientX; prev.y = e.clientY;
    if (gesture && Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) > 6) gesture.moved = true;
    view.yaw -= dx * .008; view.pitch = Math.min(1.25, Math.max(-.15, view.pitch + dy * .006)); placeCamera();
  });
  const up = e => {
    pointers.delete(e.pointerId);
    if (gesture && !gesture.moved && performance.now() - gesture.t < 450 && e.type === 'pointerup') {
      const r = canvas.getBoundingClientRect(); raycaster.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
      const hit = raycaster.intersectObjects(pc.pickables, false)[0]; const id = hit && pc.partOf(hit.object);
      if (id) { select(id); toggle(id); } else hint('Нажмите на деталь. Тяните, чтобы вращать; щипок или колесо — масштаб.');
    }
    if (!pointers.size) gesture = null;
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', e => { e.preventDefault(); view.dist = Math.min(2.4, Math.max(.45, view.dist * (1 + Math.sign(e.deltaY) * .08))); placeCamera(); }, {passive: false});
  stage.tabIndex = 0; stage.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') view.yaw += .15; else if (e.key === 'ArrowRight') view.yaw -= .15; else return; e.preventDefault(); placeCamera(); });

  // ---------- modes ----------
  let stream = null;
  function setMode(mode) { for (const [id, m] of [['mode3d', '3d'], ['modeCamera', 'camera'], ['modeAR', 'ar']]) { $(id).classList.toggle('active', m === mode); $(id).setAttribute('aria-pressed', String(m === mode)); } $('modeTag').textContent = {['3d']: '3D', camera: 'КАМЕРА', ar: 'AR'}[mode]; table.visible = mode === '3d'; }
  function stopCamera() { stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; video.hidden = true; }
  $('mode3d').onclick = () => { stopCamera(); setMode('3d'); hint('Вращайте модель пальцем или мышью. Нажмите на деталь, чтобы снять её.'); };
  $('modeCamera').onclick = async () => {
    if (!navigator.mediaDevices?.getUserMedia || !isSecureContext) { hint('Камера требует HTTPS и поддержки браузера.'); return; }
    try { stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: {ideal: 'environment'}, width: {ideal: 1280}}, audio: false}); video.srcObject = stream; video.hidden = false; await video.play().catch(() => {}); setMode('camera'); hint('Модель поверх камеры. Для привязки к столу нажмите «AR на столе» (Android Chrome, Quest).'); }
    catch (error) { hint(error.name === 'NotAllowedError' ? 'Доступ к камере не разрешён. Разрешите камеру в настройках браузера.' : 'Не удалось включить камеру.'); }
  };
  (async () => {
    try { if (isSecureContext && navigator.xr && await navigator.xr.isSessionSupported('immersive-ar')) { $('modeAR').disabled = false; return; } } catch {}
    $('modeAR').title = 'Нужен HTTPS и браузер с WebXR AR: Chrome на Android или Meta Quest Browser. На iPhone используйте режим «Камера».';
  })();
  $('modeAR').onclick = startAR;

  async function startAR() {
    if (xr.session) return; let session;
    try {
      session = await navigator.xr.requestSession('immersive-ar', {optionalFeatures: ['hit-test', 'dom-overlay', 'local-floor', 'hand-tracking'], domOverlay: {root: $('xrOverlay')}});
    } catch (error) { hint(error.name === 'NotAllowedError' ? 'AR не разрешён. Можно продолжить в режиме камеры.' : 'Не удалось запустить AR на этом устройстве. Используйте режим «Камера».'); return; }
    stopCamera(); xr.session = session; xr.placed = false; setMode('ar');
    $('xrOverlay').hidden = false; world.visible = false; world.scale.setScalar(.8); xrButtons.visible = true;
    session.addEventListener('end', endAR, {once: true}); session.addEventListener('selectstart', selectStart); session.addEventListener('selectend', selectEnd);
    $('xrOverlay').addEventListener('beforexrselect', blockOverlaySelect);
    renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local'); await renderer.xr.setSession(session);
    try { const viewer = await session.requestReferenceSpace('viewer'); xr.hitSource = await session.requestHitTestSource({space: viewer}); } catch { xr.hitSource = null; }
    hint(xr.hitSource ? 'Медленно наведите телефон на стол. Когда появится кольцо — коснитесь экрана.' : 'Коснитесь экрана или сведите пальцы, чтобы поставить компьютер перед собой.');
  }
  const blockOverlaySelect = e => { if (e.target.closest('button')) e.preventDefault(); };
  function endAR() {
    const s = xr.session; if (!s) return; s.removeEventListener('selectstart', selectStart); s.removeEventListener('selectend', selectEnd);
    $('xrOverlay').removeEventListener('beforexrselect', blockOverlaySelect);
    try { xr.hitSource?.cancel(); } catch {} Object.assign(xr, {session: null, hitSource: null, placed: false, grab: null});
    $('xrOverlay').hidden = true; reticle.visible = false; xrButtons.visible = false; world.visible = true; world.position.set(0, 0, 0); world.rotation.set(0, 0, 0); world.scale.setScalar(1);
    for (const id of PCParts.ids) pc.set(id, pc.state[id]);
    setMode('3d'); setTimeout(() => { fit(); placeCamera(); }, 50); hint('AR завершён. Можно продолжить в 3D.');
  }
  $('xrExit').onclick = () => xr.session?.end(); $('xrMove').onclick = () => { xr.placed = false; world.visible = false; hint('Наведите на новое место и коснитесь экрана.'); };
  $('xrExplode').onclick = () => sequence('remove'); $('xrAssemble').onclick = () => sequence('install');
  const pointer = new XRKit.Pointer({THREE: T, renderer, targets: () => [...pc.pickables, ...xrButtons.children]});
  function viewerPose(frame) { return frame.getViewerPose(renderer.xr.getReferenceSpace()); }
  function place(frame) {
    const pose = viewerPose(frame); if (!pose) return; const head = new T.Vector3().setFromMatrixPosition(new T.Matrix4().fromArray(pose.transform.matrix));
    if (reticle.visible) world.position.setFromMatrixPosition(reticle.matrix);
    else { const dir = new T.Vector3(0, 0, -1).applyQuaternion(new T.Quaternion().copy(pose.transform.orientation)); dir.y = 0; dir.normalize(); world.position.copy(head).addScaledVector(dir, .75); world.position.y = head.y - .55; }
    world.rotation.set(0, Math.atan2(head.x - world.position.x, head.z - world.position.z), 0);
    world.visible = true; xr.placed = true; reticle.visible = false; buzz(20);
    hint('Компьютер на месте. Коснитесь детали или сведите пальцы на ней, чтобы снять. Перетащите деталь, чтобы переложить её.');
  }
  function selectStart(e) {
    const ray = pointer.ray(e.frame, e.inputSource); xr.grab = {source: e.inputSource, t: performance.now(), moved: false};
    if (!ray || !xr.placed) return; raycaster.set(ray.origin, ray.direction);
    const hit = raycaster.intersectObjects(pointer.targets(), false)[0]; if (!hit) return;
    if (hit.object.userData.action) { xr.grab.action = hit.object.userData.action; return; }
    const id = pc.partOf(hit.object); if (!id) return;
    const local = pc.group.worldToLocal(hit.point.clone()); Object.assign(xr.grab, {id, dist: hit.distance, offset: pc.parts[id].group.position.clone().sub(local), was: pc.state[id], start: hit.point.clone()});
  }
  function dragUpdate(frame) {
    const g = xr.grab; if (!g?.id || !frame) return; const ray = pointer.ray(frame, g.source); if (!ray) return;
    const point = ray.origin.clone().addScaledVector(ray.direction, g.dist);
    if (!g.moved && point.distanceTo(g.start) > .03) {
      if (pc.parts[g.id].anim) { g.id = null; return; }
      if (g.was) { const check = PCParts.canRemove(pc.state, g.id); if (!check.ok) { hint(check.reason); if (check.blocker) flash(check.blocker); if (training) training.mistakes++; g.id = null; return; } pc.state[g.id] = false; pc.screws(pc.parts[g.id], 1); refresh(); hint(`${PCParts.byId[g.id].how} Несите деталь на коврик.`); }
      g.moved = true; pc.parts[g.id].held = true; select(g.id);
    }
    if (g.moved) pc.parts[g.id].group.position.copy(pc.group.worldToLocal(point).add(g.offset));
  }
  function selectEnd(e) {
    const g = xr.grab; xr.grab = null; if (!g || g.source !== e.inputSource) return;
    if (!xr.placed) { place(e.frame); return; }
    if (g.action) { ({explode: () => sequence('remove'), assemble: () => sequence('install'), hint: nextHint})[g.action](); return; }
    if (!g.id) return;
    if (!g.moved) { select(g.id); toggle(g.id); return; }
    const p = pc.parts[g.id]; p.held = false; const pos = p.group.position, entry = p.home.clone().add(p.out[p.out.length - 1]);
    const rest = () => { p.slot.copy(pos); p.slotQ.copy(p.group.quaternion); };
    if (Math.min(pos.distanceTo(p.home), pos.distanceTo(entry)) < .12) {
      const check = PCParts.canInstall(pc.state, g.id);
      if (check.ok) { pc.animate(g.id, true).then(() => { refresh(); if (training) trainingStatus(); }); buzz(15); }
      else { hint(check.reason); if (check.blocker) flash(check.blocker); if (training) training.mistakes++; rest(); }
    } else { rest(); hint(`${PCParts.byId[g.id].name} отложена. ${PCParts.byId[g.id].role}`); }
    refresh(); if (training) trainingStatus();
  }

  // ---------- render loop ----------
  const clock = new T.Clock(), q = new T.Quaternion(), camQ = new T.Quaternion();
  renderer.setAnimationLoop((time, frame) => {
    const dt = Math.min(clock.getDelta(), .25);
    if (frame && xr.session && !xr.placed && xr.hitSource) {
      try { const pose = frame.getHitTestResults(xr.hitSource)[0]?.getPose(renderer.xr.getReferenceSpace()); reticle.visible = !!pose; if (pose) reticle.matrix.fromArray(pose.transform.matrix); } catch { reticle.visible = false; }
    }
    dragUpdate(frame); pc.update(dt, time / 1000);
    camera.getWorldQuaternion(camQ);
    for (const label of [...Object.values(pc.labels), ...xrButtons.children]) if (label.visible !== false && label.parent) { label.parent.getWorldQuaternion(q); label.quaternion.copy(q.invert().multiply(camQ)); }
    renderer.render(scene, camera);
  });
  addEventListener('pagehide', () => { asking?.abort(); stopCamera(); xr.session?.end().catch(() => {}); renderer.setAnimationLoop(null); panels.forEach(p => p.dispose()); pc.dispose(); renderer.dispose(); });
  refresh(); hint('Вращайте модель пальцем или мышью. Нажмите на деталь, чтобы снять её.');
})();
