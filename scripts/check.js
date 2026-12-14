'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');let checked=0;
function visit(dir){for(const f of fs.readdirSync(dir,{withFileTypes:true})){if(['node_modules','data','vendor','.git','backups','uploads'].includes(f.name))continue;const file=path.join(dir,f.name);if(f.isDirectory()){visit(file);continue;}if(f.name.endsWith('.js')){new vm.Script(fs.readFileSync(file,'utf8'),{filename:file});checked++;}if(f.name.endsWith('.html')){let n=0;for(const match of fs.readFileSync(file,'utf8').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){if(/\bsrc=/.test(match[1])||/type=["'](?:module|application\/)/.test(match[1]))continue;new vm.Script(match[2],{filename:file+':inline-'+ ++n});checked++;}}}}
visit(root);
for(const name of ['index.html','student.html','teacher.html','operator.html','admin.html','ar-assistant.html','vr.html','vr-classroom.html','ar-pc.html','labs.html','practice.html','practice-editor.html']){
  const html=fs.readFileSync(path.join(root,'public',name),'utf8').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'').replace(/<!--[\s\S]*?-->/g,'');
  const stack=[];
  for(const match of html.matchAll(/<(\/?)(div|form|section|main|aside|header|footer|nav)\b[^>]*>/gi)){
    const tag=match[2].toLowerCase();
    if(match[1]){if(stack.pop()!==tag)throw new Error(`${name}: mismatched ${match[0]} near character ${match.index}`);}
    else stack.push(tag);
  }
  if(stack.length)throw new Error(`${name}: unclosed layout containers: ${stack.join(', ')}`);
}
console.log(`Syntax verified: ${checked} JavaScript blocks; HTML layout containers balanced.`);
