'use strict';
class ImmersiveAR {
  constructor(avatar, {overlay, status}) { Object.assign(this, {avatar, overlay, status});this.generation=0;this.active=false;this.pending=false; }
  async start() {
    if (!window.isSecureContext || !navigator.xr) throw new Error('Размещение на поверхности требует HTTPS и устройства с WebXR AR. Камера и ИИ доступны в обычном режиме.');
    const a = this.avatar, T = window.AFRAME.THREE;
    if (a.disposed || a.immersive || this.pending) return;
    const generation=++this.generation;this.pending=true;this.placed=false;
    let session;
    try {
      // Request immediately from the click, before any unrelated asynchronous work.
      session = await navigator.xr.requestSession('immersive-ar', {
        requiredFeatures:['hit-test'], optionalFeatures:['dom-overlay'], domOverlay:{root:this.overlay}
      });
      if (a.disposed||generation!==this.generation) { await session.end(); return; }
      this.session = session;
      if(!session.domOverlayState)throw new Error('DOM Overlay is unavailable');
      this.overlay.hidden = false;
      this.status.textContent = 'Медленно наведите устройство на пол или стол. Когда появится кольцо, коснитесь экрана.';
      a.immersive = true;this.active=true;cancelAnimationFrame(a.frame); a.frame = null;
      this.anchor = new T.Group(); this.anchor.visible = false; this.anchor.scale.setScalar(.2);
      a.scene.add(this.anchor); this.anchor.add(a.robot); a.orbit.visible = false;
      this.reticle = new T.Mesh(new T.RingGeometry(.08,.105,32).rotateX(-Math.PI/2), new T.MeshBasicMaterial({color:0x8effd7,side:T.DoubleSide}));
      this.reticle.matrixAutoUpdate = false; this.reticle.visible = false; a.scene.add(this.reticle);
      this.onEnd = () => {if(this.session===session)this.cleanup();};
      session.addEventListener('end', this.onEnd, {once:true});
      this.onSelect = () => {
        if (!this.reticle?.visible) return;
        this.anchor.position.setFromMatrixPosition(this.reticle.matrix);
        this.anchor.quaternion.setFromRotationMatrix(this.reticle.matrix);
        this.anchor.visible = true; this.placed = true; this.reticle.visible = false;
        this.status.textContent = 'Айгуль размещена. Обойдите её вокруг. Для анализа снимка вернитесь к ИИ.';
      };
      session.addEventListener('select', this.onSelect);
      // UI taps should not also place the model on the surface behind the button.
      this.onBeforeSelect = e => { if (e.target.closest('button')) e.preventDefault(); };
      this.overlay.addEventListener('beforexrselect', this.onBeforeSelect);
      a.renderer.xr.enabled = true; a.renderer.xr.setReferenceSpaceType('local');
      await a.renderer.xr.setSession(session);
      if (this.session !== session) return;
      const viewer = await session.requestReferenceSpace('viewer');
      if(this.session!==session)return;
      const hitSource = await session.requestHitTestSource({space:viewer});
      if (this.session !== session) { hitSource.cancel(); return; }
      this.hitSource = hitSource;
      a.renderer.setAnimationLoop((time, frame) => {
        if (a.disposed || this.session!==session) return;
        if (frame && !this.placed) {
          try{const hit = frame.getHitTestResults(this.hitSource)[0];
          const pose = hit?.getPose(a.renderer.xr.getReferenceSpace());
          this.reticle.visible = !!pose;
          if (pose) this.reticle.matrix.fromArray(pose.transform.matrix);}catch{this.reticle.visible=false;}
        }
        a.update(time); a.renderer.render(a.scene,a.camera);
      });
    } catch (error) {
      const cancelled=generation!==this.generation||a.disposed;
      if (session) await session.end().catch(() => {});
      if((session&&this.session===session)||generation===this.generation)this.cleanup();
      if(cancelled)return;
      throw new Error(error.name === 'NotAllowedError' ? 'Доступ к AR не разрешён. Можно продолжить с обычной камерой.' : 'Не удалось начать AR с поиском поверхности. Используйте камеру или попробуйте совместимое устройство.');
    }finally{if(generation===this.generation)this.pending=false;}
  }
  reset() {
    this.placed = false;
    if (this.anchor) this.anchor.visible = false;
    this.status.textContent = 'Наведите устройство на новую поверхность и коснитесь экрана, когда появится кольцо.';
  }
  async end() {
    this.generation++;this.pending=false;const session=this.session;
    if(session){try{await session.end();}catch{}finally{if(this.session===session)this.cleanup();}}
  }
  cleanup() {
    if(!this.session&&!this.active&&!this.pending)return;
    const a = this.avatar;
    this.generation++;this.pending=false;
    if (this.session) { if(this.onSelect)this.session.removeEventListener('select',this.onSelect);if(this.onEnd)this.session.removeEventListener('end',this.onEnd); }
    this.session = null;try{this.hitSource?.cancel();}catch{}this.hitSource = null;
    this.overlay.hidden = true; this.overlay.removeEventListener('beforexrselect',this.onBeforeSelect);
    if (!this.active) return;this.active=false;
    a.renderer.setAnimationLoop(null); a.immersive = false;
    a.scene.add(a.robot); this.anchor?.removeFromParent(); a.orbit.visible = true;
    this.reticle?.removeFromParent(); this.reticle?.geometry.dispose(); this.reticle?.material.dispose();
    this.reticle = null; this.anchor = null;
    a.camera.position.set(0,.55,6.8); a.camera.lookAt(0,.15,0);
    if (!a.disposed) { a.fit(); a.animate(performance.now()); }
  }
}
if (typeof module !== 'undefined') module.exports = {ImmersiveAR};
