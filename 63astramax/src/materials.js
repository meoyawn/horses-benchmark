import * as T from 'three';
import { bones } from './rig.js';

export const uniforms = {
  bones:{value:bones},
  coat:{value:new T.Vector4(1,0,0,0)},
  blink:{value:0}, time:{value:0}
};
export const skin = `
  uniform mat4 bones[28];
  uniform float time;
  attribute vec4 joint;
  attribute float shade;
  mat4 poseMatrix(){
    float f=joint.z;
    return (bones[int(joint.x)]*(1.-f)+bones[int(joint.y)]*f)*joint.w+bones[0]*(1.-joint.w);
  }`;
export const surface = `
  varying vec3 P, V, N;
  varying float occlusion;
  uniform vec4 coat;
  float sat(float x){return clamp(x,0.,1.);}
  float fade(float a,float b,float x){
    float p=sat((x-a)/(b-a));return p*p*(3.-2.*p);
  }
  float sq(float f){return f*f;}
  float lobe(vec3 n,vec3 h,float sharp){
    return pow(max(0.,dot(n,h)),sharp);
  }
`;
export const vertex = skin+`
  varying vec3 P, V, N;
  varying float occlusion;
  void main() {
    mat4 m=poseMatrix();
    vec4 pos=m*vec4(position,1.);
    P=position;
    V=pos.xyz;
    N=mat3(m)*normal;
    occlusion=shade;
    gl_Position=projectionMatrix*viewMatrix*pos;
  }
`;

// A periodic volume of scalar noise drives all coat detail and markings.
const voxels=new Uint8Array(64**3);
let seed=31279;
for(let i=0;i<voxels.length;i++) {
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  voxels[i]=seed>>>24;
}
const field=new T.Data3DTexture(voxels,64,64,64);
field.format=T.RedFormat;
field.minFilter=field.magFilter=T.LinearFilter;
field.wrapS=field.wrapT=field.wrapR=T.RepeatWrapping;
field.needsUpdate=true;
uniforms.field={value:field};

