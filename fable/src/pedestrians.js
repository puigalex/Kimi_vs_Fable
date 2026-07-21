// Peatones: caminan en bucle por el anillo de acera de cada manzana, huyen
// de los coches rápidos y caen si son atropellados. IA barata: sin pathfinding,
// solo parametrización del perímetro + esquiva reactiva.

import * as THREE from 'three';
import { CONFIG, gridLine } from './config.js';

const SHIRTS = [0xc0574f, 0x4f7fc0, 0x58a45c, 0xb8a44e, 0x9a6fb8, 0x6fb8b0, 0xd08a4a, 0x777777];
const PANTS = [0x30343c, 0x4a3b2d, 0x39465a, 0x555555];
const SKINS = [0xd9a066, 0xc68d5c, 0x8d5524, 0xf0c8a0];

// Anillo de acera de la manzana (i, j)
function blockRing(i, j) {
  const min = 10, size = CONFIG.CELL - 20;
  return {
    minX: gridLine(i) + min,
    minZ: gridLine(j) + min,
    size,
    perimeter: size * 4,
  };
}

// s (distancia por el perímetro) -> posición y tangente
function ringPoint(ring, s, dirSign) {
  const P = ring.perimeter;
  s = ((s % P) + P) % P;
  const L = ring.size;
  let x, z, tx, tz;
  if (s < L)            { x = ring.minX + s;      z = ring.minZ;          tx = 1;  tz = 0; }
  else if (s < 2 * L)   { x = ring.minX + L;      z = ring.minZ + s - L;  tx = 0;  tz = 1; }
  else if (s < 3 * L)   { x = ring.minX + 3 * L - s; z = ring.minZ + L;   tx = -1; tz = 0; }
  else                  { x = ring.minX;          z = ring.minZ + 4 * L - s; tx = 0; tz = -1; }
  return { x, z, tx: tx * dirSign, tz: tz * dirSign };
}

