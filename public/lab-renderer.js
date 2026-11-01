'use strict';
class LabRenderer {
  constructor({scene,model,onSelect=()=>{},onFailure=()=>{},onRestore=()=>{}}) {
    Object.assign(this,{scene,model,onSelect,onFailure,onRestore});this.T=window.AFRAME.THREE;this.gears=[];this.angle=0;this.tilt=0;this.size=1;this.animated=!matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.content=new this.T.Group();model.setObject3D('mesh',this.content);
    this.onClick=e=>{let o=e.detail?.intersection?.object;while(o&&!o.userData?.info)o=o.parent;if(o?.userData.info)this.onSelect(o.userData.info);};model.addEventListener('click',this.onClick);
    this.canvas=scene.canvas;this.drag=null;
    this.down=e=>{if(this.immersive||e.button!==0)return;this.drag={id:e.pointerId,x:e.clientX,y:e.clientY};this.canvas.setPointerCapture?.(e.pointerId);};
    this.move=e=>{if(!this.drag||this.drag.id!==e.pointerId||this.immersive)return;this.angle+=(e.clientX-this.drag.x)*.008;this.tilt=Math.max(-.45,Math.min(.45,this.tilt+(e.clientY-this.drag.y)*.004));this.drag.x=e.clientX;this.drag.y=e.clientY;this.view();};
    this.up=()=>this.drag=null;
    this.lost=e=>{e.preventDefault();this.broken=true;this.onFailure();};this.restored=()=>{this.broken=false;this.onRestore();};
    this.canvas.addEventListener('pointerdown',this.down);this.canvas.addEventListener('pointermove',this.move);this.canvas.addEventListener('pointerup',this.up);this.canvas.addEventListener('pointercancel',this.up);this.canvas.addEventListener('webglcontextlost',this.lost);this.canvas.addEventListener('webglcontextrestored',this.restored);
    scene.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
  }
  material(color){return new this.T.MeshStandardMaterial({color,roughness:.3,metalness:.18});}
  mesh(geometry,material,pos=[0,0,0],info,parent=this.content){const mesh=new this.T.Mesh(geometry,typeof material==='string'?this.material(material):material);mesh.el=this.model;mesh.position.set(...pos);if(info)mesh.userData.info=info;parent.add(mesh);return mesh;}
  label(text,pos,width=.45,parent=this.content,color='#eefaff'){
    text=window.eduTranslate?.(text)||text;
    const T=this.T,canvas=document.createElement('canvas');canvas.width=256;canvas.height=128;const ctx=canvas.getContext('2d');if(!ctx)return;
    ctx.fillStyle=color;ctx.font='600 76px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,128,64,240);
    const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
    const label=this.mesh(new T.PlaneGeometry(width,width/2),new T.MeshBasicMaterial({map:texture,transparent:true,side:T.DoubleSide}),pos,null,parent);label.raycast=()=>{};return label;
  }
  clear(){const geometries=new Set(),materials=new Set(),textures=new Set();this.content.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of o.material?(Array.isArray(o.material)?o.material:[o.material]):[]){materials.add(m);if(m.map)textures.add(m.map);}});textures.forEach(o=>o.dispose());materials.forEach(o=>o.dispose());geometries.forEach(o=>o.dispose());this.content.clear();this.gears=[];}
  render(id,state){
    if(this.disposed)return;this.clear();this.id=id;this.state=state;const T=this.T;
    const base=this.mesh(new T.CylinderGeometry(1.9,1.95,.05,64),new T.MeshStandardMaterial({color:'#152d42',transparent:true,opacity:.65}),[0,-.04,0]);base.receiveShadow=false;
    const ring=this.mesh(new T.TorusGeometry(1.85,.012,6,80),'#64d8c0',[0,0,0]);ring.rotation.x=Math.PI/2;
    if(id==='queue'){
      const rail=this.mesh(new T.BoxGeometry(3.7,.035,.5),'#29465c',[0,.04,0]);
      state.items.forEach((n,i)=>{const x=(i-(state.items.length-1)/2)*.57;this.mesh(new T.BoxGeometry(.45,.45,.45),i?'#64a9fa':'#a2f0d2',[x,.34,0],`Сообщение №${n}. ${i?'В очереди: позиция '+(i+1)+'.':'Следующее на обработку: оно поступило раньше остальных.'}`);this.label(String(n),[x,.34,.235],.4,this.content,i?'#ffffff':'#103c35');});
      this.label(state.items.length?'FIFO':'ПУСТО',[0,1.05,.05],1.35);
    }else if(id==='molecule'){
      for(let i=0;i<state.oxygen;i++){const x=i===0?0:1.3;this.mesh(new T.SphereGeometry(.36,28,20),'#ff7688',[x,1,0],'Кислород O. Для одной молекулы воды нужен один атом кислорода.');this.label('O',[x,1,.37],.35);}
      for(let i=0;i<state.hydrogen;i++){
        const angle=(i===0?-52.25:i===1?52.25:130+(i-2)*100)*Math.PI/180,x=Math.sin(angle)*1.05,y=1-Math.cos(angle)*1.05;
        this.mesh(new T.SphereGeometry(.22,24,16),'#dceeff',[x,y,0],'Водород H. В молекуле воды два атома водорода.');this.label('H',[x,y,.23],.23,this.content,'#193f59');
        if(state.oxygen){const origin=new T.Vector3(0,1,0),end=new T.Vector3(x,y,0),direction=end.clone().sub(origin);const bond=this.mesh(new T.CylinderGeometry(.05,.05,direction.length(),12),'#87b7cc',[x/2,(y+1)/2,0],'Ковалентная связь O–H. В этой модели длины и размеры условные.');bond.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),direction.normalize());}
      }
      if(!state.hydrogen&&!state.oxygen)this.label('H₂O',[0,1,0],1.4);
    }else{
      const r1=.384,r2=state.driven*.032;
      for(const [i,r,n,x] of [[0,r1,12,-r2-.025],[1,r2,state.driven,r1+.025]]){
        const group=new T.Group();group.position.set(x,1.3,0);group.userData.info=i?`Ведомая шестерня: ${n} зубьев. Скорость составляет ${(12/n).toFixed(2)} от ведущей.`:'Ведущая шестерня: 12 зубьев. Она задаёт движение передачи.';this.content.add(group);
        const mat=this.material(i?'#8be6cc':'#72aaff'),body=this.mesh(new T.CylinderGeometry(r-.04,r-.04,.18,n*2),mat,[0,0,0],null,group);body.rotation.x=Math.PI/2;
        const toothGeometry=new T.BoxGeometry(.095,.13,.19);
        for(let j=0;j<n;j++){const a=j*2*Math.PI/n+(i?Math.PI/n:0),tooth=this.mesh(toothGeometry,mat,[Math.cos(a)*r,Math.sin(a)*r,0],null,group);tooth.rotation.z=a-Math.PI/2;}
        this.mesh(new T.BoxGeometry(r*1.2,.04,.21),'#17344b',[0,0,0],null,group);this.gears.push(group);this.label(String(n),[x,1.3-r-.24,.05],.45);
      }
    }
    this.view();
  }
  view(){this.content.rotation.set(this.immersive?0:this.tilt,this.angle,0);this.model.object3D.scale.setScalar(this.size);}
  reset(){this.angle=0;this.tilt=0;this.size=1;this.view();}
  tick(_time,delta){if(this.disposed||this.broken||document.hidden||!this.animated||this.gears.length!==2)return;const step=Math.min(delta||0,50)*.0006;this.gears[0].rotation.z-=step;this.gears[1].rotation.z+=step*12/this.state.driven*(this.state.direction==='opposite'?1:-1);}
  dispose(){if(this.disposed)return;this.disposed=true;this.clear();this.content.removeFromParent();this.model.removeEventListener('click',this.onClick);for(const [event,fn] of [['pointerdown',this.down],['pointermove',this.move],['pointerup',this.up],['pointercancel',this.up],['webglcontextlost',this.lost],['webglcontextrestored',this.restored]])this.canvas.removeEventListener(event,fn);}
}
