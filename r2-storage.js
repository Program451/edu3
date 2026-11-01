// Optional best-effort uploads mirror. DATA_DIR still requires persistent storage.
// This is not a database backup or transactional replication. See DEPLOY.md.
const fs = require('fs');
const path = require('path');

const R2_BUCKET     = process.env.R2_BUCKET;
const R2_ENDPOINT   = process.env.R2_ENDPOINT;
const R2_ACCESS_KEY = process.env.R2_ACCESS_KEY_ID;
const R2_SECRET_KEY = process.env.R2_SECRET_ACCESS_KEY;

const enabled = !!(R2_BUCKET && R2_ENDPOINT && R2_ACCESS_KEY && R2_SECRET_KEY);

let s3 = null;
if (enabled) {
  // Ленивая загрузка, чтобы @aws-sdk/client-s3 не был обязателен, если R2 не используется
  const { S3Client, PutObjectCommand, ListObjectsV2Command, GetObjectCommand } = require('@aws-sdk/client-s3');
  const { Upload } = require('@aws-sdk/lib-storage');
  s3 = {
    client: new S3Client({
      region: 'auto',
      endpoint: R2_ENDPOINT,
      credentials: { accessKeyId: R2_ACCESS_KEY, secretAccessKey: R2_SECRET_KEY }
    }),
    PutObjectCommand, ListObjectsV2Command, GetObjectCommand, Upload
  };
  console.log('[r2-storage] Резервное копирование uploads/ в Cloudflare R2 включено.');
} else {
  console.log('[r2-storage] R2 не настроен (нет переменных R2_*) — резервное копирование файлов выключено.');
}

// Загружает один файл в R2 (fire-and-forget, вызывающий код не должен ждать)
//
// БАГ (найден и исправлен): раньше файл целиком читался в память синхронно —
// `fs.readFileSync(localPath)` — и только потом отправлялся одним PutObject.
// Для видеоуроков (файлы до 2 ГБ, см. utils/uploads.js) это означало, что
// после КАЖДОЙ загрузки видео учителем Node.js блокировал единственный
// поток event loop на время синхронного чтения файла с диска — в эти
// секунды сервер переставал отвечать вообще всем пользователям (у
// студентов "зависало" видео/сайт), а на бесплатном тарифе хостинга
// (мало RAM, см. render.yaml: plan free) буфер на 1-2 ГБ мог попросту
// уронить процесс по нехватке памяти прямо во время/после загрузки —
// именно это выглядело как "ошибка загрузки видео".
//
// Исправление: стримим файл с диска (fs.createReadStream) через
// @aws-sdk/lib-storage Upload — она сама бьёт поток на части (multipart)
// и отправляет их по мере чтения, не держа файл целиком в памяти и не
// блокируя event loop.
async function uploadFileToR2(localPath, key) {
  if (!enabled) return;
  let stream;
  try {
    stream = fs.createReadStream(localPath);
    const upload = new s3.Upload({
      client: s3.client,
      params: {
        Bucket: R2_BUCKET,
        Key: `uploads/${key}`,
        Body: stream
      },
      // Часть по 16 МБ — разумный компромисс между числом запросов и
      // памятью, которую держит одна незавершённая часть.
      partSize: 16 * 1024 * 1024,
      queueSize: 2
    });
    await upload.done();
  } catch (err) {
    console.error(`[r2-storage] Не удалось сохранить резервную копию файла ${key}:`, err.message);
  } finally {
    if (stream && !stream.destroyed) stream.destroy();
  }
}

// Скачивает из R2 все файлы, которых ещё нет в локальной папке uploads/
// Вызывается один раз при старте сервера.
async function restoreUploadsFromR2(uploadsDir) {
  if (!enabled) return;
  try {
    let continuationToken;
    let restored = 0;
    do {
      const list = await s3.client.send(new s3.ListObjectsV2Command({
        Bucket: R2_BUCKET,
        Prefix: 'uploads/',
        ContinuationToken: continuationToken
      }));
      for (const obj of list.Contents || []) {
        const filename = obj.Key.replace(/^uploads\//, '');
        if (!filename) continue;
        const localPath = path.join(uploadsDir, filename);
        if (fs.existsSync(localPath)) continue; // уже есть локально
        const res = await s3.client.send(new s3.GetObjectCommand({ Bucket: R2_BUCKET, Key: obj.Key }));
        // Пишем поток сразу в файл на диске, а не собираем весь файл в
        // массив chunks в памяти перед записью — при восстановлении
        // видеоуроков (до 2 ГБ каждый) старый вариант мог занять всю
        // доступную память сервера ещё до того, как он начнёт отвечать
        // на запросы.
        await new Promise((resolve, reject) => {
          const out = fs.createWriteStream(localPath);
          res.Body.pipe(out);
          res.Body.on('error', reject);
          out.on('error', reject);
          out.on('finish', resolve);
        });
        restored++;
      }
      continuationToken = list.IsTruncated ? list.NextContinuationToken : undefined;
    } while (continuationToken);
    if (restored > 0) console.log(`[r2-storage] Восстановлено файлов из R2: ${restored}`);
  } catch (err) {
    console.error('[r2-storage] Не удалось восстановить файлы из R2:', err.message);
  }
}

module.exports = { enabled, uploadFileToR2, restoreUploadsFromR2 };
