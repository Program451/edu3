'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {citedSourceIds}=require('../utils/learning');
test('AI grouped source references keep their links without accepting invented IDs',()=>{
 assert.deepEqual([...citedSourceIds('Claim [1, 2], another [2], text [not a citation].')],[1,2]);
 assert.equal(citedSourceIds('No sources here.').size,0);
});
test('AI formatting keeps markup and scripts as inert text',()=>{
 function element(tag){return {tag,children:[],classList:{add(){}},replaceChildren(){this.children=[];},append(...nodes){this.children.push(...nodes);},set innerHTML(_value){throw Error('HTML insertion must never be used');}};}
 const scope=vm.createContext({module:{exports:{}},document:{createElement:element,createTextNode:text=>({text})}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../public/ai-format.js'),'utf8'),scope);
 const target=element('div');scope.module.exports.EduAIText.render(target,'**Answer**\n<img src=x onerror=alert(1)>\n`<script>bad()</script>`');
 assert.equal(target.children[0].children.find(node=>node.tag==='strong').textContent,'Answer');
 assert.equal(target.children[1].children[0].text,'<img src=x onerror=alert(1)>');
 assert.equal(target.children[2].children.find(node=>node.tag==='code').textContent,'<script>bad()</script>');
});
function arClient(xr,secure=true){
 const scope=vm.createContext({module:{exports:{}},window:{isSecureContext:secure,AFRAME:{THREE:{}}},navigator:{xr}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../public/immersive-ar.js'),'utf8'),scope);return scope.module.exports.ImmersiveAR;
}
test('surface AR reports missing support and permission denial without breaking the avatar',async()=>{
 const overlay={hidden:true,removeEventListener(){}},status={textContent:''},avatar={};
 const Missing=arClient(null,false);await assert.rejects(()=>new Missing(avatar,{overlay,status}).start(),/HTTPS/);
 const Denied=arClient({requestSession:async()=>{throw {name:'NotAllowedError'};}});
 await assert.rejects(()=>new Denied(avatar,{overlay,status}).start(),/не разрешён/);
 assert.equal(overlay.hidden,true);assert.equal(avatar.immersive,undefined);
});
test('surface AR ends a late session if the user already left the 3D view',async()=>{
 let resolve,ended=0;const avatar={disposed:false};
 const AR=arClient({requestSession:()=>new Promise(r=>resolve=r)});
 const ar=new AR(avatar,{overlay:{hidden:true},status:{}}),pending=ar.start();avatar.disposed=true;
 resolve({end:async()=>{ended++;}});await pending;assert.equal(ended,1);assert.equal(avatar.immersive,undefined);
});
test('cancelling a pending AR permission request ends the late session without starting rendering',async()=>{
 let grant,ended=0;const avatar={disposed:false},AR=arClient({requestSession:()=>new Promise(r=>grant=r)}),overlay={hidden:true};
 const ar=new AR(avatar,{overlay,status:{}}),starting=ar.start();await ar.end();grant({end:async()=>ended++});await starting;
 assert.equal(ended,1);assert.equal(avatar.immersive,undefined);assert.equal(overlay.hidden,true);
});
test('repeated cleanup of an inactive AR owner does not hide a later session',()=>{
 const avatar={immersive:true},overlay={hidden:false},AR=arClient({}),old=new AR(avatar,{overlay,status:{}});old.cleanup();assert.equal(avatar.immersive,true);assert.equal(overlay.hidden,false);
});
