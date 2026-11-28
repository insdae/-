import * as THREE from 'three';
import { buildInterior } from '../world/Interiors.js';
import { clamp, damp } from './utils.js';

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');

function buildCharacter() {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xe0b393, roughness: 0.7 });
  const jacket = new THREE.MeshStandardMaterial({ color: 0x2f5ea8, roughness: 0.8 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x2a2c31, roughness: 0.9 });
  const shoes = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.6 });
  const mk = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; return o; };
  const torso = mk(new THREE.CapsuleGeometry(0.22, 0.5, 4, 10), jacket, 0, 1.25, 0);
  torso.scale.set(1, 1, 0.7);
  g.add(torso);
  g.add(mk(new THREE.SphereGeometry(0.14, 14, 10), skin, 0, 1.75, 0));
  g.add(mk(new THREE.SphereGeometry(0.145, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2.2), new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.9 }), 0, 1.78, 0));
  const limb = (r, len, m) => { const p = new THREE.Group(); const o = mk(new THREE.CapsuleGeometry(r, len, 3, 8), m, 0, -len / 2 - r, 0); p.add(o); return p; };
  const legL = limb(0.085, 0.7, pants), legR = limb(0.085, 0.7, pants);
  legL.position.set(0, 0.95, 0.11); legR.position.set(0, 0.95, -0.11);
  legL.add(mk(new THREE.BoxGeometry(0.26, 0.08, 0.11), shoes, 0.06, -0.9, 0));
  legR.add(mk(new THREE.BoxGeometry(0.26, 0.08, 0.11), shoes, 0.06, -0.9, 0));
  const armL = limb(0.065, 0.55, jacket), armR = limb(0.065, 0.55, jacket);
  armL.position.set(0, 1.5, 0.3); armR.position.set(0, 1.5, -0.3);
  g.add(legL, legR, armL, armR);
  g.userData = { legL, legR, armL, armR };
  return g;
}

