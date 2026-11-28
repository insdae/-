import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RNG } from '../core/utils.js';

// ---------------------------------------------------------------- materials
const cache = {};
export function paint(hex, opts = {}) {
  const key = 'p' + hex + (opts.matte ? 'm' : '');
  if (!cache[key]) {
    cache[key] = opts.matte
      ? new THREE.MeshStandardMaterial({ color: hex, roughness: 0.75, metalness: 0.2 })
      : new THREE.MeshPhysicalMaterial({ color: hex, roughness: 0.32, metalness: 0.55, clearcoat: 0.7, clearcoatRoughness: 0.12 });
  }
  return cache[key];
}
function mat(key, make) {
  if (!cache[key]) cache[key] = make();
  return cache[key];
}
const glass = () => mat('glass', () => new THREE.MeshPhysicalMaterial({ color: 0x0d141c, roughness: 0.05, metalness: 0.9, clearcoat: 1 }));
const tire = () => mat('tire', () => new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.92 }));
const rim = () => mat('rim', () => new THREE.MeshStandardMaterial({ color: 0xb9bdc2, roughness: 0.28, metalness: 0.95 }));
const dark = () => mat('dark', () => new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: 0.7, metalness: 0.2 }));
const steel = () => mat('steel', () => new THREE.MeshStandardMaterial({ color: 0x6d7378, roughness: 0.45, metalness: 0.85 }));
const chrome = () => mat('chrome', () => new THREE.MeshStandardMaterial({ color: 0xdfe3e8, roughness: 0.12, metalness: 1 }));
export const headMat = () => mat('head', () => new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2d6, emissiveIntensity: 1.5, roughness: 0.2 }));
export const tailMat = () => mat('tail', () => new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff1a0a, emissiveIntensity: 1.0, roughness: 0.3 }));
const blueLight = () => mat('blueL', () => new THREE.MeshStandardMaterial({ color: 0x0030ff, emissive: 0x2050ff, emissiveIntensity: 2.5 }));
const redLight = () => mat('redL', () => new THREE.MeshStandardMaterial({ color: 0xff0000, emissive: 0xff1010, emissiveIntensity: 2.5 }));
const cyanGlow = () => mat('cyan', () => new THREE.MeshStandardMaterial({ color: 0x00e5ff, emissive: 0x00d8ff, emissiveIntensity: 3 }));
const burnerMat = () => mat('burner', () => new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));

function camoTexture(cols) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = cols[0];
  ctx.fillRect(0, 0, 256, 256);
  const rng = new RNG(cols.length * 7);
  for (let i = 0; i < 46; i++) {
    ctx.fillStyle = cols[1 + (i % (cols.length - 1))];
    ctx.beginPath();
    const x = rng.range(0, 256), y = rng.range(0, 256);
    ctx.moveTo(x, y);
    for (let k = 0; k < 7; k++) ctx.lineTo(x + rng.range(-40, 40), y + rng.range(-28, 28));
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const camo = (k = 'olive') => mat('camo' + k, () => new THREE.MeshStandardMaterial({
  map: camoTexture(k === 'olive' ? ['#4c5530', '#3a4026', '#6b6a45', '#2b2d1e'] : ['#5d6a74', '#3e474e', '#7f8a90', '#2a3036']),
  roughness: 0.8, metalness: 0.25,
}));

function mesh(geo, m, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = true;
  o.receiveShadow = true;
  return o;
}

function wheel(r, w, x, y, z, rimMat = rim()) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const t = mesh(new THREE.CylinderGeometry(r, r, w, 18).rotateX(Math.PI / 2), tire());
  g.add(t);
  const rm = mesh(new THREE.CylinderGeometry(r * 0.62, r * 0.62, w + 0.02, 10).rotateX(Math.PI / 2), rimMat);
  g.add(rm);
  // spokes for visible rotation
  for (let i = 0; i < 3; i++) {
    const sp = mesh(new THREE.BoxGeometry(r * 1.1, r * 0.12, w + 0.04), dark());
    sp.rotation.z = (i / 3) * Math.PI;
    g.add(sp);
  }
  g.userData.r = r;
  return g;
}

function sideProfile(L, belt, nose, tail, frontAx, rearAx, wr) {
  const s = new THREE.Shape();
  s.moveTo(-L / 2, 0.35);
  s.lineTo(-L / 2, belt - 0.2);
  s.quadraticCurveTo(-L / 2 + 0.05, belt, -L / 2 + tail, belt);
  s.lineTo(L / 2 - nose, belt);
  s.quadraticCurveTo(L / 2 - 0.12, belt - 0.05, L / 2, belt - 0.28);
  s.lineTo(L / 2, 0.35);
  s.lineTo(frontAx + wr + 0.1, 0.3);
  s.absarc(frontAx, wr * 0.95, wr + 0.1, 0, Math.PI, false);
  s.lineTo(rearAx + wr + 0.1, 0.3);
  s.absarc(rearAx, wr * 0.95, wr + 0.1, 0, Math.PI, false);
  s.lineTo(-L / 2, 0.35);
  return s;
}

function cabinShape(r0, r1, f1, f0, belt, top) {
  const g = new THREE.Shape();
  g.moveTo(r0, belt);
  g.quadraticCurveTo(r1 - 0.1, top - 0.05, r1, top);
  g.lineTo(f1, top);
  g.quadraticCurveTo(f1 + 0.15, top - 0.03, f0, belt);
  g.lineTo(r0, belt);
  return g;
}

function extrude(shape, depth, bevel = 0.06, seg = 8) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: seg });
  g.translate(0, 0, -depth / 2);
  return g;
}

