'use strict';
// Small free installations can store upload chunks in a separate Turso database.
// The application database's embedded replica never downloads video blobs.
const fs = require('node:fs'), fsp = require('node:fs/promises');
const path = require('node:path'), crypto = require('node:crypto');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const CHUNK_SIZE = 256 * 1024;
const MAX_BYTES = 4 * 1024 * 1024 * 1024; // Leave capacity for SQL overhead + portal DB.
function safeName(name) {
  if (typeof name !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,199}$/.test(name) || name.includes('..'))
    throw new Error('Invalid upload filename');
  return name;
}
async function digest(file) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
function createStore(client, directory, maxBytes = MAX_BYTES) {
  const pending = new Map();
  let initialized;
  const init = () => initialized ||= client.batch([
    `CREATE TABLE IF NOT EXISTS portal_files (
      name TEXT PRIMARY KEY, size INTEGER NOT NULL CHECK(size>=0), sha256 TEXT NOT NULL,
      chunk_size INTEGER NOT NULL, complete INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS portal_file_chunks (
      name TEXT NOT NULL, position INTEGER NOT NULL, data BLOB NOT NULL,
      PRIMARY KEY(name, position))`
  ], 'write').catch(error => { initialized = null; throw error; });
  async function metadata(name) {
    safeName(name); await init();
    return (await client.execute({sql:'SELECT * FROM portal_files WHERE name=? AND complete=1',args:[name]})).rows[0];
  }
  async function remove(name) {
    safeName(name); await init();
    await client.batch([
      {sql:'DELETE FROM portal_file_chunks WHERE name=?',args:[name]},
      {sql:'DELETE FROM portal_files WHERE name=?',args:[name]}
    ], 'write');
  }
  async function put(file, name) {
    safeName(name); await init();
    const size = (await fsp.stat(file)).size, sha256 = await digest(file);
    const existing = await metadata(name);
    if (existing) {
      if (Number(existing.size) !== size || existing.sha256 !== sha256) throw new Error('Upload filename conflict');
      return;
    }
    // Reserve the entire size in one statement, so concurrent uploads respect quota.
    const reservation = await client.execute({sql:`INSERT INTO portal_files(name,size,sha256,chunk_size)
      SELECT ?,?,?,? WHERE COALESCE((SELECT SUM(size) FROM portal_files),0)+?<=?
      ON CONFLICT(name) DO NOTHING`,args:[name,size,sha256,CHUNK_SIZE,size,maxBytes]});
    if (!reservation.rowsAffected) throw new Error('Cloud storage capacity reached or upload already in progress');
    try {
      let position = 0, batch = [];
      for await (const data of fs.createReadStream(file, { highWaterMark: CHUNK_SIZE })) {
        batch.push({sql:'INSERT INTO portal_file_chunks(name,position,data) VALUES(?,?,?)',args:[name,position++,data]});
        if (batch.length === 4) { await client.batch(batch,'write'); batch=[]; }
      }
      if (batch.length) await client.batch(batch,'write');
      const stored = await client.execute({sql:'SELECT COALESCE(SUM(length(data)),0) AS size FROM portal_file_chunks WHERE name=?',args:[name]});
      if (Number(stored.rows[0].size) !== size) throw new Error('Cloud upload size mismatch');
      await client.execute({sql:'UPDATE portal_files SET complete=1 WHERE name=?',args:[name]});
    } catch (error) { await remove(name).catch(()=>{}); throw error; }
  }
  async function* bytes(meta, start = 0, end = Number(meta.size)-1) {
    const size = Number(meta.chunk_size);
    for (let position=Math.floor(start/size); position<=Math.floor(end/size);) {
      const last=Math.min(position+7,Math.floor(end/size));
      const result=await client.execute({sql:'SELECT position,data FROM portal_file_chunks WHERE name=? AND position BETWEEN ? AND ? ORDER BY position',args:[meta.name,position,last]});
      if (result.rows.length !== last-position+1) throw new Error('Cloud upload is incomplete');
      for (const row of result.rows) {
        if (Number(row.position)!==position) throw new Error('Invalid cloud chunk order');
        const data=Buffer.from(row.data), offset=position*size;
        const expected=Math.min(size,Number(meta.size)-offset);
        if (data.length!==expected) throw new Error('Invalid cloud chunk length');
        yield data.subarray(Math.max(0,start-offset),Math.min(data.length,end-offset+1));
        position++;
      }
    }
  }
  async function ensureLocal(name) {
    safeName(name);
    const file=path.join(directory,name);
    if (fs.existsSync(file)) return file;
    if (pending.has(name)) return pending.get(name);
    const task=(async()=>{
      const meta=await metadata(name);
      if (!meta) throw new Error('Cloud upload not found');
      await fsp.mkdir(directory,{recursive:true});
      const temporary=file+'.'+crypto.randomUUID()+'.part';
      try {
        await pipeline(Readable.from(bytes(meta)),fs.createWriteStream(temporary,{flags:'wx'}));
        if (await digest(temporary)!==meta.sha256) throw new Error('Cloud upload checksum mismatch');
        await fsp.rename(temporary,file);
        return file;
      } finally { await fsp.rm(temporary,{force:true}).catch(()=>{}); }
    })();
    pending.set(name,task);
    try { return await task; } finally { pending.delete(name); }
  }
  async function serve(req,res,next) {
    try {
      const name=safeName(decodeURIComponent(req.path.slice(1))),meta=await metadata(name);
      if (!meta) return res.sendStatus(404);
      const size=Number(meta.size),etag='"'+meta.sha256+'"';
      res.type(name).set({'Accept-Ranges':'bytes','ETag':etag,'Cache-Control':'private, no-store'});
      let start=0,end=size-1,status=200;
      if (req.headers.range && (!req.headers['if-range'] || req.headers['if-range']===etag)) {
        const parsed=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
        if (!parsed || (!parsed[1]&&!parsed[2])) return res.set('Content-Range','bytes */'+size).sendStatus(416);
        if (parsed[1]) { start=Number(parsed[1]); if (parsed[2]) end=Math.min(end,Number(parsed[2])); }
        else start=Math.max(0,size-Number(parsed[2]));
        if (!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=size)
          return res.set('Content-Range','bytes */'+size).sendStatus(416);
        res.set('Content-Range',`bytes ${start}-${end}/${size}`); status=206;
      }
      res.status(status).set('Content-Length',String(Math.max(0,end-start+1)));
      if (req.method==='HEAD') return res.end();
      await pipeline(Readable.from(bytes(meta,start,end)),res);
    } catch (error) {
      if (res.headersSent || res.destroyed) return res.destroy();
      console.error('[cloud-files] Read failed:',error.code||error.name);
      res.status(503).json({error:'Хранилище временно недоступно. Попробуйте позже.'});
    }
  }
  return {enabled:true,init,put,remove,metadata,ensureLocal,serve,close:()=>client.close()};
}
let instance;
function configured() {
  if (instance) return instance;
  const {UPLOADS}=require('../config');
  if (!process.env.TURSO_FILES_DATABASE_URL) return instance={
    enabled:false,init:async()=>{},put:async()=>{},remove:async()=>{},
    ensureLocal:async name=>path.join(UPLOADS,safeName(name)),close:()=>{}
  };
  const {createClient}=require('@libsql/client');
  instance=createStore(createClient({url:process.env.TURSO_FILES_DATABASE_URL,authToken:process.env.TURSO_FILES_AUTH_TOKEN}),UPLOADS);
  return instance;
}
module.exports={createStore,configured,safeName,CHUNK_SIZE};
