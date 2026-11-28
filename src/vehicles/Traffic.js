import * as THREE from 'three';
import { ROAD_TYPES } from '../world/RoadNetwork.js';
import { makeCarGeometry, CAR_COLORS } from '../world/Props.js';
import { HALF } from '../world/constants.js';

const CAP = 420;
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);

export class Traffic {
  constructor(game) {
    this.game = game;
    const roads = game.city.roads;
    this.roads = roads;
    this.edges = roads.edges.filter((e) => ROAD_TYPES[e.type].cars && !e.bridgeBroken);
    this.drivable = new Set(this.edges.map((e) => e.id));
    // edge lookup grid (200 m)
    this.grid = new Map();
    for (const e of this.edges) {
      const A = roads.nodes[e.a], B = roads.nodes[e.b];
      const k = Math.floor(((A.x + B.x) / 2 + HALF) / 200) * 100 + Math.floor(((A.z + B.z) / 2 + HALF) / 200);
      (this.grid.get(k) || this.grid.set(k, []).get(k)).push(e);
    }
    this.cars = [];
    this.free = [];
    for (let i = CAP - 1; i >= 0; i--) this.free.push(i);
    this.mat = game.props.carMat;
    this.meshes = [makeCarGeometry(0, 0), makeCarGeometry(1, 0)].map((geo) => {
      const m = new THREE.InstancedMesh(geo, this.mat, CAP);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3).fill(1), 3);
      m.frustumCulled = false;
      m.castShadow = true;
      m.receiveShadow = true;
      for (let i = 0; i < CAP; i++) m.setMatrixAt(i, ZERO);
      game.scene.add(m);
      return m;
    });
    this.density = game.settings.traffic;
    this.spawnT = 0;
  }

  setDensity(d) { this.density = d; }

  _edgesNear(x, z, r) {
    const out = [];
    const i0 = Math.floor((x - r + HALF) / 200), i1 = Math.floor((x + r + HALF) / 200);
    const j0 = Math.floor((z - r + HALF) / 200), j1 = Math.floor((z + r + HALF) / 200);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const a = this.grid.get(i * 100 + j); if (a) out.push(...a); }
    return out;
  }

  _laneOffset(e, lane) {
    const T = ROAD_TYPES[e.type];
    const lanesPerDir = Math.max(1, T.lanes / 2);
    const lw = T.width / Math.max(2, T.lanes);
    return lw * (Math.min(lane, lanesPerDir - 1) + 0.5) + (e.type === 'street' || e.type === 'lane' ? 0.2 : 0);
  }

  _spawn(focus) {
    if (!this.free.length) return;
    const list = this._edgesNear(focus.x, focus.z, 650);
    if (!list.length) return;
    const e = list[Math.floor(Math.random() * list.length)];
    if (e.len < 25 || !this.drivable.has(e.id)) return;
    const dir = Math.random() < 0.5 ? 1 : -1;
    const T = ROAD_TYPES[e.type];
    const t = 10 + Math.random() * (e.len - 20);
    const lane = T.lanes >= 4 && Math.random() < 0.5 ? 1 : 0;
    const p = this._pos(e, dir, t, lane, new THREE.Vector3());
    const cam = this.game.camera.position;
    if (Math.hypot(p.x - cam.x, p.z - cam.z) < 60) return; // don't pop in right in front of the viewer
    for (const c of this.cars) if (c.edge === e && c.dir === dir && Math.abs(c.t - t) < 12) return;
    if (this.game.buildings.solidAt(p.x, p.y + 1, p.z)) return;
    const slot = this.free.pop();
    const v = Math.random() < 0.2 ? 1 : 0;
    const car = { slot, v, edge: e, dir, t, lane, speed: T.speed * 0.6, max: T.speed * (0.8 + Math.random() * 0.35), pos: p, yaw: 0, turn: null, stuck: 0, color: CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)] };
    this.meshes[v].setColorAt(slot, new THREE.Color(car.color));
    this.meshes[v].instanceColor.needsUpdate = true;
    this.cars.push(car);
  }

  _pos(e, dir, t, lane, out) {
    const A = this.roads.nodes[e.a];
    const nx = -e.dz, nz = e.dx; // left normal of a->b
    const off = this._laneOffset(e, lane) * -dir; // right-hand traffic
    const tt = dir > 0 ? t : e.len - t;
    out.x = A.x + e.dx * tt + nx * off;
    out.z = A.z + e.dz * tt + nz * off;
    out.y = this.game.terrain.height(out.x, out.z) + 0.08;
    return out;
  }

  _nextEdge(car) {
    const node = this.roads.nodes[car.dir > 0 ? car.edge.b : car.edge.a];
    const opts = [];
    for (const id of node.edges) {
      if (id === car.edge.id || !this.drivable.has(id)) continue;
      const e = this.roads.edges[id];
      opts.push(e);
    }
    if (!opts.length) return { e: car.edge, dir: -car.dir, node };
    // prefer going roughly straight
    const fx = car.edge.dx * car.dir, fz = car.edge.dz * car.dir;
    opts.sort(() => Math.random() - 0.5);
    let best = opts[0], bs = -2;
    for (const e of opts) {
      const d = e.a === node.id ? 1 : -1;
      const s = (e.dx * d) * fx + (e.dz * d) * fz + Math.random() * 1.2;
      if (s > bs) { bs = s; best = e; }
    }
    return { e: best, dir: best.a === node.id ? 1 : -1, node };
  }

  update(dt) {
    const g = this.game;
    if (dt <= 0) { this._render(); return; }
    const focus = g.cameraCtl.focus;
    const target = Math.round(220 * this.density);
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = 2;
      for (const p of g.pieces.pieces) if (!p.alive && p.tag && p.tag.bridgeEdge !== undefined) this.drivable.delete(p.tag.bridgeEdge);
    }
    let tries = 0;
    while (this.cars.length < target && tries++ < 6) this._spawn(focus);
    // group for following
    const lanes = new Map();
    for (const c of this.cars) {
      if (c.turn) continue;
      const k = c.edge.id * 8 + (c.dir > 0 ? 0 : 4) + c.lane;
      (lanes.get(k) || lanes.set(k, []).get(k)).push(c);
    }
    for (const list of lanes.values()) {
      list.sort((a, b) => a.t - b.t);
      for (let i = 0; i < list.length; i++) list[i].ahead = list[i + 1] || null;
    }
    const nodes = this.roads.nodes;
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const c = this.cars[i];
      // despawn far cars
      if (Math.hypot(c.pos.x - focus.x, c.pos.z - focus.z) > 950) { this._remove(i); continue; }
      let want = c.max;
      if (!c.turn) {
        if (c.ahead) {
          const gap = c.ahead.t - c.t - 6;
          want = Math.min(want, Math.max(0, gap * 0.9));
        }
        const remain = c.edge.len - c.t;
        const node = nodes[c.dir > 0 ? c.edge.b : c.edge.a];
        if (node.edges.length >= 3 && remain < 25) want = Math.min(want, 7 + remain * 0.25);
        // obstacle check (debris, destroyed buildings, player vehicle)
        const look = this._pos(c.edge, c.dir, Math.min(c.edge.len, c.t + 7), c.lane, _v);
        const pv = g.vehicles.player;
        if (pv && Math.hypot(pv.pos.x - look.x, pv.pos.z - look.z) < 4 + pv.dims.L * 0.4) want = 0;
        if (g.buildings.heapHeight(look.x, look.z) > 0.8 || g.buildings.solidAt(look.x, look.y + 1, look.z)) want = 0;
      }
      c.speed += Math.max(-9 * dt, Math.min(3 * dt, want - c.speed));
      if (c.speed < 0.3 && want < 0.5) c.stuck += dt; else c.stuck = 0;
      if (c.stuck > 12) { this._remove(i); continue; }
      const step = c.speed * dt;
      if (c.turn) {
        const T = c.turn;
        T.u += step / T.len;
        if (T.u >= 1) {
          c.turn = null;
          c.edge = T.e; c.dir = T.dir; c.t = T.t0;
          c.lane = Math.min(c.lane, Math.max(1, ROAD_TYPES[c.edge.type].lanes / 2) - 1);
        } else {
          const u = T.u, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), d = u * u;
          const x = T.p0.x * a + T.c.x * b + T.p1.x * d, z = T.p0.z * a + T.c.z * b + T.p1.z * d;
          const yaw = Math.atan2(-(z - c.pos.z), x - c.pos.x);
          if (Math.hypot(x - c.pos.x, z - c.pos.z) > 1e-3) c.yaw = yaw;
          c.pos.set(x, g.terrain.height(x, z) + 0.08, z);
          continue;
        }
      } else c.t += step;
      const nodeR = 12;
      if (c.t > c.edge.len - nodeR) {
        const n = this._nextEdge(c);
        if (!n.e || !this.drivable.has(n.e.id)) { this._remove(i); continue; }
        const p0 = c.pos.clone();
        const t0 = Math.min(nodeR, n.e.len * 0.4);
        const p1 = this._pos(n.e, n.dir, t0, Math.min(c.lane, Math.max(1, ROAD_TYPES[n.e.type].lanes / 2) - 1), new THREE.Vector3());
        const ctrl = new THREE.Vector3(n.node.x, 0, n.node.z);
        if (n.e === c.edge) ctrl.set((p0.x + p1.x) / 2 + c.edge.dx * c.dir * 6, 0, (p0.z + p1.z) / 2 + c.edge.dz * c.dir * 6);
        c.turn = { p0, p1, c: ctrl, u: 0, len: Math.max(4, p0.distanceTo(p1) * 1.2), e: n.e, dir: n.dir, t0 };
        continue;
      }
      this._pos(c.edge, c.dir, c.t, c.lane, c.pos);
      c.yaw = Math.atan2(-c.edge.dz * c.dir, c.edge.dx * c.dir);
    }
    this._collidePlayer();
    this._render();
  }

  _collidePlayer() {
    const g = this.game;
    for (const v of g.vehicles.list) {
      if (v.isAircraft && !v.onGround) continue;
      const sp = Math.hypot(v.vel.x, v.vel.z);
      for (let i = this.cars.length - 1; i >= 0; i--) {
        const c = this.cars[i];
        const d = Math.hypot(c.pos.x - v.pos.x, c.pos.z - v.pos.z);
        if (d > 1.9 + v.dims.W * 0.5 + v.dims.L * 0.2 || Math.abs(c.pos.y - v.pos.y) > 3) continue;
        if (sp < 1.5) continue;
        const nx = (c.pos.x - v.pos.x) / (d + 0.01), nz = (c.pos.z - v.pos.z) / (d + 0.01);
        const k = Math.min(1.6, v.def.mass / 1.3) * 0.75;
        this._toDebris(i, new THREE.Vector3(v.vel.x * k + nx * 3, 1.5 + sp * 0.12, v.vel.z * k + nz * 3));
        if (!v.def.heavy) { v.vel.multiplyScalar(0.7); v.damage(sp * 0.8); }
        else v.vel.multiplyScalar(0.94);
        g.fx.sparks(c.pos.x, c.pos.y + 0.6, c.pos.z, 14, 7);
        g.audio?.crash(c.pos.x, c.pos.y, c.pos.z, Math.min(1, sp / 20));
      }
    }
  }

  _toDebris(i, vel) {
    const c = this.cars[i];
    const g = this.game;
    const item = { x: c.pos.x, y: c.pos.y, z: c.pos.z, rot: c.yaw, c: CAR_COLORS.indexOf(c.color), wreck: false };
    if (item.c < 0) item.c = 0;
    g.debris.spawnCar(item, vel);
    this._remove(i);
  }

  _remove(i) {
    const c = this.cars[i];
    this.meshes[c.v].setMatrixAt(c.slot, ZERO);
    this.free.push(c.slot);
    this.cars.splice(i, 1);
  }

  _render() {
    for (const c of this.cars) {
      _q.setFromAxisAngle(UP, c.yaw);
      _m.compose(c.pos, _q, _s);
      this.meshes[c.v].setMatrixAt(c.slot, _m);
    }
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
  }

  hitTest(p) {
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      if (Math.abs(c.pos.x - p.x) < 2.4 && Math.abs(c.pos.z - p.z) < 2.4 && p.y - c.pos.y < 2 && p.y > c.pos.y - 0.5) return c;
    }
    return null;
  }

  blast(x, y, z, r, power) {
    const g = this.game;
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const c = this.cars[i];
      const d = Math.hypot(c.pos.x - x, c.pos.y - y, c.pos.z - z);
      if (d > r) continue;
      const k = (1 - d / r) * power;
      const nx = (c.pos.x - x) / (d + 0.1), nz = (c.pos.z - z) / (d + 0.1);
      const pos = c.pos.clone();
      this._toDebris(i, new THREE.Vector3(nx * (3 + k * 8), 2 + k * 6, nz * (3 + k * 8)));
      if (k > 0.5 && Math.random() < 0.5) g.fx.ignite(pos.x, pos.y + 1, pos.z, 2, 25);
      g.stats.vehiclesDestroyed++;
    }
  }

  sweepX(x, w) {
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const c = this.cars[i];
      if (Math.abs(c.pos.x - x) < w) this._toDebris(i, new THREE.Vector3(-18, 4, (Math.random() - 0.5) * 4));
    }
  }

  reset() {
    for (let i = this.cars.length - 1; i >= 0; i--) this._remove(i);
    this.drivable = new Set(this.edges.map((e) => e.id));
  }
}
