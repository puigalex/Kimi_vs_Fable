// Sistema de armas: recogibles de pistola/subfusil por las aceras, disparo
// con auto-apuntado estilo GTA clásico (al peatón más cercano en el cono
// frontal, con línea de visión), trazadoras, fogonazo y sonido.

import * as THREE from 'three';
import { CONFIG, gridLine } from './config.js';
import { playShot } from './audio.js';

export const WEAPONS = {
  pistol: { name: 'Pistola', interval: 0.34, range: 32, auto: false, pickupAmmo: 12, key: 'Digit2' },
  smg:    { name: 'Subfusil', interval: 0.09, range: 26, auto: true, pickupAmmo: 30, key: 'Digit3' },
};

const AIM_CONE_COS = Math.cos((55 * Math.PI) / 180);
const PICKUP_RESPAWN = 25;   // segundos

function randomSidewalkSpot(rand) {
  const NB = CONFIG.GRID_LINES - 1;
  const i = Math.floor(rand() * NB), j = Math.floor(rand() * NB);
  const size = CONFIG.CELL - 20;
  const edge = Math.floor(rand() * 4);
  const t = rand() * size;
  const minX = gridLine(i) + 10, minZ = gridLine(j) + 10;
  if (edge === 0) return { x: minX + t, z: minZ };
  if (edge === 1) return { x: minX + size, z: minZ + t };
  if (edge === 2) return { x: minX + t, z: minZ + size };
  return { x: minX, z: minZ + t };
}

// Icono flotante de arma: silueta en L hecha con dos cajas
function makeWeaponMesh(type) {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({
    color: type === 'pistol' ? 0x3a3d46 : 0x1c1e24,
    emissive: 0x11131a,
  });
  const slide = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, type === 'pistol' ? 0.8 : 1.1), mat);
  slide.position.y = 0.1;
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.45, 0.2), mat);
  grip.position.set(0, -0.15, type === 'pistol' ? -0.25 : -0.35);
  g.add(slide, grip);
  // Aro luminoso bajo el arma para que se vea de lejos
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.75, 0.06, 8, 20),
    new THREE.MeshBasicMaterial({ color: 0xffa63e })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -0.55;
  g.add(ring);
  return g;
}

