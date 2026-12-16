import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Horse } from './horse.js';
import { createWorld } from './world.js';
import { makeFurTexture } from './utils.js';

const canvas = document.querySelector('#stage');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xd9c7ab);

const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.08, 600);
const HOME = new THREE.Vector3(3.45, 1.92, 4.75);
const TARGET = new THREE.Vector3(0, 1.08, 0.10);
camera.position.copy(HOME);

const controls = new OrbitControls(camera, canvas);
controls.target.copy(TARGET);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.rotateSpeed = 0.72;
controls.zoomSpeed = 0.8;
controls.panSpeed = 0.7;
controls.minDistance = 1.35;
controls.maxDistance = 9.5;
controls.minPolarAngle = 0.12;
controls.maxPolarAngle = Math.PI * 0.485;
controls.autoRotateSpeed = 0.55;
controls.update();

const world = createWorld(scene, renderer, camera);

const fur = makeFurTexture(renderer);
const horse = new Horse(fur, 'bay');
scene.add(horse.root);
window.__equus = { scene, camera, controls, horse, world, renderer, THREE };

let currentGait = 'idle';
horse.setGait(currentGait);
horse.setSpeed(1);

world.resize(window.innerWidth, window.innerHeight);

// ---------- UI ----------
const gaitButtons = [...document.querySelectorAll('[data-gait]')];
const coatButtons = [...document.querySelectorAll('[data-coat]')];
const tempo = document.querySelector('#tempo');
const tempoOut = document.querySelector('#tempo-out');
const orbitToggle = document.querySelector('#orbit-toggle');
const hint = document.querySelector('#hint');

function setGait(name) {
  currentGait = name;
  horse.setGait(name);
  gaitButtons.forEach((b) => {
    const active = b.dataset.gait === name;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

gaitButtons.forEach((button) => {
  button.addEventListener('click', () => setGait(button.dataset.gait));
});

coatButtons.forEach((button) => {
  button.addEventListener('click', () => {
    horse.setCoat(button.dataset.coat);
    coatButtons.forEach((b) => {
      const active = b === button;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  });
});

tempo.addEventListener('input', () => {
  const v = parseFloat(tempo.value);
  horse.setSpeed(v);
  tempoOut.textContent = v.toFixed(1) + '×';
});

let autoOrbit = false;
function setAutoOrbit(on) {
  autoOrbit = on;
  controls.autoRotate = on;
  orbitToggle.classList.toggle('on', on);
  orbitToggle.setAttribute('aria-pressed', on ? 'true' : 'false');
  orbitToggle.querySelector('span').textContent = on ? 'on' : 'off';
}
orbitToggle.addEventListener('click', () => setAutoOrbit(!autoOrbit));

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  const map = { '1': 'idle', '2': 'walk', '3': 'trot', '4': 'canter', '5': 'gallop' };
  if (map[e.key]) setGait(map[e.key]);
  if (e.key.toLowerCase() === 'r') {
    camera.position.copy(HOME);
    controls.target.copy(TARGET);
    controls.update();
  }
  if (e.key.toLowerCase() === 'o') setAutoOrbit(!autoOrbit);
});

// ---------- Pointer interaction ----------
const pointer = new THREE.Vector2();
const raycaster = new THREE.Raycaster();
let downPos = null;
let hintTimer = null;

function updatePointer(e) {
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
}

canvas.addEventListener('pointermove', (e) => {
  updatePointer(e);
  if (hintTimer === null) {
    hintTimer = window.setTimeout(() => {
      hint.style.opacity = '0.25';
    }, 5000);
  }
});

canvas.addEventListener('pointerleave', () => {
  pointer.set(0, 0);
});

canvas.addEventListener('pointerdown', (e) => {
  downPos = { x: e.clientX, y: e.clientY };
});

canvas.addEventListener('pointerup', (e) => {
  if (!downPos) return;
  const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
  downPos = null;
  if (moved > 5) return;
  updatePointer(e);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObject(horse.root, true);
  if (hits.length > 0) {
    horse.react();
    hint.style.opacity = '0.55';
  }
});

// ---------- Loop ----------
const clock = new THREE.Clock();
let firstFrame = true;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  const strikes = horse.update(dt, pointer);
  for (const strike of strikes) {
    world.spawnDust(strike.position, strike.strength);
  }
  world.update(dt);
  controls.update();
  renderer.render(scene, camera);

  if (firstFrame) {
    firstFrame = false;
    requestAnimationFrame(() => {
      document.querySelector('#loading').classList.add('hidden');
    });
  }
}
animate();

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
  world.resize(w, h);
});
