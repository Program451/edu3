'use strict';
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config');
const { db } = require('../db');
const fingerprint = hash => crypto.createHash('sha256').update(hash).digest('hex').slice(0, 24);
db.exec('CREATE TABLE IF NOT EXISTS revoked_sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL)');
const tokenHash = token => crypto.createHash('sha256').update(token).digest('hex');
function signSession(user) {
  return jwt.sign({ id: user.id, role: user.role, username: user.username, full_name: user.full_name,
    version: fingerprint(user.password_hash) }, JWT_SECRET, { expiresIn: '24h', algorithm: 'HS256', jwtid: crypto.randomUUID() });
}
function verifySession(token) {
  const payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
  if (db.prepare('SELECT 1 FROM revoked_sessions WHERE token_hash=?').get(tokenHash(token))) throw new Error('Сессия завершена');
  const user = db.prepare('SELECT id, role, username, full_name, password_hash FROM users WHERE id = ?').get(payload.id);
  if (!user || payload.version !== fingerprint(user.password_hash)) throw new Error('Сессия завершена. Войдите снова.');
  return { id: user.id, role: user.role, username: user.username, full_name: user.full_name };
}
function revokeSession(token) {
  try {
    const payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    db.prepare('DELETE FROM revoked_sessions WHERE expires_at < ?').run(Math.floor(Date.now()/1000));
    db.prepare('INSERT OR IGNORE INTO revoked_sessions VALUES (?,?)').run(tokenHash(token), payload.exp);
  } catch { /* Already expired tokens need no revocation record. */ }
}
function cookieToken(req) {
  const value = (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith('edu_session='));
  return value ? decodeURIComponent(value.slice('edu_session='.length)) : null;
}
function setSessionCookie(req, res, token) {
  res.cookie('edu_session', token, { httpOnly: true, sameSite: 'strict', secure: req.secure,
    maxAge: 24 * 60 * 60 * 1000, path: '/' });
  res.set('Cache-Control', 'no-store');
}
module.exports = { signSession, verifySession, cookieToken, setSessionCookie, revokeSession };
