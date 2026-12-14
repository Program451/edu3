'use strict';
// Shared helpers for the VR classroom and the AR computer lab.
const XRKit = (() => {
  // A-Frame's bundled MSDF font has no Cyrillic, so text is drawn on a canvas texture.
  function wrap(ctx, text, width) {
    const lines = [];
    for (const paragraph of String(text || '').split('\n')) {
      let line = '';
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const next = line ? line + ' ' + word : word;
        if (ctx.measureText(next).width > width && line) { lines.push(line); line = word; } else line = next;
      }
      lines.push(line);
    }
    return lines;
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  class TextPanel {
    constructor(THREE, {width = 1024, height = 256, worldWidth = 1, background = '#12364b', color = '#eaf7ff', radius = 36, border = '#59d8c0', paint = null} = {}) {
      this.T = THREE; this.canvas = document.createElement('canvas'); this.canvas.width = width; this.canvas.height = height;
      this.ctx = this.canvas.getContext('2d'); Object.assign(this, {background, color, radius, border, paint});
      this.texture = new THREE.CanvasTexture(this.canvas); this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 4;
      this.material = new THREE.MeshBasicMaterial({map: this.texture, transparent: true, side: THREE.DoubleSide, depthWrite: false});
      this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(worldWidth, worldWidth * height / width), this.material);
    }
    clear() {
      const {ctx, canvas} = this; ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (this.paint) this.paint(ctx, canvas.width, canvas.height);
      else if (this.background) { roundRect(ctx, 4, 4, canvas.width - 8, canvas.height - 8, this.radius); ctx.fillStyle = this.background; ctx.fill(); if (this.border) { ctx.lineWidth = 6; ctx.strokeStyle = this.border; ctx.stroke(); } }
    }
    label(text, {size = 0.42, weight = 650, color} = {}) {
      this.clear(); const {ctx, canvas} = this; let px = Math.round(canvas.height * size);
      ctx.font = `${weight} ${px}px Inter, "Segoe UI", Arial, sans-serif`;
      while (ctx.measureText(text).width > canvas.width * .9 && px > 12) { px -= 2; ctx.font = `${weight} ${px}px Inter, "Segoe UI", Arial, sans-serif`; }
      ctx.fillStyle = color || this.color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
      this.texture.needsUpdate = true; return this;
    }
    // Board-style layout: small eyebrow, title, wrapped body.
    page({eyebrow = '', title = '', body = '', footer = ''} = {}) {
      this.clear(); const {ctx, canvas} = this, pad = canvas.width * .05, max = canvas.width - pad * 2; let y = pad;
      const font = (px, w) => ctx.font = `${w} ${px}px Inter, "Segoe UI", Arial, sans-serif`;
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      if (eyebrow) { font(canvas.height * .045, 700); ctx.fillStyle = '#8effd7'; ctx.fillText(eyebrow.toUpperCase(), pad, y); y += canvas.height * .08; }
      if (title) { font(canvas.height * .085, 750); ctx.fillStyle = '#ffffff'; for (const line of wrap(ctx, title, max).slice(0, 2)) { ctx.fillText(line, pad, y); y += canvas.height * .1; } y += canvas.height * .02; }
      let px = canvas.height * .06; const bottom = canvas.height - pad - (footer ? canvas.height * .07 : 0);
      let lines; for (;;) { font(px, 450); lines = wrap(ctx, body, max); if (y + lines.length * px * 1.35 <= bottom || px < canvas.height * .03) break; px *= .92; }
      ctx.fillStyle = this.color; for (const line of lines) { if (y + px > bottom) break; ctx.fillText(line, pad, y); y += px * 1.35; }
      if (footer) { font(canvas.height * .04, 600); ctx.fillStyle = '#9fb8d6'; ctx.fillText(footer, pad, canvas.height - pad - canvas.height * .04); }
      this.texture.needsUpdate = true; return this;
    }
    dispose() { this.texture.dispose(); this.material.dispose(); this.mesh.geometry.dispose(); }
  }

  // Unified WebXR "select": hand pinch, controller trigger or a screen tap (phone AR).
  class Pointer {
    constructor({THREE, renderer, targets, onHit = () => {}, onMiss = () => {}, rig = () => null, accept = () => true}) {
      Object.assign(this, {T: THREE, renderer, targets, onHit, onMiss, rig, accept}); this.raycaster = new THREE.Raycaster(); this.raycaster.far = 20;
      this.handler = event => this.select(event);
    }
    attach(session) { this.detach(); this.session = session; session.addEventListener('select', this.handler); }
    detach() { this.session?.removeEventListener('select', this.handler); this.session = null; }
    ray(frame, source) {
      const space = this.renderer.xr.getReferenceSpace(); const pose = space && frame.getPose(source.targetRaySpace, space); if (!pose) return null;
      const T = this.T, matrix = new T.Matrix4().fromArray(pose.transform.matrix), parent = this.rig();
      if (parent) { parent.updateMatrixWorld(); matrix.premultiply(parent.matrixWorld); }
      const origin = new T.Vector3().setFromMatrixPosition(matrix), direction = new T.Vector3(0, 0, -1).transformDirection(matrix);
      return {origin, direction};
    }
    select(event) {
      if (!this.accept(event.inputSource)) return;
      const ray = this.ray(event.frame, event.inputSource); if (!ray) return;
      this.raycaster.set(ray.origin, ray.direction);
      const hit = this.raycaster.intersectObjects(this.targets(), true).find(h => h.object.visible !== false);
      if (hit) this.onHit(hit, event); else this.onMiss(event, ray);
    }
  }

  // Thin client for the portal's Aigul endpoints (Gemini key stays on the server).
  class Tutor {
    constructor({lessonId = null, title = ''} = {}) { Object.assign(this, {lessonId, title}); }
    async ask(question, {signal} = {}) {
      if (!this.threadId) {
        const body = this.lessonId ? {lesson_id: this.lessonId} : {title: this.title || 'Айгуль'};
        const thread = await eduRequest('/api/ai/threads', {method: 'POST', signal, body: JSON.stringify(body)}); this.threadId = thread.id;
      }
      const data = await eduRequest('/api/ai/ask', {method: 'POST', signal, body: JSON.stringify({question, thread_id: this.threadId, request_id: crypto.randomUUID()})});
      return data.answer || '';
    }
  }

  function plain(text) { return String(text || '').replace(/\*\*|__|`|#+\s?/g, '').replace(/\s*\[\d+\]/g, '').replace(/[ \t]+/g, ' ').trim(); }

  // Splits a lesson explanation into board slides. Works with numbered lists, bullets or paragraphs.
  function steps(answer, limit = 6) {
    const text = plain(answer); const out = [];
    const marker = /^\s*(?:шаг\s*)?(\d+)[.):]\s*|^\s*[-•*]\s+/i;
    let current = null;
    for (const raw of text.split('\n')) {
      const line = raw.trim(); if (!line) continue;
      if (marker.test(line)) {
        current && out.push(current);
        const content = line.replace(marker, ''); const parts = content.split(/\s+[—–-]\s+|:\s+|\s*\|\s*/);
        current = parts.length > 1 && parts[0].length <= 70 ? {title: parts[0], body: parts.slice(1).join(' ')} : {title: '', body: content};
      } else if (current) current.body += (current.body ? ' ' : '') + line;
      else out.push({title: '', body: line});
    }
    current && out.push(current);
    const merged = out.filter(s => (s.title + s.body).trim()).map(s => ({title: s.title.slice(0, 90), body: s.body.slice(0, 520)}));
    return merged.slice(0, limit);
  }

  // Parses "ВОПРОС / A) B) C) / ОТВЕТ: B" into a quiz card.
  function quiz(answer) {
    const text = plain(answer); const options = []; let question = '', correct = '';
    for (const raw of text.split('\n')) {
      const line = raw.trim(); let m;
      if ((m = line.match(/^(?:вопрос|question)\s*[:.]\s*(.+)/i))) question = m[1];
      else if ((m = line.match(/^([ABCАБВ])[).:]\s*(.+)/i))) options.push({key: 'ABC'['ABCАБВ'.indexOf(m[1].toUpperCase()) % 3], text: m[2]});
      else if ((m = line.match(/^(?:ответ|answer|правильный ответ)\s*[:.]\s*([ABCАБВ])/i))) correct = 'ABC'['ABCАБВ'.indexOf(m[1].toUpperCase()) % 3];
      else if (!question && !options.length && line.endsWith('?')) question = line;
    }
    return question && options.length >= 2 && correct ? {question, options: options.slice(0, 3), correct} : null;
  }

  function speak(text, {onStart, onEnd} = {}) {
    const synth = window.speechSynthesis; if (!synth || !window.SpeechSynthesisUtterance) { onEnd?.(); return false; }
    synth.cancel(); const u = new SpeechSynthesisUtterance(plain(text).slice(0, 1200));
    const lang = (typeof i18nGetLang === 'function' && i18nGetLang()) || 'ru';
    u.lang = {ru: 'ru-RU', kk: 'kk-KZ', en: 'en-US'}[lang] || 'ru-RU';
    const voice = synth.getVoices().find(v => v.lang?.toLowerCase().startsWith(u.lang.slice(0, 2)) && /female|жен|milena|irina|alena|google/i.test(v.name)) || synth.getVoices().find(v => v.lang?.toLowerCase().startsWith(u.lang.slice(0, 2)));
    if (voice) u.voice = voice; u.rate = 1; u.pitch = 1.1;
    u.onstart = () => onStart?.(); u.onend = u.onerror = () => onEnd?.(); synth.speak(u); return true;
  }

  return {TextPanel, Pointer, Tutor, steps, quiz, plain, speak, wrap};
})();
if (typeof module !== 'undefined') module.exports = XRKit;
