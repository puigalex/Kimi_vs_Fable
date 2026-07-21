// Vehículos: malla low-poly, físicas arcade de conducción (aceleración,
// frenado, dirección dependiente de la velocidad) y navegación de tráfico
// por la red viaria con curvas Bézier en los cruces.

import * as THREE from 'three';
import { CONFIG, DIRS, gridLine } from './config.js';

const LO = CONFIG.LANE_OFFSET;
const TURN_R = CONFIG.ROAD_HALF + 2;   // distancia al centro del cruce donde empieza el giro

// Coordenada fija del carril (circulación por la derecha) para una dirección
// d sobre una calle cuyo eje está en L.
export function laneCoord(d, L) {
  switch (d) {
    case 0: return L + LO;  // +x  -> z fija
    case 2: return L - LO;  // -x  -> z fija
    case 1: return L - LO;  // +z  -> x fija
    case 3: return L + LO;  // -z  -> x fija
  }
}

function nextLineAhead(coord, positive) {
  const N = CONFIG.GRID_LINES;
  if (positive) {
    for (let i = 0; i < N; i++) {
      const L = gridLine(i);
      if (L > coord + 0.01) return { line: L, index: i };
    }
  } else {
    for (let i = N - 1; i >= 0; i--) {
      const L = gridLine(i);
      if (L < coord - 0.01) return { line: L, index: i };
    }
  }
  return null;
}

let carId = 0;

export class Vehicle {
  constructor(scene, color) {
    this.id = carId++;
    this.mode = 'parked';        // 'parked' | 'traffic' | 'player'
    this.heading = 0;
    this.speed = 0;
    this.color = color;

    // Estado de navegación del tráfico
    this.dir = 0;
    this.roadLine = 0;           // eje de la calle por la que circula
    this.nextCross = null;       // próxima línea perpendicular
    this.turn = null;            // { p0, p1, p2, t, len, newDir, newLine }
    this.blockTimer = 0;         // tiempo llevando parado por un obstáculo
    this.ignoreTimer = 0;        // rompe-atascos: avanzar despacio ignorando obstáculos

    this.group = this.buildMesh(color);
    scene.add(this.group);
  }