// ---------------------------------------------------------------- road cars
function buildCar(spec) {
  const { L, W, belt, top, color, nose, tail, cab, wr, kind } = spec;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const fa = L * 0.32, ra = -L * 0.3;
  const p = paint(color);
  body.add(mesh(extrude(sideProfile(L, belt, nose, tail, fa, ra, wr), W - 0.12, 0.07), p));
  const c = cabinShape(cab[0], cab[1], cab[2], cab[3], belt - 0.02, top);
  body.add(mesh(extrude(c, W - 0.3, 0.05), glass()));
  // roof panel & pillars painted
  const roofL = cab[2] - cab[1];
  body.add(mesh(new RoundedBoxGeometry(roofL + 0.2, 0.08, W - 0.32, 2, 0.03), p, (cab[1] + cab[2]) / 2, top + 0.02, 0));
  for (const z of [-1, 1]) {
    body.add(mesh(new THREE.BoxGeometry(0.08, top - belt, 0.06), p, (cab[1] + cab[2]) / 2 - roofL * 0.15, (top + belt) / 2, z * (W / 2 - 0.17)));
  }
  // lights, grille, bumpers, mirrors
  for (const z of [-1, 1]) {
    body.add(mesh(new THREE.BoxGeometry(0.08, 0.14, 0.42), headMat(), L / 2 + 0.03, belt - 0.32, z * (W / 2 - 0.35)));
    body.add(mesh(new THREE.BoxGeometry(0.08, 0.14, 0.38), tailMat(), -L / 2 - 0.03, belt - 0.25, z * (W / 2 - 0.33)));
    body.add(mesh(new THREE.BoxGeometry(0.18, 0.1, 0.22), p, cab[3] - 0.2, belt + 0.12, z * (W / 2 + 0.05)));
  }
  body.add(mesh(new THREE.BoxGeometry(0.1, 0.22, W * 0.5), dark(), L / 2 + 0.02, belt - 0.55, 0));
  body.add(mesh(new RoundedBoxGeometry(0.25, 0.22, W - 0.05, 2, 0.06), dark(), L / 2 - 0.02, 0.45, 0));
  body.add(mesh(new RoundedBoxGeometry(0.25, 0.22, W - 0.05, 2, 0.06), dark(), -L / 2 + 0.02, 0.45, 0));
  const wheels = [];
  for (const x of [fa, ra])
    for (const z of [-1, 1]) {
      const w = wheel(wr, 0.26, x, wr, z * (W / 2 - 0.16));
      w.userData.steer = x > 0;
      root.add(w);
      wheels.push(w);
    }
  const parts = { body, wheels };
  if (kind === 'sport') {
    body.add(mesh(new THREE.BoxGeometry(0.4, 0.05, W - 0.2), dark(), -L / 2 + 0.25, belt + 0.28, 0));
    for (const z of [-1, 1]) body.add(mesh(new THREE.BoxGeometry(0.08, 0.28, 0.06), dark(), -L / 2 + 0.3, belt + 0.12, z * 0.6));
  }
  if (kind === 'police') {
    const bar = new THREE.Group();
    bar.position.set((cab[1] + cab[2]) / 2, top + 0.12, 0);
    bar.add(mesh(new THREE.BoxGeometry(0.3, 0.1, 1.3), dark()));
    const bl = mesh(new THREE.BoxGeometry(0.28, 0.12, 0.5), blueLight(), 0, 0.08, 0.35);
    const rl = mesh(new THREE.BoxGeometry(0.28, 0.12, 0.5), redLight(), 0, 0.08, -0.35);
    bar.add(bl, rl);
    body.add(bar);
    parts.sirenB = bl;
    parts.sirenR = rl;
    // livery stripe
    for (const z of [-1, 1]) body.add(mesh(new THREE.BoxGeometry(L * 0.8, 0.22, 0.02), paint(0x1d4fd8), -0.1, belt - 0.35, z * (W / 2 - 0.04)));
  }
  if (kind === 'suv') {
    body.add(mesh(new THREE.BoxGeometry(cab[2] - cab[1], 0.06, 0.06), steel(), (cab[1] + cab[2]) / 2, top + 0.1, 0.5));
    body.add(mesh(new THREE.BoxGeometry(cab[2] - cab[1], 0.06, 0.06), steel(), (cab[1] + cab[2]) / 2, top + 0.1, -0.5));
  }
  return { root, parts, dims: { L, W, H: top + 0.1 }, wheelBase: fa - ra };
}

// ---------------------------------------------------------------- big road vehicles
function buildBus(trolley) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const L = 12, W = 2.55, H = 3.1;
  const col = trolley ? 0x1f6fd1 : 0xf2c230;
  const p = paint(col);
  body.add(mesh(new RoundedBoxGeometry(L, H - 0.4, W, 3, 0.22), p, 0, 0.4 + (H - 0.4) / 2, 0));
  body.add(mesh(new THREE.BoxGeometry(L - 1.4, 1.15, W + 0.02), glass(), -0.3, 2.05, 0));
  body.add(mesh(new THREE.BoxGeometry(0.06, 1.4, W - 0.25), glass(), L / 2 + 0.01, 1.95, 0));
  body.add(mesh(new THREE.BoxGeometry(0.05, 0.3, 1.3), mat('sign', () => new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffa000, emissiveIntensity: 1.6 })), L / 2 + 0.04, 2.85, 0));
  body.add(mesh(new THREE.BoxGeometry(L * 0.98, 0.25, W + 0.03), paint(0xf2f2f2), 0, 1.3, 0));
  // doors
  for (const x of [L / 2 - 1.2, 0.2, -L / 2 + 2]) body.add(mesh(new THREE.BoxGeometry(1.2, 2.2, 0.03), glass(), x, 1.5, -W / 2 - 0.01));
  for (const z of [-1, 1]) {
    body.add(mesh(new THREE.BoxGeometry(0.06, 0.18, 0.4), headMat(), L / 2 + 0.02, 0.75, z * 0.9));
    body.add(mesh(new THREE.BoxGeometry(0.06, 0.25, 0.3), tailMat(), -L / 2 - 0.02, 0.9, z * 0.95));
  }
  const wheels = [];
  for (const x of [L / 2 - 2.4, -L / 2 + 2.8])
    for (const z of [-1, 1]) {
      const w = wheel(0.5, 0.35, x, 0.5, z * (W / 2 - 0.15));
      w.userData.steer = x > 0;
      root.add(w);
      wheels.push(w);
    }
  if (trolley) {
    body.add(mesh(new THREE.BoxGeometry(3, 0.3, 1.6), dark(), -1, H + 0.15, 0));
    for (const z of [-0.35, 0.35]) {
      const pole = mesh(new THREE.CylinderGeometry(0.04, 0.05, 6.2, 6), dark(), -3.5, H + 1.1, z);
      pole.rotation.z = 1.25;
      body.add(pole);
    }
  } else body.add(mesh(new THREE.BoxGeometry(2.2, 0.35, 1.8), paint(0xdddddd), -L / 2 + 1.6, H + 0.15, 0));
  return { root, parts: { body, wheels }, dims: { L, W, H }, wheelBase: 7 };
}

