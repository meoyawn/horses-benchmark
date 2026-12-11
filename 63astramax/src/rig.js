import * as T from 'three';
import { smooth, clamp, limbs, track, profile } from './anatomy.js';

const b = new T.Matrix4(), c = new T.Matrix4();
const pivot = (a,m,x,y,z,rx,ry,rz) => {
  b.makeRotationFromEuler(new T.Euler(rx,ry,rz)).setPosition(x,y,z);
  c.makeTranslation(-x,-y,-z);
  a.multiplyMatrices(m,b.multiply(c));
};
export const bones = Array.from({length:28},()=>new T.Matrix4());
export const legId = (rear,side) => 6+rear*8+(side===1 ? 0:4);

export function bind(x,y,z) {
  const side=z>0?1:-1;
  const s=(-x-.65)*.78+(y-1.42)*.62+.185*smooth(-.972,-1.23,x);
  if (s>.035 && x<-.359) {
    if(y>1.968 && x<-.97) return [3,side===1?4:5,smooth(1.97,2.035,y),1];
    const j = Math.min(-x+.24*(y-1.68),.887+2*(s-.469));
    if(j>.887) return [2,3,smooth(.887,1.055,j),1];
    if(s>.283) return [1,2,smooth(.283,.469,s),1];
    return [0,1,smooth(.035,.283,s),1];
  }
  if(x < -.27 || x>.24) {
    const rear=x>0?1:0, base=legId(rear,side);
    const lateral=Math.abs(z);
    const outward=smooth(.025,.143,lateral);
    const cut=rear?smooth(.249,.48,x):smooth(-.28,-.536,x);
    const free=smooth(rear?.943:.893,rear?.697:.704,y);
    const upper=rear?smooth(1.53,.917,y):
      smooth(1.398,.86,y)*smooth(.035,-.184,s)*smooth(-.865,-.654,x);
    const attachment=rear?smooth(.24,.366,x):smooth(-.34,-.474,x);
    const weight=upper*outward*cut*(1-free)+free*attachment*smooth(.0,.046,lateral);
    
    if(y>.7) return [base,base+1,smooth(.996,.812,y),weight];
    if(y>.34) return [base+1,base+2,smooth(.615,.465,y),1];
    return [base+2,base+3,smooth(.23,.155,y),1];
  }
  return [0,0,0,1];
}

export async function sculpture() {
  const response = await fetch(new URL('./horse.bin', import.meta.url));
  if(!response.ok) throw Error('Run npm run sculpt to generate horse.bin.');
  const data=await response.arrayBuffer();
  const [count,n]=new Uint32Array(data,0,2);
  const buffer=new Int16Array(data,8,4*count);
  const pos=new Float32Array(count*3), weights=new Float32Array(count*4), ao=new Float32Array(count);
  for(let i=0;i<count;i++) {
    const x=buffer[4*i]/12500, y=buffer[4*i+1]/12500, z=buffer[4*i+2]/12500;
    pos.set([x,y,z],i*3);
    weights.set(bind(x,y,z),i*4);
    ao[i]=buffer[4*i+3]/32767;
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(pos,3));
  geo.setAttribute('joint',new T.BufferAttribute(weights,4));
  geo.setAttribute('shade',new T.BufferAttribute(ao,1));
  geo.setIndex(new T.BufferAttribute(new Uint32Array(data,8+8*count,n),1));
  geo.computeVertexNormals();
  return geo;
}

export const feet=Array.from({length:4},()=>new T.Vector3());
const {sin,cos,hypot,atan2,acos,PI}=Math;
const tau=2*PI;
export const rates=[0,.91,1.42,1.83];
// Normalised hoof paths during recovery. The planted part of a stride
// advances at constant speed. Columns give reach, lift, toe angle, flexion.
const recovery=[
  [0,1,0,0,0],
  [.115,1.12,.15,.57,.29],
  [.265,.83,.62,1.0,.76],
  [.403,.31,.924,.92,1],
  [.52,-.274,1,.61,.914],
  [.655,-.84,.77,.226,.59],
  [.794,-1.167,.402,-.048,.2],
  [.91,-1.12,.159,-.038,.016],
  [1,-1,0,0,0]
];
const strides=[
  null,
  {land:[.25,.75,.0,.50], plant:.602, size:.435, lift:.108, bend:1.04},
  {land:[.0,.5,.5,.0], plant:.413, size:.491, lift:.188, bend:1.40},
  {land:[.401,.261,.137,.0], plant:.222, size:.642, lift:.315, bend:1.81}
];

