// Original implicit sculpture. Each section specifies both silhouettes and
// the width of the corresponding cross-section, all in metres.
import { writeFileSync } from 'node:fs';
import { onFace, poll, face, profile, clamp, smooth } from './anatomy.js';

const h = .005;
const x0 = -1.60, y0 = -.04, nx = 543, ny = 456, nz = 86;
const plane = nx*ny;
const field = new Float32Array(plane*nz).fill(.25);
const index = (i,j,k) => i + j*nx + Math.abs(k)*plane;
const {min,max,sqrt,cos,sin,abs} = Math;

// Store one side. Combine signed distance fields with a soft transition.
// A negative blend distance carves away volume.
function stamp(bounds, blend, sample) {
  const carve = blend < 0, k = abs(blend);
  const lo = [], hi = [];
  for(let n=0;n<3;n++) {
    const o = [x0,y0,0][n], size = [nx,ny,nz][n];
    lo.push(max(0, Math.floor((bounds[2*n]-k-.014-o)/h)));
    hi.push(min(size-1, Math.ceil((bounds[2*n+1]+k+.014-o)/h)));
  }
  for(let c=lo[2]; c<=hi[2]; c++) {
    for(let b=lo[1]; b<=hi[1]; b++) {
      let m = index(lo[0],b,c);
      const y = y0+b*h, z=c*h;
      for(let a=lo[0]; a<=hi[0]; a++,m++) {
        const d=sample(x0+a*h,y,z);
        const old = carve ? -field[m] : field[m];
        const w = max(0,k-abs(old-d));
        const val=min(old,d)-w*w/(4*k);
        field[m]=carve ? -val : val;
      }
    }
  }
}

function oval(x,y,z,rx,ry,rz,angle,k,lean=0) {
  const c=cos(angle), s=sin(angle), scale=min(rx,ry,rz);
  const dx=abs(rx*c)+abs(ry*s), dy=abs(rx*s)+abs(ry*c);
  const dz=rz+abs(lean*rx);
  stamp([x-dx,x+dx,y-dy,y+dy,z-dz,z+dz], k, (X,Y,Z)=>{
    const u=(X-x)*c+(Y-y)*s, v=(Y-y)*c-(X-x)*s;
    const w=Z-z-lean*u;
    const U=u/rx,V=v/ry,W=w/rz;
    const n=U*U+V*V+W*W;
    // Use a near-surface distance along the gradient for long muscles.
    const grad=sqrt((U/rx)**2+(V/ry)**2+(W/rz)**2);
    return (n-1)/max(grad*1.95, .6/scale);
  });
}

// Sections are [distance, lower contour, upper contour, lateral centre,
// half-width, optional width bias and lateral tilt]. The axis can be oblique.
function loft(rows, k, origin=[0,0], axis=[0,1], normal=[1,0]) {
  const start=rows[0][0], end=rows.at(-1)[0], samples= Math.ceil((end-start)/.001);
  const data = Array.from({length:samples+1},(_,i)=>profile(rows,start+(end-start)*i/samples));
  let xl=10,xh=-10,yl=10,yh=-10,zl=10,zh=-10;
  for (const [t,a,b,z,w,bias=0,tilt=0] of rows) {
    for (const v of [a,b]) {
      const x=origin[0]+axis[0]*t+normal[0]*v;
      const y=origin[1]+axis[1]*t+normal[1]*v;
      xl=min(xl,x); xh=max(xh,x); yl=min(yl,y); yh=max(yh,y);
    }
    const span = w*(1+abs(bias))+abs(tilt);
    zl=min(zl,z-span); zh=max(zh,z+span);
  }
  stamp([xl,xh,yl,yh,zl,zh],k,(X,Y,Z)=>{
    const x=X-origin[0],y=Y-origin[1];
    const t=x*axis[0]+y*axis[1], v=x*normal[0]+y*normal[1];
    const f=clamp((t-start)/(end-start))*samples;
    const i=min(samples-1,f|0), a=data[i], b=data[i+1], l=f-i;
    const low=a[0]+l*(b[0]-a[0]), high=a[1]+l*(b[1]-a[1]);
    const r=(high-low)*.5, p=(v-(low+r))/r;
    let z=a[2]+l*(b[2]-a[2]), w=a[3]+l*(b[3]-a[3]);
    if(a.length>4) {
      const e=clamp(p,-.95,.95);
      w*=1+e*(a[4]+l*(b[4]-a[4]));
      z+=e*(a[5]+l*(b[5]-a[5]));
    }
    const q=(Z-z)/w;
    const d=(sqrt(p*p+q*q)-1)*min(w,r);
    return max(d,start-t,t-end);
  });
}