function buildTruck(kind) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const L = 9, W = 2.5;
  const cabCol = kind === 'fire' ? 0xd01515 : 0x2a5d9c;
  const p = paint(cabCol);
  // chassis
  body.add(mesh(new THREE.BoxGeometry(L - 0.6, 0.35, 1.2), dark(), 0, 0.95, 0));
  // cab
  body.add(mesh(new RoundedBoxGeometry(2.3, 2.3, W, 3, 0.18), p, L / 2 - 1.3, 2.25, 0));
  body.add(mesh(new THREE.BoxGeometry(0.05, 0.9, W - 0.35), glass(), L / 2 - 0.13, 2.7, 0));
  for (const z of [-1, 1]) body.add(mesh(new THREE.BoxGeometry(1.0, 0.8, 0.04), glass(), L / 2 - 1.2, 2.7, z * (W / 2 + 0.005)));
  body.add(mesh(new THREE.BoxGeometry(0.08, 0.5, W - 0.4), chrome(), L / 2 - 0.13, 1.5, 0));
  for (const z of [-1, 1]) body.add(mesh(new THREE.BoxGeometry(0.06, 0.2, 0.35), headMat(), L / 2 - 0.12, 1.35, z * 0.9));
  const parts = { body };
  if (kind === 'fire') {
    body.add(mesh(new RoundedBoxGeometry(5.8, 2.4, W, 2, 0.12), p, -1.5, 2.35, 0));
    for (let i = 0; i < 4; i++) for (const z of [-1, 1]) body.add(mesh(new THREE.BoxGeometry(1.2, 1.7, 0.03), steel(), -3.6 + i * 1.4, 2.2, z * (W / 2 + 0.01)));
    // ladder
    const ladder = new THREE.Group();
    ladder.position.set(-1.2, 3.7, 0);
    for (const z of [-0.45, 0.45]) ladder.add(mesh(new THREE.BoxGeometry(6.4, 0.12, 0.08), steel(), 0, 0, z));
    for (let i = 0; i < 14; i++) ladder.add(mesh(new THREE.BoxGeometry(0.06, 0.06, 0.9), steel(), -3 + i * 0.46, 0, 0));
    body.add(ladder);
    const bar = new THREE.Group();
    bar.position.set(L / 2 - 1.3, 3.5, 0);
    const bl = mesh(new THREE.BoxGeometry(0.3, 0.15, 0.6), blueLight(), 0, 0, 0.5);
    const rl = mesh(new THREE.BoxGeometry(0.3, 0.15, 0.6), redLight(), 0, 0, -0.5);
    bar.add(bl, rl);
    body.add(bar);
    parts.sirenB = bl; parts.sirenR = rl;
    // water cannon
    const turret = new THREE.Group();
    turret.position.set(L / 2 - 2.8, 3.75, 0);
    turret.add(mesh(new THREE.CylinderGeometry(0.3, 0.35, 0.3, 10), steel()));
    const nozzle = mesh(new THREE.CylinderGeometry(0.08, 0.12, 1.2, 8), chrome(), 0.6, 0.15, 0);
    nozzle.rotation.z = -Math.PI / 2;
    turret.add(nozzle);
    body.add(turret);
    parts.turret = turret;
    parts.muzzle = new THREE.Vector3(L / 2 - 1.6, 3.9, 0);
  } else {
    // dump bed
    const bed = new THREE.Group();
    bed.position.set(-1.4, 1.2, 0);
    const bp = paint(0xe08a1e, { matte: true });
    bed.add(mesh(new THREE.BoxGeometry(5.6, 0.2, W), bp, 0, 0.1, 0));
    for (const z of [-1, 1]) bed.add(mesh(new THREE.BoxGeometry(5.6, 1.5, 0.12), bp, 0, 0.85, z * (W / 2 - 0.06)));
    bed.add(mesh(new THREE.BoxGeometry(0.12, 1.5, W), bp, -2.8, 0.85, 0));
    bed.add(mesh(new THREE.BoxGeometry(0.12, 1.9, W), bp, 2.8, 1.05, 0));
    body.add(bed);
    parts.bed = bed;
  }
  const wheels = [];
  for (const x of [L / 2 - 1.4, -1.4, -3.0])
    for (const z of [-1, 1]) {
      const w = wheel(0.58, 0.45, x, 0.58, z * (W / 2 - 0.2));
      w.userData.steer = x > 0;
      root.add(w);
      wheels.push(w);
    }
  parts.wheels = wheels;
  return { root, parts, dims: { L, W, H: 3.5 }, wheelBase: 5.5 };
}

