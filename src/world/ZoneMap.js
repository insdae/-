import { HALF, ZRES, ZN, ZONE } from './constants.js';

// A 2m-resolution raster of the whole city describing what occupies each cell.
// Used for procedural placement, ground texturing and the minimap.
export class ZoneMap {
  constructor() {
    this.data = new Uint8Array(ZN * ZN);
  }
  cell(x) {
    return Math.floor((x + HALF) / ZRES);
  }
  inBounds(i, j) {
    return i >= 0 && j >= 0 && i < ZN && j < ZN;
  }
  get(x, z) {
    const i = this.cell(x), j = this.cell(z);
    if (!this.inBounds(i, j)) return ZONE.RESERVED;
    return this.data[j * ZN + i];
  }
  set(x, z, v) {
    const i = this.cell(x), j = this.cell(z);
    if (this.inBounds(i, j)) this.data[j * ZN + i] = v;
  }
  // Iterate raster cells covered by a rotated rectangle (center, w along local x, d along local z)
  forRect(cx, cz, w, d, rot, fn) {
    const c = Math.cos(rot), s = Math.sin(rot);
    const hw = w / 2, hd = d / 2;
    const ex = Math.abs(c * hw) + Math.abs(s * hd);
    const ez = Math.abs(s * hw) + Math.abs(c * hd);
    const i0 = Math.max(0, this.cell(cx - ex)), i1 = Math.min(ZN - 1, this.cell(cx + ex));
    const j0 = Math.max(0, this.cell(cz - ez)), j1 = Math.min(ZN - 1, this.cell(cz + ez));
    for (let j = j0; j <= j1; j++) {
      const z = -HALF + (j + 0.5) * ZRES - cz;
      for (let i = i0; i <= i1; i++) {
        const x = -HALF + (i + 0.5) * ZRES - cx;
        // local coords (three.js rotation.y = rot): lx = c*x - s*z ; lz = s*x + c*z
        const lx = c * x - s * z, lz = s * x + c * z;
        if (lx >= -hw && lx <= hw && lz >= -hd && lz <= hd) {
          if (fn(j * ZN + i) === false) return false;
        }
      }
    }
    return true;
  }
  fillRect(cx, cz, w, d, rot, v, onlyOver = null) {
    const data = this.data;
    this.forRect(cx, cz, w, d, rot, (k) => {
      if (onlyOver === null || onlyOver.includes(data[k])) data[k] = v;
    });
  }
  // true if every covered cell is in the allowed set (Uint8 lookup table)
  isFree(cx, cz, w, d, rot, allowedLUT) {
    const data = this.data;
    const hw = w / 2, hd = d / 2;
    if (cx - hw < -HALF + 4 || cx + hw > HALF - 4 || cz - hd < -HALF + 4 || cz + hd > HALF - 4) return false;
    return this.forRect(cx, cz, w, d, rot, (k) => allowedLUT[data[k]] === 1);
  }
  fillCircle(cx, cz, r, v, onlyOver = null) {
    const i0 = Math.max(0, this.cell(cx - r)), i1 = Math.min(ZN - 1, this.cell(cx + r));
    const j0 = Math.max(0, this.cell(cz - r)), j1 = Math.min(ZN - 1, this.cell(cz + r));
    const r2 = r * r;
    for (let j = j0; j <= j1; j++) {
      const z = -HALF + (j + 0.5) * ZRES - cz;
      for (let i = i0; i <= i1; i++) {
        const x = -HALF + (i + 0.5) * ZRES - cx;
        if (x * x + z * z <= r2) {
          const k = j * ZN + i;
          if (onlyOver === null || onlyOver.includes(this.data[k])) this.data[k] = v;
        }
      }
    }
  }
  fillRing(cx, cz, r0, r1, v, onlyOver = null) {
    const i0 = Math.max(0, this.cell(cx - r1)), i1 = Math.min(ZN - 1, this.cell(cx + r1));
    const j0 = Math.max(0, this.cell(cz - r1)), j1 = Math.min(ZN - 1, this.cell(cz + r1));
    for (let j = j0; j <= j1; j++) {
      const z = -HALF + (j + 0.5) * ZRES - cz;
      for (let i = i0; i <= i1; i++) {
        const x = -HALF + (i + 0.5) * ZRES - cx;
        const d = Math.hypot(x, z);
        if (d >= r0 && d <= r1) {
          const k = j * ZN + i;
          if (onlyOver === null || onlyOver.includes(this.data[k])) this.data[k] = v;
        }
      }
    }
  }
  // Capsule along a segment
  fillSegment(ax, az, bx, bz, width, v, onlyOver = null) {
    const cx = (ax + bx) / 2, cz = (az + bz) / 2;
    const len = Math.hypot(bx - ax, bz - az);
    const rot = Math.atan2(-(bz - az), bx - ax);
    this.fillRect(cx, cz, len, width, rot, v, onlyOver);
    this.fillCircle(ax, az, width / 2, v, onlyOver);
    this.fillCircle(bx, bz, width / 2, v, onlyOver);
  }
  static lut(list) {
    const l = new Uint8Array(256);
    for (const v of list) l[v] = 1;
    return l;
  }
}
