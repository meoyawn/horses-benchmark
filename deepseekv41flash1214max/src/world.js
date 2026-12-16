import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  addColorAttribute,
  clamp,
  makeGroundTexture,
  makeMeadowTexture,
  makeSoftDiscTexture,
  merge,
  mulberry32,
} from './utils.js';

const NOISE_GLSL = /* glsl */`
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < 5; i++) {
      v += a * vnoise(p);
      p = rot * p * 2.03 + vec2(11.3, 7.1);
      a *= 0.5;
    }
    return v;
  }
`;

function skyMaterial(sunDir, time = 0) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDir: { value: sunDir.clone() },
      uTop: { value: new THREE.Color(0x2765c4) },
      uMid: { value: new THREE.Color(0x5e9ce4) },
      uHorizon: { value: new THREE.Color(0xf3dcc0) },
      uGround: { value: new THREE.Color(0x8d7f66) },
      uSun: { value: new THREE.Color(0xffd8a4) },
      uTime: { value: time },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 vDir;
      uniform vec3 uSunDir;
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSun;
      uniform float uTime;
      ${NOISE_GLSL}
      void main() {
        vec3 d = normalize(vDir);
        vec3 sunN = normalize(uSunDir);
        float y = d.y;
        float sd = max(dot(d, sunN), 0.0);

        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.17, y));
        col = mix(col, uTop, smoothstep(0.12, 0.68, y));

        if (y > 0.010) {
          vec2 uv = d.xz / (y + 0.22);
          vec2 wind = vec2(uTime * 0.004, uTime * 0.0016);
          float base = fbm(uv * 0.62 + wind);
          float detail = fbm(uv * 1.85 - wind * 1.5 + 3.7);
          float shape = base * 0.82 + detail * 0.26;
          float cover = smoothstep(0.56, 0.76, shape);
          float body = smoothstep(0.40, 0.82, base + detail * 0.32);
          vec3 lit = vec3(1.14, 1.09, 1.01) * (0.84 + 0.42 * body);
          vec3 shade = vec3(0.50, 0.58, 0.72);
          vec3 cloudCol = mix(shade, lit, smoothstep(0.22, 0.72, body + sd * 0.35));
          cloudCol += uSun * pow(sd, 5.0) * 0.5;
          float fade = smoothstep(0.025, 0.12, y);
          col = mix(col, cloudCol, cover * fade * 0.92);
        }

        // Warm horizon haze.
        float haze = 1.0 - smoothstep(0.0, 0.055, abs(y));
        col = mix(col, uHorizon, haze * 0.38);

        // Sun disc and bloom.
        col += uSun * pow(sd, 900.0) * 7.0;
        col += uSun * pow(sd, 48.0) * 0.22;
        col += uSun * pow(sd, 6.0) * 0.042;

        // Below the horizon fade into haze colour (mostly hidden by ground).
        col = mix(uGround, col, smoothstep(-0.07, 0.0, y));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function makeTree(rng, leafMat, trunkMat) {
  const group = new THREE.Group();
  const h = 2.2 + rng() * 1.7;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.21, h, 8), trunkMat);
  trunk.position.y = h / 2;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  group.add(trunk);

  const warm = rng() < 0.22;
  const hueBase = warm ? 0.105 + rng() * 0.035 : 0.225 + rng() * 0.05;
  const satBase = 0.26 + rng() * 0.14;
  const crownY = h * 0.92;
  const crownR = 1.25 + rng() * 0.85;
  const lumpCount = 7;
  const lumps = [];
  const centers = [];
  for (let i = 0; i < lumpCount; i++) {
    const a = (i / (lumpCount - 1)) * Math.PI * 2 + rng() * 0.8;
    const ring = crownR * (i === 0 ? 0 : 0.34 + rng() * 0.28);
    const cx = i === 0 ? 0 : Math.cos(a) * ring;
    const cz = i === 0 ? 0 : Math.sin(a) * ring * 0.9;
    const cy = crownY + (i === 0 ? crownR * 0.30 : (rng() - 0.25) * crownR * 0.62);
    const s = crownR * (i === 0 ? 0.78 : 0.50 + rng() * 0.22);
    centers.push(new THREE.Vector3(cx, cy, cz));
    const geo = new THREE.IcosahedronGeometry(1, i < 3 ? 2 : 1);
    const pos = geo.attributes.position;
    const ph = rng() * 10;
    const ox = (rng() - 0.5) * 0.5;
    const oy = rng() * 3;
    for (let k = 0; k < pos.count; k++) {
      const vx = pos.getX(k);
      const vy = pos.getY(k);
      const vz = pos.getZ(k);
      const n = 1 + 0.14 * Math.sin(vx * 3.1 + ph) * Math.cos(vz * 2.7 + oy) + 0.10 * Math.sin(vy * 4.3 + ox * 5.0);
      pos.setXYZ(k, vx * n, vy * n, vz * n);
    }
    geo.scale(s * (0.95 + rng() * 0.35), s * (0.78 + rng() * 0.26), s * (0.95 + rng() * 0.35));
    geo.translate(cx, cy, cz);
    lumps.push(geo);
  }

  // Branches from the upper trunk into three of the lumps.
  const branchGeos = [];
  for (let i = 0; i < 3; i++) {
    const c = centers[i === 0 ? 1 : (i * 2) % lumpCount];
    const from = new THREE.Vector3(0, h * (0.55 + i * 0.07), 0);
    const to = new THREE.Vector3(c.x * 0.8, c.y - crownR * 0.12, c.z * 0.8);
    const dir = to.clone().sub(from);
    const len = dir.length();
    const bg = new THREE.CylinderGeometry(0.035, 0.075, len, 6);
    bg.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()));
    bg.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
    branchGeos.push(bg);
  }
  const wood = new THREE.Mesh(merge(branchGeos), trunkMat);
  wood.castShadow = true;
  group.add(wood);

  let crown = mergeGeometries(lumps, false);
  crown = mergeVertices(crown, 1e-4);
  crown.computeVertexNormals();
  const cLow = new THREE.Color().setHSL(hueBase + 0.02, satBase, 0.15, THREE.SRGBColorSpace);
  const cHigh = new THREE.Color().setHSL(hueBase - 0.015, satBase * 1.05, 0.38, THREE.SRGBColorSpace);
  const pos = crown.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const y0 = crownY - crownR * 0.85;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const hf = clamp((y - y0) / (crownR * 1.9), 0, 1);
    const r = clamp(Math.hypot(x, z) / (crownR * 1.25), 0, 1);
    const k = clamp(0.40 * r + 0.60 * hf + 0.06 * Math.sin(x * 4.7 + z * 3.3 + 1.2) + 0.04 * Math.sin(y * 6.1 + x * 2.2), 0, 1);
    cols[i * 3] = cLow.r + (cHigh.r - cLow.r) * k;
    cols[i * 3 + 1] = cLow.g + (cHigh.g - cLow.g) * k;
    cols[i * 3 + 2] = cLow.b + (cHigh.b - cLow.b) * k;
  }
  crown.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  crown.deleteAttribute('uv');
  const foliage = new THREE.Mesh(crown, leafMat);
  foliage.castShadow = true;
  foliage.receiveShadow = true;
  group.add(foliage);
  return group;
}