function buildBulldozer() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const y = paint(0xf0b411, { matte: true });
  body.add(mesh(new RoundedBoxGeometry(4.2, 1.4, 2.4, 2, 0.15), y, -0.3, 1.6, 0));
  body.add(mesh(new RoundedBoxGeometry(1.8, 1.6, 1.8, 2, 0.1), y, -1.1, 3.0, 0));
  for (const [x, z, w, d] of [[-1.1, 0.91, 1.6, 0.02], [-1.1, -0.91, 1.6, 0.02], [-0.19, 0, 0.02, 1.6], [-2.01, 0, 0.02, 1.6]])
    body.add(mesh(new THREE.BoxGeometry(w || 0.02, 1.0, d || 0.02), glass(), x, 3.15, z));
  body.add(mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.2, 8), dark(), 0.6, 2.7, 0.6));
  const tracks = [];
  for (const z of [-1.35, 1.35]) {
    const ts = new THREE.Shape();
    ts.moveTo(-2.2, 0.1); ts.lineTo(2.2, 0.1);
    ts.absarc(2.2, 0.55, 0.45, -Math.PI / 2, Math.PI / 2, false);
    ts.lineTo(-2.2, 1.0);
    ts.absarc(-2.2, 0.55, 0.45, Math.PI / 2, Math.PI * 1.5, false);
    const t = mesh(extrude(ts, 0.7, 0.02), dark(), 0, 0, z);
    body.add(t);
    tracks.push(t);
  }
  // blade
  const bs = new THREE.Shape();
  bs.moveTo(0, 0); bs.lineTo(0.15, 0); bs.quadraticCurveTo(-0.45, 0.9, 0.15, 1.8); bs.lineTo(0, 1.8); bs.quadraticCurveTo(-0.6, 0.9, 0, 0);
  const blade = mesh(extrude(bs, 3.6, 0.02), steel(), 3.0, 0.15, 0);
  body.add(blade);
  for (const z of [-0.9, 0.9]) {
    const arm = mesh(new THREE.BoxGeometry(1.6, 0.18, 0.18), y, 2.2, 0.9, z);
    arm.rotation.z = 0.2;
    body.add(arm);
  }
  return { root, parts: { body, wheels: [], blade }, dims: { L: 6.5, W: 3.6, H: 3.8 }, wheelBase: 4 };
}

function buildTank() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const cm = camo('olive');
  const hs = new THREE.Shape();
  hs.moveTo(-3.6, 0.7); hs.lineTo(3.2, 0.7); hs.lineTo(3.9, 1.3); hs.lineTo(3.2, 1.9); hs.lineTo(-3.5, 1.95); hs.lineTo(-3.8, 1.3); hs.lineTo(-3.6, 0.7);
  body.add(mesh(extrude(hs, 3.4, 0.05), cm));
  const wheels = [];
  for (const z of [-1.55, 1.55]) {
    const ts = new THREE.Shape();
    ts.moveTo(-3.3, 0.05); ts.lineTo(3.1, 0.05);
    ts.absarc(3.1, 0.5, 0.45, -Math.PI / 2, Math.PI / 2, false);
    ts.lineTo(-3.3, 0.95);
    ts.absarc(-3.3, 0.5, 0.45, Math.PI / 2, Math.PI * 1.5, false);
    body.add(mesh(extrude(ts, 0.62, 0.03), dark(), 0, 0, z));
    for (let i = 0; i < 6; i++) {
      const w = wheel(0.38, 0.3, -2.7 + i * 1.08, 0.45, z * 1.2, steel());
      root.add(w);
      wheels.push(w);
    }
    body.add(mesh(new THREE.BoxGeometry(7.2, 0.08, 0.7), cm, -0.2, 1.05, z * 1.15));
  }
  const turret = new THREE.Group();
  turret.position.set(-0.4, 1.95, 0);
  const tshape = new THREE.Shape();
  tshape.moveTo(-1.9, -1.2); tshape.lineTo(1.0, -1.35); tshape.lineTo(2.0, -0.6); tshape.lineTo(2.0, 0.6); tshape.lineTo(1.0, 1.35); tshape.lineTo(-1.9, 1.2); tshape.lineTo(-2.2, 0); tshape.lineTo(-1.9, -1.2);
  const tg = new THREE.ExtrudeGeometry(tshape, { depth: 0.85, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 2 });
  tg.rotateX(-Math.PI / 2);
  turret.add(mesh(tg, cm));
  turret.add(mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.25, 12), cm, -0.6, 1.05, 0.5));
  turret.add(mesh(new THREE.BoxGeometry(0.5, 0.3, 0.3), dark(), -0.9, 1.1, -0.6));
  const barrel = new THREE.Group();
  barrel.position.set(1.9, 0.45, 0);
  const b = mesh(new THREE.CylinderGeometry(0.11, 0.15, 5.2, 12), cm, 2.6, 0, 0);
  b.rotation.z = -Math.PI / 2;
  barrel.add(b);
  const muzzle = mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.55, 12), dark(), 5.0, 0, 0);
  muzzle.rotation.z = -Math.PI / 2;
  barrel.add(muzzle);
  turret.add(barrel);
  body.add(turret);
  return { root, parts: { body, wheels, turret, barrel, muzzleLen: 5.4 }, dims: { L: 7.8, W: 3.6, H: 3 }, wheelBase: 5, tracked: true };
}

function buildAPC() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const cm = camo('olive');
  const hs = new THREE.Shape();
  hs.moveTo(-3.6, 0.8); hs.lineTo(2.6, 0.8); hs.lineTo(3.8, 1.5); hs.lineTo(2.6, 2.3); hs.lineTo(-3.3, 2.3); hs.lineTo(-3.8, 1.6); hs.lineTo(-3.6, 0.8);
  body.add(mesh(extrude(hs, 2.9, 0.06), cm));
  const wheels = [];
  for (const x of [2.4, 1.0, -1.0, -2.4])
    for (const z of [-1, 1]) {
      const w = wheel(0.55, 0.4, x, 0.55, z * 1.45);
      w.userData.steer = x > 0;
      root.add(w);
      wheels.push(w);
    }
  const turret = new THREE.Group();
  turret.position.set(0.3, 2.3, 0);
  turret.add(mesh(new THREE.CylinderGeometry(0.75, 0.9, 0.55, 8), cm, 0, 0.27, 0));
  const barrel = new THREE.Group();
  barrel.position.set(0.6, 0.35, 0);
  const b = mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.4, 8), dark(), 1.2, 0, 0);
  b.rotation.z = -Math.PI / 2;
  barrel.add(b);
  turret.add(barrel);
  body.add(turret);
  for (const z of [-1, 1]) body.add(mesh(new THREE.BoxGeometry(0.04, 0.35, 0.5), glass(), 3.2, 1.9, z * 0.6));
  return { root, parts: { body, wheels, turret, barrel, muzzleLen: 2.4 }, dims: { L: 7.6, W: 3.0, H: 3.1 }, wheelBase: 4.8 };
}

