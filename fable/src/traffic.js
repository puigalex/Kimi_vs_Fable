// Sistema de tráfico: crea los vehículos (circulando y aparcados), gestiona
// la detección de obstáculos para la conducción de la IA y las colisiones
// coche-coche.

import { CONFIG, DIRS, gridLine } from './config.js';
import { Vehicle, laneCoord } from './vehicle.js';

const CAR_COLORS = [0xc0392b, 0x2980b9, 0xf1c40f, 0x27ae60, 0x8e44ad,
                    0xe67e22, 0xecf0f1, 0x34495e, 0x16a085, 0x7f8c8d];

export class TrafficSystem {
  constructor(scene, rand) {
    this.cars = [];
    this.rand = rand;

    // --- Coches circulando ---
    for (let i = 0; i < CONFIG.TRAFFIC_COUNT; i++) {
      const car = new Vehicle(scene, CAR_COLORS[Math.floor(rand() * CAR_COLORS.length)]);
      this.spawnOnRoad(car);
      this.cars.push(car);
    }

    // --- Coches aparcados (se pueden robar) ---
    for (let i = 0; i < CONFIG.PARKED_COUNT; i++) {
      const car = new Vehicle(scene, CAR_COLORS[Math.floor(rand() * CAR_COLORS.length)]);
      const horizontal = rand() < 0.5;
      const lineIdx = Math.floor(rand() * CONFIG.GRID_LINES);
      const segIdx = Math.floor(rand() * (CONFIG.GRID_LINES - 1));
      const L = gridLine(lineIdx);
      const along = gridLine(segIdx) + 16 + rand() * (CONFIG.CELL - 32);
      const side = rand() < 0.5 ? 1 : -1;
      const off = L + side * (CONFIG.ROAD_HALF - 1.4);
      const heading = horizontal
        ? (side > 0 ? Math.PI / 2 : -Math.PI / 2)   // mirando ±x
        : (side > 0 ? Math.PI : 0);                  // mirando ±z
      if (horizontal) car.setPose(along, off, heading);
      else car.setPose(off, along, heading);
      car.mode = 'parked';
      this.cars.push(car);
    }
  }

  spawnOnRoad(car) {
    const rand = this.rand;
    for (let tries = 0; tries < 40; tries++) {
      const d = Math.floor(rand() * 4);
      const lineIdx = Math.floor(rand() * CONFIG.GRID_LINES);
      const L = gridLine(lineIdx);
      const along = gridLine(0) + 20 + rand() * (gridLine(CONFIG.GRID_LINES - 1) - gridLine(0) - 40);
      const horizontal = (d === 0 || d === 2);
      const x = horizontal ? along : laneCoord(d, L);
      const z = horizontal ? laneCoord(d, L) : along;
      let ok = true;
      for (const other of this.cars) {
        const dx = other.position.x - x, dz = other.position.z - z;
        if (dx * dx + dz * dz < 15 * 15) { ok = false; break; }
      }
      if (!ok) continue;
      car.startTraffic(d, L, along);
      return;
    }
    car.startTraffic(0, gridLine(0), 0);
  }

  // ¿Tiene `car` un obstáculo delante? (otros coches o el jugador a pie)
  makeObstacleCheck(playerOnFoot) {
    return (car) => {
      const f = car.forwardVec();
      const rx = f.z, rz = -f.x;
      const p = car.position;
      const look = 5 + Math.abs(car.speed) * 0.9;

      for (const other of this.cars) {
        if (other === car) continue;
        const relX = other.position.x - p.x;
        const relZ = other.position.z - p.z;
        const along = relX * f.x + relZ * f.z;
        const side = Math.abs(relX * rx + relZ * rz);
        if (along > 0.5 && along < look && side < 2.6) return true;
      }
      if (playerOnFoot) {
        const relX = playerOnFoot.x - p.x;
        const relZ = playerOnFoot.z - p.z;
        const along = relX * f.x + relZ * f.z;
        const side = Math.abs(relX * rx + relZ * rz);
        if (along > 0 && along < look + 2 && side < 2.2) return true;
      }
      return false;
    };
  }

  update(dt, physics, playerOnFootPos) {
    const check = this.makeObstacleCheck(playerOnFootPos);
    for (const car of this.cars) {
      if (car.mode === 'traffic') car.updateTraffic(dt, physics, check);
    }
    this.resolveCarCollisions();
  }

  // Separación círculo-círculo entre todos los coches
  resolveCarCollisions() {
    const R = 2.05;
    for (let i = 0; i < this.cars.length; i++) {
      for (let j = i + 1; j < this.cars.length; j++) {
        const a = this.cars[i], b = this.cars[j];
        const dx = b.position.x - a.position.x;
        const dz = b.position.z - a.position.z;
        const d2 = dx * dx + dz * dz;
        const min = R * 2;
        if (d2 > min * min || d2 < 1e-9) continue;
        const d = Math.sqrt(d2);
        const push = (min - d) / 2;
        const nx = dx / d, nz = dz / d;
        a.position.x -= nx * push; a.position.z -= nz * push;
        b.position.x += nx * push; b.position.z += nz * push;
        // Amortiguar velocidades en el choque
        if (a.mode === 'player' || b.mode === 'player') {
          a.speed *= 0.7;
          b.speed *= 0.7;
        }
      }
    }
  }

  nearestCar(x, z, maxDist) {
    let best = null, bestD = maxDist;
    for (const car of this.cars) {
      const d = Math.hypot(car.position.x - x, car.position.z - z);
      if (d < bestD) { bestD = d; best = car; }
    }
    return best;
  }
}