// Rib cage, withers, loins and croup
loft([
  [-.824,1.175,1.21,0,.022,0,0],
  [-.798,1.087,1.305,0,.127,0,0],
  [-.751,1.000,1.407,0,.195,.02,0],
  [-.668,.903,1.518,0,.231,.05,0],
  [-.565,.847,1.609,0,.266,.035,0],
  [-.468,.834,1.648,0,.278,-.055,0],
  [-.365,.824,1.627,0,.292,-.125,0],
  [-.230,.811,1.566,0,.312,-.060,0],
  [-.075,.808,1.536,0,.327,-.02,0],
  [ .09,.831,1.531,0,.327,.055,0],
  [ .275,.893,1.555,0,.296,.10,0],
  [ .422,.966,1.582,0,.276,.14,0],
  [ .537,.998,1.602,0,.292,.11,0],
  [ .65,1.037,1.593,0,.278,.06,0],
  [ .766,1.131,1.552,0,.227,.03,0],
  [ .86,1.230,1.481,0,.16,.02,0],
  [ .904,1.353,1.402,0,.046,0,0],
],.024,[0,0],[1,0],[0,1]);

// The neck sections follow a diagonal line up from the shoulder.
// The narrow crest and wider underside give a wedge-shaped cross-section.
const diag=Math.SQRT1_2;
loft([
  [-.25,-.159,.11,0,.15,-.15,0],
  [-.10,-.247,.187,0,.221,-.10,0],
  [ .02,-.260,.253,0,.231,-.15,0],
  [ .16,-.243,.265,0,.205,-.21,0],
  [ .32,-.207,.254,0,.180,-.19,0],
  [ .45,-.171,.247,0,.159,-.16,0],
  [ .565,-.148,.231,0,.135,-.12,0],
  [ .67,-.138,.186,0,.114,-.15,0],
  [ .748,-.121,.122,0,.097,-.07,0],
  [ .797,-.045,.038,0,.042,0,0],
],.112,[-.57,1.34],[-diag,diag],[diag,diag]);

// Rump and hind leg. The hock and fetlock taper into two distinct tendons.
loft([
  [.062,.649,.713,.18,.034,0,0],
  [.094,.632,.731,.18,.054,0,0],
  [.125,.661,.744,.18,.042,0,0],
  [.163,.674,.78,.18,.046,.09,0],
  [.193,.679,.80,.18,.051,.035,0],
  [.225,.690,.783,.18,.044,-.1,0],
  [.292,.699,.781,.18,.035,-.15,0],
  [.417,.712,.802,.18,.037,-.18,0],
  [.473,.709,.814,.18,.046,-.2,0],
  [.521,.702,.84,.18,.059,-.11,0],
  [.57,.669,.863,.18,.062,-.06,0],
  [.60,.632,.855,.18,.058,-.1,0],
  [.661,.567,.824,.179,.067,-.12,.002],
  [.721,.481,.790,.177,.088,-.13,.004],
  [.822,.355,.753,.174,.118,-.09,.009],
  [.911,.308,.783,.168,.135,-.06,.01],
  [1.01,.336,.861,.158,.147,-.02,.007],
  [1.12,.37,.911,.154,.161,.018,0],
  [1.24,.381,.937,.149,.174,.02,0],
  [1.352,.399,.914,.136,.178,0,0],
  [1.435,.429,.868,.127,.164,0,0],
  [1.52,.47,.797,.106,.133,0,0],
  [1.555,.543,.704,.062,.083,0,0],
  [1.566,.586,.635,.052,.025,0,0],
],.065);

