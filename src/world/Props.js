import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HALF } from './constants.js';
import { RNG, hash1, clamp } from '../core/utils.js';

const PCHUNK = 500;
const PN = (HALF * 2) / PCHUNK;
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

function colorize(geo, r, g, b, vary = 0, seed = 1) {
  const n = geo.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const y = geo.attributes.position.getY(i);
    const v = 1 + (hash1(i * 7.13 + seed) - 0.5) * vary;
    col[i * 3] = r * v; col[i * 3 + 1] = g * v; col[i * 3 + 2] = b * v;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

function leafTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, S, S);
  const rng = new RNG(11);
  // opaque white corner for trunks (uv 0..0.03)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, S - 8, 8, 8);
  for (let i = 0; i < 520; i++) {
    const r = Math.sqrt(rng.next()) * S * 0.46;
    const a = rng.next() * Math.PI * 2;
    const x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r;
    const g = rng.range(0.55, 1.0);
    const yellow = rng.next() * 0.25;
    ctx.fillStyle = `rgb(${(110 + yellow * 200) * g | 0},${170 * g | 0},${80 * g | 0})`;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rng.next() * Math.PI * 2);
    ctx.beginPath();
    const L = rng.range(7, 13), W = L * 0.45;
    ctx.moveTo(0, -L);
    ctx.quadraticCurveTo(W, 0, 0, L);
    ctx.quadraticCurveTo(-W, 0, 0, -L);
    ctx.fill();
    ctx.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Crown made of crossed leaf cards around a dense core; normals point outward for soft volume shading
