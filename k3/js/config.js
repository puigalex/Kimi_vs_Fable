// ============================================================
// Configuración global del mundo y del gameplay
// ============================================================

// --- Retícula urbana ---
export const GRID = 9;              // bloques por eje (GRID x GRID)
export const BLOCK = 34;            // tamaño del bloque edificable (m)
export const ROAD = 14;             // ancho de calzada (m)
export const SIDEWALK = 4;          // ancho de acera (m)
export const CELL = BLOCK + ROAD;   // paso de la retícula
export const SIZE = GRID * CELL + ROAD;   // tamaño total de la ciudad
export const HALF = SIZE / 2;

// Centro de la calzada i-ésima (i = 0..GRID)
export const roadCenter = (i) => -HALF + ROAD / 2 + i * CELL;
// Centro del bloque (i,j) con i,j = 0..GRID-1
export const blockCenter = (i) => -HALF + ROAD + BLOCK / 2 + i * CELL;

// --- Jugador a pie ---
export const P_WALK = 6;            // m/s
export const P_RUN = 11;            // m/s
export const P_RADIUS = 0.5;
export const P_MAX_HP = 100;
export const P_REGEN_DELAY = 8;     // s sin daño antes de regenerar
export const P_REGEN_RATE = 6;      // hp/s

// --- Coche (modelo arcade) ---
export const CAR_ACCEL = 16;
export const CAR_BRAKE = 34;
export const CAR_MAX_FWD = 32;      // m/s (~115 km/h)
export const CAR_MAX_REV = -11;
export const CAR_DRAG = 0.55;
export const CAR_GRIP = 9;          // fricción lateral (1/s)
export const CAR_GRIP_HB = 1.6;     // con freno de mano
export const CAR_STEER_MAX = 0.58;  // rad
export const CAR_STEER_SPEED = 6;   // velocidad de giro del volante
export const CAR_WHEELBASE = 2.6;

// --- IA ---
export const TRAFFIC_COUNT = 12;
export const TRAFFIC_SPEED = 0.55;  // fracción del acelerador
export const PED_COUNT = 26;
export const PED_SPEED = 2.2;
export const LANE_OFFSET = 3.2;     // circulación por la derecha

// --- Nivel de búsqueda / policía ---
export const WANTED_MAX = 5;
export const WANTED_DECAY = 18;     // s sin delitos para perder una estrella
export const POLICE_SPEED = 0.95;
