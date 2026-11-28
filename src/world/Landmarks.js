import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PLACES } from './CityGen.js';
import { ROAD_TYPES } from './RoadNetwork.js';
import { RNG } from '../core/utils.js';

const M = {};
function mats() {
  if (M.white) return M;
  M.white = new THREE.MeshStandardMaterial({ color: 0xf2f0ea, roughness: 0.75 });
  M.stone = new THREE.MeshStandardMaterial({ color: 0xc9c2b4, roughness: 0.85 });
  M.granite = new THREE.MeshStandardMaterial({ color: 0x6e5d58, roughness: 0.6, metalness: 0.05 });
  M.iron = new THREE.MeshStandardMaterial({ color: 0x34383b, roughness: 0.45, metalness: 0.75 });
  M.gold = new THREE.MeshStandardMaterial({ color: 0xd8ae3c, roughness: 0.22, metalness: 1.0, emissive: 0x2a1c00 });
  M.green = new THREE.MeshStandardMaterial({ color: 0x3f7f62, roughness: 0.45, metalness: 0.35 });
  M.concrete = new THREE.MeshStandardMaterial({ color: 0x9c9890, roughness: 0.9 });
  M.track = new THREE.MeshStandardMaterial({ color: 0xa6503a, roughness: 0.9 });
  M.lampPanel = new THREE.MeshStandardMaterial({ color: 0xdddddd, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.3 });
  M.water = new THREE.MeshStandardMaterial({ color: 0x3a6f7a, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.85 });
  M.bronze = new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.4, metalness: 0.8 });
  return M;
}

function lathe(points, scale, seg = 24) {
  return new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r * scale, y * scale)), seg);
}

const ONION = [[0, 0], [1.0, 0], [1.12, 0.2], [1.2, 0.5], [1.12, 0.85], [0.85, 1.2], [0.5, 1.5], [0.2, 1.78], [0.07, 1.98], [0, 2.1]];

