import * as THREE from 'three';
import { addFacadeAttributes, copyFacadeInstance } from '../world/FacadeMaterial.js';
import { makeTreeGeometries, makeCarGeometry, makeLampGeometry, CAR_COLORS } from '../world/Props.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hash1 } from '../core/utils.js';

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const G = 9.81;

class Pool {
  constructor(scene, name, geometry, material, cap, opts = {}) {
    this.name = name;
    this.cap = cap;
    this.mesh = new THREE.InstancedMesh(geometry, material, cap);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = opts.castShadow ?? true;
    this.mesh.receiveShadow = true;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (opts.depthMat) this.mesh.customDepthMaterial = opts.depthMat;
    if (opts.facade) this.attrs = addFacadeAttributes(geometry, cap);
    if (opts.colors) {
      this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    }
    this.free = [];
    this.high = 0;
    this.live = 0;
    this.fifo = [];
    this.fifoHead = 0;
    this.dirty = false;
    this.limit = cap;
    scene.add(this.mesh);
  }
  alloc() {
    let s;
    if (this.free.length) s = this.free.pop();
    else if (this.high < this.cap) { s = this.high++; this.mesh.count = this.high; }
    else return -1;
    this.live++;
    return s;
  }
  release(s) {
    this.mesh.setMatrixAt(s, ZERO);
    this.free.push(s);
    this.live--;
    this.dirty = true;
  }
  flush() {
    if (!this.dirty) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    if (this.attrs) for (const k in this.attrs) { this.attrs[k].clearUpdateRanges(); this.attrs[k].needsUpdate = true; }
    this.dirty = false;
  }
  reset() {
    for (let i = 0; i < this.high; i++) this.mesh.setMatrixAt(i, ZERO);
    this.free.length = 0;
    this.high = 0;
    this.live = 0;
    this.mesh.count = 0;
    this.fifo.length = 0;
    this.fifoHead = 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

function rockGeometry() {
  const g = new THREE.IcosahedronGeometry(0.5, 0).toNonIndexed();
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 0.7 + 0.5 * hash1(Math.round(p.getX(i) * 9) * 3 + Math.round(p.getY(i) * 9) * 7 + Math.round(p.getZ(i) * 9) * 11);
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.8, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

export class Debris {
  constructor(scene, game) {
    this.scene = scene;
    this.game = game;
    this.list = [];
    this.fields = [];
    this.meshPieces = [];
    this.onImpact = null;
    this.impactBudget = 0;
    this._wakeCursor = 0;
  }

  init() {
    const g = this.game;
    const b = g.buildings, props = g.props;
    const cap = 3000;
    const cellGeo = new THREE.BoxGeometry(1, 1, 1);
    this.pools = {};
    this.pools.cell = new Pool(this.scene, 'cell', cellGeo, b.facadeMat, cap, { facade: true });
    this.pools.chunk = new Pool(this.scene, 'chunk', rockGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.95 }), 4000, { colors: true });
    for (let k = 1; k <= 3; k++) {
      const rg = b.roofMeshes[k].geometry.clone().translate(0, -0.33, 0);
      this.pools['roof' + k] = new Pool(this.scene, 'roof' + k, rg, b.roofMat, 300, { colors: true });
    }
    const tg = props.treeGeo;
    for (let k = 0; k < 3; k++) {
      const geo = tg.hi[k].clone().translate(0, -tg.heights[k] * 0.45, 0);
      this.pools['tree' + k] = new Pool(this.scene, 'tree' + k, geo, props.treeMat, 600, { colors: true, depthMat: props.treeDepthMat });
    }
    const lg = makeLampGeometry();
    const pole = lg.pole.clone().scale(1, 9, 1);
    const head = lg.head.clone().translate(0, 9 * 0.97, 0);
    const lampGeo = mergeGeometries([pole.toNonIndexed(), head.toNonIndexed()].map((x) => { x.deleteAttribute('uv'); return x; }));
    lampGeo.translate(0, -4.5, 0);
    this.pools.lamp = new Pool(this.scene, 'lamp', lampGeo, props.lampMat, 400);
    const carGeo = makeCarGeometry(0, 1).translate(0, -0.75, 0);
    this.pools.car = new Pool(this.scene, 'car', carGeo, props.carMat, 300, { colors: true });
    const fenceGeo = new THREE.BoxGeometry(1, 1, 1);
    this.pools.plank = new Pool(this.scene, 'plank', fenceGeo, new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.9 }), 800, { colors: true });
    const hailMat = new THREE.MeshStandardMaterial({ color: 0xe6f2ff, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.92 });
    this.pools.hail = new Pool(this.scene, 'hail', new THREE.IcosahedronGeometry(0.5, 1), hailMat, 1500, { castShadow: false });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x2b2522, roughness: 0.85, emissive: 0x000000 });
    this.pools.rock = new Pool(this.scene, 'rock', rockGeometry(), rockMat, 600, { colors: true });
    this.setLimit(g.settings.maxDebris);
  }

  setLimit(n) {
    this.pools.cell.limit = Math.min(this.pools.cell.cap, Math.max(200, Math.round(n)));
    this.pools.chunk.limit = Math.min(this.pools.chunk.cap, Math.max(300, Math.round(n * 1.3)));
  }

  get count() { return this.list.length; }

  _evict(pool) {
    while (pool.fifoHead < pool.fifo.length) {
      const p = pool.fifo[pool.fifoHead++];
      if (!p.dead) { this._remove(p); break; }
    }
    if (pool.fifoHead > 2000) { pool.fifo = pool.fifo.slice(pool.fifoHead); pool.fifoHead = 0; }
  }

  _new(poolName, pos, quat, scale, half, vel, opts = {}) {
    const pool = this.pools[poolName];
    if (pool.live >= pool.limit) this._evict(pool);
    let slot = pool.alloc();
    if (slot < 0) { this._evict(pool); slot = pool.alloc(); if (slot < 0) return null; }
    const p = {
      pool, slot, pos: pos.clone(), vel: vel ? vel.clone() : new THREE.Vector3(), q: quat.clone(),
      av: opts.av ? opts.av.clone() : new THREE.Vector3((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3),
      half: half.clone(), scale: scale.clone(), mass: opts.mass ?? half.x * half.y * half.z * 8,
      sleep: false, sleepT: 0, age: 0, life: opts.life ?? Infinity, dead: false,
      bounce: opts.bounce ?? 0.2, fric: opts.fric ?? 0.6, density: opts.density ?? 2, kind: poolName,
      impacted: false, color: opts.color || null, damaging: opts.damaging ?? false, onLand: opts.onLand || null,
      shrink: 1,
    };
    pool.fifo.push(p);
    this.list.push(p);
    if (opts.color && pool.mesh.instanceColor) pool.mesh.setColorAt(slot, _c.setRGB(opts.color[0], opts.color[1], opts.color[2]));
    this._write(p);
    return p;
  }

  _write(p) {
    if (p.mesh) {
      p.mesh.position.copy(p.pos);
      p.mesh.quaternion.copy(p.q);
      return;
    }
    _s.copy(p.scale).multiplyScalar(p.shrink);
    _m.compose(p.pos, p.q, _s);
    p.pool.mesh.setMatrixAt(p.slot, _m);
    p.pool.dirty = true;
  }

  _remove(p) {
    if (p.dead) return;
    p.dead = true;
    if (p.mesh) {
      // landmark meshes stay where they fell (persistent) unless reset
      p.mesh = null;
    } else p.pool.release(p.slot);
  }

  // --------------------------------------------------------------- spawners
  spawnCell(buildings, b, i, srcSlot, wm, vx, vy, vz) {
    const c = b.cells;
    _m.copy(wm);
    const pos = new THREE.Vector3(), q = new THREE.Quaternion();
    _m.decompose(pos, q, _s);
    const scale = new THREE.Vector3(c.cw, c.ch, c.cd);
    const p = this._new('cell', pos, q, scale, scale.clone().multiplyScalar(0.5), new THREE.Vector3(vx, vy, vz), {
      mass: c.cw * c.ch * c.cd * 0.25, bounce: 0.12, fric: 0.8, damaging: true, density: 2.2,
    });
    if (!p) return null;
    const pool = this.pools.cell;
    copyFacadeInstance(buildings.cellAttrs, srcSlot, pool.attrs, p.slot);
    pool.attrs.aOffset.array[p.slot * 3 + 1] += c.ch * 0.5;
    pool.attrs.aParams.array[p.slot * 4 + 3] = Math.min(1, b.damage + 0.4) + 2;
    pool.dirty = true;
    return p;
  }

  spawnChunks(wm, cw, ch, cd, color, vx, vy, vz, count = 3) {
    const base = new THREE.Vector3().setFromMatrixPosition(wm);
    for (let k = 0; k < count; k++) {
      const s = Math.min(cw, ch, cd) * (0.25 + Math.random() * 0.3);
      const scale = new THREE.Vector3(s * (0.8 + Math.random() * 0.8), s * (0.6 + Math.random() * 0.6), s * (0.8 + Math.random() * 0.8));
      const pos = base.clone().add(new THREE.Vector3((Math.random() - 0.5) * cw * 0.7, (Math.random() - 0.5) * ch * 0.7, (Math.random() - 0.5) * cd * 0.7));
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
      const vel = new THREE.Vector3(vx + (Math.random() - 0.5) * 6, vy + Math.random() * 4, vz + (Math.random() - 0.5) * 6);
      const col = Math.random() < 0.5 ? color : [0.55 + Math.random() * 0.15, 0.53 + Math.random() * 0.15, 0.5 + Math.random() * 0.15];
      this._new('chunk', pos, q, scale, scale.clone().multiplyScalar(0.4), vel, {
        life: 30 + Math.random() * 30, bounce: 0.25, color: col, mass: s * s * s, density: 2.2,
      });
    }
  }

  spawnRoof(buildings, b) {
    const long = b.w >= b.d;
    const ow = (long ? b.w : b.d) + 0.8, od = (long ? b.d : b.w) + 0.8;
    const rh = b.roofH || 3;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.rot + (long ? 0 : Math.PI / 2));
    const pos = new THREE.Vector3(b.x, b.baseY + b.h + rh * 0.33, b.z);
    const scale = new THREE.Vector3(ow, rh, od);
    return this._new('roof' + b.roof, pos, q, scale, new THREE.Vector3(ow / 2, rh / 2, od / 2), new THREE.Vector3(0, -1, 0), {
      color: b.roofColor, mass: ow * od * 0.5, bounce: 0.05, fric: 0.9, damaging: true,
      av: new THREE.Vector3((Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.6),
      onLand: (p, sp) => { if (sp > 6) this._breakRoof(p); },
    });
  }

  _breakRoof(p) {
    if (p.dead) return;
    const col = p.color || [0.5, 0.3, 0.2];
    _m.compose(p.pos, p.q, _s.set(1, 1, 1));
    this.spawnChunks(_m, p.scale.x * 0.6, p.scale.y, p.scale.z * 0.6, col, p.vel.x, 2, p.vel.z, 4);
    this._remove(p);
  }

  spawnMesh(pivot, half, vel, av, pieceRef) {
    const p = {
      pool: null, slot: -1, mesh: pivot, pos: pivot.position.clone(), vel: vel.clone(), q: pivot.quaternion.clone(), av: av.clone(),
      half: half.clone(), scale: new THREE.Vector3(1, 1, 1), mass: half.x * half.y * half.z * 8, sleep: false, sleepT: 0, age: 0,
      life: Infinity, dead: false, bounce: 0.15, fric: 0.7, density: 2.4, kind: 'mesh', damaging: true, piece: pieceRef, shrink: 1,
    };
    this.list.push(p);
    this.meshPieces.push(p);
    return p;
  }

  spawnTree(t, dx, dz, speed, burnt = false) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.rot);
    const h = this.game.props.treeGeo.heights[t.t] * t.sc;
    const pos = new THREE.Vector3(t.x, t.y + h * 0.45, t.z);
    const s = new THREE.Vector3(t.sc, t.sc, t.sc);
    const axis = new THREE.Vector3(dz, 0, -dx).normalize();
    const col = burnt || t.burnt ? [0.12, 0.1, 0.09] : [1, 1, 1];
    return this._new('tree' + t.t, pos, q, s, new THREE.Vector3(1.5 * t.sc, h * 0.45, 1.5 * t.sc),
      new THREE.Vector3(dx * speed, speed * 0.25, dz * speed), {
        av: axis.multiplyScalar(1.2 + speed * 0.1), color: col, bounce: 0.1, fric: 0.9, density: 0.7, mass: 3,
      });
  }

  spawnLamp(l, vx, vz) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), l.rot);
    const pos = new THREE.Vector3(l.x, l.y + 4.5, l.z);
    const sp = Math.hypot(vx, vz) + 0.01;
    const axis = new THREE.Vector3(vz / sp, 0, -vx / sp);
    return this._new('lamp', pos, q, new THREE.Vector3(1, 1, 1), new THREE.Vector3(0.3, 4.5, 0.3), new THREE.Vector3(vx, 1, vz), {
      av: axis.multiplyScalar(2.2), bounce: 0.2, fric: 0.7, mass: 0.3, density: 7,
    });
  }

  spawnCar(item, vel, av) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), item.rot);
    const pos = new THREE.Vector3(item.x, item.y + 0.75, item.z);
    const col = item.wreck ? [0.08, 0.07, 0.07] : new THREE.Color(CAR_COLORS[item.c % CAR_COLORS.length]).toArray();
    return this._new('car', pos, q, new THREE.Vector3(1, 1, 1), new THREE.Vector3(2.15, 0.75, 0.9), vel, {
      av: av || new THREE.Vector3((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 4),
      color: col, bounce: 0.25, fric: 0.65, mass: 1.3, density: 0.6, damaging: true,
    });
  }

  spawnPlanks(x, y, z, vx, vz, color = [0.5, 0.38, 0.25]) {
    for (let k = 0; k < 3; k++) {
      const scale = new THREE.Vector3(0.15, 1.2 + Math.random() * 0.4, 0.04);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
      this._new('plank', new THREE.Vector3(x + (Math.random() - 0.5) * 2, y + 0.8, z + (Math.random() - 0.5) * 2), q, scale, scale.clone().multiplyScalar(0.5),
        new THREE.Vector3(vx + (Math.random() - 0.5) * 4, 2 + Math.random() * 3, vz + (Math.random() - 0.5) * 4), { life: 25, color, mass: 0.05, density: 0.6 });
    }
  }

  spawnHail(x, y, z, size, vel) {
    const s = new THREE.Vector3(size, size, size);
    return this._new('hail', new THREE.Vector3(x, y, z), new THREE.Quaternion(), s, s.clone().multiplyScalar(0.5), vel, {
      life: 14 + Math.random() * 8, bounce: 0.45, fric: 0.4, mass: size * size * size, density: 0.9, damaging: true,
    });
  }

  spawnRock(x, y, z, size, vel, hot = true) {
    const s = new THREE.Vector3(size, size * 0.8, size);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
    return this._new('rock', new THREE.Vector3(x, y, z), q, s, s.clone().multiplyScalar(0.4), vel, {
      life: 60, bounce: 0.2, mass: size * size * size * 2, color: hot ? [1.6, 0.5, 0.15] : [0.3, 0.27, 0.25], damaging: true,
    });
  }

  // --------------------------------------------------------------- forces
  addField(f) { this.fields.push(f); return f; }
  removeField(f) { this.fields = this.fields.filter((x) => x !== f); }

  impulse(x, y, z, r, power) {
    for (const p of this.list) {
      if (p.dead) continue;
      const dx = p.pos.x - x, dy = p.pos.y - y, dz = p.pos.z - z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > r * r) continue;
      const d = Math.sqrt(d2) + 0.5;
      const k = (1 - d / r) * power * 12 / Math.max(0.4, Math.sqrt(p.mass));
      p.vel.x += (dx / d) * k;
      p.vel.y += (dy / d) * k * 0.5 + k * 0.5;
      p.vel.z += (dz / d) * k;
      p.av.x += (Math.random() - 0.5) * k * 0.5;
      p.av.z += (Math.random() - 0.5) * k * 0.5;
      p.sleep = false;
      p.sleepT = 0;
    }
  }

  wake(x, z, r) {
    for (const p of this.list) {
      if (!p.sleep || p.dead) continue;
      if (Math.abs(p.pos.x - x) < r && Math.abs(p.pos.z - z) < r) { p.sleep = false; p.sleepT = 0; }
    }
  }

  // --------------------------------------------------------------- simulation
  update(dt) {
    if (dt <= 0) return;
    const steps = dt > 1 / 40 ? 2 : 1;
    const h = dt / steps;
    for (let s = 0; s < steps; s++) this._step(h);
    // compact list
    let w = 0;
    for (let i = 0; i < this.list.length; i++) {
      const p = this.list[i];
      if (!p.dead) this.list[w++] = p;
    }
    this.list.length = w;
    // wake check for sleeping pieces whose support vanished
    const n = this.list.length;
    if (n) {
      for (let k = 0; k < 40; k++) {
        this._wakeCursor = (this._wakeCursor + 1) % n;
        const p = this.list[this._wakeCursor];
        if (!p.sleep) continue;
        const gy = this._ground(p.pos.x, p.pos.z);
        const low = p.pos.y - this._support(p);
        if (low > gy + 0.6 && !this.game.buildings.solidAt(p.pos.x, low - 0.3, p.pos.z)) { p.sleep = false; p.sleepT = 0; }
        if (p.pos.y < this.game.terrain.waterLevel && p.density < 1) { p.sleep = false; }
      }
    }
    for (const k in this.pools) this.pools[k].flush();
    this.impactBudget = Math.min(30, this.impactBudget + dt * 60);
  }

  _ground(x, z) {
    const t = this.game.terrain.height(x, z);
    return this.game.buildings.heaps.count ? t + this.game.buildings.heapHeight(x, z) : t;
  }

  _support(p) {
    const q = p.q;
    // row 1 of rotation matrix
    const m10 = 2 * (q.x * q.y + q.w * q.z), m11 = 1 - 2 * (q.x * q.x + q.z * q.z), m12 = 2 * (q.y * q.z - q.w * q.x);
    return Math.abs(m10) * p.half.x + Math.abs(m11) * p.half.y + Math.abs(m12) * p.half.z;
  }

  _step(dt0) {
    const buildings = this.game.buildings;
    const water = this.game.terrain.waterLevel;
    const fields = this.fields;
    const cam = this.game.camera.position;
    this._frame = (this._frame || 0) + 1;
    for (const p of this.list) {
      if (p.dead) continue;
      let dt = dt0;
      // distant pieces are simulated at half rate
      const dcx = p.pos.x - cam.x, dcz = p.pos.z - cam.z;
      if (dcx * dcx + dcz * dcz > 490000 && !p.mesh) {
        if (((this._frame + p.slot) & 1) === 1) continue;
        dt = dt0 * 2;
      }
      p.age += dt;
      if (p.age > p.life) {
        p.shrink -= dt * 0.5;
        if (p.shrink <= 0.05) { this._remove(p); continue; }
        this._write(p);
        continue;
      }
      if (p.sleep) {
        let wake = false;
        for (const f of fields) if (f.wakes && Math.abs(p.pos.x - f.x) < f.r && Math.abs(p.pos.z - f.z) < f.r) { wake = true; break; }
        if (!wake) continue;
        p.sleep = false;
        p.sleepT = 0;
      }
      const v = p.vel;
      // forces
      for (const f of fields) f.apply(p, dt);
      const under = p.pos.y < water;
      if (under) {
        const buoy = (1 / Math.max(0.2, p.density)) * G * 0.9;
        v.y += (buoy - G) * dt;
        const drag = 1 - Math.min(0.9, 2.2 * dt);
        v.x *= drag; v.y *= drag; v.z *= drag;
        p.av.multiplyScalar(1 - Math.min(0.9, 1.5 * dt));
      } else {
        v.y -= G * dt;
        const ad = 1 - 0.02 * dt;
        v.x *= ad; v.z *= ad;
      }
      const px = p.pos.x, py = p.pos.y, pz = p.pos.z;
      let nx = px + v.x * dt, ny = py + v.y * dt, nz = pz + v.z * dt;
      // integrate rotation
      const avl = p.av.length();
      if (avl > 1e-4) {
        _q2.setFromAxisAngle(_v.copy(p.av).divideScalar(avl), avl * dt);
        p.q.premultiply(_q2).normalize();
      }
      let onGround = false;
      // building collision (solid material) - only while airborne or moving fast
      const speed2 = v.x * v.x + v.y * v.y + v.z * v.z;
      const lowEst = this._support(p);
      const estX = nx, estZ = nz;
      const gyEst = this._ground(nx, nz);
      const airborne = ny - lowEst > gyEst + 0.35;
      if ((speed2 > 0.05 && (airborne || speed2 > 9)) || p.kind === 'mesh') {
        const hitB = buildings.solidAt(nx, ny, nz);
        if (hitB) {
          if (!buildings.solidAt(px, ny, pz)) {
            // horizontal collision
            nx = px; nz = pz;
            const imp = Math.hypot(v.x, v.z);
            v.x *= -0.25; v.z *= -0.25;
            if (p.damaging && imp > 9 && p.mass > 0.8) this._hitBuilding(p, hitB, imp, nx, ny, nz);
          } else if (!buildings.solidAt(nx, py, nz)) {
            ny = py;
            const imp = -v.y;
            if (v.y < 0) {
              onGround = true;
              if (p.damaging && imp > 9 && p.mass > 1.2) this._hitBuilding(p, hitB, imp, nx, ny - p.half.y, nz);
              v.y *= -p.bounce * 0.5;
              v.x *= 1 - p.fric * 0.5;
              v.z *= 1 - p.fric * 0.5;
            } else v.y = 0;
          } else {
            ny = py + 0.5; // pushed out of solid
            v.y = Math.max(v.y, 0);
          }
        }
      }
      // ground
      const gy = nx === estX && nz === estZ ? gyEst : this._ground(nx, nz);
      const low = lowEst;
      if (ny - low < gy) {
        const imp = -v.y;
        ny = gy + low;
        if (v.y < 0) {
          v.y = imp > 2 ? imp * p.bounce : 0;
          const f = Math.min(1, p.fric * 6 * dt + (imp > 3 ? 0.25 : 0));
          v.x *= 1 - f; v.z *= 1 - f;
          if (!p.impacted || imp > 6) this._impact(p, imp);
          p.impacted = true;
          if (p.onLand) p.onLand(p, imp);
        }
        onGround = true;
      }
      p.pos.set(nx, ny, nz);
      if (onGround) {
        p.av.multiplyScalar(Math.max(0, 1 - 5 * dt));
        // settle flat: rotate the most vertical local axis towards world up
        const q = p.q;
        const ax = [
          [1 - 2 * (q.y * q.y + q.z * q.z), 2 * (q.x * q.y + q.w * q.z), 2 * (q.x * q.z - q.w * q.y)],
          [2 * (q.x * q.y - q.w * q.z), 1 - 2 * (q.x * q.x + q.z * q.z), 2 * (q.y * q.z + q.w * q.x)],
          [2 * (q.x * q.z + q.w * q.y), 2 * (q.y * q.z - q.w * q.x), 1 - 2 * (q.x * q.x + q.y * q.y)],
        ];
        let best = 0, bv = 0;
        for (let i = 0; i < 3; i++) if (Math.abs(ax[i][1]) > bv) { bv = Math.abs(ax[i][1]); best = i; }
        const a = ax[best], sgn = a[1] > 0 ? 1 : -1;
        // cross(a*sgn, up) gives rotation axis
        const cx = -a[2] * sgn, cz = a[0] * sgn;
        p.av.x += cx * 6 * dt * 10;
        p.av.z += cz * 6 * dt * 10;
        if (v.lengthSq() < 0.15 && p.av.lengthSq() < 0.3) {
          p.sleepT += dt;
          if (p.sleepT > 0.6) { p.sleep = true; v.set(0, 0, 0); p.av.set(0, 0, 0); }
        } else p.sleepT = 0;
      }
      this._write(p);
    }
  }

  _impact(p, speed) {
    if (speed < 3) return;
    if (this.onImpact && this.impactBudget > 1) {
      this.impactBudget -= 1;
      this.onImpact(p, speed);
    }
  }

  _hitBuilding(p, b, speed, x, y, z) {
    if (this.impactBudget < 2) return;
    this.impactBudget -= 2;
    const power = Math.min(3, speed * 0.04 * Math.sqrt(p.mass));
    this.game.buildings.damageSphere(x, y, z, 2.5, power, { noWindows: false, push: 3 });
  }

  reset() {
    for (const p of this.list) if (p.mesh) p.mesh = null;
    this.list.length = 0;
    this.meshPieces.length = 0;
    this.fields.length = 0;
    for (const k in this.pools) this.pools[k].reset();
  }
}