function makeGrassTuftGeometry() {
  const parts = [];
  const rng = mulberry32(5);
  for (let i = 0; i < 9; i++) {
    const blade = new THREE.ConeGeometry(0.012, 0.16 + rng() * 0.14, 3, 1, false);
    blade.translate(0, 0.11, 0);
    blade.rotateX((rng() - 0.5) * 0.55);
    blade.rotateZ((rng() - 0.5) * 0.6);
    blade.translate((rng() - 0.5) * 0.15, 0, (rng() - 0.5) * 0.15);
    parts.push(blade);
  }
  return merge(parts);
}

class Dust {
  constructor(scene, max = 280) {
    this.max = max;
    this.particles = Array.from({ length: max }, () => ({
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      life: 0,
      maxLife: 1,
      size: 0.1,
    }));
    this.cursor = 0;
    const positions = new Float32Array(max * 3);
    const sizes = new Float32Array(max);
    const alphas = new Float32Array(max);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 20);
    this.geo = geo;
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uMap: { value: makeSoftDiscTexture() },
        uColor: { value: new THREE.Color(0xdcc8a4) },
        uScale: { value: 1200 },
      },
      vertexShader: /* glsl */`
        attribute float aSize;
        attribute float aAlpha;
        varying float vAlpha;
        uniform float uScale;
        void main() {
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale / max(0.001, -mv.z);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */`
        uniform sampler2D uMap;
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          if (tex.a < 0.01) discard;
          gl_FragColor = vec4(uColor, tex.a * vAlpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    scene.add(this.points);
    this.rng = mulberry32(29);
  }

  resize(height, fov) {
    this.mat.uniforms.uScale.value = height / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2));
  }

  spawn(position, strength = 1) {
    const n = Math.min(12, 3 + Math.floor(strength * 2));
    for (let i = 0; i < n; i++) {
      const p = this.particles[this.cursor];
      this.cursor = (this.cursor + 1) % this.max;
      p.pos.set(
        position.x + (this.rng() - 0.5) * 0.26,
        0.02 + this.rng() * 0.05,
        position.z + (this.rng() - 0.5) * 0.26
      );
      p.vel.set(
        (this.rng() - 0.5) * 0.6,
        0.20 + this.rng() * 0.5,
        (this.rng() - 0.5) * 0.6
      );
      p.maxLife = 0.75 + this.rng() * 0.85;
      p.life = p.maxLife;
      p.size = 0.075 + this.rng() * 0.12;
    }
  }

  update(dt) {
    const pos = this.geo.attributes.position.array;
    const size = this.geo.attributes.aSize.array;
    const alpha = this.geo.attributes.aAlpha.array;
    for (let i = 0; i < this.max; i++) {
      const p = this.particles[i];
      if (p.life <= 0) {
        alpha[i] = 0;
        continue;
      }
      p.life -= dt;
      if (p.life <= 0) {
        alpha[i] = 0;
        continue;
      }
      p.vel.y -= 0.5 * dt;
      p.vel.multiplyScalar(Math.pow(0.18, dt));
      p.pos.addScaledVector(p.vel, dt);
      if (p.pos.y < 0.012) {
        p.pos.y = 0.012;
        p.vel.y = Math.abs(p.vel.y) * 0.25;
      }
      const t = p.life / p.maxLife;
      const fade = Math.pow(t, 1.25) * (1 - Math.pow(1 - t, 4));
      pos[i * 3] = p.pos.x;
      pos[i * 3 + 1] = p.pos.y;
      pos[i * 3 + 2] = p.pos.z;
      size[i] = p.size * (1.8 - t * 0.8);
      alpha[i] = 0.4 * fade;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
  }
}

