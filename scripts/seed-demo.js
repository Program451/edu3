'use strict';
if(process.env.NODE_ENV==='production')throw new Error('Demo seeding is disabled in production.');
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const {db}=require('../db'),{DATA_DIR,UPLOADS}=require('../config');
const {seedDemo}=require('./demo-data');
const password=process.env.DEMO_PASSWORD||crypto.randomBytes(14).toString('base64url');
try{const ids=seedDemo(db,UPLOADS,password);fs.writeFileSync(path.join(DATA_DIR,'.demo-accounts.txt'),`Только локальная демонстрация.\nЛогины: demo.student, demo.teacher, demo.operator, demo.admin\nПароль: ${password}\n`,{mode:0o600});fs.writeFileSync(path.join(DATA_DIR,'.demo-ids.json'),JSON.stringify(ids));console.log('Демо создано. Данные входа: DATA_DIR/.demo-accounts.txt');}finally{db.close();}
