import * as T from 'three';
import { LEGACY_ANCHOR_IDS, ACTIVE_ANCHOR_IDS } from './tree-config.js';
const legacyIds = new Set(LEGACY_ANCHOR_IDS), activeIds = new Set(ACTIVE_ANCHOR_IDS);
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
/** Seeded, volumetric fir built from woody boughs and individual needles. */
export function createTree() {
 const root=new T.Group(),anchors=[];let seed=77;
 const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
 const wood=new T.MeshStandardMaterial({color:0x51402c,roughness:1});
 const greens=[0x123d2b,0x205939,0x356d46,0x477e53].map(color=>new T.MeshStandardMaterial({color,roughness:.86,side:T.DoubleSide}));
 const needles=[[],[],[],[]],up=new T.Vector3(0,1,0);
 function branch(a,b,r){const m=new T.Mesh(new T.CylinderGeometry(r*.22,r,a.distanceTo(b),5),wood);m.position.copy(a).add(b).multiplyScalar(.5);m.quaternion.setFromUnitVectors(up,b.clone().sub(a).normalize());root.add(m);}
 function shoot(a,b,width){const axis=b.clone().sub(a),normal=axis.clone().normalize();let u=new T.Vector3().crossVectors(normal,up).normalize();if(u.lengthSq()<.1)u.set(1,0,0);const v=new T.Vector3().crossVectors(normal,u).normalize();
 for(let k=0;k<10;k++){const t=k/10,base=a.clone().addScaledVector(axis,t);for(let ring=0;ring<3;ring++){const angle=ring*Math.PI*2/3+k*1.7,spread=width*(.5+.5*Math.sin(t*Math.PI))*(.7+random()*.5),dir=u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(v,Math.sin(angle)),tip=base.clone().addScaledVector(dir,spread).addScaledVector(normal,spread*.65);const side=new T.Vector3().crossVectors(normal,dir).normalize().multiplyScalar(.016);const arr=needles[Math.floor(random()*4)];arr.push(...base.clone().sub(side).toArray(),...tip.toArray(),...base.clone().add(side).toArray());}}
 }
 branch(new T.Vector3(),new T.Vector3(0,5.65,0),.1);
 for(let tier=0;tier<17;tier++){
  const level=.68+tier*.285,baseRadius=2.1*Math.pow(1-tier/19,1.12),count=11;
  for(let j=0;j<count;j++){
   const angle=j*Math.PI*2/count+tier*2.399,dir=new T.Vector3(Math.sin(angle),0,Math.cos(angle)),side=new T.Vector3(dir.z,0,-dir.x),length=baseRadius*(.82+random()*.22);
   const base=new T.Vector3(0,level+.18,0),end=dir.clone().multiplyScalar(length);end.y=level+(random()-.5)*.25;
   branch(base,end,.021*(1-tier/21));
   for(let k=0;k<8;k++){
    const t=.12+k*.105,p=base.clone().lerp(end,t);
    for(let sign of [-1,1]){
     const spread=length*.36*(1-t),tip=p.clone().addScaledVector(dir,.18+spread*.35).addScaledVector(side,sign*spread);tip.y+=(random()-.25)*.3;
     shoot(p,tip,.13+.055*(1-tier/19));
     // Secondary angled twigs fill the bough above and below its main plane.
     for(let f=0;f<3;f++){const start=p.clone().lerp(tip,.25+f*.23),finish=start.clone().addScaledVector(dir,.12).addScaledVector(side,sign*.12);finish.y+=(f%2?-.17:.21)*(1-tier/23);shoot(start,finish,.09);}
    }
   }
   shoot(end.clone().lerp(base,.2),end.clone().addScaledVector(dir,.07).add(new T.Vector3(0,.1,0)),.09);
   if(legacyIds.has(`branch-${tier}-${j}`)){const contact=end.clone().addScaledVector(dir,.50);contact.y+=.045;branch(end,contact,.009);anchors.push({id:`branch-${tier}-${j}`,position:contact.toArray(),angle,label:`${tier<6?'Lower':tier<12?'Middle':'Upper'} branch ${j+1}`});}
  }
 }
 // Dense tapered leader, continuing the foliage right to the crown.
 for(let i=0;i<10;i++){const y=5.1+i*.075,r=.28*(1-i/11);for(let j=0;j<5;j++){const a=j*Math.PI*2/5+i*1.1;shoot(new T.Vector3(0,y,0),new T.Vector3(Math.sin(a)*r,y+.18,Math.cos(a)*r),.075*(1-i/14));}}
 for(let i=0;i<4;i++){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(needles[i],3));g.computeVertexNormals();root.add(new T.Mesh(g,greens[i]));}
 const potMaterial=new T.MeshStandardMaterial({color:0x8c2636,metalness:.12,roughness:.48});
 const pot=new T.Mesh(new T.CylinderGeometry(.43,.31,.43,40),potMaterial);pot.position.y=.18;root.add(pot);
 const rim=new T.Mesh(new T.TorusGeometry(.43,.035,8,40),potMaterial);rim.rotation.x=Math.PI/2;rim.position.y=.4;root.add(rim);
 const soil=new T.Mesh(new T.CircleGeometry(.395,32),new T.MeshStandardMaterial({color:0x352a22,roughness:1}));soil.rotation.x=-Math.PI/2;soil.position.y=.401;root.add(soil);
 const woody=root.children.filter(n=>n.isMesh&&n.material===wood);const parts=woody.map(n=>{n.updateMatrix();return n.geometry.clone().applyMatrix4(n.matrix);});const merged=mergeGeometries(parts);if(merged){root.add(new T.Mesh(merged,wood));for(const n of woody){root.remove(n);n.geometry.dispose();}}for(const g of parts)g.dispose();
 return {root,anchors,activeAnchors:anchors.filter(anchor=>activeIds.has(anchor.id))};
}
