// HUD en HTML/CSS sobre el canvas WebGL: minimapa circular, barra de vida,
// dinero, reloj, velocímetro, avisos de interacción y pantalla de muerte.

import { CONFIG } from './config.js';

export class HUD {
  constructor(minimapImage) {
    this.minimapImage = minimapImage;
    this.mm = document.getElementById('minimap');
    this.mmCtx = this.mm.getContext('2d');
    this.healthBar = document.getElementById('health-bar');
    this.moneyEl = document.getElementById('money');
    this.clockEl = document.getElementById('clock');
    this.speedoEl = document.getElementById('speedo');
    this.promptEl = document.getElementById('prompt');
    this.bigEl = document.getElementById('big-message');
    this.deathEl = document.getElementById('death-screen');
    this.helpEl = document.getElementById('controls-help');
    this.weaponEl = document.getElementById('weapon');
    this.weaponNameEl = document.getElementById('weapon-name');
    this.weaponAmmoEl = document.getElementById('weapon-ammo');
    this.stars = document.querySelectorAll('#wanted .star');
    this.bigTimer = 0;
  }

  toggleHelp() {
    this.helpEl.classList.toggle('hidden');
  }

  setPrompt(html) {
    if (html) {
      this.promptEl.innerHTML = html;
      this.promptEl.classList.remove('hidden');
    } else {
      this.promptEl.classList.add('hidden');
    }
  }

  bigMessage(text) {
    this.bigEl.textContent = text;
    this.bigEl.classList.remove('hidden');
    // Reiniciar la animación CSS
    this.bigEl.style.animation = 'none';
    void this.bigEl.offsetWidth;
    this.bigEl.style.animation = '';
    this.bigTimer = 2.2;
  }

  showDeath(show) {
    this.deathEl.classList.toggle('hidden', !show);
  }

  update(dt, player, drivingCar, gameMinutes, cars, pickups, weaponPickups, wanted, weaponDefs) {
    // Vida
    const hp = Math.max(0, player.health) / CONFIG.HEALTH_MAX;
    this.healthBar.style.width = (hp * 100).toFixed(1) + '%';
    this.healthBar.classList.toggle('low', hp < 0.3);

    // Dinero y reloj
    this.moneyEl.textContent = '$ ' + player.money;
    const mins = Math.floor(gameMinutes) % (24 * 60);
    const hh = String(Math.floor(mins / 60)).padStart(2, '0');
    const mm = String(mins % 60).padStart(2, '0');
    this.clockEl.textContent = hh + ':' + mm;

    // Velocímetro
    if (drivingCar) {
      this.speedoEl.classList.remove('hidden');
      this.speedoEl.textContent = Math.round(Math.abs(drivingCar.speed) * 3.6) + ' km/h';
    } else {
      this.speedoEl.classList.add('hidden');
    }

    // Arma equipada y munición
    if (player.currentWeapon !== 'none') {
      this.weaponEl.classList.remove('hidden');
      this.weaponNameEl.textContent = weaponDefs[player.currentWeapon].name;
      this.weaponAmmoEl.textContent = player.ammo[player.currentWeapon];
    } else {
      this.weaponEl.classList.add('hidden');
    }

    // Estrellas de búsqueda
    const level = Math.min(3, Math.ceil(wanted - 0.01));
    this.stars.forEach((s, i) => s.classList.toggle('off', i >= level));

    if (this.bigTimer > 0) {
      this.bigTimer -= dt;
      if (this.bigTimer <= 0) this.bigEl.classList.add('hidden');
    }

    this.drawMinimap(player, drivingCar, cars, pickups, weaponPickups);
  }

  drawMinimap(player, drivingCar, cars, pickups, weaponPickups) {
    const ctx = this.mmCtx;
    const S = this.mm.width;               // 220
    const img = this.minimapImage;         // 1024 px = mundo completo
    const WORLD = CONFIG.WORLD_HALF * 2;
    const viewRadius = 85;                 // unidades de mundo visibles
    const pxPerUnit = img.width / WORLD;

    const px = player.position.x;
    const pz = player.position.z;

    ctx.clearRect(0, 0, S, S);
    ctx.save();
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2);
    ctx.clip();

    const srcSize = viewRadius * 2 * pxPerUnit;
    const sx = (px + CONFIG.WORLD_HALF) * pxPerUnit - srcSize / 2;
    const sz = (pz + CONFIG.WORLD_HALF) * pxPerUnit - srcSize / 2;
    ctx.fillStyle = '#14171d';
    ctx.fillRect(0, 0, S, S);
    ctx.drawImage(img, sx, sz, srcSize, srcSize, 0, 0, S, S);

    const toMap = (wx, wz) => ({
      x: S / 2 + ((wx - px) / viewRadius) * (S / 2),
      y: S / 2 + ((wz - pz) / viewRadius) * (S / 2),
    });

    // Recogibles de dinero
    ctx.fillStyle = '#5be07a';
    for (const pk of pickups) {
      if (!pk.visible) continue;
      const m = toMap(pk.position.x, pk.position.z);
      ctx.beginPath();
      ctx.arc(m.x, m.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Armas en el suelo
    if (weaponPickups) {
      ctx.fillStyle = '#ffa63e';
      for (const wp of weaponPickups) {
        if (wp.respawnIn > 0) continue;
        const m = toMap(wp.mesh.position.x, wp.mesh.position.z);
        ctx.beginPath();
        ctx.arc(m.x, m.y, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Otros coches
    ctx.fillStyle = '#e8e8e8';
    for (const c of cars) {
      if (c === drivingCar) continue;
      const m = toMap(c.position.x, c.position.z);
      if (m.x < -5 || m.x > S + 5 || m.y < -5 || m.y > S + 5) continue;
      ctx.fillRect(m.x - 2, m.y - 2, 4, 4);
    }

    // Jugador: flecha orientada
    const heading = drivingCar ? drivingCar.heading : player.heading;
    ctx.save();
    ctx.translate(S / 2, S / 2);
    ctx.rotate(Math.PI - heading);     // mapa norte-arriba: rumbo +z apunta hacia abajo
    ctx.fillStyle = '#ffd166';
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }
}
