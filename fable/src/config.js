// Parámetros globales del mundo y del gameplay.

export const CONFIG = {
  // ---- Trazado urbano ----
  CELL: 64,            // distancia entre ejes de calles
  ROAD_HALF: 8,        // media anchura de calzada
  LANE_OFFSET: 4,      // separación del carril respecto al eje de la calle
  SIDEWALK: 4,         // anchura de acera dentro de cada manzana
  GRID_LINES: 9,       // nº de calles por eje (de -4 a +4) => 8x8 manzanas
  WORLD_HALF: 288,     // semiextensión total del mundo (con margen exterior)

  // ---- Jugador ----
  WALK_SPEED: 4.2,
  RUN_SPEED: 8.5,
  PLAYER_RADIUS: 0.45,
  HEALTH_MAX: 100,
  HEALTH_REGEN: 3,       // puntos por segundo
  CAR_HIT_DAMAGE: 34,    // daño al ser atropellado

  // ---- Vehículos ----
  CAR_ACCEL: 16,
  CAR_BRAKE: 26,
  CAR_MAX_SPEED: 32,     // ~115 km/h
  CAR_MAX_REVERSE: 9,
  CAR_FRICTION: 3.2,     // rozamiento al soltar acelerador
  CAR_STEER_RATE: 2.4,   // rad/s a velocidad de referencia
  CAR_HALF_LEN: 2.15,
  CAR_HALF_WID: 1.0,
  ENTER_DISTANCE: 3.6,

  // ---- IA ----
  TRAFFIC_COUNT: 14,     // coches circulando
  PARKED_COUNT: 8,       // coches aparcados (se pueden robar)
  PED_COUNT: 36,
  TRAFFIC_SPEED: 10,
  TRAFFIC_SPEED_TURN: 5.5,
  PED_SPEED: 1.6,

  // ---- Economía ----
  MONEY_PICKUPS: 26,
  MONEY_VALUE: 50,
};

// Direcciones cardinales para la red viaria: 0:+x  1:+z  2:-x  3:-z
export const DIRS = [
  { x: 1, z: 0 },
  { x: 0, z: 1 },
  { x: -1, z: 0 },
  { x: 0, z: -1 },
];

export function dirAngle(d) {
  return Math.atan2(DIRS[d].x, DIRS[d].z);
}

// Coordenada de los ejes de calle: i en [0, GRID_LINES-1] -> posición en el mundo
export function gridLine(i) {
  return (i - (CONFIG.GRID_LINES - 1) / 2) * CONFIG.CELL;
}

export const GRID_MIN = gridLine(0);
export const GRID_MAX = gridLine(CONFIG.GRID_LINES - 1);
