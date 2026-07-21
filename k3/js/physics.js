// ============================================================
// Físicas ligeras propias (arcade): colisiones círculo-AABB en
// el plano XZ. Los edificios son AABBs estáticos; jugador, coches
// y peatones se aproximan a círculos. Es el enfoque estándar para
// prototipos arcade: barato, estable y sin dependencias nativas.
// ============================================================

// Colisión círculo vs AABB. Devuelve {nx, nz, depth} o null.
export function circleVsAABB(cx, cz, r, box) {
  const qx = Math.max(box.minX, Math.min(cx, box.maxX));
  const qz = Math.max(box.minZ, Math.min(cz, box.maxZ));
  const dx = cx - qx, dz = cz - qz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return null;

  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    return { nx: dx / d, nz: dz / d, depth: r - d };
  }
  // Centro dentro de la caja: empujar por la cara más cercana
  const pushL = cx - box.minX + r, pushR = box.maxX - cx + r;
  const pushT = cz - box.minZ + r, pushB = box.maxZ - cz + r;
  const m = Math.min(pushL, pushR, pushT, pushB);
  if (m === pushL) return { nx: -1, nz: 0, depth: pushL };
  if (m === pushR) return { nx: 1, nz: 0, depth: pushR };
  if (m === pushT) return { nx: 0, nz: -1, depth: pushT };
  return { nx: 0, nz: 1, depth: pushB };
}

// Resuelve un cuerpo circular contra todos los colliders.
// body: { x, z, r }. Devuelve la normal del último impacto (o null).
export function resolveCircle(body, colliders) {
  let hit = null;
  for (let i = 0; i < colliders.length; i++) {
    const c = circleVsAABB(body.x, body.z, body.r, colliders[i]);
    if (c) {
      body.x += c.nx * c.depth;
      body.z += c.nz * c.depth;
      hit = c;
    }
  }
  return hit;
}

// Empuja un círculo fuera de los edificios y anula la velocidad normal.
// Usado por los coches (2 círculos: morro y zaga).
export function resolveCarCircle(cx, cz, r, vel, colliders) {
  const body = { x: cx, z: cz, r };
  const hit = resolveCircle(body, colliders);
  if (hit) {
    const vn = vel.x * hit.nx + vel.z * hit.nz;
    if (vn < 0) {
      vel.x -= hit.nx * vn * 1.2;   // pequeño rebote
      vel.z -= hit.nz * vn * 1.2;
    }
  }
  return { x: body.x, z: body.z, hit };
}

// Colisión círculo-círculo con separación posicional.
export function circlePush(ax, az, ar, bx, bz, br) {
  const dx = bx - ax, dz = bz - az;
  const rr = ar + br;
  const d2 = dx * dx + dz * dz;
  if (d2 >= rr * rr || d2 < 1e-9) return null;
  const d = Math.sqrt(d2);
  return { nx: dx / d, nz: dz / d, depth: rr - d };
}

// Rayo 2D (plano XZ) contra AABB (test de losas).
// Devuelve la distancia t al impacto o null.
export function rayVsAABB(ox, oz, dx, dz, box, maxT) {
  let tmin = 0, tmax = maxT;
  if (Math.abs(dx) < 1e-9) {
    if (ox < box.minX || ox > box.maxX) return null;
  } else {
    let t1 = (box.minX - ox) / dx, t2 = (box.maxX - ox) / dx;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  if (Math.abs(dz) < 1e-9) {
    if (oz < box.minZ || oz > box.maxZ) return null;
  } else {
    let t1 = (box.minZ - oz) / dz, t2 = (box.maxZ - oz) / dz;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  return tmin;
}