function buildHover() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const p = paint(0x2b3440);
  const s = new THREE.Shape();
  s.moveTo(-3.4, 0.6); s.lineTo(2.4, 0.5); s.quadraticCurveTo(3.8, 0.7, 3.6, 1.1); s.lineTo(1.2, 1.7); s.lineTo(-2.8, 1.8); s.lineTo(-3.6, 1.2); s.lineTo(-3.4, 0.6);
  body.add(mesh(extrude(s, 3.2, 0.12), p));
  body.add(mesh(new THREE.SphereGeometry(1.0, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), glass(), 0.6, 1.6, 0).rotateZ(-0.15));
  for (const z of [-1, 1]) {
    body.add(mesh(new THREE.BoxGeometry(6.4, 0.12, 0.1), cyanGlow(), -0.4, 0.62, z * 1.62));
    const pod = mesh(new THREE.CylinderGeometry(0.45, 0.5, 1.6, 14), p, -2.4, 1.2, z * 1.9);
    pod.rotation.z = Math.PI / 2;
    body.add(pod);
    body.add(mesh(new THREE.CircleGeometry(0.38, 14).rotateY(-Math.PI / 2), cyanGlow(), -3.21, 1.2, z * 1.9));
  }
  const under = mesh(new THREE.BoxGeometry(5.5, 0.05, 2.6), cyanGlow(), -0.2, 0.42, 0);
  body.add(under);
  const turret = new THREE.Group();
  turret.position.set(-0.6, 1.8, 0);
  turret.add(mesh(new THREE.CylinderGeometry(0.6, 0.75, 0.4, 10), p));
  const barrel = new THREE.Group();
  barrel.position.set(0.4, 0.2, 0);
  const b = mesh(new THREE.CylinderGeometry(0.12, 0.2, 2.6, 10), p, 1.3, 0, 0);
  b.rotation.z = -Math.PI / 2;
  barrel.add(b);
  barrel.add(mesh(new THREE.TorusGeometry(0.2, 0.05, 6, 14).rotateY(Math.PI / 2), cyanGlow(), 2.5, 0, 0));
  turret.add(barrel);
  body.add(turret);
  return { root, parts: { body, wheels: [], turret, barrel, muzzleLen: 2.7, glow: under }, dims: { L: 7.2, W: 3.4, H: 2.4 }, wheelBase: 4 };
}

function buildBuggy() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const p = paint(0x8a3cff);
  body.add(mesh(new RoundedBoxGeometry(3.4, 0.5, 1.6, 2, 0.15), p, 0, 0.9, 0));
  // roll cage
  for (const [x0, x1] of [[-1.2, -0.6], [0.6, 0.0]]) for (const z of [-0.7, 0.7]) {
    const t = mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.3, 6), dark(), (x0 + x1) / 2, 1.65, z);
    t.rotation.z = Math.atan2(x1 - x0, 1.2);
    body.add(t);
  }
  body.add(mesh(new THREE.BoxGeometry(1.4, 0.06, 1.5), dark(), -0.3, 2.3, 0));
  const core = mesh(new THREE.SphereGeometry(0.42, 16, 12), cyanGlow(), -1.3, 1.45, 0);
  body.add(core);
  const wheels = [];
  for (const x of [1.3, -1.3]) for (const z of [-1, 1]) {
    const w = wheel(0.55, 0.45, x, 0.55, z * 1.05);
    w.userData.steer = x > 0;
    root.add(w);
    wheels.push(w);
  }
  return { root, parts: { body, wheels, core }, dims: { L: 3.6, W: 2.4, H: 2.4 }, wheelBase: 2.6 };
}

// ---------------------------------------------------------------- aircraft
function lathe(points, seg = 24) {
  const g = new THREE.LatheGeometry(points.map(([r, x]) => new THREE.Vector2(Math.max(0.001, r), x)), seg);
  g.rotateZ(-Math.PI / 2); // lathe axis Y -> X
  return g;
}

function wing(rootChord, tipChord, span, sweep, thick) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(-rootChord, 0);
  s.lineTo(-sweep - tipChord, span);
  s.lineTo(-sweep, span);
  s.lineTo(0, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelSize: thick * 0.4, bevelThickness: thick * 0.4, bevelSegments: 1 });
  g.rotateX(Math.PI / 2); // shape y -> -z after rotation; extrude z -> y
  return g;
}

