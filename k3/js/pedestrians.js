// ============================================================
// Peatones: caminan por las aceras (perímetro de las manzanas),
// cruzan la calle ocasionalmente, huyen de coches a velocidad y
// pueden ser atropellados (cae, desaparece y reaparece otro).
// ============================================================
import * as THREE from 'three';
import { GRID, BLOCK, CELL, SIDEWALK, PED_COUNT, PED_SPEED, blockCenter } from './config.js';
import { rand, pick } from './utils.js';

const H = BLOCK / 2 - SIDEWALK / 2; // radio del rectángulo de acera
const SHIRTS = [0xc2502e, 0x2ec26a, 0xd8c23c, 0x8a2ec2, 0x2e9ac2, 0xd86ab0, 0xeeeeee];
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

const legGeo = new THREE.BoxGeometry(0.2, 0.7, 0.2);
const torsoGeo = new THREE.BoxGeometry(0.48, 0.58, 0.26);
const armGeo = new THREE.BoxGeometry(0.13, 0.55, 0.13);
const headGeo = new THREE.BoxGeometry(0.3, 0.32, 0.28);
const skinMat = new THREE.MeshLambertMaterial({ color: 0xd8a882 });
const pantsMat = new THREE.MeshLambertMaterial({ color: 0x33383f });

function cornerPos(bi, bj, c) {
  const [sx, sz] = CORNERS[c];
  return { x: blockCenter(bi) + sx * H, z: blockCenter(bj) + sz * H };
}

class Ped {
  constructor(scene) {
    this.scene = scene;
    const shirt = new THREE.MeshLambertMaterial({ color: pick(SHIRTS) });
    const g = new THREE.Group();
    this.legL = new THREE.Group(); this.legR = new THREE.Group();
    const ll = new THREE.Mesh(legGeo, pantsMat); ll.position.y = -0.35;
    const lr = new THREE.Mesh(legGeo, pantsMat); lr.position.y = -0.35;
    this.legL.position.set(-0.12, 0.7, 0); this.legL.add(ll);
    this.legR.position.set(0.12, 0.7, 0); this.legR.add(lr);
    const torso = new THREE.Mesh(torsoGeo, shirt); torso.position.y = 1.0;
    this.armL = new THREE.Group(); this.armR = new THREE.Group();
    const al = new THREE.Mesh(armGeo, shirt); al.position.y = -0.26;
    const ar = new THREE.Mesh(armGeo, shirt); ar.position.y = -0.26;
    this.armL.position.set(-0.32, 1.26, 0); this.armL.add(al);
    this.armR.position.set(0.32, 1.26, 0); this.armR.add(ar);
    const head = new THREE.Mesh(headGeo, skinMat); head.position.y = 1.46;
    g.add(this.legL, this.legR, torso, this.armL, this.armR, head);
    scene.add(g);
    this.mesh = g;
    this.respawn(true);
  }

  respawn(first = false) {
    this.bi = Math.floor(rand(0, GRID));
    this.bj = Math.floor(rand(0, GRID));
    this.edge = Math.floor(rand(0, 4));
    this.dir = Math.random() < 0.5 ? 1 : -1;
    this.t = rand(0, 1);
    this.state = 'walk';            // walk | cross | flee | down
    this.crossTarget = null;
    this.fleeT = 0;
    this.downT = 0;
    this.vel = { x: 0, y: 0, z: 0 };
    this.swingT = rand(0, 6);
    this.speed = PED_SPEED * rand(0.8, 1.25);
    this.mesh.rotation.set(0, 0, 0);
    this.mesh.visible = true;
    const p = this.posOnEdge();
    this.mesh.position.set(p.x, 0, p.z);
  }

  posOnEdge() {
    const startC = this.dir > 0 ? this.edge : (this.edge + 1) % 4;
    const endC = this.dir > 0 ? (this.edge + 1) % 4 : this.edge;
    const a = cornerPos(this.bi, this.bj, startC);
    const b = cornerPos(this.bi, this.bj, endC);
    return { x: a.x + (b.x - a.x) * this.t, z: a.z + (b.z - a.z) * this.t };
  }

  fall(vel) {
    if (this.state === 'down') return false;
    this.state = 'down';
    this.downT = 0;
    this.vel = { x: vel.x * 0.55, y: 5.5, z: vel.z * 0.55 };
    return true;
  }

