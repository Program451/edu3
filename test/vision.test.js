'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {validateImage,visualQuestion,MAX_IMAGE_BYTES}=require('../utils/vision');
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
test('vision accepts a bounded inline raster and preserves text-only questions',()=>{
 assert.equal(validateImage(png),png);assert.equal(validateImage(),null);assert.equal(validateImage(null),null);
 assert.equal(visualQuestion('Explain',null),'Explain');assert.equal(visualQuestion('Explain',png)[1].image_url.url,png);
});
test('vision rejects remote URLs, SVG, malformed base64, spoofed MIME and large inputs',()=>{
 for(const image of ['https://example.com/private.png',{},'data:image/svg+xml;base64,PHN2Zy8+','data:image/png;base64,abc',png.replace('image/png','image/jpeg'),'data:image/png;base64,'+Buffer.alloc(20).toString('base64'),'data:image/png;base64,'+Buffer.alloc(MAX_IMAGE_BYTES+1).toString('base64')]) assert.throws(()=>validateImage(image),e=>e.status===400);
});
function visionHarness(){
 let size,drawn;const canvas={width:0,height:0,getContext:()=>({drawImage:(...args)=>{drawn=args;size=[canvas.width,canvas.height];}}),toDataURL:()=> 'data:image/jpeg;base64,/9j/AAAAAAAAAAAA'};
 const scope=vm.createContext({module:{exports:{}},document:{createElement:()=>canvas}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../public/vision-client.js'),'utf8'),scope);
 return {vision:scope.module.exports.EduVision,size:()=>size,drawn:()=>drawn};
}
test('snapshot capture waits for video data and reduces full frames to 1280 pixels',()=>{
 const h=visionHarness();assert.throws(()=>h.vision.capture({videoWidth:0,videoHeight:0,readyState:0}),/не готово/);
 assert.throws(()=>h.vision.capture({videoWidth:1920,videoHeight:1080,readyState:1}),/не готово/);
 assert.match(h.vision.capture({videoWidth:1920,videoHeight:1080,readyState:2}),/^data:image\/jpeg/);
 assert.deepEqual(h.size(),[1280,720]);assert.deepEqual(h.drawn().slice(1),[0,0,1280,720]);
});
test('photo upload rejects unsupported formats and oversized files before decoding',async()=>{
 const h=visionHarness();await assert.rejects(()=>h.vision.fromFile({type:'image/svg+xml',size:10}),/JPEG/);
 await assert.rejects(()=>h.vision.fromFile({type:'image/png',size:11*1024*1024}),/10 МБ/);
});