function buildAirliner() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const white = paint(0xf3f4f6);
  const blue = paint(0x1f4fbf);
  const yellow = paint(0xffd12b);
  body.add(mesh(lathe([[0, 19], [0.9, 18.3], [1.6, 16.6], [2.0, 14], [2.05, 0], [2.0, -12], [1.4, -16.5], [0.5, -19.5], [0, -20]]), white));
  body.add(mesh(new THREE.BoxGeometry(30, 0.32, 4.12), glass(), -1, 0.75, 0));
  body.add(mesh(new THREE.BoxGeometry(1.1, 0.5, 1.8), glass(), 17.4, 0.85, 0));
  body.add(mesh(new THREE.BoxGeometry(36, 0.35, 4.1), blue, -1, -0.15, 0));
  body.add(mesh(new THREE.BoxGeometry(36, 0.18, 4.11), yellow, -1, -0.45, 0));
  for (const s of [-1, 1]) {
    const w = mesh(wing(7, 2.2, 16.5, 7.5, 0.35), white, 3, -0.8, 0);
    if (s > 0) w.scale.z = -1;
    w.rotation.x += s * -0.06;
    body.add(w);
    const eng = mesh(lathe([[0, 2.4], [1.05, 2.1], [1.15, 0], [0.9, -2], [0.5, -2.6]], 16), steel(), 2.2, -1.9, s * 6.2);
    body.add(eng);
    body.add(mesh(new THREE.CircleGeometry(0.95, 16).rotateY(Math.PI / 2), dark(), 4.62, -1.9, s * 6.2));
    const hs = mesh(wing(3.2, 1.2, 6, 3, 0.18), white, -15, 0.8, 0);
    if (s > 0) hs.scale.z = -1;
    body.add(hs);
  }
  const fin = new THREE.Shape();
  fin.moveTo(0, 0); fin.lineTo(-6, 0); fin.lineTo(-8.2, 7); fin.lineTo(-6.0, 7); fin.lineTo(0, 0);
  body.add(mesh(extrude(fin, 0.35, 0.08), blue, -12.5, 1.6, 0));
  const lights = [mesh(new THREE.SphereGeometry(0.25, 8, 6), redLight(), 0, 0, 0), mesh(new THREE.SphereGeometry(0.25, 8, 6), mat('greenL', () => new THREE.MeshStandardMaterial({ color: 0x00ff40, emissive: 0x00ff40, emissiveIntensity: 2.5 })), 0, 0, 0)];
  lights[0].position.set(-4.5, -0.8, -16.4);
  lights[1].position.set(-4.5, -0.8, 16.4);
  body.add(...lights);
  for (const x of [15, -1]) for (const z of (x > 0 ? [0] : [-2.2, 2.2])) {
    const g = new THREE.Group();
    g.position.set(x, -2.1, z);
    g.add(mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.4, 6), steel(), 0, 0.6, 0));
    g.add(wheel(0.5, 0.35, 0, 0, 0));
    body.add(g);
  }
  return { root, parts: { body, wheels: [], burners: [] }, dims: { L: 40, W: 34, H: 10 }, gearHeight: 2.6 };
}

function buildFighter() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const grey = paint(0x8792a0, { matte: true });
  body.add(mesh(lathe([[0, 8.8], [0.35, 7.8], [0.85, 5.5], [1.1, 2.5], [1.15, -2], [1.0, -6], [0.75, -7.5], [0.7, -7.8]], 20), grey));
  const can = mesh(new THREE.SphereGeometry(0.75, 16, 10), mat('canopy', () => new THREE.MeshPhysicalMaterial({ color: 0x6b5a2a, metalness: 0.95, roughness: 0.05, transparent: true, opacity: 0.85 })), 4.2, 0.85, 0);
  can.scale.set(2.4, 0.8, 0.9);
  body.add(can);
  for (const s of [-1, 1]) {
    const w = mesh(wing(6.5, 1.2, 5.2, 4.6, 0.15), grey, 1.6, -0.15, 0);
    if (s > 0) w.scale.z = -1;
    body.add(w);
    const t = new THREE.Shape();
    t.moveTo(0, 0); t.lineTo(-2.4, 0); t.lineTo(-3.2, 2.6); t.lineTo(-2.2, 2.6); t.lineTo(0, 0);
    const tail = mesh(extrude(t, 0.12, 0.03), grey, -4.8, 0.5, s * 0.9);
    tail.rotation.x = s * 0.25;
    body.add(tail);
    const hs = mesh(wing(2.2, 0.8, 2.6, 1.6, 0.1), grey, -5.6, 0.0, 0);
    if (s > 0) hs.scale.z = -1;
    body.add(hs);
    // missiles under wings
    const ms = mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.6, 8), paint(0xeeeeee, { matte: true }), -0.2, -0.45, s * 3.2);
    ms.rotation.z = Math.PI / 2;
    body.add(ms);
    body.add(mesh(new THREE.BoxGeometry(2.2, 0.8, 0.7), grey, 1.5, -0.3, s * 1.2));
  }
  const burner = mesh(new THREE.ConeGeometry(0.62, 3.5, 14, 1, true).rotateZ(Math.PI / 2), burnerMat(), -9.6, 0, 0);
  body.add(burner);
  return { root, parts: { body, wheels: [], burners: [burner] }, dims: { L: 17, W: 11, H: 4.5 }, gearHeight: 1.6 };
}

function buildHeli() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const cm = camo('grey');
  const hull = mesh(lathe([[0, 3.8], [0.7, 3.4], [1.1, 2.2], [1.2, 0], [1.05, -1.8], [0.55, -3.2], [0.4, -4]], 18), cm, 0, 1.8, 0);
  hull.scale.z = 0.8;
  body.add(hull);
  const can = mesh(new THREE.SphereGeometry(0.9, 14, 10), glass(), 2.0, 2.4, 0);
  can.scale.set(1.7, 0.7, 0.75);
  body.add(can);
  const boom = mesh(new THREE.CylinderGeometry(0.22, 0.45, 6.5, 10), cm, -6.6, 2.3, 0);
  boom.rotation.z = Math.PI / 2 - 0.04;
  body.add(boom);
  const fin = new THREE.Shape();
  fin.moveTo(0, 0); fin.lineTo(-1.2, 0); fin.lineTo(-1.6, 2.0); fin.lineTo(-0.9, 2.0); fin.lineTo(0, 0);
  body.add(mesh(extrude(fin, 0.1, 0.03), cm, -9.0, 2.3, 0));
  body.add(mesh(new THREE.BoxGeometry(1.2, 0.08, 2.4), cm, -8.8, 2.4, 0));
  const mast = mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.8, 10), dark(), 0, 3.4, 0);
  body.add(mast);
  const rotor = new THREE.Group();
  rotor.position.set(0, 3.85, 0);
  for (let i = 0; i < 4; i++) {
    const bl = mesh(new THREE.BoxGeometry(7.2, 0.06, 0.4), dark(), 3.6, 0, 0);
    const piv = new THREE.Group();
    piv.rotation.y = (i / 4) * Math.PI * 2;
    piv.add(bl);
    rotor.add(piv);
  }
  body.add(rotor);
  const tail = new THREE.Group();
  tail.position.set(-9.6, 3.2, 0.2);
  for (let i = 0; i < 2; i++) {
    const bl = mesh(new THREE.BoxGeometry(0.15, 2.2, 0.03), dark());
    bl.rotation.z = i * Math.PI / 2;
    tail.add(bl);
  }
  body.add(tail);
  for (const s of [-1, 1]) {
    body.add(mesh(new THREE.BoxGeometry(1.2, 0.12, 2.4), cm, 0.2, 1.7, s * 1.8));
    const pod = mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.6, 10), dark(), 0.2, 1.35, s * 2.5);
    pod.rotation.z = Math.PI / 2;
    body.add(pod);
    const skid = mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.2, 6), dark(), 0.2, 0.1, s * 1.1);
    skid.rotation.z = Math.PI / 2;
    body.add(skid);
    for (const x of [1.3, -0.9]) body.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 6), dark(), x, 0.6, s * 1.0));
  }
  const gun = mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.4, 6), dark(), 3.6, 0.9, 0);
  gun.rotation.z = Math.PI / 2;
  body.add(gun);
  return { root, parts: { body, wheels: [], rotor, tailRotor: tail }, dims: { L: 15, W: 4, H: 4 }, gearHeight: 0.05 };
}

