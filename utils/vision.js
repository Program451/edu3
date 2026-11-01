'use strict';
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const badImage = message => Object.assign(new Error(message), {status: 400});

// Accept only inline raster images. Never let a client make the provider fetch URLs.
function validateImage(image) {
  if (image === undefined || image === null) return null;
  if (typeof image !== 'string' || image.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + 40)
    throw badImage('Изображение слишком большое. Максимум — 2 МБ.');
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(image);
  if (!match || match[2].length % 4 !== 0) throw badImage('Прикрепите изображение JPEG, PNG или WebP.');
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length > MAX_IMAGE_BYTES || bytes.length < 12 || bytes.toString('base64') !== match[2])
    throw badImage('Изображение повреждено или превышает 2 МБ.');
  const mime = match[1];
  const valid = mime === 'image/jpeg' ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    : mime === 'image/png' ? bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
      : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  if (!valid) throw badImage('Содержимое файла не соответствует формату изображения.');
  return image;
}
function visualQuestion(question, image) {
  return image ? [{type:'text', text:question}, {type:'image_url', image_url:{url:image}}] : question;
}
module.exports = {validateImage, visualQuestion, MAX_IMAGE_BYTES};