loft([
  [.065,-.671,-.588,.158,.038,0,0],
  [.101,-.677,-.573,.158,.054,0,0],
  [.134,-.649,-.56,.158,.044,0,0],
  [.164,-.644,-.541,.158,.047,.05,0],
  [.192,-.642,-.518,.158,.053,.08,0],
  [.226,-.633,-.532,.158,.045,-.06,0],
  [.29,-.627,-.546,.158,.035,-.19,0],
  [.412,-.632,-.551,.157,.037,-.2,0],
  [.482,-.64,-.546,.157,.042,-.13,0],
  [.526,-.655,-.537,.157,.055,-.05,0],
  [.564,-.655,-.514,.157,.058,-.07,0],
  [.604,-.64,-.522,.157,.05,-.13,0],
  [.66,-.638,-.516,.157,.055,-.18,0],
  [.755,-.647,-.473,.16,.08,-.09,0],
  [.841,-.66,-.426,.162,.094,-.01,0],
  [.91,-.684,-.371,.16,.103,.015,0],
  [.978,-.75,-.379,.15,.111,.045,0],
  [1.065,-.809,-.376,.134,.125,.11,.015],
  [1.168,-.831,-.396,.123,.14,.12,.021],
  [1.28,-.812,-.4,.109,.138,.07,.017],
  [1.405,-.738,-.428,.107,.116,0,.01],
  [1.51,-.639,-.453,.098,.065,0,0],
  [1.54,-.54,-.49,.093,.017,0,0]
],.062);

// Sculpt the large muscle groups into the base volume. The last parameter
// follows the convex hull laterally along the long axis of each muscle.
const volumes = [
  // shoulder blade, deltoid, triceps, pectoral
  [-.561,1.328,.217,.279,.124,.063, .98,.069,-.195],
  [-.659,1.204,.222,.145,.081,.055, .38,.048,.12],
  [-.539,1.115,.239,.186,.114,.066,1.15,.049,.112],
  [-.692,1.071,.175,.146,.069,.069,-.99,.052,.02],
  [-.745,1.122,.087,.137,.084,.085,1.25,.063,0],
  [-.448,1.404,.209,.191,.071,.044,1.155,.069,-.29],
  // crest, brachiocephalicus and jugular furrow
  [-.785,1.59,.134,.316,.125,.048,-.89,.051,.176],
  [-.904,1.606,.124,.255,.045,.032,-1.03,.036,.145],
  [-.74,1.412,.18,.248,.064,.043,-1.12,.046,.136],
  [-.843,1.46,.118,.185,.045,.038,-1.067,.04,.131],
  // gluteal and biceps femoris, stifle and gaskin
  [ .616,1.405,.243,.20,.129,.072,-.28,.070,.005],
  [ .482,1.159,.259,.234,.118,.074,1.288,.057,.036],
  [ .707,1.205,.271,.245,.125,.067,1.215,.055,.018],
  [ .816,1.192,.229,.235,.079,.065,1.29,.047,.091],
  [ .419,.955,.251,.117,.081,.043,.742,.056,.06],
  [ .543,.85,.251,.206,.078,.045,-.771,.04,-.125],
  [ .641,.785,.23,.166,.064,.046,-1.06,.042,-.121],
  [ .817,.622,.186,.081,.017,.024,2.1,.023],
  // cannon, tendons and carpal bones
  [-.591,.802,.213,.157,.054,.044,1.347,.029,.168],
  [-.514,.804,.214,.172,.037,.036,1.03,.032,.144],
  [-.609,.373,.172,.144,.024,.021,1.606,.013],
  [-.563,.373,.173,.155,.018,.014,1.615,.011],
  [-.604,.553,.2,.043,.027,.02, .32,.011],
  [-.568,.535,.195,.033,.019,.016, .16,.015],
  [ .731,.36,.196,.134,.021,.022,1.455,.011],
  [ .774,.36,.195,.145,.015,.013,1.468,.01],
  [ .768,.531,.226,.044,.031,.024,1.57,.013],
  [ .807,.57,.218,.048,.019,.021,.96,.012],
  // belly, flank
  [ .059,.973,.235,.272,.048,.035,.231,.057,-.055],
  [ .33,1.315,.331,.143,.05,.020,.52,-.011,-.03]
];
for (const v of volumes) oval(...v);