function buildCargo() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const g = paint(0x6a7480, { matte: true });
  body.add(mesh(lathe([[0, 15], [1.4, 14.4], [2.5, 12], [2.7, 4], [2.7, -6], [2.2, -12], [1.2, -15], [0.6, -16]]), g));
  body.add(mesh(new THREE.BoxGeometry(1.2, 0.6, 2.4), glass(), 13.6, 1.2, 0));
  const wingG = mesh(wing(5, 3, 20, 1.2, 0.5), g, 2.5, 2.4, 0);
  body.add(wingG);
  const wingG2 = mesh(wing(5, 3, 20, 1.2, 0.5), g, 2.5, 2.4, 0);
  wingG2.scale.z = -1;
  body.add(wingG2);
  const props = [];
  for (const z of [-11, -5.5, 5.5, 11]) {
    const eng = mesh(lathe([[0, 2.8], [0.7, 2.4], [0.85, 0], [0.6, -2]], 12), g, 0.4 + Math.abs(z) * 0.06, 2.0, z);
    body.add(eng);
    const pr = new THREE.Group();
    pr.position.set(3.4 + Math.abs(z) * 0.06, 2.0, z);
    for (let i = 0; i < 4; i++) {
      const bl = mesh(new THREE.BoxGeometry(0.08, 2.0, 0.35), dark(), 0, 1.0, 0);
      const piv = new THREE.Group();
      piv.rotation.x = (i / 4) * Math.PI * 2;
      piv.add(bl);
      pr.add(piv);
    }
    body.add(pr);
    props.push(pr);
  }
  const fin = new THREE.Shape();
  fin.moveTo(0, 0); fin.lineTo(-5, 0); fin.lineTo(-7, 7); fin.lineTo(-4.5, 7); fin.lineTo(0, 0);
  body.add(mesh(extrude(fin, 0.4, 0.1), g, -9.5, 2, 0));
  for (const s of [-1, 1]) {
    const hs = mesh(wing(3, 1.6, 6, 1.2, 0.2), g, -15.0, 8.8, 0);
    if (s > 0) hs.scale.z = -1;
    body.add(hs);
  }
  return { root, parts: { body, wheels: [], props }, dims: { L: 32, W: 40, H: 10 }, gearHeight: 2.8 };
}

function buildExperimental() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const p = paint(0x1b1e24);
  const s = new THREE.Shape();
  s.moveTo(6, 0); s.lineTo(-3, 9); s.lineTo(-4.5, 8.4); s.lineTo(-2.6, 3.2); s.lineTo(-4.2, 0); s.lineTo(-2.6, -3.2); s.lineTo(-4.5, -8.4); s.lineTo(-3, -9); s.lineTo(6, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.5, bevelEnabled: true, bevelSize: 0.35, bevelThickness: 0.35, bevelSegments: 2 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0, 0);
  body.add(mesh(g, p));
  const can = mesh(new THREE.SphereGeometry(0.8, 14, 10), mat('canopyG', () => new THREE.MeshPhysicalMaterial({ color: 0x3a2a60, metalness: 0.95, roughness: 0.05 })), 2.5, 0.8, 0);
  can.scale.set(2.2, 0.55, 0.8);
  body.add(can);
  const glows = [];
  for (const z of [-2, 2]) {
    const gl = mesh(new THREE.BoxGeometry(0.3, 0.25, 2.4), cyanGlow(), -3.9, 0.35, z * 0.85);
    body.add(gl);
    glows.push(gl);
  }
  for (const z of [-1, 1]) body.add(mesh(new THREE.BoxGeometry(7, 0.06, 0.08), cyanGlow(), 0.5, 0.92, z * 0.9));
  const burner = mesh(new THREE.ConeGeometry(0.9, 3, 12, 1, true).rotateZ(Math.PI / 2), mat('burnerC', () => new THREE.MeshBasicMaterial({ color: 0x40d8ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false })), -5.6, 0.35, 0);
  burner.scale.set(1, 0.35, 1.8);
  body.add(burner);
  return { root, parts: { body, wheels: [], burners: [burner], glows }, dims: { L: 11, W: 18, H: 2.5 }, gearHeight: 1.2 };
}

