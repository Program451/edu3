'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
test('missing or corrupted browser profile can return to login without a JSON crash',()=>{
 const code=fs.readFileSync(path.join(__dirname,'../public/shared.js'),'utf8').split('// Escape separately')[0];
 const scope=vm.createContext({});vm.runInContext(code,scope);
 for(const stored of [null,'invalid','[]','null','1','{"id":1}', '{"id":1,"role":"unknown"}'])assert.equal(scope.eduReadUser({getItem:()=>stored}),null);
 const profile=scope.eduReadUser({getItem:()=>'{"id":1,"role":"student","username":"demo"}'});assert.equal(profile.username,'demo');
 assert.equal(scope.eduReadUser({getItem:()=>{throw new Error('Storage unavailable');}}),null);
});
test('saved session repairs the missing browser profile before redirect and survives temporary server errors',async()=>{
 const code=fs.readFileSync(path.join(__dirname,'../public/login.js'),'utf8').split('verifyExistingLogin();')[0];
 const stored=new Map([['token','test-session']]);let destination=null,status=200;
 const scope=vm.createContext({document:{},AbortSignal,URLSearchParams,sessionStorage:{getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v),removeItem:k=>stored.delete(k)},location:{replace:v=>destination=v},fetch:async()=>({ok:status===200,status,json:async()=>({id:1,username:'demo',full_name:'Student',role:'student'})})});
 vm.runInContext(code,scope);await scope.verifyExistingLogin();assert.equal(destination,'student.html');assert.equal(JSON.parse(stored.get('user')).role,'student');
 status=503;destination=null;await scope.verifyExistingLogin();assert.equal(stored.get('token'),'test-session');assert.equal(destination,null);
 status=401;await scope.verifyExistingLogin();assert.equal(stored.has('token'),false);assert.equal(stored.has('user'),false);
});
test('headset login returns to the shared lesson and rejects outside destinations',()=>{
 const code=fs.readFileSync(path.join(__dirname,'../public/login.js'),'utf8').split('verifyExistingLogin();')[0];
 const scope=vm.createContext({document:{},URLSearchParams,location:{search:''}});vm.runInContext(code,scope);
 for(const next of ['/vr.html?lesson_id=2','labs.html?lab=molecule#experiment','/practice.html?id=7']){scope.location.search='?next='+encodeURIComponent(next);assert.equal(scope.eduLoginTarget('student'),next);assert.equal(scope.eduLoginTarget('teacher'),next);assert.equal(scope.eduLoginTarget('admin'),'admin.html');}
 for(const next of ['https://example.com','//example.com','/vr.html/../admin.html','/admin.html','javascript:alert(1)','/vr.html\n']){scope.location.search='?next='+encodeURIComponent(next);assert.equal(scope.eduLoginTarget('student'),'student.html');}
});

test('certificate center reuses the portal session token',()=>{
 const code=fs.readFileSync(path.join(__dirname,'../public/certificates.js'),'utf8');
 assert.ok(code.includes("sessionStorage.getItem('token')"));
 assert.ok(!code.includes("localStorage.getItem('token')"));
});