// Skull, nasal bridge, lips and chin, in head coordinates
loft([
  [-.116,-.042,.019,0,.026,0,0],
  [-.097,-.094,.071,0,.067,0,0],
  [-.05,-.135,.099,0,.092,-.016,0],
  [ .023,-.159,.121,0,.105,.055,0],
  [ .084,-.157,.127,0,.108,.068,0],
  [ .135,-.151,.122,0,.106,.017,0],
  [ .182,-.128,.112,0,.095,-.035,0],
  [ .232,-.092,.105,0,.079,.04,0],
  [ .311,-.068,.098,0,.071,.117,0],
  [ .397,-.054,.098,0,.065,.142,0],
  [ .435,-.059,.104,0,.077,.097,0],
  [ .467,-.073,.107,0,.082,.021,0],
  [ .504,-.068,.096,0,.078,.052,0],
  [ .527,-.045,.085,0,.065,.056,0],
  [ .545,.006,.071,0,.043,0,0],
  [ .552,.034,.047,0,.016,0,0],
],.038,poll,face,[face[1],-face[0]]);
function head(u,v,z,ru,rv,rz,rot,k,lean=0) {
  oval(...onFace(u,v,z),ru,rv,rz,Math.atan2(face[1],face[0])-rot,k,lean);
}
head(.081,-.061,.075,.132,.108,.053,.11,.021);
head(.111,-.048,.101,.098,.072,.028,.306,.026,-.048);
head(.201,.025,.083,.086,.016,.018,-.276,.014,-.161);
head(.329,.067,.052,.12,.021,.013,-.012,.013,-.07);
head(.35,-.037,.039,.131,.021,.018,.104,.019,-.053);
head(.387,-.053,.052,.056,.021,.017,-.057,-.009);
// Eye socket, bony orbital rim, upper and lower lids
head(.041,.045,.119,.041,.039,.021,-.2,-.013);
head(.102,.061,.079,.059,.044,.020,.052,.017);
head(.103,.081,.079,.05,.021,.016,-.025,.016);
head(.103,.061,.104,.032,.019,.019,.095,-.007);
head(.108,.039,.099,.034,.01,.009,-.18,.007);
// Nostril wings, curved mouth crease
head(.451,.061,.059,.044,.037,.025,.228,.013);
head(.449,.066,.081,.033,.021,.024,.386,-.009);
head(.458,.076,.067,.023,.021,.022,.166,-.007);
head(.495,-.035,.012,.043,.032,.057,-.234,.017);
head(.467,-.007,.072,.062,.005,.014,-.276,-.004,.012);
head(.524,-.020,.035,.039,.005,.041,-.345,-.006,-.9);
head(.539,-.024,0,.028,.004,.043,-.27,-.003);

// Pinnae with a fluted interior and rolled outer edge
loft([
  [1.924,-1.082,-1.022,.058,.032],
  [1.978,-1.096,-1.012,.063,.034],
  [2.023,-1.096,-1.019,.073,.035],
  [2.066,-1.100,-1.033,.083,.039],
  [2.110,-1.112,-1.053,.090,.032],
  [2.134,-1.12,-1.082,.094,.021],
  [2.159,-1.122,-1.116,.094,.003]
],.018);
loft([
  [2.012,-1.099,-1.085,.087,.004],
  [2.045,-1.121,-1.05,.094,.021],
  [2.079,-1.127,-1.056,.102,.026],
  [2.102,-1.135,-1.075,.106,.022],
  [2.149,-1.133,-1.115,.096,.003]
],-.008);

