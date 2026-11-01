'use strict';
(() => {
  const user=eduReadUser();if(!sessionStorage.getItem('token')||!['student','teacher'].includes(user?.role)){location.replace('index.html?next='+encodeURIComponent(location.pathname+location.search+location.hash));return;}
  const $=id=>document.getElementById(id),scene=$('labScene'),anchor=$('labAnchor'),model=$('model');$('campusBack').href=user.role+'.html';
  let lab='queue',renderer,placement,tutor,ready=false,closed=false,modeBusy=false,cameraState='idle',facing='environment',supportsAR=false,connection;
  let worldLabels=[],feedbackLabel,feedbackKey='',selection='',rendered='',worldRendered='',xrState='none',vrAnchor;
  const statusByLab={};
  const metadata={
    queue:{description:'Наблюдайте, как сообщения проходят через очередь. Зелёный блок — следующий на обработку.',goal:'Добавьте сообщение, обработайте первое и выберите принцип, который сохраняет порядок поступления.',stage:'FIFO / FIRST IN, FIRST OUT'},
    molecule:{description:'Соберите молекулу из атомов. Нажмите на атом в сцене, чтобы узнать о нём больше.',goal:'Получите состав H₂O: два атома водорода и один атом кислорода.',stage:'H₂O / СТРОЕНИЕ МОЛЕКУЛЫ'},
    gears:{description:'Сравните скорости двух шестерён. Одинаковое направление можно проверить как ошибочную гипотезу.',goal:'Сделайте так, чтобы ведомая шестерня вращалась вдвое медленнее ведущей.',stage:'МЕХАНИКА / ПЕРЕДАЧА ДВИЖЕНИЯ'}
  };
  let storage;try{storage=window.localStorage;}catch{storage={getItem(){return null;},setItem(){throw Error('Storage unavailable');}};}
  const progress=new LabProgress({userId:user.id,storage,domain:LabDomain,request:eduRequest,online:()=>navigator.onLine,onChange(id){if(id===lab)render();badges();},onStatus(id,message,kind){
    if(id)statusByLab[id]={message,kind};else for(const key of LabDomain.ids)if(!progress.get(key).conflict)statusByLab[key]={message,kind};
    if(!id||id===lab)showSave();
  }});
  const current=()=>progress.get(lab).state;
  function showSave(){
    const e=progress.get(lab),status=statusByLab[lab];$('labSave').textContent=progress.storageError?'Хранилище устройства недоступно. Не закрывайте страницу до сохранения в профиль.':e.conflict?'Две версии практики — выберите ниже.':status?.message||(e.revision===null?'Подключаем профиль…':e.completed?'Практика выполнена · сохранено в профиле':'Практика готова');
    $('labConflict').hidden=!e.conflict;if(e.conflict)$('labConflictDetails').textContent='На устройстве: '+LabDomain.summary(lab,e.state)+'\nВ профиле: '+LabDomain.summary(lab,LabDomain.normalize(lab,e.conflict.state));
    $('labRetrySave').hidden=!!e.conflict||!['offline','blocked','storage'].includes(status?.kind);
    const offline=!navigator.onLine||status?.kind==='offline';$('labConnection').textContent=offline?'Локальная копия':e.conflict?'Две версии':e.dirty?'Есть изменения':e.revision===null?'Подключаем профиль…':'Профиль подключён';$('labConnection').classList.toggle('offline',offline||!!e.conflict);
  }
  function badges(){let count=0;for(const id of LabDomain.ids){const complete=progress.get(id).completed;if(complete)count++;$('tab-'+id).classList.toggle('completed',complete);}$('labCompletedCount').textContent=count+' / 3';}
  function setActionDisabled(action,disabled){document.querySelectorAll('[data-action="'+action+'"]').forEach(b=>b.disabled=disabled);}
  function render(){
    if(closed)return;const s=current(),meta=metadata[lab],result=LabDomain.result(lab,s);
    $('labTitle').textContent=LabDomain.titles[lab];$('labDescription').textContent=meta.description;$('labGoal').textContent=meta.goal;$('labStageTitle').textContent=meta.stage;
    for(const id of LabDomain.ids)$('controls-'+id).hidden=id!==lab;
    $('labSnapshot').replaceChildren();
    if(lab==='queue'){
      if(!s.items.length)$('labSnapshot').textContent='Очередь пуста';
      for(const n of s.items){const item=document.createElement('span');item.className='queue-chip';item.textContent=n;$('labSnapshot').append(item);}
      $('queueAnswer').value=s.answer;setActionDisabled('enqueue',s.items.length>=6||s.next>=1000000);setActionDisabled('dequeue',!s.items.length);
    }else if(lab==='molecule'){$('labSnapshot').textContent='H: '+s.hydrogen+' · O: '+s.oxygen;$('hCount').value=s.hydrogen;$('oCount').value=s.oxygen;setActionDisabled('addH',s.hydrogen>=4);setActionDisabled('removeH',s.hydrogen<=0);setActionDisabled('addO',s.oxygen>=2);setActionDisabled('removeO',s.oxygen<=0);}
    else{$('labSnapshot').textContent='12 : '+s.driven+' · скорость '+(12/s.driven).toFixed(2)+'×';$('gearTeeth').value=s.driven;$('gearDirection').value=s.direction;}
    $('labResult').textContent=s.checked?result.message:'';$('labResult').classList.toggle('success',s.checked&&result.correct);
    $('xrResult').textContent=s.checked?result.message:LabDomain.summary(lab,s);
    const visual=JSON.stringify([lab,s]);if(ready&&renderer&&visual!==rendered){rendered=visual;renderer.render(lab,s);}
    if(worldRendered!==lab){buildXRControls();worldRendered=lab;}
    const feedback=lab+':'+s.checked+':'+result.correct;
    if(ready&&feedback!==feedbackKey){feedbackKey=feedback;disposeLabel(feedbackLabel);feedbackLabel=renderer.label(s.checked?(result.correct?'Верно! Практика выполнена':'Попробуйте ещё раз'):LabDomain.titles[lab],[0,0,0],3.2,$('worldFeedback').object3D);}
    showSave();updateModeButtons();
  }
  document.addEventListener('i18n:changed',()=>{if(closed)return;rendered=worldRendered=feedbackKey='';render();if(tutor&&!tutor.messages.get(lab)?.length)tutor.render();});
  function mutate(change){const s=JSON.parse(JSON.stringify(current()));s.checked=false;change(s);progress.change(lab,s);}
  function action(name){
    const s=current();
    if(name==='check'){progress.change(lab,{...s,checked:true});return;}
    if(name==='reset'){progress.change(lab,LabDomain.initial(lab));selection='';$('labSelection').textContent='Начните новый эксперимент. Выполненная ранее практика остаётся в профиле.';return;}
    if(lab==='queue'){
      if(name==='enqueue'&&s.items.length<6&&s.next<1000000)mutate(v=>v.items.push(v.next++));
      if(name==='dequeue'&&s.items.length){selection='Обработано сообщение №'+s.items[0]+'. Оно поступило раньше остальных.';mutate(v=>v.items.shift());$('labSelection').textContent=selection;}
      if(name==='fifo'||name==='lifo')mutate(v=>v.answer=name);
    }else if(lab==='molecule'){
      const changes={addH:['hydrogen',1,4],removeH:['hydrogen',-1,4],addO:['oxygen',1,2],removeO:['oxygen',-1,2]};
      if(changes[name]){const [field,delta,max]=changes[name];mutate(v=>v[field]=Math.max(0,Math.min(max,v[field]+delta)));}
    }else if(lab==='gears'){
      if(name==='teeth')mutate(v=>v.driven=v.driven===36?12:v.driven+12);
      if(name==='direction')mutate(v=>v.direction=v.direction==='opposite'?'same':'opposite');
    }
  }
  document.addEventListener('click',e=>{const button=e.target.closest('[data-action]');if(button&&!button.disabled)action(button.dataset.action);});
  $('queueAnswer').onchange=()=>mutate(s=>s.answer=$('queueAnswer').value);$('gearTeeth').onchange=()=>mutate(s=>s.driven=Number($('gearTeeth').value));$('gearDirection').onchange=()=>mutate(s=>s.direction=$('gearDirection').value);
  function disposeLabel(o){o?.removeFromParent();o?.geometry?.dispose();o?.material?.map?.dispose();o?.material?.dispose();}
  function disposeLabels(){worldLabels.forEach(disposeLabel);worldLabels=[];}
  function buildXRControls(){
    const actions=lab==='queue'?[['+ Сообщение','enqueue'],['Обработать','dequeue'],['FIFO','fifo'],['LIFO','lifo'],['Проверить','check']]:lab==='molecule'?[['+ H','addH'],['− H','removeH'],['+ O','addO'],['− O','removeO'],['Проверить','check']]:[['12 / 24 / 36','teeth'],['Направление','direction'],['Проверить','check']];
    $('xrLabTitle').textContent=LabDomain.titles[lab];$('xrQuickControls').replaceChildren();
    for(const [label,name] of actions){const button=document.createElement('button');button.textContent=label;button.dataset.action=name;$('xrQuickControls').append(button);}
    disposeLabels();$('worldButtons').replaceChildren();if(!ready||!renderer)return;
    const selectedLab=lab,headsetActions=[...actions,['Выйти из VR','exitVR']];
    headsetActions.forEach(([label,name],index)=>{const button=document.createElement('a-box');button.className='lab-hit';button.setAttribute('position',`${(index%3-1)*.8} ${-Math.floor(index/3)*.42} 0`);button.setAttribute('width','.73');button.setAttribute('height','.32');button.setAttribute('depth','.08');button.setAttribute('material','color:#214e64;shader:flat');button.addEventListener('loaded',()=>{if(!closed&&button.isConnected&&lab===selectedLab)worldLabels.push(renderer.label(label,[0,0,.05],.68,button.object3D));},{once:true});button.addEventListener('click',()=>{if(xrState==='vr'){if(name==='exitVR')exitXR();else action(name);}});$('worldButtons').append(button);});
  }
  function choose(id){if(!LabDomain.ids.includes(id)||xrState!=='none')return;lab=id;rendered='';worldRendered='';selection='';$('labSelection').textContent='Нажмите на элемент модели, чтобы узнать о нём больше.';for(const key of LabDomain.ids){const button=$('tab-'+key);button.classList.toggle('active',key===id);button.setAttribute('aria-selected',String(key===id));button.tabIndex=key===id?0:-1;}$('experiment').setAttribute('aria-labelledby','tab-'+id);tutor?.select(id);render();}
  document.querySelectorAll('[data-lab]').forEach(button=>{button.onclick=()=>choose(button.dataset.lab);button.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const index=LabDomain.ids.indexOf(lab),next=e.key==='Home'?0:e.key==='End'?2:(index+(e.key==='ArrowRight'?1:2))%3;choose(LabDomain.ids[next]);$('tab-'+lab).focus();};});
  $('labRetrySave').onclick=()=>progress.retry();$('keepLocal').onclick=()=>progress.resolve(lab,true);$('useRemote').onclick=()=>progress.resolve(lab,false);
  tutor=new LabTutor({getState:current,request:eduRequest,video:$('labVideo')});
  const camera=new AssistantCamera({video:$('labVideo'),mediaDevices:navigator.mediaDevices,secure:window.isSecureContext,onState(state,message){cameraState=state;$('labStage').classList.toggle('camera-on',state==='live');$('labAR').textContent=state==='live'?'Выключить камеру':state==='pending'?'Отменить камеру':'Камера + модель';$('labMode').textContent=state==='live'?'AR / КАМЕРА':xrState==='ar'?'AR / ПОВЕРХНОСТЬ':xrState==='vr'?'VR':'3D';$('labCameraStatus').textContent=message;tutor.setCamera(state==='live');updateModeButtons();}});
  function updateModeButtons(){const blocked=!ready||renderer?.broken||modeBusy||xrState!=='none';$('labAR').disabled=blocked;connection?.refresh();$('labSurface').disabled=blocked||!supportsAR;$('labFlipCamera').hidden=cameraState!=='live';$('labFlipCamera').disabled=blocked;for(const id of ['labScale','labRotateLeft','labRotateRight','labResetView','labAnimation'])$(id).disabled=!ready||renderer?.broken;}
  $('labAR').onclick=()=>['live','pending'].includes(cameraState)?camera.stop('Камера выключена. Практика остаётся в 3D.'):camera.start(facing);
  $('labFlipCamera').onclick=()=>{facing=facing==='environment'?'user':'environment';camera.start(facing);};
  $('labScale').oninput=()=>{if(renderer){renderer.size=Number($('labScale').value);renderer.view();}};
  $('labRotateLeft').onclick=()=>{if(renderer){renderer.angle-=.3;renderer.view();}};$('labRotateRight').onclick=()=>{if(renderer){renderer.angle+=.3;renderer.view();}};
  $('labResetView').onclick=()=>{renderer?.reset();$('labScale').value='1';const look=$('labCamera').components?.['look-controls'];if(look?.pitchObject)look.pitchObject.rotation.x=0;if(look?.yawObject)look.yawObject.rotation.y=0;};
  $('labAnimation').onclick=()=>{if(renderer){renderer.animated=!renderer.animated;animationLabel();}};
  function animationLabel(){$('labAnimation').textContent=renderer?.animated?'Пауза движения':'Включить движение';$('labAnimation').setAttribute('aria-pressed',String(!renderer?.animated));}
  $('labFullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await $('labStage').requestFullscreen();}catch{$('labCameraStatus').textContent='Полный экран недоступен в этом браузере. Практика работает в окне.';}};
  $('labReload3D').onclick=()=>{progress.persist();location.reload();};
  function fallback(message){$('labFallback').hidden=false;$('labFallbackReason').textContent=message;$('labStage').classList.add('graphics-failed');$('labStageHint').textContent='Параметры, проверка и помощь ИИ работают без 3D.';updateModeButtons();}
  const loadTimer=setTimeout(()=>{if(!ready)fallback('3D загружается слишком долго. Проверьте соединение и повторите.');},12000);
  function onReady(){
    if(ready||closed||!scene.renderer||!scene.canvas)return;
    try{
      renderer=new LabRenderer({scene,model,onSelect:info=>$('labSelection').textContent=info,onFailure:()=>{camera.stop('Камера выключена: графическая сцена временно недоступна.');fallback('Графика временно потеряна. Данные эксперимента сохранены; ожидаем восстановления.');if(xrState!=='none')exitXR();},onRestore:()=>{$('labStage').classList.remove('graphics-failed');$('labFallback').hidden=true;updateModeButtons();}});
      placement=new LabPlacement({renderer:scene.renderer,world:scene.object3D,anchor:anchor.object3D,THREE:window.AFRAME.THREE,onStatus:message=>$('xrPlacementStatus').textContent=message});
      ready=true;clearTimeout(loadTimer);$('labFallback').hidden=true;$('labStage').classList.remove('graphics-failed');$('labStageHint').textContent='Перетаскивайте модель или используйте кнопки. Нажмите на элемент, чтобы изучить его.';rendered='';worldRendered='';render();animationLabel();
    }catch{ready=false;clearTimeout(loadTimer);fallback('Браузер не смог создать 3D-сцену. Все учебные действия доступны в панели эксперимента.');}
  }
  if(window.AFRAME){AFRAME.registerComponent('lab-workspace',{tick(time,delta){renderer?.tick(time,delta);if(xrState==='ar')placement?.update(scene.frame);}});scene.setAttribute('lab-workspace','');scene.addEventListener('renderstart',onReady,{once:true});scene.addEventListener('loaded',onReady,{once:true});onReady();}else{clearTimeout(loadTimer);fallback('3D-библиотека не загрузилась. Параметры и проверка работают без неё.');}
  async function enterXR(mode){
    if(!ready||modeBusy||xrState!=='none')return;modeBusy=true;camera.stop('Камера передана пространственному режиму.');updateModeButtons();
    try{await(mode==='ar'?scene.enterAR():scene.enterVR());if(closed)await scene.exitVR();}
    catch{$('labCameraStatus').textContent='Не удалось начать '+mode.toUpperCase()+'. Проверьте устройство и разрешения. 3D и камера остаются доступны.';}
    finally{modeBusy=false;updateModeButtons();}
  }
  async function exitXR(){try{await scene.exitVR();}catch{restoreXR();}}
  function restoreXR(){placement?.stop();if(vrAnchor){anchor.object3D.position.copy(vrAnchor);vrAnchor=null;}xrState='none';modeBusy=false;$('labXROverlay').hidden=true;$('worldButtons').setAttribute('visible',false);$('worldFeedback').setAttribute('visible',false);$('labGaze').setAttribute('visible',false);$('labGaze').setAttribute('raycaster','enabled',false);$('labCamera').setAttribute('look-controls','enabled',false);$('labCamera').setAttribute('position','0 1.6 2.2');if(renderer){renderer.immersive=false;renderer.view();}$('labMode').textContent='3D';updateModeButtons();}
  scene.addEventListener('enter-vr',async()=>{
    if(closed){exitXR();return;}xrState=scene.is('ar-mode')?'ar':'vr';$('labMode').textContent=xrState.toUpperCase();renderer.immersive=true;renderer.view();$('labCamera').setAttribute('position','0 0 0');$('labCamera').setAttribute('look-controls','enabled',true);$('labXROverlay').hidden=false;$('xrReposition').hidden=xrState!=='ar';
    if(xrState==='ar'){
      try{const session=scene.renderer.xr.getSession();if(!session?.domOverlayState)throw Error('Этот браузер не поддерживает панель управления поверх AR. Используйте режим «Камера + модель».');await placement.start(session);}catch(error){$('labCameraStatus').textContent=error.message;await exitXR();}
    }else{vrAnchor=anchor.object3D.position.clone();anchor.object3D.position.set(0,-.9,-3);$('worldButtons').setAttribute('position','0 -.65 -1.6');$('worldFeedback').setAttribute('position','0 .8 -2.4');$('xrPlacementStatus').textContent='Наведите контроллер или взгляд на кнопки под моделью.';$('worldButtons').setAttribute('visible',true);$('worldFeedback').setAttribute('visible',true);$('labGaze').setAttribute('visible',true);$('labGaze').setAttribute('raycaster','enabled',true);}
    updateModeButtons();
  });
  scene.addEventListener('exit-vr',()=>{restoreXR();connection?.access.check();});$('labSurface').onclick=()=>enterXR('ar');$('xrExit').onclick=exitXR;$('xrReposition').onclick=()=>placement?.reset();
  $('labXROverlay').addEventListener('beforexrselect',e=>{if(e.target.closest('button'))e.preventDefault();});
  (async()=>{if(window.isSecureContext&&navigator.xr){const results=await Promise.allSettled(['immersive-ar'].map(mode=>navigator.xr.isSessionSupported(mode)));if(closed)return;supportsAR=results[0].status==='fulfilled'&&results[0].value;}updateModeButtons();$('labSurface').title=supportsAR?'Разместить модель на столе или полу':'Нужны HTTPS и устройство с поддержкой WebXR AR';})();
  addEventListener('online',()=>progress.retry());addEventListener('offline',showSave);
  document.addEventListener('visibilitychange',()=>{if(document.hidden){camera.stop('Камера выключена, пока вкладка скрыта. Включите её снова для продолжения.');progress.persist();}});
  addEventListener('pagehide',()=>{closed=true;connection?.close();clearTimeout(loadTimer);progress.close();tutor.close();camera.stop();placement?.stop();if(scene.is?.('vr-mode'))exitXR();disposeLabels();disposeLabel(feedbackLabel);renderer?.dispose();scene.pause?.();scene.renderer?.dispose();});
  addEventListener('pageshow',e=>{if(e.persisted&&closed)location.reload();});
  if(typeof VRConnect!=='undefined')connection=new VRConnect({button:$('labVR'),shareTarget:()=>{const url=new URL(location.href);url.searchParams.set('lab',lab);return url.href;},ready:()=>ready&&!renderer?.broken&&!modeBusy&&xrState==='none',session:()=>scene.renderer?.xr?.getSession()||null,enter:async()=>{modeBusy=true;camera.stop('Камера передана пространственному режиму.');updateModeButtons();try{await scene.enterVR();}finally{modeBusy=false;updateModeButtons();}}});
  choose(new URLSearchParams(location.search).get('lab')||'queue');progress.load();
})();
