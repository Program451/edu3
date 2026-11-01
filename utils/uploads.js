'use strict';
const multer   = require('multer');
const path     = require('path');
const fs       = require('fs');
const r2Storage = require('../r2-storage');
const { UPLOADS } = require('../config');
const cloudFiles = require('./cloud-files').configured();

// ─────────────────────────────────────────────
// MULTER — настройка загрузки файлов
// ─────────────────────────────────────────────
function makeStorage() {
  const diskEngine = multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOADS),
    filename:    (req, file, cb) => {
      const ext  = path.extname(file.originalname);
      const name = require('node:crypto').randomUUID() + ext;
      cb(null, name);
    }
  });
  // In cloud mode, acknowledge an upload only after its complete durable copy.
  // R2 remains an optional secondary mirror for installations with local disks.
  return {
    _handleFile(req, file, cb) {
      diskEngine._handleFile(req, file, async (err, info) => {
        if (err) return cb(err);
        if (!checkFileSignature(info.path,path.extname(file.originalname))) {
          await fs.promises.rm(info.path,{force:true}).catch(()=>{});
          return cb(new Error('Содержимое файла не соответствует его формату.'));
        }
        try { await cloudFiles.put(info.path,info.filename); }
        catch (error) {
          await fs.promises.rm(info.path,{force:true}).catch(()=>{});
          console.error('[cloud-files] Upload failed:',error.code||error.name);
          return cb(new Error('Не удалось сохранить файл в облаке. Проверьте свободное место или попробуйте позже.'));
        }
        r2Storage.uploadFileToR2(info.path, info.filename)
          .catch(e => console.error('[r2-storage] Ошибка фоновой загрузки:', e.message));
        cb(null, info);
      });
    },
    _removeFile(req, file, cb) {
      cloudFiles.remove(file.filename).catch(error=>console.error('[cloud-files] Cleanup failed:',error.code||error.name))
        .finally(()=>diskEngine._removeFile(req,file,cb));
    }
  };
}

// Доп. проверка содержимого файла по "магическим байтам" (сигнатуре), а не
// только по расширению из имени файла. fileFilter выше уже отсекает
// неподходящие расширения, но расширение — это просто текст в имени файла,
// его может подделать сам браузер/клиент. Эта проверка читает первые байты
// уже сохранённого файла и убеждается, что они соответствуют заявленному
// типу — защищает от файла, который выглядит как .jpg/.png/.pdf по имени,
// но на самом деле содержит что-то другое.
const FILE_SIGNATURES = {
  '.jpg':  [[0xFF, 0xD8, 0xFF]],
  '.jpeg': [[0xFF, 0xD8, 0xFF]],
  '.png':  [[0x89, 0x50, 0x4E, 0x47]],
  '.gif':  [[0x47, 0x49, 0x46, 0x38]],
  '.webp': [[0x52, 0x49, 0x46, 0x46]], // 'RIFF' (WEBP чуть дальше в файле)
  '.pdf':  [[0x25, 0x50, 0x44, 0x46]]  // '%PDF'
};
function checkFileSignature(filePath, ext) {
  const sigs = FILE_SIGNATURES[ext.toLowerCase()];
  if (!sigs) return true; // для форматов без простой сигнатуры (docx/epub/txt и т.п.) проверку не делаем
  let head;
  try {
    const fd = fs.openSync(filePath, 'r');
    head = Buffer.alloc(12);
    fs.readSync(fd, head, 0, 12, 0);
    fs.closeSync(fd);
  } catch {
    return false; // Не отдаём файл, который не удалось проверить
  }
  if(ext.toLowerCase()==='.webp' && head.subarray(8,12).toString()!=='WEBP')return false;
  return sigs.some(sig => sig.every((byte, i) => head[i] === byte));
}
// Проверяет список файлов Multer (req.files/req.file) по сигнатуре и удаляет
// с диска те, что не совпали с заявленным расширением. Возвращает текст
// ошибки (для ответа клиенту) или null, если всё ок.
function validateUploadSignatures(files) {
  for (const file of files) {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!checkFileSignature(file.path, ext)) {
      try { fs.unlinkSync(file.path); } catch {}
      return `Файл "${file.originalname}" повреждён или не является файлом формата ${ext} (содержимое не совпадает с расширением)`;
    }
  }
  return null;
}

// Загрузка файлов урока (видео 2D, VR, материал)
// Раньше здесь не было fileFilter вообще — можно было загрузить файл с любым
// расширением (включая .html/.svg/.js), а он потом отдаётся как материал урока
// по прямой ссылке из /uploads. Открытый в браузере .html/.svg с телом
// пользователя выполнился бы в контексте нашего сайта (хранимый XSS с
// доступом к sessionStorage, где лежит JWT). Ограничиваем расширения по типу поля.
const uploadLesson = multer({
  storage: makeStorage(),
  limits:  { fileSize: 2 * 1024 * 1024 * 1024 }, // 2GB
  fileFilter: (req, file, cb) => {
    const videoExt    = ['.mp4', '.webm', '.mov', '.mkv', '.avi', '.m4v'];
    const materialExt = ['.pdf', '.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx', '.txt', '.jpg', '.jpeg', '.png', '.webp'];
    const ext = path.extname(file.originalname).toLowerCase();
    if ((file.fieldname === 'video_2d' || file.fieldname === 'video_vr') && !videoExt.includes(ext)) {
      return cb(new Error(`Видео должно быть в формате: ${videoExt.join(', ')} (получено: ${ext || 'без расширения'})`));
    }
    if (file.fieldname === 'material' && !materialExt.includes(ext)) {
      return cb(new Error(`Материал должен быть в формате: ${materialExt.join(', ')} (получено: ${ext || 'без расширения'})`));
    }
    cb(null, true);
  }
}).fields([
  { name: 'video_2d',  maxCount: 1 },
  { name: 'video_vr',  maxCount: 1 },
  { name: 'material',  maxCount: 1 }
]);