  buildMesh(color) {
    const g = new THREE.Group();
    const lam = (c) => new THREE.MeshLambertMaterial({ color: c });

    const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.55, 4.3), lam(color));
    body.position.y = 0.55;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.5, 2.0), lam(0x20242c));
    cabin.position.set(0, 1.05, -0.25);
    body.castShadow = cabin.castShadow = true;

    const lightGeo = new THREE.BoxGeometry(0.32, 0.14, 0.06);
    const head1 = new THREE.Mesh(lightGeo, new THREE.MeshBasicMaterial({ color: 0xfff2b0 }));
    head1.position.set(0.6, 0.55, 2.16);
    const head2 = head1.clone(); head2.position.x = -0.6;
    const tail1 = new THREE.Mesh(lightGeo, new THREE.MeshBasicMaterial({ color: 0xd03030 }));
    tail1.position.set(0.6, 0.55, -2.16);
    const tail2 = tail1.clone(); tail2.position.x = -0.6;

    const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.3, 10);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = lam(0x14161a);
    this.wheels = [];
    this.frontPivots = [];
    for (const [wx, wz, front] of [[-0.95, 1.35, true], [0.95, 1.35, true], [-0.95, -1.4, false], [0.95, -1.4, false]]) {
      const pivot = new THREE.Group();
      pivot.position.set(wx, 0.38, wz);
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      pivot.add(wheel);
      this.wheels.push(wheel);
      if (front) this.frontPivots.push(pivot);
      g.add(pivot);
    }

    g.add(body, cabin, head1, head2, tail1, tail2);
    return g;
  }

  get position() { return this.group.position; }

  setPose(x, z, heading) {
    this.group.position.set(x, 0, z);
    this.heading = heading;
    this.group.rotation.y = heading;
  }

  forwardVec() {
    return { x: Math.sin(this.heading), z: Math.cos(this.heading) };
  }

  // 4 puntos de contacto (esquinas) para colisión contra edificios
  corners() {
    const f = this.forwardVec();
    const rx = f.z, rz = -f.x;   // vector "derecha"
    const hl = CONFIG.CAR_HALF_LEN, hw = CONFIG.CAR_HALF_WID;
    const p = this.group.position;
    return [
      { x: p.x + f.x * hl + rx * hw, z: p.z + f.z * hl + rz * hw },
      { x: p.x + f.x * hl - rx * hw, z: p.z + f.z * hl - rz * hw },
      { x: p.x - f.x * hl + rx * hw, z: p.z - f.z * hl + rz * hw },
      { x: p.x - f.x * hl - rx * hw, z: p.z - f.z * hl - rz * hw },
    ];
  }

  // ---------- Conducción por el jugador ----------
  updatePlayer(dt, input, physics) {
    const throttle = input.forward;
    const steer = input.side;

    if (throttle > 0) {
      this.speed = Math.min(CONFIG.CAR_MAX_SPEED, this.speed + CONFIG.CAR_ACCEL * dt);
    } else if (throttle < 0) {
      if (this.speed > 0.5) this.speed = Math.max(0, this.speed - CONFIG.CAR_BRAKE * dt);
      else this.speed = Math.max(-CONFIG.CAR_MAX_REVERSE, this.speed - CONFIG.CAR_ACCEL * 0.6 * dt);
    } else {
      const fr = CONFIG.CAR_FRICTION * dt;
      if (this.speed > 0) this.speed = Math.max(0, this.speed - fr);
      else this.speed = Math.min(0, this.speed + fr);
    }
    if (input.brake) {
      const hb = CONFIG.CAR_BRAKE * 1.4 * dt;
      if (this.speed > 0) this.speed = Math.max(0, this.speed - hb);
      else this.speed = Math.min(0, this.speed + hb);
    }

    // Dirección: sin efecto parado, algo más dura a alta velocidad
    const sp = Math.abs(this.speed);
    let steerFactor = Math.min(1, sp / 6) * (1 - Math.min(0.45, sp / CONFIG.CAR_MAX_SPEED * 0.45));
    if (input.brake) steerFactor *= 1.5;   // derrape con freno de mano
    this.heading -= steer * CONFIG.CAR_STEER_RATE * steerFactor * Math.sign(this.speed) * dt;

    this.integrate(dt, physics, true);
    this.animateWheels(dt, steer);
  }

  // ---------- IA de tráfico ----------
  startTraffic(d, roadLine, along) {
    this.mode = 'traffic';
    this.dir = d;
    this.roadLine = roadLine;
    const horizontal = (d === 0 || d === 2);
    const fixed = laneCoord(d, roadLine);
    const x = horizontal ? along : fixed;
    const z = horizontal ? fixed : along;
    this.setPose(x, z, Math.atan2(DIRS[d].x, DIRS[d].z));
    this.nextCross = nextLineAhead(along, DIRS[d].x + DIRS[d].z > 0);
    this.turn = null;
    this.speed = 0;
  }

  updateTraffic(dt, physics, obstacleCheck) {
    // Rompe-atascos: dos coches bloqueándose mutuamente (p. ej. de frente en
    // un giro) quedarían parados para siempre; tras un rato, avanzar despacio
    // y dejar que la separación coche-coche los deslice.
    let check = obstacleCheck;
    if (this.ignoreTimer > 0) {
      this.ignoreTimer -= dt;
      check = () => false;
    } else if (obstacleCheck(this) && Math.abs(this.speed) < 1) {
      this.blockTimer += dt;
      if (this.blockTimer > 2.5) {
        this.blockTimer = 0;
        this.ignoreTimer = 2.0;
        check = () => false;
      }
    } else {
      this.blockTimer = 0;
    }

    if (this.turn) {
      this.updateTurn(dt, check);
    } else {
      this.updateStraight(dt, check);
    }
    if (this.ignoreTimer > 0 && this.speed > 4) this.speed = 4;
    // Seguridad: nunca atravesar edificios (los giros están en calzada,
    // pero un empujón del jugador puede sacarlos del carril)
    const res = physics.resolveCircle(this.group.position.x, this.group.position.z, 1.1);
    this.group.position.x = res.x;
    this.group.position.z = res.z;
    this.group.rotation.y = this.heading;
    this.animateWheels(dt, 0);
  }

  approachSpeed(dt, target) {
    if (this.speed < target) this.speed = Math.min(target, this.speed + 8 * dt);
    else this.speed = Math.max(target, this.speed - 16 * dt);
  }

  updateStraight(dt, obstacleCheck) {
    const d = this.dir;
    const dv = DIRS[d];
    const horizontal = (d === 0 || d === 2);
    const p = this.group.position;
    const along = horizontal ? p.x : p.z;

    // Recalcular el próximo cruce si hiciera falta
    if (!this.nextCross) {
      this.nextCross = nextLineAhead(along, dv.x + dv.z > 0);
      if (!this.nextCross) { this.startTraffic((d + 2) % 4, this.roadLine, along); return; }
    }

    const distToCross = Math.abs(this.nextCross.line - along);
    let target = distToCross < 18 ? CONFIG.TRAFFIC_SPEED_TURN + 1.5 : CONFIG.TRAFFIC_SPEED;
    if (obstacleCheck(this)) target = 0;
    this.approachSpeed(dt, target);

    p.x += dv.x * this.speed * dt;
    p.z += dv.z * this.speed * dt;
    // Mantenerse pegado al carril
    const fixed = laneCoord(d, this.roadLine);
    if (horizontal) p.z += (fixed - p.z) * Math.min(1, dt * 3);
    else p.x += (fixed - p.x) * Math.min(1, dt * 3);
    this.heading = Math.atan2(dv.x, dv.z);

    // ¿Hemos llegado al punto de entrada del cruce?
    const newAlong = horizontal ? p.x : p.z;
    const reached = (dv.x + dv.z > 0)
      ? newAlong >= this.nextCross.line - TURN_R
      : newAlong <= this.nextCross.line + TURN_R;
    if (reached) this.beginTurn();
  }

  beginTurn() {
    const d = this.dir;
    const horizontal = (d === 0 || d === 2);
    // Centro del cruce
    const crossX = horizontal ? this.nextCross.line : this.roadLine;
    const crossZ = horizontal ? this.roadLine : this.nextCross.line;
    const li = this.nextCross.index;                                   // índice de la línea perpendicular
    const lj = null;

    // Direcciones válidas desde este cruce (sin sentido contrario)
    const N = CONFIG.GRID_LINES;
    // Índices de línea del cruce en cada eje
    const xIndex = horizontal ? li : this.lineIndexOf(this.roadLine);
    const zIndex = horizontal ? this.lineIndexOf(this.roadLine) : li;
    void lj;
    const valid = [];
    if (xIndex < N - 1) valid.push(0);
    if (zIndex < N - 1) valid.push(1);
    if (xIndex > 0) valid.push(2);
    if (zIndex > 0) valid.push(3);
    const reverse = (d + 2) % 4;
    let options = valid.filter((v) => v !== reverse);
    if (options.length === 0) options = [reverse];

    // Preferencia por seguir recto
    let newDir;
    if (options.includes(d) && Math.random() < 0.55) newDir = d;
    else newDir = options[Math.floor(Math.random() * options.length)];

    const newHorizontal = (newDir === 0 || newDir === 2);
    const newLine = newHorizontal ? crossZ : crossX;                   // eje de la nueva calle
    const ndv = DIRS[newDir];

    const p = this.group.position;
    const p0 = { x: p.x, z: p.z };
    const exitFixed = laneCoord(newDir, newLine);
    const p2 = newHorizontal
      ? { x: crossX + ndv.x * TURN_R, z: exitFixed }
      : { x: exitFixed, z: crossZ + ndv.z * TURN_R };

    let p1;
    if (newDir === d) {
      p1 = { x: (p0.x + p2.x) / 2, z: (p0.z + p2.z) / 2 };
    } else if (horizontal) {
      p1 = { x: p2.x, z: p0.z };
      if (!newHorizontal) p1 = { x: exitFixed, z: p0.z };
    } else {
      p1 = { x: p0.x, z: p2.z };
      if (newHorizontal) p1 = { x: p0.x, z: exitFixed };
    }

    const l01 = Math.hypot(p1.x - p0.x, p1.z - p0.z);
    const l12 = Math.hypot(p2.x - p1.x, p2.z - p1.z);
    const l02 = Math.hypot(p2.x - p0.x, p2.z - p0.z);
    const len = Math.max(2, 0.7 * (l01 + l12) + 0.3 * l02);

    this.turn = { p0, p1, p2, t: 0, len, newDir, newLine };
  }

  lineIndexOf(L) {
    for (let i = 0; i < CONFIG.GRID_LINES; i++) {
      if (Math.abs(gridLine(i) - L) < 0.5) return i;
    }
    return 0;
  }

  updateTurn(dt, obstacleCheck) {
    let target = CONFIG.TRAFFIC_SPEED_TURN;
    if (obstacleCheck(this)) target = 0;
    this.approachSpeed(dt, target);

    const tr = this.turn;
    tr.t += (this.speed * dt) / tr.len;
    const t = Math.min(1, tr.t);
    const it = 1 - t;
    const x = it * it * tr.p0.x + 2 * it * t * tr.p1.x + t * t * tr.p2.x;
    const z = it * it * tr.p0.z + 2 * it * t * tr.p1.z + t * t * tr.p2.z;
    // Derivada para la orientación
    const dx = 2 * it * (tr.p1.x - tr.p0.x) + 2 * t * (tr.p2.x - tr.p1.x);
    const dz = 2 * it * (tr.p1.z - tr.p0.z) + 2 * t * (tr.p2.z - tr.p1.z);
    if (dx * dx + dz * dz > 1e-6) this.heading = Math.atan2(dx, dz);
    this.group.position.set(x, 0, z);

    if (tr.t >= 1) {
      const d = tr.newDir;
      this.dir = d;
      this.roadLine = tr.newLine;
      const horizontal = (d === 0 || d === 2);
      const along = horizontal ? x : z;
      this.nextCross = nextLineAhead(along, DIRS[d].x + DIRS[d].z > 0);
      this.turn = null;
      this.heading = Math.atan2(DIRS[d].x, DIRS[d].z);
    }
  }

  // ---------- Integración común + colisión con edificios ----------
  integrate(dt, physics) {
    const f = this.forwardVec();
    const p = this.group.position;
    p.x += f.x * this.speed * dt;
    p.z += f.z * this.speed * dt;

    let bumped = false;
    for (const c of this.corners()) {
      const res = physics.resolveCircle(c.x, c.z, 0.5);
      const pushX = res.x - c.x;
      const pushZ = res.z - c.z;
      if (res.hit) {
        p.x += pushX;
        p.z += pushZ;
        bumped = true;
      }
    }
    if (bumped) {
      this.speed = Math.abs(this.speed) > 8 ? this.speed * -0.25 : this.speed * 0.35;
    }
    this.group.rotation.y = this.heading;
    return bumped;
  }

  animateWheels(dt, steer) {
    const spin = this.speed * dt / 0.38;
    for (const w of this.wheels) w.rotation.x += spin;
    const targetSteer = -steer * 0.45;
    for (const pv of this.frontPivots) {
      pv.rotation.y += (targetSteer - pv.rotation.y) * Math.min(1, dt * 10);
    }
  }
}