// On-foot exploration: walking in the city, entering vehicles and building interiors.
export class Walker {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = true;
    this.view = 'first';
    this.inside = null;
    this.interior = null;
    this.char = buildCharacter();
    this.char.visible = false;
    game.scene.add(this.char);
    this.walkPhase = 0;
    this.light = new THREE.PointLight(0xfff0dd, 0, 14, 1.5);
    game.scene.add(this.light);
    this.elevatorAnim = null;
    this.prompt = '';
    this.camDist = 3.2;
  }

  enter(at = null) {
    const g = this.game;
    const c = g.cameraCtl;
    let p = at ? at.clone() : c.mode === 'top' ? c.target.clone() : c.focus.clone();
    const veh = g.vehicles.player;
    if (veh && at) {
      const r = veh.right(new THREE.Vector3());
      p.addScaledVector(r, -(veh.dims.W / 2 + 1.2));
      this.yaw = veh.yaw;
      g.vehicles.leave();
    } else {
      // look for a free spot near the requested point
      for (let i = 0; i < 30 && g.buildings.solidAt(p.x, g.terrain.height(p.x, p.z) + 1, p.z); i++) { p.x += 3; p.z += 2; }
      this.yaw = c.yaw ? c.yaw + Math.PI / 2 : 0;
      if (g.vehicles.player) g.vehicles.leave();
    }
    p.y = this.ground(p.x, p.z, 1e9);
    this.pos.copy(p);
    this.vel.set(0, 0, 0);
    this.pitch = 0;
    this.active = true;
    this.view = 'first';
    c.fromPos.copy(g.camera.position);
    c.fromQuat.copy(g.camera.quaternion);
    c.blend = 0;
    c.mode = 'walk';
    c.follow = null;
    g.ui?.toast('Режим «Пешком»: подойдите к дому и нажмите E, чтобы войти');
  }

  exit() {
    if (!this.active) return;
    const g = this.game;
    if (this.interior) this._leaveBuilding();
    this.active = false;
    this.char.visible = false;
    this.light.intensity = 0;
    const c = g.cameraCtl;
    c.mode = 'free';
    c.setMode('top');
    c.target.set(this.pos.x, 0, this.pos.z);
    c.distT = 160;
    g.input.unlock();
  }

  reset() { if (this.active) this.exit(); }

  // ground height outside / inside
  ground(x, z, y) {
    const g = this.game;
    if (this.interior) {
      const L = this.toLocal(x, y, z);
      const I = this.interior;
      if (L.x > 0.05 && L.x < I.W - 0.05 && L.z > -0.5 && L.z < I.D - 0.05) {
        let best = 0;
        for (const fy of I.floors) if (fy <= y + 0.55) best = Math.max(best, fy);
        for (const s of I.stairs) {
          if (L.x < s.x0 || L.x > s.x1 || L.z < s.z0 || L.z > s.z1) continue;
          const k = (L.x - s.x0) / (s.x1 - s.x0);
          const h = s.y0 + (s.up ? k : 1 - k) * (s.y1 - s.y0);
          if (h <= y + 0.55 && h > best) best = h;
        }
        if (I.elev && this.elevatorAnim) best = this.elevatorAnim.y;
        return I.ibase + best;
      }
    }
    let h = g.terrain.height(x, z);
    const deck = g.pieces.deckHeight(x, z, y);
    if (deck !== null) h = Math.max(h, deck + 0.05);
    h += g.buildings.heapHeight(x, z) * 0.9;
    return h;
  }

  toLocal(x, y, z) {
    const b = this.inside;
    const dx = x - b.x, dz = z - b.z;
    let lx = b.cos * dx - b.sin * dz + b.w / 2;
    let lz = b.sin * dx + b.cos * dz + b.d / 2;
    if (this.flip) lz = b.d - lz;
    return { x: lx, y: y - (this.interior ? this.interior.ibase : b.baseY), z: lz };
  }
  toWorldLocal(lx, ly, lz) {
    const b = this.inside;
    if (this.flip) lz = b.d - lz;
    const p = this.game.buildings.toWorld(b, lx, ly, lz, new THREE.Vector3());
    if (this.interior) p.y += this.interior.ibase - b.baseY;
    return p;
  }

  _blockedInside(x, y, z) {
    const L = this.toLocal(x, y, z);
    const r = 0.28;
    for (const c of this.interior.colliders) {
      if (L.y + 1.7 < c.y0 || L.y + 0.35 > c.y1) continue;
      if (L.x > c.x0 - r && L.x < c.x1 + r && L.z > c.z0 - r && L.z < c.z1 + r) return true;
    }
    return false;
  }

  _blockedOutside(x, y, z) {
    const g = this.game;
    return !!(g.buildings.solidAt(x, y + 0.9, z) || g.buildings.solidAt(x, y + 1.6, z));
  }

  // try entering the nearest enterable building
  _tryEnterBuilding() {
    const g = this.game;
    const list = g.buildings.query(this.pos.x - 14, this.pos.z - 14, this.pos.x + 14, this.pos.z + 14, []);
    let best = null, bd = 1e9;
    for (const b of list) {
      if (!b.interior || b.stackOn !== undefined) continue;
      const L = g.buildings.toLocal(b, this.pos.x, this.pos.y, this.pos.z, new THREE.Vector3());
      const qx = clamp(L.x, 0, b.w), qz = clamp(L.z, 0, b.d);
      const d = Math.hypot(L.x - qx, L.z - qz);
      if (d < bd) { bd = d; best = b; }
    }
    if (!best || bd > 4) return false;
    if (best.state !== 0) { g.ui?.toast('Здание повреждено — войти нельзя', 'warn'); return true; }
    this._enterBuilding(best);
    return true;
  }

  _enterBuilding(b) {
    const g = this.game;
    const I = buildInterior(b);
    this.inside = b;
    this.interior = I;
    this.flip = b.front === 0;
    if (this.flip) {
      const grp = I.root.children[0];
      grp.scale.z = -1;
      grp.position.z = b.d / 2;
    }
    g.scene.add(I.root);
    // hide exterior shell & roof while inside
    const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
    g.buildings.intact.setMatrixAt(b.id, ZERO);
    g.buildings.intact.instanceMatrix.needsUpdate = true;
    g.buildings.intact.instanceMatrix.clearUpdateRanges();
    if (b.roof > 0) { g.buildings._writeRoof(b, true); g.buildings.roofMeshes[b.roof].instanceMatrix.needsUpdate = true; }
    for (const di of b.details) g.buildings.details.setMatrixAt(di, ZERO);
    g.buildings.details.instanceMatrix.needsUpdate = true;
    // place the player just inside the door
    const p = this.toWorldLocal(I.door.x, 0.05, 1.6);
    this.pos.copy(p);
    this.vel.set(0, 0, 0);
    // face into the building
    const inward = this.toWorldLocal(I.door.x, 0, 4).sub(p);
    this.yaw = Math.atan2(-inward.z, inward.x);
    g.ui?.toast(`Вы вошли: ${I.name} · ${b.floors} эт.${I.elev ? ' · лифт: E у шахты' : ''}`);
  }

  _leaveBuilding() {
    const g = this.game;
    const b = this.inside;
    g.scene.remove(this.interior.root);
    this.interior.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    if (b.state === 0) {
      g.buildings._writeIntact(b);
      g.buildings.intact.instanceMatrix.clearUpdateRanges();
      g.buildings.intact.instanceMatrix.needsUpdate = true;
      if (b.roof > 0) { g.buildings._writeRoof(b); g.buildings.roofMeshes[b.roof].instanceMatrix.needsUpdate = true; }
      g.buildings.reset && b.details.forEach(() => {});
      // restore rooftop details
      const items = g.buildings.detailItems;
      for (const di of b.details) {
        const it = items[di];
        const wx = b.x + b.cos * it.lx + b.sin * it.lz, wz = b.z - b.sin * it.lx + b.cos * it.lz;
        const m = new THREE.Matrix4().compose(new THREE.Vector3(wx, b.baseY + it.y - 0.05, wz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.rot), new THREE.Vector3(it.w, it.h, it.d));
        g.buildings.details.setMatrixAt(di, m);
      }
      g.buildings.details.instanceMatrix.needsUpdate = true;
    }
    this.inside = null;
    this.interior = null;
    this.light.intensity = 0;
  }

  _tryEnterVehicle() {
    const g = this.game;
    let best = null, bd = 6;
    for (const v of g.vehicles.list) {
      if (v.dead || v.removed) continue;
      const d = Math.hypot(v.pos.x - this.pos.x, v.pos.z - this.pos.z) - v.dims.L * 0.3;
      if (d < bd && Math.abs(v.pos.y - this.pos.y) < 4) { bd = d; best = v; }
    }
    if (best) {
      this.exitTo(best);
      return true;
    }
    // hijack a parked car
    let car = null, cd = 3.5;
    g.props.query(this.pos.x, this.pos.z, 4, (it, d) => { if (it.kind === 'car' && !it.wreck && d < cd) { cd = d; car = it; } });
    if (car) {
      g.props.carHide(car);
      const v = g.vehicles.spawn(car.v === 1 ? 'suv' : 'sedan', new THREE.Vector3(car.x, car.y, car.z), car.rot);
      this.active = false;
      this.char.visible = false;
      g.ui?.toast('Вы сели в припаркованный автомобиль');
      g.ui?.onVehicleChanged(v);
      return true;
    }
    return false;
  }

  exitTo(v) {
    const g = this.game;
    this.active = false;
    this.char.visible = false;
    this.light.intensity = 0;
    g.cameraCtl.mode = 'top';
    g.vehicles.possess(v);
  }

  _elevator() {
    const I = this.interior;
    if (!I || !I.elev || this.elevatorAnim) return false;
    const L = this.toLocal(this.pos.x, this.pos.y, this.pos.z);
    const e = I.elev;
    const inCab = L.x > e.x0 - 0.2 && L.x < e.x1 + 0.2 && L.z > e.z0 - 1.2 && L.z < e.z1 + 0.2;
    if (!inCab) return false;
    const curF = Math.round(L.y / I.fh);
    const target = this.game.input.key('ShiftLeft') ? (curF - 1 + I.nF) % I.nF : (curF + 1) % I.nF;
    // step into the cabin
    const c = this.toWorldLocal((e.x0 + e.x1) / 2, L.y, (e.z0 + e.z1) / 2);
    this.pos.x = c.x; this.pos.z = c.z;
    this.elevatorAnim = { from: curF * I.fh, to: target * I.fh, t: 0, y: curF * I.fh, dur: 1.2 + Math.abs(target - curF) * 0.6, target };
    this.game.ui?.toast(`Лифт: этаж ${curF + 1} → ${target + 1}`);
    return true;
  }

  update(dt, rawDt) {
    if (!this.active) return;
    const g = this.game;
    const inp = g.input;
    const m = inp.mouse;
    const sens = g.settings.sensitivity;
    // look
    if (m.down[2] || inp.locked) {
      this.yaw -= m.dx * 0.003 * sens;
      this.pitch -= m.dy * 0.003 * sens * (g.settings.invertY ? -1 : 1);
    }
    this.pitch = clamp(this.pitch, -1.45, 1.45);
    if (m.clicked.includes(0) && !inp.locked && this.view === 'first') inp.lock();
    if (m.wheel && this.view === 'third') this.camDist = clamp(this.camDist * Math.pow(1.12, m.wheel), 1.6, 12);
    // interact
    this.prompt = '';
    if (inp.wasPressed('KeyE')) {
      if (!this._elevator() && !this._tryEnterVehicle() && !this.interior) this._tryEnterBuilding();
      if (!this.active) return;
    }
    // elevator ride
    const I = this.interior;
    if (this.elevatorAnim) {
      const a = this.elevatorAnim;
      a.t += rawDt;
      const k = clamp(a.t / a.dur, 0, 1);
      a.y = a.from + (a.to - a.from) * (k * k * (3 - 2 * k));
      this.pos.y = I.ibase + a.y;
      if (I.cabin) I.cabin.position.y = a.y;
      if (k >= 1) this.elevatorAnim = null;
      this._place(rawDt, 0);
      return;
    }
    // movement
    const run = inp.key('ShiftLeft') ? 2.0 : 1;
    const sp = (I ? 3.2 : 4.6) * run;
    const fx = Math.cos(this.yaw), fz = -Math.sin(this.yaw);
    const rx = Math.sin(this.yaw), rz = Math.cos(this.yaw);
    const ax = inp.axis('KeyA', 'KeyD'), az = inp.axis('KeyS', 'KeyW');
    let wx = (fx * az + rx * ax) * sp, wz = (fz * az + rz * ax) * sp;
    this.vel.x = damp(this.vel.x, wx, this.onGround ? 14 : 2, rawDt);
    this.vel.z = damp(this.vel.z, wz, this.onGround ? 14 : 2, rawDt);
    if (inp.wasPressed('Space') && this.onGround) { this.vel.y = 5.2; this.onGround = false; }
    this.vel.y -= 9.81 * rawDt;
    const blocked = (x, y, z) => (I ? this._blockedInside(x, y, z) : this._blockedOutside(x, y, z));
    const nx = this.pos.x + this.vel.x * rawDt, nz = this.pos.z + this.vel.z * rawDt;
    if (!blocked(nx, this.pos.y, this.pos.z)) this.pos.x = nx; else this.vel.x = 0;
    if (!blocked(this.pos.x, this.pos.y, nz)) this.pos.z = nz; else this.vel.z = 0;
    this.pos.y += this.vel.y * rawDt;
    const gy = this.ground(this.pos.x, this.pos.z, this.pos.y);
    if (this.pos.y <= gy + 0.02 || (this.onGround && this.pos.y - gy < 0.45 && this.vel.y <= 0)) {
      this.pos.y = gy;
      this.vel.y = 0;
      this.onGround = true;
    } else this.onGround = false;
    // water: wade / swim
    const water = g.terrain.waterLevel;
    if (this.pos.y < water - 1.2) { this.pos.y = water - 1.2; this.vel.y = 0; this.onGround = true; }
    // leaving the building through the door
    if (I) {
      const L = this.toLocal(this.pos.x, this.pos.y, this.pos.z);
      if (L.z < -0.4 || L.x < -0.4 || L.x > I.W + 0.4 || L.z > I.D + 0.4) {
        this._leaveBuilding();
        g.ui?.toast('Вы вышли на улицу');
      } else {
        // prompts
        const e = I.elev;
        if (e && L.x > e.x0 - 0.2 && L.x < e.x1 + 0.2 && L.z > e.z0 - 1.2 && L.z < e.z1 + 0.2) this.prompt = 'E — лифт вверх · Shift+E — вниз';
        const floor = Math.floor((L.y + 0.3) / I.fh) + 1;
        this.floorLabel = `${I.name} · этаж ${Math.min(I.nF, Math.max(1, floor))} из ${I.nF}`;
        this.light.position.copy(this.pos).add(_v.set(0, 2.2, 0));
        this.light.intensity = 6 + g.environment.night * 10;
      }
    } else {
      // proximity prompts outside
      this.floorLabel = '';
      let near = null;
      for (const v of g.vehicles.list) if (!v.dead && !v.removed && Math.hypot(v.pos.x - this.pos.x, v.pos.z - this.pos.z) < v.dims.L * 0.3 + 6) near = v;
      if (near) this.prompt = `E — сесть: ${near.def.name}`;
      else {
        const list = g.buildings.query(this.pos.x - 6, this.pos.z - 6, this.pos.x + 6, this.pos.z + 6, []);
        for (const b of list) {
          if (!b.interior || b.stackOn !== undefined) continue;
          const L = g.buildings.toLocal(b, this.pos.x, this.pos.y, this.pos.z, new THREE.Vector3());
          const d = Math.hypot(L.x - clamp(L.x, 0, b.w), L.z - clamp(L.z, 0, b.d));
          if (d < 4) { this.prompt = b.state === 0 ? `E — войти: ${b.kind}` : 'Здание разрушено'; break; }
        }
        if (!this.prompt) g.props.query(this.pos.x, this.pos.z, 3.5, (it) => { if (it.kind === 'car' && !it.wreck) this.prompt = 'E — сесть в припаркованный автомобиль'; });
      }
    }
    const moving = Math.hypot(this.vel.x, this.vel.z);
    this._place(rawDt, moving);
  }

  _place(dt, moving) {
    const c = this.char;
    c.visible = this.view === 'third';
    c.position.copy(this.pos);
    c.rotation.y = this.yaw;
    this.walkPhase += dt * moving * 2.2;
    const s = Math.sin(this.walkPhase) * Math.min(1, moving / 3) * 0.7;
    const u = c.userData;
    u.legL.rotation.z = s; u.legR.rotation.z = -s;
    u.armL.rotation.z = -s * 0.8; u.armR.rotation.z = s * 0.8;
  }

  // camera hook used by CameraController in 'walk' mode
  camera(pos, quat) {
    const eye = this.pos.clone().add(_v.set(0, 1.65, 0));
    if (this.view === 'first') {
      pos.copy(eye);
      quat.setFromEuler(_e.set(this.pitch, this.yaw - Math.PI / 2, 0, 'YXZ'));
    } else {
      const d = this.camDist;
      const yaw = this.yaw - Math.PI / 2;
      const back = new THREE.Vector3(Math.sin(yaw) * Math.cos(this.pitch), -Math.sin(this.pitch) * 0.6 + 0.35, Math.cos(yaw) * Math.cos(this.pitch)).normalize();
      let free = 1;
      for (let i = 1; i <= 8; i++) {
        const p = eye.clone().addScaledVector(back, (d * i) / 8);
        const hit = this.interior ? this._blockedInside(p.x, p.y - 1.5, p.z) : this.game.buildings.solidAt(p.x, p.y, p.z);
        if (hit) { free = (i - 1) / 8; break; }
      }
      pos.copy(eye).addScaledVector(back, Math.max(0.5, d * free));
      const m = new THREE.Matrix4().lookAt(pos, eye, new THREE.Vector3(0, 1, 0));
      quat.setFromRotationMatrix(m);
    }
  }
}
