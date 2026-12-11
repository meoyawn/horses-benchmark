import * as T from 'three';
import { bind, legId } from './rig.js';
import { material, skin, surface } from './materials.js';
import { onFace, clamp, profile, smooth, track } from './anatomy.js';

const hairVertex=skin+`
  attribute vec3 fiber;
  varying float value, along, kind;
  varying vec3 V, T;
  void main(){
    mat4 m=poseMatrix();
    vec3 pos=(m*vec4(position,1.)).xyz;
    kind=fiber.z;
    value=shade;
    along=fiber.x;
    T=normalize(mat3(m)*normal);
    vec3 right=normalize(cross(T,cameraPosition-pos));
    if(kind<1.5){
      pos.x+=sin(time*2.7+position.y*12.+position.x*11.)*along*along*.006;
      pos.z+=sin(time*2.2+position.y*7.+position.z*16.)*along*along*.012;
    }
    V=pos+right*fiber.y;
    gl_Position=projectionMatrix*viewMatrix*vec4(V,1.);
  }`;

const hairShader=surface+`
  varying float value, along, kind;
  varying vec3 T;
  void main(){
    vec3 e=normalize(cameraPosition-V);
    vec3 t=normalize(T);
    vec3 h=normalize(e+normalize(vec3(-.72,.8,.42)));
    vec3 rim=normalize(e+normalize(vec3(.64,.74,-.61)));
    float a=dot(t,h);
    float b=dot(t,rim);
    float v=.39+1.23*value;
    float gloss=(.018*exp(-sq(3.3*a))+.054*exp(-sq(10.*(a-.12)))+
                .031*exp(-sq(6.*(b+.07))));
    vec3 dye=vec3(.008,.006,.005)+coat.y*vec3(.148,.044,.013)+coat.w*vec3(.066,.065,.063);
    float light=.76+.24*abs(t.x)+.31*t.z;
    if(kind>1.5) dye=vec3(.012,.009,.007)+coat.y*vec3(.11,.032,.011);
    if(kind>2.5) dye=vec3(.52,.46,.39);
    if(kind>3.5) dye=vec3(.027,.018,.014);
    if(kind>4.5) dye=vec3(.27,.238,.20);
    vec3 col=dye*light*v+vec3(.94,.97,1.)*gloss*v*v*(kind>1.5?.24:1.);
    col*=.47+.53*fade(-.02,.29,along);
    if(kind>.5 && kind<1.5)col*=.84+.13*sin(V.x*21.+V.y*5.);
    gl_FragColor=vec4(col,1.);
    #include <colorspace_fragment>
  }`;

