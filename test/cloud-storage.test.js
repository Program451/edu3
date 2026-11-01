'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {pathToFileURL}=require('node:url');
const {createClient}=require('@libsql/client');
const Database=require('../db/driver');
const {createStore,CHUNK_SIZE}=require('../utils/cloud-files');
const express=require('express');
async function cleanup(dir){
 assert.ok(path.resolve(dir).startsWith(path.resolve(os.tmpdir())+path.sep)&&path.basename(dir).startsWith('edu-'));
 // The Windows libSQL native binding can retain handles until process exit.
 await fs.rm(dir,{recursive:true,force:true,maxRetries:3,retryDelay:50}).catch(error=>{
  if(process.platform!=='win32'||error.code!=='EBUSY')throw error;
 });
}

test('libSQL driver preserves transactions, bindings, WAL snapshots and reopen',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'edu-libsql-'));
 const file=path.join(dir,'main.db'),copy=path.join(dir,'snapshot.db');
 const db=new Database(file,{engine:'libsql'});
 try {
  db.pragma('journal_mode=WAL');db.pragma('foreign_keys=ON');
  db.exec('CREATE TABLE sample(id INTEGER PRIMARY KEY, flag INTEGER, value TEXT)');
  const row=db.prepare('INSERT INTO sample(flag,value) VALUES(?,?)').run(true,undefined);
  assert.equal(Number(row.lastInsertRowid),1);
  assert.deepEqual(db.prepare('SELECT flag,value FROM sample').get(),{flag:1,value:null});
  assert.throws(db.transaction(()=>{db.prepare('INSERT INTO sample(value) VALUES(?)').run('rollback');throw Error('abort');}));
  db.transaction(()=>db.transaction(()=>db.prepare('INSERT INTO sample(value) VALUES(?)').run('nested'))())();
  await db.backup(copy);
  const snapshot=new Database(copy,{readonly:true});
  try { assert.equal(snapshot.prepare('SELECT COUNT(*) AS n FROM sample').get().n,2);assert.equal(snapshot.pragma('integrity_check')[0].integrity_check,'ok'); }
  finally {snapshot.close();}
 } finally { db.close();await cleanup(dir); }
});

test('cloud files survive cache removal and stream exact video ranges with bounded chunks',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'edu-cloud-files-')),cache=path.join(dir,'cache');
 const client=createClient({url:pathToFileURL(path.join(dir,'uploads.db')).href});
 const store=createStore(client,cache),name='lesson.mp4',file=path.join(dir,name);
 const source=Buffer.alloc(CHUNK_SIZE*10+79);for(let i=0;i<source.length;i++)source[i]=i%251;
 await fs.writeFile(file,source);let server;
 try {
  await store.put(file,name);await store.put(file,name);
  assert.equal(Number((await store.metadata(name)).size),source.length);
  const restored=await store.ensureLocal(name);assert.deepEqual(await fs.readFile(restored),source);
  await fs.rm(cache,{recursive:true,force:true});
  const app=express();app.use('/uploads',store.serve);server=app.listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));const url=`http://127.0.0.1:${server.address().port}/uploads/${name}`;
  for(const [range,start,end] of [[`bytes=${CHUNK_SIZE-3}-${CHUNK_SIZE*9+5}`,CHUNK_SIZE-3,CHUNK_SIZE*9+5],['bytes=-20',source.length-20,source.length-1]]){
   const res=await fetch(url,{headers:{Range:range}});assert.equal(res.status,206);assert.equal(res.headers.get('content-range'),`bytes ${start}-${end}/${source.length}`);assert.deepEqual(Buffer.from(await res.arrayBuffer()),source.subarray(start,end+1));
  }
  assert.equal((await fetch(url,{headers:{Range:'bytes=9000000000-'}})).status,416);
  const head=await fetch(url,{method:'HEAD'});assert.equal(head.status,200);assert.equal(Number(head.headers.get('content-length')),source.length);assert.equal((await head.arrayBuffer()).byteLength,0);
  assert.equal((await fetch(url.replace(name,'missing.pdf'))).status,404);
  assert.deepEqual(await fs.readFile(await store.ensureLocal(name)),source);
  await store.remove(name);assert.equal(await store.metadata(name),undefined);
 } finally { if(server)await new Promise(resolve=>server.close(resolve));store.close();await cleanup(dir); }
});

test('cloud quota reservation is atomic and failed transfers never become readable',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'edu-cloud-quota-'));
 const client=createClient({url:pathToFileURL(path.join(dir,'files.db')).href});
 const store=createStore(client,path.join(dir,'cache'),12);const file=path.join(dir,'one.pdf');await fs.writeFile(file,'12345678');
 try {
  const results=await Promise.allSettled([store.put(file,'one.pdf'),store.put(file,'two.pdf')]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(Number((await client.execute('SELECT SUM(size) AS total FROM portal_files')).rows[0].total),8);
  await assert.rejects(()=>store.ensureLocal('../unsafe.pdf'));
  const winner=await store.metadata('one.pdf')?'one.pdf':'two.pdf';
  await store.remove(winner);
  const original=client.batch.bind(client);client.batch=async(statements,mode)=>{
   if(statements.some(s=>s.sql?.startsWith('INSERT INTO portal_file_chunks')))throw Error('simulated remote outage');
   return original(statements,mode);
  };
  await assert.rejects(()=>store.put(file,'failed.pdf'),/simulated remote outage/);
  assert.equal(await store.metadata('failed.pdf'),undefined);
  assert.equal(Number((await client.execute('SELECT COUNT(*) AS n FROM portal_files')).rows[0].n),0);
 } finally {store.close();await cleanup(dir);}
});

test('Turso import preserves relational data and refuses an occupied database',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'edu-cloud-import-'));
 const source=new Database(path.join(dir,'source.db'));
 const remote=createClient({url:pathToFileURL(path.join(dir,'remote.db')).href});
 try {
  source.exec("CREATE TABLE parent(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT); CREATE TABLE child(id INTEGER PRIMARY KEY,parent_id INTEGER REFERENCES parent(id),data BLOB); INSERT INTO parent VALUES(8,'Сохранённый пользователь'); INSERT INTO child VALUES(1,8,X'0011FF'); CREATE INDEX idx_child ON child(parent_id)");
  const {importDatabase}=require('../scripts/migrate-turso');
  assert.deepEqual(await importDatabase(source,remote),{tables:2,rows:2});
  assert.equal((await remote.execute('SELECT name FROM parent')).rows[0].name,'Сохранённый пользователь');
  assert.deepEqual(Buffer.from((await remote.execute('SELECT data FROM child')).rows[0].data),Buffer.from([0,17,255]));
  await assert.rejects(()=>importDatabase(source,remote),/must be empty/);
  assert.equal((await remote.execute("INSERT INTO parent(name) VALUES('next')")).lastInsertRowid,9n);
 } finally {source.close();remote.close();await cleanup(dir);}
});
