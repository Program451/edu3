'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {LabPlacement}=require('../public/lab-xr');
function fixture(){
 class Value {constructor(value){this.value=value;}clone(){return new Value(this.value);}copy(other){this.value=other.value;}setScalar(value){this.value=value;}setFromMatrixPosition(matrix){this.value=matrix.value;}setFromRotationMatrix(matrix){this.value=matrix.value;}}
 class Resource {rotateX(){return this;}dispose(){this.disposed=true;}}
 class Mesh {constructor(geometry,material){Object.assign(this,{geometry,material,matrix:{fromArray(value){this.value=value;}}});}removeFromParent(){this.removed=true;}}
 const listeners=new Map(),session={requestReferenceSpace:async()=>({}),requestHitTestSource:async()=>source,addEventListener:(type,fn)=>listeners.set(type,fn),removeEventListener:(type,fn)=>{if(listeners.get(type)===fn)listeners.delete(type);}},source={cancel(){this.cancelled=true;}};
 const anchor={position:new Value('original position'),quaternion:new Value('original angle'),scale:new Value(1),visible:true};
 const placement=new LabPlacement({renderer:{xr:{getReferenceSpace:()=>({})}},world:{add(){}},anchor,THREE:{Mesh,RingGeometry:Resource,MeshBasicMaterial:Resource}});
 return{placement,session,source,anchor,listeners};
}
test('AR places on a detected surface, repositions, and releases resources at session end',async()=>{
 const h=fixture();await h.placement.start(h.session);assert.equal(h.anchor.visible,false);assert.equal(h.anchor.scale.value,.23);
 const ring=h.placement.reticle;
 h.placement.update({getHitTestResults:()=>[]});assert.equal(ring.visible,false);
 h.placement.update({getHitTestResults:()=>[{getPose:()=>({transform:{matrix:[1,2,3]}})}]});assert.equal(ring.visible,true);
 h.listeners.get('select')();assert.equal(h.anchor.visible,true);assert.deepEqual(h.anchor.position.value,[1,2,3]);assert.equal(ring.visible,false);
 h.placement.reset();assert.equal(h.anchor.visible,false);assert.equal(h.placement.placed,false);
 h.listeners.get('end')();assert.equal(h.anchor.position.value,'original position');assert.equal(h.anchor.scale.value,1);assert.equal(h.anchor.visible,true);assert.equal(h.listeners.size,0);assert.equal(h.source.cancelled,true);assert.equal(ring.material.disposed,true);assert.equal(ring.geometry.disposed,true);
});
test('a hit-test source received after leaving AR is cancelled and cannot hide the restored model',async()=>{
 const h=fixture();let release;h.session.requestHitTestSource=()=>new Promise(r=>release=r);
 const start=h.placement.start(h.session);await Promise.resolve();h.placement.stop();release(h.source);await start;
 assert.equal(h.source.cancelled,true);assert.equal(h.anchor.visible,true);assert.equal(h.placement.reticle,null);assert.equal(h.listeners.size,0);
});
test('unsupported hit testing restores ordinary 3D and removes AR listeners',async()=>{
 const h=fixture();h.session.requestHitTestSource=async()=>{throw Error('Not supported');};
 await assert.rejects(()=>h.placement.start(h.session),/не смогло найти поверхность/);assert.equal(h.anchor.visible,true);assert.equal(h.anchor.scale.value,1);assert.equal(h.listeners.size,0);assert.equal(h.placement.reticle,null);
});
test('an already-ended hit source cannot interrupt restoring the lab to 3D',async()=>{
 const h=fixture();await h.placement.start(h.session);h.source.cancel=()=>{throw Error('Session already ended');};h.placement.stop();assert.equal(h.anchor.visible,true);assert.equal(h.anchor.scale.value,1);assert.equal(h.listeners.size,0);assert.equal(h.placement.reticle,null);
});
