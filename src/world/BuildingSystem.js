import * as THREE from 'three';
import { createFacadeMaterial, addFacadeAttributes, setFacadeInstance, makeUnitBox } from './FacadeMaterial.js';
import { STYLE, STYLE_STRENGTH, pickRoofColor } from './styles.js';
import { HALF } from './constants.js';
import { RNG, clamp, hash1 } from '../core/utils.js';

const CELL_CAP = 170000;
const MAX_CELLS_PER_BUILDING = 2200;
const GRID = 25;
const GN = Math.ceil((HALF * 2) / GRID);
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

function roofGeometry(kind) {
  // kind 1 gable, 2 hip, 3 pyramid. Unit footprint, height 1.
  const A = [-0.5, 0, -0.5], B = [0.5, 0, -0.5], C = [0.5, 0, 0.5], D = [-0.5, 0, 0.5];
  let R1, R2;
  if (kind === 1) { R1 = [-0.5, 1, 0]; R2 = [0.5, 1, 0]; }
  else if (kind === 2) { R1 = [-0.22, 1, 0]; R2 = [0.22, 1, 0]; }
  else { R1 = [0, 1, 0]; R2 = [0, 1, 0]; }
  const tris = [
    [A, B, R2], [A, R2, R1], [D, R1, R2], [D, R2, C], [A, R1, D], [B, C, R2],
    [A, D, C], [A, C, B],
  ];
  const pos = [];
  for (const t of tris) {
    const [p, q, r] = t;
    const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2];
    const vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (Math.hypot(nx, ny, nz) < 1e-6) continue;
    const cx = (p[0] + q[0] + r[0]) / 3, cy = (p[1] + q[1] + r[1]) / 3, cz = (p[2] + q[2] + r[2]) / 3;
    const out = nx * cx + ny * (cy - 0.3) + nz * cz;
    if (out < 0) pos.push(...p, ...r, ...q);
    else pos.push(...p, ...q, ...r);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

export function createRoofMaterial(shared) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, metalness: 0.15 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSnow = shared.uSnow;
    sh.uniforms.uSand = shared.uSand;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRP; varying float vNY;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
        vec3 rsc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        #else
        vec3 rsc = vec3(1.0);
        #endif
        vRP = position * rsc; vNY = normal.y;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vRP; varying float vNY; uniform float uSnow; uniform float uSand;
        float rh(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float slopeCoord = vRP.y * 2.6 + abs(vRP.z) + abs(vRP.x) * 0.0;
          float row = fract(vRP.y / 0.32);
          float seam = fract(vRP.x / 0.55);
          float t = rh(floor(vec2(vRP.x / 0.55, vRP.y / 0.32)));
          diffuseColor.rgb *= 0.85 + 0.15 * t;
          diffuseColor.rgb *= row < 0.12 ? 0.72 : 1.0;
          diffuseColor.rgb *= seam < 0.04 ? 0.85 : 1.0;
          float sn = smoothstep(0.0, 0.9, uSnow * 1.4 - t * 0.3) * smoothstep(0.1, 0.4, vNY);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.94, 0.96, 1.0), sn);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.62, 0.4), smoothstep(0.0, 1.0, uSand * 1.2 - t * 0.3) * 0.8 * smoothstep(0.1, 0.4, vNY));
        }`);
  };
  m.customProgramCacheKey = () => 'roof-v1';
  return m;
}

function heapGeometry() {
  const g = new THREE.SphereGeometry(0.5, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 0.75 + 0.5 * hash1(Math.round(x * 50) * 7.1 + Math.round(z * 50) * 3.3 + Math.round(y * 50));
    const r = Math.hypot(x, z);
    p.setXYZ(i, x * (0.9 + 0.2 * n), y * 2 * n * (r < 0.48 ? 1 : 0.15), z * (0.9 + 0.2 * n));
  }
  g.computeVertexNormals();
  return g;
}

function makeRubbleTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#8a8580';
  ctx.fillRect(0, 0, 256, 256);
  const rng = new RNG(77);
  for (let i = 0; i < 900; i++) {
    const v = rng.range(70, 190) | 0;
    ctx.fillStyle = rng.chance(0.08) ? `rgb(${v * 0.9 | 0},${v * 0.55 | 0},${v * 0.4 | 0})` : `rgb(${v},${v * 0.98 | 0},${v * 0.94 | 0})`;
    ctx.beginPath();
    const x = rng.range(0, 256), y = rng.range(0, 256), r = rng.range(2, 11);
    ctx.moveTo(x + r, y);
    for (let k = 1; k < 6; k++) ctx.lineTo(x + Math.cos(k * 1.2) * r * rng.range(0.6, 1.2), y + Math.sin(k * 1.2) * r * rng.range(0.6, 1.2));
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(60,40,30,0.7)';
  for (let i = 0; i < 40; i++) {
    ctx.lineWidth = rng.range(0.6, 1.4);
    ctx.beginPath();
    const x = rng.range(0, 256), y = rng.range(0, 256);
    ctx.moveTo(x, y);
    ctx.lineTo(x + rng.range(-30, 30), y + rng.range(-30, 30));
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class BuildingSystem {
  constructor(scene, terrain, shared) {
    this.scene = scene;
    this.terrain = terrain;
    this.shared = shared;
    this.buildings = [];
    this.grid = new Array(GN * GN);
    this.facadeMat = createFacadeMaterial(shared);
    this.roofMat = createRoofMaterial(shared);
    this.debris = null; // set by game
    this.fx = null;
    this.pendingChecks = new Set();
    this.collapses = [];
    this.stats = { destroyed: 0, damaged: 0, cellsDestroyed: 0 };
    this.onBuildingDestroyed = null;
    this.onCollapse = null;
    this._dirtyMin = Infinity;
    this._dirtyMax = -1;
    this._intactDirtyMin = Infinity;
    this._intactDirtyMax = -1;
  }

  // ------------------------------------------------------------ construction
  build(specs) {
    const rng = new RNG(4242);
    const t = this.terrain;
    for (const s of specs) {
      const c = Math.cos(s.rot), sn = Math.sin(s.rot);
      const b = {
        ...s,
        cos: c, sin: sn,
        h: s.floors * s.floorH,
        strength: (STYLE_STRENGTH[s.style] ?? 1) * (1 + s.floors / 30),
        state: 0, damage: 0, cells: null, roofOn: s.roof > 0, dependents: [], heap: null,
        details: [], burning: 0,
      };
      // base height: lowest footprint corner
      let minH = Infinity, maxH = -Infinity;
      for (const [u, v] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5], [0, 0]]) {
        const lx = u * s.w, lz = v * s.d;
        const wx = s.x + c * lx + sn * lz, wz = s.z - sn * lx + c * lz;
        const hh = t.height(wx, wz);
        minH = Math.min(minH, hh);
        maxH = Math.max(maxH, hh);
      }
      b.groundY = minH;
      b.maxGroundY = maxH;
      b.baseY = minH - 0.3 + (s.base ?? 0);
      if (!s.base) b.h += Math.min(3, maxH - minH) * 0; // keep floors aligned
      if (!b.roofColor) b.roofColor = pickRoofColor(rng);
      this.buildings.push(b);
    }
    for (const b of this.buildings) if (b.stackOn !== undefined) this.buildings[b.stackOn].dependents.push(b.id);

    // ---- intact instanced mesh (single draw call)
    const n = this.buildings.length;
    const box = makeUnitBox();
    this.intactGeo = box.clone();
    this.intactAttrs = addFacadeAttributes(this.intactGeo, n);
    this.intact = new THREE.InstancedMesh(this.intactGeo, this.facadeMat, n);
    this.intact.castShadow = true;
    this.intact.receiveShadow = true;
    this.intact.frustumCulled = false;
    this.intact.name = 'buildings';
    for (const b of this.buildings) {
      this._writeIntact(b);
    }
    this.intact.instanceMatrix.needsUpdate = true;
    this.scene.add(this.intact);

    // ---- cell pool
    this.cellGeo = box.clone();
    this.cellAttrs = addFacadeAttributes(this.cellGeo, CELL_CAP);
    this.cellMesh = new THREE.InstancedMesh(this.cellGeo, this.facadeMat, CELL_CAP);
    this.cellMesh.count = 0;
    this.cellMesh.castShadow = true;
    this.cellMesh.receiveShadow = true;
    this.cellMesh.frustumCulled = false;
    this.cellMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.cellMesh);
    this.freeBlocks = [[0, CELL_CAP]];
    this.highWater = 0;

    // ---- roofs
    const roofCount = [0, 0, 0, 0];
    for (const b of this.buildings) if (b.roof > 0) roofCount[b.roof]++;
    this.roofMeshes = [];
    for (let k = 1; k <= 3; k++) {
      const m = new THREE.InstancedMesh(roofGeometry(k), this.roofMat, Math.max(1, roofCount[k]));
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
      m.count = 0;
      this.roofMeshes[k] = m;
      this.scene.add(m);
    }
    for (const b of this.buildings) {
      if (b.roof <= 0) continue;
      const m = this.roofMeshes[b.roof];
      b.roofIdx = m.count++;
      this._writeRoof(b);
    }
    for (let k = 1; k <= 3; k++) {
      this.roofMeshes[k].instanceMatrix.needsUpdate = true;
      if (this.roofMeshes[k].instanceColor) this.roofMeshes[k].instanceColor.needsUpdate = true;
    }

    // ---- rooftop details
    this._buildDetails(rng);

    // ---- rubble heaps
    this.heapMat = new THREE.MeshStandardMaterial({ map: makeRubbleTexture(), roughness: 1, color: 0xffffff });
    this.heapMat.map.repeat.set(3, 3);
    this.heaps = new THREE.InstancedMesh(heapGeometry(), this.heapMat, 3000);
    this.heaps.count = 0;
    this.heaps.castShadow = true;
    this.heaps.receiveShadow = true;
    this.heaps.frustumCulled = false;
    this.scene.add(this.heaps);
    this.heapList = [];

    // ---- spatial grid
    for (const b of this.buildings) this._gridInsert(b);
    this.totalBuildings = this.buildings.filter((b) => b.kind !== 'Сарай').length;
  }

  _buildingMatrix(b, out) {
    _q.setFromAxisAngle(_up, b.rot);
    return out.compose(_v.set(b.x, b.baseY, b.z), _q, _s.set(1, 1, 1));
  }

  _writeIntact(b) {
    this._buildingMatrix(b, _m);
    _m2.makeScale(b.w, b.h, b.d);
    _m.multiply(_m2);
    this.intact.setMatrixAt(b.id, _m);
    setFacadeInstance(this.intactAttrs, b.id, [0, 0, 0], [b.w, b.h, b.d], [b.w, b.h, b.d], b.color,
      [b.style + 32 * b.front, b.floorH, b.seed, b.damage]);
  }

  _writeRoof(b, hidden = false) {
    const m = this.roofMeshes[b.roof];
    if (hidden || !b.roofOn) {
      m.setMatrixAt(b.roofIdx, ZERO);
      return;
    }
    const long = b.w >= b.d;
    const ow = (long ? b.w : b.d) + 0.8, od = (long ? b.d : b.w) + 0.8;
    let rh = b.roof === 3 ? Math.min(b.w, b.d) * 1.5 : Math.min(b.w, b.d) * (b.roof === 1 ? 0.4 : 0.34);
    if (b.style === STYLE.HOUSE) rh = Math.min(rh, 4.2);
    b.roofH = rh;
    _q.setFromAxisAngle(_up, b.rot + (long ? 0 : Math.PI / 2));
    _m.compose(_v.set(b.x, b.baseY + b.h, b.z), _q, _s.set(ow, rh, od));
    m.setMatrixAt(b.roofIdx, _m);
    m.setColorAt(b.roofIdx, new THREE.Color(...b.roofColor));
  }

  _buildDetails(rng) {
    const items = [];
    for (const b of this.buildings) {
      const add = (lx, lz, w, h, d, col) => items.push({ b, lx, lz, w, h, d, col, y: b.h });
      if (b.roof === 0) {
        if (b.style === STYLE.PANEL || b.style === STYLE.MODERN || b.style === STYLE.KHRUSH) {
          const nEntr = Math.max(1, Math.round(b.w / 30));
          for (let i = 0; i < nEntr; i++) add(((i + 0.5) / nEntr - 0.5) * b.w, 0, 3.2, 2.6, 4, [0.7, 0.69, 0.66]);
          if (rng.chance(0.5)) add(rng.range(-0.4, 0.4) * b.w, rng.range(-0.2, 0.2) * b.d, 0.3, 4, 0.3, [0.5, 0.5, 0.52]);
        } else if (b.style === STYLE.OFFICE || b.style === STYLE.MALL) {
          const k = Math.round((b.w * b.d) / 260);
          for (let i = 0; i < k; i++) add(rng.range(-0.4, 0.4) * b.w, rng.range(-0.4, 0.4) * b.d, 2.2, 1.4, 1.6, [0.74, 0.75, 0.76]);
          if (b.style === STYLE.OFFICE) add(0, 0, b.w * 0.35, 3.5, b.d * 0.35, [0.45, 0.47, 0.5]);
        } else if (b.style === STYLE.INDUSTRIAL) {
          if (rng.chance(0.4)) add(rng.range(-0.3, 0.3) * b.w, rng.range(-0.3, 0.3) * b.d, 2, 6, 2, [0.5, 0.48, 0.45]);
        } else if (b.style === STYLE.HISTORIC || b.style === STYLE.STALIN) {
          const k = rng.int(1, 3);
          for (let i = 0; i < k; i++) add(rng.range(-0.4, 0.4) * b.w, rng.range(-0.3, 0.3) * b.d, 1.2, 1.5, 1.2, [0.55, 0.35, 0.28]);
        }
      } else if (b.roof === 1 || b.roof === 2) {
        if (b.style === STYLE.HOUSE && b.kind !== 'Сарай') {
          add(rng.range(-0.25, 0.25) * b.w, rng.range(-0.15, 0.15) * b.d, 0.7, 3.4, 0.7, [0.6, 0.33, 0.26]);
          items[items.length - 1].y = b.h;
        } else if (b.style === STYLE.HISTORIC) {
          const k = rng.int(1, 3);
          for (let i = 0; i < k; i++) {
            add(rng.range(-0.35, 0.35) * b.w, rng.range(-0.12, 0.12) * b.d, 0.9, (b.roofH ?? 4) * 0.9 + 1, 0.9, [0.6, 0.38, 0.3]);
          }
        }
      }
    }
    this.details = new THREE.InstancedMesh(makeUnitBox(), new THREE.MeshStandardMaterial({ roughness: 0.9 }), Math.max(1, items.length));
    this.details.castShadow = true;
    this.details.receiveShadow = true;
    this.details.frustumCulled = false;
    items.forEach((it, i) => {
      const b = it.b;
      const wx = b.x + b.cos * it.lx + b.sin * it.lz, wz = b.z - b.sin * it.lx + b.cos * it.lz;
      _q.setFromAxisAngle(_up, b.rot);
      _m.compose(_v.set(wx, b.baseY + it.y - 0.05, wz), _q, _s.set(it.w, it.h, it.d));
      this.details.setMatrixAt(i, _m);
      this.details.setColorAt(i, new THREE.Color(...it.col));
      b.details.push(i);
    });
    this.detailItems = items;
    this.scene.add(this.details);
  }

  _gridInsert(b) {
    const ex = Math.abs(b.cos * b.w / 2) + Math.abs(b.sin * b.d / 2);
    const ez = Math.abs(b.sin * b.w / 2) + Math.abs(b.cos * b.d / 2);
    b.aabb = [b.x - ex, b.z - ez, b.x + ex, b.z + ez];
    const i0 = Math.max(0, Math.floor((b.aabb[0] + HALF) / GRID)), i1 = Math.min(GN - 1, Math.floor((b.aabb[2] + HALF) / GRID));
    const j0 = Math.max(0, Math.floor((b.aabb[1] + HALF) / GRID)), j1 = Math.min(GN - 1, Math.floor((b.aabb[3] + HALF) / GRID));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * GN + i;
        (this.grid[k] || (this.grid[k] = [])).push(b.id);
      }
  }

  // ------------------------------------------------------------ queries
  query(x0, z0, x1, z1, out = []) {
    out.length = 0;
    const i0 = Math.max(0, Math.floor((x0 + HALF) / GRID)), i1 = Math.min(GN - 1, Math.floor((x1 + HALF) / GRID));
    const j0 = Math.max(0, Math.floor((z0 + HALF) / GRID)), j1 = Math.min(GN - 1, Math.floor((z1 + HALF) / GRID));
    this._qid = (this._qid || 0) + 1;
    const qid = this._qid;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const list = this.grid[j * GN + i];
        if (!list) continue;
        for (const id of list) {
          const b = this.buildings[id];
          if (b._q === qid) continue;
          b._q = qid;
          if (b.aabb[2] < x0 || b.aabb[0] > x1 || b.aabb[3] < z0 || b.aabb[1] > z1) continue;
          out.push(b);
        }
      }
    return out;
  }

  // world -> building local (origin at min corner, y from baseY)
  toLocal(b, x, y, z, out) {
    const dx = x - b.x, dz = z - b.z;
    out.x = b.cos * dx - b.sin * dz + b.w / 2;
    out.y = y - b.baseY;
    out.z = b.sin * dx + b.cos * dz + b.d / 2;
    return out;
  }
  toWorld(b, lx, ly, lz, out) {
    const ux = lx - b.w / 2, uz = lz - b.d / 2;
    out.x = b.x + b.cos * ux + b.sin * uz;
    out.y = b.baseY + ly;
    out.z = b.z - b.sin * ux + b.cos * uz;
    return out;
  }

  // Is the point inside solid building material? returns building or null
  solidAt(x, y, z, local = _v) {
    const list = this.query(x - 0.1, z - 0.1, x + 0.1, z + 0.1, this._tmpList || (this._tmpList = []));
    for (const b of list) {
      if (b.state === 2) continue;
      this.toLocal(b, x, y, z, local);
      if (local.x < 0 || local.x > b.w || local.z < 0 || local.z > b.d || local.y < -2 || local.y > b.h) continue;
      if (b.state === 0) return b;
      const c = b.cells;
      const ix = Math.min(c.nx - 1, Math.floor(local.x / c.cw));
      const iy = Math.min(c.ny - 1, Math.max(0, Math.floor(local.y / c.ch)));
      const iz = Math.min(c.nz - 1, Math.floor(local.z / c.cd));
      if (c.alive[ix + c.nx * (iz + c.nz * iy)] === 1) return b;
    }
    return null;
  }

  // Height of the top of solid material at (x,z) below y (for landing debris on roofs)
  heapHeight(x, z) {
    let h = 0;
    const list = this.query(x - 0.1, z - 0.1, x + 0.1, z + 0.1, this._tmpList2 || (this._tmpList2 = []));
    for (const b of list) {
      if (!b.heap) continue;
      this.toLocal(b, x, 0, z, _v);
      const hp = b.heap;
      const u = (_v.x - b.w / 2) / (hp.w / 2), v = (_v.z - b.d / 2) / (hp.d / 2);
      const r2 = u * u + v * v;
      if (r2 < 1) h = Math.max(h, hp.h * (1 - r2) + (b.groundY - this.terrain.height(x, z)));
    }
    return h;
  }

  // ------------------------------------------------------------ activation
  _allocBlock(n) {
    for (let i = 0; i < this.freeBlocks.length; i++) {
      const fb = this.freeBlocks[i];
      if (fb[1] >= n) {
        const start = fb[0];
        fb[0] += n;
        fb[1] -= n;
        if (fb[1] === 0) this.freeBlocks.splice(i, 1);
        this.highWater = Math.max(this.highWater, start + n);
        this.cellMesh.count = this.highWater;
        return start;
      }
    }
    return -1;
  }
  _freeBlock(start, n) {
    for (let i = start; i < start + n; i++) this.cellMesh.setMatrixAt(i, ZERO);
    this._markDirty(start, start + n - 1);
    this.freeBlocks.push([start, n]);
    this.freeBlocks.sort((a, b) => a[0] - b[0]);
    // merge
    for (let i = 0; i < this.freeBlocks.length - 1; i++) {
      const a = this.freeBlocks[i], b = this.freeBlocks[i + 1];
      if (a[0] + a[1] === b[0]) {
        a[1] += b[1];
        this.freeBlocks.splice(i + 1, 1);
        i--;
      }
    }
  }
  _markDirty(a, b) {
    this._dirtyMin = Math.min(this._dirtyMin, a);
    this._dirtyMax = Math.max(this._dirtyMax, b);
  }
  _markIntactDirty(i) {
    this._intactDirtyMin = Math.min(this._intactDirtyMin, i);
    this._intactDirtyMax = Math.max(this._intactDirtyMax, i);
  }

  activate(b) {
    if (b.state !== 0) return b.state === 1;
    let cs = 3.4;
    let nx, ny = b.floors, nz;
    let fh = b.floorH;
    if (b.floorH > 6) { ny = Math.max(1, Math.round(b.h / 4)); fh = b.h / ny; }
    for (let it = 0; it < 12; it++) {
      nx = Math.max(1, Math.round(b.w / cs));
      nz = Math.max(1, Math.round(b.d / cs));
      if (nx * ny * nz <= MAX_CELLS_PER_BUILDING) break;
      cs *= 1.2;
    }
    if (nx * ny * nz > MAX_CELLS_PER_BUILDING) {
      ny = Math.max(1, Math.floor(MAX_CELLS_PER_BUILDING / (nx * nz)));
      fh = b.h / ny;
    }
    const count = nx * ny * nz;
    let start = this._allocBlock(count);
    if (start < 0) {
      this._evictOldest();
      start = this._allocBlock(count);
      if (start < 0) return false;
    }
    const c = {
      nx, ny, nz, cw: b.w / nx, ch: fh, cd: b.d / nz, start, count,
      alive: new Uint8Array(count), hp: new Float32Array(count), aliveCount: count, initial: count, time: performance.now(),
    };
    b.cells = c;
    b.state = 1;
    this.stats.damaged++;
    const bm = this._buildingMatrix(b, new THREE.Matrix4());
    for (let iy = 0; iy < ny; iy++)
      for (let iz = 0; iz < nz; iz++)
        for (let ix = 0; ix < nx; ix++) {
          const i = ix + nx * (iz + nz * iy);
          c.alive[i] = 1;
          c.hp[i] = b.strength * (0.8 + 0.4 * hash1(i + b.seed)) * (iy === 0 ? 1.4 : 1);
          this._writeCell(b, i, bm, 0);
        }
    this._markDirty(start, start + count - 1);
    // hide intact
    this.intact.setMatrixAt(b.id, ZERO);
    this._markIntactDirty(b.id);
    for (const di of b.details) this.details.setMatrixAt(di, ZERO);
    if (b.details.length) this.details.instanceMatrix.needsUpdate = true;
    this.activeList = this.activeList || [];
    this.activeList.push(b);
    return true;
  }

  _cellLocal(b, i) {
    const c = b.cells;
    const ix = i % c.nx, iz = Math.floor(i / c.nx) % c.nz, iy = Math.floor(i / (c.nx * c.nz));
    return [ix, iy, iz];
  }

  _writeCell(b, i, bm, yOff, tilt = null) {
    const c = b.cells;
    const ix = i % c.nx, iz = Math.floor(i / c.nx) % c.nz, iy = Math.floor(i / (c.nx * c.nz));
    const lx = (ix + 0.5) * c.cw - b.w / 2, lz = (iz + 0.5) * c.cd - b.d / 2, ly = iy * c.ch + yOff;
    _m2.makeTranslation(lx, ly, lz);
    _m2.scale(_s.set(c.cw, c.ch, c.cd));
    if (tilt) _m.multiplyMatrices(tilt, _m2);
    else _m.multiplyMatrices(bm, _m2);
    const slot = c.start + i;
    this.cellMesh.setMatrixAt(slot, _m);
    setFacadeInstance(this.cellAttrs, slot, [ix * c.cw, iy * c.ch, iz * c.cd], [c.cw, c.ch, c.cd], [b.w, b.h, b.d], b.color,
      [b.style + 32 * b.front, b.floorH, b.seed, b.damage]);
  }

  cellWorldMatrix(b, i, out, yOff = 0) {
    const c = b.cells;
    const ix = i % c.nx, iz = Math.floor(i / c.nx) % c.nz, iy = Math.floor(i / (c.nx * c.nz));
    this._buildingMatrix(b, out);
    const lx = (ix + 0.5) * c.cw - b.w / 2, lz = (iz + 0.5) * c.cd - b.d / 2, ly = iy * c.ch + yOff + c.ch / 2;
    _m2.makeTranslation(lx, ly, lz);
    out.multiply(_m2);
    return out;
  }

  _evictOldest() {
    // free the most destroyed, oldest active building (keep its heap)
    let best = null, bestScore = -1;
    for (const b of this.activeList || []) {
      if (b.state !== 1 || this.collapses.some((g) => g.b === b)) continue;
      const frac = 1 - b.cells.aliveCount / b.cells.initial;
      const age = (performance.now() - b.cells.time) / 1000;
      const score = frac * 2 + age / 60;
      if (score > bestScore) { bestScore = score; best = b; }
    }
    if (best) this._ruin(best, true);
  }

  _ruin(b, makeHeap) {
    if (b.state !== 1) return;
    const c = b.cells;
    const frac = c.aliveCount / c.initial;
    this._freeBlock(c.start, c.count);
    b.cells = null;
    b.state = 2;
    if (b.roofOn) { b.roofOn = false; this._writeRoof(b, true); this.roofMeshes[b.roof].instanceMatrix.needsUpdate = true; }
    if (makeHeap) this.addHeap(b, Math.max(0.15, 1 - frac));
    this.activeList = this.activeList.filter((x) => x !== b);
    this.stats.destroyed++;
    if (this.onBuildingDestroyed) this.onBuildingDestroyed(b);
  }

  addHeap(b, amount = 1) {
    if (b.heap || this.heaps.count >= this.heaps.instanceMatrix.count) return;
    const vol = b.w * b.d * b.h * 0.12 * amount;
    const hw = b.w * 1.25 + 6, hd = b.d * 1.25 + 6;
    const hh = clamp((vol / (hw * hd)) * 2.2, 0.8, Math.min(14, b.h * 0.45 + 1));
    b.heap = { w: hw, d: hd, h: hh };
    const i = this.heaps.count++;
    _q.setFromAxisAngle(_up, b.rot);
    _m.compose(_v.set(b.x, b.groundY - 0.2, b.z), _q, _s.set(hw, hh, hd));
    this.heaps.setMatrixAt(i, _m);
    const col = new THREE.Color(b.color[0], b.color[1], b.color[2]).lerp(new THREE.Color(0.55, 0.53, 0.5), 0.55);
    this.heaps.setColorAt(i, col);
    this.heaps.instanceMatrix.needsUpdate = true;
    this.heaps.instanceColor.needsUpdate = true;
    b.heapIdx = i;
  }

  // ------------------------------------------------------------ damage
  // Apply spherical damage. power ~ 1 removes an average cell at the center.
  damageSphere(x, y, z, radius, power, opts = {}) {
    const list = this.query(x - radius * 2.2, z - radius * 2.2, x + radius * 2.2, z + radius * 2.2, []);
    const loc = new THREE.Vector3();
    let destroyedCells = 0;
    for (const b of list) {
      if (b.state === 2) continue;
      this.toLocal(b, x, y, z, loc);
      // closest point on building box
      const qx = clamp(loc.x, 0, b.w), qy = clamp(loc.y, 0, b.h), qz = clamp(loc.z, 0, b.d);
      const dist = Math.hypot(loc.x - qx, loc.y - qy, loc.z - qz);
      if (dist > radius) {
        if (dist < radius * 2.2 && !opts.noWindows) this.addDamage(b, power * 0.08 * (1 - (dist - radius) / (radius * 1.2)));
        continue;
      }
      const energy = power * (1 - dist / radius);
      if (b.state === 0) {
        this.addDamage(b, energy * 0.4);
        if (energy < b.strength * 0.3 && !opts.force) continue;
        if (!this.activate(b)) continue;
      }
      destroyedCells += this._damageCells(b, loc, radius, power, opts, x, y, z);
      this.addDamage(b, energy * 0.3);
    }
    this.stats.cellsDestroyed += destroyedCells;
    return destroyedCells;
  }

  _damageCells(b, loc, radius, power, opts, wx, wy, wz) {
    const c = b.cells;
    const ix0 = clamp(Math.floor((loc.x - radius) / c.cw), 0, c.nx - 1), ix1 = clamp(Math.floor((loc.x + radius) / c.cw), 0, c.nx - 1);
    const iy0 = clamp(Math.floor((loc.y - radius) / c.ch), 0, c.ny - 1), iy1 = clamp(Math.floor((loc.y + radius) / c.ch), 0, c.ny - 1);
    const iz0 = clamp(Math.floor((loc.z - radius) / c.cd), 0, c.nz - 1), iz1 = clamp(Math.floor((loc.z + radius) / c.cd), 0, c.nz - 1);
    let n = 0;
    const halfDiag = 0.5 * Math.hypot(c.cw, c.ch, c.cd) * 0.5;
    for (let iy = iy0; iy <= iy1; iy++)
      for (let iz = iz0; iz <= iz1; iz++)
        for (let ix = ix0; ix <= ix1; ix++) {
          const i = ix + c.nx * (iz + c.nz * iy);
          if (c.alive[i] !== 1) continue;
          const cx = (ix + 0.5) * c.cw, cy = (iy + 0.5) * c.ch, cz = (iz + 0.5) * c.cd;
          const d = Math.max(0, Math.hypot(cx - loc.x, cy - loc.y, cz - loc.z) - halfDiag);
          if (d >= radius) continue;
          const k = 1 - d / radius;
          const dmg = power * Math.pow(k, 0.8);
          c.hp[i] -= dmg;
          if (c.hp[i] <= 0) {
            const overkill = -c.hp[i] / b.strength;
            const mode = opts.mode || (overkill > 1.8 ? 'pulverize' : 'fly');
            // blast direction in world space
            const vx = (cx - loc.x), vy = (cy - loc.y), vz = (cz - loc.z);
            const l = Math.hypot(vx, vy, vz) || 1;
            const speed = Math.min(45, (opts.push ?? 9) * k * (0.6 + Math.random() * 0.6) * Math.sqrt(power));
            const dwx = (b.cos * vx + b.sin * vz) / l, dwz = (-b.sin * vx + b.cos * vz) / l;
            this.destroyCell(b, i, mode, dwx * speed, (vy / l) * speed * 0.5 + speed * 0.35, dwz * speed, opts.fireChance ?? 0);
            n++;
          }
        }
    if (n > 0) this.pendingChecks.add(b);
    return n;
  }

  destroyCell(b, i, mode = 'fly', vx = 0, vy = 0, vz = 0, fireChance = 0) {
    const c = b.cells;
    if (!c || c.alive[i] === 0) return;
    const wasFalling = c.alive[i] === 2;
    c.alive[i] = 0;
    c.aliveCount--;
    const slot = c.start + i;
    const wm = this.cellWorldMatrix(b, i, new THREE.Matrix4(), wasFalling ? b._fallOff || 0 : 0);
    if (this.debris) {
      if (mode === 'fly') this.debris.spawnCell(this, b, i, slot, wm, vx, vy, vz);
      else this.debris.spawnChunks(wm, c.cw, c.ch, c.cd, b.color, vx, vy, vz, mode === 'pulverize' ? 2 : 3);
    }
    if (this.fx) {
      _v.setFromMatrixPosition(wm);
      this.fx.cellBreak(_v, c.cw, mode, fireChance);
    }
    this.cellMesh.setMatrixAt(slot, ZERO);
    this._markDirty(slot, slot);
  }

  addDamage(b, amount) {
    if (amount <= 0.002 || b.damage >= 1) return;
    const before = b.damage;
    b.damage = Math.min(1, b.damage + amount);
    if (b.state === 0) {
      this.intactAttrs.aParams.setW(b.id, b.damage);
      this._intactAttrDirty = true;
    } else if (b.state === 1) {
      const c = b.cells;
      for (let i = 0; i < c.count; i++) this.cellAttrs.aParams.array[(c.start + i) * 4 + 3] = b.damage;
      this._markDirty(c.start, c.start + c.count - 1);
    }
    if (this.fx && b.damage - before > 0.05) this.fx.windowsBreak(b, b.damage - before);
  }

  // ------------------------------------------------------------ structure
  _structuralCheck(b) {
    const c = b.cells;
    if (!c) return;
    const { nx, ny, nz } = c;
    const n = c.count;
    const dist = new Uint8Array(n).fill(255);
    const dq = [];
    // ground supports
    let groundAlive = 0, groundTotal = nx * nz;
    for (let i = 0; i < nx * nz; i++) {
      if (c.alive[i] === 1) groundAlive++;
    }
    let baseOK = true;
    if (b.stackOn !== undefined) {
      const base = this.buildings[b.stackOn];
      baseOK = base.state === 0 || (base.state === 1 && base.cells.aliveCount / base.cells.initial > 0.55 && this._topSupport(base, b));
    }
    if (baseOK) for (let i = 0; i < nx * nz; i++) if (c.alive[i] === 1) { dist[i] = 0; dq.push(i); }
    // 0-1 BFS (vertical cost 0, horizontal cost 1)
    let head = 0;
    const MAXC = 2;
    const work = dq;
    while (head < work.length) {
      const i = work[head++];
      const di = dist[i];
      const ix = i % nx, iz = Math.floor(i / nx) % nz, iy = Math.floor(i / (nx * nz));
      const tryN = (j, cost) => {
        if (c.alive[j] !== 1) return;
        const nd = di + cost;
        if (nd > MAXC || nd >= dist[j]) return;
        dist[j] = nd;
        work.push(j);
      };
      if (iy + 1 < ny) tryN(i + nx * nz, 0);
      if (iy > 0) tryN(i - nx * nz, 1);
      if (ix > 0) tryN(i - 1, 1);
      if (ix + 1 < nx) tryN(i + 1, 1);
      if (iz > 0) tryN(i - nx, 1);
      if (iz + 1 < nz) tryN(i + nx, 1);
    }
    const unsupported = [];
    for (let i = 0; i < n; i++) if (c.alive[i] === 1 && dist[i] === 255) unsupported.push(i);
    // global integrity rules
    const aliveFrac = c.aliveCount / c.initial;
    const weakGround = groundAlive / groundTotal < 0.45 && ny > 1;
    if ((weakGround || aliveFrac < 0.3) && c.aliveCount > 0) {
      // total collapse
      const all = [];
      for (let i = 0; i < n; i++) if (c.alive[i] === 1) all.push(i);
      this._startCollapse(b, all, true);
      return;
    }
    if (unsupported.length) {
      if (unsupported.length > 60) this._startCollapse(b, unsupported, false);
      else for (const i of unsupported) {
        this.destroyCell(b, i, 'fly', (Math.random() - 0.5) * 2, -1, (Math.random() - 0.5) * 2);
      }
    }
    // roof support
    if (b.roofOn) {
      let topAlive = 0;
      const base = (ny - 1) * nx * nz;
      for (let i = 0; i < nx * nz; i++) if (c.alive[base + i] === 1) topAlive++;
      if (topAlive / (nx * nz) < 0.6) {
        b.roofOn = false;
        this._writeRoof(b, true);
        this.roofMeshes[b.roof].instanceMatrix.needsUpdate = true;
        if (this.debris) this.debris.spawnRoof(this, b);
      }
    }
    for (const id of b.dependents) {
      const d = this.buildings[id];
      if (d.state === 0) {
        const ok = b.state === 1 && b.cells && b.cells.aliveCount / b.cells.initial > 0.55 && this._topSupport(b, d);
        if (!ok) { this.activate(d); this.pendingChecks.add(d); }
      } else if (d.state === 1) this.pendingChecks.add(d);
    }
    if (c.aliveCount === 0) this._ruin(b, true);
  }

  _topSupport(base, top) {
    // is there an alive cell of `base` under the center of `top`?
    if (base.state === 0) return true;
    const c = base.cells;
    this.toLocal(base, top.x, base.baseY + base.h - 0.5, top.z, _v);
    const ix = clamp(Math.floor(_v.x / c.cw), 0, c.nx - 1), iz = clamp(Math.floor(_v.z / c.cd), 0, c.nz - 1);
    return c.alive[ix + c.nx * (iz + c.nz * (c.ny - 1))] === 1;
  }

  _startCollapse(b, cells, total) {
    const c = b.cells;
    for (const i of cells) c.alive[i] = 2;
    // per-column support height (top of remaining standing cells)
    const support = new Float32Array(c.nx * c.nz);
    let minIy = Infinity;
    for (const i of cells) minIy = Math.min(minIy, Math.floor(i / (c.nx * c.nz)));
    for (let k = 0; k < c.nx * c.nz; k++) {
      let top = 0;
      for (let iy = 0; iy < c.ny; iy++) if (c.alive[k + iy * c.nx * c.nz] === 1) top = (iy + 1) * c.ch;
      support[k] = top;
    }
    const tiltAxis = new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).normalize();
    const g = {
      b, cells: new Set(cells), off: 0, vy: 0, support, total,
      tiltAxis, tilt: 0, tiltSpeed: (Math.random() * 0.05 + 0.015) * (total ? 1 : 0.5), crushed: 0, time: 0,
      pivot: new THREE.Vector3(),
    };
    this.collapses.push(g);
    if (this.onCollapse) this.onCollapse(b, cells.length, total);
    if (this.fx) this.fx.collapseStart(b, cells.length);
  }

  _updateCollapse(g, dt) {
    const b = g.b, c = b.cells;
    if (!c) return true;
    g.time += dt;
    g.vy += 9.81 * dt * 0.8;
    g.vy = Math.min(g.vy, 22);
    g.off -= g.vy * dt;
    g.tilt += g.tiltSpeed * dt * Math.min(1, g.time);
    // tilt matrix around building base center
    const bm = this._buildingMatrix(b, new THREE.Matrix4());
    const tq = new THREE.Quaternion().setFromAxisAngle(g.tiltAxis, g.tilt);
    const tm = new THREE.Matrix4().makeRotationFromQuaternion(tq);
    const tiltM = bm.clone().multiply(tm);
    const layer = c.nx * c.nz;
    let changed = false;
    let crushedNow = 0;
    b._fallOff = g.off;
    for (const i of g.cells) {
      if (c.alive[i] !== 2) { g.cells.delete(i); continue; }
      const col = i % layer;
      const iy = Math.floor(i / layer);
      const bottom = iy * c.ch + g.off;
      if (bottom <= g.support[col] - 0.2) {
        // impact: damage the standing cell below if any
        const below = g.support[col] > 0 ? col + (Math.round(g.support[col] / c.ch) - 1) * layer : -1;
        if (below >= 0 && c.alive[below] === 1) {
          c.hp[below] -= 0.6 + g.vy * 0.08;
          if (c.hp[below] <= 0) {
            this.destroyCell(b, below, 'pulverize');
            let top = 0;
            for (let y = 0; y < c.ny; y++) if (c.alive[col + y * layer] === 1) top = (y + 1) * c.ch;
            g.support[col] = top;
          }
        }
        g.cells.delete(i);
        c.alive[i] = 0;
        c.aliveCount--;
        const slot = c.start + i;
        this.cellMesh.setMatrixAt(slot, ZERO);
        this._markDirty(slot, slot);
        crushedNow++;
        g.crushed++;
        if (this.debris && (g.crushed % 5 === 0 || Math.random() < 0.06)) {
          const wm = this.cellWorldMatrix(b, i, new THREE.Matrix4(), g.off);
          const a = Math.random() * Math.PI * 2;
          const sp = 3 + Math.random() * 7;
          if (Math.random() < 0.5) this.debris.spawnCell(this, b, i, slot, wm, Math.cos(a) * sp, 2 + Math.random() * 3, Math.sin(a) * sp);
          else this.debris.spawnChunks(wm, c.cw, c.ch, c.cd, b.color, Math.cos(a) * sp, 3, Math.sin(a) * sp, 2);
        }
        if (this.fx && (g.crushed % 3 === 0)) {
          this.toWorld(b, (col % c.nx + 0.5) * c.cw, g.support[col], (Math.floor(col / c.nx) + 0.5) * c.cd, _v);
          this.fx.collapseDust(_v, c.cw * 1.5);
        }
      } else {
        this._writeCell(b, i, bm, g.off, g.tilt > 0.001 ? tiltM : null);
        changed = true;
      }
    }
    if (crushedNow > 0) g.vy *= Math.pow(0.985, Math.min(crushedNow, 20) / 4);
    if (changed) this._markDirty(c.start, c.start + c.count - 1);
    if (g.cells.size === 0) {
      if (c.aliveCount <= 0 || g.total) {
        // remaining standing cells (if any) get destroyed too when total
        if (g.total) for (let i = 0; i < c.count; i++) if (c.alive[i] === 1) { c.alive[i] = 0; c.aliveCount--; this.cellMesh.setMatrixAt(c.start + i, ZERO); }
        this._ruin(b, true);
      } else {
        this.pendingChecks.add(b);
        if (!b.heap && g.crushed > 30) this.addHeap(b, g.crushed / c.initial);
      }
      return true;
    }
    return false;
  }

  // Knock a whole building down (used by earthquakes, giant impacts)
  collapseBuilding(b) {
    if (b.state === 2) return;
    if (b.state === 0 && !this.activate(b)) return;
    if (this.collapses.some((g) => g.b === b)) return;
    const c = b.cells;
    const all = [];
    for (let i = 0; i < c.count; i++) if (c.alive[i] === 1) all.push(i);
    if (all.length) this._startCollapse(b, all, true);
  }

  // ------------------------------------------------------------ per frame
  update(dt) {
    // structural checks (budgeted)
    let budget = 6;
    for (const b of this.pendingChecks) {
      if (budget-- <= 0) break;
      this.pendingChecks.delete(b);
      if (b.state === 1 && !this.collapses.some((g) => g.b === b)) this._structuralCheck(b);
    }
    for (let i = this.collapses.length - 1; i >= 0; i--) {
      if (this._updateCollapse(this.collapses[i], dt)) this.collapses.splice(i, 1);
    }
    this.flush();
  }

  flush() {
    if (this._dirtyMax >= 0) {
      const a = this._dirtyMin, n = this._dirtyMax - this._dirtyMin + 1;
      const im = this.cellMesh.instanceMatrix;
      im.clearUpdateRanges();
      im.addUpdateRange(a * 16, n * 16);
      im.needsUpdate = true;
      for (const k in this.cellAttrs) {
        const at = this.cellAttrs[k];
        at.clearUpdateRanges();
        at.addUpdateRange(a * at.itemSize, n * at.itemSize);
        at.needsUpdate = true;
      }
      this._dirtyMin = Infinity;
      this._dirtyMax = -1;
    }
    if (this._intactDirtyMax >= 0) {
      const im = this.intact.instanceMatrix;
      im.clearUpdateRanges();
      im.addUpdateRange(this._intactDirtyMin * 16, (this._intactDirtyMax - this._intactDirtyMin + 1) * 16);
      im.needsUpdate = true;
      this._intactDirtyMin = Infinity;
      this._intactDirtyMax = -1;
    }
    if (this._intactAttrDirty) {
      const at = this.intactAttrs.aParams;
      at.clearUpdateRanges();
      at.needsUpdate = true;
      this._intactAttrDirty = false;
    }
  }

  reset() {
    for (const b of this.activeList || []) {
      if (b.cells) this._freeBlock(b.cells.start, b.cells.count);
    }
    this.activeList = [];
    this.collapses = [];
    this.pendingChecks.clear();
    this.freeBlocks = [[0, CELL_CAP]];
    this.highWater = 0;
    this.cellMesh.count = 0;
    for (const b of this.buildings) {
      b.state = 0;
      b.cells = null;
      b.damage = 0;
      b.heap = null;
      b.burning = 0;
      b.roofOn = b.roof > 0;
      this._writeIntact(b);
      if (b.roof > 0) this._writeRoof(b);
    }
    this.intact.instanceMatrix.clearUpdateRanges();
    this.intact.instanceMatrix.needsUpdate = true;
    for (const k in this.intactAttrs) { this.intactAttrs[k].clearUpdateRanges(); this.intactAttrs[k].needsUpdate = true; }
    for (let k = 1; k <= 3; k++) this.roofMeshes[k].instanceMatrix.needsUpdate = true;
    // details
    this.detailItems.forEach((it, i) => {
      const b = it.b;
      const wx = b.x + b.cos * it.lx + b.sin * it.lz, wz = b.z - b.sin * it.lx + b.cos * it.lz;
      _q.setFromAxisAngle(_up, b.rot);
      _m.compose(_v.set(wx, b.baseY + it.y - 0.05, wz), _q, _s.set(it.w, it.h, it.d));
      this.details.setMatrixAt(i, _m);
    });
    this.details.instanceMatrix.needsUpdate = true;
    this.heaps.count = 0;
    this.stats = { destroyed: 0, damaged: 0, cellsDestroyed: 0 };
  }

  // fraction of city damage for UI
  damageReport() {
    let destroyed = 0, damaged = 0;
    for (const b of this.buildings) {
      if (b.kind === 'Сарай') continue;
      if (b.state === 2) destroyed++;
      else if (b.state === 1) {
        if (b.cells.aliveCount / b.cells.initial < 0.4) destroyed++;
        else damaged++;
      } else if (b.damage > 0.15) damaged++;
    }
    return { destroyed, damaged, total: this.totalBuildings };
  }

  healthOf(b) {
    if (b.state === 2) return 0;
    if (b.state === 1) return b.cells.aliveCount / b.cells.initial * (1 - b.damage * 0.3);
    return 1 - b.damage * 0.3;
  }
}
