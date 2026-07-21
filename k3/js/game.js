// ============================================================
// Núcleo del juego: estados (a pie / conduciendo), salud,
// nivel de búsqueda, delitos, atropellos, colisiones entre
// coches, entrada/salida de vehículos, muerte y reaparición.
// ============================================================
import * as THREE from 'three';
import {
  GRID, P_MAX_HP, P_REGEN_DELAY, P_REGEN_RATE,
  WANTED_MAX, WANTED_DECAY, roadCenter,
} from './config.js';
import { clamp, dist2 } from './utils.js';
import { circlePush, resolveCircle, rayVsAABB } from './physics.js';
import { Player } from './player.js';
import { Car } from './vehicle.js';
import { Traffic, Police } from './traffic.js';
import { Pedestrians } from './pedestrians.js';
import { Pickups, Effects, GUN_RANGE, GUN_COOLDOWN, GUN_AMMO_PICKUP } from './weapons.js';

export class Game {
  constructor(scene, world, input, rig, hud) {
    this.scene = scene;
    this.world = world;
    this.input = input;
    this.rig = rig;
    this.hud = hud;
    this.wastedEl = document.getElementById('wasted');

    const cx = roadCenter(Math.floor(GRID / 2));
    this.player = new Player(scene, cx, cx);
    this.peds = new Pedestrians(scene);
    this.traffic = new Traffic(scene, world, this.player);
    this.police = new Police(scene, world);

    // Coches aparcados (robables)
    this.parked = world.parkingSpots.map(s => new Car(scene, s.x, s.z, s.heading));

    // Armas
    this.hasGun = false;
    this.ammo = 0;
    this.gunCd = 0;
    this.pickups = new Pickups(scene, world.colliders);
    this.effects = new Effects(scene);

    this.mode = 'foot';           // 'foot' | 'car'
    this.playerCar = null;
    this.health = P_MAX_HP;
    this.wanted = 0;
    this.time = 0;
    this.lastCrime = -999;
    this.lastDamage = -999;
    this.lastHitByCar = -999;
    this.policeBumpT = 0;
    this.dead = false;
    this.deadT = 0;
  }

  // ---------- Estado ----------
  crime(n) {
    this.wanted = Math.min(WANTED_MAX, this.wanted + n);
    this.lastCrime = this.time;
  }

  damage(d) {
    if (this.dead) return;
    this.health -= d;
    this.lastDamage = this.time;
    if (this.health <= 0) {
      this.health = 0;
      this.dead = true;
      this.deadT = 0;
      this.wastedEl.classList.remove('hidden');
    }
  }

  respawn() {
    if (this.playerCar) this.leaveCar(true);
    const cx = roadCenter(Math.floor(GRID / 2));
    this.player.teleport(cx, cx);
    this.player.visible = true;
    this.health = P_MAX_HP;
    this.wanted = 0;
    this.hasGun = false;
    this.ammo = 0;
    this.player.setArmed(false);
    this.police.clear();
    this.dead = false;
    this.wastedEl.classList.add('hidden');
  }

  // ---------- Vehículos ----------
  nearestEnterableCar(maxD) {
    let best = null, bestD2 = maxD * maxD;
    for (const list of [this.parked, this.traffic.cars]) {
      for (const c of list) {
        if (c.speed > 3) continue;
        const d2 = dist2(c.x, c.z, this.player.x, this.player.z);
        if (d2 < bestD2) { bestD2 = d2; best = c; }
      }
    }
    return best;
  }

  enterCar(car) {
    this.traffic.release(car);
    let i = this.parked.indexOf(car);
    if (i >= 0) this.parked.splice(i, 1);
    car.driver = 'player';
    car.playerInput = { throttle: 0, steer: 0, handbrake: false };
    this.playerCar = car;
    this.mode = 'car';
    this.player.visible = false;
    this.player.syncMesh();
  }

  leaveCar(silent = false) {
    const car = this.playerCar;
    if (!car) return;
    car.driver = null;
    car.aiInput = { throttle: 0, steer: 0, handbrake: false };
    const r = car.right;
    // Intentar salir por la izquierda, si hay un muro, por la derecha
    let placed = false;
    for (const side of [-2.6, 2.6]) {
      const px = car.x + r.x * side, pz = car.z + r.z * side;
      const body = { x: px, z: pz, r: 0.5 };
      const hit = resolveCircle(body, this.world.colliders);
      const moved = Math.hypot(body.x - px, body.z - pz);
      if (!hit || moved < 0.3) {
        this.player.teleport(body.x, body.z);
        placed = true;
        break;
      }
    }
    if (!placed) this.player.teleport(car.x, car.z);
    this.player.angle = car.heading;
    this.player.visible = true;
    this.player.syncMesh();
    this.parked.push(car);
    this.playerCar = null;
    this.mode = 'foot';
  }