// Загрузка домашнего задания (PDF / Word)
const uploadHomework = multer({
  storage: makeStorage(),
  limits:  { fileSize: 50 * 1024 * 1024 }, // 50MB
  fileFilter: (req, file, cb) => {
    const allowed = ['.pdf', '.doc', '.docx'];
    const ext = path.extname(file.originalname).toLowerCase();
    // БАГ (найден и исправлен): cb(null, false) молча отбрасывал файл с
    // неподходящим расширением, и сервер потом отвечал "Файл не прикреплён" —
    // как будто студент вообще ничего не выбрал. Теперь сразу понятная ошибка.
    if (!allowed.includes(ext)) return cb(new Error(`Неподдерживаемый формат файла (${ext || 'без расширения'}). Разрешены: ${allowed.join(', ')}`));
    cb(null, true);
  }
}).single('file');

// Загрузка изображений для тестов
const uploadQuiz = multer({
  storage: makeStorage(),
  limits:  { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (req, file, cb) => {
    const allowed = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
    const ext = path.extname(file.originalname).toLowerCase();
    // Та же проблема: раньше неподходящий файл отбрасывался молча.
    if (!allowed.includes(ext)) return cb(new Error(`Изображение должно быть в формате: ${allowed.join(', ')} (получено: ${ext || 'без расширения'})`));
    cb(null, true);
  }
}).any();

// Загрузка книг в библиотеку (сам файл книги + необязательная обложка)
const uploadLibraryBook = multer({
  storage: makeStorage(),
  limits:  { fileSize: 500 * 1024 * 1024 }, // 500MB
  fileFilter: (req, file, cb) => {
    const bookExt  = ['.pdf', '.doc', '.docx', '.epub', '.fb2', '.txt', '.rtf'];
    const imageExt = ['.jpg', '.jpeg', '.png', '.webp'];
    const ext = path.extname(file.originalname).toLowerCase();
    // БАГ, который был здесь раньше: cb(null, false) молча отбрасывал файл
    // с неподходящим расширением, а сервер потом отвечал непонятным
    // "Файл книги не прикреплён" — как будто файл вообще не выбирали.
    // Теперь при неверном формате возвращаем внятную ошибку сразу.
    if (file.fieldname === 'cover') {
      if (!imageExt.includes(ext)) return cb(new Error(`Обложка должна быть изображением (${imageExt.join(', ')})`));
      return cb(null, true);
    }
    if (!bookExt.includes(ext)) return cb(new Error(`Неподдерживаемый формат файла книги (${ext || 'без расширения'}). Разрешены: ${bookExt.join(', ')}`));
    cb(null, true);
  }
}).fields([
  { name: 'file',  maxCount: 1 },
  { name: 'cover', maxCount: 1 }
]);

// Импорт пользователей из Excel/CSV — файл не нужно сохранять на диск, только распарсить
const uploadImport = multer({
  storage: multer.memoryStorage(),
  limits:  { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (req, file, cb) => {
    const allowed = ['.xlsx', '.xls', '.csv'];
    const ext = path.extname(file.originalname).toLowerCase();
    // Та же проблема: раньше неподходящий файл отбрасывался молча, и админ
    // видел невнятную ошибку "файл не выбран" вместо причины.
    if (!allowed.includes(ext)) return cb(new Error(`Неподдерживаемый формат файла (${ext || 'без расширения'}). Разрешены: ${allowed.join(', ')}`));
    cb(null, true);
  }
}).single('file');

// Переводит технические ошибки Multer в понятные пользователю сообщения.
// БАГ (найден и исправлен): при превышении лимита размера файла (например
// видео больше 2 ГБ) Multer кидает ошибку с английским текстом вида
// "File too large" — она пробрасывалась в ответ клиенту как есть
// ("Ошибка загрузки файла: File too large"), и учитель не понимал, что
// именно не так с видео и какой лимит на самом деле разрешён.
const LIMIT_MESSAGES = {
  LIMIT_FILE_SIZE: (limitBytes) =>
    `Файл слишком большой (максимум ${Math.round(limitBytes / (1024 * 1024))} МБ). Сожмите видео или загрузите файл меньшего размера.`,
  LIMIT_UNEXPECTED_FILE: () => 'Неожиданное поле файла в запросе.',
  LIMIT_FILE_COUNT: () => 'Слишком много файлов за один раз.'
};
function friendlyUploadError(err, limitBytes) {
  if (err && err.code && LIMIT_MESSAGES[err.code]) {
    return LIMIT_MESSAGES[err.code](limitBytes);
  }
  return err && err.message;
}

module.exports = {
  uploadLesson,
  uploadHomework,
  uploadQuiz,
  uploadLibraryBook,
  uploadImport,
  validateUploadSignatures,
  friendlyUploadError
};