const body=surface+`
uniform highp sampler3D field;
uniform sampler2D heightMap;
// A small disc of rays accounts for the soft shadow cast by the head,
// lifted legs and strands of the mane onto neighbouring surfaces.
float shadowAt(vec3 p,vec3 n) {
  vec2 slope=vec2(.55,-.49);
  vec2 center=(p.xz+slope*p.y)/5.+.5;
  float sum=0.;
  float radius=.0074;
  vec2 ray=vec2(1.,0.);
  for (int i=0;i<16;i++){
    vec2 shift=ray*(float(i)+1.)*.0625*radius;
    float h=texture2D(heightMap,center+shift).g*2.5;
    float predicted=p.y+dot(n.xz,-shift*5.)/max(.48,n.y-dot(n.xz,slope));
    sum+=smoothstep(.018,.081,h-predicted);
    ray=mat2(-.73737,-.67549,.67549,-.73737)*ray;
  }
  return sum/16.;
}
float noiseAt(vec3 x) {return texture(field, x/64.).r-.5;}
float bell(vec2 x,vec2 spread) {vec2 d=x/spread;return exp(-dot(d,d));}
float highlight(vec3 n,vec3 e,vec3 light,float exp) {
  return lobe(n,normalize(e+normalize(light)),exp);
}
void main() {
  vec3 p=P;
  p.z=abs(P.z);
  vec3 n=normalize(N), eye=normalize(cameraPosition-V);
  vec2 head=p.xy-vec2(-1.078,1.884);
  float u=dot(head,vec2(-.545,-.83843)),v=dot(head,vec2(-.83843,.545));
  vec2 face=vec2(u,v);
  float isHead=fade(.99,1.17,-p.x);
  float neck=fade(-.38,-.88,p.x)*fade(1.13,1.52,p.y);
  float leg=fade(.95,.58,p.y);
  float muzzle=fade(.337,.477,u)*isHead;
  float orbit=bell(face-vec2(.1,.060),vec2(.064,.046))*fade(.074,.10,p.z);
  float ear=fade(1.972,2.053,p.y);
  float tip=fade(2.07,2.159,p.y);
  float gullet=bell(p.xy-vec2(-1.024,1.708),vec2(.075,.132));
  float back=fade(.295,.025,p.z)*fade(1.33,1.587,p.y);

  // The short brush follows the neck, face and the tendons. Sample it in
  // rest space so the hair pattern moves with the skin at every gait.
  float flow=.24+.37*sin(5.2*p.x-4.*p.y)+.17*sin(8.*p.y+p.x);
  flow=mix(flow,-.86,neck);
  flow=mix(flow,1.02,isHead);
  flow=mix(flow,1.48,leg);
  float c=cos(flow),s=sin(flow);
  vec3 grainCoord=vec3(c*p.x+s*p.y,-s*p.x+c*p.y,P.z);
  vec3 dir=vec3(c,s,0.);
  float flecks=noiseAt(295.*P);
  float hair=noiseAt(472.*P)+.75*noiseAt(476.*P+dir)+.45*noiseAt(476.*P+dir*2.);
  float mottling=noiseAt(5.*P)*.165+noiseAt(15.*P)*.099+noiseAt(47.*P)*.063;
  float fur=noiseAt(172.*P)+.48*hair+.19*noiseAt(grainCoord*vec3(19.,164.,182.));
  float noise=mottling+.047*fur;
  float whisker=fade(.37,.45,u)*isHead;
  
  float irregular=.013*noiseAt(34.*P)+.007*noiseAt(88.*P)+.005*fur+.002*hair;

  float fore=1.-step(0.,p.x);
  float points=fade(.88,.49,p.y+noise*.14-.066*fore+.047*(p.z-.18));
  float knees=fade(.88,.4,p.y+.065*noise);
  float deep=fade(.26,.64,back)+.5*fade(1.08,.82,p.y)+.465*neck+.24*ear;
  float rib=bell(p.xy-vec2(.026,1.222),vec2(.50,.28));
  float shoulder=bell(p.xy-vec2(-.57,1.27),vec2(.185,.24));
  float flank=bell(p.xy-vec2(.29,1.06),vec2(.134,.162));
  float croup=bell(p.xy-vec2(.657,1.279),vec2(.256,.288));
  float lift=sat(.49+rib*.35+shoulder*.28+croup*.25+flank*.31-.39*deep-.43*leg+noise);
  vec3 bay=mix(vec3(.050,.009,.005),vec3(.302,.064,.019),lift);
  bay=mix(bay,vec3(.017,.011,.010),points);
  vec3 chestnut=mix(vec3(.193,.044,.014),vec3(.59,.209,.061),lift);
  chestnut*=1.-.33*points;
  vec3 black=mix(vec3(.008,.007,.0065),vec3(.030,.024,.021),lift);
  vec3 dapple=vec3(.485,.457,.433);
  float grey=fade(.56,1.23,p.y+.15*noise);
  float pattern=noiseAt(P*18.+.4*noiseAt(44.*P))+.43*noiseAt(32.*P);
  dapple*=.34+grey*.62;
  dapple*=1.+(.49-.36*isHead)*fade(-.103,.39,pattern)-.19;
  dapple*=1.-.72*points;
  vec3 base=coat.x*bay+coat.y*chestnut+coat.z*black+coat.w*dapple;
  base*=1.+noise*1.25+.102*fur+.083*hair+.052*flecks;
  base*=1.-.27*gullet;
  base*=1.-.30*back;

  // Eyelids, muzzle and thin-skinned regions.
  float soft=bell(face-vec2(.359,-.003),vec2(.067,.041))*isHead;
  base+=vec3(.062,.025,.009)*soft*(coat.x+coat.y);
  base=mix(base,vec3(.04,.029,.026)*(1.+.42*fur),sat(orbit*1.27));
  float lid=bell(face-vec2(.102,.061),vec2(.038,.021));
  base=mix(base,vec3(.009,.006,.006),lid*.92);
  base=mix(base,vec3(.038,.03,.03)*(1.+.49*noise+.23*fur),muzzle);
  float nostril=bell(face-vec2(.451,.066),vec2(.028,.0165))*isHead;
  float depth=fade(.084,.056,p.z);
  float nose=sat(nostril*(.61+2.2*depth));
  float mouth=bell(vec2((u-.475),v+.009+.31*(u-.475)),vec2(.066,.003))*isHead;
  base*=1.-.92*mouth;
  float interior=ear*fade(-1.11,-1.056,p.x)*fade(.122,.091,p.z);
  base=mix(base,vec3(.012,.008,.007),sat(.63*ear+.45*tip+interior*.43));

  // Broken-edge star and stripe with fine interleaved hairs at the border.
  float offset=.006*sin(32.*u)+.005*sin(14.*u+3.)+.004*sin(77.*u+.9);
  float spread=.0115+.036*exp(-sq((u-.087)/.069))+.006*exp(-sq((u-.325)/.041));
  spread*=fade(.023,.078,u)*fade(.423,.333,u);
  float edge=abs(P.z+offset)-spread+irregular;
  float stripe=fade(.002,-.002,edge)*fade(.07,.101,v)*fade(.437,.396,u)*fade(.027,.051,u)*isHead;
  float sock=0.;
  float line=p.y+.021*sin(30.*p.x+65.*P.z)+.018*sin(19.*p.x-18.*P.z)+irregular*2.7;
  if(P.z<0. && p.x<0.) sock=fade(.193,.183,line);
  if(P.z>0. && p.x>0.) sock=fade(.325,.311,line);
  vec3 white=vec3(.734,.678,.582)*(1.+noise+.19*fur);
  base=mix(base,white,sat(stripe+sock));

  // Long rectangular softboxes, a cool skylight and a warm bounce off
  // the floor. Break the reflection up along the grain of the hair.
  n=normalize(n+vec3(fur,noiseAt(205.*P+23.),flecks)*(.019+.017*whisker));
  vec3 key=normalize(vec3(-.74,1.13,.57));
  vec3 fill=normalize(vec3(.86,.61,.38));
  vec3 rim=normalize(vec3(.41,.78,-.86));
  float up=n.y*.5+.5, sky=dot(n,key), f=1.-sat(dot(n,eye));
  float shadow=shadowAt(V,n);
  float ao=pow(max(occlusion,.065),1.98);
  float side=fade(.04,.18,p.z);
  float under=fade(1.24,.784,p.y);
  float inside=under*(1.-side)*.44;
  float mane=bell(vec2(p.x+.784,p.y-1.53+.66*(p.x+.54)),vec2(.273,.122))*fade(.08,.14,P.z);
  ao*=1.-.62*mane;
  ao*=1.-.51*inside;
  ao*=1.-.16*fade(.33,.1,p.y);
  float opposite=fade(.31,-.23,P.z);
  ao*=1.-opposite*.15*under;
  float d=.087+up*.154+1.06*pow(sat(.12+.88*sky),1.68)+.23*sat(dot(n,fill));
  vec3 col=base*vec3(1.,.959,.91)*d*(1.-shadow*.37);
  col+=base*vec3(1.,.79,.65)*.18*pow(1.-up,2.);
  float gloss=(1.-.66*muzzle)*(1.-.52*points)*(1.-.28*neck)*(1.-.63*ear);
  gloss*=1.-.72*sat(sock+stripe+coat.w);
  gloss*=(1.-shadow*.39)*(1.-opposite*.24);
  gloss*=max(.15,1.+.38*fur+.12*hair+.072*flecks);
  vec3 reflected=reflect(-eye,n);
  float window=exp(-sq((reflected.y-.71)*6.8))*fade(.12,-.60,reflected.x);
  float softbox=pow(sat(dot(normalize(vec2(reflected.x*.3,1.)),vec2(0.,1.))),10.);
  float silk=exp(-sq((reflected.y-.774)*4.6))*(.36+.64*softbox)*fade(-.05,.31,n.y);
  float spec=.076*highlight(n,eye,key,18.)+.143*highlight(n,eye,key,62.)+.071*silk;
  spec+=.035*window+.19*highlight(n,eye,fill,52.);
  col+=vec3(1.,.949,.923)*spec*gloss;
  col+=vec3(.16,.18,.208)*pow(up,6.)*gloss*.415;
  col+=vec3(.89,.926,1.)*pow(f,3.8)*(.063+.53*sat(dot(n,rim)))*(.71+.16*fur);
  col+=vec3(1.,.936,.83)*highlight(n,eye,rim,29.)*.305*gloss;
  col*=ao*(1.-nose*.986)*(1.-.53*mouth);
  col=max(vec3(.0016),col);
  col=col/(.95+col*.54);
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}
`;
export function material(fragmentShader=body,vertexShader=vertex,options={}) {
  return new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,...options});
}
