import * as T from 'three';
import { sculpture, pose, rates } from './rig.js';
import { material, uniforms } from './materials.js';
import { groom } from './hair.js';
import { studio } from './studio.js';
import { details } from './details.js';
import { controls } from './controls.js';
import { smooth } from './anatomy.js';

const canvas=document.querySelector('#studio');
const status=document.querySelector('#status');
async function init(){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true});
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(20,1,.04,48);
  const horse=new T.Mesh(await sculpture(),material());
  scene.add(horse);
  details(scene);
  groom(scene);
  const shadow=studio(renderer,scene,camera);
  const state=controls(canvas,camera);
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    camera.aspect=w/h;
    renderer.setPixelRatio(Math.min(2,window.devicePixelRatio));
    renderer.setSize(w,h,false);
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize',resize);
  resize();

  const motion=[1,0,0,0],color=new T.Vector4();
  let t=0,last=performance.now(),phase=0;
  function animate(now){
    const dt=Math.max(.001,Math.min(.075,(now-last)*.001));
    last=now;
    if(state.playing) {
      t+=dt;
      let rate=0;
      for(let i=0;i<4;i++){
        motion[i]+=(Number(state.gait===i)-motion[i])*(1-Math.exp(-dt*6.8));
        if(motion[i]<1e-6)motion[i]=0;
        rate+=motion[i]*rates[i];
      }
      phase=(phase+dt*rate)%1;
    }
    uniforms.coat.value.lerp(color.set(0,0,0,0).setComponent(state.coat,1),1-Math.exp(-dt*11));
    uniforms.time.value=t;
    uniforms.blink.value=smooth(.993,1,Math.sin(t*1.714+.42*Math.cos(t*1.11)));
    pose(t,phase,motion);
    state.update(dt,motion[3],motion[2]);
    shadow();
    renderer.render(scene,camera);
  }
  status.hidden=true;
  renderer.setAnimationLoop(animate);
}
init().catch(err=>{console.error(err);status.textContent=err.message});