class Pedestrian {
  constructor(scene, rand) {
    this.state = 'walk';           // walk | flee | down
    this.timer = 0;
    this.speed = 1.2 + Math.random() * 1.1;
    this.dirSign = Math.random() < 0.5 ? 1 : -1;
    this.fleeDir = { x: 0, z: 0 };
    this.walkPhase = Math.random() * 10;

    const NB = CONFIG.GRID_LINES - 1;
    this.block = { i: Math.floor(Math.random() * NB), j: Math.floor(Math.random() * NB) };
    this.ring = blockRing(this.block.i, this.block.j);
    this.s = Math.random() * this.ring.perimeter;
    void rand;

    // Modelo low-poly
    const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
    const shirt = lam(SHIRTS[Math.floor(Math.random() * SHIRTS.length)]);
    const pants = lam(PANTS[Math.floor(Math.random() * PANTS.length)]);
    const skin = lam(SKINS[Math.floor(Math.random() * SKINS.length)]);

    this.group = new THREE.Group();
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.65, 0.3), shirt);
    torso.position.y = 1.0;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.3), skin);
    head.position.y = 1.52;
    this.legL = new THREE.Group();
    this.legR = new THREE.Group();
    const legGeoL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.68, 0.18), pants);
    legGeoL.position.y = -0.34;
    const legGeoR = legGeoL.clone();
    this.legL.add(legGeoL); this.legR.add(legGeoR);
    this.legL.position.set(-0.15, 0.68, 0);
    this.legR.position.set(0.15, 0.68, 0);
    this.group.add(torso, head, this.legL, this.legR);
    torso.castShadow = true;

    const p = ringPoint(this.ring, this.s, this.dirSign);
    this.group.position.set(p.x, 0, p.z);
    scene.add(this.group);
  }

  get position() { return this.group.position; }

  update(dt, physics, threats) {
    if (this.state === 'down') {
      this.timer -= dt;
      // Caer al suelo
      this.group.rotation.x = Math.max(-Math.PI / 2, this.group.rotation.x - dt * 6);
      if (this.timer <= 0) this.respawn();
      return;
    }

    // ¿Coche rápido o disparo cerca? -> huir
    let danger = null, dangerScore = 0;
    for (const t of threats) {
      const r = t.r || 8;
      const d = Math.hypot(t.x - this.position.x, t.z - this.position.z);
      if (d < r && r - d > dangerScore) { dangerScore = r - d; danger = t; }
    }

    if (danger) {
      this.state = 'flee';
      const dx = this.position.x - danger.x;
      const dz = this.position.z - danger.z;
      const d = Math.hypot(dx, dz) || 1;
      this.fleeDir.x = dx / d;
      this.fleeDir.z = dz / d;
      this.timer = danger.r > 8 ? 2.5 : 1.2;   // los disparos asustan más
    }

    if (this.state === 'flee') {
      this.timer -= dt;
      const sp = 4.5;
      let nx = this.position.x + this.fleeDir.x * sp * dt;
      let nz = this.position.z + this.fleeDir.z * sp * dt;
      const res = physics.resolveCircle(nx, nz, 0.35);
      this.group.position.x = res.x;
      this.group.position.z = res.z;
      this.group.rotation.y = Math.atan2(this.fleeDir.x, this.fleeDir.z);
      this.animate(dt, sp);
      if (this.timer <= 0) {
        this.state = 'walk';
        this.snapToRing();
      }
      return;
    }

    // Paseo normal por el anillo
    this.s += this.dirSign >= 0 ? this.speed * dt : -this.speed * dt;
    const p = ringPoint(this.ring, this.s, this.dirSign);
    this.group.position.set(p.x, 0, p.z);
    this.group.rotation.y = Math.atan2(p.tx, p.tz);
    this.animate(dt, this.speed);
  }

  animate(dt, speed) {
    this.walkPhase += dt * (3 + speed * 2.2);
    const sw = Math.sin(this.walkPhase) * 0.5;
    this.legL.rotation.x = sw;
    this.legR.rotation.x = -sw;
  }

  // Volver al punto del anillo más cercano tras huir
  snapToRing() {
    const r = this.ring, L = r.size;
    const x = Math.min(Math.max(this.position.x, r.minX), r.minX + L);
    const z = Math.min(Math.max(this.position.z, r.minZ), r.minZ + L);
    const dTop = Math.abs(z - r.minZ);
    const dBottom = Math.abs(r.minZ + L - z);
    const dLeft = Math.abs(x - r.minX);
    const dRight = Math.abs(r.minX + L - x);
    const m = Math.min(dTop, dBottom, dLeft, dRight);
    if (m === dTop) this.s = x - r.minX;
    else if (m === dRight) this.s = L + (z - r.minZ);
    else if (m === dBottom) this.s = 3 * L - (x - r.minX);
    else this.s = 4 * L - (z - r.minZ);
  }

  knockDown(duration = 4) {
    if (this.state === 'down') return false;
    this.state = 'down';
    this.timer = duration;
    return true;
  }

  respawn() {
    const NB = CONFIG.GRID_LINES - 1;
    this.block = { i: Math.floor(Math.random() * NB), j: Math.floor(Math.random() * NB) };
    this.ring = blockRing(this.block.i, this.block.j);
    this.s = Math.random() * this.ring.perimeter;
    this.group.rotation.x = 0;
    this.state = 'walk';
    const p = ringPoint(this.ring, this.s, this.dirSign);
    this.group.position.set(p.x, 0, p.z);
  }
}

export class PedSystem {
  constructor(scene, rand) {
    this.peds = [];
    for (let i = 0; i < CONFIG.PED_COUNT; i++) {
      this.peds.push(new Pedestrian(scene, rand));
    }
  }

  update(dt, physics, cars, extraThreats = []) {
    // Amenazas: coches en movimiento rápido + disparos recientes
    const threats = [...extraThreats];
    for (const c of cars) {
      if (Math.abs(c.speed) > 7) threats.push({ x: c.position.x, z: c.position.z, r: 8 });
    }
    for (const p of this.peds) p.update(dt, physics, threats);

    // Atropellos
    let hits = 0;
    for (const c of cars) {
      if (Math.abs(c.speed) < 5) continue;
      for (const p of this.peds) {
        if (p.state === 'down') continue;
        const dx = p.position.x - c.position.x;
        const dz = p.position.z - c.position.z;
        if (dx * dx + dz * dz < 1.6 * 1.6 && p.knockDown()) hits++;
      }
    }
    return hits;
  }
}
