import * as T from 'three';
import { feet } from './rig.js';
import { skin, material, uniforms } from './materials.js';

// Render a displaced silhouette from the lamp onto the floor. The stored
// height softens the floor shadow and also reveals shadows on the coat.
export function studio(renderer,scene,camera) {
  const size=512;
  const lamp=new T.WebGLRenderTarget(1024,1024);
  uniforms.heightMap={value:lamp.texture};
  const shadow=new T.WebGLRenderTarget(size,size,{depthBuffer:false});
  const buffer=new T.WebGLRenderTarget(size,size,{depthBuffer:false});
  const project=material(`
    varying float height;
    void main(){gl_FragColor=vec4(1.,height,1.,1.);}`,
    skin+`
    attribute vec3 fiber;
    varying float height;
    void main(){
      mat4 m=poseMatrix();
      vec4 p=m*vec4(position,1.);
      if(fiber.y!=0.){
        p.xyz+=normalize(cross(mat3(m)*normal,vec3(-.55,1.,.49)))*fiber.y*1.35;
      }
      gl_Position=vec4((p.xz+vec2(.55,-.49)*p.y)/2.5,.95-p.y*.68,1.);
      height=p.y*.4;
    }`,{side:T.DoubleSide});
  project.defaultAttributeValues.fiber=[0,0,0];
  const blur=new T.ShaderMaterial({
    uniforms:{ tex:{value:shadow.texture}, stepUV:{value:new T.Vector2()} },
    vertexShader:`
      varying vec2 st;
      void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`
      uniform sampler2D tex;
      uniform vec2 stepUV;
      varying vec2 st;
      void main(){
        vec2 sum=vec2(0.);
        float w=0.;
        for(int i=-18;i<=18;i++){
          float x=float(i);
          float weight=exp(-x*x*.013);
          sum+=weight*texture2D(tex,st+x*stepUV).rg;
          w+=weight;
        }
        gl_FragColor=vec4(sum/w,0.,1.);
      }`
  });
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),blur);
  quad.frustumCulled=false;
  const surface=new T.Mesh(new T.PlaneGeometry(16,16),new T.ShaderMaterial({
    uniforms:{ map:{value:shadow.texture}, feet:{value:feet} },
    transparent:true, depthWrite:false,
    vertexShader:`varying vec2 st;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        st=p.xz;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`
      uniform sampler2D map;
      uniform vec3 feet[4];
      varying vec2 st;
      float sq(float x){return x*x;}
      void main(){
        vec2 sh=texture2D(map,st/5.+.5).rg;
        float contact=0.;
        for(int i=0;i<4;i++){
          vec2 offset=st-feet[i].xz;
          float d=length(offset*vec2(.78,1.));
          float h=max(0.,feet[i].y-.09);
          contact+=exp(-sq(d/(.072+.21*h)))*.83*exp(-h*17.);
          contact+=exp(-sq(d/.205))*.30*exp(-h*6.);
        }
        float pool=.225*exp(-sq(st.x/1.17)-sq(st.y/.55));
        float projected=.34*sh.r-.227*sh.g;
        float alpha=1.-max(0.,1.-contact)*(1.-projected)*(1.-pool);
        gl_FragColor=vec4(.134,.098,.074,alpha);
      }`
  }));
  surface.rotation.x=-Math.PI*.5;
  scene.add(surface);
  return ()=>{
    surface.visible=false;
    scene.overrideMaterial=project;
    renderer.setRenderTarget(lamp);
    renderer.render(scene,camera);
    scene.overrideMaterial=null;
    surface.visible=true;
    for(const dir of [0,1]){
      blur.uniforms.tex.value=dir?buffer.texture:lamp.texture;
      blur.uniforms.stepUV.value.set(dir?0:1.54/size,dir?1.54/size:0);
      renderer.setRenderTarget(dir?shadow:buffer);
      renderer.render(quad,camera);
    }
    renderer.setRenderTarget(null);
  };
}
