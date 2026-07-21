// ============================================================
// Cámara en tercera persona: órbita con ratón (pointer lock),
// auto-alineada tras el coche al conducir, FOV dinámico.
// ============================================================
import * as THREE from 'three';
import { clamp, damp, wrapAngle } from './utils.js';

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.yaw = 0;
    this.pitch = -0.28;
    this.lastMouse = 10;
    this.pos = new THREE.Vector3(0, 40, 60);
    this.look = new THREE.Vector3();
    this.baseFov = 62;
  }

  addMouse(dx, dy) {
    this.yaw -= dx * 0.0024;
    this.pitch = clamp(this.pitch - dy * 0.0024, -0.95, 0.55);
    this.lastMouse = 0;
  }

  update(dt, target) {
    this.lastMouse += dt;
    const isCar = target.mode === 'car';
    const obj = target.object;             // Player o Car
    const tx = obj.x, tz = obj.z;

    if (isCar) {
      // Auto-alinear detrás del coche cuando circula
      if (this.lastMouse > 1.2 && Math.abs(obj.vf) > 2) {
        this.yaw += wrapAngle(obj.heading - this.yaw) * (1 - Math.exp(-2.6 * dt));
      }
    }

    const dist = isCar ? 10.5 : 6.4;
    const baseH = isCar ? 2.4 : 1.1;
    const lookH = isCar ? 1.2 : 1.5;

    const cy = Math.cos(this.pitch), sy = Math.sin(this.pitch);
    const bx = -Math.sin(this.yaw) * cy;
    const by = -sy;
    const bz = -Math.cos(this.yaw) * cy;

    const lambda = isCar ? 4.5 : 9;
    this.pos.x = damp(this.pos.x, tx + bx * dist, lambda, dt);
    this.pos.y = damp(this.pos.y, baseH + by * dist + 1.2, lambda, dt);
    this.pos.z = damp(this.pos.z, tz + bz * dist, lambda, dt);
    if (this.pos.y < 0.6) this.pos.y = 0.6;

    const ahead = isCar ? 5 : 0;
    this.look.set(
      tx + Math.sin(this.yaw) * ahead,
      lookH,
      tz + Math.cos(this.yaw) * ahead
    );

    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);

    // FOV dinámico con la velocidad
    const speedFrac = isCar ? clamp(Math.abs(obj.vf) / 32, 0, 1) : 0;
    const fovTarget = this.baseFov + speedFrac * 12;
    if (Math.abs(this.camera.fov - fovTarget) > 0.05) {
      this.camera.fov = damp(this.camera.fov, fovTarget, 4, dt);
      this.camera.updateProjectionMatrix();
    }
  }
}
