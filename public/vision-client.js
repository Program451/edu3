'use strict';
// Frames stay in memory until the user submits the form. No recording/upload loop.
const EduVision = {
  capture(source) {
    const width = source.videoWidth || source.naturalWidth;
    const height = source.videoHeight || source.naturalHeight;
    if (!width || !height || ('readyState' in source && source.readyState < 2))
      throw new Error('Изображение ещё не готово. Подождите и повторите снимок.');
    const scale = Math.min(1, 1280 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Браузер не поддерживает создание снимка.');
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/jpeg', .84);
    canvas.width = canvas.height = 1;
    if (!data.startsWith('data:image/jpeg;base64,') || data.length > 2796244)
      throw new Error('Не удалось подготовить снимок до 2 МБ. Попробуйте другое изображение.');
    return data;
  },
  async fromFile(file) {
    if (!file || !['image/jpeg','image/png','image/webp'].includes(file.type))
      throw new Error('Выберите фото в формате JPEG, PNG или WebP.');
    if (file.size > 10 * 1024 * 1024) throw new Error('Выберите файл размером до 10 МБ.');
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      if (img.naturalWidth * img.naturalHeight > 32000000) throw new Error('Фото слишком большое. Уменьшите его до 32 мегапикселей.');
      return this.capture(img);
    } finally { URL.revokeObjectURL(url); }
  }
};
if (typeof module !== 'undefined') module.exports = {EduVision};