// Crest line and widths, measured on the sculpture at 45 mm intervals
// from the centre of the neck down towards the point of the shoulder.
const crest=[
  [-1.10,1.996,.091,.109,.126,.136,.136,.135,.125],
  [-1.01,1.979,.095,.116,.130,.138,.142,.143,.141],
  [-.95,1.957,.092,.120,.135,.147,.156,.162,.163],
  [-.90,1.942,.096,.126,.142,.155,.166,.175,.180],
  [-.85,1.926,.094,.127,.147,.161,.175,.186,.195],
  [-.8,1.899,.093,.131,.153,.168,.183,.195,.207],
  [-.75,1.864,.093,.132,.158,.174,.188,.202,.214],
  [-.7,1.823,.092,.132,.162,.182,.194,.207,.221],
  [-.65,1.778,.096,.128,.167,.188,.207,.226,.248],
  [-.6,1.733,.102,.138,.178,.211,.239,.263,.28],
  [-.55,1.694,.129,.172,.218,.248,.269,.287,.299],
  [-.5,1.69,.134,.193,.23,.255,.274,.289,.3],
  [-.45,1.679,.152,.213,.239,.259,.274,.287,.296],
  [-.4,1.654,.193,.223,.243,.258,.27,.279,.286],
  [-.3,1.608,.204,.228,.247,.27,.278,.287,.297]
];
const {sin,cos,PI,sqrt}=Math;
export function groom(scene){
  let seed=9423961;
  function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  const jitter=()=>rand()*2-1;
  const pos=[],tangent=[],joint=[],fiber=[],shade=[],tri=[];
  const point=new T.Vector3(),dir=new T.Vector3();
  function strand(guide,radius,tone,kind,steps,binding) {
    const curve=new T.CatmullRomCurve3(guide.map(v=>new T.Vector3(...v)));
    const line=curve.getPoints(steps);
    for(let i=0;i<=steps;i++){
      const u=i/steps;
      point.copy(line[i]);
      dir.subVectors(line[Math.min(steps,i+1)],line[Math.max(0,i-1)]).normalize();
      const width=radius*sqrt(1-u)*(.79+.21*sin(u*PI));
      const weights=binding(point,u);
      const n=pos.length/3;
      for(const sign of [-1,1]){
        pos.push(...point); tangent.push(...dir);
        fiber.push(u,width*sign,kind); shade.push(tone);
        joint.push(...weights);
      }
      if(i) tri.push(n-2,n-1,n,n-1,n+1,n);
    }
  }

  // Locks of the mane. Each one follows the curved neck, with its own
  // phase, taper and degree of separation from the coat.
  for(let i=0;i<164;i++){
    const u=(i+rand())/164;
    const root=-1.047+.61*u;
    const side=rand()<.79?1:-1;
    const length=(.161+.072*sin(u*PI*1.36)+.058*jitter())*(1.-.77*smooth(.71,1.,u));
    const wave=sin(21*u)*.022+.02*jitter(), phase=u*23+rand()*2;
    const slope=.087+.044*jitter(), lift=.003+.015*rand()+.005*sin(u*37);
    const tone=rand()*.63;
    for(let j=0;j<12;j++){
      const x0=root+.014*jitter(), reach=length*(1+.21*jitter());
      const height=profile(crest,x0)[0];
      const air=lift+.009*jitter(), stray=j===11?rand()*.024:0;
      const sweep=slope+.032*jitter(), offset=jitter()*.005;
      const guide=[
        [x0,height-.021,.008*jitter()],
        [x0+.003,height+air*.7+.002,.011*side],
        [x0+.012,height+air+.006,.032*side]
      ];
      for(let k=0;k<=7;k++){
        const s=k/7;
        const x=x0+.02+s*sweep+wave*sin(s*5+phase)*s+.018*sin(s*7+phase)*s;
        const [top,...widths]=profile(crest,x);
        const drop=s*reach;
        const w=clamp(drop/.045-1,0,5.99), a=w|0;
        const width=widths[a]+(w-a)*(widths[a+1]-widths[a]);
        const z=width*(.62+.38*smooth(0,.044,drop))+air+stray*s+offset+.005*sin(phase+s*10);
        guide.push([x,top-drop+(.42*air)*(1-s),side*z]);
      }
      strand(guide,j===0?.0038:.00056+rand()*.00125,tone+.31*rand(),0,32,p=>bind(...p));
    }
  }
  // Scattered flyaways break up the silhouette along the crest.
  for(let i=0;i<198;i++){
    const x=-1.05+rand()*.585;
    const h=profile(crest,x)[0], bias=.016*rand();
    const side=rand()<.72?1:-1;
    const len=.038+rand()*.09;
    strand([[x,h-.012,0],[x+.013,h+.012+bias,side*.017],
      [x+.033,profile(crest,x+.033)[0]+.004+bias,side*.054],[x+len*.58,profile(crest,x+len*.58)[0]-.028,side*.085],
      [x+len,profile(crest,x+len)[0]-.078-.108*rand(),side*.132]],.00025+rand()*.00032,rand()*.6,0,15,p=>bind(...p));
  }
  // The forelock fans out across the forehead between the ears.
  for(let i=0;i<36;i++){
    const k=jitter(), x=k*.043;
    const drop=.156+.055*jitter()-.036*Math.abs(k);
    const offset=.022+.037*k+.018*sin(k*7.);
    for(let j=0;j<11;j++) {
      const w=jitter()*.008, d=drop+jitter()*.022;
      strand([
        [-1.044,1.962,x*.57+w],
        [-1.089,2.012+jitter()*.011,x*.64+w],
        onFace(-.056,.100,x+.004+w),
        onFace(-.008,.117+jitter()*.006,x+.009+w),
        onFace(.05,.131-1.6*x*x,x+.019+w+.012*sin(6*k)),
        onFace(d*.76,.126-1.9*x*x,x+.025+w+.019*sin(6*k+.54)),
        onFace(d,.118-2.8*x*x,x*.55+offset+w)
      ],j===0?.0028:.00042+rand()*.0011,rand()*.83,0,15,()=>[3,3,0,1]);
    }
  }

  // Bundled tail hairs over a flexible six-joint dock and skirt.
  function tailBind(p,u) {
    const f=clamp((1.478-p.y)/1.30)*4.999;
    const id=Math.floor(f);
    return [22+id,23+id,f-id,1];
  }
  for(let i=0;i<178;i++){
    const phi=rand()*2*PI;
    const radius=sqrt(rand());
    const dx=radius*cos(phi), dz=radius*sin(phi);
    const arc=.052*jitter(), phase=phi*2+.6*jitter(), tone=rand()*.59;
    const end=.119+rand()**1.77*.316+.063*dx+.052*dz+.064*radius;
    for(let j=0;j<13;j++){
      const a=dx+.085*jitter(),b=dz+.103*jitter();
      const splay=j===12?.096*jitter():.022*jitter();
      const y1=Math.max(.064,end+.07*jitter());
      const guide=[
        [.817,1.432,.036*b],[.864+a*.014,1.448+.042*a,.048*b],[.915+a*.018,1.413+.052*a+.008*jitter(),.057*b],
        [.989+a*.047,1.346+.034*a+.008*jitter(),.078*b]
      ];
      for(let k=1;k<=10;k++) {
        const u=k/10;
        const width=.074+.043*sin(u*PI*1.03);
        const curl=sin(u*8+phase)*(.01+.047*u)+sin(u*14+phi)*.014;
        guide.push([
          .992+.155*u-.031*sin(5.3*u)+width*a+u*(splay+arc)+curl,
          1.346+(y1-1.346)*u,
          width*b+sin(u*8.6+phi)*(.01+.026*u)+splay*u
        ]);
      }
      strand(guide,j===0?.0066: .00068+rand()*.00176,tone+.34*rand(),1,31,tailBind);
    }
  }

  // Short guard hairs at the fetlocks and fine muzzle whiskers.
  for(const side of [1,-1]) {
    for(const rear of [0,1]){
      const x=rear?.735:-.581,z=track[rear]*side;
      const id=legId(rear,side);
      const hoof=rear?.685:-.626;
      const pale=(rear===1)===(side>0);
      for(let j=0;j<258;j++){
        const a=rand()*2*PI,s=sin(a),c=cos(a);
        const y=.091-.015*c+.004*jitter();
        strand([[hoof+.012+.05*c,y+.018,z+.043*s],
          [hoof+.001+.064*c,y,z+.055*s],
          [hoof-.003+.067*c,y-.005-rand()*.009,z+.058*s]],
          .00062,rand(),pale?5:2,3,()=>[id+3,id+3,0,1]);
      }
      for(let k=0;k<110;k++){
        const a=jitter()*1.34, len=rand()*.046+.019;
        const s=sin(a)*.045,c=cos(a)*.057;
        strand([[x+c*.78,.21,z+s*.82],[x+c+.008,.177,z+s],[x+c+.017,.181-len,z+s*1.1]],.0012,rand(),pale?3:2,4,()=>[id+2,id+3,.6,1]);
      }
    }
    for(let i=0;i<48;i++){
      const d=jitter()*.024;
      const v=.072+d*.54;
      const u=.097+d;
      strand([onFace(u,v,side*.104),onFace(u+.001,v+.001,side*.108),
        onFace(u+.006,v+.003,side*(.113+rand()*.005))],.00049,rand()*.53,4,3,()=>[3,3,0,1]);
    }
    for(let i=0;i<38;i++){
      const u=.47+.062*rand(), v=jitter()*.042;
      strand([onFace(u,v,side*.046),onFace(u+.016,v-.005,side*.073),
        onFace(u+.034,v-.017,side*(.078+rand()*.029))],.00024,rand(),4,3,()=>[3,3,0,1]);
    }
  }
  const geo=new T.BufferGeometry();
  for(const [name,arr,size] of [['position',pos,3],['normal',tangent,3],['joint',joint,4],['fiber',fiber,3],['shade',shade,1]]) {
    geo.setAttribute(name,new T.Float32BufferAttribute(arr,size));
  }
  geo.setIndex(tri);
  const hair=new T.Mesh(geo,material(hairShader,hairVertex,{side:T.DoubleSide}));
  hair.frustumCulled=false;
  scene.add(hair);
}
