'use strict';
// Устанавливает постоянный новый пароль пользователя admin.
// Нужен, если пароль, показанный при первом запуске сервера, был утерян
// (не скопирован вовремя, скопирован с лишними пробелами/переносом строки,
// или сервер перезапускался несколько раз до того, как пароль сохранили).
//
// Запуск (из папки проекта, рядом с server.js):
//   node scripts/reset-admin-password.js НовыйПароль123
//
// Если аргумент не указать — генерируется новый постоянный пароль и выводится
// на экран. После записи в базу он продолжает действовать до следующей смены.

const path = require('path');
const bcrypt = require('bcrypt');
const { db } = require('../db');

const newPassword = process.argv[2] || require('crypto').randomBytes(9).toString('base64url');

const admin = db.prepare("SELECT id, username FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1").get();

if (!admin) {
  console.error('❌ В базе не найден ни один пользователь с ролью admin. Запустите сервер (npm start) один раз — он создаст админа автоматически.');
  process.exit(1);
}

const hash = bcrypt.hashSync(newPassword, 12);
db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, admin.id);

console.log('✅ Пароль обновлён.');
console.log(`   Логин:  ${admin.username}`);
console.log(`   Пароль: ${newPassword}`);
console.log('   Этот пароль постоянный и будет действовать до следующей смены.');
