'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
function fixture(options={}){
 const make=()=>Object.assign(new EventTarget(),{hidden:false,children:[],append(...nodes){this.children.push(...nodes);},remove(){this.removed=true;}}),body=make(),classes=new Set();body.classList={add:v=>classes.add(v),remove:v=>classes.delete(v)};
 const document=Object.assign(new EventTarget(),{body,createElement:make,documentElement:{},fullscreenElement:null});
 const frames=[],viewports=[],scissors=[];let viewport=[4,5,6,7],scissor=[1,2,3,4],scissorTest=false,fail=false;
 const r={xr:{isPresenting:false},autoClear:false,getSize(v){v.x=801;v.y=400;},getViewport(v){v.values=viewport;},getScissor(v){v.values=scissor;},getScissorTest:()=>scissorTest,setScissorTest:v=>scissorTest=v,setViewport(...v){viewport=v.length===1?v[0].values:v;viewports.push(viewport);},setScissor(...v){scissor=v.length===1?v[0].values:v;scissors.push(scissor);},render(world,camera){assert.equal(this,r);frames.push(camera);if(fail)throw Error('render failed');}};
 let stereo,starts=0,stops=0;const scene={renderer:r,object3D:{updateMatrixWorld(){}},resize(){},emit(){}};
 const T={Vector2:class{},Vector4:class{},StereoCamera:class{constructor(){stereo=this;this.cameraL={eye:'left'};this.cameraR={eye:'right'};}update(){}}};
 const window=Object.assign(new EventTarget(),options.window),scope=vm.createContext({document,window,navigator:options.navigator||{},screen:{},AFRAME:{THREE:T},module:{exports:{}}});vm.runInContext(fs.readFileSync(path.join(__dirname,'../public/phone-view.js'),'utf8'),scope);
 const view=new scope.module.exports.PhoneView({scene,onStart(){starts++;},onStop(){stops++;},play(){},recenter(){}});
 return{view,scene,r,classes,document,frames,viewports,scissors,get stereo(){return stereo;},get stops(){return stops;},get starts(){return starts;},get state(){return{viewport,scissor,scissorTest,autoClear:r.autoClear};},fail(){fail=true;}};
}
test('phone mode renders both halves and restores renderer state including after render errors',()=>{
 const f=fixture(),normal=f.r.render,camera={isPerspectiveCamera:true,updateMatrixWorld(){}};f.view.start();f.view.start();assert.equal(f.starts,1);assert.ok(f.classes.has('phone-view'));assert.equal(f.stereo.aspect,.5);assert.equal(f.stereo.eyeSep,0);const state=f.state;f.r.render(f.scene.object3D,camera);assert.deepEqual(f.frames.map(c=>c.eye),['left','right']);assert.deepEqual(f.viewports.slice(0,2),[[0,0,400,400],[400,0,401,400]]);assert.deepEqual(f.state,state);
 f.fail();assert.throws(()=>f.r.render(f.scene.object3D,camera),/render failed/);assert.deepEqual(f.state,state);f.view.stop();f.view.stop();assert.equal(f.r.render,normal);assert.equal(f.stops,1);assert.ok(!f.classes.has('phone-view'));assert.equal(f.view.controls.hidden,true);
});
test('phone mode rejects an existing immersive session and leaves unrelated cameras alone',()=>{const f=fixture();f.r.xr.isPresenting=true;assert.throws(()=>f.view.start(),/VR/);f.r.xr.isPresenting=false;f.view.start();const camera={isPerspectiveCamera:false};f.r.render(f.scene.object3D,camera);assert.equal(f.frames[0],camera);f.view.close();assert.equal(f.view.controls.removed,true);f.view.start();assert.equal(f.view.active,false);});
test('phone mode releases a wake lock granted after leaving and handles denied sensors',async()=>{
 let grant,released=0;const f=fixture({window:{DeviceOrientationEvent:{requestPermission:async()=> 'denied'}},navigator:{wakeLock:{request:()=>new Promise(resolve=>grant=resolve)}}});f.view.start();await Promise.resolve();assert.match(f.view.note.textContent,/не разрешены/);f.view.stop();grant({release:async()=>released++});await Promise.resolve();assert.equal(released,1);
});
