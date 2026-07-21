// Personaje jugable: modelo low-poly construido con cajas, animación de
// caminar procedural y movimiento relativo a la cámara con colisiones.

import * as THREE from 'three';
import { CONFIG } from './config.js';

export class Player {
  constructor(scene) {
    this.group = new THREE.Group();
    this.heading = 0;
    this.speed = 0;
    this.health = CONFIG.HEALTH_MAX;
    this.money = 0;
    this.inCar = null;          // referencia al Vehicle cuando conduce
    this.walkPhase = 0;
    this.knockback = new THREE.Vector2(0, 0);

    // Armas
    this.ammo = { pistol: 0, smg: 0 };
    this.currentWeapon = 'none';   // 'none' | 'pistol' | 'smg'
    this.aimTimer = 0;             // levanta el brazo al disparar

    const skin = 0xd9a066, shirt = 0x3a6ea5, pants = 0x2d2d34, shoe = 0x1a1a1a;
    const lam = (c) => new THREE.MeshLambertMaterial({ color: c });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.72, 0.34), lam(shirt));
    torso.position.y = 1.06;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.38, 0.34), lam(skin));
    head.position.y = 1.64;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.12, 0.38), lam(0xaa3333));
    cap.position.y = 1.86;

    this.armL = this.limb(0.16, 0.62, lam(shirt), lam(skin));
    this.armL.position.set(-0.42, 1.38, 0);
    this.armR = this.limb(0.16, 0.62, lam(shirt), lam(skin));
    this.armR.position.set(0.42, 1.38, 0);

    this.legL = this.limb(0.2, 0.7, lam(pants), lam(shoe));
    this.legL.position.set(-0.17, 0.7, 0);
    this.legR = this.limb(0.2, 0.7, lam(pants), lam(shoe));
    this.legR.position.set(0.17, 0.7, 0);

    // Arma en la mano derecha (visible solo cuando hay una equipada)
    this.gunMesh = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 0.42), lam(0x22242a));
    this.gunMesh.position.set(0, -0.68, 0.16);
    this.gunMesh.visible = false;
    this.armR.add(this.gunMesh);

    this.group.add(torso, head, cap, this.armL, this.armR, this.legL, this.legR);
    this.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(this.group);
  }

  // Extremidad con pivote en el hombro/cadera para poder balancearla
  limb(w, len, matTop, matTip) {
    const pivot = new THREE.Group();
    const seg = new THREE.Mesh(new THREE.BoxGeometry(w, len, w), matTop);
    seg.position.y = -len / 2;
    const tip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.12, w + 0.08), matTip);
    tip.position.set(0, -len - 0.04, 0.02);
    pivot.add(seg, tip);
    return pivot;
  }

  get position() { return this.group.position; }

  spawn(x, z) {
    this.group.position.set(x, 0, z);
    this.health = CONFIG.HEALTH_MAX;
    this.knockback.set(0, 0);
  }

  update(dt, input, camYaw, physics) {
    const fwd = input.forward;
    const side = input.side;
    const moving = fwd !== 0 || side !== 0;
    const maxSpeed = input.run ? CONFIG.RUN_SPEED : CONFIG.WALK_SPEED;

    let vx = 0, vz = 0;
    if (moving) {
      // Dirección deseada relativa a la cámara
      const ang = Math.atan2(side, fwd);       // 0 = hacia delante de la cámara
      const world = camYaw - ang;              // derecha de cámara = -ang en este convenio
      const target = Math.atan2(Math.sin(world), Math.cos(world));
      // Giro suave del personaje hacia la dirección de movimiento
      let diff = target - this.heading;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.heading += diff * Math.min(1, dt * 12);
      this.speed = THREE.MathUtils.lerp(this.speed, maxSpeed, Math.min(1, dt * 8));
    } else {
      this.speed = THREE.MathUtils.lerp(this.speed, 0, Math.min(1, dt * 10));
    }
    vx = Math.sin(this.heading) * this.speed;
    vz = Math.cos(this.heading) * this.speed;

    // Empuje residual (atropello)
    vx += this.knockback.x;
    vz += this.knockback.y;
    this.knockback.multiplyScalar(Math.max(0, 1 - dt * 4));

    let nx = this.group.position.x + vx * dt;
    let nz = this.group.position.z + vz * dt;
    const res = physics.resolveCircle(nx, nz, CONFIG.PLAYER_RADIUS);
    this.group.position.x = res.x;
    this.group.position.z = res.z;
    this.group.rotation.y = this.heading;

    // Animación de caminar
    if (this.speed > 0.3) {
      this.walkPhase += dt * (4 + this.speed * 1.6);
      const sw = Math.sin(this.walkPhase) * Math.min(0.8, this.speed * 0.16);
      this.legL.rotation.x = sw;
      this.legR.rotation.x = -sw;
      this.armL.rotation.x = -sw * 0.8;
      this.armR.rotation.x = sw * 0.8;
    } else {
      const relax = Math.min(1, dt * 8);
      this.legL.rotation.x *= 1 - relax;
      this.legR.rotation.x *= 1 - relax;
      this.armL.rotation.x *= 1 - relax;
      this.armR.rotation.x *= 1 - relax;
    }

    // Postura de apuntado: el brazo armado se levanta al disparar
    this.gunMesh.visible = this.currentWeapon !== 'none';
    if (this.aimTimer > 0) {
      this.aimTimer -= dt;
      this.armR.rotation.x = -Math.PI / 2;
    }

    // Regeneración lenta de salud
    this.health = Math.min(CONFIG.HEALTH_MAX, this.health + CONFIG.HEALTH_REGEN * dt);
  }

  damage(amount, fromX, fromZ) {
    this.health -= amount;
    const dx = this.group.position.x - fromX;
    const dz = this.group.position.z - fromZ;
    const d = Math.hypot(dx, dz) || 1;
    this.knockback.set((dx / d) * 9, (dz / d) * 9);
  }
}
