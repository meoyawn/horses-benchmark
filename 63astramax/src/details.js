import * as T from 'three';
import { onFace, track, limbs, profile } from './anatomy.js';
import { legId } from './rig.js';
import { material, vertex, surface } from './materials.js';

// Parametric surface with a single rigid attachment, in the bind pose.
function patch(m,n,at,id,shader,vs=vertex) {
  const pos=[],uv=[],bone=[],idx=[];
  for(let j=0;j<=n;j++) for(let i=0;i<=m;i++){
    const u=i/m,v=j/n;
    pos.push(...at(u,v)); uv.push(u,v); bone.push(id,id,0,1);
    const a=pos.length/3-1;
    if(i&&j)idx.push(a-m-2,a-1,a,a-m-2,a,a-m-1);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setAttribute('joint',new T.Float32BufferAttribute(bone,4));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // Duplicate the texture seam, but preserve a continuous shading normal.
  if(id!==3) {
    const normal=geo.attributes.normal;
    for(let i=0;i<=n;i++) {
      const a=i*(m+1);
      const sum=new T.Vector3().fromBufferAttribute(normal,a).add(new T.Vector3().fromBufferAttribute(normal,a+m)).normalize();
      normal.setXYZ(a,...sum);
      normal.setXYZ(a+m,...sum);
    }
  }
  const mesh=new T.Mesh(geo,material(shader,vs.replace('void main()', 'varying vec2 coord;void main()').replace('P=position;', 'P=position;coord=uv;'),{side:T.DoubleSide}));
  mesh.frustumCulled=false;
  return mesh;
}

const hoofShader=surface+`
  varying vec2 coord;
  float hash(float x){return fract(sin(x*71.135)*913.3451);}
  void main(){
    vec3 n=normalize(N);
    vec3 e=normalize(cameraPosition-V);
    float t=coord.y;
    float stripe=hash(floor(coord.x*143.+sin(t*3.)*.25));
    float light=dot(n,normalize(vec3(-.6,.9,.45)));
    float shine=lobe(n,normalize(e+normalize(vec3(-.6,.9,.45))),16.);
    float pale=float((P.x>0.&&P.z>0.) || (P.x<0.&&P.z<0.));
    vec3 color=mix(vec3(.041,.032,.026),vec3(.166,.106,.064),pale);
    color*=.80+.19*stripe+.17*hash(floor(coord.x*41.))+.047*sin(t*135.+sin(coord.x*32.));
    color*=.36+.2*n.y+.6*sat(light)+.22*abs(n.z);
    color+=shine*.093;
    color*=.45+.55*fade(.011,.38,t);
    color*=1.-.48*fade(.67,.78,t);
    color+=vec3(.028,.023,.019)*exp(-sq((t-.805)*35.));
    gl_FragColor=vec4(color,1.);
    #include <colorspace_fragment>
  }`;

// Cross-sections run from the inward-curved sole to the coronet.
const hoof=[
  [0,.001,.012,.001,.001],
  [.09,.004,-.026,.082,.062],
  [.16,.001,-.029,.089,.068],
  [.23,.003,-.029,.09,.069],
  [.32,.014,-.026,.087,.0675],
  [.715,.075,-.001,.065,.057],
  [.778,.08,.001,.063,.056],
  [.824,.086,.002,.064,.057],
  [.86,.09,.002,.062,.054],
  [.96,.10,.003,.048,.045],
  [1,.098,.0,.001,.001]
];

const eyeShader=surface+`
  varying vec2 coord;
  uniform float blink;
  void main(){
    vec3 e=normalize(cameraPosition-V);
    vec3 n=normalize(N)*sign(P.z);
    vec2 p=coord*2.-1.;
    p.y*=sqrt(max(0.,1.-p.x*p.x));
    float angle=atan(p.y,p.x);
    float pupil=1.-fade(.28,.37,length(vec2(p.x*.61,p.y-.16*p.x)));
    float iris=1.-fade(.58,.8,length(p*vec2(1.09,.77)));
    vec3 c=mix(vec3(.006,.003,.002),vec3(.093,.029,.009),iris*(1.-pupil)*(.72+.21*sin(angle*48.)));
    float fres=pow(1.-sat(dot(e,n)),3.);
    vec3 r=reflect(-e,n);
    c+=vec3(.025,.034,.051)*fade(.38,.57,r.y)*fade(-.02,.33,p.y);
    c+=vec3(.30,.34,.41)*fres;
    float gleam=lobe(n,normalize(e+normalize(vec3(-.73,.9,sign(P.z)*.36))),380.);
    c+=vec3(.99,1.,1.)*(gleam*1.82+.98*exp(-sq((p.x-.34)*11.)-sq((p.y-.36)*8.)));
    float lid=max(fade(.78,.89,length(vec2(p.x,p.y))),fade(.67,.75,p.y+blink*1.62));
    c=mix(c,vec3(.016,.01,.009)*(.8+.24*n.y),lid);
    c*=1.-.77*fade(.71,1.,length(p));
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
  }`;

export function details(scene){
  for(const side of [1,-1]){
    for (const rear of [0,1]) {
      const anchor=limbs[rear][4][0];
      scene.add(patch(68,36,(u,v)=>{
        const [h,x,r,w]=profile(hoof,v);
        const angle=u*2*Math.PI;
        const c=Math.cos(angle), s=Math.sin(angle);
        return [anchor+x+r*c, h-h*.17*c, side*track[rear]+w*s*(1-.055*c)];
      },legId(rear,side)+3,hoofShader));
    }
    scene.add(patch(44,23,(t,s)=>{
      const x=2*t-1,y=(2*s-1)*Math.sqrt(1-x*x);
      const a=x*.030,b=y*.0162;
      return onFace(.102+.86*a-.51*b,.061+.51*a+.86*b,side*(.1145-.012*x*x-.013*y*y-.0055*x-.0045*y));
    },3,eyeShader));
  }
}
