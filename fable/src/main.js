// Punto de entrada: escena Three.js, cámara en tercera persona, bucle de
// juego y reglas (entrar/salir de vehículos, daño, dinero, muerte/respawn).

import * as THREE from 'three';
import { CONFIG, gridLine } from './config.js';
import { Input } from './input.js';
import { Physics } from './physics.js';
import { buildCity } from './city.js';
import { Player } from './player.js';
import { TrafficSystem } from './traffic.js';
import { PedSystem } from './pedestrians.js';
import { HUD } from './hud.js';
import { WeaponSystem, WEAPONS } from './weapons.js';
import { unlockAudio, playPickup } from './audio.js';

// ----------------------------- Escena base -----------------------------
const container = document.getElementById('game-container');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fb8d8);
scene.fog = new THREE.Fog(0x8fb8d8, 120, 340);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 700);

const hemi = new THREE.HemisphereLight(0xcfe5ff, 0x54634d, 1.25);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff3d8, 1.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 10;
sun.shadow.camera.far = 220;
sun.shadow.camera.left = -70;
sun.shadow.camera.right = 70;
sun.shadow.camera.top = 70;
sun.shadow.camera.bottom = -70;
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);

// ----------------------------- Mundo -----------------------------
const input = new Input(renderer.domElement);
const physics = new Physics();
const city = buildCity(scene, physics, renderer.capabilities.getMaxAnisotropy());
const player = new Player(scene);
player.spawn(gridLine(4) + 10, gridLine(4) + 10);
const traffic = new TrafficSystem(scene, city.rand);
const peds = new PedSystem(scene, city.rand);
const hud = new HUD(city.minimapImage);
const weapons = new WeaponSystem(scene, physics, city.rand);

// El audio necesita un gesto del usuario para activarse
window.addEventListener('pointerdown', unlockAudio);
window.addEventListener('keydown', unlockAudio);

// ----------------------------- Dinero recogible -----------------------------
const pickups = [];
{
  const geo = new THREE.CylinderGeometry(0.5, 0.5, 0.12, 12);
  geo.rotateX(Math.PI / 2);
  const mat = new THREE.MeshLambertMaterial({ color: 0x3ecf5e, emissive: 0x0a4d1c });
  const rand = city.rand;
  for (let i = 0; i < CONFIG.MONEY_PICKUPS; i++) {
    const mesh = new THREE.Mesh(geo, mat);
    placePickup(mesh, rand);
    scene.add(mesh);
    pickups.push(mesh);
  }
}

function placePickup(mesh, rand) {
  const NB = CONFIG.GRID_LINES - 1;
  const i = Math.floor(rand() * NB), j = Math.floor(rand() * NB);
  const size = CONFIG.CELL - 20;
  const edge = Math.floor(rand() * 4);
  const t = rand() * size;
  const minX = gridLine(i) + 10, minZ = gridLine(j) + 10;
  let x, z;
  if (edge === 0) { x = minX + t; z = minZ; }
  else if (edge === 1) { x = minX + size; z = minZ + t; }
  else if (edge === 2) { x = minX + t; z = minZ + size; }
  else { x = minX; z = minZ + t; }
  mesh.position.set(x, 0.8, z);
  mesh.visible = true;
}

// ----------------------------- Dinero soltado por peatones -----------------------------
const droppedCash = [];
{
  const geo = new THREE.CylinderGeometry(0.35, 0.35, 0.1, 10);
  const mat = new THREE.MeshLambertMaterial({ color: 0x9fe07a, emissive: 0x0a3d14 });
  for (let i = 0; i < 12; i++) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    scene.add(mesh);
    droppedCash.push(mesh);
  }
}

function dropCash(x, z) {
  const mesh = droppedCash.find((m) => !m.visible) || droppedCash[0];
  mesh.position.set(x, 0.3, z);
  mesh.visible = true;
}