console.time('surface');
// Surface nets. A vertex at the mean of the edge crossings in each active
// cell keeps topology shared across the shoulder, throat and upper legs.
const xyz = [], faces = [], mask = new Int32Array(2*plane);
const values = new Float32Array(8);
const edges=[];
for(let i=0;i<8;i++) for(const bit of [1,2,4]) if(!(i&bit)) edges.push([i,i+bit,bit]);
function quad(v,u,w,flip) {
  const a=mask[v], b=mask[v-u], c=mask[v-w-u], d=mask[v-w];
  if(flip) faces.push(a,c,b,a,d,c);
  else faces.push(a,b,c,a,c,d);
}
for (let k=1-nz;k<nz-1;k++) {
  const m=(k&1)*plane, dz=m ? plane:-plane;
  const fz=(Math.abs(k+1)-Math.abs(k))*plane;
  for(let j=0;j<ny-1;j++) for(let i=0;i<nx-1;i++) {
    const n=index(i,j,k);
    const negative=field[n]<0;
    if((field[n+1]<0)===negative && (field[n+nx]<0)===negative &&
      (field[n+nx+1]<0)===negative && (field[n+fz]<0)===negative &&
      (field[n+fz+1]<0)===negative && (field[n+fz+nx]<0)===negative &&
      (field[n+fz+nx+1]<0)===negative) continue;
    for(let b=0;b<8;b++) values[b]=field[n+(b&1)+((b&2)?nx:0)+((b&4)?fz:0)];
    let x=0,y=0,z=0,count=0;
    for (const [a,b,bit] of edges) {
      if ((values[a]<0)===(values[b]<0)) continue;
      const t=values[a]/(values[a]-values[b]);
      x+=(a&1) + (bit===1?t:0);
      y+=((a>>1)&1) + (bit===2?t:0);
      z+=((a>>2)&1) + (bit===4?t:0);
      count++;
    }
    const v=m+i+j*nx;
    mask[v]=xyz.length/3;
    xyz.push(x0+h*(i+x/count),y0+h*(j+y/count),h*(k+z/count));
    if((values[1]<0)!==negative) quad(v,nx,dz,!negative);
    if((values[2]<0)!==negative) quad(v,dz,1,!negative);
    if((values[4]<0)!==negative) quad(v,1,nx,!negative);
  }
}
console.timeEnd('surface');