  // ---------- Bucle principal ----------
  update(dt) {
    this.time += dt;
    this.effects.update(dt);

    if (this.dead) {
      this.deadT += dt;
      if (this.deadT > 2.8) this.respawn();
      this.input.endFrame();
      return;
    }

    const input = this.input;
    const md = input.takeMouse();
    this.rig.addMouse(md.dx, md.dy);

    if (this.mode === 'foot') this.updateFoot(dt);
    else this.updateCar(dt);

    // ---------- IA ----------
    const obstacles = this.buildObstacles();
    this.traffic.update(dt, obstacles);
    const target = this.mode === 'car' ? this.playerCar : this.player;
    this.police.update(dt, this.wanted, target, obstacles);

    const threats = [];
    for (const c of this.movingCars()) {
      if (c.speed > 6) threats.push({ x: c.x, z: c.z });
    }
    this.peds.update(dt, threats);

    if (this.playerCar) this.playerCar.update(dt, this.world.colliders);

    this.collideCars(dt);
    this.runOverPeds();

    // ---------- Nivel de búsqueda / salud ----------
    if (this.wanted > 0 && this.time - this.lastCrime > WANTED_DECAY) {
      this.wanted--;
      this.lastCrime = this.time;
    }
    if (this.health < P_MAX_HP && this.time - this.lastDamage > P_REGEN_DELAY) {
      this.health = Math.min(P_MAX_HP, this.health + P_REGEN_RATE * dt);
    }

    // ---------- Cámara / HUD / avisos ----------
    this.rig.update(dt, { mode: this.mode, object: target });

    if (this.mode === 'foot') {
      this.hud.setPrompt(this.nearestEnterableCar(3.8) ? 'Pulsa  E  para entrar al vehículo' : null);
    } else {
      this.hud.setPrompt(Math.abs(this.playerCar.vf) < 3 ? 'Pulsa  E  para salir' : null);
    }
    this.hud.update(this);
    input.endFrame();
  }

  movingCars() {
    const list = [...this.traffic.cars, ...this.police.cars];
    if (this.playerCar) list.push(this.playerCar);
    return list;
  }

  buildObstacles() {
    const obs = [];
    for (const c of this.movingCars()) obs.push({ x: c.x, z: c.z, r: 8, car: c });
    for (const p of this.peds.list) {
      if (p.state !== 'down') obs.push({ x: p.mesh.position.x, z: p.mesh.position.z, r: 5 });
    }
    if (this.mode === 'foot') obs.push({ x: this.player.x, z: this.player.z, r: 6 });
    return obs;
  }

  updateFoot(dt) {
    this.player.update(dt, this.input, this.rig.yaw, this.world.colliders);

    // No atravesar coches parados o lentos
    for (const c of [...this.parked, ...this.traffic.cars, ...this.police.cars]) {
      if (c.speed > 4) continue;
      const hit = circlePush(c.x, c.z, 1.7, this.player.x, this.player.z, 0.5);
      if (hit) {
        this.player.x += hit.nx * hit.depth;
        this.player.z += hit.nz * hit.depth;
      }
    }
    this.player.syncMesh();

    if (this.input.consumeAny(['KeyE'])) {
      const car = this.nearestEnterableCar(3.8);
      if (car) this.enterCar(car);
    }

    // Recoger armas del suelo
    this.pickups.update(dt, this.time, this.player, (p) => {
      p.take();
      if (!this.hasGun) {
        this.hasGun = true;
        this.player.setArmed(true);
      }
      this.ammo += GUN_AMMO_PICKUP;
    });

    // Disparar
    this.gunCd -= dt;
    if (this.hasGun && this.gunCd <= 0 && this.input.consumeClick()) {
      if (this.ammo > 0) this.shoot();
    }

    // Atropello del jugador por la IA
    if (this.time - this.lastHitByCar > 1) {
      for (const c of [...this.traffic.cars, ...this.police.cars]) {
        if (c.speed < 4) continue;
        if (dist2(c.x, c.z, this.player.x, this.player.z) < 4.8) {
          this.lastHitByCar = this.time;
          const k = clamp(c.speed, 0, 18);
          this.player.addKnockback(c.vel.x * 0.9, c.vel.z * 0.9);
          this.damage(c.isPolice ? 12 : 16 + k);
          break;
        }
      }
    }
  }

