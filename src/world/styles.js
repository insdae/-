import { hexToRgb } from '../core/utils.js';

// Facade styles understood by the facade shader (must match FacadeMaterial.js)
export const STYLE = {
  HISTORIC: 0,
  STALIN: 1,
  KHRUSH: 2,
  PANEL: 3,
  MODERN: 4,
  OFFICE: 5,
  MALL: 6,
  HOUSE: 7,
  INDUSTRIAL: 8,
  SCHOOL: 9,
  CHURCH: 10,
  MUSEUM: 11,
  STAND: 12,
  ARCH: 13,
  CONCRETE: 14,
  CHIMNEY: 15,
};

const PAL = {
  [STYLE.HISTORIC]: ['#e8d9b0', '#e3c46a', '#d9b37a', '#b9cfa5', '#e2b7a5', '#ece8de', '#b8cad6', '#c98f6b', '#e9cf9a', '#d7c6dd'],
  [STYLE.STALIN]: ['#d8c3a0', '#c9aea0', '#dcc28c', '#bdb6aa', '#d6b48f', '#cfc8b8'],
  [STYLE.KHRUSH]: ['#dcd8cc', '#cdbb99', '#b9b8b2', '#a8634a', '#d8d2c0', '#c2b7a0'],
  [STYLE.PANEL]: ['#c8c8c2', '#dedbd2', '#d2c6ae', '#c9cfd3', '#d8d0c4', '#bfc4c0'],
  [STYLE.MODERN]: ['#d6d8da', '#e6e0d4', '#c9ccce', '#d8cfc0', '#b8bcc0', '#e8e4dc'],
  [STYLE.OFFICE]: ['#3d5d7e', '#3e6b62', '#4a5258', '#6b5a45', '#365a78', '#55666f'],
  [STYLE.MALL]: ['#c7c9cc', '#e0dcd2', '#3a4656', '#b9b2a6', '#8b98a6'],
  [STYLE.HOUSE]: ['#efe6d4', '#e8d6b5', '#d6c4a0', '#c9cfd1', '#e6c8a8', '#b7c7a3', '#cfa38a', '#9a5a43', '#f0ece2', '#d9d2b8', '#c4b49a'],
  [STYLE.INDUSTRIAL]: ['#9aa1a6', '#b8b2a2', '#6e8aa3', '#a8a59a', '#7b8a7a', '#c2b59b', '#8d7f6e'],
  [STYLE.SCHOOL]: ['#e5d6b0', '#c87e5c', '#e0ddd2', '#d8c08c'],
  [STYLE.CHURCH]: ['#f4f3ee'],
  [STYLE.MUSEUM]: ['#f2f0ea'],
  [STYLE.STAND]: ['#b8b8b4'],
  [STYLE.ARCH]: ['#c8dcc8', '#e8dcc0'],
  [STYLE.CONCRETE]: ['#b5b2ab', '#a9a59c', '#c2bfb6', '#9d9a92'],
  [STYLE.CHIMNEY]: ['#b85a46'],
};

const ROOF_PAL = ['#6f3b2c', '#8a4a33', '#3d5a45', '#4c6656', '#3e5878', '#6b6e70', '#5f6366', '#6b4a36', '#a85a3a', '#7a7d80', '#4f5d6a'];

export function pickColor(style, rng) {
  const list = PAL[style] || PAL[STYLE.CONCRETE];
  const c = hexToRgb(rng.pick(list));
  const v = 0.94 + rng.next() * 0.1;
  return [Math.min(1, c[0] * v), Math.min(1, c[1] * v), Math.min(1, c[2] * v)];
}

export function pickRoofColor(rng) {
  return hexToRgb(rng.pick(ROOF_PAL));
}

export const STYLE_STRENGTH = {
  // relative structural strength (higher = harder to destroy)
  [STYLE.HISTORIC]: 0.9,
  [STYLE.STALIN]: 1.2,
  [STYLE.KHRUSH]: 0.9,
  [STYLE.PANEL]: 1.0,
  [STYLE.MODERN]: 1.3,
  [STYLE.OFFICE]: 1.4,
  [STYLE.MALL]: 0.8,
  [STYLE.HOUSE]: 0.55,
  [STYLE.INDUSTRIAL]: 0.7,
  [STYLE.SCHOOL]: 1.0,
  [STYLE.CHURCH]: 1.5,
  [STYLE.MUSEUM]: 1.3,
  [STYLE.STAND]: 1.1,
  [STYLE.ARCH]: 1.2,
  [STYLE.CONCRETE]: 1.0,
  [STYLE.CHIMNEY]: 1.0,
};