const count=xyz.length/3;
const p=new Float32Array(xyz), tri=new Uint32Array(faces);
const sum=new Float32Array(p.length), degree=new Uint8Array(count);
// A few tangential relaxation passes remove the grid imprint.
for(let pass=0; pass<23;pass++) {
  sum.fill(0); degree.fill(0);
  for(let i=0;i<tri.length;i+=3) {
    for(let j=0;j<3;j++) {
      const a=tri[i+j], b=tri[i+(j+1)%3];
      degree[a]++;
      for(let d=0;d<3;d++) sum[3*a+d]+=p[3*b+d];
    }
  }
  for(let i=0;i<p.length;i++) {
    const vertex=i-i%3;
    const strength=pass<6 ? (p[vertex]<-1.06 ? .39 : .61) :
      .58*smooth(-1.06,-.83,p[vertex])*smooth(.72,1.01,p[vertex+1]);
    p[i]+=strength*(sum[i]/degree[i/3|0]-p[i]);
  }
}
// The final relief pass follows the long axes of the superficial muscles.
// A signed height (mm) makes a raised band or the groove between two bands.
const baseSurface=p.slice();
const relief=[
  // neck and shoulder
  [-.830,1.55,-1.01,.248,.041, 9.5],
  [-.858,1.50,-1.076,.19,.018,-5.7],
  [-.803,1.665,-.83,.201,.066,10.0],
  [-.745,1.641,-.95,.175,.038,-5.5],
  [-.748,1.402,-1.23,.16,.031, 7.3],
  [-.671,1.376,-1.127,.13,.021,-4.7],
  [-.594,1.297,1.061,.217,.078,16.3],
  [-.539,1.281,1.04,.165,.027,-6.8],
  [-.641,1.173,.484,.118,.049,12.0],
  [-.575,1.107,-.846,.104,.022,-7.2],
  [-.495,1.132,1.273,.139,.064,14.4],
  [-.407,1.207,1.302,.152,.04,-6.9],
  [-.345,1.344,.793,.11,.056, 6.2],
  [-.552,.827,1.062,.172,.037,5.6],
  [-.558,.777,1.211,.117,.013,-4.4],
  [-.583,.794,1.274,.133,.037,6.1],
  // rib cage, girth, external oblique and flank
  [-.335,1.128,1.393,.157,.052,-4.2],
  [-.128,1.405,-.064,.275,.076, 5.2],
  [ .022,.972,.226,.253,.039,3.8],
  [ .087,1.015,.198,.155,.018,-1.7],
  [ .301,1.247,1.119,.116,.075,-8.1],
  [ .299,1.05,.952,.13,.049,8.0],
  [ .398,1.372,.906,.084,.047,10.6],
  // gluteals, thigh, stifle and long tendons of the gaskin
  [ .641,1.435,-.309,.199,.086,12.4],
  [ .638,1.341,-.222,.159,.051,-4.],
  [ .500,1.161,1.155,.187,.085,11.3],
  [ .587,1.180,1.231,.152,.048,-8.2],
  [ .708,1.201,1.125,.225,.086,14.6],
  [ .792,1.208,1.23,.202,.031,-8.7],
  [ .836,1.236,1.238,.163,.041,6.6],
  [ .451,.964,.695,.088,.047,6.6],
  [ .548,.845,-.795,.137,.047,8.4],
  [ .623,.836,-.923,.156,.023,-5.7],
  [ .659,.822,-1.121,.14,.037,5.9],
  // cheek, jaw and mandibular border
  [-1.064,1.765,-.562,.091,.052,6.3],
  [-1.144,1.728,-.927,.091,.012,-3.3],
  [-1.184,1.731,-.966,.085,.01,2.4]
];
for(const [x,y,a,l,w,height] of relief) {
  const ca=cos(a),sa=sin(a),range=2.7*max(l,w);
  for(let i=0;i<p.length;i+=3) {
    const dx=p[i]-x,dy=p[i+1]-y;
    if(abs(dx)>range || abs(dy)>range)continue;
    const r=((dx*ca+dy*sa)/l)**2+((dy*ca-dx*sa)/w)**2;
    if(r>8)continue;
    const z=p[i+2];
    const gate=x<-.7?.131:.261;
    const mask=smooth(.04,gate,abs(z));
    p[i+2]+=Math.sign(z)*mask*Math.exp(-r)*height*.001;
  }
}
sum.fill(0);
for(let i=0;i<tri.length;i+=3) {
  const a=tri[i]*3,b=tri[i+1]*3,c=tri[i+2]*3;
  const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2];
  const u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2];
  for(const n of [a,b,c]) {
    sum[n]+=y*w-z*v;
    sum[n+1]+=z*u-x*w;
    sum[n+2]+=x*v-y*u;
  }
}
const verts=new Int16Array(count*4);
for(let i=0;i<count;i++) {
  const a=3*i;
  const x=p[a], y=p[a+1], z=p[a+2];
  const length=Math.hypot(sum[a],sum[a+1],sum[a+2]);
  if(!length || !Number.isFinite(length)) throw new Error('Bad surface vertex at '+[x,y,z]);
  const dx=sum[a]/length,dy=sum[a+1]/length,dz=sum[a+2]/length;
  // Sample the hemisphere around each point for soft local occlusion.
  let occlusion=0;
  for(let r=1;r<=36;r++) {
    const az=r*2.399963, sy=(r-.5)/18-1, radius=sqrt(1-sy*sy);
    const sx=cos(az)*radius, sz=sin(az)*radius, dot=dx*sx+dy*sy+dz*sz;
    if(dot<.02) continue;
    for(let dist=.014;dist<=.45;dist*=1.53) {
      const u=Math.round((x-x0+sx*dist)/h),v=Math.round((y-y0+sy*dist)/h),w=Math.round((baseSurface[a+2]+sz*dist)/h);
      if(u<0 || u>=nx || v<0 || v>=ny || abs(w)>=nz) break;
      if(field[index(u,v,w)]<-.002) {
        occlusion+=dot/(1+dist*5.5);
        break;
      }
    }
  }
  verts.set([Math.round(x*12500),Math.round(y*12500),Math.round(z*12500),Math.round(32767*clamp(1-occlusion/9))],4*i);
}
const header=new Uint32Array([count,tri.length]);
writeFileSync('horse.bin',Buffer.concat([header,verts,tri].map(arr=>Buffer.from(arr.buffer))));
console.log(count,'vertices,',tri.length/3,'triangles');
