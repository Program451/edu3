'use strict';

const crypto = require('node:crypto');
const DEFAULT_TEMPLATE_IMAGE = require('./utils/default-certificate-template');

function installCertificates({ app, db, requireAuth }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS certificate_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_id INTEGER NOT NULL,
      playlist_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      image_data TEXT NOT NULL,
      fields_json TEXT NOT NULL DEFAULT '{}',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(teacher_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY(playlist_id) REFERENCES playlists(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS certificates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      serial_number TEXT UNIQUE NOT NULL,
      verification_code TEXT UNIQUE NOT NULL,
      student_id INTEGER,
      playlist_id INTEGER,
      template_id INTEGER,
      student_name TEXT NOT NULL,
      course_title TEXT NOT NULL,
      teacher_name TEXT NOT NULL,
      template_image_data TEXT NOT NULL,
      template_fields_json TEXT NOT NULL,
      issued_at TEXT DEFAULT CURRENT_TIMESTAMP,
      revoked_at TEXT,
      revoke_reason TEXT,
      FOREIGN KEY(student_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY(playlist_id) REFERENCES playlists(id) ON DELETE SET NULL,
      FOREIGN KEY(template_id) REFERENCES certificate_templates(id) ON DELETE SET NULL,
      UNIQUE(student_id, playlist_id)
    );
    CREATE INDEX IF NOT EXISTS idx_certificate_student ON certificates(student_id);
    CREATE INDEX IF NOT EXISTS idx_certificate_playlist ON certificates(playlist_id);
  `);

  const defaults = {
    name: { x: 50, y: 50, size: 42, maxWidth: 72, minSize: 24 },
    course: { x: 50, y: 66, size: 26, maxWidth: 70, minSize: 16, maxLines: 2 },
    teacher: { x: 38, y: 84.8, size: 17, maxWidth: 26, minSize: 11 },
    date: { x: 68, y: 84.8, size: 17, maxWidth: 18, minSize: 12 },
    serial: { x: 50, y: 94, size: 10, maxWidth: 38, minSize: 8 },
    qr: { x: 90.2, y: 78.5, size: 10.5 }
  };
  const selectTemplate = db.prepare(`SELECT t.*,p.title course_title FROM certificate_templates t
    JOIN playlists p ON p.id=t.playlist_id WHERE t.id=?`);
  const assigned = db.prepare(`SELECT 1 FROM group_teachers gt JOIN group_students gs ON gs.group_id=gt.group_id
    WHERE gt.playlist_id=? AND gt.teacher_id=? AND gs.student_id=? LIMIT 1`);
  const completion = db.prepare(`SELECT COUNT(*) total,
    SUM(CASE WHEN COALESCE(lp.is_completed,0)=1 THEN 1 ELSE 0 END) completed
    FROM lessons l LEFT JOIN lesson_progress lp ON lp.lesson_id=l.id AND lp.student_id=? WHERE l.playlist_id=?`);

  function isComplete(studentId, playlistId) {
    const row = completion.get(studentId, playlistId);
    return row && row.total > 0 && Number(row.completed) === Number(row.total);
  }
  function newSerial() {
    const year = new Date().getUTCFullYear();
    for (;;) {
      const serial = `EDU-${year}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      if (!db.prepare('SELECT 1 FROM certificates WHERE serial_number=?').get(serial)) return serial;
    }
  }
  function issue(studentId, playlistId, templateId, teacherId) {
    const old = db.prepare('SELECT * FROM certificates WHERE student_id=? AND playlist_id=?').get(studentId, playlistId);
    if (old) return old;
    const customTemplate = templateId ? selectTemplate.get(templateId) : null;
    if (customTemplate && (customTemplate.teacher_id !== teacherId || customTemplate.playlist_id !== playlistId || !customTemplate.is_active)) {
      const error = new Error('Шаблон сертификата недоступен'); error.status = 400; throw error;
    }
    const course = db.prepare('SELECT id,title FROM playlists WHERE id=? AND teacher_id=?').get(playlistId, teacherId);
    if (!course) { const error = new Error('Курс не найден'); error.status = 404; throw error; }
    const template = customTemplate || {
      id: null,
      course_title: course.title,
      image_data: DEFAULT_TEMPLATE_IMAGE,
      fields_json: JSON.stringify(defaults)
    };
    if (!assigned.get(playlistId, teacherId, studentId)) {
      const error = new Error('Студент не назначен на этот курс'); error.status = 403; throw error;
    }
    if (!isComplete(studentId, playlistId)) {
      const error = new Error('Курс ещё не завершён студентом'); error.status = 409; throw error;
    }
    const student = db.prepare("SELECT id,full_name,username FROM users WHERE id=? AND role='student'").get(studentId);
    if (!student) { const error = new Error('Студент не найден'); error.status = 404; throw error; }
    const serial = newSerial(), code = crypto.randomBytes(24).toString('hex');
    const teacher = db.prepare('SELECT full_name,username FROM users WHERE id=?').get(teacherId);
    db.prepare(`INSERT INTO certificates(serial_number,verification_code,student_id,playlist_id,template_id,student_name,course_title,teacher_name,template_image_data,template_fields_json)
      VALUES(?,?,?,?,?,?,?,?,?,?)`).run(serial, code, studentId, playlistId, templateId, student.full_name || student.username, template.course_title,
        teacher?.full_name || teacher?.username || 'Преподаватель', template.image_data, template.fields_json);
    return db.prepare('SELECT * FROM certificates WHERE serial_number=?').get(serial);
  }
  const handler = fn => (req, res) => { try { fn(req, res); } catch (error) { res.status(error.status || 500).json({ error: error.status ? error.message : 'Не удалось выполнить операцию' }); } };

  app.get('/api/certificate/templates', requireAuth('teacher','admin'), handler((req,res) => {
    const owner = req.user.role === 'admin' && req.query.teacher_id ? Number(req.query.teacher_id) : req.user.id;
    res.json(db.prepare(`SELECT t.id,t.playlist_id,t.name,t.fields_json,t.is_active,t.created_at,p.title course_title
      FROM certificate_templates t JOIN playlists p ON p.id=t.playlist_id WHERE t.teacher_id=? ORDER BY t.id DESC`).all(owner));
  }));
  app.post('/api/certificate/templates', requireAuth('teacher'), handler((req,res) => {
    const { name, playlist_id, image_data, fields } = req.body || {};
    const course = db.prepare('SELECT id FROM playlists WHERE id=? AND teacher_id=?').get(Number(playlist_id), req.user.id);
    if (!course) return res.status(404).json({error:'Курс не найден'});
    if (typeof name !== 'string' || !name.trim() || typeof image_data !== 'string' || !/^data:image\/(png|jpeg);base64,/.test(image_data)) return res.status(400).json({error:'Загрузите шаблон PNG, JPG или первую страницу PDF'});
    if (Buffer.byteLength(image_data, 'utf8') > 4.5 * 1024 * 1024) return res.status(413).json({error:'Шаблон слишком большой (максимум 4,5 МБ)'});
    const config = { ...defaults, ...(fields && typeof fields === 'object' ? fields : {}) };
    db.prepare('UPDATE certificate_templates SET is_active=0 WHERE teacher_id=? AND playlist_id=?').run(req.user.id, Number(playlist_id));
    const info = db.prepare(`INSERT INTO certificate_templates(teacher_id,playlist_id,name,image_data,fields_json) VALUES(?,?,?,?,?)`)
      .run(req.user.id, Number(playlist_id), name.trim().slice(0,120), image_data, JSON.stringify(config));
    res.status(201).json({id:Number(info.lastInsertRowid)});
  }));
  app.get('/api/certificate/teacher/courses', requireAuth('teacher'), handler((req,res) => {
    res.json(db.prepare(`SELECT p.id,p.title,COUNT(DISTINCT gs.student_id) students
      FROM playlists p LEFT JOIN group_teachers gt ON gt.playlist_id=p.id AND gt.teacher_id=p.teacher_id
      LEFT JOIN group_students gs ON gs.group_id=gt.group_id WHERE p.teacher_id=? GROUP BY p.id ORDER BY p.title`).all(req.user.id));
  }));
  app.get('/api/certificate/teacher/students', requireAuth('teacher'), handler((req,res) => {
    const playlistId = Number(req.query.playlist_id);
    if (!db.prepare('SELECT 1 FROM playlists WHERE id=? AND teacher_id=?').get(playlistId,req.user.id)) return res.status(404).json({error:'Курс не найден'});
    const rows = db.prepare(`SELECT DISTINCT u.id,u.full_name,u.username,
      (SELECT COUNT(*) FROM lessons WHERE playlist_id=?) total,
      (SELECT COUNT(*) FROM lessons l JOIN lesson_progress lp ON lp.lesson_id=l.id AND lp.student_id=u.id AND lp.is_completed=1 WHERE l.playlist_id=?) completed,
      c.id certificate_id,c.serial_number,c.revoked_at
      FROM group_teachers gt JOIN group_students gs ON gs.group_id=gt.group_id JOIN users u ON u.id=gs.student_id
      LEFT JOIN certificates c ON c.student_id=u.id AND c.playlist_id=gt.playlist_id
      WHERE gt.teacher_id=? AND gt.playlist_id=? ORDER BY u.full_name,u.username`).all(playlistId,playlistId,req.user.id,playlistId);
    res.json(rows.map(r=>({...r,is_complete:r.total>0&&r.total===r.completed})));
  }));
  app.post('/api/certificates/issue', requireAuth('teacher'), handler((req,res) => {
    const cert = issue(Number(req.body.student_id), Number(req.body.playlist_id), req.body.template_id ? Number(req.body.template_id) : null, req.user.id);
    res.status(201).json(cert);
  }));
  app.post('/api/certificates/claim/:playlistId', requireAuth('student'), handler((req,res) => {
    const playlistId=Number(req.params.playlistId);
    const assignment=db.prepare(`SELECT gt.teacher_id FROM group_teachers gt
      JOIN group_students gs ON gs.group_id=gt.group_id
      WHERE gt.playlist_id=? AND gs.student_id=? ORDER BY gt.teacher_id LIMIT 1`).get(playlistId,req.user.id);
    if(!assignment)return res.status(404).json({error:'Курс не назначен студенту'});
    const template=db.prepare(`SELECT id FROM certificate_templates
      WHERE playlist_id=? AND teacher_id=? AND is_active=1 ORDER BY id DESC LIMIT 1`).get(playlistId,assignment.teacher_id);
    res.status(201).json(issue(req.user.id,playlistId,template?.id || null,assignment.teacher_id));
  }));
  app.get('/api/certificates/mine', requireAuth('student'), handler((req,res) => {
    const rows=db.prepare(`SELECT DISTINCT p.id playlist_id,p.title,
      (SELECT COUNT(*) FROM lessons WHERE playlist_id=p.id) total,
      (SELECT COUNT(*) FROM lessons l JOIN lesson_progress lp ON lp.lesson_id=l.id AND lp.student_id=? AND lp.is_completed=1 WHERE l.playlist_id=p.id) completed,
      c.id,c.serial_number,c.verification_code,c.issued_at,c.revoked_at
      FROM group_students gs JOIN group_teachers gt ON gt.group_id=gs.group_id JOIN playlists p ON p.id=gt.playlist_id
      LEFT JOIN certificates c ON c.student_id=gs.student_id AND c.playlist_id=p.id WHERE gs.student_id=? ORDER BY p.title`).all(req.user.id,req.user.id);
    res.json(rows.map(r=>({...r,is_complete:r.total>0&&r.total===r.completed})));
  }));
  app.get('/api/certificates/:id/render-data', requireAuth('student','teacher','admin'), handler((req,res) => {
    const cert=db.prepare('SELECT c.* FROM certificates c WHERE c.id=?').get(Number(req.params.id));
    if(!cert)return res.status(404).json({error:'Сертификат не найден'});
    if(req.user.role==='student'&&cert.student_id!==req.user.id)return res.status(403).json({error:'Недостаточно прав'});
    if(req.user.role==='teacher'&&!db.prepare('SELECT 1 FROM playlists WHERE id=? AND teacher_id=?').get(cert.playlist_id,req.user.id))return res.status(403).json({error:'Недостаточно прав'});
    const configured = db.prepare("SELECT value FROM app_settings WHERE key='public_url'").get()?.value;
    const baseUrl = String(configured || `${req.protocol}://${req.get('host')}`).replace(/\/+$/,'');
    res.json({...cert,image_data:DEFAULT_TEMPLATE_IMAGE,fields_json:JSON.stringify(defaults),verify_url:`${baseUrl}/certificates.html?verify=${encodeURIComponent(cert.serial_number)}&code=${cert.verification_code}`});
  }));
  app.get('/api/certificates/verify/:serial', handler((req,res) => {
    const cert=db.prepare(`SELECT c.serial_number,c.student_name,c.course_title,c.teacher_name,c.issued_at,c.revoked_at,c.revoke_reason
      FROM certificates c WHERE c.serial_number=? AND c.verification_code=?`).get(req.params.serial,String(req.query.code||''));
    if(!cert)return res.status(404).json({valid:false,error:'Сертификат не найден или код проверки неверен'});
    res.json({...cert,valid:!cert.revoked_at});
  }));
}

module.exports = { installCertificates };
