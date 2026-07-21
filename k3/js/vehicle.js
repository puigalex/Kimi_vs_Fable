// ============================================================
// Vehículos: modelo visual (low-poly) + física arcade
// (aceleración, frenado, derrape con fricción lateral,
// dirección dependiente de la velocidad, colisión con edificios)
// ============================================================
import * as THREE from 'three';
import {
  CAR_ACCEL, CAR_BRAKE, CAR_MAX_FWD, CAR_MAX_REV, CAR_DRAG,
  CAR_GRIP, CAR_GRIP_HB, CAR_STEER_MAX, CAR_STEER_SPEED, CAR_WHEELBASE,
} from './config.js';
import { clamp, damp } from './utils.js';
import { resolveCarCircle } from './physics.js';

const CAR_COLORS = [0xc23b2e, 0x2e6fc2, 0xd8d8d8, 0x2f2f33, 0xe0b93c, 0x3c8a4e, 0x8a3cc2, 0xd87a2e];

const bodyGeo = new THREE.BoxGeometry(1.9, 0.65, 4.3);
const cabinGeo = new THREE.BoxGeometry(1.7, 0.6, 2.1);
const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.3, 10);
const lightGeo = new THREE.BoxGeometry(0.35, 0.15, 0.08);
const barGeo = new THREE.BoxGeometry(0.5, 0.16, 0.3);
const wheelMat = new THREE.MeshLambertMaterial({ color: 0x1a1a1c });
const glassMat = new THREE.MeshLambertMaterial({ color: 0x223344 });

