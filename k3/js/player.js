// ============================================================
// Jugador a pie: humanoide low-poly animado, movimiento
// relativo a cámara, correr, colisión con edificios y empujones.
// ============================================================
import * as THREE from 'three';
import { P_WALK, P_RUN, P_RADIUS } from './config.js';
import { clamp, damp, wrapAngle } from './utils.js';
import { resolveCircle } from './physics.js';

export class Player {
  constructor(scene, x, z) {
    this.x = x; this.z = z;
    this.angle = 0;
    this.kb = { x: 0, z: 0 };        // empuje externo (atropellos)
    this.swingT = 0;
    this.speedNow = 0;
    this.visible = true;

    // ---------- Modelo ----------
    const skin = new THREE.MeshLambertMaterial({ color: 0xe0b08a });
    const shirt = new THREE.MeshLambertMaterial({ color: 0x2e7fc2 });
    const pants = new THREE.MeshLambertMaterial({ color: 0x2a2f3a });

    const g = new THREE.Group();
    this.legL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.75, 0.22), pants);
    this.legR = this.legL.clone();
    this.legL.position.set(-0.14, 0.375, 0);
    this.legR.position.set(0.14, 0.375, 0);
    // Pivotes en la cadera para poder balancear
    for (const leg of [this.legL, this.legR]) {
      const p = new THREE.Group();
      p.position.set(leg.position.x, 0.75, 0);
      leg.position.y = -0.375;
      p.add(leg);
      g.add(p);
      if (leg === this.legL) this.legLP = p; else this.legRP = p;
    }
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.62, 0.3), shirt);
    torso.position.y = 1.06;
    g.add(torso);
    this.armL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.6, 0.16), shirt);
    this.armR = this.armL.clone();
    for (const [arm, sx] of [[this.armL, -1], [this.armR, 1]]) {
      const p = new THREE.Group();
      p.position.set(sx * 0.36, 1.34, 0);
      arm.position.set(0, -0.28, 0);
      p.add(arm);
      g.add(p);
      if (sx < 0) this.armLP = p; else this.armRP = p;
    }
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.36, 0.32), skin);
    head.position.y = 1.56;
    g.add(head);

    // Pistola en la mano derecha (visible solo cuando está armado)
    const gun = new THREE.Group();
    const gBody = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.13, 0.26),
      new THREE.MeshLambertMaterial({ color: 0x23262b }));
    const gGrip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.08),
      new THREE.MeshLambertMaterial({ color: 0x3a3d42 }));
    gGrip.position.set(0, -0.09, -0.08);
    gun.add(gBody, gGrip);
    gun.position.set(0, -0.56, 0.12);
    gun.visible = false;
    this.armRP.add(gun);
    this.gun = gun;
    this.armed = false;

    scene.add(g);
    this.mesh = g;
  }

  setArmed(v) {
    this.armed = v;
    this.gun.visible = v;
  }

  teleport(x, z) {
    this.x = x; this.z = z;
    this.kb.x = 0; this.kb.z = 0;
    this.syncMesh();
  }

  addKnockback(ix, iz) {
    this.kb.x += ix; this.kb.z += iz;
  }

  update(dt, input, camYaw, colliders) {
    const fi = (input.downAny(['KeyW', 'ArrowUp']) ? 1 : 0) - (input.downAny(['KeyS', 'ArrowDown']) ? 1 : 0);
    const ri = (input.downAny(['KeyD', 'ArrowRight']) ? 1 : 0) - (input.downAny(['KeyA', 'ArrowLeft']) ? 1 : 0);
    const run = input.down('ShiftLeft') || input.down('ShiftRight');

    const f = { x: Math.sin(camYaw), z: Math.cos(camYaw) };
    const r = { x: Math.cos(camYaw), z: -Math.sin(camYaw) };
    let mx = f.x * fi + r.x * ri;
    let mz = f.z * fi + r.z * ri;
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }

    const speed = run ? P_RUN : P_WALK;
    this.speedNow = len > 0 ? speed : 0;

    // Decaimiento del empuje
    this.kb.x *= Math.exp(-4 * dt);
    this.kb.z *= Math.exp(-4 * dt);

    this.x += (mx * speed + this.kb.x) * dt;
    this.z += (mz * speed + this.kb.z) * dt;

    const body = { x: this.x, z: this.z, r: P_RADIUS };
    resolveCircle(body, colliders);
    this.x = body.x; this.z = body.z;

    if (len > 0) {
      const target = Math.atan2(mx, mz);
      this.angle += wrapAngle(target - this.angle) * (1 - Math.exp(-14 * dt));
    }

    // ---------- Animación de extremidades ----------
    this.swingT += dt * (2.2 + this.speedNow * 1.1) * (len > 0 ? 1 : 0);
    const amp = clamp(this.speedNow / P_RUN, 0, 1) * 0.75;
    const s = Math.sin(this.swingT * 2) * amp;
    if (len > 0) {
      this.legLP.rotation.x = s;
      this.legRP.rotation.x = -s;
      this.armLP.rotation.x = -s * 0.85;
      this.armRP.rotation.x = s * 0.85;
    } else {
      for (const p of [this.legLP, this.legRP, this.armLP, this.armRP]) {
        p.rotation.x = damp(p.rotation.x, 0, 10, dt);
      }
    }
    // Con el arma en la mano, el brazo derecho apunta al frente
    if (this.armed) this.armRP.rotation.x = -Math.PI / 2;

    this.syncMesh();
  }

  syncMesh() {
    this.mesh.position.set(this.x, 0, this.z);
    this.mesh.rotation.y = this.angle;
    this.mesh.visible = this.visible;
  }
}
