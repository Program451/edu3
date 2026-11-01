'use strict';

// A call is ready only after both authentication and room admission succeed.
function eduOpenCall({ url, token, message, onSocket, onMessage, onClose, signal,
  timeoutMs = 15000, Socket = WebSocket }) {
  return new Promise((resolve, reject) => {
    const ws = new Socket(url);
    let ready = false, closed = false, authenticated = false, chain = Promise.resolve();
    const finish = (error) => {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      ws.onclose = ws.onerror = ws.onmessage = ws.onopen = null;
      ws.close();
      if (ready) { if (error.name !== 'AbortError') onClose?.(error); } else reject(error);
    };
    const cancel = () => finish(new DOMException('Подключение отменено', 'AbortError'));
    const timer = setTimeout(() => finish(new Error('Сервер звонка не ответил. Попробуйте ещё раз.')), timeoutMs);
    onSocket?.(ws);
    ws.onopen = () => ws.send(JSON.stringify({ type: 'auth', token }));
    ws.onclose = () => finish(new Error('Соединение со звонком закрыто'));
    ws.onerror = () => finish(new Error('Не удалось подключиться к серверу звонков'));
    ws.onmessage = (event) => {
      chain = chain.then(async () => {
        if (closed) return;
        const data = JSON.parse(event.data);
        if (!data || typeof data.type !== 'string') throw new Error('Некорректный ответ сервера звонков');
        if (data.type === 'auth-ok' && !authenticated) {
          authenticated = true;
          ws.send(JSON.stringify(message));
          return;
        }
        if (!ready && data.type === 'error') throw new Error(data.error || 'Не удалось войти в звонок');
        if (!authenticated) throw new Error('Сервер не подтвердил вход в звонок');
        await onMessage(data);
        if (!closed && !ready && data.type === 'room-state') {
          ready = true;
          clearTimeout(timer);
          resolve(ws);
        }
      }).catch(finish);
    };
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) cancel();
  });
}

// getUserMedia cannot be aborted: release streams granted after cancellation.
function eduCallMedia(signal, mediaDevices = navigator.mediaDevices, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (error, stream) => {
      if (settled) { stream?.getTracks().forEach(track => track.stop()); return; }
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      if (error) reject(error); else resolve(stream);
    };
    const cancel = () => done(new DOMException('Подключение отменено', 'AbortError'));
    const timer = setTimeout(() => done(new Error('Нет ответа на запрос камеры и микрофона. Разрешите доступ и повторите вход.')), timeoutMs);
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) return cancel();
    if (!mediaDevices?.getUserMedia) return done(new Error('Камера недоступна. Откройте приложение через HTTPS или localhost.'));
    mediaDevices.getUserMedia({ video: true, audio: true }).then(stream => done(null, stream), () =>
      done(new Error('Нет доступа к камере или микрофону. Проверьте разрешения браузера и повторите вход.')));
  });
}
