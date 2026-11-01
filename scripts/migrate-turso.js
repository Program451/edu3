'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const Database=require('../db/driver');
const {verifyBackup}=require('../utils/full-backup');
const {createStore}=require('../utils/cloud-files');
const {createClient}=require('@libsql/client');
const quote=name=>'"'+name.replaceAll('"','""')+'"';
function importStatements(source) {
 const tables=source.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
 const statements=['PRAGMA defer_foreign_keys=ON',...tables.map(t=>t.sql)];
 const counts={};
 for(const {name} of tables){
  const rows=source.prepare(`SELECT * FROM ${quote(name)}`).all();counts[name]=rows.length;
  for(const row of rows){const columns=Object.keys(row);statements.push({sql:`INSERT INTO ${quote(name)}(${columns.map(quote).join(',')}) VALUES(${columns.map(()=>'?').join(',')})`,args:columns.map(c=>row[c])});}
 }
 if(source.prepare("SELECT 1 FROM sqlite_master WHERE name='sqlite_sequence'").get()){
  statements.push('DELETE FROM sqlite_sequence');
  for(const row of source.prepare('SELECT name,seq FROM sqlite_sequence').all())statements.push({sql:'INSERT INTO sqlite_sequence(name,seq) VALUES(?,?)',args:[row.name,row.seq]});
 }
 for(const row of source.prepare("SELECT sql FROM sqlite_master WHERE type IN ('index','view','trigger') AND sql IS NOT NULL ORDER BY type,name").all())statements.push(row.sql);
 // This tool is deliberately for the current small portal. Refuse oversized
 // imports instead of partially committing multiple independent batches.
 if(Buffer.byteLength(JSON.stringify(statements))>4*1024*1024)throw Error('Snapshot too large for atomic import; use the Turso SQLite file import');
 return {statements,counts};
}
async function importDatabase(source,client){
 const existing=await client.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'");
 if(existing.rows.length)throw Error('Target Turso database must be empty; existing data was not changed');
 const {statements,counts}=importStatements(source);
 await client.batch(statements,'write');
 if((await client.execute('PRAGMA foreign_key_check')).rows.length)throw Error('Imported database foreign key check failed');
 for(const [table,count] of Object.entries(counts)){
  const result=await client.execute(`SELECT COUNT(*) AS n FROM ${quote(table)}`);
  if(Number(result.rows[0].n)!==count)throw Error('Row count mismatch in '+table);
 }
 return {tables:Object.keys(counts).length,rows:Object.values(counts).reduce((a,b)=>a+b,0)};
}
async function main(){
 require('dotenv').config({path:process.env.CLOUD_ENV_FILE||'.env.cloud'});
 for(const key of ['TURSO_DATABASE_URL','TURSO_AUTH_TOKEN','TURSO_FILES_DATABASE_URL','TURSO_FILES_AUTH_TOKEN'])if(!process.env[key])throw Error('Missing '+key);
 if(!process.argv[2])throw Error('Usage: node scripts/migrate-turso.js VERIFIED_BACKUP_DIRECTORY');
 const folder=path.resolve(process.argv[2]);await verifyBackup(folder);
 const data=createClient({url:process.env.TURSO_DATABASE_URL,authToken:process.env.TURSO_AUTH_TOKEN});
 const files=createStore(createClient({url:process.env.TURSO_FILES_DATABASE_URL,authToken:process.env.TURSO_FILES_AUTH_TOKEN}),path.join(folder,'uploads'));
 const source=new Database(path.join(folder,'database.db'),{readonly:true});
 try {
  if((await data.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")).rows.length)throw Error('Target Turso database must be empty');
  // Check the whole import can fit before transmitting any file.
  importStatements(source);
  const manifest=JSON.parse(await fs.readFile(path.join(folder,'manifest.json'),'utf8'));
  for(const entry of manifest.files.filter(f=>f.name.startsWith('uploads/'))){
   await files.put(path.join(folder,entry.name),path.basename(entry.name));
   console.log('Verified cloud file:',path.basename(entry.name),entry.size,'bytes');
  }
  console.log('Verified cloud database:',await importDatabase(source,data));
 } finally {source.close();data.close();files.close();}
}
if(require.main===module)main().catch(error=>{console.error('Migration failed:',error.code||error.name,error.message?.replace(/(?:libsql|https):\/\/[^\s]+/g,'[database endpoint]'));process.exitCode=1;});
module.exports={importDatabase,importStatements};
