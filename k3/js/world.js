// ============================================================
// Generación procedural de la ciudad: calzadas, aceras, bloques,
// edificios con texturas de ventanas, parques, aparcamientos,
// farolas, señalización vial y grafo de navegación del tráfico.
// ============================================================
import * as THREE from 'three';
import { GRID, BLOCK, ROAD, SIDEWALK, SIZE, HALF, roadCenter, blockCenter } from './config.js';
import { rand, pick } from './utils.js';

const BUILDING_COLORS = [0x8a8f98, 0x9c8b7a, 0x7a8a9c, 0xa89c88, 0x6f7d8c, 0x94857a, 0xb0a698, 0x5f6b7a];

// ---------- Texturas procedurales de ventanas ----------
function makeWindowTexture(litRatio) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const g = c.getContext('2d');
  // Fondo claro: el color del material define el tono de la fachada
  g.fillStyle = '#e8e8e8'; g.fillRect(0, 0, 64, 128);
  for (let y = 6; y < 122; y += 12) {
    for (let x = 5; x < 58; x += 11) {
      const lit = Math.random() < litRatio;
      g.fillStyle = lit ? pick(['#ffd98a', '#ffe9b0', '#cfe8ff']) : '#2c3440';
      g.fillRect(x, y, 7, 8);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildWorld(scene) {
  const colliders = [];       // AABBs {minX,maxX,minZ,maxZ}
  const parkingSpots = [];    // {x, z, heading}
  const mapBlocks = [];       // datos para el minimapa
  const group = new THREE.Group();
  scene.add(group);

  // ---------- Suelo base (asfalto de toda la ciudad) ----------
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(SIZE + 60, SIZE + 60),
    new THREE.MeshLambertMaterial({ color: 0x2b2e33 })
  );
  ground.rotation.x = -Math.PI / 2;
  group.add(ground);

  // ---------- Materiales compartidos ----------
  const sidewalkMat = new THREE.MeshLambertMaterial({ color: 0x9aa0a6 });
  const parkMat = new THREE.MeshLambertMaterial({ color: 0x4d7a3f });
  const lotMat = new THREE.MeshLambertMaterial({ color: 0x3a3d42 });
  const roofMat = new THREE.MeshLambertMaterial({ color: 0x4a4d52 });
  const windowTexA = makeWindowTexture(0.35);
  const windowTexB = makeWindowTexture(0.15);
  const facadeMats = BUILDING_COLORS.map((col, i) => new THREE.MeshLambertMaterial({
    color: col, map: i % 2 ? windowTexA : windowTexB,
  }));

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.22, 1.6, 6);
  const leafGeo = new THREE.IcosahedronGeometry(1.5, 0);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b4a2f });
  const leafMats = [0x3f7a35, 0x4d8a3d, 0x35702d].map(c => new THREE.MeshLambertMaterial({ color: c }));

  function addBuilding(x, z, w, d, h) {
    const mats = [pick(facadeMats), pick(facadeMats), roofMat, roofMat, pick(facadeMats), pick(facadeMats)];
    const m = new THREE.Mesh(unitBox, mats);
    m.scale.set(w, h, d);
    m.position.set(x, h / 2, z);
    group.add(m);
    colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  }

  function addTree(x, z) {
    const t = new THREE.Mesh(trunkGeo, trunkMat);
    t.position.set(x, 0.8, z);
    const l = new THREE.Mesh(leafGeo, pick(leafMats));
    l.position.set(x, rand(2.2, 2.8), z);
    l.scale.setScalar(rand(0.8, 1.3));
    group.add(t, l);
    colliders.push({ minX: x - 0.4, maxX: x + 0.4, minZ: z - 0.4, maxZ: z + 0.4 });
  }

  // ---------- Bloques ----------
  const slabGeo = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < GRID; i++) {
    for (let j = 0; j < GRID; j++) {
      const cx = blockCenter(i), cz = blockCenter(j);
      const slabW = BLOCK; // la losa ocupa exactamente el espacio entre calzadas

      const roll = Math.random();
      const type = roll < 0.11 ? 'park' : roll < 0.19 ? 'lot' : 'buildings';

      // Losa elevada (acera / parque / aparcamiento)
      const slab = new THREE.Mesh(slabGeo, type === 'park' ? parkMat : type === 'lot' ? lotMat : sidewalkMat);
      slab.scale.set(slabW, 0.24, slabW);
      slab.position.set(cx, 0.12, cz);
      group.add(slab);
      mapBlocks.push({ x: cx - slabW / 2, z: cz - slabW / 2, w: slabW, d: slabW, type });

      const inner = BLOCK / 2 - SIDEWALK; // radio edificable (13)

      if (type === 'buildings') {
        if (Math.random() < 0.3) {
          // Torre única
          addBuilding(cx, cz, rand(17, 25), rand(17, 25), rand(26, 55));
        } else {
          // 4 parcelas
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
            if (Math.random() < 0.72) {
              addBuilding(
                cx + sx * inner / 2 + rand(-1, 1), cz + sz * inner / 2 + rand(-1, 1),
                rand(9, 12.5), rand(9, 12.5), rand(8, 32)
              );
            }
          }
        }
      } else if (type === 'park') {
        for (let k = 0; k < 5; k++) addTree(cx + rand(-inner, inner), cz + rand(-inner, inner));
      } else {
        // Aparcamiento: plazas en dos filas
        for (let r = -1; r <= 1; r += 2) {
          for (let k = -2; k <= 2; k++) {
            if (Math.random() < 0.75) {
              parkingSpots.push({ x: cx + k * 5, z: cz + r * 7, heading: r > 0 ? 0 : Math.PI });
            }
          }
        }
      }
    }
  }

  // ---------- Líneas discontinuas de carril (InstancedMesh) ----------
  const dashGeo = new THREE.BoxGeometry(0.35, 0.04, 3);
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xd8d8c8 });
  const perGap = Math.floor(BLOCK / 6.5);
  const count = (GRID + 1) * GRID * perGap * 2;
  const dashes = new THREE.InstancedMesh(dashGeo, dashMat, count);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  let n = 0;
  for (let i = 0; i <= GRID; i++) {
    for (let j = 0; j < GRID; j++) {
      const z0 = roadCenter(j) + ROAD / 2 + 2;
      const z1 = roadCenter(j + 1) - ROAD / 2 - 2;
      for (let k = 0; k < perGap; k++) {
        const z = z0 + (z1 - z0) * (k + 0.5) / perGap;
        // Calzada vertical (a lo largo de Z)
        q.setFromAxisAngle(up, 0);
        m4.compose(new THREE.Vector3(roadCenter(i), 0.05, z), q, new THREE.Vector3(1, 1, 1));
        dashes.setMatrixAt(n++, m4);
        // Calzada horizontal (a lo largo de X)
        q.setFromAxisAngle(up, Math.PI / 2);
        m4.compose(new THREE.Vector3(z, 0.05, roadCenter(i)), q, new THREE.Vector3(1, 1, 1));
        dashes.setMatrixAt(n++, m4);
      }
    }
  }
  dashes.count = n;
  group.add(dashes);

  // ---------- Farolas ----------
  const poleGeo = new THREE.CylinderGeometry(0.1, 0.14, 6.4, 6);
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x555a60 });
  const headGeo = new THREE.SphereGeometry(0.32, 8, 6);
  const headMat = new THREE.MeshBasicMaterial({ color: 0xffe9a8 });
  for (let i = 0; i <= GRID; i += 2) {
    for (let j = 0; j <= GRID; j += 2) {
      const x = roadCenter(i) + ROAD / 2 + 1, z = roadCenter(j) + ROAD / 2 + 1;
      const p = new THREE.Mesh(poleGeo, poleMat);
      p.position.set(x, 3.2, z);
      const h = new THREE.Mesh(headGeo, headMat);
      h.position.set(x, 6.5, z);
      group.add(p, h);
    }
  }

  // ---------- Muros invisibles de contorno ----------
  const M = 4;
  colliders.push(
    { minX: -HALF - M, maxX: HALF + M, minZ: -HALF - M, maxZ: -HALF + 1 },
    { minX: -HALF - M, maxX: HALF + M, minZ: HALF - 1, maxZ: HALF + M },
    { minX: -HALF - M, maxX: -HALF + 1, minZ: -HALF, maxZ: HALF },
    { minX: HALF - 1, maxX: HALF + M, minZ: -HALF, maxZ: HALF },
  );

  // ---------- Grafo de tráfico: un nodo por intersección ----------
  const nodes = [];
  for (let i = 0; i <= GRID; i++) {
    for (let j = 0; j <= GRID; j++) {
      nodes.push({ x: roadCenter(i), z: roadCenter(j), i, j });
    }
  }
  const nodeIndex = (i, j) => i * (GRID + 1) + j;
  const neighbors = (idx) => {
    const { i, j } = nodes[idx];
    const out = [];
    if (i > 0) out.push(nodeIndex(i - 1, j));
    if (i < GRID) out.push(nodeIndex(i + 1, j));
    if (j > 0) out.push(nodeIndex(i, j - 1));
    if (j < GRID) out.push(nodeIndex(i, j + 1));
    return out;
  };

  return { colliders, parkingSpots, mapBlocks, graph: { nodes, neighbors, nodeIndex } };
}
