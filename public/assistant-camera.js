'use strict';
// Kept independent of rendering: a camera failure must never destroy the AR view.
class AssistantCamera {
  constructor({video, mediaDevices, secure = true, onState = () => {}, timeout = 20000}) {
    Object.assign(this, {video, mediaDevices, secure, onState, timeout});
    this.generation = 0;
    this.stream = null;
    this.timer = null;
  }
  stop(message = 'Камера выключена. Помощник остаётся в 3D-пространстве.') {
    this.generation++;
    clearTimeout(this.timer);
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = null;
    this.video.srcObject = null;
    this.onState('idle', message);
  }
  async start(facingMode = 'environment') {
    this.stop();
    const generation = this.generation;
    if (!this.secure || !this.mediaDevices?.getUserMedia) {
      this.onState('error', 'Для камеры откройте сайт через HTTPS или localhost в совместимом браузере. 3D-помощник уже доступен.');
      return false;
    }
    this.onState('pending', 'Разрешите камеру в окне браузера. Можно отменить ожидание.');
    this.timer = setTimeout(() => {
      if (generation !== this.generation) return;
      this.stop();
      this.onState('error', 'Браузер ещё не разрешил камеру. Проверьте значок камеры в адресной строке и повторите.');
    }, this.timeout);
    try {
      const stream = await this.mediaDevices.getUserMedia({video: {facingMode: {ideal: facingMode}, width: {ideal: 1280}}, audio: false});
      if (generation !== this.generation) { stream.getTracks().forEach(track => track.stop()); return false; }
      this.stream = stream;
      this.video.srcObject = stream;
      await this.video.play();
      if (generation !== this.generation) return false;
      clearTimeout(this.timer);
      stream.getVideoTracks().forEach(track => track.addEventListener('ended', () => {
        if (generation !== this.generation) return;
        this.stop('Камера отключена устройством. Можно включить её снова.');
      }, {once: true}));
      this.onState('live', 'Камера включена. Сделайте снимок для ИИ: в Gemini он уйдёт только после нажатия «Отправить».');
      return true;
    } catch (error) {
      if (generation !== this.generation) return false;
      this.stop();
      const messages = {
        NotAllowedError: 'Доступ к камере запрещён. Разрешите камеру для этого сайта в адресной строке браузера и повторите.',
        NotFoundError: 'Камера не найдена. Подключите её или используйте 3D-помощника без камеры.',
        NotReadableError: 'Камера занята другим приложением или отключена в системе. Освободите её и повторите.',
        OverconstrainedError: 'Камера не поддерживает этот режим. Попробуйте другую камеру.',
        SecurityError: 'Браузер заблокировал камеру. Откройте сайт по HTTPS или на localhost.'
      };
      this.onState('error', messages[error.name] || 'Не удалось включить камеру. Проверьте подключение и разрешения браузера.');
      return false;
    }
  }
}
if (typeof module !== 'undefined') module.exports = {AssistantCamera};