function collectDroppedCash() {
  const pos = player.inCar ? player.inCar.position : player.position;
  const radius = player.inCar ? 2.6 : 1.4;
  for (const m of droppedCash) {
    if (!m.visible) continue;
    const dx = m.position.x - pos.x;
    const dz = m.position.z - pos.z;
    if (dx * dx + dz * dz < radius * radius) {
      m.visible = false;
      player.money += 20;
      playPickup(980);
      hud.bigMessage('+$20');
    }
  }
}

// ----------------------------- Cámara -----------------------------
let camYaw = Math.PI;          // detrás del jugador al empezar
let camPitch = 0.42;
const camPos = new THREE.Vector3();
const camTarget = new THREE.Vector3();

function updateCamera(dt) {
  const drag = input.consumeMouse();
  camYaw -= drag.x * 0.006;
  camPitch = Math.min(1.1, Math.max(0.12, camPitch + drag.y * 0.004));

  // Auto-alineado suave detrás del jugador / coche cuando no se arrastra
  if (!input.dragging) {
    const targetYaw = player.inCar ? player.inCar.heading : player.heading;
    const moving = player.inCar ? Math.abs(player.inCar.speed) > 1 : player.speed > 0.5;
    if (moving) {
      let diff = targetYaw - camYaw;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      const rate = player.inCar ? 2.2 : 1.0;
      camYaw += diff * Math.min(1, dt * rate);
    }
  }

  const focus = player.inCar ? player.inCar.position : player.position;
  const dist = player.inCar ? 11.5 : 7.5;
  const dxz = dist * Math.cos(camPitch);
  const h = dist * Math.sin(camPitch) + 1.6;
  camPos.set(
    focus.x - Math.sin(camYaw) * dxz,
    h,
    focus.z - Math.cos(camYaw) * dxz
  );
  // Lerp exponencial para suavidad
  const k = 1 - Math.pow(0.0001, dt);
  camera.position.lerp(camPos, k);
  camTarget.set(focus.x, focus.y + 1.7, focus.z);
  camera.lookAt(camTarget);
}

// ----------------------------- Reglas de juego -----------------------------
let gameMinutes = 8 * 60;
let dead = false;
let deathTimer = 0;
let hitCooldown = 0;
let wanted = 0;                 // nivel de búsqueda 0..3 (decae con el tiempo)

function onPedKilled(x, z) {
  dropCash(x, z);
  wanted = Math.min(3, wanted + 0.75);
}

function tryEnterExitCar() {
  if (player.inCar) {
    const car = player.inCar;
    if (Math.abs(car.speed) > 8) return;             // demasiado rápido para bajarse
    car.speed = 0;
    car.mode = 'parked';
    // Bajarse por el lado izquierdo del coche
    const f = car.forwardVec();
    const ex = car.position.x + f.z * 2.3;
    const ez = car.position.z - f.x * 2.3;
    const res = physics.resolveCircle(ex, ez, CONFIG.PLAYER_RADIUS);
    player.group.position.set(res.x, 0, res.z);
    player.group.visible = true;
    player.inCar = null;
  } else {
    const car = traffic.nearestCar(player.position.x, player.position.z, CONFIG.ENTER_DISTANCE);
    if (!car || Math.abs(car.speed) > 4) return;
    car.mode = 'player';
    car.speed = 0;
    car.turn = null;
    player.inCar = car;
    player.group.visible = false;
    hud.bigMessage('Vehículo robado');
  }
}

function updatePrompts() {
  if (player.inCar) {
    hud.setPrompt(Math.abs(player.inCar.speed) < 8 ? 'Pulsa <b>E</b> para salir' : null);
    return;
  }
  const car = traffic.nearestCar(player.position.x, player.position.z, CONFIG.ENTER_DISTANCE);
  hud.setPrompt(car && Math.abs(car.speed) <= 4 ? 'Pulsa <b>E</b> para entrar al vehículo' : null);
}

