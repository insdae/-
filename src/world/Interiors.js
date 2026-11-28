import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RNG } from '../core/utils.js';

// Procedural, walkable interiors generated on demand for the building the player enters.
const MATS = {};
function M(key, opts) {
  if (!MATS[key]) MATS[key] = new THREE.MeshStandardMaterial(opts);
  return MATS[key];
}

function woodTex() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  const rng = new RNG(31);
  for (let y = 0; y < 128; y += 16) {
    const v = rng.range(0.85, 1.1);
    ctx.fillStyle = `rgb(${150 * v | 0},${104 * v | 0},${66 * v | 0})`;
    ctx.fillRect(0, y, 128, 16);
    ctx.fillStyle = 'rgba(60,35,20,0.35)';
    ctx.fillRect(0, y, 128, 1);
    for (let i = 0; i < 20; i++) { ctx.fillStyle = `rgba(80,50,30,${rng.range(0.05, 0.15)})`; ctx.fillRect(rng.range(0, 128), y + rng.range(2, 14), rng.range(10, 40), 1); }
    ctx.fillStyle = 'rgba(60,35,20,0.4)';
    ctx.fillRect(rng.range(0, 128), y, 1, 16);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function tileTex(a, b) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { ctx.fillStyle = (x + y) % 2 ? a : b; ctx.fillRect(x * 32, y * 32, 32, 32); }
  ctx.strokeStyle = 'rgba(0,0,0,0.15)';
  ctx.strokeRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
let TEX = null;
function textures() {
  if (!TEX) TEX = { wood: woodTex(), tile: tileTex('#d9d4ca', '#b9b2a6'), marble: tileTex('#e8e4dc', '#cfc9be') };
  return TEX;
}

// world-space UVs for box geometry (so textures tile in meters)
function boxUV(g, sx, sy, sz) {
  const uv = g.attributes.uv, n = g.attributes.normal, p = g.attributes.position;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i));
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (ny > 0.5) uv.setXY(i, x / 2, z / 2);
    else if (nx > 0.5) uv.setXY(i, z / 2, y / 2);
    else uv.setXY(i, x / 2, y / 2);
  }
}

class Builder {
  constructor() {
    this.parts = {};
    this.colliders = [];
  }
  // axis-aligned box in building local coords (x0..x1, y0..y1, z0..z1)
  box(mat, x0, y0, z0, x1, y1, z1, solid = true) {
    if (x1 - x0 < 0.005 || y1 - y0 < 0.005 || z1 - z0 < 0.005) return;
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    boxUV(g);
    (this.parts[mat] || (this.parts[mat] = [])).push(g);
    if (solid) this.colliders.push({ x0, y0, z0, x1, y1, z1 });
  }
  build(materials) {
    const group = new THREE.Group();
    for (const k in this.parts) {
      const geo = mergeGeometries(this.parts[k]);
      const mesh = new THREE.Mesh(geo, materials[k]);
      mesh.castShadow = k !== 'glass' && k !== 'light';
      mesh.receiveShadow = true;
      if (k === 'glass') mesh.renderOrder = 4;
      group.add(mesh);
      for (const g of this.parts[k]) g.dispose();
    }
    return group;
  }
}

export function interiorKind(b) {
  return b.interior || null;
}

export const INTERIOR_NAMES = {
  apartment: 'Жилой дом', office: 'Бизнес-центр', mall: 'Торговый центр', museum: 'Краеведческий музей',
  station: 'Вокзал', house: 'Частный дом', warehouse: 'Цех',
};

