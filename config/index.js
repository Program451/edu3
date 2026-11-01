'use strict';
// ─────────────────────────────────────────────
// КОНФИГУРАЦИЯ
// Все настройки, читаемые из переменных окружения (.env), в одном месте.
// Раньше были разбросаны по всему server.js — теперь один источник правды,
// который можно require() из любого модуля.
// ─────────────────────────────────────────────
require('dotenv').config();
const path = require('path');
const fs   = require('fs');
const crypto = require('crypto');

if (!!process.env.TURSO_DATABASE_URL !== !!process.env.TURSO_AUTH_TOKEN)
  throw new Error('Set both TURSO_DATABASE_URL and TURSO_AUTH_TOKEN');
if (!!process.env.TURSO_FILES_DATABASE_URL !== !!process.env.TURSO_FILES_AUTH_TOKEN)
  throw new Error('Set both TURSO_FILES_DATABASE_URL and TURSO_FILES_AUTH_TOKEN');
if (process.env.REQUIRE_DURABLE_STORAGE === '1' &&
    (!process.env.TURSO_DATABASE_URL || !process.env.TURSO_FILES_DATABASE_URL || !process.env.JWT_SECRET || !process.env.ADMIN_DEFAULT_PASSWORD))
  throw new Error('Free hosting requires Turso databases, JWT_SECRET and ADMIN_DEFAULT_PASSWORD; refusing ephemeral storage');

const PORT     = process.env.PORT || 3000;
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
fs.mkdirSync(DATA_DIR, { recursive: true });
const UPLOADS  = path.join(DATA_DIR, 'uploads');
const DB_PATH  = path.join(DATA_DIR, 'database.db');

// JWT_SECRET больше не хранится в коде как дефолт.
// Если переменная окружения не задана — раньше секрет генерировался заново
// при каждом запуске процесса, и все выданные токены "слетали" при любом
// перезапуске сервера (а на бесплатном/временном хостинге сервер может
// перезапускаться сам по себе — например, при "засыпании" от простоя).
// Теперь в этом случае секрет генерируется один раз и сохраняется в файл
// рядом с базой данных (.jwt-secret) — при следующих запусках он читается
// оттуда, и пользователи не будут разлогиниваться "на ровном месте".
// Как только вы зададите JWT_SECRET в .env / Environment Variables — он
// станет использоваться вместо файла, а .jwt-secret можно удалить.
let JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  const secretFile = path.join(DATA_DIR, '.jwt-secret');
  try {
    JWT_SECRET = fs.readFileSync(secretFile, 'utf8').trim();
  } catch (e) {
    JWT_SECRET = crypto.randomBytes(48).toString('hex');
    try {
      fs.writeFileSync(secretFile, JWT_SECRET, { mode: 0o600 });
    } catch (writeErr) {
      console.warn('⚠️  Не удалось сохранить .jwt-secret на диск:', writeErr.message);
    }
  }
  console.warn('⚠️  JWT_SECRET не задан в переменных окружения!');
  console.warn('⚠️  Используется секрет из файла .jwt-secret (создан автоматически) — токены переживут перезапуск сервера.');
  console.warn('⚠️  Для продакшена всё равно лучше задать свой JWT_SECRET в .env / Environment Variables и не хранить секрет в файле рядом с кодом.');
}

// Создаём папку uploads если её нет
if (!fs.existsSync(UPLOADS)) fs.mkdirSync(UPLOADS, { recursive: true });

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
if (!GEMINI_API_KEY) {
  console.warn('⚠️  GEMINI_API_KEY не задан в переменных окружения — AI-помощница Айгуль работать не будет.');
}

// Начальный пароль применяется только при создании администратора.
// Без явной настройки создаётся случайный пароль и записывается в защищённый файл.
const initialFile = path.join(DATA_DIR, '.initial-admin-password');
const ADMIN_DEFAULT_PASSWORD = process.env.ADMIN_DEFAULT_PASSWORD || (fs.existsSync(initialFile) ? fs.readFileSync(initialFile, 'utf8').trim() : crypto.randomBytes(18).toString('base64url'));
if (!fs.existsSync(initialFile)) fs.writeFileSync(initialFile, ADMIN_DEFAULT_PASSWORD, { mode: 0o600 });

module.exports = {
  PORT,
  DATA_DIR,
  UPLOADS,
  DB_PATH,
  JWT_SECRET,
  GEMINI_API_KEY,
  ADMIN_DEFAULT_PASSWORD
};
