'use strict';
// Side-by-side preview for phone viewers; a monoscopic 360 video stays monoscopic.
class PhoneView {
 constructor({scene,onStart=()=>{},onStop=()=>{},play,recenter}){
  Object.assign(this,{scene,onStart,onStop});this.generation=0;this.active=false;
  this.controls=document.createElement('div');this.controls.className='phone-controls';this.controls.hidden=true;
  for(const [text,action] of [['Пауза / смотреть',play],['По центру',recenter],['Выйти из режима очков',()=>this.stop()]]){const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=action;this.controls.append(b);}document.body.append(this.controls);
  this.note=document.createElement('p');this.note.className='phone-view-note';this.note.hidden=true;document.body.append(this.note);
  this.resize=()=>{if(this.active)this.scene.resize();};this.fullscreenChange=()=>{if(this.active&&this.fullscreenOwned&&!document.fullscreenElement)this.stop();else this.resize();};
  document.addEventListener('fullscreenchange',this.fullscreenChange);window.addEventListener('orientationchange',this.resize);
 }
 start(){
  if(this.active||this.closed)return;const r=this.scene.renderer,T=AFRAME.THREE;if(!r||r.xr?.isPresenting)throw Error('Сначала завершите текущую VR-сессию.');
  const generation=++this.generation;this.active=true;const stereo=new T.StereoCamera();stereo.aspect=.5;stereo.eyeSep=0;
  const size=new T.Vector2(),viewport=new T.Vector4(),scissor=new T.Vector4();this.original=r.render;const original=this.original,self=this;
  this.render=function(world,camera){
   if(!self.active||r.xr?.isPresenting||world!==self.scene.object3D||!camera.isPerspectiveCamera)return original.call(r,world,camera);
   r.getSize(size);if(size.x<2||size.y<1)return;world.updateMatrixWorld();camera.updateMatrixWorld();stereo.update(camera);
   r.getViewport(viewport);r.getScissor(scissor);const test=r.getScissorTest(),clear=r.autoClear,left=Math.floor(size.x/2);
   try{r.autoClear=true;r.setScissorTest(true);r.setViewport(0,0,left,size.y);r.setScissor(0,0,left,size.y);original.call(r,world,stereo.cameraL);r.setViewport(left,0,size.x-left,size.y);r.setScissor(left,0,size.x-left,size.y);original.call(r,world,stereo.cameraR);}
   finally{r.autoClear=clear;r.setViewport(viewport);r.setScissor(scissor);r.setScissorTest(test);}
  };r.render=this.render;
  document.body.classList.add('phone-view');this.controls.hidden=this.note.hidden=false;this.note.textContent='Поверните телефон горизонтально. Два экрана без калибровки линз; при неудобстве вернитесь к обычному просмотру.';this.onStart();this.resize();
  try{const Orientation=window.DeviceOrientationEvent;if(typeof Orientation?.requestPermission==='function')Orientation.requestPermission().then(result=>{if(!this.active||generation!==this.generation)return;if(result==='granted')this.scene.emit('deviceorientationpermissiongranted');else this.note.textContent='Датчики движения не разрешены. Обзор можно поворачивать пальцем.';}).catch(()=>{if(this.active&&generation===this.generation)this.note.textContent='Датчики движения недоступны. Обзор можно поворачивать пальцем.';});}catch{}
  if(!document.fullscreenElement&&document.documentElement.requestFullscreen){try{document.documentElement.requestFullscreen().then(()=>{if(!this.active||generation!==this.generation){if(!this.active&&document.fullscreenElement===document.documentElement)document.exitFullscreen().catch(()=>{});return;}this.fullscreenOwned=true;screen.orientation?.lock?.('landscape').catch(()=>{});this.resize();}).catch(()=>{});}catch{}}
  try{navigator.wakeLock?.request('screen').then(lock=>{if(!this.active||generation!==this.generation)lock.release().catch(()=>{});else this.wakeLock=lock;}).catch(()=>{});}catch{}
 }
 stop(){
  if(!this.active)return;this.active=false;this.generation++;const r=this.scene.renderer;if(r?.render===this.render)r.render=this.original;
  document.body.classList.remove('phone-view');this.controls.hidden=this.note.hidden=true;this.wakeLock?.release().catch(()=>{});this.wakeLock=null;
  if(this.fullscreenOwned){try{screen.orientation?.unlock?.();}catch{}if(document.fullscreenElement===document.documentElement)document.exitFullscreen().catch(()=>{});}this.fullscreenOwned=false;this.onStop();this.scene.resize();
 }
 close(){this.stop();this.closed=true;document.removeEventListener('fullscreenchange',this.fullscreenChange);window.removeEventListener('orientationchange',this.resize);this.controls.remove();this.note.remove();}
}
if(typeof module!=='undefined')module.exports={PhoneView};
