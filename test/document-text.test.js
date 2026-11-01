'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {extractDocumentText}=require('../utils/document-text');
test('homework PDF text can be extracted for AI and obeys the context limit',async()=>{
 const file=path.join(__dirname,'../demo/demo-guide.pdf');
 const text=await extractDocumentText(file);assert.match(text,/EDUPORTAL/);assert.match(text,/Read the material and complete the quiz/);
 assert.ok((await extractDocumentText(file,40)).length<=40);
 assert.equal(await extractDocumentText('legacy.doc'),'');
 await assert.rejects(()=>extractDocumentText(path.join(__dirname,'portal.test.js.pdf')));
});
