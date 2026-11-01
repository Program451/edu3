'use strict';
// The model only explains the interface. This controller alone owns allowed navigation.
document.addEventListener('DOMContentLoaded', () => {
  let user;try{user=JSON.parse(sessionStorage.getItem('user'));if(!sessionStorage.getItem('token'))return;}catch{return;}
  const G=AigulGuide;if(!user?.id||!G.available(user.role).length)return;
  const S={
    name:['Айгуль','Aigul','Айгүл'],subtitle:['Помощь по порталу','Your portal guide','Портал көмекшісі'],
    greeting:['Я Айгуль. Помогу найти нужный раздел и разобраться с порталом. Нажмите, чтобы начать.','I’m Aigul. I can help you find sections and use the portal. Click to start.','Мен Айгүлмін. Қажетті бөлімді тауып, порталды пайдалануға көмектесемін. Бастау үшін басыңыз.'],
    welcome:['Здравствуйте! Могу открыть нужный раздел или подсказать следующий шаг. Напишите или скажите: «Айгуль, открой расписание».','Hello! I can open a section or suggest your next step. Type or say “Aigul, open schedule”.','Сәлеметсіз бе! Қажетті бөлімді ашып, келесі қадамды түсіндіремін. «Айгүл, сабақ кестесін аш» деп жазыңыз немесе айтыңыз.'],
    close:['Закрыть помощницу','Close assistant','Көмекшіні жабу'],dismiss:['Скрыть приветствие','Dismiss greeting','Сәлемдесуді жасыру'],
    context:['Сейчас: ','Current page: ','Қазір: '],lesson:['Окно урока','Lesson window','Сабақ терезесі'],practice:['Практикум','Activity','Практикум'],'practice-editor':['Редактор практикума','Activity editor','Практикум редакторы'],
    help:['Как здесь работать','Help with this page','Бетті пайдалану'],menu:['Все разделы','All sections','Барлық бөлімдер'],
    label:['Команда или вопрос','Command or question','Пәрмен немесе сұрақ'],placeholder:['Открой курсы…','Open courses…','Курстарды аш…'],
    send:['Отправить','Send','Жіберу'],mic:['Говорить с Айгуль','Talk to Aigul','Айгүлмен сөйлесу'],stopMic:['Готово — распознать','Done — transcribe','Дайын — тану'],cancelVoice:['Отменить запись','Cancel recording','Жазуды болдырмау'],
    speak:['Озвучивать ответы','Read answers aloud','Жауаптарды дауыстап оқу'],stopSpeaking:['Остановить озвучку','Stop reading aloud','Дауыстап оқуды тоқтату'],cancel:['Остановить ответ','Cancel answer','Жауапты тоқтату'],
    privacy:['Микрофон включается по кнопке. Распознавание речи может использовать сервис браузера и интернет.','The microphone starts only when you click. Speech recognition may use your browser’s online service.','Микрофон түймені басқанда қосылады. Сөйлеуді тану браузердің интернет қызметін пайдалануы мүмкін.'],
    listening:['Слушаю… Скажите команду и сделайте паузу или нажмите «Готово».','Listening… Say a command, then pause or select Done.','Тыңдап тұрмын… Пәрменді айтып, кідіріңіз немесе «Дайын» түймесін басыңыз.'],
    ready:['Для голосовой команды нажмите «Говорить с Айгуль».','For a voice command, select Talk to Aigul.','Дауыстық пәрмен үшін «Айгүлмен сөйлесу» түймесін басыңыз.'],
    voiceChecking:['Проверяю голосовой ввод…','Checking voice input…','Дауыспен енгізуді тексеріп жатырмын…'],
    requesting:['Разрешите микрофон в окне браузера. Пока доступ не получен, запись не идёт.','Allow the microphone in your browser. Recording has not started yet.','Браузерде микрофонға рұқсат беріңіз. Әзірге жазу басталған жоқ.'],
    processing:['Распознаю вашу команду… Микрофон уже выключен.','Transcribing your command… The microphone is already off.','Пәрменіңізді танып жатырмын… Микрофон өшірілді.'],
    privacyServer:['Запись до 20 секунд отправляется в Gemini после паузы или «Готово». Портал не сохраняет аудио. Закрытие окна отменяет запись.','Up to 20 seconds of audio is sent to Gemini after a pause or Done. The portal does not save audio. Closing this panel cancels recording.','20 секундқа дейінгі жазба кідірістен немесе «Дайын» түймесінен кейін Gemini-ге жіберіледі. Портал аудионы сақтамайды. Терезені жабу жазуды тоқтатады.'],
    level:['Уровень микрофона','Microphone level','Микрофон деңгейі'],
    voiceTimeout:['Микрофон или распознавание не ответили вовремя. Проверьте разрешение и повторите.','The microphone or transcription timed out. Check permission and retry.','Микрофон немесе тану қызметі уақытында жауап бермеді. Рұқсатты тексеріп, қайталаңыз.'],
    voiceProvider:['Сейчас Gemini не смог распознать запись. Повторите позже или напишите команду.','Gemini could not transcribe the recording. Retry later or type your command.','Gemini жазбаны тани алмады. Кейінірек қайталаңыз немесе пәрменді жазыңыз.'],
    audioUnavailable:['Не удалось включить запись. Откройте сайт по HTTPS или localhost в браузере с доступом к микрофону.','Could not start recording. Open the site over HTTPS or localhost in a browser with microphone access.','Жазуды қосу мүмкін болмады. Сайтты HTTPS немесе localhost арқылы микрофонға қолжетімді браузерде ашыңыз.'],
    noVoice:['Голосовой ввод недоступен в этом браузере. Напишите команду.','Speech recognition is unavailable in this browser. Type a command.','Бұл браузерде дауыспен енгізу қолжетімсіз. Пәрменді жазыңыз.'],
    denied:['Доступ к микрофону не разрешён. Разрешите его в настройках сайта или напишите команду.','Microphone access was denied. Allow it in site settings or type a command.','Микрофонға рұқсат берілмеді. Сайт баптауларынан рұқсат беріңіз немесе пәрменді жазыңыз.'],
    voiceError:['Не удалось распознать речь. Попробуйте ещё раз или напишите команду.','Could not recognize speech. Try again or type a command.','Сөйлеу танылмады. Қайталап көріңіз немесе пәрменді жазыңыз.'],
    voiceNetwork:['Сервис распознавания речи браузера недоступен.','The browser speech recognition service is unavailable.','Браузердің сөйлеуді тану қызметі қолжетімсіз.'],
    voiceDevice:['Микрофон не найден или занят другим приложением.','The microphone is missing or in use by another app.','Микрофон табылмады немесе оны басқа қолданба пайдаланып жатыр.'],
    voiceQuiet:['Речь не услышана. Нажмите микрофон и повторите команду.','No speech heard. Click the microphone and repeat your command.','Сөз естілмеді. Микрофонды басып, пәрменді қайталаңыз.'],
    review:['Добавила услышанное к вашему тексту. Проверьте и отправьте.','Added the transcript to your draft. Review and send it.','Естігенімді мәтініңізге қостым. Тексеріп, жіберіңіз.'],
    thinking:['Готовлю подсказку…','Preparing a suggestion…','Кеңес дайындап жатырмын…'],
    stopped:['Ответ остановлен. Вопрос сохранён в поле ввода, если оно было пустым.','Answer cancelled. Your question was restored if the input was empty.','Жауап тоқтатылды. Енгізу өрісі бос болса, сұрақ қалпына келтірілді.'],
    unavailable:['Этот раздел недоступен вашей роли. Вот доступные разделы:','This section is not available for your role. Available sections:','Бұл бөлім рөліңізге қолжетімсіз. Қолжетімді бөлімдер:'],
    choose:['Какой раздел открыть?','Which section should I open?','Қай бөлімді ашайын?'],
    menuIntro:['Выберите раздел. Я также понимаю команды его открытия на русском, казахском и английском.','Choose a section. I also understand navigation commands in Russian, Kazakh and English.','Бөлімді таңдаңыз. Орыс, қазақ және ағылшын тілдеріндегі ашу пәрмендерін де түсінемін.'],
    negated:['Хорошо, переход не выполняю.','Okay, I won’t navigate.','Жақсы, басқа бөлімге өтпеймін.'],
    manual:['Я открываю разделы портала и объясняю, как ими пользоваться. Изменение данных и отправку работ нужно выполнить самостоятельно кнопками на странице.','I open portal sections and explain how to use them. Use the page controls yourself to change data or submit work.','Портал бөлімдерін ашып, пайдалануды түсіндіремін. Деректерді өзгерту мен жұмысты жіберуді беттегі түймелер арқылы өзіңіз орындаңыз.'],
    blocked:['Сначала завершите работу и закройте открытое окно. Затем я смогу перейти в другой раздел.','Finish working and close the current window first. Then I can open another section.','Алдымен жұмысты аяқтап, ашық терезені жабыңыз. Содан кейін басқа бөлімге өте аламын.'],
    dirty:['Вы вводили данные на этой странице. Сохраните их перед переходом. Перейти всё равно?','You have entered data on this page. Save it before leaving. Leave anyway?','Бұл бетте деректер енгіздіңіз. Өтпес бұрын сақтаңыз. Сонда да өтесіз бе?'],
    proceed:['Всё равно перейти','Leave anyway','Сонда да өту'],
    opened:['Открыла: ','Opened: ','Ашылды: '],
    failed:['Не удалось получить ответ. Попробуйте позже. Команды перехода и подсказки по разделам продолжают работать.','Could not get an answer. Try again later. Navigation commands and section help still work.','Жауап алу мүмкін болмады. Кейінірек қайталаңыз. Ашу пәрмендері мен бөлім кеңестері жұмыс істейді.'],
    busy:['Предыдущий вопрос ещё обрабатывается. Подождите немного; команды перехода доступны.','Your previous question is still being processed. Please wait; navigation commands are available.','Алдыңғы сұрақ әлі өңделуде. Біраз күтіңіз; ашу пәрмендері қолжетімді.'],
    expired:['Сеанс закончился. Войдите в портал снова.','Your session has expired. Sign in again.','Сеанс аяқталды. Порталға қайта кіріңіз.'],
    login:['Войти','Sign in','Кіру'],long:['Сократите вопрос до 1200 символов.','Keep your question within 1200 characters.','Сұрақты 1200 таңбаға дейін қысқартыңыз.']
  };
  const lang=()=>typeof i18nGetLang==='function'?i18nGetLang():'ru';
  const t=key=>G.text(S[key],lang()),title=id=>G.text(G.catalog[id]?.title||S[id],lang());
  const storage={get:key=>{try{return sessionStorage.getItem(`aigul:${user.id}:${key}`);}catch{return null;}},set:(key,value)=>{try{sessionStorage.setItem(`aigul:${user.id}:${key}`,value);}catch{}},remove:key=>{try{sessionStorage.removeItem(`aigul:${user.id}:${key}`);}catch{}}};
  const root=document.createElement('aside');root.className='aigul-companion';root.setAttribute('data-user-content','');
  const robot='<span class="aigul-avatar" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3v3M4 12H2m20 0h-2M8 20v1m8-1v1"/><rect x="4" y="6" width="16" height="14" rx="5"/><circle cx="9" cy="12" r=".9" fill="currentColor"/><circle cx="15" cy="12" r=".9" fill="currentColor"/><path d="M9 16h6"/></svg></span>';
  root.innerHTML=`<div class="aigul-greeting" hidden><span data-text="greeting"></span><button type="button" class="aigul-close" data-label="dismiss">×</button></div>
    <section class="aigul-panel" id="aigul-panel" role="region" aria-labelledby="aigul-title" hidden>
      <header class="aigul-header">${robot}<div class="aigul-heading"><h2 id="aigul-title" data-text="name"></h2><p data-text="subtitle"></p></div><button class="aigul-close" type="button" data-label="close">×</button></header>
      <div class="aigul-context"></div><div class="aigul-log" role="log" aria-live="polite" aria-relevant="additions text"></div>
      <div class="aigul-tools"><button type="button" class="aigul-chip" data-text="help"></button><button type="button" class="aigul-chip" data-text="menu"></button></div>
      <form class="aigul-form"><label class="aigul-label" for="aigul-input" data-text="label"></label><div class="aigul-compose"><input id="aigul-input" type="text" maxlength="1200" autocomplete="off" spellcheck="true"><button class="aigul-send" type="submit" data-label="send">↑</button></div>
      <div class="aigul-voice-row"><button class="aigul-mic" type="button" aria-pressed="false" data-label="mic" disabled><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8"/></svg><span class="aigul-mic-label" data-text="mic"></span></button><meter class="aigul-level" min="0" max="1" value="0" data-label="level" hidden></meter></div>
      <p class="aigul-status" role="status"></p><div class="aigul-options"><label><input class="aigul-speak" type="checkbox"><span data-text="speak"></span></label><button class="aigul-stop-speaking" type="button" data-text="stopSpeaking" hidden></button><button class="aigul-cancel" type="button" data-text="cancel" hidden></button></div><p class="aigul-privacy" data-text="privacy"></p></form>
    </section><button class="aigul-launch" type="button" aria-controls="aigul-panel" aria-expanded="false">${robot}<span data-text="name"></span></button>`;
  document.body.append(root);
  const $=s=>root.querySelector(s),panel=$('.aigul-panel'),launch=$('.aigul-launch'),input=$('#aigul-input'),log=$('.aigul-log'),mic=$('.aigul-mic'),status=$('.aigul-status'),cancel=$('.aigul-cancel'),speak=$('.aigul-speak'),greeting=$('.aigul-greeting');
  const page=location.pathname.split('/').pop().replace(/\.html$/,'');
  const visible=e=>e.getClientRects().length>0&&!e.closest('.hidden,[hidden]');
  const overlays=()=>[...document.querySelectorAll('.modal-overlay,.quiz-screen,dialog[open]')].filter(visible).sort((a,b)=>(parseInt(getComputedStyle(a).zIndex)||0)-(parseInt(getComputedStyle(b).zIndex)||0));
  const context=()=>overlays().some(e=>/lesson/i.test(e.id))?'lesson':G.available(user.role).includes(page)||['practice','practice-editor','vr','labs'].includes(page)?page:location.hash.slice(1)||G.home(user.role);
  let initialized=false,pendingQuestion='',requestVersion=0,viewContext='',statusKey='',immersive=false,dirty=false;
  const speaker=new G.Speaker({synthesis:window.speechSynthesis,Utterance:window.SpeechSynthesisUtterance,onChange:active=>{$('.aigul-stop-speaking').hidden=!active;}});
  const records=[];
  const textValue=value=>typeof value==='function'?value():value;
  function say(value){
    if(!speak.checked||!window.speechSynthesis||panel.hidden||document.hidden||voice.current)return;
    speaker.speak(value,lang());
  }
  function silence(){speaker.stop();}
  function message(value,from='assistant',read=true){
    const node=document.createElement('div');node.className='aigul-message';node.dataset.speaker=from;
    if(from==='assistant'&&typeof value==='string'&&typeof EduAIText!=='undefined')EduAIText.render(node,value);else node.textContent=textValue(value);
    log.append(node);records.push({node,value});
    while(records.length>24){const old=records.shift();old.node.remove();old.choices?.remove();}log.scrollTop=log.scrollHeight;
    if(from==='assistant'&&read)say(node.textContent);return node;
  }
  function choices(ids=G.available(user.role)){
    const group=document.createElement('div');group.className='aigul-choices';
    for(const id of ids){const button=document.createElement('button');button.type='button';button.className='aigul-chip';button.dataset.destination=id;button.textContent=title(id);button.addEventListener('click',()=>navigate(id));group.append(button);}
    log.append(group);if(records.length)records.at(-1).choices=group;log.scrollTop=log.scrollHeight;
  }
  function setStatus(key=''){statusKey=key;status.textContent=key?t(key):'';}
  const helper=new G.HelpRequest(async(payload,signal)=>{
    const response=await fetch('/api/guide/help',{method:'POST',signal,headers:{'Content-Type':'application/json',Authorization:'Bearer '+sessionStorage.getItem('token')},body:JSON.stringify(payload)});
    if(!response.ok)throw Object.assign(new Error('guide request'),{status:response.status});
    const result=await response.json();if(typeof result.answer!=='string'||!result.answer.trim())throw new Error('Empty answer');return result;
  });
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  let voiceKind='browser';
  const voiceCallbacks={onText:value=>{
    if(panel.hidden||root.hidden||document.hidden)return;
    if(value.length>1200){if(!input.value.trim())input.value=value.slice(0,1200);setStatus('long');return;}
    if(input.value.trim()){input.value=(input.value+' '+value).slice(0,1200);setStatus('review');}
    else{input.value=value.slice(0,1200);submit();}
  },onState:state=>{
    const active=['listening','requesting','processing'].includes(state);mic.dataset.voiceState=state;mic.setAttribute('aria-pressed',String(active));mic.dataset.label=state==='listening'?'stopMic':active?'cancelVoice':'mic';
    mic.setAttribute('aria-label',t(mic.dataset.label));mic.title=t(mic.dataset.label);$('.aigul-mic-label').dataset.text=mic.dataset.label;$('.aigul-mic-label').textContent=t(mic.dataset.label);$('.aigul-level').hidden=state!=='listening'||voiceKind!=='server';
    if(active)setStatus(state);else if(state==='idle')setStatus(pendingQuestion?'thinking':'ready');else if(['not-allowed','service-not-allowed'].includes(state))setStatus('denied');else setStatus(({'network':'voiceNetwork','audio-capture':'voiceDevice','no-speech':'voiceQuiet','timeout':'voiceQuiet','permission-timeout':'voiceTimeout','request-timeout':'voiceTimeout','audio-unavailable':'audioUnavailable','session-expired':'expired','rate-limit':'busy','provider-unavailable':'voiceProvider','transcription-error':'voiceError'})[state]||'voiceError');
  }};
  let voice=new G.Voice({Recognition,...voiceCallbacks});
  async function configureVoice(){
    setStatus('voiceChecking');
    try{
      const response=await fetch('/api/capabilities',{signal:AbortSignal.timeout(5000)});if(!response.ok)throw Error('capabilities');const capabilities=await response.json();
      const Context=window.AudioContext||window.webkitAudioContext;
      if(capabilities.voice&&window.isSecureContext&&navigator.mediaDevices?.getUserMedia&&Context&&window.AudioWorkletNode){
        voiceKind='server';voice=new AigulAudio.Voice({mediaDevices:navigator.mediaDevices,AudioContext:Context,AudioWorkletNode:window.AudioWorkletNode,...voiceCallbacks,onLevel:value=>{$('.aigul-level').value=value;},transcribe:async(audio,language,signal)=>{
          const res=await fetch('/api/guide/transcribe',{method:'POST',signal,headers:{'Content-Type':'application/json',Authorization:'Bearer '+sessionStorage.getItem('token')},body:JSON.stringify({audio:AigulAudio.base64(audio),language})});
          if(!res.ok)throw Object.assign(Error('transcribe'),{status:res.status});return res.json();
        }});$('.aigul-privacy').dataset.text='privacyServer';$('.aigul-privacy').textContent=t('privacyServer');
      }
    }catch{}
    mic.disabled=voiceKind!=='server'&&!Recognition;setStatus(pendingQuestion?'thinking':mic.disabled?'noVoice':'ready');
  }
  function stopWork(report=false){
    voice.stop();silence();requestVersion++;helper.cancel();
    if(pendingQuestion){if(!input.value.trim())input.value=pendingQuestion;pendingQuestion='';setStatus(report?'stopped':'');}
    cancel.hidden=true;
  }
  function open(focus=true){
    panel.hidden=false;greeting.hidden=true;storage.set('greeted','1');launch.setAttribute('aria-expanded','true');
    if(!initialized){initialized=true;message(()=>t('welcome'),'assistant',false);choices((user.role==='student'?['playlists','schedule','labs']:user.role==='teacher'?['playlists','homework','schedule']:['users','orgstructure','schedule']));}
    refreshContext();if(focus)input.focus({preventScroll:true});
  }
  function close(focus=true){stopWork();panel.hidden=true;launch.setAttribute('aria-expanded','false');if(focus&&!root.hidden)launch.focus({preventScroll:true});}
  function refreshContext(){const next=context();if(viewContext&&next!==viewContext)stopWork();viewContext=next;const label=t('context')+(title(next)||title('home'));if($('.aigul-context').textContent!==label)$('.aigul-context').textContent=label;}
  function navigate(id,confirmed=false){
    const destination=G.destination(id,user.role);if(!destination){message(()=>t('unavailable'));return;}
    voice.stop();silence();
    if(overlays().length){message(()=>t('blocked'));return;}
    if(dirty&&!confirmed){message(()=>t('dirty'));const group=document.createElement('div');group.className='aigul-choices';const button=document.createElement('button');button.className='aigul-chip';button.type='button';button.dataset.text='proceed';button.textContent=t('proceed');button.addEventListener('click',()=>{button.disabled=true;navigate(id,true);});group.append(button);log.append(group);records.at(-1).choices=group;log.scrollTop=log.scrollHeight;return;}
    stopWork();const target=new URL(destination,location.href);
    if(target.pathname===location.pathname&&typeof window.showSection==='function'){
      const section=target.hash.slice(1);if(!document.getElementById('section-'+section)){message(()=>t('unavailable'));return;}
      window.showSection(section);message(()=>t('opened')+title(id==='vr'?'playlists':id));if(id==='vr')message(()=>G.help('vr',user.role,lang()));
    }else{
      if(id!=='assistant')storage.set('arrival',JSON.stringify({path:target.pathname,id}));
      location.assign(target.href);
    }
  }
  async function submit(){
    const question=input.value.trim();if(!question)return;if(question.length>1200){setStatus('long');return;}
    const action=G.parse(question,user.role);
    if(action.type==='question'&&pendingQuestion){setStatus('busy');return;}
    voice.stop();silence();input.value='';setStatus();message(question,'user',false);
    switch(action.type){
      case 'empty':return;
      case 'close':close();return;
      case 'navigate':navigate(action.id);return;
      case 'help':{const id=action.id||context();message(()=>G.help(id,user.role,lang()));return;}
      case 'choose':message(()=>t('choose'));choices(action.ids);return;
      case 'menu':message(()=>t('menuIntro'));choices();return;
      case 'unavailable':message(()=>t('unavailable'));choices();return;
      case 'manual':case 'negated':message(()=>t(action.type));return;
    }
    pendingQuestion=question;cancel.hidden=false;setStatus('thinking');const version=++requestVersion;
    try{const result=await helper.send({question,context:context(),language:lang()});if(version!==requestVersion||!result)return;message(result.answer);setStatus();}
    catch(error){if(version!==requestVersion)return;if(!input.value.trim())input.value=question;
      message(()=>t(error.status===401?'expired':error.status===409||error.status===429?'busy':'failed'));
      if(error.status===401){const link=document.createElement('a');link.href='index.html';link.className='aigul-chip';link.textContent=t('login');log.append(link);}setStatus();
    }finally{if(version===requestVersion){pendingQuestion='';cancel.hidden=true;}}
  }
  function translate(){root.querySelectorAll('[data-text]').forEach(e=>{e.textContent=t(e.dataset.text);});root.querySelectorAll('[data-label]').forEach(e=>{e.setAttribute('aria-label',t(e.dataset.label));e.title=t(e.dataset.label);});root.querySelectorAll('[data-destination]').forEach(e=>{e.textContent=title(e.dataset.destination);});input.placeholder=t('placeholder');records.forEach(r=>{if(typeof r.value==='function')r.node.textContent=r.value();});setStatus(statusKey);refreshContext();}
  root.addEventListener('click',e=>e.stopPropagation());
  $('.aigul-form').addEventListener('submit',e=>{e.preventDefault();submit();});
  launch.addEventListener('click',()=>panel.hidden?open():close());$('.aigul-header .aigul-close').addEventListener('click',()=>close());
  greeting.querySelector('button').addEventListener('click',()=>{greeting.hidden=true;storage.set('greeted','1');});greeting.querySelector('span').addEventListener('click',()=>open());
  $('[data-text="help"]').addEventListener('click',()=>{voice.stop();const id=context();message(()=>G.help(id,user.role,lang()));});
  $('[data-text="menu"]').addEventListener('click',()=>{voice.stop();message(()=>t('menuIntro'));choices();});
  cancel.addEventListener('click',()=>stopWork(true));mic.addEventListener('click',()=>{silence();if(!voice.current)voice.start(lang());else if(voice.state==='listening'&&voice.finish)voice.finish();else voice.stop();});
  speak.checked=storage.get('speak')==='1';speak.disabled=!window.speechSynthesis;speak.addEventListener('change',()=>{storage.set('speak',speak.checked?'1':'0');if(!speak.checked)silence();});
  $('.aigul-stop-speaking').addEventListener('click',()=>{silence();mic.focus({preventScroll:true});});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden&&!root.hidden){e.preventDefault();e.stopImmediatePropagation();close();}},true);
  document.addEventListener('input',e=>{if(!root.contains(e.target)&&(page==='practice'||page==='practice-editor'||e.target.closest('#section-profile')))dirty=true;});
  document.addEventListener('edu:section',refreshContext);window.addEventListener('hashchange',refreshContext);
  document.addEventListener('i18n:changed',()=>{stopWork();translate();});
  window.addEventListener('pagehide',()=>stopWork());document.addEventListener('visibilitychange',()=>{if(document.hidden)stopWork();});
  // Keep modal keyboard trapping intact; never navigate away from a lesson/editor dialog.
  let host=document.body;
  function syncSurface(){
    const top=overlays().at(-1),hidden=Boolean(immersive||document.fullscreenElement||document.body.classList.contains('phone-view')||document.body.classList.contains('tutor-open')||top?.classList.contains('quiz-screen')||document.querySelector('.call-overlay:not(.hidden):not([hidden])'));
    if(root.hidden!==hidden){root.hidden=hidden;if(hidden)stopWork();}
    const parent=top&&!hidden?top:document.body;
    if(parent!==host){stopWork();host=parent;parent.append(root);}
    refreshContext();
  }
  new MutationObserver(syncSurface).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden','open']});
  document.addEventListener('fullscreenchange',syncSurface);
  // Capture also covers VR scenes created after the lesson has loaded.
  document.addEventListener('enter-vr',()=>{immersive=true;syncSurface();},true);
  document.addEventListener('exit-vr',()=>{immersive=false;syncSurface();},true);
  translate();syncSurface();configureVoice();
  let arrival;try{arrival=JSON.parse(storage.get('arrival'));}catch{}storage.remove('arrival');
  if(arrival?.path===location.pathname&&G.available(user.role).includes(arrival.id)){open(false);message(()=>t('opened')+title(arrival.id==='vr'?'playlists':arrival.id),'assistant',false);if(arrival.id==='vr')message(()=>G.help('vr',user.role,lang()),'assistant',false);}
  else if(page===user.role&&!storage.get('greeted')){greeting.hidden=false;storage.set('greeted','1');}
});
