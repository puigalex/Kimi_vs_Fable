// ============================================================
// Arranque: renderer WebGL, escena, luces, bucle principal,
// gestión de pantalla de inicio / pausa (pointer lock).
// ============================================================
import * as THREE from 'three';
import { buildWorld } from './world.js';
import { Input } from './input.js';
import { CameraRig } from './camera.js';
import { HUD } from './hud.js';
import { Game } from './game.js';

// ---------- Renderer ----------
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

// ---------- Escena ----------
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b5d8);
scene.fog = new THREE.Fog(0x87b5d8, 90, 340);

const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x54503f, 1.0);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2d8, 1.6);
sun.position.set(90, 140, 50);
scene.add(sun);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 600);

// ---------- Módulos ----------
const world = buildWorld(scene);
const input = new Input(canvas);
const rig = new CameraRig(camera);
const hud = new HUD(world);
const game = new Game(scene, world, input, rig, hud);
window.__game = game; // gancho de depuración / pruebas

// ---------- Inicio / pausa ----------
const overlay = document.getElementById('overlay');
const startBtn = document.getElementById('startbtn');
let started = false;
let paused = false;

function play() {
  started = true;
  paused = false;
  overlay.classList.add('hidden');
  hud.show();
  input.requestLock();
}

startBtn.addEventListener('click', play);

input.onLockChange = (locked) => {
  if (!locked && started) {
    paused = true;
    startBtn.textContent = '▶  SEGUIR JUGANDO';
    overlay.classList.remove('hidden');
  } else if (locked) {
    paused = false;
    overlay.classList.add('hidden');
  }
};

// Pausa con Escape cuando no hay pointer lock (modo arrastre)
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && started && !paused && !input.pointerLocked) {
    paused = true;
    startBtn.textContent = '▶  SEGUIR JUGANDO';
    overlay.classList.remove('hidden');
  }
});

// ---------- Resize ----------
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- Bucle ----------
const clock = new THREE.Clock();
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (started && !paused) game.update(dt);
  renderer.render(scene, camera);
}
loop();