export function createWorld(scene, renderer, camera) {
  const rng = mulberry32(2026);
  const sunDir = new THREE.Vector3(-0.60, 0.47, 0.58).normalize();

  // ---------- Sky ----------
  const skyMat = skyMaterial(sunDir, 0);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(280, 64, 40), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);
  scene.background = new THREE.Color(0xdfd0b6);
  scene.fog = new THREE.Fog(0xdcd4c4, 46, 360);

  // Environment probe built from the same sky so the coat picks up the horizon.
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 28), skyMaterial(sunDir, 0)));
  const envGround = new THREE.Mesh(
    new THREE.CircleGeometry(48, 48),
    new THREE.MeshBasicMaterial({ color: 0x77694f })
  );
  envGround.rotation.x = -Math.PI / 2;
  envGround.position.y = -1.4;
  envScene.add(envGround);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(envScene, 0.035);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();

  // ---------- Lights ----------
  const sun = new THREE.DirectionalLight(0xffe0b6, 3.5);
  sun.position.copy(sunDir).multiplyScalar(16);
  sun.target.position.set(0, 0.9, 0);
  scene.add(sun.target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -6;
  sun.shadow.camera.right = 6;
  sun.shadow.camera.top = 6;
  sun.shadow.camera.bottom = -6;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 42;
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.022;
  sun.shadow.radius = 2.6;
  scene.add(sun);

  const rim = new THREE.DirectionalLight(0xffd2a0, 1.25);
  rim.position.set(4.2, 3.4, -6.0);
  scene.add(rim);

  const fill = new THREE.DirectionalLight(0xb9d4f2, 0.42);
  fill.position.set(5.5, 3.0, 3.0);
  scene.add(fill);

  const hemi = new THREE.HemisphereLight(0xbcd8f4, 0x6f5e44, 0.55);
  scene.add(hemi);

  // ---------- Ground ----------
  const meadowTex = makeMeadowTexture(renderer);
  meadowTex.repeat.set(26, 26);
  const meadow = new THREE.Mesh(
    new THREE.PlaneGeometry(300, 300),
    new THREE.MeshStandardMaterial({ map: meadowTex, roughness: 1, metalness: 0 })
  );
  meadow.rotation.x = -Math.PI / 2;
  meadow.position.y = -0.03;
  scene.add(meadow);

  const groundTex = makeGroundTexture(renderer);
  const arena = new THREE.Mesh(
    new THREE.PlaneGeometry(44, 44),
    new THREE.MeshStandardMaterial({
      map: groundTex,
      bumpMap: groundTex,
      bumpScale: 0.035,
      roughness: 0.97,
      metalness: 0,
      envMapIntensity: 0.3,
    })
  );
  arena.rotation.x = -Math.PI / 2;
  arena.receiveShadow = true;
  arena.renderOrder = 0;
  scene.add(arena);

  // ---------- Distant hills ----------
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x6e8868, roughness: 1, metalness: 0 });
  const hillGeo = new THREE.SphereGeometry(1, 28, 16);
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2 + 0.35 + rng() * 0.2;
    const dist = 122 + rng() * 24;
    const hill = new THREE.Mesh(hillGeo, hillMat);
    hill.position.set(Math.cos(angle) * dist, -3.5 - rng() * 1.5, Math.sin(angle) * dist);
    hill.scale.set(42 + rng() * 26, 11 + rng() * 7, 20 + rng() * 9);
    hill.rotation.y = -angle + Math.PI / 2;
    scene.add(hill);
  }

  // ---------- Trees ----------
  const leafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, roughness: 0.95, metalness: 0,
  });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x57483a, roughness: 1 });
  for (let i = 0; i < 34; i++) {
    const angle = (i / 34) * Math.PI * 2 + (rng() - 0.5) * 0.30;
    const radius = 44 + Math.pow(rng(), 0.85) * 30;
    const tree = makeTree(rng, leafMat, trunkMat);
    tree.scale.setScalar(0.9 + rng() * 0.6);
    tree.rotation.y = rng() * Math.PI * 2;
    tree.rotation.y = rng() * Math.PI * 2;
    tree.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    scene.add(tree);
  }

  // Low bushes in the mid-ground.
  const bushMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, roughness: 1, metalness: 0, flatShading: true,
  });
  const bushGeos = [];
  for (let i = 0; i < 22; i++) {
    const angle = rng() * Math.PI * 2;
    const radius = 16.5 + rng() * 13;
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const c = new THREE.Color().setHSL(0.21 + rng() * 0.06, 0.36 + rng() * 0.1, 0.23 + rng() * 0.09, THREE.SRGBColorSpace);
    addColorAttribute(geo, (x, y) => {
      const v = 0.72 + 0.36 * (y * 0.5 + 0.5);
      return [c.r * v, c.g * v, c.b * v];
    });
    const s = 0.55 + rng() * 0.75;
    geo.scale(s * (1.0 + rng() * 0.6), s * (0.55 + rng() * 0.3), s * (1.0 + rng() * 0.6));
    geo.translate(Math.cos(angle) * radius, s * 0.36, Math.sin(angle) * radius);
    bushGeos.push(geo);
  }
  const bushes = new THREE.Mesh(merge(bushGeos), bushMat);
  bushes.receiveShadow = true;
  scene.add(bushes);

  // ---------- Fence (instanced posts + rails) ----------
  const FENCE_R = 12.7;
  const posts = 46;
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0 });
  const postMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 1.42, 0.12), woodMat, posts);
  const railMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.085, 0.045), woodMat, posts * 2);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const pts = [];
  for (let i = 0; i < posts; i++) {
    const a = (i / posts) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * FENCE_R, 0, Math.sin(a) * FENCE_R));
  }
  for (let i = 0; i < posts; i++) {
    const p = pts[i];
    dummy.position.set(p.x, 0.66 + (rng() - 0.5) * 0.03, p.z);
    dummy.rotation.set((rng() - 0.5) * 0.035, rng() * Math.PI, (rng() - 0.5) * 0.035);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    postMesh.setMatrixAt(i, dummy.matrix);
    col.setHSL(0.065 + rng() * 0.02, 0.34 + rng() * 0.1, 0.22 + rng() * 0.09, THREE.SRGBColorSpace);
    postMesh.setColorAt(i, col);

    const p2 = pts[(i + 1) % posts];
    const dx = p2.x - p.x;
    const dz = p2.z - p.z;
    const len = Math.hypot(dx, dz);
    const yaw = Math.atan2(-dz, dx);
    for (let k = 0; k < 2; k++) {
      const y = k === 0 ? 0.52 : 0.99;
      dummy.position.set((p.x + p2.x) / 2, y + (rng() - 0.5) * 0.025, (p.z + p2.z) / 2);
      dummy.rotation.set(0, yaw, (rng() - 0.5) * 0.02);
      dummy.scale.set(len + 0.05, k === 0 ? 1.0 : 1.12, k === 0 ? 0.8 : 1.0);
      dummy.updateMatrix();
      railMesh.setMatrixAt(i * 2 + k, dummy.matrix);
      col.setHSL(0.07 + rng() * 0.02, 0.32 + rng() * 0.1, 0.25 + rng() * 0.09, THREE.SRGBColorSpace);
      railMesh.setColorAt(i * 2 + k, col);
    }
  }
  postMesh.instanceMatrix.needsUpdate = true;
  railMesh.instanceMatrix.needsUpdate = true;
  postMesh.castShadow = postMesh.receiveShadow = true;
  railMesh.castShadow = railMesh.receiveShadow = true;
  postMesh.frustumCulled = false;
  railMesh.frustumCulled = false;
  scene.add(postMesh, railMesh);

  // ---------- Grass tufts ----------
  const tuftGeo = makeGrassTuftGeometry();
  const tuftMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  const TUFTS = 1150;
  const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, TUFTS);
  for (let i = 0; i < TUFTS; i++) {
    const a = rng() * Math.PI * 2;
    let radius;
    const pick = rng();
    if (pick < 0.22) radius = 11.95 + rng() * 0.95; // weeds at the arena edge
    else if (pick < 0.7) radius = 12.9 + rng() * 3.2;
    else radius = 16 + Math.pow(rng(), 0.8) * 10;
    dummy.position.set(Math.cos(a) * radius, 0, Math.sin(a) * radius);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.setScalar(0.45 + rng() * 0.75);
    dummy.updateMatrix();
    tufts.setMatrixAt(i, dummy.matrix);
    col.setHSL(0.17 + rng() * 0.08, 0.32 + rng() * 0.16, 0.28 + rng() * 0.15, THREE.SRGBColorSpace);
    tufts.setColorAt(i, col);
  }
  tufts.instanceMatrix.needsUpdate = true;
  tufts.instanceColor.needsUpdate = true;
  tufts.receiveShadow = true;
  tufts.frustumCulled = false;
  scene.add(tufts);

  // A few stones by the fence.
  const stoneGeo = new THREE.DodecahedronGeometry(0.24, 0);
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x897f70, roughness: 0.95 });
  for (let i = 0; i < 10; i++) {
    const angle = rng() * Math.PI * 2;
    const radius = 10.6 + rng() * 1.5;
    const stone = new THREE.Mesh(stoneGeo, stoneMat);
    stone.position.set(Math.cos(angle) * radius, 0.03, Math.sin(angle) * radius);
    stone.scale.set(0.45 + rng() * 0.8, 0.22 + rng() * 0.28, 0.45 + rng() * 0.7);
    stone.rotation.set(rng() * Math.PI * 2, rng() * Math.PI * 2, rng() * Math.PI * 2);
    stone.castShadow = true;
    stone.receiveShadow = true;
    scene.add(stone);
  }

  const dust = new Dust(scene);
  let time = 0;

  return {
    sun,
    dust,
    resize(width, height) {
      dust.resize(height, camera.fov);
    },
    update(dt) {
      time += dt;
      skyMat.uniforms.uTime.value = time;
      dust.update(dt);
    },
    spawnDust(position, strength) {
      dust.spawn(position, strength);
    },
  };
}