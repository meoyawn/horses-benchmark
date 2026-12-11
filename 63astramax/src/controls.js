import * as T from 'three';
import { clamp } from './anatomy.js';

const $=q=>document.querySelector(q);
const icons={
  play:'M5 3.8q0-2 1.8-1l10.1 6.1q1.7 1.1 0 2.2L6.8 17.2q-1.8 1-1.8-1Z',
  pause:$('#playback path').getAttribute('d'),
  enter:$('#expand path').getAttribute('d'),
  exit:'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5'
};
function label(id,text,icon) {
  $(id).setAttribute('aria-label',text);
  $(id).dataset.tip=text;
  $(id+' path').setAttribute('d',icons[icon]);
}
function select(group,handler) {
  const buttons=[...document.querySelectorAll(group+' button')];
  buttons.forEach((button,i)=>button.onclick=()=>{
    buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
    handler(i);
  });
}

export function controls(canvas,camera) {
  const state={playing:!matchMedia('(prefers-reduced-motion: reduce)').matches,gait:0,coat:0};
  const home={az:-.312,el:.072,zoom:1};
  const view={...home}, goal={...home};
  const offset=new T.Vector3(), focus=new T.Vector3(), center=new T.Vector3();
  const pointers=new Map();
  let spin=false, height=3, adjust=0;
  function auto(on) {
    spin=on;
    $('#spin').setAttribute('aria-pressed',String(on));
  }
  function playback(on) {
    state.playing=on;
    label('#playback',on?'Pause':'Play',on?'pause':'play');
  }
  playback(state.playing);
  select('.coats',i=>state.coat=i);
  select('.gaits',i=>{
    state.gait=i;
    playback(true);
  });

  // Convert a screen-space pan into the camera plane at the orbit centre.
  function pan(dx,dy,scale=height/goal.zoom){
    const units=scale/canvas.clientHeight;
    offset.add(new T.Vector3(dx*units,-dy*units,0).applyQuaternion(camera.quaternion));
    offset.y=clamp(offset.y,-1.02,1.14);
    offset.clampLength(0,1.63);
  }
  function zoom(next,x=0,y=0) {
    const z=clamp(next,.65,4.5);
    pan(x,y,height*(1/goal.zoom-1/z));
    goal.zoom=z;
    offset.clampLength(0,1.72*clamp((z-1)*1.8));
    $('#scale').textContent=Math.round(z*100)+'%';
  }
  function reset(){
    auto(false);
    goal.az=home.az+2*Math.PI*Math.round((view.az-home.az)/(2*Math.PI));
    goal.el=home.el;
    zoom(1);
  }
  $('#spin').onclick=()=>auto(!spin);
  $('#playback').onclick=()=>playback(!state.playing);
  $('#in').onclick=()=>zoom(goal.zoom*1.2);
  $('#out').onclick=()=>zoom(goal.zoom/1.2);
  $('#scale').onclick=()=>zoom(1);
  $('#reset').onclick=reset;
  const full=()=>Boolean(document.fullscreenElement||document.body.classList.contains('immersive'));
  function screenIcon(){
    label('#expand',full()?'Exit full screen':'Full screen',full()?'exit':'enter');
  }
  $('#expand').onclick=async()=>{
    if(document.fullscreenElement) await document.exitFullscreen();
    else if(full())document.body.classList.remove('immersive');
    else {
      try { await document.documentElement.requestFullscreen(); }
      catch { document.body.classList.add('immersive'); }
    }
    screenIcon();
  };
  document.addEventListener('fullscreenchange',screenIcon);
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  canvas.addEventListener('pointerdown',e=>{
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,e);
    auto(false);
  });
  const distance=(a,b)=>Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  canvas.addEventListener('pointermove',e=>{
    const prev=pointers.get(e.pointerId);
    if(!prev)return;
    const dx=e.clientX-prev.clientX, dy=e.clientY-prev.clientY;
    if(pointers.size===2) {
      const other=[...pointers.values()].find(p=>p.pointerId!==e.pointerId);
      const x=(e.clientX+other.clientX-canvas.clientWidth)*.5;
      const y=(e.clientY+other.clientY-canvas.clientHeight)*.5;
      zoom(goal.zoom*distance(other,e)/Math.max(1,distance(other,prev)),x,y);
      pan(-dx*.5,-dy*.5);
    } else if(e.shiftKey||e.buttons===2) pan(-dx,-dy);
    else {
      goal.az-=dx*5.25/Math.min(canvas.clientHeight,canvas.clientWidth);
      goal.el=clamp(goal.el+dy*3.94/canvas.clientHeight,-.085,1.47);
    }
    pointers.set(e.pointerId,e);
  });
  canvas.addEventListener('lostpointercapture',e=>pointers.delete(e.pointerId));
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();
    zoom(goal.zoom*Math.exp(-clamp(e.deltaY,-190,190)*(e.ctrlKey?.009:.0018)),e.clientX-canvas.clientWidth/2,e.clientY-canvas.clientHeight*(.5-adjust));
  },{passive:false});
  canvas.addEventListener('dblclick',e=>{
    if(goal.zoom>1.3)zoom(1);
    else {
      pan(e.clientX-canvas.clientWidth/2,e.clientY-canvas.clientHeight*(.5-adjust));
      zoom(2.28);
    }
  });
  window.addEventListener('keydown',e=>{
    if(e.altKey||e.metaKey||e.ctrlKey)return;
    switch(e.code){
      case 'Space':
        if(e.target.closest('button'))return;
        playback(!state.playing);break;
      case 'Escape':document.body.classList.remove('immersive');screenIcon();break;
      case 'Home':reset();break;
      case 'ArrowLeft':auto(false);goal.az+=.156;break;
      case 'ArrowRight':auto(false);goal.az-=.156;break;
      case 'ArrowUp':goal.el=clamp(goal.el+.116,-.085,1.47);break;
      case 'ArrowDown':goal.el=clamp(goal.el-.116,-.085,1.47);break;
      case 'Equal':zoom(goal.zoom*1.2);break;
      case 'Minus':zoom(goal.zoom/1.2);break;
      default:return;
    }
    e.preventDefault();
  });
  state.update=(dt,gallop,trot)=>{
    const fade=1-Math.exp(-dt*17.5);
    if(spin)goal.az-=dt*.34;
    for(const k in view)view[k]+=(goal[k]-view[k])*fade;
    focus.lerp(offset,fade);
    const a=camera.aspect;
    const tight=canvas.clientHeight<560;
    const portrait=canvas.clientWidth<=750&&a<1;
    height=Math.max(tight?3.23:2.99,(3.29+gallop*1.04+trot*.54)/a);
    adjust=(portrait?(.043+Math.max(0,1-a)*.043):0)*clamp(2-view.zoom);
    if(document.body.classList.contains('immersive'))adjust=-.031;
    center.set(-.069+.104*gallop+.048*trot,.982-.04*gallop,0).add(focus);
    const dist=height/(2*Math.tan(camera.fov*Math.PI/360));
    camera.zoom=view.zoom;
    camera.setViewOffset(canvas.clientWidth,canvas.clientHeight,0,canvas.clientHeight*adjust,canvas.clientWidth,canvas.clientHeight);
    camera.position.setFromSphericalCoords(dist,Math.PI/2-view.el,view.az).add(center);
    camera.lookAt(center);
  };
  return state;
}
