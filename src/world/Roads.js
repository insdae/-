import * as THREE from 'three';
import { ROAD_TYPES } from './RoadNetwork.js';
import { riverX, RIVER_HALF_W } from './constants.js';
import { railX, PLACES } from './CityGen.js';
import { RNG } from '../core/utils.js';

const ROAD_Y = 0.07;
const WALK_Y = 0.2;

function roadTexture(type) {
  const W = 256, H = 512;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const rng = new RNG(type.length * 31 + 7);
  if (type === 'pedestrian') {
    ctx.fillStyle = '#a49b8c';
    ctx.fillRect(0, 0, W, H);
    const tw = 16, th = 10;
    for (let y = 0; y < H; y += th)
      for (let x = (y / th) % 2 ? -tw / 2 : 0; x < W; x += tw) {
        const v = rng.range(0.85, 1.12);
        const base = (y / th) % 6 < 1 ? [140, 120, 100] : [176, 168, 152];
        ctx.fillStyle = `rgb(${base[0] * v | 0},${base[1] * v | 0},${base[2] * v | 0})`;
        ctx.fillRect(x + 1, y + 1, tw - 2, th - 2);
      }
    // decorative border bands
    ctx.fillStyle = '#7d6e5e';
    ctx.fillRect(0, 0, 10, H);
    ctx.fillRect(W - 10, 0, 10, H);
  } else {
    ctx.fillStyle = type === 'lane' ? '#434344' : '#3b3c3e';
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 6000; i++) {
      const v = rng.range(40, 95) | 0;
      ctx.fillStyle = `rgba(${v},${v},${v + 3},0.5)`;
      ctx.fillRect(rng.range(0, W), rng.range(0, H), rng.range(1, 3), rng.range(1, 3));
    }
    // patches & cracks
    for (let i = 0; i < (type === 'lane' ? 10 : 4); i++) {
      ctx.fillStyle = `rgba(${rng.range(30, 80) | 0},${rng.range(30, 80) | 0},${rng.range(30, 80) | 0},0.35)`;
      ctx.fillRect(rng.range(0, W), rng.range(0, H), rng.range(20, 70), rng.range(20, 90));
    }
    ctx.strokeStyle = 'rgba(20,20,20,0.5)';
    for (let i = 0; i < 6; i++) {
      ctx.lineWidth = 1;
      ctx.beginPath();
      let x = rng.range(0, W), y = rng.range(0, H);
      ctx.moveTo(x, y);
      for (let k = 0; k < 6; k++) { x += rng.range(-15, 15); y += rng.range(5, 25); ctx.lineTo(x, y); }
      ctx.stroke();
    }
    // tyre tracks
    ctx.fillStyle = 'rgba(20,20,22,0.18)';
    const T = ROAD_TYPES[type] || ROAD_TYPES.street;
    const lanes = type === 'asphalt' ? 0 : Math.max(1, T.lanes);
    for (let l = 0; l < lanes; l++) {
      const cx = ((l + 0.5) / lanes) * W;
      ctx.fillRect(cx - W / lanes * 0.3, 0, W / lanes * 0.12, H);
      ctx.fillRect(cx + W / lanes * 0.18, 0, W / lanes * 0.12, H);
    }
    const white = 'rgba(235,235,228,0.92)';
    const dash = (x, w, on, off) => {
      ctx.fillStyle = white;
      for (let y = 0; y < H; y += on + off) ctx.fillRect(x - w / 2, y, w, on);
    };
    const solid = (x, w, col = white) => { ctx.fillStyle = col; ctx.fillRect(x - w / 2, 0, w, H); };
    if (type === 'highway') {
      solid(W * 0.03, 3); solid(W * 0.97, 3);
      solid(W * 0.49, 3); solid(W * 0.51, 3);
      dash(W * (1 / 6), 2.5, 90, 80); dash(W * (2 / 6), 2.5, 90, 80); dash(W * (4 / 6), 2.5, 90, 80); dash(W * (5 / 6), 2.5, 90, 80);
    } else if (type === 'arterial') {
      solid(W * 0.04, 3); solid(W * 0.96, 3);
      solid(W * 0.485, 3); solid(W * 0.515, 3);
      dash(W * 0.25, 3, 80, 90); dash(W * 0.75, 3, 80, 90);
    } else if (type === 'ring') {
      solid(W * 0.04, 3); solid(W * 0.96, 3);
      dash(W * 0.25, 3, 80, 90); dash(W * 0.5, 3, 80, 90); dash(W * 0.75, 3, 80, 90);
    } else if (type === 'street') {
      dash(W * 0.5, 4, 110, 110);
      solid(W * 0.05, 3, 'rgba(235,235,228,0.5)'); solid(W * 0.95, 3, 'rgba(235,235,228,0.5)');
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function tileTexture(base, line, tile = 32, size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const rng = new RNG(size + tile);
  ctx.fillStyle = line;
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += tile)
    for (let x = 0; x < size; x += tile) {
      const v = rng.range(0.88, 1.1);
      ctx.fillStyle = `rgb(${base[0] * v | 0},${base[1] * v | 0},${base[2] * v | 0})`;
      ctx.fillRect(x + 1, y + 1, tile - 2, tile - 2);
    }
  for (let i = 0; i < 400; i++) {
    ctx.fillStyle = `rgba(0,0,0,${rng.range(0.02, 0.08)})`;
    ctx.fillRect(rng.range(0, size), rng.range(0, size), rng.range(4, 20), rng.range(4, 20));
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function makeMaterial(map, offset, rough = 0.9, env) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: rough, metalness: 0 });
  m.polygonOffset = true;
  m.polygonOffsetFactor = -offset;
  m.polygonOffsetUnits = -offset * 2;
  if (env) {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uSnow = env.uSnow;
      sh.uniforms.uWet = env.uWet;
      sh.uniforms.uSand = env.uSand;
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uSnow; uniform float uWet; uniform float uSand;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          float lum = dot(diffuseColor.rgb, vec3(0.33));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.95), clamp(uSnow * 1.2 - lum * 0.3, 0.0, 0.92));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.6, 0.38), clamp(uSand * 1.1 - lum * 0.3, 0.0, 0.8));
          diffuseColor.rgb *= 1.0 - uWet * 0.3;`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.18, uWet);');
    };
    m.customProgramCacheKey = () => 'road-' + offset;
  }
  return m;
}

export class Roads {
  constructor(scene, terrain, env) {
    this.scene = scene;
    this.terrain = terrain;
    this.env = env;
    this.group = new THREE.Group();
    this.group.name = 'roads';
    scene.add(this.group);
  }

  // Lower road / sidewalk / curb vertices into a crater so the road surface is visibly damaged.
  deform(x, z, r) {
    const R = r * 1.6, R2 = R * R;
    for (const mesh of this.group.children) {
      const geo = mesh.geometry;
      if (!geo || !geo.attributes.position || mesh.userData.static) continue;
      const pos = geo.attributes.position;
      const arr = pos.array;
      if (!mesh.userData.off) {
        // per-vertex height offset above the original terrain
        const off = new Float32Array(pos.count);
        for (let i = 0; i < pos.count; i++) off[i] = arr[i * 3 + 1] - this.terrain.heightOriginal(arr[i * 3], arr[i * 3 + 2]);
        mesh.userData.off = off;
        mesh.userData.orig = arr.slice();
        geo.computeBoundingBox();
      }
      const bb = geo.boundingBox;
      if (x + R < bb.min.x || x - R > bb.max.x || z + R < bb.min.z || z - R > bb.max.z) continue;
      const off = mesh.userData.off;
      let changed = false;
      for (let i = 0; i < pos.count; i++) {
        const dx = arr[i * 3] - x, dz = arr[i * 3 + 2] - z;
        if (dx * dx + dz * dz > R2) continue;
        arr[i * 3 + 1] = this.terrain.height(arr[i * 3], arr[i * 3 + 2]) + off[i];
        changed = true;
      }
      if (changed) {
        pos.needsUpdate = true;
        geo.computeVertexNormals();
        this.dirtyMeshes = this.dirtyMeshes || new Set();
        this.dirtyMeshes.add(mesh);
      }
    }
  }

  reset() {
    if (!this.dirtyMeshes) return;
    for (const mesh of this.dirtyMeshes) {
      const pos = mesh.geometry.attributes.position;
      pos.array.set(mesh.userData.orig);
      pos.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
    }
    this.dirtyMeshes.clear();
  }

  deckY(e, t) {
    // bridge deck profile (arched) for t in [t0,t1]
    if (!e.bridgeSpan) return null;
    const [t0, t1] = e.bridgeSpan;
    if (t < t0 || t > t1) return null;
    const k = (t - t0) / (t1 - t0);
    return -13.6 + 3.2 * Math.sin(Math.PI * k);
  }

  roadHeight(x, z) {
    return this.terrain.height(x, z);
  }

  build(city) {
    const { roads, bridges } = city;
    for (const br of bridges) roads.edges[br.edge].bridgeSpan = [br.t0, br.t1];
    const byType = {};
    const walk = { pos: [], uv: [], idx: [] };
    const curb = { pos: [], idx: [] };
    for (const e of roads.edges) {
      const A = roads.nodes[e.a], B = roads.nodes[e.b];
      const T = ROAD_TYPES[e.type];
      const g = byType[e.type] || (byType[e.type] = { pos: [], uv: [], idx: [] });
      const nx = -e.dz, nz = e.dx;
      const segs = Math.max(1, Math.ceil(e.len / 6));
      const hw = T.width / 2;
      const sw = T.sidewalk;
      const tile = T.lanes ? 14 : 8;
      let prevOk = false;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const x = A.x + (B.x - A.x) * t, z = A.z + (B.z - A.z) * t;
        const deck = this.deckY(e, t);
        if (deck !== null) { prevOk = false; continue; }
        const yl = this.terrain.height(x - nx * hw, z - nz * hw);
        const yr = this.terrain.height(x + nx * hw, z + nz * hw);
        const v = (t * e.len) / tile;
        const base = g.pos.length / 3;
        g.pos.push(x - nx * hw, yl + ROAD_Y, z - nz * hw, x + nx * hw, yr + ROAD_Y, z + nz * hw);
        g.uv.push(0, v, 1, v);
        const connect = prevOk;
        prevOk = true;
        if (connect) g.idx.push(base - 2, base, base - 1, base - 1, base, base + 1);
        if (sw > 0) {
          const w2 = hw + sw;
          const ywl = this.terrain.height(x - nx * w2, z - nz * w2), ywr = this.terrain.height(x + nx * w2, z + nz * w2);
          const wb = walk.pos.length / 3;
          // left sidewalk: outer, inner ; right: inner, outer
          walk.pos.push(
            x - nx * w2, ywl + WALK_Y, z - nz * w2, x - nx * hw, yl + WALK_Y, z - nz * hw,
            x + nx * hw, yr + WALK_Y, z + nz * hw, x + nx * w2, ywr + WALK_Y, z + nz * w2,
          );
          const vv = t * e.len;
          walk.uv.push(0, vv, sw, vv, 0, vv, sw, vv);
          if (connect) {
            walk.idx.push(wb - 4, wb, wb - 3, wb - 3, wb, wb + 1);
            walk.idx.push(wb - 2, wb + 2, wb - 1, wb - 1, wb + 2, wb + 3);
          }
          const cb = curb.pos.length / 3;
          curb.pos.push(x - nx * hw, yl + ROAD_Y - 0.02, z - nz * hw, x - nx * hw, yl + WALK_Y, z - nz * hw,
            x + nx * hw, yr + ROAD_Y - 0.02, z + nz * hw, x + nx * hw, yr + WALK_Y, z + nz * hw);
          if (connect) {
            curb.idx.push(cb - 4, cb - 3, cb, cb, cb - 3, cb + 1);
            curb.idx.push(cb - 2, cb + 2, cb - 1, cb - 1, cb + 2, cb + 3);
          }
        }
      }
    }
    this.materials = {};
    for (const type in byType) {
      const g = byType[type];
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
      geo.setIndex(g.idx);
      geo.computeVertexNormals();
      const mat = makeMaterial(roadTexture(type), 2, type === 'pedestrian' ? 0.85 : 0.92, this.env);
      this.materials[type] = mat;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(walk.pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(walk.uv, 2));
      geo.setIndex(walk.idx);
      geo.computeVertexNormals();
      const tex = tileTexture([150, 148, 142], '#6d6b67', 32);
      tex.repeat.set(1 / 2, 1 / 2);
      const mesh = new THREE.Mesh(geo, makeMaterial(tex, 1, 0.9, this.env));
      mesh.receiveShadow = true;
      this.group.add(mesh);
      const cg = new THREE.BufferGeometry();
      cg.setAttribute('position', new THREE.Float32BufferAttribute(curb.pos, 3));
      cg.setIndex(curb.idx);
      cg.computeVertexNormals();
      const cm = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: 0x9a9894, roughness: 0.9, side: THREE.DoubleSide }));
      this.group.add(cm);
    }
    this._buildIntersections(roads);
    this._buildRail();
    this._buildPlazaDetails();
  }

  _buildIntersections(roads) {
    const pos = [], idx = [];
    const zpos = [], zuv = [], zidx = [];
    for (const n of roads.nodes) {
      if (n.edges.length < 2) continue;
      const types = n.edges.map((id) => roads.edges[id].type);
      if (types.every((t) => t === 'pedestrian')) continue;
      if (n.edges.length === 2) {
        const e1 = roads.edges[n.edges[0]], e2 = roads.edges[n.edges[1]];
        const dot = Math.abs(e1.dx * e2.dx + e1.dz * e2.dz);
        if (dot > 0.985 && e1.type === e2.type) continue;
      }
      let r = 0;
      for (const id of n.edges) {
        const e = roads.edges[id];
        if (e.type === 'pedestrian') continue;
        r = Math.max(r, ROAD_TYPES[e.type].width / 2);
      }
      r += 1.5;
      const y = this.terrain.height(n.x, n.z) + ROAD_Y + 0.015;
      const base = pos.length / 3;
      pos.push(n.x, y, n.z);
      const S = 20;
      for (let k = 0; k <= S; k++) {
        const a = (k / S) * Math.PI * 2;
        const px = n.x + Math.cos(a) * r, pz = n.z + Math.sin(a) * r;
        pos.push(px, this.terrain.height(px, pz) + ROAD_Y + 0.015, pz);
        if (k > 0) idx.push(base, base + k + 1, base + k);
      }
      // crosswalks on non-highway intersections with >= 3 legs
      if (n.edges.length >= 3) {
        for (const id of n.edges) {
          const e = roads.edges[id];
          if (e.type === 'highway' || e.type === 'pedestrian' || e.type === 'lane') continue;
          const T = ROAD_TYPES[e.type];
          const out = e.a === n.id ? 1 : -1;
          const dx = e.dx * out, dz = e.dz * out;
          const d0 = r + 1.2, d1 = r + 4.2;
          if (e.len < d1 * 2 + 4) continue;
          const nx = -dz, nz = dx;
          const hw = T.width / 2 - 0.4;
          const b = zpos.length / 3;
          const p = (d, s) => {
            const x = n.x + dx * d + nx * s * hw, z = n.z + dz * d + nz * s * hw;
            return [x, this.terrain.height(x, z) + ROAD_Y + 0.03, z];
          };
          zpos.push(...p(d0, -1), ...p(d0, 1), ...p(d1, -1), ...p(d1, 1));
          zuv.push(0, 0, T.width / 1.2, 0, 0, 1, T.width / 1.2, 1);
          zidx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    // fix normals to point up
    const nr = geo.attributes.normal;
    for (let i = 0; i < nr.count; i++) if (nr.getY(i) < 0) nr.setXYZ(i, -nr.getX(i), -nr.getY(i), -nr.getZ(i));
    const tex = roadTexture('asphalt');
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    const mat = makeMaterial(tex, 3, 0.92, this.env);
    mat.map = tex;
    // world-space uv via onBeforeCompile wrapper: use simple planar uv
    const uv = new Float32Array((pos.length / 3) * 2);
    for (let i = 0; i < pos.length / 3; i++) { uv[i * 2] = pos[i * 3] / 12; uv[i * 2 + 1] = pos[i * 3 + 2] / 12; }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.group.add(mesh);

    if (zpos.length) {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 16;
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, 64, 16);
      ctx.fillStyle = 'rgba(240,240,232,0.95)';
      ctx.fillRect(4, 0, 28, 16);
      const t = new THREE.CanvasTexture(c);
      t.wrapS = THREE.RepeatWrapping;
      t.colorSpace = THREE.SRGBColorSpace;
      const zg = new THREE.BufferGeometry();
      zg.setAttribute('position', new THREE.Float32BufferAttribute(zpos, 3));
      zg.setAttribute('uv', new THREE.Float32BufferAttribute(zuv, 2));
      zg.setIndex(zidx);
      zg.computeVertexNormals();
      const zm = makeMaterial(t, 4, 0.7);
      zm.transparent = true;
      zm.depthWrite = false;
      const zmesh = new THREE.Mesh(zg, zm);
      zmesh.receiveShadow = true;
      this.group.add(zmesh);
    }
  }

  _buildRail() {
    const tracksAt = (z) => (Math.abs(z - PLACES.station.z) < 240 ? 5 : 2);
    const ballast = { pos: [], uv: [], idx: [] };
    const rails = { pos: [], uv: [], idx: [] };
    const step = 8;
    for (let k = -2; k <= 2; k++) {
      let prev = false;
      for (let z = -2000; z <= 2000; z += step) {
        const n = tracksAt(z);
        const active = Math.abs(k) <= (n - 1) / 2;
        const x = railX(z) + k * 4.6;
        const x2 = railX(z + 1) + k * 4.6;
        const dx = x2 - x, dz = 1, l = Math.hypot(dx, dz);
        const nx = dz / l, nz = -dx / l;
        if (!active) { prev = false; continue; }
        const y = this.terrain.height(x, z) + 0.12;
        const add = (g, hw, yy, u1) => {
          const b = g.pos.length / 3;
          g.pos.push(x - nx * hw, yy, z - nz * hw, x + nx * hw, yy, z + nz * hw);
          g.uv.push(0, z / 2.4, u1, z / 2.4);
          if (prev) g.idx.push(b - 2, b, b - 1, b - 1, b, b + 1);
        };
        add(ballast, 2.4, y, 1);
        add(rails, 1.35, y + 0.1, 1);
        prev = true;
      }
    }
    const mk = (g, tex, off) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
      geo.setIndex(g.idx);
      geo.computeVertexNormals();
      const nr = geo.attributes.normal;
      for (let i = 0; i < nr.count; i++) if (nr.getY(i) < 0) nr.setXYZ(i, 0, 1, 0);
      const m = makeMaterial(tex, off, 0.9);
      if (tex.userData.alpha) { m.alphaTest = 0.5; m.side = THREE.DoubleSide; }
      const mesh = new THREE.Mesh(geo, m);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    };
    // ballast texture
    const bc = document.createElement('canvas');
    bc.width = 64; bc.height = 64;
    let ctx = bc.getContext('2d');
    const rng = new RNG(5);
    ctx.fillStyle = '#5f5850';
    ctx.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 600; i++) {
      const v = rng.range(60, 140) | 0;
      ctx.fillStyle = `rgb(${v},${v * 0.95 | 0},${v * 0.88 | 0})`;
      ctx.fillRect(rng.range(0, 64), rng.range(0, 64), 2, 2);
    }
    const bt = new THREE.CanvasTexture(bc);
    bt.wrapS = bt.wrapT = THREE.RepeatWrapping;
    bt.colorSpace = THREE.SRGBColorSpace;
    mk(ballast, bt, 1);
    // sleepers + rails
    const rc = document.createElement('canvas');
    rc.width = 128; rc.height = 64;
    ctx = rc.getContext('2d');
    ctx.clearRect(0, 0, 128, 64);
    ctx.fillStyle = '#4d3b2c';
    for (let y = 0; y < 64; y += 16) ctx.fillRect(4, y + 2, 120, 7);
    ctx.fillStyle = '#9ea2a6';
    ctx.fillRect(26, 0, 6, 64);
    ctx.fillRect(96, 0, 6, 64);
    ctx.fillStyle = '#d9dde0';
    ctx.fillRect(27, 0, 2, 64);
    ctx.fillRect(97, 0, 2, 64);
    const rt = new THREE.CanvasTexture(rc);
    rt.wrapS = rt.wrapT = THREE.RepeatWrapping;
    rt.colorSpace = THREE.SRGBColorSpace;
    rt.userData.alpha = true;
    mk(rails, rt, 2);
    // platforms at the station
    const pm = new THREE.MeshStandardMaterial({ color: 0x9a968e, roughness: 0.9 });
    for (const k of [-1.5, 0.5]) {
      const z = PLACES.station.z;
      const x = railX(z) + k * 4.6 + 2.3;
      const y = this.terrain.height(x, z);
      const p = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.1, 300), pm);
      p.userData.static = true;
      p.position.set(x, y + 0.5, z);
      p.castShadow = p.receiveShadow = true;
      this.group.add(p);
      // canopy
      const cnp = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.25, 160), new THREE.MeshStandardMaterial({ color: 0x5c6b74, roughness: 0.6, metalness: 0.4 }));
      cnp.userData.static = true;
      cnp.position.set(x, y + 4.6, z);
      cnp.castShadow = true;
      this.group.add(cnp);
      for (let pz = -75; pz <= 75; pz += 15) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 3.6, 6), pm);
        col.userData.static = true;
        col.position.set(x, y + 2.8, z + pz);
        this.group.add(col);
      }
    }
  }

  _buildPlazaDetails() {
    // flower beds / fountain-like discs in squares are handled by Landmarks
  }
}