export function buildInterior(b) {
  const tx = textures();
  const kind = b.interior;
  const rng = new RNG(Math.floor(b.seed * 1000) + 7);
  const wallCol = kind === 'office' ? 0xe9eaec : kind === 'museum' ? 0xefe6d6 : kind === 'station' ? 0xdfe8dc : kind === 'warehouse' ? 0x9a9a94 : 0xe8dfcf;
  const mats = {
    wall: M('iw' + wallCol, { color: wallCol, roughness: 0.9 }),
    outer: M('io', { color: new THREE.Color(...b.color).getHex(), roughness: 0.85 }),
    floor: kind === 'office' || kind === 'mall' || kind === 'station' ? M('ifm', { map: tx.marble, roughness: 0.35 }) : kind === 'warehouse' ? M('ifc', { color: 0x8c8a86, roughness: 0.95 }) : M('ifw', { map: tx.wood, roughness: 0.6 }),
    ceil: M('ic', { color: 0xf4f4f2, roughness: 0.95 }),
    glass: M('ig', { color: 0x9fc4dd, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.22, depthWrite: false }),
    frame: M('ifr', { color: 0xf5f5f5, roughness: 0.5 }),
    wood: M('iwd', { map: tx.wood, roughness: 0.6 }),
    fabric: M('ifa' + (rng.int(0, 5)), { color: new THREE.Color().setHSL(rng.next(), 0.35, 0.45).getHex(), roughness: 0.95 }),
    fabric2: M('ifb' + (rng.int(0, 5)), { color: new THREE.Color().setHSL(rng.next(), 0.3, 0.6).getHex(), roughness: 0.95 }),
    metal: M('im', { color: 0x777c82, roughness: 0.4, metalness: 0.8 }),
    dark: M('idk', { color: 0x1e2022, roughness: 0.5 }),
    white: M('iwh', { color: 0xf2f2f0, roughness: 0.6 }),
    light: M('il', { color: 0xffffff, emissive: 0xfff1d6, emissiveIntensity: 1.6 }),
    screen: M('isc', { color: 0x111111, emissive: 0x3070c0, emissiveIntensity: 1.2 }),
    plant: M('ipl', { color: 0x3f7a3a, roughness: 0.9 }),
    goods: M('igd', { color: 0xffffff, vertexColors: false, roughness: 0.7 }),
    goods2: M('igd2', { color: 0xd94c3d, roughness: 0.7 }),
    goods3: M('igd3', { color: 0x3d7ad9, roughness: 0.7 }),
    goods4: M('igd4', { color: 0xe8c23a, roughness: 0.7 }),
    gold: M('igo', { color: 0xd8ae3c, roughness: 0.25, metalness: 1 }),
    rope: M('irp', { color: 0x8a1f1f, roughness: 0.8 }),
    paint1: M('ip1', { color: 0x3b6e8f, roughness: 0.8 }),
    paint2: M('ip2', { color: 0xa0522d, roughness: 0.8 }),
    paint3: M('ip3', { color: 0x6b8e23, roughness: 0.8 }),
    board: M('ibd', { color: 0x050505, emissive: 0xffa500, emissiveIntensity: 1.3 }),
  };
  const B = new Builder();
  const W = b.w, D = b.d;
  const fh = b.floorH;
  const nF = Math.max(1, Math.min(b.floors, 12));
  const t = 0.25; // wall thickness
  const slab = 0.22;
  // ------------------------------------------------ core (stairs + elevator)
  const stairLen = Math.min(6.5, W * 0.3), stairW = 2.4;
  const coreX0 = W * 0.5 - stairLen / 2 - 1.4, coreX1 = coreX0 + stairLen;
  const coreZ0 = D - t - stairW - 0.1, coreZ1 = coreZ0 + stairW;
  const elev = { x0: coreX1 + 0.3, x1: coreX1 + 2.3, z0: D - t - 2.2, z1: D - t - 0.1 };
  const hasCore = nF > 1 && D > 7 && W > 12;
  const door = { x: W / 2, z: 0, w: 2.2 };
  const floors = [];
  for (let f = 0; f < nF; f++) floors.push(f * fh);

  // ------------------------------------------------ slabs & ceilings (with shaft holes)
  for (let f = 0; f < nF; f++) {
    const y = f * fh;
    const holes = hasCore && f > 0 ? [[coreX0, coreZ0, coreX1, coreZ1], [elev.x0, elev.z0, elev.x1, elev.z1]] : [];
    const rects = subtractRects([0, 0, W, D], holes);
    for (const [x0, z0, x1, z1] of rects) {
      B.box('floor', x0, y - slab, z0, x1, y, z1, false);
      if (f < nF) B.box('ceil', x0, y + fh - slab - 0.01, z0, x1, y + fh - slab, z1, false);
    }
    // ceiling lights
    for (let lx = 3; lx < W - 2; lx += 6) for (let lz = 3; lz < D - 2; lz += 6) B.box('light', lx - 0.5, y + fh - slab - 0.06, lz - 0.5, lx + 0.5, y + fh - slab - 0.01, lz + 0.5, false);
  }
  // roof slab
  B.box('ceil', 0, nF * fh - slab, 0, W, nF * fh, D, false);

  // ------------------------------------------------ perimeter walls with windows
  const bay = kind === 'office' ? 1.6 : kind === 'mall' ? 5 : 3.2;
  const sill = kind === 'office' || kind === 'mall' ? 0.3 : 0.9, lintel = Math.min(fh - 0.6, 2.4);
  for (let f = 0; f < nF; f++) {
    const y = f * fh;
    const walls = [
      { a: [0, 0], b: [W, 0], n: [0, -1] },
      { a: [W, 0], b: [W, D], n: [1, 0] },
      { a: [W, D], b: [0, D], n: [0, 1] },
      { a: [0, D], b: [0, 0], n: [-1, 0] },
    ];
    for (let wi = 0; wi < 4; wi++) {
      const wl = walls[wi];
      const len = Math.hypot(wl.b[0] - wl.a[0], wl.b[1] - wl.a[1]);
      const nb = Math.max(1, Math.round(len / bay));
      const bw = len / nb;
      for (let i = 0; i < nb; i++) {
        const s0 = i * bw, s1 = (i + 1) * bw;
        const isDoor = f === 0 && wi === 0 && Math.abs((s0 + s1) / 2 - door.x) < bw / 2 + 0.01;
        const winW = kind === 'warehouse' ? bw * 0.7 : bw * (kind === 'office' ? 0.92 : kind === 'mall' && f === 0 ? 0.9 : 0.5);
        const w0 = s0 + (bw - winW) / 2, w1 = w0 + winW;
        const seg = (u0, u1, y0, y1, mat, solid = true) => {
          const p0 = lerp2(wl.a, wl.b, u0 / len), p1 = lerp2(wl.a, wl.b, u1 / len);
          const x0 = Math.min(p0[0], p1[0]), x1 = Math.max(p0[0], p1[0]);
          const z0 = Math.min(p0[1], p1[1]), z1 = Math.max(p0[1], p1[1]);
          const ex = wl.n[0] !== 0 ? t : 0, ez = wl.n[1] !== 0 ? t : 0;
          const ox = wl.n[0] > 0 ? -t : 0, oz = wl.n[1] > 0 ? -t : 0;
          B.box(mat, x0 + ox, y0, z0 + oz, x1 + ox + ex, y1, z1 + oz + ez, solid);
        };
        if (isDoor) {
          const d0 = door.x - door.w / 2, d1 = door.x + door.w / 2;
          seg(s0, d0, y, y + fh, 'wall');
          seg(d1, s1, y, y + fh, 'wall');
          seg(d0, d1, y + 2.5, y + fh, 'wall');
          continue;
        }
        const wy0 = y + (kind === 'warehouse' ? fh * 0.62 : sill), wy1 = y + (kind === 'warehouse' ? fh * 0.9 : Math.min(fh - 0.25, lintel + (kind === 'mall' ? 1.4 : 0)));
        seg(s0, w0, y, y + fh, 'wall');
        seg(w1, s1, y, y + fh, 'wall');
        seg(w0, w1, y, wy0, 'wall');
        seg(w0, w1, wy1, y + fh, 'wall');
        seg(w0, w1, wy0, wy1, 'glass', true);
      }
    }
  }

  // ------------------------------------------------ stairs + elevator shaft
  const stairs = [];
  if (hasCore) {
    for (let f = 0; f < nF - 1; f++) {
      const y0 = f * fh;
      const up = f % 2 === 0;
      const steps = Math.round(fh / 0.18);
      for (let s = 0; s < steps; s++) {
        const k0 = s / steps, k1 = (s + 1) / steps;
        const sx0 = up ? coreX0 + k0 * stairLen : coreX1 - k1 * stairLen;
        const sx1 = up ? coreX0 + k1 * stairLen : coreX1 - k0 * stairLen;
        B.box('wood', sx0, y0 + k0 * fh - 0.15, coreZ0, sx1, y0 + k1 * fh, coreZ1, false);
      }
      stairs.push({ x0: coreX0, x1: coreX1, z0: coreZ0, z1: coreZ1, y0, y1: y0 + fh, up });
    }
    // railing
    for (let f = 0; f < nF; f++) B.box('metal', coreX0, f * fh + 0.9, coreZ0 - 0.06, coreX1, f * fh + 0.95, coreZ0 - 0.02, false);
    // elevator shaft walls (front open)
    for (let f = 0; f < nF; f++) {
      const y = f * fh;
      B.box('metal', elev.x0 - 0.1, y, elev.z0, elev.x0, y + fh, elev.z1);
      B.box('metal', elev.x1, y, elev.z0, elev.x1 + 0.1, y + fh, elev.z1);
      B.box('metal', elev.x0, y + 2.3, elev.z0 - 0.05, elev.x1, y + fh, elev.z0);
      B.box('light', elev.x1 + 0.15, y + 1.3, elev.z0 - 0.06, elev.x1 + 0.3, y + 1.45, elev.z0 - 0.04, false);
    }
  }

  // ------------------------------------------------ partitions & furniture
  const corridorZ0 = kind === 'apartment' || kind === 'office' ? D * 0.42 : 0, corridorZ1 = kind === 'apartment' || kind === 'office' ? D * 0.58 : 0;
  for (let f = 0; f < nF; f++) {
    const y = f * fh;
    const ground = f === 0;
    const fill = (x0, z0, x1, z1, roomKind) => furnishRoom(B, rng, kind, roomKind, x0, y, z0, x1, z1, fh, ground);
    if (kind === 'apartment' || (kind === 'office' && D > 14)) {
      // rooms on both sides of a central corridor
      const roomW = kind === 'office' ? 7 : 4.2;
      for (const side of [0, 1]) {
        const z0 = side === 0 ? t : corridorZ1, z1 = side === 0 ? corridorZ0 : D - t;
        let x = t;
        while (x < W - t - 2) {
          const x1 = Math.min(W - t, x + roomW);
          const inCore = hasCore && side === 1 && x1 > coreX0 - 0.5 && x < elev.x1 + 0.5;
          if (!inCore) {
            // partition with door gap to the corridor
            B.box('wall', x1 - 0.06, y, z0, x1 + 0.06, y + fh - slab, z1);
            const zc = side === 0 ? z1 : z0;
            const gap0 = x + roomW * 0.45, gap1 = gap0 + 1.0;
            const zz0 = side === 0 ? zc - 0.06 : zc, zz1 = side === 0 ? zc : zc + 0.06;
            B.box('wall', x, y, zz0, gap0, y + fh - slab, zz1);
            B.box('wall', gap1, y, zz0, x1, y + fh - slab, zz1);
            B.box('wall', gap0, y + 2.1, zz0, gap1, y + fh - slab, zz1, false);
            if (!(ground && side === 0 && Math.abs((x + x1) / 2 - door.x) < roomW)) fill(x + 0.15, z0 + 0.1, x1 - 0.15, z1 - 0.15, kind === 'office' ? 'office' : ['bed', 'living', 'kitchen'][Math.floor(rng.next() * 3)]);
          }
          x = x1;
        }
      }
      // keep the entrance hall clear: lobby furniture
      if (ground) furnishRoom(B, rng, kind, 'lobby', door.x - 3, y, t + 0.2, door.x + 3, corridorZ0, fh, true);
    } else if (kind === 'office') {
      fill(t, t, W - t, hasCore ? coreZ0 - 0.5 : D - t, 'office');
    } else if (kind === 'mall') {
      if (ground) {
        // shops along the walls, open atrium in the middle
        const shopD = Math.min(9, D * 0.25);
        for (let x = t; x < W - 8; x += 10) {
          const x1 = Math.min(W - t, x + 10);
          B.box('wall', x1 - 0.06, y, D - t - shopD, x1 + 0.06, y + fh - slab, D - t);
          fill(x + 0.2, D - t - shopD + 0.2, x1 - 0.2, D - t - 0.2, 'shop');
        }
        fill(W * 0.3, D * 0.35, W * 0.7, D * 0.55, 'atrium');
      } else fill(t + 1, t + 1, W - t - 1, hasCore ? coreZ0 - 1 : D - t - 1, 'shopfloor');
    } else if (kind === 'museum') {
      fill(t + 1, t + 1, W - t - 1, hasCore ? coreZ0 - 0.6 : D - t - 1, 'museum');
    } else if (kind === 'station') {
      fill(t + 1, t + 1, W - t - 1, D - t - 1, ground ? 'hall' : 'office');
    } else if (kind === 'warehouse') {
      fill(t + 1, t + 1, W - t - 1, D - t - 1, 'warehouse');
    } else {
      // house: two or three rooms
      const mid = W * 0.55;
      B.box('wall', mid - 0.06, y, t, mid + 0.06, y + fh - slab, D * 0.45);
      B.box('wall', mid - 0.06, y, D * 0.45 + 1, mid + 0.06, y + fh - slab, D - t);
      fill(t + 0.1, t + 0.1, mid - 0.2, D - t - 0.1, ground ? 'living' : 'bed');
      fill(mid + 0.2, t + 0.1, W - t - 0.1, D - t - 0.1, ground ? 'kitchen' : 'bed');
    }
  }
  const group = B.build(mats);
  // elevator cabin
  let cabin = null;
  if (hasCore) {
    cabin = new THREE.Group();
    const cm = new THREE.Mesh(new THREE.BoxGeometry(elev.x1 - elev.x0 - 0.1, 0.12, elev.z1 - elev.z0 - 0.1), mats.metal);
    cm.position.set((elev.x0 + elev.x1) / 2, 0.06, (elev.z0 + elev.z1) / 2);
    const back = new THREE.Mesh(new THREE.BoxGeometry(elev.x1 - elev.x0 - 0.1, 2.3, 0.06), M('imirror', { color: 0xc9d2d8, metalness: 1, roughness: 0.08 }));
    back.position.set((elev.x0 + elev.x1) / 2, 1.2, elev.z1 - 0.12);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.05, 0.8), mats.light);
    lamp.position.set((elev.x0 + elev.x1) / 2, 2.3, (elev.z0 + elev.z1) / 2);
    cabin.add(cm, back, lamp);
    group.add(cabin);
  }
  // transform into the building's local frame (origin at the min corner)
  const root = new THREE.Group();
  const ibase = Math.max(b.baseY, (b.maxGroundY ?? b.baseY) + 0.06);
  root.position.set(b.x, ibase, b.z);
  root.rotation.y = b.rot;
  group.position.set(-b.w / 2, 0, -b.d / 2);
  root.add(group);
  return {
    root, colliders: B.colliders, floors, fh, nF, stairs, elev: hasCore ? elev : null, cabin, door, ibase,
    W, D, kind, name: INTERIOR_NAMES[kind] || 'Здание',
  };
}

