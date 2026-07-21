// ============================================================
// Armas: pistola con munición limitada.
// - Armas recogibles flotando por la ciudad (estilo GTA),
//   con anillo luminoso y animación de flotación/rotación.
// - Disparo hitscan con trazadora, fogonazo e impacto.
// ============================================================
import * as THREE from 'three';
import { GRID, BLOCK, SIDEWALK, roadCenter, blockCenter } from './config.js';
import { rand, pick } from './utils.js';

export const GUN_RANGE = 55;
export const GUN_COOLDOWN = 0.32;
export const GUN_AMMO_PICKUP = 12;
export const PICKUP_COUNT = 12;
export const PICKUP_RESPAWN = 30;

// ---------- Recogible de arma ----------
function makeGunModel() {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: 0x23262b });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.16, 0.42), mat);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.11),
    new THREE.MeshLambertMaterial({ color: 0x4a3b2a }));
  grip.position.set(0, -0.13, -0.13);
  g.add(body, grip);
  return g;
}

class Pickup {
  constructor(scene, x, z) {
    this.scene = scene;
    this.x = x; this.z = z;
    this.active = true;
    this.respawnT = 0;
    this.phase = rand(0, 6);

    this.group = new THREE.Group();
    this.gun = makeGunModel();
    this.group.add(this.gun);

    // Anillo luminoso en el suelo
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.8, 24),
      new THREE.MeshBasicMaterial({ color: 0xffd23e, transparent: true, opacity: 0.65, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    this.group.add(ring);

    this.group.position.set(x, 0, z);
    scene.add(this.group);
  }

  update(dt, t) {
    if (!this.active) {
      this.respawnT -= dt;
      if (this.respawnT <= 0) {
        this.active = true;
        this.group.visible = true;
      }
      return;
    }
    this.gun.position.y = 0.95 + Math.sin(t * 2 + this.phase) * 0.15;
    this.gun.rotation.y += dt * 2.2;
  }

  take() {
    this.active = false;
    this.respawnT = PICKUP_RESPAWN;
    this.group.visible = false;
  }
}

export class Pickups {
  constructor(scene, colliders) {
    this.list = [];
    const free = (x, z) => !colliders.some(c =>
      x > c.minX - 1 && x < c.maxX + 1 && z > c.minZ - 1 && z < c.maxZ + 1);
    // Reparto por la ciudad: aceras de intersecciones y corazones de manzana
    for (let k = 0; k < PICKUP_COUNT; k++) {
      let x = 0, z = 0, ok = false;
      for (let tries = 0; tries < 40 && !ok; tries++) {
        if (Math.random() < 0.5) {
          const i = Math.floor(rand(0, GRID + 1)), j = Math.floor(rand(0, GRID + 1));
          x = roadCenter(i) + pick([-1, 1]) * 8.5;
          z = roadCenter(j) + pick([-1, 1]) * 8.5;
        } else {
          const i = Math.floor(rand(0, GRID)), j = Math.floor(rand(0, GRID));
          x = blockCenter(i) + rand(-BLOCK / 2 + SIDEWALK, BLOCK / 2 - SIDEWALK);
          z = blockCenter(j) + rand(-BLOCK / 2 + SIDEWALK, BLOCK / 2 - SIDEWALK);
        }
        ok = free(x, z);
      }
      this.list.push(new Pickup(scene, x, z));
    }
  }

  update(dt, t, player, onPickup) {
    for (const p of this.list) {
      p.update(dt, t);
      if (p.active) {
        const dx = player.x - p.x, dz = player.z - p.z;
        if (dx * dx + dz * dz < 1.7) onPickup(p);
      }
    }
  }
}

// ---------- Efectos de disparo (trazadora / fogonazo / impacto) ----------
const flashGeo = new THREE.SphereGeometry(0.14, 6, 5);
const impactGeo = new THREE.SphereGeometry(0.18, 6, 5);
const flashMat = new THREE.MeshBasicMaterial({ color: 0xffe9a0 });
const impactMat = new THREE.MeshBasicMaterial({ color: 0xffc46a });
const tracerMat = new THREE.LineBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.9 });

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.live = [];
  }

  add(obj, ttl) {
    this.scene.add(obj);
    this.live.push({ obj, ttl });
  }

  shoot(from, to) {
    // Fogonazo
    const flash = new THREE.Mesh(flashGeo, flashMat);
    flash.position.copy(from);
    flash.scale.setScalar(rand(0.8, 1.4));
    this.add(flash, 0.06);
    // Trazadora
    const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
    this.add(new THREE.Line(geo, tracerMat), 0.08);
    // Impacto
    const imp = new THREE.Mesh(impactGeo, impactMat);
    imp.position.copy(to);
    this.add(imp, 0.1);
  }

  update(dt) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const e = this.live[i];
      e.ttl -= dt;
      if (e.ttl <= 0) {
        this.scene.remove(e.obj);
        if (e.obj.geometry && e.obj.geometry !== flashGeo && e.obj.geometry !== impactGeo) {
          e.obj.geometry.dispose();
        }
        this.live.splice(i, 1);
      }
    }
  }
}