function mesh(geo, mat, x, y, z) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function buildLandmarks(ps, terrain, buildings, roadsRenderer, city) {
  const mt = mats();
  const lights = [];

  // ------------------------------------------------------------ Monument of Glory (Corpus Garden)
  {
    const x = 0, z = 0, y = terrain.height(0, 0) + 0.15;
    const t1 = ps.add(mesh(new THREE.BoxGeometry(14, 0.7, 14), mt.granite, x, y + 0.35, z), { hp: 6, name: 'Монумент Славы' });
    const t2 = ps.add(mesh(new THREE.BoxGeometry(10, 0.7, 10), mt.granite, x, y + 1.05, z), { hp: 6, support: [t1] });
    const ped = mesh(new THREE.BoxGeometry(4.6, 4.2, 4.6), mt.granite, x, y + 3.5, z);
    const cor = mesh(new THREE.BoxGeometry(5.2, 0.5, 5.2), mt.granite, 0, 2.2, 0);
    ped.add(cor);
    const pd = ps.add(ped, { hp: 5, support: [t2] });
    let prev = pd;
    let cy = y + 5.6;
    for (let i = 0; i < 5; i++) {
      const g = new THREE.CylinderGeometry(1.05 - i * 0.03, 1.08 - i * 0.03, 2.4, 20, 1);
      // fluting
      const p = g.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const a = Math.atan2(p.getZ(k), p.getX(k));
        const f = 1 - 0.035 * Math.max(0, Math.cos(a * 10));
        p.setX(k, p.getX(k) * f);
        p.setZ(k, p.getZ(k) * f);
      }
      g.computeVertexNormals();
      prev = ps.add(mesh(g, mt.iron, x, cy + 1.2, z), { hp: 2.5, support: [prev], name: 'Колонна' });
      cy += 2.4;
    }
    const cap = mesh(new THREE.BoxGeometry(2.8, 0.6, 2.8), mt.iron, x, cy + 0.3, z);
    cap.add(mesh(new THREE.CylinderGeometry(1.2, 0.95, 0.6, 20), mt.iron, 0, -0.5, 0));
    const capId = ps.add(cap, { hp: 2, support: [prev] });
    cy += 0.6;
    // golden eagle
    const eagle = new THREE.Group();
    eagle.position.set(x, cy, z);
    const body = mesh(new THREE.SphereGeometry(0.75, 14, 10), mt.gold, 0, 0.9, 0);
    body.scale.set(0.8, 1.25, 0.7);
    eagle.add(body);
    eagle.add(mesh(new THREE.SphereGeometry(0.36, 12, 8), mt.gold, 0.25, 2.0, 0));
    const beak = mesh(new THREE.ConeGeometry(0.12, 0.4, 8), mt.gold, 0.6, 1.95, 0);
    beak.rotation.z = -Math.PI / 2;
    eagle.add(beak);
    const ws = new THREE.Shape();
    ws.moveTo(0, 0);
    ws.bezierCurveTo(0.6, 0.6, 1.4, 1.6, 2.2, 2.7);
    ws.lineTo(1.8, 1.9);
    ws.lineTo(2.0, 1.4);
    ws.lineTo(1.5, 0.9);
    ws.lineTo(1.6, 0.4);
    ws.bezierCurveTo(1.0, 0.2, 0.5, -0.1, 0, -0.3);
    const wg = new THREE.ExtrudeGeometry(ws, { depth: 0.08, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 1 });
    for (const s of [-1, 1]) {
      const w = mesh(wg, mt.gold, 0, 1.2, s * 0.25);
      w.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2;
      w.rotation.x = s * 0.12;
      w.scale.set(1, 1, 1);
      eagle.add(w);
    }
    const wreath = mesh(new THREE.TorusGeometry(0.38, 0.07, 6, 18), mt.gold, 0.95, 1.6, 0);
    wreath.rotation.y = Math.PI / 2;
    eagle.add(wreath);
    eagle.add(mesh(new THREE.CylinderGeometry(0.35, 0.45, 0.4, 12), mt.gold, 0, 0.2, 0));
    ps.add(eagle, { hp: 1.5, support: [capId], name: 'Золотой орёл' });
    // trophy cannons around the base
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const r = 9.5;
      const g = new THREE.Group();
      g.position.set(Math.cos(a) * r, y + 0.3, Math.sin(a) * r);
      g.rotation.y = -a;
      const barrel = mesh(new THREE.CylinderGeometry(0.16, 0.24, 2.0, 10), mt.iron, 0, 0.45, 0);
      barrel.rotation.z = Math.PI / 2;
      g.add(barrel);
      g.add(mesh(new THREE.BoxGeometry(0.9, 0.35, 0.6), mt.bronze, 0, 0.15, 0));
      ps.add(g, { hp: 1.2, name: 'Пушка' });
    }
    // flower beds of the Corpus Garden
    const fc = document.createElement('canvas');
    fc.width = fc.height = 128;
    const fctx = fc.getContext('2d');
    fctx.fillStyle = '#3d6b2a';
    fctx.fillRect(0, 0, 128, 128);
    const rng = new RNG(3);
    const fcols = ['#e33b3b', '#f2c12e', '#b44ad6', '#ffffff', '#ff7a2a', '#e75aa0'];
    for (let i = 0; i < 1400; i++) {
      fctx.fillStyle = rng.pick(fcols);
      fctx.fillRect(rng.range(0, 128), rng.range(0, 128), 2, 2);
    }
    const ft = new THREE.CanvasTexture(fc);
    ft.colorSpace = THREE.SRGBColorSpace;
    ft.wrapS = ft.wrapT = THREE.RepeatWrapping;
    ft.repeat.set(3, 3);
    const fm = new THREE.MeshStandardMaterial({ map: ft, roughness: 0.9 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const bed = new THREE.Mesh(new THREE.CylinderGeometry(6, 6.3, 0.4, 24), fm);
      bed.position.set(Math.cos(a) * 40, terrain.height(Math.cos(a) * 40, Math.sin(a) * 40) + 0.2, Math.sin(a) * 40);
      bed.receiveShadow = true;
      ps.group.add(bed);
    }
  }

  // ------------------------------------------------------------ White Arbor (Bila Altanka)
  {
    const P = PLACES.whiteArbor;
    const y = terrain.height(P.x, P.z);
    const base = ps.add(mesh(new THREE.CylinderGeometry(9, 9.6, 1.0, 40), mt.white, P.x, y + 0.5, P.z), { hp: 8, name: 'Белая беседка' });
    const step = ps.add(mesh(new THREE.CylinderGeometry(7.6, 8.2, 0.7, 40), mt.white, P.x, y + 1.35, P.z), { hp: 8, support: [base] });
    const R = 6.2, H = 6.2, N = 8;
    const cols = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const g = new THREE.Group();
      g.position.set(P.x + Math.cos(a) * R, y + 1.7, P.z + Math.sin(a) * R);
      const shaft = new THREE.CylinderGeometry(0.32, 0.38, H, 16);
      g.add(mesh(shaft, mt.white, 0, H / 2 + 0.3, 0));
      g.add(mesh(new THREE.BoxGeometry(0.95, 0.3, 0.95), mt.white, 0, 0.15, 0));
      const capital = mesh(new THREE.BoxGeometry(1.0, 0.35, 1.0), mt.white, 0, H + 0.45, 0);
      g.add(capital);
      for (const s of [-1, 1]) {
        const vol = mesh(new THREE.CylinderGeometry(0.17, 0.17, 1.1, 10), mt.white, s * 0.45, H + 0.42, 0);
        vol.rotation.x = Math.PI / 2;
        g.add(vol);
      }
      g.rotation.y = -a;
      cols.push(ps.add(g, { hp: 1.8, support: [step], name: 'Колонна беседки' }));
    }
    const ring = [];
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
      const g = new THREE.CylinderGeometry(R + 0.8, R + 0.8, 1.0, 6, 1, true, -a1 + Math.PI / 2, a1 - a0);
      const g2 = new THREE.CylinderGeometry(R - 0.6, R - 0.6, 1.0, 6, 1, true, -a1 + Math.PI / 2, a1 - a0);
      const m = mesh(mergeGeometries([g, g2]), mt.white, P.x, y + 1.7 + H + 1.1, P.z);
      m.material = mt.white;
      m.material.side = THREE.DoubleSide;
      const top = mesh(new THREE.RingGeometry(R - 0.6, R + 0.8, 6, 1, a0, a1 - a0).rotateX(-Math.PI / 2), mt.white, 0, 0.5, 0);
      top.scale.z = -1;
      m.add(top);
      ring.push(ps.add(m, { hp: 1.5, support: [cols[i], cols[(i + 1) % N]], minSupport: 1, name: 'Антаблемент' }));
    }
    const dome = mesh(new THREE.SphereGeometry(R + 0.4, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), mt.white, P.x, y + 1.7 + H + 1.6, P.z);
    dome.scale.y = 0.55;
    dome.add(mesh(new THREE.CylinderGeometry(0.5, 0.7, 0.8, 12), mt.white, 0, (R + 0.4) * 1.0 + 0.2, 0));
    ps.add(dome, { hp: 2.5, support: ring, minSupport: 5, name: 'Купол беседки' });
    // balustrade along the escarpment edge
    const posts = [];
    for (let a = -1.4; a <= 1.4; a += 0.035) {
      const px = P.x - 10 + Math.cos(a) * 44, pz = P.z + Math.sin(a) * 44;
      posts.push(new THREE.CylinderGeometry(0.1, 0.13, 0.9, 6).translate(px, terrain.height(px, pz) + 0.45, pz));
    }
    const rail = [];
    for (let a = -1.4; a < 1.4; a += 0.07) {
      const px = P.x - 10 + Math.cos(a + 0.035) * 44, pz = P.z + Math.sin(a + 0.035) * 44;
      const g = new THREE.BoxGeometry(0.25, 0.15, 3.1);
      g.rotateY(-a - 0.035);
      g.translate(px, terrain.height(px, pz) + 0.95, pz);
      rail.push(g);
    }
    const bm = new THREE.Mesh(mergeGeometries([...posts, ...rail]), mt.white);
    bm.castShadow = bm.receiveShadow = true;
    ps.group.add(bm);
  }

  // ------------------------------------------------------------ Cathedral domes & bell tower spire
  {
    const c = PLACES.cathedral;
    const body = buildings.buildings.find((b) => b.landmark === 'cathedral');
    const tower = buildings.buildings.find((b) => b.landmark === 'belltower');
    const supportBy = (b, lx, lz) => () => {
      if (b.state === 0) return true;
      if (b.state === 2) return false;
      const wx = b.x + lx, wz = b.z + lz;
      return !!buildings.solidAt(wx, b.baseY + b.h - 0.6, wz);
    };
    if (body) {
      const top = body.baseY + body.h;
      const add = (lx, lz, r, h, scale) => {
        const drum = mesh(new THREE.CylinderGeometry(r, r, h, 24), mt.white, body.x + lx, top + h / 2, body.z + lz);
        const did = ps.add(drum, { hp: 2, support: supportBy(body, lx, lz), name: 'Барабан собора' });
        const dome = mesh(lathe(ONION, scale), mt.green, body.x + lx, top + h, body.z + lz);
        const cup = mesh(lathe(ONION, scale * 0.22), mt.gold, 0, scale * 2.0, 0);
        dome.add(cup);
        const cross = new THREE.Group();
        cross.position.set(0, scale * 2.0 + scale * 0.45, 0);
        cross.add(mesh(new THREE.BoxGeometry(0.12, 2.2, 0.12), mt.gold, 0, 1.1, 0));
        cross.add(mesh(new THREE.BoxGeometry(1.0, 0.12, 0.12), mt.gold, 0, 1.5, 0));
        dome.add(cross);
        ps.add(dome, { hp: 1.6, support: [did], name: 'Купол собора' });
      };
      add(0, 0, 4.6, 6, 4.8);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(sx * 11, sz * 6.5, 1.9, 3.2, 2.0);
    }
    if (tower) {
      const top = tower.baseY + tower.h;
      const drum = mesh(new THREE.CylinderGeometry(2.6, 2.8, 3, 16), mt.white, tower.x, top + 1.5, tower.z);
      const did = ps.add(drum, { hp: 2, support: supportBy(tower, 0, 0) });
      const dome = mesh(lathe(ONION, 2.6), mt.gold, tower.x, top + 3, tower.z);
      const spire = mesh(new THREE.ConeGeometry(0.4, 6, 8), mt.gold, 0, 2.6 * 2.0 + 3, 0);
      dome.add(spire);
      ps.add(dome, { hp: 1.5, support: [did], name: 'Шпиль колокольни' });
    }
  }

  // ------------------------------------------------------------ Stadium details
  {
    const s = PLACES.stadium;
    const y = terrain.height(s.x, s.z) + 0.05;
    // running track
    const outer = new THREE.Shape();
    const rr = (shape, w, h, r) => {
      shape.moveTo(-w / 2 + r, -h / 2);
      shape.lineTo(w / 2 - r, -h / 2);
      shape.absarc(w / 2 - r, -h / 2 + r, r, -Math.PI / 2, 0, false);
      shape.lineTo(w / 2, h / 2 - r);
      shape.absarc(w / 2 - r, h / 2 - r, r, 0, Math.PI / 2, false);
      shape.lineTo(-w / 2 + r, h / 2);
      shape.absarc(-w / 2 + r, h / 2 - r, r, Math.PI / 2, Math.PI, false);
      shape.lineTo(-w / 2, -h / 2 + r);
      shape.absarc(-w / 2 + r, -h / 2 + r, r, Math.PI, Math.PI * 1.5, false);
    };
    rr(outer, 128, 88, 30);
    const hole = new THREE.Path();
    const tmp = new THREE.Shape();
    rr(tmp, 112, 74, 24);
    hole.curves = tmp.curves;
    outer.holes.push(hole);
    const tg = new THREE.ShapeGeometry(outer, 16).rotateX(-Math.PI / 2);
    const tm = mt.track.clone();
    tm.polygonOffset = true; tm.polygonOffsetFactor = -2; tm.polygonOffsetUnits = -4;
    const track = new THREE.Mesh(tg, tm);
    track.position.set(s.x, y + 0.04, s.z);
    track.receiveShadow = true;
    ps.group.add(track);
    // field lines
    const c = document.createElement('canvas');
    c.width = 1050; c.height = 680;
    const ctx = c.getContext('2d');
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = i % 2 ? '#3f8a35' : '#4a9a3d';
      ctx.fillRect(i * 75, 0, 75, 680);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 6;
    ctx.strokeRect(20, 20, 1010, 640);
    ctx.beginPath(); ctx.moveTo(525, 20); ctx.lineTo(525, 660); ctx.stroke();
    ctx.beginPath(); ctx.arc(525, 340, 91, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeRect(20, 140, 165, 400); ctx.strokeRect(865, 140, 165, 400);
    ctx.strokeRect(20, 248, 55, 184); ctx.strokeRect(975, 248, 55, 184);
    const ftex = new THREE.CanvasTexture(c);
    ftex.colorSpace = THREE.SRGBColorSpace;
    ftex.anisotropy = 8;
    const fmat = new THREE.MeshStandardMaterial({ map: ftex, roughness: 0.95 });
    fmat.polygonOffset = true; fmat.polygonOffsetFactor = -2; fmat.polygonOffsetUnits = -4;
    const field = new THREE.Mesh(new THREE.PlaneGeometry(108, 70).rotateX(-Math.PI / 2), fmat);
    field.position.set(s.x, y + 0.05, s.z);
    field.receiveShadow = true;
    ps.group.add(field);
    // goals
    for (const sx of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(s.x + sx * 52.5, y, s.z);
      g.add(mesh(new THREE.BoxGeometry(0.15, 2.44, 0.15), mt.white, 0, 1.22, -3.66));
      g.add(mesh(new THREE.BoxGeometry(0.15, 2.44, 0.15), mt.white, 0, 1.22, 3.66));
      g.add(mesh(new THREE.BoxGeometry(0.15, 0.15, 7.5), mt.white, 0, 2.44, 0));
      ps.add(g, { hp: 0.5, name: 'Ворота' });
    }
    // floodlight towers
    for (const [ox, oz] of [[-75, -55], [75, -55], [-75, 55], [75, 55]]) {
      const g = new THREE.Group();
      g.position.set(s.x + ox, y, s.z + oz);
      g.add(mesh(new THREE.CylinderGeometry(0.5, 0.9, 42, 8), mt.concrete, 0, 21, 0));
      const panel = mesh(new THREE.BoxGeometry(7, 4, 0.6), mt.lampPanel, 0, 43, 0);
      panel.lookAt(new THREE.Vector3(s.x, 0, s.z).sub(g.position).setY(43 - 20));
      g.add(panel);
      ps.add(g, { hp: 1.2, name: 'Прожекторная мачта' });
      lights.push({ x: s.x + ox, y: y + 43, z: s.z + oz });
    }
  }

  // ------------------------------------------------------------ Theatre square fountain
  {
    const P = PLACES.theatreSquare;
    const y = terrain.height(P.x, P.z);
    const basin = mesh(new THREE.CylinderGeometry(9, 9.4, 0.9, 40, 1, true), mt.stone, P.x, y + 0.45, P.z);
    basin.material = mt.stone.clone();
    basin.material.side = THREE.DoubleSide;
    ps.add(basin, { hp: 2, name: 'Фонтан' });
    const water = new THREE.Mesh(new THREE.CircleGeometry(8.9, 40).rotateX(-Math.PI / 2), mt.water);
    water.position.set(P.x, y + 0.7, P.z);
    ps.group.add(water);
    const center = mesh(new THREE.CylinderGeometry(0.8, 1.2, 3, 16), mt.stone, P.x, y + 1.5, P.z);
    ps.add(center, { hp: 1.5 });
    city.fountains = [{ x: P.x, y: y + 3, z: P.z }];
  }

  // ------------------------------------------------------------ Bridges
  buildBridges(ps, terrain, roadsRenderer, city);

  return { stadiumLights: lights, materials: mt };
}

