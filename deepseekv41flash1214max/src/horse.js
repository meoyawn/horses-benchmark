import * as THREE from 'three';
import {
  addColorAttribute,
  buildLoft,
  buildStrand,
  clamp,
  easeInOut,
  merge,
  mulberry32,
  orientBone,
  smoothstep,
} from './utils.js';

const HEAD_PITCH = 0.60;
const HEAD_LENGTH = 0.66;
const FOOT_Y = 0.215;

const GAITS = {
  idle: {
    freq: 0, stride: 0, lift: 0, duty: 1,
    bob: 0.003, bobFreq: 1, pitch: 0.002, roll: 0.003, headBob: 0,
    dust: 0, offsets: { LF: 0, RF: 0, LH: 0, RH: 0 },
  },
  walk: {
    freq: 1.05, stride: 0.46, lift: 0.10, duty: 0.62,
    bob: 0.013, bobFreq: 2, pitch: 0.010, roll: 0.006, headBob: 0.034,
    dust: 1, offsets: { LH: 0.0, LF: 0.25, RH: 0.5, RF: 0.75 },
  },
  trot: {
    freq: 1.5, stride: 0.58, lift: 0.16, duty: 0.46,
    bob: 0.026, bobFreq: 2, pitch: 0.016, roll: 0.008, headBob: 0.048,
    dust: 2, offsets: { LF: 0.0, RH: 0.0, RF: 0.5, LH: 0.5 },
  },
  canter: {
    freq: 1.4, stride: 0.72, lift: 0.20, duty: 0.40,
    bob: 0.038, bobFreq: 1, pitch: 0.026, roll: 0.012, headBob: 0.066,
    dust: 3, offsets: { RH: 0.0, LH: 0.33, RF: 0.33, LF: 0.66 },
  },
  gallop: {
    freq: 1.72, stride: 0.86, lift: 0.24, duty: 0.34,
    bob: 0.050, bobFreq: 1, pitch: 0.038, roll: 0.015, headBob: 0.088,
    dust: 4, offsets: { RH: 0.0, LH: 0.12, RF: 0.37, LF: 0.50 },
  },
};

export const COATS = {
  bay: {
    label: 'Bay', coat: 0x7a4a2c, points: 0x17110e, mane: 0x19120f,
    hoof: 0x38302a, muzzle: 0x3f2e25, innerEar: 0x5a4037,
  },
  chestnut: {
    label: 'Chestnut', coat: 0x9c5a30, points: 0x8c4e2a, mane: 0x7e4a28,
    hoof: 0x443931, muzzle: 0x5e3b2b, innerEar: 0x6d483b,
  },
  black: {
    label: 'Black', coat: 0x1e1a19, points: 0x13100f, mane: 0x0f0d0c,
    hoof: 0x2a2522, muzzle: 0x151110, innerEar: 0x392b27,
  },
};

function physical(params) {
  return new THREE.MeshPhysicalMaterial(params);
}

function makeMaterials(fur) {
  const coatVC = physical({
    color: 0x7a4a2c, vertexColors: true, map: fur, bumpMap: fur, bumpScale: 0.13,
    roughness: 0.52, metalness: 0, sheen: 0.7, sheenRoughness: 0.5,
    sheenColor: new THREE.Color(0xcfa98c), clearcoat: 0.08, clearcoatRoughness: 0.4,
    envMapIntensity: 0.7,
  });
  const coat = physical({
    color: 0x7a4a2c, map: fur, bumpMap: fur, bumpScale: 0.13,
    roughness: 0.52, metalness: 0, sheen: 0.7, sheenRoughness: 0.5,
    sheenColor: new THREE.Color(0xcfa98c), clearcoat: 0.08, clearcoatRoughness: 0.4,
    envMapIntensity: 0.7,
  });
  const points = physical({
    color: 0x17110e, map: fur, bumpMap: fur, bumpScale: 0.07,
    roughness: 0.5, metalness: 0, sheen: 0.6, sheenRoughness: 0.45,
    sheenColor: new THREE.Color(0x6b5144), clearcoat: 0.08, clearcoatRoughness: 0.42,
    envMapIntensity: 0.6,
  });
  const mane = physical({
    color: 0x19120f, vertexColors: true, roughness: 0.42, metalness: 0,
    sheen: 0.8, sheenRoughness: 0.4, sheenColor: new THREE.Color(0x6a5545),
    clearcoat: 0.12, clearcoatRoughness: 0.45, envMapIntensity: 0.6,
  });
  const hoof = physical({
    color: 0x38302a, roughness: 0.44, metalness: 0,
    clearcoat: 0.28, clearcoatRoughness: 0.38, envMapIntensity: 0.75,
  });
  const muzzle = physical({
    color: 0x3f2e25, roughness: 0.7, metalness: 0, sheen: 0.3, sheenRoughness: 0.7,
    sheenColor: new THREE.Color(0x7a5c49),
  });
  const innerEar = physical({
    color: 0x5a4037, roughness: 0.92, metalness: 0, sheen: 0.3, sheenRoughness: 0.8,
  });
  const eye = physical({
    color: 0x120b07, roughness: 0.05, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02,
    envMapIntensity: 2.0,
  });
  const iris = physical({
    color: 0x2f1c0e, roughness: 0.26, metalness: 0, clearcoat: 0.85, clearcoatRoughness: 0.08,
    envMapIntensity: 1.3,
  });
  const dark = physical({ color: 0x110c09, roughness: 0.9, metalness: 0 });
  const pupil = new THREE.MeshBasicMaterial({ color: 0x030202 });
  const glint = new THREE.MeshBasicMaterial({ color: 0xfff6e6 });
  const whisker = new THREE.LineBasicMaterial({
    color: 0xe6d8bd, transparent: true, opacity: 0.16, depthWrite: false,
  });
  return { coatVC, coat, points, mane, hoof, muzzle, innerEar, eye, iris, dark, pupil, glint, whisker };
}

function addMesh(parent, geo, mat, shadow = true) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = shadow;
  mesh.receiveShadow = shadow;
  parent.add(mesh);
  return mesh;
}

function makeBlobGeometry(pos, scl, rot = null, seg = 26, rings = 18) {
  const geo = new THREE.SphereGeometry(1, seg, rings);
  if (rot) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot.x || 0, rot.y || 0, rot.z || 0));
    geo.applyQuaternion(q);
  }
  geo.scale(scl.x, scl.y, scl.z);
  if (pos) geo.translate(pos.x, pos.y, pos.z);
  return geo;
}

