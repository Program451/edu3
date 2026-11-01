'use strict';
const { GEMINI_API_KEY } = require('../config');
// All provider requests have a bound on input, response duration and output.
async function complete(messages, options = {}) {
  const unavailable = message => Object.assign(new Error(message), {status:503});
  if (!GEMINI_API_KEY) throw unavailable('AI пока не настроен администратором. Материалы урока доступны без AI.');
  let response, data;
  try {
    response = await fetch('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', {
      method: 'POST', signal: options.signal?AbortSignal.any([options.signal,AbortSignal.timeout(45000)]):AbortSignal.timeout(45000),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${GEMINI_API_KEY}` },
      body: JSON.stringify({ model: (options.audio && process.env.GEMINI_AUDIO_MODEL) || (options.vision && process.env.GEMINI_VISION_MODEL) || process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite', messages,
        max_tokens: options.max_tokens || 1200, temperature: options.temperature ?? 0.6,
        response_format:options.json?{type:'json_object'}:undefined,
        reasoning_effort: 'low' })
    });
    if (!response.ok) throw unavailable(response.status === 429 ? 'Лимит Gemini временно исчерпан. Повторите запрос позже.'
      : response.status === 400 || response.status === 401 || response.status === 403 ? 'Gemini отклонил запрос. Администратору нужно проверить API-ключ, доступ к модели и формат изображения.'
      : response.status === 404 ? 'Выбранная модель Gemini недоступна. Проверьте GEMINI_MODEL на сервере.'
      : 'Gemini временно недоступен. Повторите запрос позже.');
    data = await response.json();
  } catch (e) {
    if (e.status === 503) throw e;
    throw unavailable(e.name === 'TimeoutError' || e.name === 'AbortError'
      ? 'Ответ AI занял слишком много времени. Повторите вопрос.' : 'Не удалось получить ответ Gemini. Попробуйте позже.');
  }
  const answer = data.choices?.[0]?.message?.content;
  if (typeof answer !== 'string' || !answer.trim()) throw unavailable('AI не вернул ответ. Попробуйте уточнить вопрос.');
  return answer.trim() + (data.choices?.[0]?.finish_reason === 'length' ? '\n\nОтвет достиг ограничения длины. Попросите продолжить.' : '');
}
module.exports = { complete };
