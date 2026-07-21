// Generación procedural de la ciudad: calzadas pintadas sobre un plano con
// textura de canvas, edificios instanciados, parques con árboles, y registro
// de colisionadores. También pre-renderiza la imagen base del minimapa.

import * as THREE from 'three';
import { CONFIG, gridLine, GRID_MIN, GRID_MAX } from './config.js';

// RNG determinista para que la ciudad sea siempre la misma.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildCity(scene, physics, maxAnisotropy) {
  const rand = mulberry32(1337);
  const { CELL, ROAD_HALF, SIDEWALK, GRID_LINES, WORLD_HALF } = CONFIG;
  const NB = GRID_LINES - 1; // manzanas por eje

  // ---- Elegir manzanas que serán parques ----
  const parks = [];
  for (let i = 0; i < NB; i++) {
    parks.push([]);
    for (let j = 0; j < NB; j++) parks[i].push(false);
  }
  let parksLeft = 6;
  while (parksLeft > 0) {
    const i = Math.floor(rand() * NB), j = Math.floor(rand() * NB);
    if (!parks[i][j]) { parks[i][j] = true; parksLeft--; }
  }

  // ============================================================
  //  SUELO: una única textura canvas con calles, aceras y parques
  // ============================================================
  const TEX = 2048;
  const WORLD = WORLD_HALF * 2;
  const s = TEX / WORLD;                       // px por unidad de mundo
  const px = (v) => (v + WORLD_HALF) * s;      // mundo -> px

  const ground2d = document.createElement('canvas');
  ground2d.width = TEX; ground2d.height = TEX;
  const g = ground2d.getContext('2d');

  // Base: hierba del borde exterior
  g.fillStyle = '#4c6b3c';
  g.fillRect(0, 0, TEX, TEX);

  // Manzanas (acera clara + interior)
  for (let i = 0; i < NB; i++) {
    for (let j = 0; j < NB; j++) {
      const x0 = gridLine(i) + ROAD_HALF, z0 = gridLine(j) + ROAD_HALF;
      const size = CELL - ROAD_HALF * 2;
      g.fillStyle = '#9a978c';               // acera
      g.fillRect(px(x0), px(z0), size * s, size * s);
      g.fillStyle = parks[i][j] ? '#4f7a40' : '#7b786e';  // interior
      g.fillRect(px(x0 + SIDEWALK), px(z0 + SIDEWALK),
                 (size - SIDEWALK * 2) * s, (size - SIDEWALK * 2) * s);
    }
  }

  // Calzadas
  g.fillStyle = '#33343a';
  for (let i = 0; i < GRID_LINES; i++) {
    const L = gridLine(i);
    g.fillRect(px(GRID_MIN - ROAD_HALF), px(L - ROAD_HALF), (GRID_MAX - GRID_MIN + ROAD_HALF * 2) * s, ROAD_HALF * 2 * s);
    g.fillRect(px(L - ROAD_HALF), px(GRID_MIN - ROAD_HALF), ROAD_HALF * 2 * s, (GRID_MAX - GRID_MIN + ROAD_HALF * 2) * s);
  }

  // Línea central discontinua (amarilla) por cada tramo entre cruces
  g.fillStyle = '#c8a13a';
  const dashLen = 3, gapLen = 3, dashW = 0.5;
  for (let i = 0; i < GRID_LINES; i++) {
    const L = gridLine(i);
    for (let seg = 0; seg < NB; seg++) {
      const a = gridLine(seg) + ROAD_HALF + 2;
      const b = gridLine(seg + 1) - ROAD_HALF - 2;
      for (let d = a; d + dashLen <= b; d += dashLen + gapLen) {
        g.fillRect(px(d), px(L - dashW / 2), dashLen * s, dashW * s);           // calle horizontal
        g.fillRect(px(L - dashW / 2), px(d), dashW * s, dashLen * s);           // calle vertical
      }
    }
  }

  // Pasos de cebra en cada cruce
  g.fillStyle = '#cfcfcf';
  const stripe = 0.7, stripeGap = 0.7, cwWidth = 5.5, cwInset = ROAD_HALF + 0.6;
  for (let i = 0; i < GRID_LINES; i++) {
    for (let j = 0; j < GRID_LINES; j++) {
      const X = gridLine(i), Z = gridLine(j);
      for (let k = -4; k <= 4; k++) {
        const off = k * (stripe + stripeGap);
        // norte y sur del cruce (cruzando la calle vertical)
        g.fillRect(px(X + off - stripe / 2), px(Z - cwInset - 2.2), stripe * s, 2.2 * s);
        g.fillRect(px(X + off - stripe / 2), px(Z + cwInset), stripe * s, 2.2 * s);
        // este y oeste (cruzando la calle horizontal)
        g.fillRect(px(X - cwInset - 2.2), px(Z + off - stripe / 2), 2.2 * s, stripe * s);
        g.fillRect(px(X + cwInset), px(Z + off - stripe / 2), 2.2 * s, stripe * s);
      }
    }
  }
  void cwWidth;

  const groundTex = new THREE.CanvasTexture(ground2d);
  groundTex.colorSpace = THREE.SRGBColorSpace;
  groundTex.anisotropy = maxAnisotropy;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD, WORLD),
    new THREE.MeshLambertMaterial({ map: groundTex })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // ============================================================
  //  EDIFICIOS (InstancedMesh con textura de ventanas)
  // ============================================================
  const win2d = document.createElement('canvas');
  win2d.width = 128; win2d.height = 256;
  const w = win2d.getContext('2d');
  w.fillStyle = '#8b8e96';
  w.fillRect(0, 0, 128, 256);
  for (let row = 0; row < 16; row++) {
    for (let col = 0; col < 6; col++) {
      const lit = Math.random() < 0.22;
      w.fillStyle = lit ? '#ffe9a8' : '#39404e';
      w.fillRect(6 + col * 20, 6 + row * 16, 13, 9);
    }
  }
  const winTex = new THREE.CanvasTexture(win2d);
  winTex.colorSpace = THREE.SRGBColorSpace;

  const wallMat = new THREE.MeshLambertMaterial({ map: winTex });
  const roofMat = new THREE.MeshLambertMaterial({ color: 0x3c3f45 });
  // Orden de caras de BoxGeometry: +x, -x, +y, -y, +z, -z
  const boxMats = [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat];

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  boxGeo.translate(0, 0.5, 0); // origen en la base

  // Primero calculamos todos los edificios, luego creamos la malla instanciada
  const lots = [];
  const palette = [0xb9b3a8, 0x9fb3c8, 0xc4a48a, 0x8f9aa8, 0xb08f8f, 0xa8b89a, 0xd0c8b0];
  for (let i = 0; i < NB; i++) {
    for (let j = 0; j < NB; j++) {
      if (parks[i][j]) continue;
      const bx = gridLine(i) + ROAD_HALF + SIDEWALK;   // zona edificable
      const bz = gridLine(j) + ROAD_HALF + SIDEWALK;
      const zone = CELL - (ROAD_HALF + SIDEWALK) * 2;  // 40x40
      const half = zone / 2;
      // 2x2 sub-parcelas
      for (let li = 0; li < 2; li++) {
        for (let lj = 0; lj < 2; lj++) {
          if (rand() < 0.12) continue;                 // parcela vacía (plaza)
          const sx = 10 + rand() * 7;                  // huella 10..17
          const sz = 10 + rand() * 7;
          const cx = bx + li * half + half / 2 + (rand() - 0.5) * (half - sx - 2);
          const cz = bz + lj * half + half / 2 + (rand() - 0.5) * (half - sz - 2);
          const r = rand();
          const h = r < 0.55 ? 8 + rand() * 8 : (r < 0.88 ? 16 + rand() * 14 : 30 + rand() * 22);
          const color = palette[Math.floor(rand() * palette.length)];
          lots.push({ cx, cz, sx, sz, h, color });
          physics.addBox(cx - sx / 2, cx + sx / 2, cz - sz / 2, cz + sz / 2);
        }
      }
    }
  }

  const buildings = new THREE.InstancedMesh(boxGeo, boxMats, lots.length);
  const m4 = new THREE.Matrix4();
  const col = new THREE.Color();
  lots.forEach((b, idx) => {
    m4.makeScale(b.sx, b.h, b.sz);
    m4.setPosition(b.cx, 0, b.cz);
    buildings.setMatrixAt(idx, m4);
    buildings.setColorAt(idx, col.setHex(b.color));
  });
  buildings.castShadow = true;
  buildings.receiveShadow = true;
  scene.add(buildings);

  // ============================================================
  //  ÁRBOLES en los parques
  // ============================================================
  const treeSpots = [];
  for (let i = 0; i < NB; i++) {
    for (let j = 0; j < NB; j++) {
      if (!parks[i][j]) continue;
      const bx = gridLine(i) + ROAD_HALF + SIDEWALK + 3;
      const bz = gridLine(j) + ROAD_HALF + SIDEWALK + 3;
      const zone = CELL - (ROAD_HALF + SIDEWALK) * 2 - 6;
      const n = 7 + Math.floor(rand() * 4);
      for (let t = 0; t < n; t++) {
        const x = bx + rand() * zone;
        const z = bz + rand() * zone;
        const sc = 0.8 + rand() * 0.7;
        treeSpots.push({ x, z, sc });
        physics.addBox(x - 0.5, x + 0.5, z - 0.5, z + 0.5);
      }
    }
  }
  const trunkGeo = new THREE.CylinderGeometry(0.25, 0.35, 2.2, 6);
  trunkGeo.translate(0, 1.1, 0);
  const crownGeo = new THREE.IcosahedronGeometry(1.8, 0);
  crownGeo.translate(0, 3.4, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: 0x6b4a2d }), treeSpots.length);
  const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshLambertMaterial({ color: 0x3f7a34 }), treeSpots.length);
  treeSpots.forEach((t, idx) => {
    m4.makeScale(t.sc, t.sc, t.sc);
    m4.setPosition(t.x, 0, t.z);
    trunks.setMatrixAt(idx, m4);
    crowns.setMatrixAt(idx, m4);
  });
  crowns.castShadow = true;
  scene.add(trunks, crowns);

  // ============================================================
  //  Imagen base del minimapa (se recorta en tiempo real en el HUD)
  // ============================================================
  const MM = 1024;
  const mm2d = document.createElement('canvas');
  mm2d.width = MM; mm2d.height = MM;
  const m = mm2d.getContext('2d');
  const ms = MM / WORLD;
  const mpx = (v) => (v + WORLD_HALF) * ms;
  m.fillStyle = '#20242c';
  m.fillRect(0, 0, MM, MM);
  for (let i = 0; i < NB; i++) {
    for (let j = 0; j < NB; j++) {
      const x0 = gridLine(i) + ROAD_HALF, z0 = gridLine(j) + ROAD_HALF;
      const size = CELL - ROAD_HALF * 2;
      m.fillStyle = parks[i][j] ? '#2f4a2c' : '#39404c';
      m.fillRect(mpx(x0), mpx(z0), size * ms, size * ms);
    }
  }
  m.strokeStyle = '#8b93a3';
  m.lineWidth = ROAD_HALF * 2 * ms * 0.55;
  m.lineCap = 'round';
  for (let i = 0; i < GRID_LINES; i++) {
    const L = gridLine(i);
    m.beginPath();
    m.moveTo(mpx(GRID_MIN - ROAD_HALF), mpx(L));
    m.lineTo(mpx(GRID_MAX + ROAD_HALF), mpx(L));
    m.moveTo(mpx(L), mpx(GRID_MIN - ROAD_HALF));
    m.lineTo(mpx(L), mpx(GRID_MAX + ROAD_HALF));
    m.stroke();
  }

  return { parks, minimapImage: mm2d, rand };
}