const legData=limbs.map(leg=>{
  const length=[],angle=[];
  for(let i=0;i<4;i++){
    const dx=leg[i+1][0]-leg[i][0],dy=leg[i+1][1]-leg[i][1];
    length.push(hypot(dx,dy));
    angle.push(atan2(dx,-dy));
  }
  return {length,angle};
});
const joint=new T.Vector3(),end=new T.Vector3();
const arc=x=>acos(clamp(x,-1,1));
function placeLeg(rear,side,phase,blend) {
  const id=legId(rear,side);
  const number=(id-6)/4, leg=limbs[rear];
  const {length:L,angle:A}=legData[rear];
  const z=track[rear]*side;
  const [hx]=leg[4];
  let travel=blend[0]*side*(rear?.065:.067),lift=0,toe=0,flex=0,extend=0;
  for(let g=1;g<=3;g++){
    const w=blend[g];
    if(!w)continue;
    const {land,plant,size,bend,lift:rise}=strides[g];
    const cycle=(phase-land[number]+1)%1;
    let x,y=0,curl=0,bent=0;
    if(cycle<=plant){
      x=2*cycle/plant-1;
    }else{
      const swing=(cycle-plant)/(1-plant);
      [x,y,curl,bent]=profile(recovery,swing);
      if(rear) {
        x-=.24*sin(PI*swing)**2;
        curl*=.79;
        y*=.88;
      }
    }
    const lead=g===3 ? (side===1?-.118:.118):0;
    travel+=w*(x*size+lead);
    toe+=w*curl*(g===1?.79:g===2?1.06:1.32);
    lift+=w*y*rise;
    flex+=w*bent*bend;
    extend+=w*smooth(.28,.92,Math.abs(x));
  }

  // Solve the upper joint and the composite lower chain in the sagittal
  // plane. Reverse the fold of the hock relative to the front knee.
  const roll=toe>0?.116*sin(toe):-.055*sin(toe);
  const footX=hx+travel,footY=.09*cos(toe)+roll+lift;
  const px=footX-L[3]*sin(A[3]+toe), py=footY+L[3]*cos(A[3]+toe);
  joint.set(...leg[0],z).applyMatrix4(bones[0]);
  const slide=travel*(rear?.07:.225);
  joint.x+=slide;
  const dx=px-joint.x,dy=py-joint.y;
  const distance=hypot(dx,dy), heading=atan2(dx,-dy);
  const s=rear?-1:1;
  let flexion=rear?.932+flex*.52-.175*extend:.31+flex-.185*extend;
  // Extend the knee when the hoof reaches its most distant target.
  const minLength=clamp(distance-L[0]+.02,.02,L[1]+L[2]-.009);
  const limit=arc((minLength**2-L[1]**2-L[2]**2)/(2*L[1]*L[2]));
  flexion=s*Math.min(flexion,limit);
  const span=hypot(L[1]+L[2]*cos(flexion),L[2]*sin(flexion));
  // Reserve a little flexion even on the longest stride. Shoulder and
  // hip travel then absorb the last few centimetres without snapping.
  const excess=distance-span-L[0]+.014;
  const extra=(excess+hypot(excess,.026))*.5;
  const reach=distance-extra;
  const upper=heading+s*arc((L[0]**2+reach**2-span**2)/(2*L[0]*reach));
  const mid=heading-s*arc((span**2+reach**2-L[0]**2)/(2*span*reach))
    -atan2(L[2]*sin(flexion),L[1]+L[2]*cos(flexion));
  const rotations=[upper-A[0],mid-A[1],mid+flexion-A[2],toe];
  joint.x+=dx*extra/distance;
  joint.y+=dy*extra/distance;
  for(let i=0;i<4;i++) {
    const m=bones[id+i];
    m.makeRotationZ(rotations[i]);
    end.set(...leg[i],z).applyMatrix4(m);
    m.setPosition(joint.x-end.x,joint.y-end.y,0);
    joint.set(...leg[i+1],z).applyMatrix4(m);
  }
  feet[number].set(footX-.026,footY,z);
}

export function pose(t,phase,motion){
  const [idle,walk,trot,gallop]=motion;
  const wave=phase*tau;
  const breath=sin(t*1.72);
  const nod=sin(2*wave+.58);
  const bob=idle*.002*breath+walk*(.014*nod-.009)+trot*(-.037*sin(2*wave+2.25)-.018)
    +gallop*(.057*cos(wave+1.18)-.028);
  const pitch=walk*.021*sin(2*wave)+trot*.018*sin(2*wave+.7)+gallop*.114*sin(wave+.16);
  const root=bones[0];
  root.makeRotationZ(pitch).setPosition(1.24*sin(pitch),bob+1.24*(1-cos(pitch)),0);
  const speed=.35*walk+.64*trot+gallop;
  const look=idle*(.113+.074*sin(.71*t)+.041*sin(.37*t));
  const dip=idle*(.018*breath+.019*sin(t*.718)) + walk*(.115+.063*nod)+
    trot*(.045+.032*nod)+gallop*(.263+.126*cos(wave+.83));
  pivot(bones[1],root,-.61,1.425,0,0,.24*look,dip*.62);
  pivot(bones[2],bones[1],-.865,1.715,0,0,.21*look,dip*.38);
  pivot(bones[3],bones[2],-1.021,1.865,0,0,.55*look,.026+.026*sin(t*1.13)-.24*dip-.117*gallop);
  for(const side of [1,-1]){
    const id=side>0?4:5;
    const flick=smooth(.82,1.,sin(t*1.941+side*2.7+.3*sin(t)));
    pivot(bones[id],bones[3],-1.06,1.972,.07*side,side*(.041+flick*.18),-.31*side*flick,
      -side*.082-.238*flick-.29*speed);
  }
  for(let i=0;i<6;i++) {
    const swish=smooth(.41,1.,sin(t*.88))*idle;
    pivot(bones[i+22],i?bones[21+i]:root,.91+.045*i,1.448-.228*i,0,
      (.031+swish*.135)*sin(t*1.84-.58*i)+.053*speed*sin(wave-.57*i),0,
      .017*sin(t*1.37-.48*i)+speed*(i<2?.334:-.031)+.034*speed*sin(wave-.6*i));
  }
  for(const rear of [0,1]) for(const side of [1,-1])placeLeg(rear,side,phase,motion);
}