function cardCrown(n, rx, ry, rz, cy, seed, cardSize, tint = [1, 1, 1]) {
  const rng = new RNG(seed);
  const pos = [], nor = [], uv = [], col = [];
  for (let i = 0; i < n; i++) {
    // random point in ellipsoid shell
    const u = rng.next() * 2 - 1, a = rng.next() * Math.PI * 2;
    const rr = 0.45 + 0.5 * Math.cbrt(rng.next());
    const sx = Math.sqrt(1 - u * u) * Math.cos(a) * rr, sy = u * rr, sz = Math.sqrt(1 - u * u) * Math.sin(a) * rr;
    const cx = sx * rx, cyy = cy + sy * ry, cz = sz * rz;
    // random orientation
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.range(-1.2, 1.2), rng.range(0, 6.3), rng.range(-1.2, 1.2)));
    const s = cardSize * rng.range(0.8, 1.2);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const vs = corners.map(([x, y]) => new THREE.Vector3(x * s, y * s, 0).applyQuaternion(q).add(new THREE.Vector3(cx, cyy, cz)));
    const shade = 0.7 + 0.3 * (sy * 0.5 + 0.5);
    for (const idx of [0, 1, 2, 0, 2, 3]) {
      const v = vs[idx];
      pos.push(v.x, v.y, v.z);
      const nn = new THREE.Vector3(v.x / rx, (v.y - cy) / ry, v.z / rz).normalize();
      nor.push(nn.x, nn.y, nn.z);
      const [cx2, cy2] = corners[idx];
      uv.push(cx2 * 0.5 + 0.5, cy2 * 0.5 + 0.5);
      col.push(shade * tint[0], shade * tint[1], shade * tint[2]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

function coreGeometry(rx, ry, rz, cy, detail = 1) {
  const g = new THREE.IcosahedronGeometry(1, detail).toNonIndexed();
  const p = g.attributes.position;
  const nr = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    nr.setXYZ(i, x, y, z);
    p.setXYZ(i, x * rx, y * ry + cy, z * rz);
  }
  const n = p.count;
  const uv = new Float32Array(n * 2).fill(0.01);
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return colorize(g, 0.13, 0.22, 0.08, 0.15);
}

function withUV(g, u = 0.01, v = 0.01) {
  g = g.index ? g.toNonIndexed() : g;
  const n = g.attributes.position.count;
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { uv[i * 2] = u; uv[i * 2 + 1] = v; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export function makeTreeGeometries() {
  // type 0: large deciduous (chestnut / linden), 1: conifer, 2: small fruit tree
  const trunk = (h, r) => withUV(colorize(new THREE.CylinderGeometry(r * 0.6, r, h, 6, 1).translate(0, h / 2, 0), 0.3, 0.23, 0.17, 0.2));
  const branch = (len, r, y, ang, rot) => {
    const g = new THREE.CylinderGeometry(r * 0.5, r, len, 5, 1).translate(0, len / 2, 0);
    g.rotateZ(ang);
    g.rotateY(rot);
    g.translate(0, y, 0);
    return withUV(colorize(g, 0.3, 0.23, 0.17, 0.2));
  };
  const hi0 = mergeGeometries([
    trunk(5.0, 0.3), branch(3, 0.16, 3.6, 0.7, 0.3), branch(3, 0.15, 4.0, 0.7, 2.4), branch(2.6, 0.14, 4.2, 0.6, 4.4),
    coreGeometry(2.3, 2.1, 2.3, 7.0, 1),
    cardCrown(28, 3.4, 3.0, 3.4, 7.0, 3, 1.55),
  ]);
  const lo0 = mergeGeometries([trunk(5.0, 0.32), coreGeometry(3.2, 2.9, 3.2, 7.0, 0)]);

  const cone = (r, h, y, sides, seed) => {
    const g = new THREE.ConeGeometry(r, h, sides, 3).translate(0, y, 0).toNonIndexed();
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 0.85 + 0.3 * hash1(Math.round(p.getX(i) * 7) + Math.round(p.getY(i) * 7) * 13 + Math.round(p.getZ(i) * 7) * 7 + seed);
      p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
    }
    g.computeVertexNormals();
    const n = p.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = 0.7 + 0.3 * hash1(i * 1.7 + y);
      col[i * 3] = 0.14 * v; col[i * 3 + 1] = 0.3 * v; col[i * 3 + 2] = 0.18 * v;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return withUV(g);
  };
  const hi1 = mergeGeometries([trunk(3, 0.25), cone(3.0, 4.6, 4.2, 11, 1), cone(2.5, 4.2, 6.8, 11, 2), cone(1.9, 3.8, 9.2, 10, 3), cone(1.2, 3.2, 11.4, 9, 4)]);
  const lo1 = mergeGeometries([cone(3.0, 12, 6.8, 6, 5)]);

  const hi2 = mergeGeometries([trunk(2.0, 0.16), branch(1.6, 0.09, 1.6, 0.8, 1), branch(1.6, 0.09, 1.7, 0.8, 3.5),
    coreGeometry(1.4, 1.2, 1.4, 3.3, 0), cardCrown(14, 2.2, 1.8, 2.2, 3.3, 7, 1.05, [1.08, 1.05, 0.9])]);
  const lo2 = mergeGeometries([trunk(2.0, 0.18), coreGeometry(2.1, 1.7, 2.1, 3.3, 0)]);
  for (const g of [hi0, lo0, hi1, lo1, hi2, lo2]) g.computeBoundingSphere();
  return { hi: [hi0, hi1, hi2], lo: [lo0, lo1, lo2], heights: [10.5, 13, 5.2] };
}

let LEAF_TEX = null;
export function makeTreeMaterial(env) {
  LEAF_TEX = LEAF_TEX || leafTexture();
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0, map: LEAF_TEX, alphaTest: 0.45, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = env.uTime;
    sh.uniforms.uWind = env.uWind;
    sh.uniforms.uWindDir = env.uWindDir;
    sh.uniforms.uSnow = env.uSnow;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uWind; uniform vec2 uWindDir; varying vec3 vTP; varying float vTY;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTY = position.y;
        #ifdef USE_INSTANCING
        vec3 ip = instanceMatrix[3].xyz;
        float ph = ip.x * 0.13 + ip.z * 0.07;
        float bend = (0.05 + uWind * 0.9) * pow(max(position.y, 0.0) / 10.0, 1.6);
        float gust = sin(uTime * (1.4 + uWind * 2.5) + ph) * 0.6 + sin(uTime * 3.7 + ph * 2.0) * 0.25;
        float flutter = sin(uTime * 6.0 + position.x * 3.0 + position.z * 2.0 + ph) * 0.04 * (0.3 + uWind) * step(2.0, position.y);
        transformed.x += (uWindDir.x * (uWind * 1.6 + gust * 0.6)) * bend + flutter;
        transformed.z += (uWindDir.y * (uWind * 1.6 + gust * 0.6)) * bend + flutter;
        vTP = position * 1.7 + ip;
        #else
        vTP = position;
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vTP; varying float vTY; uniform float uSnow;
        float th3(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float lf = th3(floor(vTP * 1.3));
          diffuseColor.rgb *= 0.86 + 0.28 * lf;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.94, 0.97), clamp(uSnow * 1.3 * smoothstep(0.2, 0.9, lf * 0.5 + 0.5) * step(2.5, vTY), 0.0, 0.85));
        }`);
  };
  m.customProgramCacheKey = () => 'tree-v2';
  return m;
}

export function makeTreeDepthMaterial() {
  LEAF_TEX = LEAF_TEX || leafTexture();
  return new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: LEAF_TEX, alphaTest: 0.45, side: THREE.DoubleSide });
}

export function makeLampGeometry() {
  const pole = new THREE.CylinderGeometry(0.06, 0.1, 1, 7).translate(0, 0.5, 0);
  const arm = new THREE.BoxGeometry(0.08, 0.08, 1.6).translate(0, 0, 0.8);
  const lamp = new THREE.BoxGeometry(0.4, 0.14, 0.75).translate(0, -0.06, 1.55);
  const head = mergeGeometries([arm.toNonIndexed(), lamp.toNonIndexed()]);
  return { pole, head };
}

export function carShapes(L, kind = 0) {
  // side profile of the lower body (x along length, y up), front at +x
  const s = new THREE.Shape();
  const wr = 0.36, fa = L * 0.31, ra = -L * 0.31;
  s.moveTo(-L / 2, 0.38);
  s.lineTo(-L / 2, 0.82);
  s.quadraticCurveTo(-L / 2 + 0.05, 0.98, -L / 2 + 0.35, 1.0);
  s.lineTo(L / 2 - (kind === 1 ? 0.7 : 0.9), 1.0);
  s.quadraticCurveTo(L / 2 - 0.15, 0.95, L / 2, 0.78);
  s.lineTo(L / 2, 0.38);
  s.lineTo(fa + wr + 0.08, 0.32);
  s.absarc(fa, 0.36, wr + 0.08, 0, Math.PI, false);
  s.lineTo(ra + wr + 0.08, 0.32);
  s.absarc(ra, 0.36, wr + 0.08, 0, Math.PI, false);
  s.lineTo(-L / 2, 0.38);
  // greenhouse
  const g = new THREE.Shape();
  const r0 = kind === 1 ? -L * 0.42 : -L * 0.3, r1 = kind === 1 ? -L * 0.36 : -L * 0.17;
  const f1 = kind === 1 ? L * 0.08 : L * 0.08, f0 = kind === 1 ? L * 0.2 : L * 0.25;
  g.moveTo(r0, 1.0);
  g.lineTo(r1, 1.42);
  g.lineTo(f1, 1.42);
  g.lineTo(f0, 1.0);
  g.lineTo(r0, 1.0);
  return { body: s, glass: g, fa, ra, wr, roof: [r1, f1] };
}

export function makeCarGeometry(kind = 0, detail = 1) {
  // procedural car: white body (tinted by instance colour), dark glass and tyres
  const parts = [];
  const add = (g, r, gg, b) => { colorize(g, r, gg, b, 0.03); parts.push(g.index ? g.toNonIndexed() : g); };
  const L = kind === 1 ? 4.6 : 4.3, W = 1.78;
  const sh = carShapes(L, kind);
  const body = new THREE.ExtrudeGeometry(sh.body, { depth: W, bevelEnabled: detail > 0, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 1, curveSegments: detail > 0 ? 5 : 2 });
  body.translate(0, 0, -W / 2);
  add(body, 1, 1, 1);
  const glass = new THREE.ExtrudeGeometry(sh.glass, { depth: W - 0.12, bevelEnabled: false });
  glass.translate(0, 0, -(W - 0.12) / 2);
  add(glass, 0.08, 0.1, 0.12);
  const roof = new THREE.BoxGeometry(sh.roof[1] - sh.roof[0] + 0.05, 0.06, W - 0.1).translate((sh.roof[0] + sh.roof[1]) / 2, 1.44, 0);
  add(roof, 1, 1, 1);
  for (const x of [sh.fa, sh.ra])
    for (const sz of [-1, 1]) {
      const w = new THREE.CylinderGeometry(0.35, 0.35, 0.24, detail > 0 ? 14 : 7).rotateX(Math.PI / 2).translate(x, 0.35, sz * (W / 2 - 0.1));
      add(w, 0.05, 0.05, 0.05);
      if (detail > 0) {
        const rim = new THREE.CylinderGeometry(0.2, 0.2, 0.26, 8).rotateX(Math.PI / 2).translate(x, 0.35, sz * (W / 2 - 0.1));
        add(rim, 0.6, 0.62, 0.64);
      }
    }
  add(new THREE.BoxGeometry(0.06, 0.13, 0.4).translate(L / 2 + 0.02, 0.86, 0.58), 1.8, 1.75, 1.6);
  add(new THREE.BoxGeometry(0.06, 0.13, 0.4).translate(L / 2 + 0.02, 0.86, -0.58), 1.8, 1.75, 1.6);
  add(new THREE.BoxGeometry(0.06, 0.12, 0.35).translate(-L / 2 - 0.02, 0.88, 0.62), 0.75, 0.04, 0.04);
  add(new THREE.BoxGeometry(0.06, 0.12, 0.35).translate(-L / 2 - 0.02, 0.88, -0.62), 0.75, 0.04, 0.04);
  add(new THREE.BoxGeometry(0.08, 0.16, W - 0.2).translate(L / 2 + 0.01, 0.5, 0), 0.15, 0.15, 0.16);
  add(new THREE.BoxGeometry(0.08, 0.16, W - 0.2).translate(-L / 2 - 0.01, 0.5, 0), 0.15, 0.15, 0.16);
  const g = mergeGeometries(parts.map((p) => { p.deleteAttribute('uv'); return p; }));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

export function makeCarLowGeometry(kind = 0) {
  const L = kind === 1 ? 4.6 : 4.3, W = 1.78;
  const parts = [];
  const add = (g, r, gg, b) => { colorize(g, r, gg, b, 0); const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); parts.push(n); };
  add(new THREE.BoxGeometry(L, 0.65, W).translate(0, 0.68, 0), 1, 1, 1);
  const cab = new THREE.BoxGeometry(L * 0.48, 0.45, W * 0.9);
  const p = cab.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setX(i, p.getX(i) * 0.75);
  add(cab.translate(-0.15, 1.22, 0), 0.1, 0.12, 0.14);
  add(new THREE.BoxGeometry(L * 0.8, 0.5, W + 0.02).translate(0, 0.3, 0), 0.05, 0.05, 0.05);
  const g = mergeGeometries(parts);
  g.computeVertexNormals();
  return g;
}

export const CAR_COLORS = ['#e8e8e8', '#202224', '#8b9196', '#b3b7ba', '#7a1e1e', '#1f3d73', '#2f5a3a', '#c9b27a',
  '#5a5f66', '#e0d6c2', '#a33', '#1c1c1c', '#3d6fb0', '#d7d0b8', '#6d4a2d', '#ffffff'];

function fenceTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 64);
  ctx.fillStyle = '#fff';
  for (let x = 2; x < 128; x += 11) ctx.fillRect(x, 4, 7, 60);
  ctx.fillRect(0, 16, 128, 5);
  ctx.fillRect(0, 44, 128, 5);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,220,160,1)');
  g.addColorStop(0.35, 'rgba(255,190,120,0.45)');
  g.addColorStop(1, 'rgba(255,170,90,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Instances split in square chunks so whole chunks can be frustum/distance culled.
class Chunked {
  constructor(scene, geometry, material, items, opts = {}) {
    this.items = items;
    this.meshes = new Array(PN * PN).fill(null);
    const counts = new Array(PN * PN).fill(0);
    for (const it of items) {
      const ci = clamp(Math.floor((it.x + HALF) / PCHUNK), 0, PN - 1) + PN * clamp(Math.floor((it.z + HALF) / PCHUNK), 0, PN - 1);
      it._chunk = it._chunk ?? ci;
      it._ci = ci;
      counts[ci]++;
    }
    const fill = new Array(PN * PN).fill(0);
    for (let c = 0; c < PN * PN; c++) {
      if (!counts[c]) continue;
      const m = new THREE.InstancedMesh(geometry, material, counts[c]);
      m.castShadow = opts.castShadow ?? true;
      m.receiveShadow = opts.receiveShadow ?? true;
      m.userData.cx = -HALF + (c % PN + 0.5) * PCHUNK;
      m.userData.cz = -HALF + (Math.floor(c / PN) + 0.5) * PCHUNK;
      if (opts.renderOrder) m.renderOrder = opts.renderOrder;
      this.meshes[c] = m;
      scene.add(m);
    }
    this.key = opts.key || 'idx';
    for (const it of items) {
      const idx = fill[it._ci]++;
      it[this.key] = idx;
      this.meshes[it._ci].setMatrixAt(idx, opts.matrix(it, _m));
      if (opts.color) this.meshes[it._ci].setColorAt(idx, opts.color(it));
    }
    this.opts = opts;
    for (const m of this.meshes) if (m) { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); }
  }
  setMatrix(it, m) {
    const mesh = this.meshes[it._ci];
    mesh.setMatrixAt(it[this.key], m);
    mesh.instanceMatrix.needsUpdate = true;
  }
  hide(it) { this.setMatrix(it, ZERO); }
  restore(it) { this.setMatrix(it, this.opts.matrix(it, _m)); }
  setColor(it, c) {
    const mesh = this.meshes[it._ci];
    mesh.setColorAt(it[this.key], c);
    mesh.instanceColor.needsUpdate = true;
  }
  visibility(cam, near, far) {
    for (const m of this.meshes) {
      if (!m) continue;
      const d = Math.hypot(m.userData.cx - cam.x, m.userData.cz - cam.z) - PCHUNK * 0.71;
      m.visible = d < far && d >= near;
    }
  }
}

export class Props {
  constructor(scene, terrain, env) {
    this.scene = scene;
    this.terrain = terrain;
    this.env = env;
    this.grid = new Map();
  }

  _gridAdd(kind, it) {
    const k = Math.floor((it.x + HALF) / 20) * 1000 + Math.floor((it.z + HALF) / 20);
    let a = this.grid.get(k);
    if (!a) this.grid.set(k, (a = []));
    a.push(it);
    it.kind = kind;
  }

  query(x, z, r, cb) {
    const i0 = Math.floor((x - r + HALF) / 20), i1 = Math.floor((x + r + HALF) / 20);
    const j0 = Math.floor((z - r + HALF) / 20), j1 = Math.floor((z + r + HALF) / 20);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const a = this.grid.get(i * 1000 + j);
        if (!a) continue;
        for (const it of a) {
          if (it.dead) continue;
          const dx = it.x - x, dz = it.z - z;
          if (dx * dx + dz * dz <= r * r) cb(it, Math.sqrt(dx * dx + dz * dz));
        }
      }
  }

  build(city) {
    const T = this.terrain;
    const rng = new RNG(99);
    // ---------------- trees
    this.treeGeo = makeTreeGeometries();
    this.treeMat = makeTreeMaterial(this.env);
    this.treeDepthMat = makeTreeDepthMaterial();
    this.trees = city.trees.map((t, i) => ({ ...t, y: T.height(t.x, t.z), rot: rng.range(0, 6.28), sc: t.s, tint: rng.range(-1, 1) }));
    const treeMatrix = (it, m) => {
      _q.setFromAxisAngle(_up, it.rot);
      if (it.fallen) _q.premultiply(new THREE.Quaternion().setFromAxisAngle(it.fallAxis, it.fallAngle));
      const s = it.burnt ? it.sc * 0.92 : it.sc;
      return m.compose(_v.set(it.x, it.y - 0.2, it.z), _q, _s.set(s, it.burnt ? s * 0.85 : s, s));
    };
    const treeColor = (it) => {
      if (it.burnt) return new THREE.Color(0.12, 0.1, 0.09);
      const c = new THREE.Color(1, 1, 1);
      if (it.tint > 0.75) c.setRGB(1.35, 1.0, 0.55); // autumn-ish
      else if (it.tint < -0.6) c.setRGB(0.85, 1.05, 0.85);
      return c;
    };
    this.treeHi = [];
    this.treeLo = [];
    for (let k = 0; k < 3; k++) {
      const items = this.trees.filter((t) => t.t === k);
      this.treeHi[k] = new Chunked(this.scene, this.treeGeo.hi[k], this.treeMat, items, { matrix: treeMatrix, color: treeColor, key: 'hiIdx' });
      for (const m of this.treeHi[k].meshes) if (m) m.customDepthMaterial = this.treeDepthMat;
      this.treeLo[k] = new Chunked(this.scene, this.treeGeo.lo[k], this.treeMat, items, { matrix: treeMatrix, color: treeColor, key: 'loIdx', castShadow: false });
    }
    for (const t of this.trees) this._gridAdd('tree', t);

    // ---------------- street lamps
    const lg = makeLampGeometry();
    this.lampGeo = lg;
    this.lampMat = new THREE.MeshStandardMaterial({ color: 0x55595d, roughness: 0.5, metalness: 0.6 });
    this.lampHeadMat = new THREE.MeshStandardMaterial({ color: 0x9a9a92, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.4 });
    this.lamps = city.lamps.map((l) => ({ ...l, y: T.height(l.x, l.z) + 0.18 }));
    const lampMatrix = (it, m) => {
      _q.setFromAxisAngle(_up, it.rot);
      return m.compose(_v.set(it.x, it.y, it.z), _q, _s.set(1, it.h, 1));
    };
    this.lampPoles = new Chunked(this.scene, lg.pole, this.lampMat, this.lamps, { matrix: lampMatrix, key: 'pIdx' });
    this.lampHeads = new Chunked(this.scene, lg.head, this.lampHeadMat, this.lamps, {
      matrix: (it, m) => {
        _q.setFromAxisAngle(_up, it.rot);
        return m.compose(_v.set(it.x, it.y + it.h * 0.97, it.z), _q, _s.set(1, 1, 1));
      }, key: 'hIdx', castShadow: false,
    });
    for (const l of this.lamps) this._gridAdd('lamp', l);
    // light pools (night)
    this.poolMat = new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    this.poolMat.polygonOffset = true;
    this.poolMat.polygonOffsetFactor = -6;
    this.poolMat.polygonOffsetUnits = -12;
    const pg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.lampPools = new Chunked(this.scene, pg, this.poolMat, this.lamps, {
      matrix: (it, m) => {
        const ox = Math.sin(it.rot) * 1.5, oz = Math.cos(it.rot) * 1.5;
        _q.identity();
        return m.compose(_v.set(it.x + ox, it.y + 0.05, it.z + oz), _q, _s.set(it.h * 2.3, 1, it.h * 2.3));
      }, key: 'gIdx', castShadow: false, receiveShadow: false, renderOrder: 3,
    });

    // ---------------- fences (one stretched quad per segment)
    const fq = new THREE.PlaneGeometry(1, 1.5).translate(0.5, 0.75, 0);
    this.fenceMat = new THREE.MeshStandardMaterial({ map: fenceTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 });
    this.fenceMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
        #ifdef USE_INSTANCING
        vMapUv.x *= length(instanceMatrix[0].xyz) / 1.6;
        #endif`);
    };
    this.fenceMat.customProgramCacheKey = () => 'fence-v1';
    const fcols = ['#7a5636', '#3f6b45', '#8a8f94', '#c9c3b5', '#5b4a7a', '#6d3f2a'];
    this.fences = city.fences.map((f) => {
      const len = Math.hypot(f.bx - f.ax, f.bz - f.az);
      return { x: (f.ax + f.bx) / 2, z: (f.az + f.bz) / 2, ax: f.ax, az: f.az, len, rot: Math.atan2(-(f.bz - f.az), f.bx - f.ax), y: T.height(f.ax, f.az), k: f.kind };
    }).filter((f) => f.len > 0.5);
    this.fenceChunks = new Chunked(this.scene, fq, this.fenceMat, this.fences, {
      matrix: (it, m) => {
        _q.setFromAxisAngle(_up, it.rot);
        if (it.fallen) _q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
        return m.compose(_v.set(it.ax, it.y, it.az), _q, _s.set(it.len, 1, 1));
      },
      color: (it) => new THREE.Color(fcols[it.k % fcols.length]), key: 'fIdx', castShadow: false,
    });
    for (const f of this.fences) this._gridAdd('fence', f);

    // ---------------- parked cars
    this.carGeo = [makeCarGeometry(0, 0), makeCarGeometry(1, 0)];
    this.carGeoLo = [makeCarLowGeometry(0), makeCarLowGeometry(1)];
    this.carMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.5 });
    this.parked = city.parked.map((p, i) => ({ ...p, y: T.height(p.x, p.z) + 0.07, v: i % 5 === 0 ? 1 : 0 }));
    const carMatrix = (it, m) => {
      _q.setFromAxisAngle(_up, it.rot);
      return m.compose(_v.set(it.x, it.y, it.z), _q, _s.set(1, it.wreck ? 0.75 : 1, 1));
    };
    const carColor = (it) => it.wreck ? new THREE.Color(0.08, 0.07, 0.07) : new THREE.Color(CAR_COLORS[it.c % CAR_COLORS.length]);
    this.parkedChunks = [];
    this.parkedLo = [];
    for (let v = 0; v < 2; v++) {
      const items = this.parked.filter((p) => p.v === v);
      this.parkedChunks[v] = new Chunked(this.scene, this.carGeo[v], this.carMat, items, { matrix: carMatrix, color: carColor, key: 'cIdx' });
      this.parkedLo[v] = new Chunked(this.scene, this.carGeoLo[v], this.carMat, items, { matrix: carMatrix, color: carColor, key: 'clIdx', castShadow: false });
    }
    for (const p of this.parked) this._gridAdd('car', p);
    this._carMatrix = carMatrix;
    this._carColor = carColor;
    this._treeMatrix = treeMatrix;
    this._treeColor = treeColor;
  }

  // ------------------------------------------------------------ mutation API
  treeSet(t) {
    _m.identity();
    this._treeMatrix(t, _m);
    this.treeHi[t.t].setMatrix(t, _m);
    this.treeLo[t.t].setMatrix(t, _m);
    const c = this._treeColor(t);
    this.treeHi[t.t].setColor(t, c);
    this.treeLo[t.t].setColor(t, c);
  }
  treeHide(t) {
    t.dead = true;
    this.treeHi[t.t].hide(t);
    this.treeLo[t.t].hide(t);
  }
  lampHide(l) {
    l.dead = true;
    this.lampPoles.hide(l);
    this.lampHeads.hide(l);
    this.lampPools.hide(l);
  }
  fenceHide(f) {
    f.dead = true;
    this.fenceChunks.hide(f);
  }
  carHide(c) {
    c.dead = true;
    this.parkedChunks[c.v].hide(c);
    this.parkedLo[c.v].hide(c);
  }
  carWreck(c) {
    c.wreck = true;
    for (const ch of [this.parkedChunks[c.v], this.parkedLo[c.v]]) {
      ch.setMatrix(c, this._carMatrix(c, _m));
      ch.setColor(c, this._carColor(c));
    }
  }

  update(cam, settings, night) {
    const far = settings.drawDistance;
    for (let k = 0; k < 3; k++) {
      this.treeHi[k].visibility(cam, -1e9, Math.min(far, settings.treeLod));
      this.treeLo[k].visibility(cam, Math.min(far, settings.treeLod), far);
    }
    this.lampPoles.visibility(cam, -1e9, Math.min(far, 1400));
    this.lampHeads.visibility(cam, -1e9, Math.min(far, 2500));
    this.lampPools.visibility(cam, -1e9, night > 0.05 ? Math.min(far, 1600) : -1);
    this.fenceChunks.visibility(cam, -1e9, Math.min(far, 900));
    for (const p of this.parkedChunks) p.visibility(cam, -1e9, Math.min(far, 260));
    for (const p of this.parkedLo) p.visibility(cam, Math.min(far, 260), Math.min(far, 1100));
    this.lampHeadMat.emissiveIntensity = night * 3.0;
    this.poolMat.opacity = night * 0.55;
  }

  reset() {
    for (const t of this.trees) {
      if (!t.dead && !t.burnt && !t.fallen && !t.burning) continue;
      t.dead = false; t.burnt = false; t.fallen = false; t.burning = 0;
      this.treeSet(t);
    }
    for (const l of this.lamps) if (l.dead) {
      l.dead = false;
      this.lampPoles.restore(l); this.lampHeads.restore(l); this.lampPools.restore(l);
    }
    for (const f of this.fences) if (f.dead || f.fallen) { f.dead = false; f.fallen = false; this.fenceChunks.restore(f); }
    for (const c of this.parked) if (c.dead || c.wreck) {
      c.dead = false; c.wreck = false;
      for (const ch of [this.parkedChunks[c.v], this.parkedLo[c.v]]) {
        ch.restore(c);
        ch.setColor(c, this._carColor(c));
      }
    }
  }
}