// ---------------------------------------------------------------- catalogue
export const VEHICLES = [
  { id: 'sport', name: 'Спорткар «Молния»', cat: 'ground', group: 'Легковые', mass: 1.3, maxSpeed: 78, accel: 16, grip: 9, steer: 0.55, hp: 100,
    build: () => buildCar({ kind: 'sport', L: 4.5, W: 1.95, belt: 0.92, top: 1.25, color: 0xd31b1b, nose: 1.3, tail: 0.3, cab: [-1.2, -0.75, 0.25, 0.85], wr: 0.36 }) },
  { id: 'sedan', name: 'Седан', cat: 'ground', group: 'Легковые', mass: 1.4, maxSpeed: 52, accel: 9, grip: 8, steer: 0.6, hp: 100,
    build: () => buildCar({ kind: 'sedan', L: 4.6, W: 1.82, belt: 1.0, top: 1.48, color: 0x1f3d73, nose: 1.0, tail: 0.5, cab: [-1.35, -0.95, 0.45, 1.0], wr: 0.34 }) },
  { id: 'suv', name: 'Внедорожник', cat: 'ground', group: 'Легковые', mass: 2.2, maxSpeed: 50, accel: 9, grip: 8.5, steer: 0.55, hp: 140,
    build: () => buildCar({ kind: 'suv', L: 4.9, W: 2.0, belt: 1.25, top: 1.95, color: 0x2a2d30, nose: 0.9, tail: 0.15, cab: [-2.2, -2.05, 0.6, 1.2], wr: 0.42 }) },
  { id: 'police', name: 'Полиция', cat: 'ground', group: 'Служебные', mass: 1.5, maxSpeed: 62, accel: 12, grip: 9, steer: 0.6, hp: 120, siren: true,
    build: () => buildCar({ kind: 'police', L: 4.7, W: 1.86, belt: 1.0, top: 1.5, color: 0xf2f4f7, nose: 1.0, tail: 0.5, cab: [-1.35, -0.95, 0.45, 1.0], wr: 0.35 }) },
  { id: 'fire', name: 'Пожарная машина', cat: 'ground', group: 'Служебные', mass: 9, maxSpeed: 32, accel: 5, grip: 7, steer: 0.45, hp: 300, siren: true, weapon: 'water', heavy: true,
    build: () => buildTruck('fire') },
  { id: 'bus', name: 'Автобус', cat: 'ground', group: 'Общественный', mass: 11, maxSpeed: 26, accel: 4, grip: 6, steer: 0.45, hp: 300, heavy: true,
    build: () => buildBus(false) },
  { id: 'trolley', name: 'Троллейбус', cat: 'ground', group: 'Общественный', mass: 11, maxSpeed: 22, accel: 4, grip: 6, steer: 0.45, hp: 300, heavy: true,
    build: () => buildBus(true) },
  { id: 'truck', name: 'Самосвал', cat: 'ground', group: 'Строительная', mass: 14, maxSpeed: 30, accel: 4.5, grip: 7, steer: 0.45, hp: 380, heavy: true, crush: 1.2,
    build: () => buildTruck('dump') },
  { id: 'dozer', name: 'Бульдозер', cat: 'ground', group: 'Строительная', mass: 20, maxSpeed: 12, accel: 3.5, grip: 12, steer: 0.8, hp: 600, heavy: true, crush: 2.2, tracked: true,
    build: () => buildBulldozer() },
  { id: 'tank', name: 'Танк «Молот»', cat: 'ground', group: 'Боевая техника', mass: 45, maxSpeed: 20, accel: 5, grip: 12, steer: 0.8, hp: 1500, heavy: true, crush: 3, tracked: true, weapon: 'shell',
    build: () => buildTank() },
  { id: 'apc', name: 'БТР «Щит»', cat: 'ground', group: 'Боевая техника', mass: 16, maxSpeed: 28, accel: 6, grip: 9, steer: 0.5, hp: 800, heavy: true, crush: 1.5, weapon: 'autocannon',
    build: () => buildAPC() },
  { id: 'hover', name: 'Ховер-танк «Плазма»', cat: 'ground', group: 'Экспериментальная', mass: 12, maxSpeed: 42, accel: 10, grip: 3, steer: 0.7, hp: 900, hover: true, heavy: true, crush: 1.8, weapon: 'plasma',
    build: () => buildHover() },
  { id: 'buggy', name: 'Багги «Импульс»', cat: 'ground', group: 'Экспериментальная', mass: 1.2, maxSpeed: 58, accel: 15, grip: 10, steer: 0.6, hp: 200, weapon: 'pulse',
    build: () => buildBuggy() },
  { id: 'airliner', name: 'Пассажирский лайнер', cat: 'plane', group: 'Авиация', mass: 160, minSpeed: 60, maxSpeed: 115, turn: 0.45, hp: 400, crashRadius: 32, crashPower: 9,
    build: () => buildAirliner() },
  { id: 'fighter', name: 'Истребитель «Сокол»', cat: 'plane', group: 'Авиация', mass: 15, minSpeed: 55, maxSpeed: 260, turn: 1.6, hp: 300, crashRadius: 14, crashPower: 3.5, weapon: 'missile',
    build: () => buildFighter() },
  { id: 'cargo', name: 'Грузовой самолёт', cat: 'plane', group: 'Авиация', mass: 120, minSpeed: 50, maxSpeed: 105, turn: 0.55, hp: 500, crashRadius: 28, crashPower: 7, weapon: 'bomb',
    build: () => buildCargo() },
  { id: 'heli', name: 'Ударный вертолёт', cat: 'heli', group: 'Авиация', mass: 8, maxSpeed: 75, hp: 400, crashRadius: 10, crashPower: 2.5, weapon: 'rocket',
    build: () => buildHeli() },
  { id: 'exp', name: 'Экспериментальный «Стриж»', cat: 'plane', group: 'Экспериментальная', mass: 10, minSpeed: 30, maxSpeed: 320, turn: 2.0, hp: 600, crashRadius: 16, crashPower: 4, weapon: 'laser', vtol: true,
    build: () => buildExperimental() },
];

export function vehicleDef(id) {
  return VEHICLES.find((v) => v.id === id);
}
