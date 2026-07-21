// ============================================================
// HUD en HTML/CSS superpuesto al canvas: barra de vida,
// estrellas de búsqueda, velocímetro, minimapa y avisos.
// ============================================================
import { SIZE, HALF } from './config.js';

const BLOCK_COLORS = { buildings: '#4d545e', park: '#3f6b35', lot: '#3c3f45' };

export class HUD {
  constructor(world) {
    this.world = world;
    this.el = document.getElementById('hud');
    this.health = document.getElementById('healthbar');
    this.stars = document.getElementById('stars');
    this.speedo = document.getElementById('speedo');
    this.speedval = document.getElementById('speedval');
    this.prompt = document.getElementById('prompt');
    this.ammo = document.getElementById('ammo');
    this.crosshair = document.getElementById('crosshair');
    this.mapCanvas = document.getElementById('minimap');
    this.ctx = this.mapCanvas.getContext('2d');
    this.scale = this.mapCanvas.width / SIZE;
    this.lastStars = -1;
    this.lastHp = -1;
    this.lastAmmo = -1;
  }

  show() { this.el.classList.remove('hidden'); }

  setPrompt(text) {
    if (text) {
      this.prompt.textContent = text;
      this.prompt.classList.remove('hidden');
    } else {
      this.prompt.classList.add('hidden');
    }
  }

  update(game) {
    // --- Vida ---
    const hp = Math.max(0, Math.round(game.health));
    if (hp !== this.lastHp) {
      this.health.style.width = hp + '%';
      this.health.classList.toggle('low', hp < 35);
      this.lastHp = hp;
    }

    // --- Estrellas ---
    if (game.wanted !== this.lastStars) {
      let html = '';
      for (let i = 0; i < 5; i++) {
        html += i < game.wanted ? '★' : '<span class="off">★</span>';
      }
      this.stars.innerHTML = html;
      this.lastStars = game.wanted;
    }

    // --- Velocímetro ---
    if (game.mode === 'car' && game.playerCar) {
      this.speedo.classList.remove('hidden');
      this.speedval.textContent = Math.round(Math.abs(game.playerCar.vf) * 3.6);
    } else {
      this.speedo.classList.add('hidden');
    }

    // --- Arma / munición / punto de mira ---
    if (game.hasGun && game.mode === 'foot') {
      this.ammo.classList.remove('hidden');
      this.crosshair.classList.remove('hidden');
      const a = game.ammo;
      if (a !== this.lastAmmo) {
        this.ammo.textContent = 'PISTOLA · ' + a;
        this.ammo.classList.toggle('empty', a === 0);
        this.lastAmmo = a;
      }
    } else {
      this.ammo.classList.add('hidden');
      this.crosshair.classList.add('hidden');
      this.lastAmmo = -1;
    }

    this.drawMinimap(game);
  }

  drawMinimap(game) {
    const g = this.ctx;
    const s = this.scale;
    const W = this.mapCanvas.width;

    g.fillStyle = '#26292e';   // calzadas
    g.fillRect(0, 0, W, W);

    for (const b of this.world.mapBlocks) {
      g.fillStyle = BLOCK_COLORS[b.type];
      g.fillRect((b.x + HALF) * s, (b.z + HALF) * s, b.w * s, b.d * s);
    }

    // Peatones
    g.fillStyle = '#e8d44d';
    for (const p of game.peds.list) {
      g.fillRect((p.mesh.position.x + HALF) * s - 1, (p.mesh.position.z + HALF) * s - 1, 2, 2);
    }

    // Armas recogibles
    g.fillStyle = '#ff9a3c';
    for (const p of game.pickups.list) {
      if (p.active) g.fillRect((p.x + HALF) * s - 1.5, (p.z + HALF) * s - 1.5, 3, 3);
    }

    // Tráfico
    g.fillStyle = '#f2f2f2';
    for (const c of game.traffic.cars) {
      g.fillRect((c.x + HALF) * s - 1.5, (c.z + HALF) * s - 1.5, 3, 3);
    }

    // Policía (parpadea)
    const flash = Math.sin(performance.now() / 120) > 0;
    g.fillStyle = flash ? '#3a7bff' : '#ff4040';
    for (const c of game.police.cars) {
      g.beginPath();
      g.arc((c.x + HALF) * s, (c.z + HALF) * s, 3, 0, Math.PI * 2);
      g.fill();
    }

    // Jugador (flecha)
    const px = game.mode === 'car' ? game.playerCar.x : game.player.x;
    const pz = game.mode === 'car' ? game.playerCar.z : game.player.z;
    const ang = game.mode === 'car' ? game.playerCar.heading : game.player.angle;
    const mx = (px + HALF) * s, mz = (pz + HALF) * s;
    g.save();
    g.translate(mx, mz);
    g.rotate(Math.PI - ang); // orientar la punta hacia el heading (norte arriba)
    g.fillStyle = '#ffd23e';
    g.beginPath();
    g.moveTo(0, -5);
    g.lineTo(3.4, 4);
    g.lineTo(-3.4, 4);
    g.closePath();
    g.fill();
    g.restore();
  }
}