  shoot() {
    this.gunCd = GUN_COOLDOWN;
    this.ammo--;
    const yaw = this.rig.yaw;
    this.player.angle = yaw; // el personaje se gira para apuntar
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    const ox = this.player.x, oz = this.player.z;

    // Objetivo más cercano a lo largo del rayo (2D)
    let best = { t: GUN_RANGE, kind: 'none' };
    const test = (x, z, r2) => {
      const rx = x - ox, rz = z - oz;
      const t = rx * dx + rz * dz;
      if (t < 0.5 || t > best.t) return false;
      const px = ox + dx * t, pz = oz + dz * t;
      const qx = x - px, qz = z - pz;
      return qx * qx + qz * qz < r2;
    };

    for (const p of this.peds.list) {
      if (p.state === 'down') continue;
      if (test(p.mesh.position.x, p.mesh.position.z, 0.81)) {
        best = { t: (p.mesh.position.x - ox) * dx + (p.mesh.position.z - oz) * dz, kind: 'ped', ped: p };
      }
    }
    for (const c of [...this.traffic.cars, ...this.police.cars, ...this.parked]) {
      if (test(c.x, c.z, 4.4)) {
        best = { t: (c.x - ox) * dx + (c.z - oz) * dz, kind: 'car', car: c };
      }
    }
    // Los edificios bloquean las balas
    for (const c of this.world.colliders) {
      const t = rayVsAABB(ox, oz, dx, dz, c, best.t);
      if (t !== null && t < best.t) best = { t, kind: 'wall' };
    }

    // Efectos visuales
    const muzzle = new THREE.Vector3(
      ox + dx * 0.45 + Math.cos(yaw) * 0.22, 1.35, oz + dz * 0.45 - Math.sin(yaw) * 0.22);
    const end = new THREE.Vector3(ox + dx * best.t, best.kind === 'ped' ? 1.0 : 1.35, oz + dz * best.t);
    this.effects.shoot(muzzle, end);

    // Resultado del impacto
    if (best.kind === 'ped') {
      best.ped.fall({ x: dx * 7, z: dz * 7 });
      this.crime(1);
    } else if (best.kind === 'car' && best.car.isPolice) {
      this.crime(1);
    }
    // Los peatones cercanos huyen asustados por los disparos
    for (const p of this.peds.list) {
      const d2 = dist2(p.mesh.position.x, p.mesh.position.z, ox, oz);
      if (d2 < 625) p.scare(ox, oz);
    }
  }

  updateCar(dt) {
    const inp = this.playerCar.playerInput;
    inp.throttle = (this.input.downAny(['KeyW', 'ArrowUp']) ? 1 : 0) - (this.input.downAny(['KeyS', 'ArrowDown']) ? 1 : 0);
    inp.steer = (this.input.downAny(['KeyA', 'ArrowLeft']) ? 1 : 0) - (this.input.downAny(['KeyD', 'ArrowRight']) ? 1 : 0);
    inp.handbrake = this.input.down('Space');

    if (this.input.consumeAny(['KeyE']) && Math.abs(this.playerCar.vf) < 4) {
      this.leaveCar();
      return;
    }
    // Reposicionar el coche en el cruce más cercano (si se queda encajado)
    if (this.input.consumeAny(['KeyR']) && Math.abs(this.playerCar.vf) < 3) {
      let best = null, bd = Infinity;
      for (const n of this.world.graph.nodes) {
        const d2 = dist2(n.x, n.z, this.playerCar.x, this.playerCar.z);
        if (d2 < bd) { bd = d2; best = n; }
      }
      this.playerCar.x = best.x;
      this.playerCar.z = best.z;
      this.playerCar.vel.x = 0; this.playerCar.vel.z = 0;
    }
  }

  collideCars(dt) {
    const moving = this.movingCars();

    // Coche del jugador / IA contra aparcados (estáticos)
    for (const c of moving) {
      for (const p of this.parked) {
        const hit = circlePush(p.x, p.z, 1.7, c.x, c.z, 1.7);
        if (hit) {
          c.applyPush(hit.nx, hit.nz, hit.depth);
          c.vf *= 0.7;
        }
      }
    }

    // Parejas de coches en movimiento
    this.policeBumpT -= dt;
    for (let i = 0; i < moving.length; i++) {
      for (let j = i + 1; j < moving.length; j++) {
        const a = moving[i], b = moving[j];
        const hit = circlePush(a.x, a.z, 1.7, b.x, b.z, 1.7);
        if (!hit) continue;
        const impact = Math.abs((b.vel.x - a.vel.x) * hit.nx + (b.vel.z - a.vel.z) * hit.nz);
        a.applyPush(-hit.nx, -hit.nz, hit.depth / 2);
        b.applyPush(hit.nx, hit.nz, hit.depth / 2);

        const involvesPlayer = a === this.playerCar || b === this.playerCar;
        const involvesPolice = a.isPolice || b.isPolice;
        if (involvesPlayer && involvesPolice && this.policeBumpT <= 0 && impact > 5) {
          this.policeBumpT = 0.8;
          this.damage(6);
          if (impact > 9) this.crime(1);
        }
      }
    }
  }

  runOverPeds() {
    for (const c of this.movingCars()) {
      if (c.speed < 5) continue;
      const f = c.forward;
      const fx = c.x + f.x * 2.2, fz = c.z + f.z * 2.2;
      for (const p of this.peds.list) {
        if (p.state === 'down') continue;
        const m = p.mesh.position;
        if (dist2(fx, fz, m.x, m.z) < 3.2 || dist2(c.x, c.z, m.x, m.z) < 3.2) {
          if (p.fall(c.vel) && c === this.playerCar) this.crime(1);
        }
      }
    }
  }
}
