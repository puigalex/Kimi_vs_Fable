// ============================================================
// Tráfico: coches que circulan por la red vial respetando el
// carril derecho, giran aleatoriamente en los cruces y frenan
// ante obstáculos. Policía: patrullas que persiguen al jugador
// según el nivel de búsqueda.
// ============================================================
import { LANE_OFFSET, TRAFFIC_COUNT, TRAFFIC_SPEED, POLICE_SPEED } from './config.js';
import { wrapAngle, clamp, rand, pick, dist2 } from './utils.js';
import { Car } from './vehicle.js';

function randomNodeNear(graph, px, pz, minD, maxD) {
  for (let tries = 0; tries < 30; tries++) {
    const idx = Math.floor(rand(0, graph.nodes.length));
    const n = graph.nodes[idx];
    const d2 = dist2(n.x, n.z, px, pz);
    if (d2 > minD * minD && d2 < maxD * maxD) return idx;
  }
  return Math.floor(rand(0, graph.nodes.length));
}

export class Traffic {
  constructor(scene, world, player) {
    this.scene = scene;
    this.world = world;
    this.player = player;
    this.cars = [];
    for (let i = 0; i < TRAFFIC_COUNT; i++) this.spawnCar(player.x, player.z, 50, 220);
  }

  spawnCar(px, pz, minD = 50, maxD = 220) {
    const g = this.world.graph;
    const idx = randomNodeNear(g, px, pz, minD, maxD);
    const nbs = g.neighbors(idx);
    const target = pick(nbs);
    const a = g.nodes[idx], b = g.nodes[target];
    const car = new Car(this.scene, a.x, a.z, Math.atan2(b.x - a.x, b.z - a.z));
    car.driver = 'ai';
    car.prevNode = idx;
    car.targetNode = target;
    car.reverseT = 0;
    this.cars.push(car);
    return car;
  }

  // Expulsa un coche robado por el jugador
  release(car) {
    const i = this.cars.indexOf(car);
    if (i >= 0) this.cars.splice(i, 1);
  }

  update(dt, obstacles) {
    const g = this.world.graph;
    const p = this.player;

    // Mantener la población de tráfico
    if (this.cars.length < TRAFFIC_COUNT) this.spawnCar(p.x, p.z, 70, 180);

    for (const car of this.cars) {
      // Reubicar si queda muy lejos del jugador
      if (dist2(car.x, car.z, p.x, p.z) > 200 * 200) {
        const i = this.cars.indexOf(car);
        car.dispose();
        this.cars.splice(i, 1);
        this.spawnCar(p.x, p.z, 70, 180);
        continue;
      }

      const node = g.nodes[car.targetNode];
      const prev = g.nodes[car.prevNode];
      // Carril derecho del segmento prev -> node
      let dx = node.x - prev.x, dz = node.z - prev.z;
      const dl = Math.hypot(dx, dz) || 1;
      dx /= dl; dz /= dl;
      const aimX = node.x + dz * LANE_OFFSET;
      const aimZ = node.z - dx * LANE_OFFSET;

      const desired = Math.atan2(aimX - car.x, aimZ - car.z);
      const dTheta = wrapAngle(desired - car.heading);

      // ¿Obstáculo delante?
      const fp = car.frontPoint(9);
      let blocked = false;
      for (const o of obstacles) {
        if (o.car === car) continue;
        if (dist2(fp.x, fp.z, o.x, o.z) < o.r * o.r) { blocked = true; break; }
      }

      // Atasco: dar marcha atrás un momento
      if (car.reverseT > 0) {
        car.reverseT -= dt;
        car.aiInput.throttle = -0.7;
        car.aiInput.steer = -clamp(dTheta * 2, -1, 1);
      } else {
        if (car.aiInput.throttle > 0 && car.speed < 0.4) car.stuckTime += dt;
        else car.stuckTime = 0;
        if (car.stuckTime > 2.5) { car.reverseT = 1.1; car.stuckTime = 0; }
        car.aiInput.throttle = blocked ? -0.9 : (Math.abs(dTheta) > 0.9 ? 0.25 : TRAFFIC_SPEED);
        car.aiInput.steer = clamp(dTheta * 2.2, -1, 1);
      }

      // Llegada al cruce: elegir siguiente tramo
      if (dist2(car.x, car.z, node.x, node.z) < 81) {
        const nbs = g.neighbors(car.targetNode).filter(n => n !== car.prevNode);
        const next = nbs.length ? pick(nbs) : car.prevNode;
        car.prevNode = car.targetNode;
        car.targetNode = next;
      }

      car.update(dt, this.world.colliders);
    }
  }
}

export class Police {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.cars = [];
  }

  clear() {
    for (const c of this.cars) c.dispose();
    this.cars = [];
  }

  update(dt, wanted, target, obstacles) {
    const desired = wanted > 0 ? Math.min(wanted, 3) : 0;

    while (this.cars.length > desired) {
      this.cars.pop().dispose();
    }
    while (this.cars.length < desired) {
      const g = this.world.graph;
      const idx = randomNodeNear(g, target.x, target.z, 60, 130);
      const n = g.nodes[idx];
      const car = new Car(this.scene, n.x, n.z, Math.atan2(target.x - n.x, target.z - n.z), { police: true });
      car.driver = 'ai';
      car.reverseT = 0;
      car.navNode = idx;
      this.cars.push(car);
    }

    const g = this.world.graph;
    for (const car of this.cars) {
      const dTarget2 = dist2(car.x, car.z, target.x, target.z);
      if (dTarget2 > 190 * 190) {
        // Reposicionar más cerca de la acción
        const idx = randomNodeNear(g, target.x, target.z, 60, 120);
        const n = g.nodes[idx];
        car.x = n.x; car.z = n.z; car.vel.x = 0; car.vel.z = 0;
        car.heading = Math.atan2(target.x - n.x, target.z - n.z);
        car.navNode = idx;
      }

      // Lejos: navegar por la red vial (voraz); cerca: persecución directa
      let aimX = target.x, aimZ = target.z;
      if (dTarget2 > 45 * 45) {
        const node = g.nodes[car.navNode];
        aimX = node.x; aimZ = node.z;
        if (dist2(car.x, car.z, node.x, node.z) < 100) {
          let best = null, bd = Infinity;
          for (const nb of g.neighbors(car.navNode)) {
            const nn = g.nodes[nb];
            const d2 = dist2(nn.x, nn.z, target.x, target.z);
            if (d2 < bd) { bd = d2; best = nb; }
          }
          car.navNode = best;
        }
      }

      const dTheta = wrapAngle(Math.atan2(aimX - car.x, aimZ - car.z) - car.heading);

      const fp = car.frontPoint(7);
      let blocked = false;
      for (const o of obstacles) {
        if (o.car === car) continue;
        if (dist2(fp.x, fp.z, o.x, o.z) < o.r * o.r) { blocked = true; break; }
      }

      if (car.reverseT > 0) {
        car.reverseT -= dt;
        car.aiInput.throttle = -0.8;
        car.aiInput.steer = -clamp(dTheta * 2, -1, 1);
      } else {
        if (car.aiInput.throttle > 0 && car.speed < 0.4) car.stuckTime += dt;
        else car.stuckTime = 0;
        if (car.stuckTime > 1.8) { car.reverseT = 1.0; car.stuckTime = 0; }
        car.aiInput.throttle = blocked ? -0.5 : POLICE_SPEED;
        car.aiInput.steer = clamp(dTheta * 2.6, -1, 1);
      }

      car.update(dt, this.world.colliders);
    }
  }
}
