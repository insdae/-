// World-wide constants. 1 unit = 1 meter. North = -Z, East = +X.
export const HALF = 2000; // world spans [-HALF, HALF] on X and Z
export const SIZE = HALF * 2;
export const ZRES = 2; // zone raster resolution (m)
export const ZN = SIZE / ZRES; // zone raster cells per side
export const CHUNK = 1000; // render chunk size
export const NCHUNK = SIZE / CHUNK;

export const PLATEAU_Y = 0;
export const VALLEY_Y = -14;
export const RIVER_WATER_Y = -15.6;

// Zone types for the city raster
export const ZONE = {
  EMPTY: 0,
  ROAD: 1,
  SIDEWALK: 2,
  WATER: 3,
  PARK: 4,
  BUILDING: 5,
  PLAZA: 6,
  RAIL: 7,
  YARD: 8,
  FIELD: 9,
  SAND: 10,
  FOREST: 11,
  PLOT: 12,
  PARKING: 13,
  RESERVED: 14,
  PATH: 15,
};

// Escarpment (Ivanova Hora edge) & Vorskla river centerline as functions of z
export function escarpX(z) {
  return 1060 + 70 * Math.sin(z / 520 + 0.4) + 30 * Math.sin(z / 170 + 1.3);
}
export function riverX(z) {
  return 1620 + 120 * Math.sin(z / 430 + 0.8) + 45 * Math.sin(z / 160 + 2.1);
}
export const RIVER_HALF_W = 42;

export function chunkIndex(x, z) {
  const cx = Math.min(NCHUNK - 1, Math.max(0, Math.floor((x + HALF) / CHUNK)));
  const cz = Math.min(NCHUNK - 1, Math.max(0, Math.floor((z + HALF) / CHUNK)));
  return cz * NCHUNK + cx;
}