function checkRunOver(dt) {
  hitCooldown = Math.max(0, hitCooldown - dt);
  if (player.inCar || hitCooldown > 0) return;
  for (const car of traffic.cars) {
    if (Math.abs(car.speed) < 6) continue;
    const dx = player.position.x - car.position.x;
    const dz = player.position.z - car.position.z;
    if (dx * dx + dz * dz < 2.0 * 2.0) {
      player.damage(CONFIG.CAR_HIT_DAMAGE, car.position.x, car.position.z);
      hitCooldown = 1.0;
      break;
    }
  }
}

function die() {
  dead = true;
  deathTimer = 3;
  hud.showDeath(true);
  const lost = Math.min(player.money, 100);
  player.money -= lost;
}

function respawn() {
  dead = false;
  hud.showDeath(false);
  if (player.inCar) {
    player.inCar.mode = 'parked';
    player.inCar.speed = 0;
    player.inCar = null;
    player.group.visible = true;
  }
  player.spawn(gridLine(4) + 10, gridLine(4) + 10);
  camYaw = Math.PI;
  wanted = 0;
}

function collectPickups() {
  const pos = player.inCar ? player.inCar.position : player.position;
  const radius = player.inCar ? 2.6 : 1.6;
  for (const pk of pickups) {
    if (!pk.visible) continue;
    const dx = pk.position.x - pos.x;
    const dz = pk.position.z - pos.z;
    if (dx * dx + dz * dz < radius * radius) {
      pk.visible = false;
      player.money += CONFIG.MONEY_VALUE;
      playPickup(880);
      hud.bigMessage('+$' + CONFIG.MONEY_VALUE);
      setTimeout(() => placePickup(pk, Math.random), 100);
    }
  }
}

// ----------------------------- Bucle principal -----------------------------
const clock = new THREE.Clock();

function tick() {
  requestAnimationFrame(tick);
  const dt = Math.min(clock.getDelta(), 0.05);
  gameMinutes += dt * 1.2;

  if (input.justPressed('KeyH')) hud.toggleHelp();

  if (!dead) {
    if (input.justPressed('KeyE')) tryEnterExitCar();

    if (player.inCar) {
      player.inCar.updatePlayer(dt, input, physics);
      const p = player.inCar.position;
      player.group.position.set(p.x, 0, p.z);   // el jugador "viaja" con el coche
    } else {
      player.update(dt, input, camYaw, physics);
    }

    weapons.update(dt, player, input, peds, onPedKilled);
    const picked = weapons.collectPickups(player);
    if (picked) {
      playPickup(660);
      hud.bigMessage(WEAPONS[picked].name + ' +' + WEAPONS[picked].pickupAmmo);
    }

    traffic.update(dt, physics, player.inCar ? null : player.position);
    const runOver = peds.update(dt, physics, traffic.cars, weapons.shotThreats);
    if (runOver > 0) wanted = Math.min(3, wanted + runOver * 0.75);
    checkRunOver(dt);
    collectPickups();
    collectDroppedCash();
    updatePrompts();

    if (player.health <= 0) die();
  } else {
    deathTimer -= dt;
    traffic.update(dt, physics, null);
    peds.update(dt, physics, traffic.cars);
    hud.setPrompt(null);
    if (deathTimer <= 0) respawn();
  }

  wanted = Math.max(0, wanted - dt / 18);

  // Animación de los recogibles
  const t = clock.elapsedTime;
  for (const pk of pickups) {
    if (!pk.visible) continue;
    pk.rotation.y = t * 2;
    pk.position.y = 0.8 + Math.sin(t * 3 + pk.position.x) * 0.15;
  }

  // El sol (y su sombra) siguen al jugador
  const focus = player.inCar ? player.inCar.position : player.position;
  sun.position.set(focus.x + 45, 80, focus.z + 30);
  sun.target.position.set(focus.x, 0, focus.z);

  updateCamera(dt);
  hud.update(dt, player, player.inCar, gameMinutes, traffic.cars, pickups,
             weapons.pickups, wanted, WEAPONS);

  renderer.render(scene, camera);
  input.endFrame();
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

tick();