function lerp2(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }

function subtractRects(r, holes) {
  let rects = [r];
  for (const h of holes) {
    const out = [];
    for (const [x0, z0, x1, z1] of rects) {
      if (h[2] <= x0 || h[0] >= x1 || h[3] <= z0 || h[1] >= z1) { out.push([x0, z0, x1, z1]); continue; }
      if (h[1] > z0) out.push([x0, z0, x1, h[1]]);
      if (h[3] < z1) out.push([x0, h[3], x1, z1]);
      const zz0 = Math.max(z0, h[1]), zz1 = Math.min(z1, h[3]);
      if (h[0] > x0) out.push([x0, zz0, h[0], zz1]);
      if (h[2] < x1) out.push([h[2], zz0, x1, zz1]);
    }
    rects = out;
  }
  return rects;
}

function furnishRoom(B, rng, bkind, room, x0, y, z0, x1, z1, fh, ground) {
  const W = x1 - x0, D = z1 - z0;
  if (W < 1.5 || D < 1.5) return;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const rug = () => B.box(rng.chance(0.5) ? 'fabric' : 'fabric2', cx - W * 0.25, y, cz - D * 0.2, cx + W * 0.25, y + 0.02, cz + D * 0.2, false);
  const plant = (px, pz) => { B.box('dark', px - 0.2, y, pz - 0.2, px + 0.2, y + 0.4, pz + 0.2); B.box('plant', px - 0.35, y + 0.4, pz - 0.35, px + 0.35, y + 1.2, pz + 0.35, false); };
  switch (room) {
    case 'bed': {
      B.box('wood', x0 + 0.1, y, z0 + 0.1, x0 + 2.1, y + 0.45, z0 + 1.7);
      B.box('white', x0 + 0.15, y + 0.45, z0 + 0.15, x0 + 2.05, y + 0.6, z0 + 1.65, false);
      B.box('fabric', x0 + 0.7, y + 0.6, z0 + 0.15, x0 + 2.05, y + 0.66, z0 + 1.65, false);
      B.box('white', x0 + 0.15, y + 0.6, z0 + 0.3, x0 + 0.55, y + 0.75, z0 + 1.5, false);
      B.box('wood', x1 - 0.65, y, z0 + 0.1, x1 - 0.05, y + 2.1, z0 + 1.4);
      B.box('wood', x0 + 2.2, y, z0 + 0.1, x0 + 2.7, y + 0.5, z0 + 0.6);
      rug();
      break;
    }
    case 'living': {
      B.box('fabric', x0 + 0.2, y, z1 - 1.1, x0 + 2.6, y + 0.45, z1 - 0.2);
      B.box('fabric', x0 + 0.2, y + 0.45, z1 - 0.4, x0 + 2.6, y + 0.95, z1 - 0.2, false);
      B.box('wood', x0 + 0.7, y, z1 - 2.3, x0 + 2.0, y + 0.42, z1 - 1.6);
      B.box('wood', x0 + 0.3, y, z0 + 0.1, x0 + 2.4, y + 0.5, z0 + 0.5);
      B.box('dark', x0 + 0.6, y + 0.5, z0 + 0.2, x0 + 2.1, y + 1.35, z0 + 0.26, false);
      B.box('screen', x0 + 0.65, y + 0.55, z0 + 0.27, x0 + 2.05, y + 1.3, z0 + 0.28, false);
      B.box('wood', x1 - 0.5, y, z0 + 0.1, x1 - 0.1, y + 2.0, z0 + 1.8);
      rug();
      plant(x1 - 0.5, z1 - 0.5);
      break;
    }
    case 'kitchen': {
      B.box('white', x0 + 0.05, y, z0 + 0.05, x1 - 0.05, y + 0.9, z0 + 0.65);
      B.box('wood', x0 + 0.05, y + 0.9, z0 + 0.05, x1 - 0.05, y + 0.94, z0 + 0.65, false);
      B.box('white', x0 + 0.05, y + 1.5, z0 + 0.05, x1 - 0.05, y + 2.2, z0 + 0.4, false);
      B.box('metal', x1 - 0.75, y, z1 - 0.75, x1 - 0.1, y + 1.85, z1 - 0.1);
      B.box('wood', cx - 0.6, y + 0.72, cz - 0.4, cx + 0.6, y + 0.76, cz + 0.4);
      for (const [dx, dz] of [[-0.4, 0], [0.4, 0]]) B.box('wood', cx + dx - 0.04, y, cz + dz - 0.04, cx + dx + 0.04, y + 0.72, cz + dz + 0.04, false);
      for (const dx of [-0.8, 0.8]) B.box('wood', cx + dx - 0.2, y, cz - 0.2, cx + dx + 0.2, y + 0.45, cz + 0.2);
      break;
    }
    case 'office': {
      for (let x = x0 + 0.6; x < x1 - 1.4; x += 2.2)
        for (let z = z0 + 0.8; z < z1 - 1.2; z += 2.4) {
          B.box('white', x, y + 0.72, z, x + 1.6, y + 0.76, z + 0.8);
          B.box('metal', x + 0.05, y, z + 0.05, x + 0.1, y + 0.72, z + 0.75, false);
          B.box('metal', x + 1.5, y, z + 0.05, x + 1.55, y + 0.72, z + 0.75, false);
          B.box('dark', x + 0.55, y + 0.76, z + 0.1, x + 1.05, y + 1.1, z + 0.14, false);
          B.box('screen', x + 0.58, y + 0.8, z + 0.141, x + 1.02, y + 1.07, z + 0.15, false);
          B.box('dark', x + 0.55, y, z + 1.0, x + 1.05, y + 0.5, z + 1.45);
          B.box('dark', x + 0.55, y + 0.5, z + 1.38, x + 1.05, y + 1.05, z + 1.45, false);
        }
      plant(x1 - 0.5, z0 + 0.5);
      plant(x0 + 0.5, z1 - 0.5);
      break;
    }
    case 'lobby': {
      B.box('wood', cx - 1.2, y, z0 + 0.3, cx + 1.2, y + 1.05, z0 + 0.9);
      B.box('fabric', x0, y, z1 - 1.0, x0 + 2.0, y + 0.45, z1 - 0.3);
      plant(x1 - 0.4, z1 - 0.6);
      break;
    }
    case 'shop': {
      const goods = ['goods2', 'goods3', 'goods4', 'goods'];
      for (let x = x0 + 0.3; x < x1 - 0.8; x += 1.8) {
        B.box('metal', x, y, z1 - 0.6, x + 1.4, y + 2.0, z1 - 0.1);
        for (let k = 0; k < 4; k++) B.box(goods[(k + Math.floor(x)) % 4], x + 0.05, y + 0.25 + k * 0.45, z1 - 0.55, x + 1.35, y + 0.5 + k * 0.45, z1 - 0.15, false);
      }
      B.box('wood', x0 + 0.5, y, z0 + 0.4, x0 + 2.5, y + 1.0, z0 + 1.0);
      B.box('screen', x0 + 1.2, y + 1.0, z0 + 0.6, x0 + 1.6, y + 1.3, z0 + 0.65, false);
      for (let x = x0 + 1; x < x1 - 1; x += 2.4) {
        B.box('metal', x, y, cz - 0.5, x + 1.2, y + 1.3, cz + 0.5);
        B.box(goods[Math.floor(x) % 4], x + 0.05, y + 1.3, cz - 0.45, x + 1.15, y + 1.5, cz + 0.45, false);
      }
      break;
    }
    case 'atrium': {
      B.box('white', cx - 2, y, cz - 2, cx + 2, y + 0.5, cz + 2);
      B.box('plant', cx - 1.6, y + 0.5, cz - 1.6, cx + 1.6, y + 1.5, cz + 1.6, false);
      for (const [dx, dz] of [[-4, 0], [4, 0], [0, -4], [0, 4]]) B.box('wood', cx + dx - 0.9, y, cz + dz - 0.25, cx + dx + 0.9, y + 0.45, cz + dz + 0.25);
      break;
    }
    case 'shopfloor': {
      const goods = ['goods2', 'goods3', 'goods4', 'goods'];
      for (let x = x0 + 1; x < x1 - 2; x += 3.2)
        for (let z = z0 + 1; z < z1 - 2; z += 3.5) {
          B.box('metal', x, y, z, x + 2.2, y + 1.6, z + 0.8);
          for (let k = 0; k < 3; k++) B.box(goods[(k + Math.floor(x + z)) % 4], x + 0.05, y + 0.2 + k * 0.5, z + 0.05, x + 2.15, y + 0.45 + k * 0.5, z + 0.75, false);
        }
      break;
    }
    case 'museum': {
      // display cases & pedestals with artefacts, paintings on the walls
      for (let x = x0 + 2; x < x1 - 2; x += 4.5)
        for (let z = z0 + 2; z < z1 - 2; z += 4.5) {
          B.box('white', x - 0.4, y, z - 0.4, x + 0.4, y + 1.0, z + 0.4);
          if (rng.chance(0.5)) B.box('gold', x - 0.15, y + 1.0, z - 0.15, x + 0.15, y + 1.45, z + 0.15, false);
          else B.box('paint2', x - 0.2, y + 1.0, z - 0.2, x + 0.2, y + 1.6, z + 0.2, false);
          B.box('glass', x - 0.45, y + 1.0, z - 0.45, x + 0.45, y + 1.75, z + 0.45, false);
          B.box('rope', x - 1.1, y + 0.8, z - 1.1, x + 1.1, y + 0.84, z - 1.06, false);
        }
      for (let x = x0 + 1.5; x < x1 - 2; x += 3.5) {
        const pm = ['paint1', 'paint2', 'paint3'][Math.floor(x) % 3];
        B.box('gold', x, y + 1.3, z0 + 0.02, x + 1.6, y + 2.5, z0 + 0.06, false);
        B.box(pm, x + 0.1, y + 1.4, z0 + 0.06, x + 1.5, y + 2.4, z0 + 0.08, false);
      }
      break;
    }
    case 'hall': {
      for (let x = x0 + 3; x < x1 - 3; x += 3)
        for (let z = z0 + 5; z < z1 - 4; z += 3.5) {
          B.box('wood', x, y + 0.42, z, x + 2.2, y + 0.48, z + 0.5);
          B.box('metal', x + 0.1, y, z + 0.2, x + 0.18, y + 0.42, z + 0.3, false);
          B.box('metal', x + 2.0, y, z + 0.2, x + 2.08, y + 0.42, z + 0.3, false);
          B.box('wood', x, y + 0.48, z + 0.42, x + 2.2, y + 0.95, z + 0.5, false);
        }
      B.box('wood', x0 + 1, y, z1 - 1.2, x0 + 8, y + 1.1, z1 - 0.4);
      B.box('board', cx - 3, y + 3.2, z1 - 0.1, cx + 3, y + 4.6, z1 - 0.05, false);
      for (let x = x0 + 6; x < x1 - 4; x += 8) B.box('white', x - 0.4, y, cz - 0.4, x + 0.4, y + fh - 0.3, cz + 0.4);
      break;
    }
    case 'warehouse': {
      for (let x = x0 + 2; x < x1 - 4; x += 5)
        for (let z = z0 + 2; z < z1 - 3; z += 6) {
          for (const lv of [0, 1.6, 3.2]) {
            B.box('metal', x, y + lv, z, x + 3.6, y + lv + 0.1, z + 1.4);
            if (rng.chance(0.75)) B.box('wood', x + 0.2, y + lv + 0.1, z + 0.2, x + 1.6, y + lv + 1.1, z + 1.2);
            if (rng.chance(0.75)) B.box('goods4', x + 1.9, y + lv + 0.1, z + 0.2, x + 3.4, y + lv + 1.0, z + 1.2);
          }
          for (const [dx, dz] of [[0, 0], [3.5, 0], [0, 1.3], [3.5, 1.3]]) B.box('metal', x + dx, y, z + dz, x + dx + 0.1, y + 4.4, z + dz + 0.1, false);
        }
      break;
    }
    default:
      rug();
  }
}
