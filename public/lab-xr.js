'use strict';
class LabPlacement {
  constructor({renderer,world,anchor,THREE,onStatus=()=>{}}){Object.assign(this,{renderer,world,anchor,THREE,onStatus});this.generation=0;}
  async start(session){
    this.stop();const generation=this.generation;this.session=session;this.placed=false;
    this.saved={position:this.anchor.position.clone(),quaternion:this.anchor.quaternion.clone(),scale:this.anchor.scale.clone()};
    this.anchor.visible=false;this.anchor.scale.setScalar(.23);
    const T=this.THREE;this.reticle=new T.Mesh(new T.RingGeometry(.07,.09,32).rotateX(-Math.PI/2),new T.MeshBasicMaterial({color:0x9bf3d5,side:T.DoubleSide}));this.reticle.matrixAutoUpdate=false;this.reticle.visible=false;this.world.add(this.reticle);
    this.select=()=>{if(!this.reticle?.visible)return;this.anchor.position.setFromMatrixPosition(this.reticle.matrix);this.anchor.quaternion.setFromRotationMatrix(this.reticle.matrix);this.anchor.visible=true;this.placed=true;this.reticle.visible=false;this.onStatus('Модель размещена. Меняйте состав и параметры кнопками.');};
    this.ended=()=>this.stop();session.addEventListener('select',this.select);session.addEventListener('end',this.ended,{once:true});
    try{
      const viewer=await session.requestReferenceSpace('viewer');if(generation!==this.generation)return;
      const source=await session.requestHitTestSource({space:viewer});if(generation!==this.generation){source.cancel();return;}this.source=source;
      this.onStatus('Медленно наведите устройство на стол или пол. Когда появится кольцо, коснитесь экрана.');
    }catch(error){if(generation!==this.generation)return;this.stop();throw new Error('Устройство не смогло найти поверхность. Доступны 3D и наложение на камеру.');}
  }
  update(frame){if(!frame||!this.source||this.placed)return;try{const hit=frame.getHitTestResults(this.source)[0],pose=hit?.getPose(this.renderer.xr.getReferenceSpace());this.reticle.visible=!!pose;if(pose)this.reticle.matrix.fromArray(pose.transform.matrix);}catch{if(this.reticle)this.reticle.visible=false;}}
  reset(){if(!this.session)return;this.placed=false;this.anchor.visible=false;this.onStatus('Найдите новое место и коснитесь экрана, когда появится кольцо.');}
  stop(){this.generation++;try{this.source?.cancel();}catch{}this.source=null;if(this.session){this.session.removeEventListener('select',this.select);this.session.removeEventListener('end',this.ended);}this.session=null;this.reticle?.removeFromParent();this.reticle?.geometry.dispose();this.reticle?.material.dispose();this.reticle=null;if(this.saved){this.anchor.position.copy(this.saved.position);this.anchor.quaternion.copy(this.saved.quaternion);this.anchor.scale.copy(this.saved.scale);this.anchor.visible=true;this.saved=null;}}
}
if(typeof module!=='undefined')module.exports={LabPlacement};