/** A sculpted ellipsoid, baked into parent-local space so vertex colours can be evaluated in place. */
function addBlob(parent, mat, pos, scl, rot = null, colorFn = null, seg = 26, rings = 18) {
  const geo = makeBlobGeometry(pos, scl, rot, seg, rings);
  if (mat.vertexColors) addColorAttribute(geo, colorFn || (() => [1, 1, 1]));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function solve2Bone(attach, target, L1, L2, bend, maxStretch = 1.06) {
  const delta = new THREE.Vector3().subVectors(target, attach);
  let dist = delta.length();
  if (dist < 0.0001) dist = 0.0001;
  let stretch = 1;
  const baseReach = L1 + L2;
  if (dist > baseReach) stretch = Math.min(maxStretch, dist / baseReach);
  const l1 = L1 * stretch;
  const l2 = L2 * stretch;
  const reach = l1 + l2;
  if (dist > reach) {
    delta.setLength(reach);
    dist = reach;
  }
  const dir = delta.clone().normalize();
  const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const perp = bend.clone().sub(dir.clone().multiplyScalar(bend.dot(dir)));
  if (perp.lengthSq() < 0.000001) perp.set(0, 0, 1);
  perp.normalize();
  const joint = attach.clone().addScaledVector(dir, a).addScaledVector(perp, h);
  const end = attach.clone().addScaledVector(dir, dist);
  return { joint, end, stretch };
}

function spline(keys, u) {
  let i = 0;
  while (i < keys.length - 2 && u > keys[i + 1][0]) i++;
  const p0 = keys[Math.max(0, i - 1)];
  const p1 = keys[i];
  const p2 = keys[i + 1];
  const p3 = keys[Math.min(keys.length - 1, i + 2)];
  const t = clamp((u - p1[0]) / (p2[0] - p1[0]), 0, 1);
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    2 * p1[1] +
    (-p0[1] + p2[1]) * t +
    (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
    (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
  );
}

// ---------------------------------------------------------------------------
// Colour fields
// ---------------------------------------------------------------------------
function bodyColor(x, y, z) {
  const top = smoothstep(1.44, 1.62, y);
  const belly = 1 - smoothstep(0.86, 1.10, y);
  const v = 0.95 + 0.06 * top - 0.085 * belly;
  return [v * 1.012, v, v * 0.985];
}

function limbColor(y, L, fadeStart, fadeEnd) {
  const t = clamp(-y / L, 0, 1);
  const k = 1 - 0.93 * smoothstep(fadeStart, fadeEnd, t);
  return [0.95 * k * 1.02, 0.95 * k, 0.95 * k * 0.97];
}

// ---------------------------------------------------------------------------
// Head profile: u runs 0 (poll) -> 1 (muzzle) along +Z; angle around the ring.
// Top line, bottom line and half-width are splined independently.
// ---------------------------------------------------------------------------
const HEAD_T = [
  [0.00, 0.102], [0.07, 0.138], [0.16, 0.160], [0.27, 0.148], [0.40, 0.118],
  [0.52, 0.096], [0.66, 0.082], [0.78, 0.076], [0.90, 0.070], [1.00, 0.050],
];
const HEAD_B = [
  [0.00, -0.086], [0.07, -0.146], [0.16, -0.188], [0.25, -0.196], [0.34, -0.176],
  [0.44, -0.130], [0.56, -0.086], [0.68, -0.068], [0.80, -0.068], [0.90, -0.076],
  [0.96, -0.072], [1.00, -0.052],
];
const HEAD_W = [
  [0.00, 0.072], [0.07, 0.098], [0.16, 0.120], [0.25, 0.118], [0.35, 0.102],
  [0.47, 0.086], [0.60, 0.078], [0.72, 0.072], [0.84, 0.070], [0.93, 0.074], [1.00, 0.056],
];

function headExp(u) {
  return 2.05 + 0.42 * smoothstep(0.35, 0.95, u);
}

function headSection(u) {
  const top = spline(HEAD_T, u);
  const bot = spline(HEAD_B, u);
  return { cy: (top + bot) * 0.5, h: (top - bot) * 0.5, w: spline(HEAD_W, u) };
}

function headPoint(u, ang, out = new THREE.Vector3()) {
  const { cy, h, w } = headSection(u);
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const ex = 2 / headExp(u);
  const sca = Math.sign(ca);
  const ssa = Math.sign(sa);
  const ox = sca * Math.pow(Math.abs(ca), ex);
  const oy = ssa * Math.pow(Math.abs(sa), ex);
  // Jowl mass: lower, lateral, behind the eye.
  const cheek = Math.exp(-Math.pow((u - 0.18) / 0.09, 2)) * Math.pow(Math.abs(ca), 2.4) * (0.25 + 0.75 * Math.max(0, -sa));
  // Slight brow fullness above the eye.
  const brow = Math.exp(-Math.pow((u - 0.24) / 0.07, 2)) * Math.max(0, sa) * 0.5;
  const x = ox * w + sca * 0.008 * cheek + sca * 0.004 * brow * Math.abs(ca);
  const y = cy + oy * h - 0.006 * cheek + 0.006 * brow;
  return out.set(x, y, u * HEAD_LENGTH);
}

function headNormal(u, ang) {
  const e = 0.002;
  const p = headPoint(u, ang);
  const pa = headPoint(Math.min(1, u + e), ang);
  const pb = headPoint(Math.max(0, u - e), ang);
  const pc = headPoint(u, ang + e);
  const pd = headPoint(u, ang - e);
  const du = pa.sub(pb);
  const da = pc.sub(pd);
  const n = new THREE.Vector3().crossVectors(du, da);
  if (n.lengthSq() < 1e-12) return new THREE.Vector3(Math.cos(ang), Math.sin(ang), 0).normalize();
  n.normalize();
  const br = headSection(u);
  const center = new THREE.Vector3(0, br.cy, u * HEAD_LENGTH);
  if (n.dot(p.clone().sub(center)) < 0) n.negate();
  return n;
}

function headColor(x, y, z) {
  let v = 1.0;
  v -= 0.14 * smoothstep(0.52, 0.70, z);
  if (y < -0.06) v -= 0.05 * smoothstep(-0.06, -0.16, y);
  if (y > 0.08) v += 0.035;
  return [v * 1.012, v, v * 0.985];
}

function buildSculptedHead() {
  const widthSegments = 84;
  const heightSegments = 54;
  const geo = new THREE.SphereGeometry(1, widthSegments, heightSegments);
  geo.rotateX(Math.PI / 2);
  geo.rotateZ(Math.PI / 2);
  const pos = geo.attributes.position;
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const rawX = pos.getX(i);
    const rawY = pos.getY(i);
    const rawZ = pos.getZ(i);
    const u = clamp((rawZ + 1) * 0.5, 0, 1);
    const rxy = Math.min(1, Math.hypot(rawX, rawY));
    const ang = Math.atan2(rawY, rawX);
    headPoint(u, ang, p);
    const cy = headSection(u).cy;
    pos.setXYZ(i, p.x * rxy, cy + (p.y - cy) * rxy, p.z);
  }
  geo.computeVertexNormals();
  const normal = geo.attributes.normal;
  const stride = widthSegments + 1;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (let iy = 0; iy <= heightSegments; iy++) {
    const left = iy * stride;
    const right = left + widthSegments;
    a.fromBufferAttribute(normal, left);
    b.fromBufferAttribute(normal, right);
    a.add(b).normalize();
    normal.setXYZ(left, a.x, a.y, a.z);
    normal.setXYZ(right, a.x, a.y, a.z);
  }
  geo.computeBoundingSphere();
  return geo;
}

// ---------------------------------------------------------------------------
// Torso ring from floor/ceiling silhouette and half-width.
// ---------------------------------------------------------------------------
function trunk(z, top, bot, rx, exp = 2.3, ridge = 0) {
  return {
    center: new THREE.Vector3(0, (top + bot) * 0.5, z),
    side: new THREE.Vector3(1, 0, 0),
    up: new THREE.Vector3(0, 1, 0),
    rx, ry: (top - bot) * 0.5, exp, ridge,
  };
}

function limbRings(L, stations, exp = 2.1) {
  return stations.map(([t, cz, rx, rz]) => ({
    center: new THREE.Vector3(0, -L * t, cz),
    side: new THREE.Vector3(1, 0, 0),
    up: new THREE.Vector3(0, 0, 1),
    rx, ry: rz, exp,
  }));
}

export class Horse {
  constructor(furTexture, coat = 'bay') {
    this.root = new THREE.Group();
    this.root.name = 'horse';
    this.body = new THREE.Group();
    this.root.add(this.body);

    this.mats = makeMaterials(furTexture);
    this.coatKey = coat;
    this.legs = [];
    this.ears = [];
    this.maneSections = [];
    this.tailClusters = [];
    this.time = 0;
    this.phase = 0;
    this.speed = 1;
    this.gaitName = 'idle';
    this.gaitDef = GAITS.idle;
    this.transition = 1;
    this.fromTargets = [];
    this.fromBob = 0;
    this.fromPitch = 0;
    this.fromRoll = 0;
    this.currentBob = 0;
    this.currentPitch = 0;
    this.currentRoll = 0;
    this.look = new THREE.Vector2();
    this.lookTarget = new THREE.Vector2();
    this.idleFactor = 1;
    this.reactionTime = 99;
    this.earTimers = [1.4, 3.1];
    this.earKick = [0, 0];

    this.buildTorso();
    this.buildNeckAndHead();
    this.buildMane();
    this.buildLegs();
    this.buildTail();
    this.setCoat(coat);

    this.legs.forEach((leg) => {
      leg.target = leg.rest.clone();
      this.fromTargets.push(leg.rest.clone());
    });
  }

  buildTorso() {
    const rings = [
      trunk(0.792, 1.232, 1.188, 0.012, 2.0),
      trunk(0.787, 1.272, 1.166, 0.046, 2.02),
      trunk(0.778, 1.326, 1.132, 0.082, 2.04),
      trunk(0.764, 1.388, 1.092, 0.122, 2.06),
      trunk(0.740, 1.455, 1.040, 0.164, 2.10),
      trunk(0.700, 1.530, 0.980, 0.206, 2.16),
      trunk(0.625, 1.590, 0.930, 0.254, 2.20, 0.004),
      trunk(0.535, 1.619, 0.898, 0.276, 2.26, 0.008),
      trunk(0.425, 1.611, 0.882, 0.286, 2.30, 0.010),
      trunk(0.300, 1.586, 0.868, 0.292, 2.33, 0.010),
      trunk(0.160, 1.562, 0.862, 0.296, 2.35, 0.010),
      trunk(0.010, 1.552, 0.868, 0.294, 2.35, 0.010),
      trunk(-0.140, 1.556, 0.885, 0.286, 2.34, 0.010),
      trunk(-0.290, 1.575, 0.925, 0.274, 2.32, 0.012),
      trunk(-0.430, 1.600, 0.985, 0.272, 2.30, 0.012),
      trunk(-0.560, 1.608, 1.060, 0.282, 2.28, 0.012),
      trunk(-0.690, 1.592, 1.130, 0.262, 2.26, 0.008),
      trunk(-0.810, 1.546, 1.195, 0.212, 2.22, 0.004),
      trunk(-0.910, 1.478, 1.240, 0.146, 2.15),
      trunk(-0.968, 1.418, 1.262, 0.092, 2.08),
      trunk(-0.996, 1.384, 1.282, 0.048, 2.02),
      trunk(-1.004, 1.358, 1.300, 0.012, 2.0),
    ];
    const geo = buildLoft(rings, 60, { capStart: true, capEnd: true, uScale: 3.2, vScale: 3.0 });
    addColorAttribute(geo, bodyColor);
    this.torso = addMesh(this.body, geo, this.mats.coatVC);
  }

  buildNeckAndHead() {
    const base = new THREE.Vector3(0, 1.16, 0.30);
    const tip = new THREE.Vector3(0, 2.085, 0.995);
    this.neckBase = base;
    this.neckTip = tip;
    const curve = new THREE.CatmullRomCurve3([
      base.clone(),
      new THREE.Vector3(0, 1.47, 0.520),
      new THREE.Vector3(0, 1.735, 0.695),
      new THREE.Vector3(0, 1.945, 0.850),
      tip.clone(),
    ], false, 'catmullrom', 0.5);
    this.neckCurve = curve;

    const stations = 30;
    const rings = [];
    const crests = [];
    for (let i = 0; i < stations; i++) {
      const t = i / (stations - 1);
      const center = curve.getPointAt(t).sub(base);
      const tangent = curve.getTangentAt(t).normalize();
      const dorsal = new THREE.Vector3(0, tangent.z, -tangent.y).normalize();
      const rx = 0.060 + 0.104 * Math.pow(1 - t, 1.25);
      const ry = 0.088 + 0.216 * Math.pow(1 - t, 1.12);
      rings.push({
        center, side: new THREE.Vector3(1, 0, 0), up: dorsal,
        rx, ry, exp: 2.15, ridge: 0.012 * (1 - t),
      });
      crests.push({
        point: center.clone().addScaledVector(dorsal, ry * 0.985),
        dorsal: dorsal.clone(), tangent, t, rx, ry,
      });
    }
    this.neckCrests = crests;
    const geo = buildLoft(rings, 48, { capStart: true, capEnd: true, uScale: 2.8, vScale: 3.4 });
    addColorAttribute(geo, (x, y) => {
      const v = 0.945 + 0.055 * smoothstep(0.0, 0.9, y);
      return [v * 1.012, v, v * 0.985];
    });
    this.neck = new THREE.Group();
    this.neck.position.copy(base);
    this.body.add(this.neck);
    addMesh(this.neck, geo, this.mats.coatVC);

    this.head = new THREE.Group();
    const faceDir = new THREE.Vector3(0, -Math.sin(HEAD_PITCH), Math.cos(HEAD_PITCH));
    this.head.position.copy(tip).sub(base).addScaledVector(faceDir, -0.072);
    this.head.rotation.x = HEAD_PITCH;
    this.neck.add(this.head);

    const headGeo = buildSculptedHead();
    addColorAttribute(headGeo, headColor);
    addMesh(this.head, headGeo, this.mats.coatVC);
    this.buildFace();
    this.buildEars();
  }

  buildFace() {
    const rng = mulberry32(61);
    const up = new THREE.Vector3(0, 1, 0);
    const fwd = new THREE.Vector3(0, 0, 1);

    // ---- Eyes: a small glossy globe set into a dark orbit, with coat-coloured lids.
    for (const side of [-1, 1]) {
      const ang = side > 0 ? 0.42 : Math.PI - 0.42;
      const uE = 0.30;
      const p = headPoint(uE, ang);
      const n = headNormal(uE, ang);
      const g = new THREE.Group();
      g.position.copy(p);
      g.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), n);
      this.head.add(g);

      // Dark socket / eyeliner shape, almost flush with the skin.
      addBlob(g, this.mats.dark, new THREE.Vector3(-0.006, -0.001, -0.002),
        new THREE.Vector3(0.009, 0.0195, 0.031), null, null, 22, 14);
      // Eyeball.
      addBlob(g, this.mats.eye, new THREE.Vector3(-0.0072, 0, 0),
        new THREE.Vector3(0.0160, 0.0160, 0.0160), null, null, 24, 16);
      // Iris and horizontal pupil.
      addBlob(g, this.mats.iris, new THREE.Vector3(0.0046, 0, 0.001),
        new THREE.Vector3(0.0052, 0.0102, 0.0114), null, null, 20, 12);
      addBlob(g, this.mats.pupil, new THREE.Vector3(0.0076, 0, 0.002),
        new THREE.Vector3(0.0030, 0.0040, 0.0088), null, null, 18, 10);
      // Catch light.
      addBlob(g, this.mats.glint, new THREE.Vector3(0.0062, 0.0084, 0.0070),
        new THREE.Vector3(0.0022, 0.0022, 0.0022), null, null, 10, 8);
      // Upper and lower lids in coat colour.
      addBlob(g, this.mats.coatVC, new THREE.Vector3(-0.0022, 0.0124, -0.001),
        new THREE.Vector3(0.0088, 0.0056, 0.0262), { z: side * 0.24 }, () => [0.97, 0.96, 0.94], 20, 12);
      addBlob(g, this.mats.coatVC, new THREE.Vector3(-0.0022, -0.0126, -0.002),
        new THREE.Vector3(0.0080, 0.0048, 0.0235), { z: side * -0.10 }, () => [0.97, 0.96, 0.94], 20, 12);
    }

    // ---- Muzzle: soft nose pad, lower lip, chin and flared nostrils.
    // Surface-accurate sampling of the sculpted head (the mesh rings collapse at the poles like a sphere).
    const skinPoint = (u, ang) => {
      const s = headSection(u);
      const pt = headPoint(u, ang);
      const k = Math.sqrt(Math.max(0, 1 - Math.pow(2 * u - 1, 2)));
      return new THREE.Vector3(pt.x * k, s.cy + (pt.y - s.cy) * k, pt.z);
    };
    const skinFrame = (u, ang) => {
      const e = 0.002;
      const p0 = skinPoint(u, ang);
      const du = skinPoint(Math.min(1, u + e), ang).sub(skinPoint(Math.max(0, u - e), ang));
      const da = skinPoint(u, ang + e).sub(skinPoint(u, ang - e));
      const n = new THREE.Vector3().crossVectors(du, da).normalize();
      const s = headSection(u);
      const c = new THREE.Vector3(0, s.cy, u * HEAD_LENGTH);
      if (n.dot(p0.clone().sub(c)) < 0) n.negate();
      return { pt: p0, n };
    };
    // Chin / lower lip fullness.
    addBlob(this.head, this.mats.coatVC, new THREE.Vector3(0, -0.046, 0.500),
      new THREE.Vector3(0.029, 0.013, 0.066), null, headColor);
    // Nose leather: soft muzzle pads with flared nostrils hugging the front of the nose.
    for (const side of [-1, 1]) {
      const ang = side > 0 ? -Math.PI / 2 + 0.70 : -Math.PI / 2 - 0.70;
      const { pt, n } = skinFrame(0.905, ang);
      const g = new THREE.Group();
      g.position.copy(pt).addScaledVector(n, 0.001);
      g.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), n);
      this.head.add(g);
      // Soft dark muzzle pad hugging the surface.
      addBlob(g, this.mats.muzzle, new THREE.Vector3(-0.001, 0, 0),
        new THREE.Vector3(0.014, 0.024, 0.030), null, null, 20, 14);
      // Flared nostril rim, tilted forward like a comma.
      const rim = addBlob(g, this.mats.muzzle, new THREE.Vector3(0.007, 0.004, 0.004),
        new THREE.Vector3(0.011, 0.014, 0.017), { x: side * 0.50, z: -side * 0.28 }, null, 18, 12);
      // Dark nostril opening.
      addBlob(g, this.mats.dark, new THREE.Vector3(0.0135, 0.001, 0.007),
        new THREE.Vector3(0.0055, 0.0078, 0.0118), { x: side * 0.55, z: -side * 0.42 }, null, 16, 10);
    }

    // Mouth line and philtrum, traced directly on the head surface bottom.
    const bottom = -Math.PI / 2;
    const onSkin = (u, ang, lift = 0.0012) => {
      const { pt, n } = skinFrame(u, ang);
      return pt.addScaledVector(n, lift);
    };
    const mouthPts = [];
    for (let k = -4; k <= 4; k++) {
      const f = k / 4;
      mouthPts.push(onSkin(0.862 + 0.042 * Math.abs(f), bottom + f * 0.78));
    }
    addMesh(this.head, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(mouthPts), 30, 0.0019, 5, false), this.mats.dark, false);
    const philPts = [];
    for (let k = 0; k <= 3; k++) philPts.push(onSkin(0.868 + k * 0.032, bottom, 0.0012));
    addMesh(this.head, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(philPts), 10, 0.0019, 4, false), this.mats.dark, false);

    // Whiskers on the muzzle.
    const pts = [];
    for (const side of [-1, 1]) {
      for (let i = 0; i < 8; i++) {
        const ang = side > 0 ? bottom + 0.92 + i * 0.055 : -Math.PI * 1.5 - 0.92 - i * 0.055;
        const wpt = onSkin(0.80 + rng() * 0.06, ang, 0.0005);
        pts.push(wpt.x, wpt.y, wpt.z);
        pts.push(wpt.x + side * (0.024 + rng() * 0.026), wpt.y + (rng() - 0.4) * 0.018, wpt.z + 0.004 + rng() * 0.012);
      }
    }
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const whiskers = new THREE.LineSegments(wg, this.mats.whisker);
    whiskers.raycast = () => {};
    this.head.add(whiskers);

    // ---- Forelock: rooted between the ears, sweeping over the forehead.
    const fore = new THREE.Group();
    this.head.add(fore);
    const strands = [];
    for (let i = 0; i < 64; i++) {
      const x = (rng() - 0.36) * 0.080;
      const bias = Math.max(0, x) * 0.70 + 0.012 + (rng() - 0.5) * 0.014;
      const len = 0.045 + rng() * 0.080;
      const lift = 0.003 + rng() * 0.010;
      const pts2 = [
        new THREE.Vector3(x * 0.25, 0.104, 0.036 + rng() * 0.008),
        new THREE.Vector3(x * 0.62 + 0.003, 0.150 + lift, 0.082 + rng() * 0.008),
        new THREE.Vector3(x * 0.95 + bias * 0.30, 0.160 + lift * 0.5, 0.126 + rng() * 0.008),
        new THREE.Vector3(x * 1.05 + bias * 0.80, 0.150 - len * 0.25, 0.160 + rng() * 0.012),
        new THREE.Vector3(x * 1.08 + bias * 1.50, 0.142 - len, 0.182 + rng() * 0.014),
      ];
      strands.push(buildStrand(pts2, 0.0058 + rng() * 0.0024, 0.0009, 4, 9, 0.56 + rng() * 0.36));
    }
    addMesh(fore, merge(strands), this.mats.mane, false);
    this.forelock = fore;
  }

  buildEars() {
    const rng = mulberry32(19);
    const EAR_LEN = 0.128;
    for (const side of [-1, 1]) {
      const group = new THREE.Group();
      group.position.set(side * 0.044, 0.104, 0.060);
      group.rotation.set(-0.08, side * 0.16, -side * 0.11);
      this.head.add(group);

      const rings = [];
      const inner = [];
      const N = 13;
      const earAt = (t) => {
        const zc = 0.032 * Math.pow(t, 1.8);
        const w = 0.0460 * Math.pow(1 - Math.pow(t, 1.35), 0.72) + 0.0032;
        const d = 0.0205 * Math.pow(1 - t, 0.8) + 0.0032;
        return { zc, w, d };
      };
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const { zc, w, d } = earAt(t);
        rings.push({
          center: new THREE.Vector3(0, EAR_LEN * t, zc),
          side: new THREE.Vector3(1, 0, 0), up: new THREE.Vector3(0, 0, 1),
          rx: w, ry: d, exp: 2.25,
        });
      }
      addMesh(group, buildLoft(rings, 20, { capStart: true, capEnd: true }), this.mats.coat);
      for (let i = 0; i <= 9; i++) {
        const t = 0.08 + 0.68 * (i / 9);
        const { zc, w, d } = earAt(t);
        inner.push({
          center: new THREE.Vector3(0, EAR_LEN * t, zc + d * 0.80),
          side: new THREE.Vector3(1, 0, 0), up: new THREE.Vector3(0, 0, 1),
          rx: w * 0.60, ry: 0.0036, exp: 2.0,
        });
      }
      addMesh(group, buildLoft(inner, 14, { capStart: true, capEnd: true }), this.mats.innerEar, false);

      // Wispy tuft at the base of the ear.
      const tuft = [];
      for (let i = 0; i < 8; i++) {
        const x = (rng() - 0.5) * 0.026;
        const pts = [
          new THREE.Vector3(x * 0.3, 0.010, 0.012),
          new THREE.Vector3(x * 0.8, 0.048, 0.026 + rng() * 0.008),
          new THREE.Vector3(x * 1.25 - side * 0.006, 0.066 + rng() * 0.034, 0.038 + rng() * 0.010),
        ];
        tuft.push(buildStrand(pts, 0.0042, 0.0009, 3, 5, 0.78 + rng() * 0.3));
      }
      addMesh(group, merge(tuft), this.mats.mane, false);

      this.ears.push({ group, side, baseX: -0.08, baseZ: -side * 0.11, baseY: side * 0.16 });
    }
  }

  buildMane() {
    const rng = mulberry32(53);
    const sections = 26;
    for (let s = 0; s < sections; s++) {
      const t = 0.035 + (s / (sections - 1)) * 0.935;
      const idx = Math.min(this.neckCrests.length - 1, Math.round(t * (this.neckCrests.length - 1)));
      const crest = this.neckCrests[idx];
      const group = new THREE.Group();
      group.position.copy(crest.point);
      this.neck.add(group);

      const strands = [];
      const rx = crest.rx;
      const ry = crest.ry;
      const taperLen = 0.72 + 0.38 * Math.sin(Math.PI * Math.min(1, t * 1.15));
      for (let i = 0; i < 46; i++) {
        const layer = i < 20 ? 0 : i < 38 ? 1 : 2;
        const z = (rng() - 0.5) * 0.118;
        const baseLen = layer === 0 ? 0.052 + rng() * 0.05 : layer === 1 ? 0.105 + rng() * 0.08 : 0.17 + rng() * 0.085;
        const len = baseLen * taperLen;
        const spread = (rng() - 0.30) * 0.085;
        const thick = (layer === 0 ? 0.0082 : 0.0078) + rng() * 0.0036;
        const phi = 0.46 + rng() * 0.50;
        const sx = rx * Math.pow(Math.sin(phi), 0.94) * 1.03;
        const sy = ry * (Math.pow(Math.cos(phi), 0.94) - 1) * 0.94;
        const wave = (rng() - 0.5) * 0.032;
        const z0 = z * (0.5 + 0.5 * rng());
        const pts = [
          new THREE.Vector3((rng() - 0.5) * 0.020 - 0.004, -0.020, z0 * 0.30),
          new THREE.Vector3(sx * 0.42, 0.002 + sy * 0.28, z0 * 0.55),
          new THREE.Vector3(sx * 0.93, sy + 0.000, z0 * 0.82),
          new THREE.Vector3(sx * 1.02 + spread * 0.30, sy - len * 0.36, z0 * 0.96),
          new THREE.Vector3(sx * 1.03 + spread * 0.80 + wave, sy - len * 0.70, z0 * 1.02),
          new THREE.Vector3(sx * 1.00 + spread * 1.10 + wave * 0.6, sy - len, z0 * 1.04 + (rng() - 0.5) * 0.028),
        ];
        strands.push(buildStrand(pts, thick, 0.0013, 4, 8, 0.50 + rng() * 0.36));
      }
      addMesh(group, merge(strands), this.mats.mane, false);
      this.maneSections.push(group);
    }
  }

  buildTail() {
    const tail = new THREE.Group();
    tail.position.set(0, 1.372, -0.968);
    this.body.add(tail);
    this.tail = tail;

    const corePts = [
      new THREE.Vector3(0, 0.022, 0.050),
      new THREE.Vector3(0, 0.046, -0.015),
      new THREE.Vector3(0, 0.040, -0.095),
      new THREE.Vector3(0, -0.010, -0.170),
      new THREE.Vector3(0, -0.085, -0.225),
      new THREE.Vector3(0, -0.170, -0.262),
      new THREE.Vector3(0, -0.270, -0.282),
      new THREE.Vector3(0, -0.370, -0.288),
    ];
    const radii = [0.036, 0.043, 0.045, 0.044, 0.040, 0.034, 0.026, 0.016];
    const rings = [];
    for (let i = 0; i < corePts.length; i++) {
      const next = corePts[Math.min(corePts.length - 1, i + 1)];
      const prev = corePts[Math.max(0, i - 1)];
      const tangent = next.clone().sub(prev).normalize();
      const up = new THREE.Vector3(0, tangent.z, -tangent.y).normalize();
      rings.push({
        center: corePts[i], side: new THREE.Vector3(1, 0, 0), up,
        rx: radii[i], ry: radii[i] * 0.86, exp: 2.1,
      });
    }
    const coreGeo = buildLoft(rings, 20, { capStart: true, capEnd: true });
    addColorAttribute(coreGeo, () => [0.60, 0.60, 0.60]);
    addMesh(tail, coreGeo, this.mats.mane);

    const rng = mulberry32(83);
    // Hair sleeves rooted along the dock so the tail hangs as one dense mass.
    const anchors = [
      { pos: [0, 0.034, 0.040], len: 0.86, n: 26 },
      { pos: [0, 0.048, 0.000], len: 0.83, n: 30 },
      { pos: [0, 0.040, -0.070], len: 0.80, n: 32 },
      { pos: [0, -0.004, -0.135], len: 0.74, n: 32 },
      { pos: [0, -0.068, -0.190], len: 0.68, n: 32 },
      { pos: [0, -0.145, -0.235], len: 0.60, n: 30 },
      { pos: [0, -0.235, -0.268], len: 0.52, n: 28 },
    ];
    for (const anchor of anchors) {
      const cluster = new THREE.Group();
      cluster.position.set(anchor.pos[0], anchor.pos[1], anchor.pos[2]);
      tail.add(cluster);
      const strands = [];
      for (let i = 0; i < anchor.n; i++) {
        const spread = (rng() - 0.5) * 0.205;
        const len = anchor.len * (0.88 + rng() * 0.18);
        const back = -0.012 - rng() * 0.040;
        const wave = (rng() - 0.5) * 0.055;
        const thick = 0.0088 + rng() * 0.0040;
        const zj = (rng() - 0.5) * 0.022;
        const pts = [
          new THREE.Vector3((rng() - 0.5) * 0.040, 0.012, 0.014 + zj * 0.4),
          new THREE.Vector3(spread * 0.22, -0.008, back * 0.08 - 0.010 + zj * 0.5),
          new THREE.Vector3(spread * 0.56 + wave * 0.2, -len * 0.22, back * 0.44 - 0.020 + zj),
          new THREE.Vector3(spread * 0.86 - wave * 0.35, -len * 0.54, back * 0.86 - 0.010 + zj),
          new THREE.Vector3(spread * 0.98 + wave * 0.7, -len * 0.82, back * 0.98 + zj * 0.6),
          new THREE.Vector3(spread + wave * 1.2, -len, back * 0.98 - rng() * 0.03),
        ];
        strands.push(buildStrand(pts, thick, 0.0013, 4, 11, 0.48 + rng() * 0.40));
      }
      addMesh(cluster, merge(strands), this.mats.mane, false);
      this.tailClusters.push(cluster);
    }
  }

  buildLegs() {
    const jointGeo = new THREE.SphereGeometry(1, 22, 16);
    // Hoof in its own frame: y=0 coronet, y=-0.116 ground, toe +Z, higher than wide.
    const hoofRings = [
      [0.004, 0.045, 0.050, 0.006],
      [0.000, 0.053, 0.060, 0.006],
      [-0.028, 0.058, 0.068, 0.004],
      [-0.062, 0.064, 0.077, 0.001],
      [-0.094, 0.068, 0.083, -0.002],
      [-0.116, 0.070, 0.087, -0.003],
    ].map(([y, rx, rz, zc]) => ({
      center: new THREE.Vector3(0, y, zc),
      side: new THREE.Vector3(1, 0, 0),
      up: new THREE.Vector3(0, 0, 1),
      rx, ry: rz, exp: 2.55,
    }));
    const hoofGeo = buildLoft(hoofRings, 26, { capStart: true, capEnd: true, uScale: 1.2, vScale: 1.2 });

    const pasternRings = [
      [0.014, 0.040, 0.046, -0.006],
      [-0.036, 0.037, 0.044, 0.022],
      [-0.078, 0.043, 0.050, 0.046],
      [-0.092, 0.046, 0.053, 0.054],
    ].map(([y, rx, rz, zc]) => ({
      center: new THREE.Vector3(0, y, zc),
      side: new THREE.Vector3(1, 0, 0),
      up: new THREE.Vector3(0, 0, 1),
      rx, ry: rz, exp: 2.2,
    }));
    const pasternGeo = buildLoft(pasternRings, 18, { capStart: true, capEnd: true, uScale: 1.2, vScale: 1.4 });

    const FRONT_L1 = 0.632, FRONT_L2 = 0.356, HIND_L1 = 0.895, LOWER = 0.356;

    // Forearm: elbow fullness behind, tapering to the knee; colour fades to black points.
    const frontUpperGeo = buildLimbLoft(FRONT_L1, [
      [0.00, -0.004, 0.068, 0.110],
      [0.11, -0.014, 0.084, 0.134],
      [0.22, -0.018, 0.080, 0.124],
      [0.38, 0.004, 0.072, 0.102],
      [0.55, 0.006, 0.060, 0.081],
      [0.74, 0.000, 0.051, 0.066],
      [0.88, -0.004, 0.048, 0.060],
      [1.00, -0.004, 0.047, 0.057],
    ], 22, 2.1, (x, y) => limbColor(y, FRONT_L1, 0.74, 0.99));

    // Hind limb: thigh pushing forward to the stifle, then the gaskin sweeping back to the hock.
    const hindUpperGeo = buildLimbLoft(HIND_L1, [
      [0.00, 0.000, 0.066, 0.118],
      [0.09, 0.042, 0.104, 0.188],
      [0.21, 0.078, 0.120, 0.214],
      [0.35, 0.078, 0.110, 0.186],
      [0.50, 0.040, 0.095, 0.142],
      [0.63, -0.006, 0.075, 0.104],
      [0.75, -0.036, 0.060, 0.082],
      [0.87, -0.050, 0.052, 0.068],
      [0.95, -0.052, 0.049, 0.064],
      [1.00, -0.045, 0.047, 0.060],
    ], 22, 2.1, (x, y) => limbColor(y, HIND_L1, 0.70, 0.97));

    // Cannon bone with tendon, knee to fetlock.
    const lowerGeo = buildLimbLoft(LOWER, [
      [0.00, 0.000, 0.045, 0.056],
      [0.10, -0.004, 0.042, 0.054],
      [0.40, -0.002, 0.039, 0.049],
      [0.75, 0.000, 0.038, 0.046],
      [0.93, 0.000, 0.040, 0.047],
      [1.00, 0.002, 0.039, 0.045],
    ], 18, 2.2, null);

    const common = {
      fetOff: new THREE.Vector3(0, 0.004, -0.004),
      fetScl: new THREE.Vector3(0.044, 0.049, 0.056),
      hoofGeo, pasternGeo, lowerGeo, jointGeo,
    };
    const defs = [
      {
        id: 'LF', side: 1, attach: new THREE.Vector3(0.158, 1.195, 0.470), restX: 0.185, restZ: 0.560,
        L1: FRONT_L1, L2: FRONT_L2, bend: new THREE.Vector3(0, 0, 1), swing: 0.35,
        upperGeo: frontUpperGeo, kneeOff: new THREE.Vector3(0, -0.004, 0.004),
        kneeScl: new THREE.Vector3(0.045, 0.060, 0.060),
      },
      {
        id: 'RF', side: -1, attach: new THREE.Vector3(-0.158, 1.195, 0.470), restX: -0.185, restZ: 0.560,
        L1: FRONT_L1, L2: FRONT_L2, bend: new THREE.Vector3(0, 0, 1), swing: 0.35,
        upperGeo: frontUpperGeo, kneeOff: new THREE.Vector3(0, -0.004, 0.004),
        kneeScl: new THREE.Vector3(0.045, 0.060, 0.060),
      },
      {
        id: 'LH', side: 1, attach: new THREE.Vector3(0.152, 1.435, -0.500), restX: 0.180, restZ: -0.665,
        L1: HIND_L1, L2: LOWER, bend: new THREE.Vector3(0, 0, -1), swing: 0.30,
        upperGeo: hindUpperGeo, kneeOff: new THREE.Vector3(0, -0.012, -0.026),
        kneeScl: new THREE.Vector3(0.044, 0.088, 0.060),
      },
      {
        id: 'RH', side: -1, attach: new THREE.Vector3(-0.152, 1.435, -0.500), restX: -0.180, restZ: -0.665,
        L1: HIND_L1, L2: LOWER, bend: new THREE.Vector3(0, 0, -1), swing: 0.30,
        upperGeo: hindUpperGeo, kneeOff: new THREE.Vector3(0, -0.012, -0.026),
        kneeScl: new THREE.Vector3(0.044, 0.088, 0.060),
      },
    ];

    for (const def of defs) {
      const upper = addMesh(this.root, def.upperGeo, this.mats.coatVC);
      const lower = addMesh(this.root, common.lowerGeo, this.mats.points);
      const knee = new THREE.Mesh(common.jointGeo, this.mats.points);
      knee.castShadow = knee.receiveShadow = true;
      this.root.add(knee);
      const fetlock = new THREE.Mesh(common.jointGeo, this.mats.points);
      fetlock.castShadow = fetlock.receiveShadow = true;
      this.root.add(fetlock);

      const hoof = new THREE.Group();
      this.root.add(hoof);
      addMesh(hoof, common.pasternGeo, this.mats.points);
      const hoofMesh = new THREE.Mesh(common.hoofGeo, this.mats.hoof);
      hoofMesh.position.set(0, -0.096, 0.056);
      hoofMesh.castShadow = hoofMesh.receiveShadow = true;
      hoof.add(hoofMesh);

      this.legs.push({
        ...def,
        ...common,
        upper, lower, knee, fetlock, hoof,
        rest: new THREE.Vector3(def.restX ?? def.attach.x, FOOT_Y, def.restZ),
        target: new THREE.Vector3(def.attach.x, FOOT_Y, def.restZ),
        prevP: 0,
        zOff: 0,
      });
    }
  }

  setCoat(key) {
    const c = COATS[key] || COATS.bay;
    this.coatKey = key;
    const white = new THREE.Color(0xffffff);
    for (const mat of [this.mats.coatVC, this.mats.coat]) {
      mat.color.setHex(c.coat);
      mat.sheenColor.setHex(c.coat).lerp(white, 0.34);
    }
    this.mats.points.color.setHex(c.points);
    this.mats.points.sheenColor.setHex(c.points).lerp(white, 0.36);
    this.mats.mane.color.setHex(c.mane);
    this.mats.mane.sheenColor.setHex(c.mane).lerp(white, 0.30);
    this.mats.hoof.color.setHex(c.hoof);
    this.mats.muzzle.color.setHex(c.muzzle);
    this.mats.innerEar.color.setHex(c.innerEar);
  }

  setGait(name) {
    if (!GAITS[name] || name === this.gaitName) return;
    this.gaitName = name;
    this.gaitDef = GAITS[name];
    this.transition = 0;
    this.fromTargets = this.legs.map((leg) => leg.target.clone());
    this.fromBob = this.currentBob;
    this.fromPitch = this.currentPitch;
    this.fromRoll = this.currentRoll;
  }

  setSpeed(v) {
    this.speed = clamp(v, 0.4, 1.8);
  }

  react() {
    this.reactionTime = 0;
    this.earKick[0] = Math.max(this.earKick[0], 0.7);
    this.earKick[1] = Math.max(this.earKick[1], 0.7);
  }

  update(dt, pointer) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    const gait = this.gaitDef;
    const moving = this.gaitName !== 'idle';

    this.phase = (this.phase + dt * gait.freq * this.speed) % 1;
    const w = this.phase * Math.PI * 2;
    const idleTarget = this.gaitName === 'idle' ? 1 : 0;
    this.idleFactor += (idleTarget - this.idleFactor) * Math.min(1, dt * 3);

    if (pointer) this.lookTarget.set(pointer.x, pointer.y);
    this.look.lerp(this.lookTarget, Math.min(1, dt * 2.2));

    this.reactionTime += dt;
    const rt = this.reactionTime;
    const rEnv = Math.exp(-rt * 2.1);
    const rToss = Math.sin(rt * 11.5) * rEnv;
    const rPerk = Math.exp(-rt * 3.2);

    let bob, pitch, roll;
    if (moving) {
      bob = gait.bob * Math.sin(w * gait.bobFreq + 0.75);
      pitch = gait.pitch * Math.sin(w * gait.bobFreq + 1.65);
      roll = gait.roll * Math.sin(w * 0.5 + 0.3);
    } else {
      bob = 0.0035 * Math.sin(this.time * 1.15);
      pitch = 0.0025 * Math.sin(this.time * 0.85);
      roll = 0.0045 * Math.sin(this.time * 0.52);
    }
    bob += rToss * 0.007;
    pitch += rToss * 0.009;
    const yaw = 0.0025 * Math.sin(this.time * 0.37) * this.idleFactor;

    const ease = this.transition < 1 ? easeInOut(this.transition) : 1;
    const bodyY = this.transition < 1 ? THREE.MathUtils.lerp(this.fromBob, bob, ease) : bob;
    const bodyPitch = this.transition < 1 ? THREE.MathUtils.lerp(this.fromPitch, pitch, ease) : pitch;
    const bodyRoll = this.transition < 1 ? THREE.MathUtils.lerp(this.fromRoll, roll, ease) : roll;
    this.currentBob = bodyY;
    this.currentPitch = bodyPitch;
    this.currentRoll = bodyRoll;
    if (this.transition < 1) this.transition = Math.min(1, this.transition + dt / 0.55);

    this.body.position.set(0, bodyY, 0);
    this.body.rotation.set(bodyPitch, yaw, bodyRoll);
    this.body.updateMatrix();

    const strikes = [];
    this.legs.forEach((leg, i) => {
      let target = this.footTarget(leg, gait);
      if (this.transition < 1) target = this.fromTargets[i].clone().lerp(target, ease);
      leg.target.copy(target);
      const p = ((this.phase + gait.offsets[leg.id]) % 1 + 1) % 1;
      if (moving && p < leg.prevP - 0.4) {
        strikes.push({
          position: new THREE.Vector3(leg.target.x, 0.012, leg.target.z + 0.03),
          strength: gait.dust,
        });
      }
      leg.prevP = p;
      this.poseLeg(leg, target);
    });

    const headBob = moving ? gait.headBob * Math.sin(w * gait.bobFreq + 0.2) : 0;
    const lookX = this.look.x * this.idleFactor;
    const lookY = this.look.y * this.idleFactor;
    const idleNod = (0.012 * Math.sin(this.time * 0.65) + 0.006 * Math.sin(this.time * 1.37)) * this.idleFactor;
    const gaitNeck = moving ? -gait.headBob * 0.22 * Math.sin(w * gait.bobFreq + 0.9) : 0;

    this.neck.rotation.x = gaitNeck - rToss * 0.045 + idleNod * 0.5;
    this.neck.rotation.y = lookX * 0.085 + 0.015 * Math.sin(this.time * 0.41) * this.idleFactor;
    this.neck.rotation.z = 0.012 * Math.sin(this.time * 0.31) * this.idleFactor;

    this.head.rotation.x = HEAD_PITCH + headBob + idleNod + rToss * 0.20 - lookY * 0.06;
    this.head.rotation.y = lookX * 0.30 + 0.02 * Math.sin(this.time * 0.53) * this.idleFactor;
    this.head.rotation.z = -lookX * 0.055 + 0.008 * Math.sin(this.time * 0.7) * this.idleFactor;

    for (let i = 0; i < this.ears.length; i++) {
      const ear = this.ears[i];
      this.earTimers[i] -= dt;
      if (this.earTimers[i] <= 0) {
        this.earTimers[i] = 1.6 + Math.random() * 5.0;
        this.earKick[i] = 1;
      }
      this.earKick[i] *= Math.exp(-dt * 7.5);
      const kick = this.earKick[i];
      ear.group.rotation.x = ear.baseX - rPerk * 0.16 + kick * 0.18 * Math.sin(this.time * 38 + i);
      ear.group.rotation.z = ear.baseZ + kick * 0.10 * ear.side;
      ear.group.rotation.y = ear.baseY + kick * 0.06 * Math.sin(this.time * 31 + i * 2);
    }

    for (let i = 0; i < this.maneSections.length; i++) {
      const g = this.maneSections[i];
      g.rotation.z = Math.sin(this.time * 1.2 + i * 0.75) * 0.014 + headBob * 0.14;
      g.rotation.x = Math.sin(this.time * 0.9 + i * 0.5) * 0.008 - rToss * 0.02;
    }
    this.forelock.rotation.x = Math.sin(this.time * 1.1) * 0.012 + rToss * 0.05;
    const tailLift = moving ? gait.dust * 0.012 : 0;
    this.tail.rotation.x = -0.04 + tailLift + Math.sin(this.time * 0.55) * 0.022 + rToss * 0.05;
    this.tail.rotation.y = Math.sin(this.time * 0.8) * 0.085 + Math.sin(this.time * 1.9) * 0.022;
    this.tail.rotation.z = Math.sin(this.time * 0.47) * 0.025;
    this.tailClusters.forEach((c, i) => {
      c.rotation.z = Math.sin(this.time * 1.3 + i * 1.9) * 0.028;
      c.rotation.x = Math.sin(this.time * 1.05 + i * 1.2) * 0.018;
    });

    this.root.updateMatrixWorld(true);
    return strikes;
  }

  footTarget(leg, gait) {
    if (gait.duty >= 1 || gait.stride <= 0) {
      leg.zOff = 0;
      return leg.rest.clone();
    }
    const p = ((this.phase + gait.offsets[leg.id]) % 1 + 1) % 1;
    let zOff;
    let lift = 0;
    if (p < gait.duty) {
      const s = p / gait.duty;
      zOff = gait.stride * (0.5 - s);
    } else {
      const s = (p - gait.duty) / (1 - gait.duty);
      zOff = gait.stride * (-0.5 + s);
      lift = gait.lift * Math.pow(Math.sin(Math.PI * s), 1.35);
    }
    leg.zOff = zOff;
    return new THREE.Vector3(leg.rest.x, leg.rest.y + lift, leg.rest.z + zOff);
  }

  poseLeg(leg, target) {
    const attach = leg.attach.clone();
    attach.z += leg.swing * leg.zOff;
    attach.applyMatrix4(this.body.matrix);
    const solved = solve2Bone(attach, target, leg.L1, leg.L2, leg.bend, 1.06);
    const stretch = solved.stretch;
    const thin = 1 + (stretch - 1) * 0.4;
    orientBone(leg.upper, attach, solved.joint);
    leg.upper.scale.set(thin, stretch, thin);
    orientBone(leg.lower, solved.joint, solved.end);
    leg.lower.scale.set(thin, stretch, thin);
    leg.knee.position.copy(solved.joint).add(leg.kneeOff);
    leg.knee.scale.copy(leg.kneeScl);
    leg.fetlock.position.copy(solved.end).add(leg.fetOff);
    leg.fetlock.scale.copy(leg.fetScl);
    leg.hoof.position.copy(solved.end);
    const p = ((this.phase + this.gaitDef.offsets[leg.id]) % 1 + 1) % 1;
    let swingPitch = 0;
    if (this.gaitName !== 'idle' && p > this.gaitDef.duty) {
      const s = (p - this.gaitDef.duty) / (1 - this.gaitDef.duty);
      swingPitch = -0.34 * Math.sin(Math.PI * s);
    }
    leg.hoof.rotation.x = swingPitch;
  }
}

/** Limb loft along local -Y: stations are [t, zOffset, rx, rz]. */
function buildLimbLoft(L, stations, radial, exp, colorFn) {
  const rings = limbRings(L, stations, exp);
  const geo = buildLoft(rings, radial, { capStart: true, capEnd: true, uScale: 1.4, vScale: 2.4 });
  if (colorFn) addColorAttribute(geo, colorFn);
  return geo;
}