function buildBridges(ps, terrain, roadsRenderer, city) {
  const mt = mats();
  const { roads, bridges } = city;
  for (const br of bridges) {
    const e = roads.edges[br.edge];
    const A = roads.nodes[e.a], B = roads.nodes[e.b];
    const T = ROAD_TYPES[e.type];
    const width = T.width + 3;
    const spanLen = (br.t1 - br.t0) * e.len;
    const nseg = Math.max(3, Math.round(spanLen / 12));
    const segLen = spanLen / nseg;
    const piers = [];
    const pierAt = (t) => {
      const x = A.x + (B.x - A.x) * t, z = A.z + (B.z - A.z) * t;
      const top = roadsRenderer.deckY(e, t) - 1.3;
      const bottom = terrain.height(x, z) - 2;
      const g = new THREE.Group();
      g.position.set(x, bottom, z);
      const h = top - bottom;
      const nx = -e.dz, nz = e.dx;
      for (const s of [-1, 1]) g.add(mesh(new THREE.CylinderGeometry(0.9, 1.1, h, 12), mt.concrete, nx * s * width * 0.3, h / 2, nz * s * width * 0.3));
      const beam = mesh(new THREE.BoxGeometry(width * 0.85, 1.0, 1.6), mt.concrete, 0, h - 0.5, 0);
      beam.rotation.y = Math.atan2(-e.dz, e.dx) + Math.PI / 2;
      g.add(beam);
      return ps.add(g, { hp: 6, name: 'Опора моста', mass: 4 });
    };
    for (let i = 0; i <= nseg; i++) {
      const t = br.t0 + ((br.t1 - br.t0) * i) / nseg;
      piers.push(i === 0 || i === nseg ? -1 : i % 2 === 0 ? pierAt(t) : -2);
    }
    const mat = roadsRenderer.materials[e.type] || mt.concrete;
    for (let i = 0; i < nseg; i++) {
      const ta = br.t0 + ((br.t1 - br.t0) * i) / nseg, tb = br.t0 + ((br.t1 - br.t0) * (i + 1)) / nseg;
      const ya = roadsRenderer.deckY(e, ta), yb = roadsRenderer.deckY(e, tb);
      const xa = A.x + (B.x - A.x) * ta, za = A.z + (B.z - A.z) * ta;
      const xb = A.x + (B.x - A.x) * tb, zb = A.z + (B.z - A.z) * tb;
      const cx = (xa + xb) / 2, cz = (za + zb) / 2, cy = (ya + yb) / 2;
      const g = new THREE.Group();
      g.position.set(cx, cy, cz);
      g.rotation.order = 'YXZ';
      g.rotation.y = Math.atan2(-e.dz, e.dx);
      g.rotation.z = Math.atan2(yb - ya, segLen);
      const slab = mesh(new THREE.BoxGeometry(segLen + 0.05, 1.3, width), mt.concrete, 0, -0.65 + 0.06, 0);
      g.add(slab);
      const top = new THREE.PlaneGeometry(segLen + 0.05, T.width).rotateX(-Math.PI / 2);
      // uv: u across width (0..1), v along length
      const uv = top.attributes.uv;
      for (let k = 0; k < uv.count; k++) {
        const u = uv.getX(k), v = uv.getY(k);
        uv.setXY(k, v, ((ta + (tb - ta) * u) * e.len) / 14);
      }
      const road = new THREE.Mesh(top, mat);
      road.position.y = 0.08;
      road.receiveShadow = true;
      g.add(road);
      for (const s of [-1, 1]) {
        g.add(mesh(new THREE.BoxGeometry(segLen, 1.0, 0.25), mt.iron, 0, 0.6, s * (width / 2 - 0.2)));
        g.add(mesh(new THREE.BoxGeometry(segLen, 0.3, 0.9), mt.concrete, 0, 0.15, s * (width / 2 - 0.5)));
      }
      const pl = piers[i], pr = piers[i + 1];
      const support = () => {
        const ok = (p) => p === -1 || (p >= 0 && ps.pieces[p].alive);
        if (ok(pl) || ok(pr)) return true;
        return false;
      };
      ps.add(g, {
        hp: 3.5, name: 'Пролёт моста', mass: 6,
        support: pl === -2 || pr === -2 ? () => {
          // segment resting on one pier: needs the neighbour piers
          const a = pl >= 0 ? ps.pieces[pl].alive : pl === -1;
          const b = pr >= 0 ? ps.pieces[pr].alive : pr === -1;
          return a || b;
        } : support,
        deck: { cx, cz, ux: e.dx, uz: e.dz, hl: segLen / 2, hw: width / 2, y0: ya + 0.08, y1: yb + 0.08 },
        tag: { bridgeEdge: e.id },
      });
    }
  }
}
