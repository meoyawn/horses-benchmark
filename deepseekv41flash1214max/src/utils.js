import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function mulberry32(seed = 1) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const easeInOut = (t) => t * t * (3 - 2 * t);
export const randRange = (rng, a, b) => a + (b - a) * rng();

/** A soft, near-white hair texture used as a multiplied colour + bump map. */
export function makeFurTexture(renderer, seed = 7) {
  const rng = mulberry32(seed);
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#f7f4ef';
  ctx.fillRect(0, 0, size, size);

  // Broad, faint tonal patches so the coat is not perfectly uniform.
  for (let i = 0; i < 90; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 40 + rng() * 230;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const shade = rng() < 0.5 ? 255 : 205;
    g.addColorStop(0, 'rgba(' + shade + ',' + shade + ',' + shade + ',0.05)');
    g.addColorStop(1, 'rgba(' + shade + ',' + shade + ',' + shade + ',0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Fine, mostly-vertical hair strokes.
  ctx.lineCap = 'round';
  for (let i = 0; i < 16000; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 5 + rng() * 26;
    const drift = (rng() - 0.5) * 4.2;
    const v = Math.floor(188 + rng() * 67);
    ctx.strokeStyle = 'rgba(' + v + ',' + v + ',' + v + ',' + (0.05 + rng() * 0.1).toFixed(3) + ')';
    ctx.lineWidth = 0.5 + rng() * 1.15;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + drift * 0.35, y + len * 0.5, x + drift, y + len);
    ctx.stroke();
  }

  // A few longer, brighter guard hairs.
  for (let i = 0; i < 800; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 14 + rng() * 36;
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.05 + rng() * 0.08).toFixed(3) + ')';
    ctx.lineWidth = 0.6 + rng() * 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + (rng() - 0.5) * 5, y + len * 0.5, x + (rng() - 0.5) * 9, y + len);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

/** Sand arena blending into a meadow, drawn once into a 2k map. */
export function makeGroundTexture(renderer, seed = 21) {
  const rng = mulberry32(seed);
  const size = 2048;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');

  // Meadow base.
  ctx.fillStyle = '#5f6b3d';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 26000; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const v = rng();
    const col = v < 0.35 ? '93,107,58' : v < 0.7 ? '111,122,65' : v < 0.9 ? '78,91,48' : '128,128,74';
    ctx.strokeStyle = 'rgba(' + col + ',' + (0.15 + rng() * 0.3).toFixed(2) + ')';
    ctx.lineWidth = 1 + rng() * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rng() - 0.5) * 4, y - 3 - rng() * 8);
    ctx.stroke();
  }

  // Sand arena rendered offscreen, then masked with a soft irregular edge.
  const sand = document.createElement('canvas');
  sand.width = sand.height = size;
  const s = sand.getContext('2d');
  s.fillStyle = '#b49d7a';
  s.fillRect(0, 0, size, size);

  for (let i = 0; i < 12000; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const v = 120 + Math.floor(rng() * 110);
    s.fillStyle = 'rgba(' + v + ',' + Math.floor(v * 0.87) + ',' + Math.floor(v * 0.68) + ',' + (0.05 + rng() * 0.16).toFixed(2) + ')';
    const r = 0.5 + rng() * 2.6;
    s.beginPath();
    s.ellipse(x, y, r, r * (0.4 + rng() * 0.8), rng() * Math.PI, 0, Math.PI * 2);
    s.fill();
  }

  // Faint hoof prints and rake lines.
  s.strokeStyle = 'rgba(92,74,54,0.12)';
  s.lineWidth = 2;
  for (let i = 0; i < 160; i++) {
    const a = rng() * Math.PI * 2;
    const r = 90 + rng() * 700;
    const x = size / 2 + Math.cos(a) * r;
    const y = size / 2 + Math.sin(a) * r;
    s.beginPath();
    s.arc(x, y, 10 + rng() * 16, a, a + 1.2 + rng());
    s.stroke();
  }
  for (let i = 0; i < 34; i++) {
    const y = size / 2 + (rng() - 0.5) * 760;
    s.strokeStyle = 'rgba(128,108,82,0.08)';
    s.lineWidth = 2 + rng() * 5;
    s.beginPath();
    s.arc(size / 2, size / 2, 120 + rng() * 760, 0, Math.PI * 2);
    s.stroke();
  }

  const mask = document.createElement('canvas');
  mask.width = mask.height = size;
  const m = mask.getContext('2d');
  const g = m.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, 700);
  g.addColorStop(0.0, 'rgba(0,0,0,1)');
  g.addColorStop(0.68, 'rgba(0,0,0,1)');
  g.addColorStop(0.86, 'rgba(0,0,0,0.9)');
  g.addColorStop(1.0, 'rgba(0,0,0,0)');
  m.fillStyle = g;
  m.fillRect(0, 0, size, size);
  // Wobbly edge.
  m.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 220; i++) {
    const a = (i / 220) * Math.PI * 2;
    const r = 652 + Math.sin(a * 7) * 24 + Math.sin(a * 13 + 1.7) * 12;
    m.fillStyle = 'rgba(0,0,0,' + (0.10 + rng() * 0.22).toFixed(2) + ')';
    m.beginPath();
    m.arc(size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r, 26 + rng() * 58, 0, Math.PI * 2);
    m.fill();
  }
  // Grass creeping in at the edge of the sand.
  for (let i = 0; i < 180; i++) {
    const a = rng() * Math.PI * 2;
    const rr = 640 + rng() * 60;
    m.fillStyle = 'rgba(0,0,0,' + (0.3 + rng() * 0.5).toFixed(2) + ')';
    m.beginPath();
    m.ellipse(size / 2 + Math.cos(a) * rr, size / 2 + Math.sin(a) * rr, 10 + rng() * 34, 6 + rng() * 20, a, 0, Math.PI * 2);
    m.fill();
  }
  s.globalCompositeOperation = 'destination-in';
  s.drawImage(mask, 0, 0);
  s.globalCompositeOperation = 'source-over';

  ctx.drawImage(sand, 0, 0);

  // Soft shadow / depth at the very edge of the map.
  const vg = ctx.createRadialGradient(size / 2, size / 2, size * 0.36, size / 2, size / 2, size * 0.72);
  vg.addColorStop(0, 'rgba(30,28,18,0)');
  vg.addColorStop(1, 'rgba(30,28,18,0.20)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

/** Seamlessly tiling meadow map: mottled grass for the big ground plane. */
export function makeMeadowTexture(renderer, seed = 33) {
  const rng = mulberry32(seed);
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#69753f';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 220; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 16 + rng() * 64;
    const pick = rng();
    const rgb = pick < 0.4 ? '118,130,72' : pick < 0.72 ? '84,98,52' : pick < 0.9 ? '140,140,78' : '76,88,46';
    const a = (0.16 + rng() * 0.16).toFixed(2);
    for (let dx = -size; dx <= size; dx += size) {
      for (let dy = -size; dy <= size; dy += size) {
        if (x + dx + r < 0 || x + dx - r > size || y + dy + r < 0 || y + dy - r > size) continue;
        const g = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')');
        g.addColorStop(1, 'rgba(' + rgb + ',0)');
        ctx.fillStyle = g;
        ctx.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
    }
  }
  for (let i = 0; i < 4200; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const v = rng();
    const col = v < 0.35 ? '130,142,80' : v < 0.7 ? '72,86,45' : v < 0.9 ? '152,150,88' : '58,72,40';
    const alpha = (0.18 + rng() * 0.3).toFixed(2);
    const lx = (rng() - 0.5) * 5;
    const ly = -2 - rng() * 6;
    ctx.strokeStyle = 'rgba(' + col + ',' + alpha + ')';
    ctx.lineWidth = 0.8 + rng() * 1.3;
    for (let dx = -size; dx <= size; dx += size) {
      if (x + dx < -8 || x + dx > size + 8) continue;
      ctx.beginPath();
      ctx.moveTo(x + dx, y);
      ctx.lineTo(x + dx + lx, y + ly);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

export function makeSoftDiscTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.75)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.2)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Sweep a ring profile along a series of centres. Rings provide their own
 * local side/up axes, allowing curved limbs, necks and torsos.
 */
export function buildLoft(rings, radialSegments = 24, opts = {}) {
  const { capStart = true, capEnd = true, uScale = 1, vScale = 1 } = opts;
  const n = rings.length;
  const stride = radialSegments + 1;
  const positions = [];
  const uvs = [];
  const radialDirs = [];

  for (let i = 0; i < n; i++) {
    const ring = rings[i];
    const exp = ring.exp ?? 2;
    for (let j = 0; j <= radialSegments; j++) {
      const a = (j / radialSegments) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const ex = 2 / exp;
      const x = Math.sign(ca) * Math.pow(Math.abs(ca), ex) * ring.rx;
      const y = Math.sign(sa) * Math.pow(Math.abs(sa), ex) * ring.ry;
      const radial = new THREE.Vector3().addScaledVector(ring.side, x).addScaledVector(ring.up, y);
      if (ring.ridge) radial.addScaledVector(ring.up, ring.ridge * Math.pow(Math.max(0, sa), 8));
      const p = new THREE.Vector3().copy(ring.center).add(radial);
      positions.push(p.x, p.y, p.z);
      uvs.push((j / radialSegments) * uScale, (i / (n - 1)) * vScale);
      radialDirs.push(radial);
    }
  }

  const indices = [];
  const pa = new THREE.Vector3();
  const pb = new THREE.Vector3();
  const pc = new THREE.Vector3();
  const pd = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();

  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const ia = i * stride + j;
      const ib = ia + 1;
      const ic = ia + stride;
      const id = ic + 1;
      pa.fromArray(positions, ia * 3);
      pb.fromArray(positions, ib * 3);
      pc.fromArray(positions, ic * 3);
      pd.fromArray(positions, id * 3);
      e1.copy(pc).sub(pa);
      e2.copy(pb).sub(pa);
      nrm.crossVectors(e1, e2);
      if (nrm.dot(radialDirs[ia]) >= 0) {
        indices.push(ia, ic, ib, ib, ic, id);
      } else {
        indices.push(ia, ib, ic, ib, id, ic);
      }
    }
  }

  const addCap = (ringIndex, outward) => {
    const ring = rings[ringIndex];
    const base = positions.length / 3;
    positions.push(ring.center.x, ring.center.y, ring.center.z);
    uvs.push(0.5, 0.5);
    radialDirs.push(new THREE.Vector3());
    for (let j = 0; j <= radialSegments; j++) {
      const src = ringIndex * stride + j;
      positions.push(positions[src * 3], positions[src * 3 + 1], positions[src * 3 + 2]);
      uvs.push(j / radialSegments, 0.5);
      radialDirs.push(radialDirs[src]);
    }
    const center = new THREE.Vector3().fromArray(positions, base * 3);
    for (let j = 0; j < radialSegments; j++) {
      const i1 = base + 1 + j;
      const i2 = base + 2 + j;
      const p1 = new THREE.Vector3().fromArray(positions, i1 * 3);
      const p2 = new THREE.Vector3().fromArray(positions, i2 * 3);
      e1.copy(p1).sub(center);
      e2.copy(p2).sub(center);
      nrm.crossVectors(e1, e2);
      if (nrm.dot(outward) >= 0) indices.push(base, i1, i2);
      else indices.push(base, i2, i1);
    }
  };

  if (capStart && n > 1) {
    const outward = new THREE.Vector3().subVectors(rings[0].center, rings[1].center).normalize();
    addCap(0, outward);
  }
  if (capEnd && n > 1) {
    const outward = new THREE.Vector3().subVectors(rings[n - 1].center, rings[n - 2].center).normalize();
    addCap(n - 1, outward);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Stitch normals across the UV seam so it does not read as a hard crease.
  const normal = geo.attributes.normal;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const left = i * stride;
    const right = left + radialSegments;
    a.fromBufferAttribute(normal, left);
    b.fromBufferAttribute(normal, right);
    a.add(b).normalize();
    normal.setXYZ(left, a.x, a.y, a.z);
    normal.setXYZ(right, a.x, a.y, a.z);
  }
  return geo;
}

