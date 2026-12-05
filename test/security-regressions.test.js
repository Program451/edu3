'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

test('generated import passwords use a cryptographic random source',()=>{
  const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
  const match=source.match(/function generateRandomPassword\(\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(match,'password generator must exist');
  assert.match(match[1],/crypto\.randomInt\(chars\.length\)/);
  assert.doesNotMatch(match[1],/Math\.random/);
});