export class Car {
  constructor(scene, x, z, heading, { police = false, color = null } = {}) {
    this.scene = scene;
    this.x = x; this.z = z;
    this.heading = heading;
    this.vel = { x: 0, z: 0 };
    this.steerAngle = 0;
    this.wheelSpin = 0;
    this.vf = 0;                    // velocidad longitudinal (con signo)
    this.isPolice = police;
    this.driver = null;             // null | 'player' | 'ai'
    this.aiInput = { throttle: 0, steer: 0, handbrake: false };
    this.stuckTime = 0;
    this.flashT = 0;

    // ---------- Modelo ----------
    const g = new THREE.Group();
    const paint = new THREE.MeshLambertMaterial({
      color: police ? 0xf0f0f0 : (color ?? CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)]),
    });
    const body = new THREE.Mesh(bodyGeo, police
      ? [new THREE.MeshLambertMaterial({ color: 0x101828 }), paint, paint, paint, new THREE.MeshLambertMaterial({ color: 0x101828 }), paint]
      : paint);
    body.position.y = 0.62;
    g.add(body);

    const cabin = new THREE.Mesh(cabinGeo, police ? paint : glassMat);
    cabin.position.set(0, 1.22, -0.3);
    g.add(cabin);

    const hl = new THREE.MeshBasicMaterial({ color: 0xfff6cc });
    const tl = new THREE.MeshBasicMaterial({ color: 0xc22a1e });
    for (const s of [-1, 1]) {
      const h = new THREE.Mesh(lightGeo, hl); h.position.set(s * 0.6, 0.68, 2.16); g.add(h);
      const t = new THREE.Mesh(lightGeo, tl); t.position.set(s * 0.6, 0.68, -2.16); g.add(t);
    }

    this.wheels = [];
    this.frontPivots = [];
    for (const [sx, sz, front] of [[-1, 1, true], [1, 1, true], [-1, -1, false], [1, -1, false]]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx * 0.95, 0.36, sz * 1.45);
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.rotation.z = Math.PI / 2;
      pivot.add(w);
      g.add(pivot);
      this.wheels.push(w);
      if (front) this.frontPivots.push(pivot);
    }

    if (police) {
      this.barR = new THREE.Mesh(barGeo, new THREE.MeshBasicMaterial({ color: 0xff2020 }));
      this.barR.position.set(-0.3, 1.6, -0.3);
      this.barB = new THREE.Mesh(barGeo, new THREE.MeshBasicMaterial({ color: 0x2040ff }));
      this.barB.position.set(0.3, 1.6, -0.3);
      g.add(this.barR, this.barB);
    }

    g.position.set(x, 0, z);
    g.rotation.y = heading;
    scene.add(g);
    this.mesh = g;
  }

  get forward() { return { x: Math.sin(this.heading), z: Math.cos(this.heading) }; }
  get right() { return { x: Math.cos(this.heading), z: -Math.sin(this.heading) }; }
  get speed() { return Math.hypot(this.vel.x, this.vel.z); }

  frontPoint(d = 8) {
    const f = this.forward;
    return { x: this.x + f.x * d, z: this.z + f.z * d };
  }

  update(dt, colliders) {
    const input = this.driver === 'player' ? this.playerInput : this.aiInput;
    if (!input) return;

    const f = this.forward, r = this.right;
    let vf = this.vel.x * f.x + this.vel.z * f.z;
    let vr = this.vel.x * r.x + this.vel.z * r.z;

    // --- Motor / freno / marcha atrás ---
    const th = clamp(input.throttle, -1, 1);
    if (th > 0) {
      vf += th * CAR_ACCEL * dt;
    } else if (th < 0) {
      vf += (vf > 0.6 ? th * CAR_BRAKE : th * CAR_ACCEL * 0.7) * dt;
    }
    vf -= vf * CAR_DRAG * dt;                       // resistencia
    if (th === 0) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 2.5 * dt); // rodadura
    vf = clamp(vf, CAR_MAX_REV, CAR_MAX_FWD);

    // --- Agarre lateral (derrape con freno de mano) ---
    const grip = input.handbrake ? CAR_GRIP_HB : CAR_GRIP;
    vr *= Math.exp(-grip * dt);

    // --- Dirección (menos ángulo a alta velocidad) ---
    const steerTarget = clamp(input.steer, -1, 1) * CAR_STEER_MAX *
      (1 - clamp(Math.abs(vf) / CAR_MAX_FWD, 0, 1) * 0.55);
    this.steerAngle = damp(this.steerAngle, steerTarget, CAR_STEER_SPEED, dt);
    if (Math.abs(vf) > 0.15) {
      this.heading += (vf / CAR_WHEELBASE) * Math.tan(this.steerAngle) * dt;
    }

    // --- Integración ---
    const f2 = this.forward, r2 = this.right;
    this.vel.x = f2.x * vf + r2.x * vr;
    this.vel.z = f2.z * vf + r2.z * vr;
    this.vf = vf;
    this.x += this.vel.x * dt;
    this.z += this.vel.z * dt;

    // --- Colisión con edificios: 2 círculos (morro y zaga) ---
    let crashed = false;
    for (const off of [1.35, -1.35]) {
      const cx = this.x + f2.x * off, cz = this.z + f2.z * off;
      const res = resolveCarCircle(cx, cz, 1.15, this.vel, colliders);
      if (res.hit) {
        this.x += res.x - cx;
        this.z += res.z - cz;
        crashed = true;
      }
    }
    if (crashed) {
      const f3 = this.forward;
      this.vf = (this.vel.x * f3.x + this.vel.z * f3.z) * 0.55;
      this.vel.x *= 0.55; this.vel.z *= 0.55;
    }

    // --- Sincronizar modelo ---
    this.mesh.position.set(this.x, 0, this.z);
    this.mesh.rotation.y = this.heading;
    this.wheelSpin += (vf / 0.36) * dt;
    for (const w of this.wheels) w.rotation.x = this.wheelSpin;
    for (const p of this.frontPivots) p.rotation.y = this.steerAngle;

    // --- Luces policiales ---
    if (this.isPolice && this.driver) {
      this.flashT += dt * 10;
      const on = Math.sin(this.flashT) > 0;
      this.barR.material.color.setHex(on ? 0xff2020 : 0x550000);
      this.barB.material.color.setHex(on ? 0x000055 : 0x2040ff);
    }

    return crashed;
  }

  applyPush(nx, nz, depth) {
    this.x += nx * depth;
    this.z += nz * depth;
    const vn = this.vel.x * nx + this.vel.z * nz;
    if (vn < 0) {
      this.vel.x -= nx * vn * 1.4;
      this.vel.z -= nz * vn * 1.4;
    }
  }

  dispose() {
    this.scene.remove(this.mesh);
  }
}