  // Huir despavorido (disparos cercanos)
  scare(x, z) {
    if (this.state === 'down' || this.state === 'flee') return;
    const dx = this.mesh.position.x - x, dz = this.mesh.position.z - z;
    const d = Math.hypot(dx, dz) || 1;
    this.state = 'flee';
    this.fleeT = 2.2;
    this.fleeDir = { x: dx / d, z: dz / d };
  }

  update(dt, threats) {
    const m = this.mesh;

    if (this.state === 'down') {
      this.downT += dt;
      this.vel.y -= 22 * dt;
      m.position.x += this.vel.x * dt;
      m.position.z += this.vel.z * dt;
      m.position.y += this.vel.y * dt;
      if (m.position.y <= 0.3) {
        m.position.y = 0.3;
        this.vel.x *= 0.6; this.vel.z *= 0.6; this.vel.y = 0;
        m.rotation.set(Math.PI / 2, 0, rand(0, 6));
      }
      if (this.downT > 6) this.respawn();
      return;
    }

    // ¿Huir de un coche cercano y rápido?
    if (this.state !== 'flee') {
      for (const t of threats) {
        const dx = m.position.x - t.x, dz = m.position.z - t.z;
        if (dx * dx + dz * dz < 49) {
          this.state = 'flee';
          this.fleeT = 1.4;
          const d = Math.hypot(dx, dz) || 1;
          this.fleeDir = { x: dx / d, z: dz / d };
          break;
        }
      }
    }

    let vx = 0, vz = 0, moving = false;

    if (this.state === 'flee') {
      this.fleeT -= dt;
      vx = this.fleeDir.x * 4.6; vz = this.fleeDir.z * 4.6;
      moving = true;
      if (this.fleeT <= 0) {
        // Volver a la acera: reaparece en su manzana (barato y robusto)
        this.respawn();
        return;
      }
    } else if (this.state === 'cross') {
      const dx = this.crossTarget.x - m.position.x;
      const dz = this.crossTarget.z - m.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.6) {
        this.state = 'walk';
        this.dir = Math.random() < 0.5 ? 1 : -1;
        this.edge = this.dir > 0 ? this.corner : (this.corner + 3) % 4;
        this.t = 0;
      } else {
        vx = dx / d * this.speed * 1.35; vz = dz / d * this.speed * 1.35;
        moving = true;
      }
    } else {
      // Caminar por el perímetro
      const edgeLen = H * 2;
      this.t += (this.speed * dt) / edgeLen;
      if (this.t >= 1) {
        this.t = 0;
        const c = this.dir > 0 ? (this.edge + 1) % 4 : this.edge;
        // ¿Cruzar la calle a la manzana vecina?
        if (Math.random() < 0.16) {
          const [sx, sz] = CORNERS[c];
          const crossX = Math.random() < 0.5;
          const ni = crossX ? this.bi + sx : this.bi;
          const nj = crossX ? this.bj : this.bj + sz;
          if (ni >= 0 && ni < GRID && nj >= 0 && nj < GRID) {
            this.state = 'cross';
            this.corner = c;
            this.bi = ni; this.bj = nj;
            this.crossTarget = cornerPos(ni, nj, c);
            return;
          }
        }
        this.edge = this.dir > 0 ? c : (c + 3) % 4;
      }
      const p = this.posOnEdge();
      vx = (p.x - m.position.x) / Math.max(dt, 1e-4);
      vz = (p.z - m.position.z) / Math.max(dt, 1e-4);
      m.position.x = p.x; m.position.z = p.z;
      moving = true;
    }

    // 'walk' fija la posición directamente; 'cross' y 'flee' integran
    if (this.state !== 'walk') {
      m.position.x += vx * dt;
      m.position.z += vz * dt;
    }

    if (moving) {
      m.rotation.y = Math.atan2(vx, vz);
      this.swingT += dt * 9;
      const s = Math.sin(this.swingT) * 0.55;
      this.legL.rotation.x = s; this.legR.rotation.x = -s;
      this.armL.rotation.x = -s * 0.8; this.armR.rotation.x = s * 0.8;
    }
  }
}

export class Pedestrians {
  constructor(scene) {
    this.list = [];
    for (let i = 0; i < PED_COUNT; i++) this.list.push(new Ped(scene));
  }

  update(dt, threats) {
    for (const p of this.list) p.update(dt, threats);
  }
}