export function addColorAttribute(geo, fn) {
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const c = fn(pos.getX(i), pos.getY(i), pos.getZ(i), i);
    colors[i * 3] = c[0];
    colors[i * 3 + 1] = c[1];
    colors[i * 3 + 2] = c[2];
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/** Tapered limb built down its local -Y axis. */
export function buildLimb({ length, r0, r1, bulge = 0, bulgeAt = 0.22, flatten = 1, radial = 14, segments = 16 }) {
  const rings = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const smooth = t * t * (3 - 2 * t);
    let r = r0 + (r1 - r0) * smooth;
    r += bulge * Math.exp(-Math.pow((t - bulgeAt) / 0.18, 2));
    rings.push({
      center: new THREE.Vector3(0, -length * t, 0),
      side: new THREE.Vector3(1, 0, 0),
      up: new THREE.Vector3(0, 0, 1),
      rx: r * flatten,
      ry: r,
      exp: 2,
    });
  }
  return buildLoft(rings, radial, { capStart: true, capEnd: true, uScale: 1.4, vScale: 2.2 });
}

/** A single tapered hair, returned as geometry with a vertex-colour multiplier. */
export function buildStrand(points, r0, r1, radial = 4, tubular = 10, tint = 1) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.4);
  const frames = curve.computeFrenetFrames(tubular, false);
  const rings = [];
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular;
    const radius = Math.max(0.0006, r0 + (r1 - r0) * Math.pow(t, 0.85));
    rings.push({
      center: curve.getPointAt(t),
      side: frames.normals[i],
      up: frames.binormals[i],
      rx: radius,
      ry: radius,
      exp: 2,
    });
  }
  const geo = buildLoft(rings, radial, { capStart: false, capEnd: false, uScale: 1, vScale: 1 });
  const uv = geo.attributes.uv;
  addColorAttribute(geo, (x, y, z, i) => {
    const t = uv.getY(i);
    const v = tint * (0.82 + 0.32 * t);
    return [v, v, v];
  });
  return geo;
}

export function merge(geos) {
  const merged = mergeGeometries(geos, false);
  geos.forEach((g) => g.dispose());
  return merged;
}

export function orientBone(mesh, from, to) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  mesh.position.copy(from);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.normalize());
  return len;
}