export class WeaponSystem {
  constructor(scene, physics, rand) {
    this.scene = scene;
    this.physics = physics;
    this.rand = rand;
    this.cooldown = 0;
    this.shotThreats = [];       // posiciones de disparos de este frame (asustan peatones)

    // --- Recogibles de armas ---
    this.pickups = [];
    const spawn = (type, n) => {
      for (let i = 0; i < n; i++) {
        const mesh = makeWeaponMesh(type);
        const spot = randomSidewalkSpot(rand);
        mesh.position.set(spot.x, 1.0, spot.z);
        scene.add(mesh);
        this.pickups.push({ type, mesh, respawnIn: 0 });
      }
    };
    spawn('pistol', 4);
    spawn('smg', 3);

    // --- Pools de efectos ---
    this.tracers = [];
    const tracerGeo = new THREE.BoxGeometry(0.05, 0.05, 1);
    tracerGeo.translate(0, 0, 0.5);   // origen en un extremo
    const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.9 });
    for (let i = 0; i < 10; i++) {
      const mesh = new THREE.Mesh(tracerGeo, tracerMat.clone());
      mesh.visible = false;
      scene.add(mesh);
      this.tracers.push({ mesh, ttl: 0 });
    }
    this.flash = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.22, 0),
      new THREE.MeshBasicMaterial({ color: 0xffd166 })
    );
    this.flash.visible = false;
    scene.add(this.flash);
    this.flashTtl = 0;
  }

  // Recoger armas (a pie): devuelve el tipo recogido o null
  collectPickups(player) {
    if (player.inCar) return null;
    for (const pk of this.pickups) {
      if (pk.respawnIn > 0) continue;
      const dx = pk.mesh.position.x - player.position.x;
      const dz = pk.mesh.position.z - player.position.z;
      if (dx * dx + dz * dz < 1.7 * 1.7) {
        player.ammo[pk.type] += WEAPONS[pk.type].pickupAmmo;
        if (player.currentWeapon === 'none') player.currentWeapon = pk.type;
        pk.mesh.visible = false;
        pk.respawnIn = PICKUP_RESPAWN;
        return pk.type;
      }
    }
    return null;
  }

  switchWeapon(player, input) {
    if (input.justPressed('Digit1')) player.currentWeapon = 'none';
    for (const [type, def] of Object.entries(WEAPONS)) {
      if (input.justPressed(def.key) && player.ammo[type] > 0) player.currentWeapon = type;
    }
  }

  update(dt, player, input, peds, onPedKilled) {
    this.shotThreats.length = 0;
    this.cooldown = Math.max(0, this.cooldown - dt);

    // Animación de recogibles
    const t = performance.now() / 1000;
    for (const pk of this.pickups) {
      if (pk.respawnIn > 0) {
        pk.respawnIn -= dt;
        if (pk.respawnIn <= 0) {
          const spot = randomSidewalkSpot(this.rand);
          pk.mesh.position.set(spot.x, 1.0, spot.z);
          pk.mesh.visible = true;
        }
        continue;
      }
      pk.mesh.rotation.y = t * 1.8;
      pk.mesh.position.y = 1.0 + Math.sin(t * 2.5 + pk.mesh.position.x) * 0.12;
    }

    // Efectos
    for (const tr of this.tracers) {
      if (tr.ttl > 0) {
        tr.ttl -= dt;
        tr.mesh.material.opacity = Math.max(0, tr.ttl / 0.07);
        if (tr.ttl <= 0) tr.mesh.visible = false;
      }
    }
    if (this.flashTtl > 0) {
      this.flashTtl -= dt;
      if (this.flashTtl <= 0) this.flash.visible = false;
    }

    // Disparo (solo a pie)
    this.switchWeapon(player, input);
    if (player.inCar || player.currentWeapon === 'none') return;
    const def = WEAPONS[player.currentWeapon];
    if (!input.fireHeld || this.cooldown > 0) return;
    if (player.ammo[player.currentWeapon] <= 0) return;

    this.fire(player, def, peds, onPedKilled);
    this.cooldown = def.interval;
    player.ammo[player.currentWeapon]--;
    if (player.ammo[player.currentWeapon] <= 0) {
      const other = player.currentWeapon === 'pistol' ? 'smg' : 'pistol';
      player.currentWeapon = player.ammo[other] > 0 ? other : 'none';
    }
  }

  fire(player, def, peds, onPedKilled) {
    const px = player.position.x, pz = player.position.z;
    let fx = Math.sin(player.heading), fz = Math.cos(player.heading);

    // Auto-apuntado: peatón vivo más cercano en el cono frontal con visión
    let target = null, bestD = def.range;
    for (const ped of peds.peds) {
      if (ped.state === 'down') continue;
      const dx = ped.position.x - px, dz = ped.position.z - pz;
      const d = Math.hypot(dx, dz);
      if (d > bestD || d < 0.5) continue;
      if ((dx * fx + dz * fz) / d < AIM_CONE_COS) continue;
      if (this.physics.rayDistance(px, pz, dx / d, dz / d, d) < d - 1) continue;  // muro en medio
      bestD = d;
      target = ped;
    }

    let endX, endZ, endY = 1.3;
    if (target) {
      // Girar al jugador hacia el objetivo
      const dx = target.position.x - px, dz = target.position.z - pz;
      player.heading = Math.atan2(dx, dz);
      player.group.rotation.y = player.heading;
      fx = dx / bestD; fz = dz / bestD;
      endX = target.position.x;
      endZ = target.position.z;
      endY = 1.1;
      if (target.knockDown(6)) onPedKilled(target.position.x, target.position.z);
    } else {
      // Disparo recto: hasta el primer muro o el alcance máximo,
      // matando al primer peatón que cruce la trayectoria
      let hitT = Math.min(def.range, this.physics.rayDistance(px, pz, fx, fz, def.range));
      let hitPed = null;
      for (const ped of peds.peds) {
        if (ped.state === 'down') continue;
        const dx = ped.position.x - px, dz = ped.position.z - pz;
        const along = dx * fx + dz * fz;
        if (along < 0.5 || along > hitT) continue;
        const perp = Math.abs(dx * fz - dz * fx);
        if (perp < 0.8) { hitT = along; hitPed = ped; }
      }
      if (hitPed && hitPed.knockDown(6)) onPedKilled(hitPed.position.x, hitPed.position.z);
      endX = px + fx * hitT;
      endZ = pz + fz * hitT;
    }

    // Trazadora + fogonazo + sonido + pose
    const ox = px + fx * 0.5, oz = pz + fz * 0.5, oy = 1.35;
    const len = Math.hypot(endX - ox, endZ - oz, endY - oy);
    const tr = this.tracers.find((x) => x.ttl <= 0) || this.tracers[0];
    tr.mesh.position.set(ox, oy, oz);
    tr.mesh.lookAt(endX, endY, endZ);
    tr.mesh.scale.set(1, 1, Math.max(0.1, len));
    tr.mesh.material.opacity = 0.9;
    tr.mesh.visible = true;
    tr.ttl = 0.07;

    this.flash.position.set(ox + fx * 0.3, oy, oz + fz * 0.3);
    this.flash.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    this.flash.visible = true;
    this.flashTtl = 0.05;

    playShot(def.auto);
    player.aimTimer = 0.3;
    this.shotThreats.push({ x: px, z: pz, r: 16 });
  }
}
