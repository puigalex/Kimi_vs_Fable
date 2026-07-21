// Físicas ligeras a medida: colisionadores AABB estáticos (edificios, árboles)
// indexados en una rejilla espacial, y resolución círculo-vs-AABB para
// personajes y puntos de contacto de los vehículos.
//
// Para un prototipo arcade esto es más barato y estable que un motor de
// físicas completo: todas las consultas son O(vecinos) y deterministas.

import { CONFIG } from './config.js';

const HASH_CELL = 32;

export class Physics {
  constructor() {
    this.colliders = [];          // { minX, maxX, minZ, maxZ }
    this.grid = new Map();        // "cx,cz" -> índices de colliders
  }

  addBox(minX, maxX, minZ, maxZ) {
    const idx = this.colliders.length;
    this.colliders.push({ minX, maxX, minZ, maxZ });
    const c0x = Math.floor(minX / HASH_CELL), c1x = Math.floor(maxX / HASH_CELL);
    const c0z = Math.floor(minZ / HASH_CELL), c1z = Math.floor(maxZ / HASH_CELL);
    for (let cx = c0x; cx <= c1x; cx++) {
      for (let cz = c0z; cz <= c1z; cz++) {
        const key = cx + ',' + cz;
        let list = this.grid.get(key);
        if (!list) { list = []; this.grid.set(key, list); }
        list.push(idx);
      }
    }
  }

  // Colliders cercanos a un punto (celda propia + vecinas)
  nearby(x, z) {
    const cx = Math.floor(x / HASH_CELL);
    const cz = Math.floor(z / HASH_CELL);
    const out = [];
    for (let ix = cx - 1; ix <= cx + 1; ix++) {
      for (let iz = cz - 1; iz <= cz + 1; iz++) {
        const list = this.grid.get(ix + ',' + iz);
        if (list) for (const i of list) out.push(this.colliders[i]);
      }
    }
    return out;
  }

  // Empuja un círculo (x,z,r) fuera de los AABB cercanos y de los límites
  // del mundo. Devuelve { x, z, hit }.
  resolveCircle(x, z, r) {
    let hit = false;
    const boxes = this.nearby(x, z);
    for (const b of boxes) {
      const cx = Math.max(b.minX, Math.min(x, b.maxX));
      const cz = Math.max(b.minZ, Math.min(z, b.maxZ));
      let dx = x - cx;
      let dz = z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        hit = true;
        if (d2 > 1e-9) {
          const d = Math.sqrt(d2);
          x = cx + (dx / d) * r;
          z = cz + (dz / d) * r;
        } else {
          // Centro dentro de la caja: salir por la cara más próxima
          const pushLeft = x - b.minX, pushRight = b.maxX - x;
          const pushTop = z - b.minZ, pushBottom = b.maxZ - z;
          const m = Math.min(pushLeft, pushRight, pushTop, pushBottom);
          if (m === pushLeft) x = b.minX - r;
          else if (m === pushRight) x = b.maxX + r;
          else if (m === pushTop) z = b.minZ - r;
          else z = b.maxZ + r;
        }
      }
    }
    const W = CONFIG.WORLD_HALF - r;
    if (x < -W) { x = -W; hit = true; }
    if (x > W)  { x = W;  hit = true; }
    if (z < -W) { z = -W; hit = true; }
    if (z > W)  { z = W;  hit = true; }
    return { x, z, hit };
  }

  pointInside(x, z) {
    for (const b of this.nearby(x, z)) {
      if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) return true;
    }
    return false;
  }

  // Distancia hasta el primer obstáculo por muestreo del segmento
  // (suficiente para balas en un prototipo). Infinity si está despejado.
  rayDistance(x0, z0, dx, dz, maxDist, step = 1.2) {
    for (let t = step; t <= maxDist; t += step) {
      if (this.pointInside(x0 + dx * t, z0 + dz * t)) return t;
    }
    return Infinity;
  }
}
