import * as THREE from 'three';
import { VEHICLES, vehicleDef } from './VehicleModels.js';
import { WEAPONS } from './Weapons.js';
import { clamp, damp, lerp } from '../core/utils.js';
import { PF } from '../fx/Particles.js';

const G = 9.81;
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const rnd = (a, b) => a + Math.random() * (b - a);

let WRECK_MAT = null;
function wreckMat() {
  if (!WRECK_MAT) WRECK_MAT = new THREE.MeshStandardMaterial({ color: 0x171514, roughness: 0.95, metalness: 0.2 });
  return WRECK_MAT;
}

class Vehicle {
  constructor(game, def, pos, yaw) {
    this.game = game;
    this.def = def;
    const m = def.build();
    this.model = m;
    this.root = m.root;
    this.parts = m.parts;
    this.dims = m.dims;
    this.root.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
    game.scene.add(this.root);
    this.pos = pos.clone();
    this.yaw = yaw;
    this.vel = new THREE.Vector3();
    this.health = def.hp;
    this.maxHealth = def.hp;
    this.dead = false;
    this.deadT = 0;
    this.isAircraft = def.cat !== 'ground';
    this.camDist = clamp(this.dims.L * 1.6 + 6, 10, 80);
    this.camHeight = this.dims.H * 0.7 + 1;
    this.weaponCd = 0;
    this.weapon2Cd = 0;
    this.smokeT = 0;
    this.siren = false;
    this.time = 0;
    this.aim = new THREE.Vector3();
    this.turretYaw = 0;
    this.barrelPitch = 0;
    this.lastHit = 0;
  }
  speedAbs() { return this.vel.length(); }
  camHeading() { return this.yaw; }
  camPitchBias() { return 0; }
  forward(out = new THREE.Vector3()) { return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); }
  right(out = new THREE.Vector3()) { return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }

  cockpit(pos, quat) {
    const f = this.forward(_v);
    pos.copy(this.pos).addScaledVector(f, this.dims.L * 0.12).add(_v2.set(0, this.dims.H * 0.78, 0));
    quat.setFromAxisAngle(Y, this.yaw - Math.PI / 2);
    this.root.updateMatrixWorld();
    const q = this.root.quaternion.clone().multiply(_q.setFromAxisAngle(Y, -Math.PI / 2));
    quat.copy(q);
  }

  damage(amount, src = null) {
    if (this.dead || amount <= 0) return;
    this.health -= amount;
    this.lastHit = this.time;
    if (this.health <= 0) this.destroy();
  }

  destroy() {
    if (this.dead) return;
    this.dead = true;
    this.health = 0;
    const g = this.game;
    const r = this.def.crashRadius || clamp(this.dims.L * 1.2, 5, 14);
    g.destruction.explode(this.pos.x, this.pos.y + 1, this.pos.z, r, this.def.crashPower || 1.4, { fire: 0.9, exclude: this });
    this.root.traverse((o) => {
      if (o.isMesh && !o.material.blending) o.material = wreckMat();
      if (o.isMesh && o.material.blending === THREE.AdditiveBlending) o.visible = false;
    });
    this.fire = g.fx.ignite(this.pos.x, this.pos.y + this.dims.H * 0.5, this.pos.z, clamp(this.dims.L * 0.35, 2, 8), 70, this);
    g.stats.vehiclesDestroyed++;
    if (g.ui) g.ui.toast(`${this.def.name} уничтожен`, 'warn');
  }

  // generic damage smoke / fire
  _damageFx(dt) {
    const g = this.game;
    const k = this.health / this.maxHealth;
    this.smokeT -= dt;
    if (this.smokeT <= 0 && (k < 0.55 || this.dead)) {
      this.smokeT = this.dead ? 0.15 : k < 0.25 ? 0.08 : 0.18;
      const top = this.pos.y + this.dims.H * 0.8;
      g.fx.smoke(this.pos.x, top, this.pos.z, 1.2 + this.dims.L * 0.08, { dark: k < 0.3 || this.dead ? 0.08 : 0.35, vy: 2.5, life: 5, alpha: 0.55 });
      if (k < 0.25 && !this.dead) g.fx.flame(this.pos.x, top - 0.3, this.pos.z, 1.2);
    }
    if (this.fire) { this.fire.x = this.pos.x; this.fire.y = this.pos.y + this.dims.H * 0.4; this.fire.z = this.pos.z; this.fire.life = Math.max(this.fire.life, 5); }
  }

  dispose() {
    this.game.scene.remove(this.root);
    this.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    if (this.fire) this.fire.life = 0;
    this.removed = true;
  }

  // ---------------- weapons shared by every vehicle
  muzzleWorld(out) {
    const p = this.parts;
    if (p.barrel) {
      p.barrel.updateWorldMatrix(true, false);
      out.set(p.muzzleLen || 2, 0, 0).applyMatrix4(p.barrel.matrixWorld);
    } else if (p.muzzle) {
      out.copy(p.muzzle).applyMatrix4(this.root.matrixWorld);
    } else {
      const f = this.forward(_v2);
      out.copy(this.pos).addScaledVector(f, this.dims.L * 0.55).add(_v.set(0, this.dims.H * 0.4, 0));
    }
    return out;
  }

  aimTurret(dt) {
    const p = this.parts;
    if (!p.turret) return;
    // turret yaw in body space
    const dx = this.aim.x - this.pos.x, dz = this.aim.z - this.pos.z;
    const worldYaw = Math.atan2(-dz, dx);
    let rel = worldYaw - this.yaw;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    const sp = this.def.id === 'tank' ? 1.3 : 3;
    let d = rel - this.turretYaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.turretYaw += clamp(d, -sp * dt, sp * dt);
    p.turret.rotation.y = this.turretYaw;
    if (p.barrel) {
      const dist = Math.hypot(dx, dz);
      const muzzleY = this.pos.y + this.dims.H * 0.8;
      let pitch = Math.atan2(this.aim.y - muzzleY, dist);
      pitch = clamp(pitch, -0.15, 0.6);
      this.barrelPitch = damp(this.barrelPitch, pitch, 6, dt);
      p.barrel.rotation.z = this.barrelPitch;
    }
  }

  fireWeapon(dt, held, type = this.def.weapon) {
    if (!type) return;
    const g = this.game;
    const w = WEAPONS[type];
    if (type === 'water') {
      if (!held) return;
      const m = this.muzzleWorld(new THREE.Vector3());
      const dir = this.aim.clone().sub(m).normalize();
      for (let i = 0; i < 6; i++) {
        g.fx.alpha.spawn({ x: m.x, y: m.y, z: m.z, vx: dir.x * 38 + rnd(-1.5, 1.5), vy: dir.y * 38 + 4 + rnd(-1, 1), vz: dir.z * 38 + rnd(-1.5, 1.5), life: rnd(1.2, 1.8), size0: 0.4, size1: 1.8, c0: [0.75, 0.85, 1, 0.65], c1: [0.9, 0.95, 1, 0], frame: PF.SPLASH, grav: 9.8, drag: 0.2 });
      }
      g.fx.extinguish(this.aim.x, this.aim.z, 9, dt * 14);
      g.debris.impulse(this.aim.x, this.aim.y, this.aim.z, 4, dt * 3);
      if (g.audio) g.audio.water(dt);
      return;
    }
    if (type === 'laser') {
      if (!held) { if (this.beam) this.beam.visible = false; return; }
      const m = this.muzzleWorld(new THREE.Vector3());
      const dir = this.aim.clone().sub(m).normalize();
      const hit = g.raycast(m.clone().addScaledVector(dir, 3), dir, 2500, { ignoreWater: false });
      const end = hit ? hit.point : m.clone().addScaledVector(dir, 2500);
      if (!this.beam) {
        this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 1, 8, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: 0x66e0ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
        g.scene.add(this.beam);
      }
      this.beam.visible = true;
      this.beam.position.copy(m);
      this.beam.lookAt(end);
      this.beam.scale.set(1 + Math.random() * 0.5, 1 + Math.random() * 0.5, m.distanceTo(end));
      if (hit) {
        g.fx.sparks(end.x, end.y, end.z, 3, 8, { color: [0.6, 0.9, 1, 1] });
        g.fx.add.spawn({ x: end.x, y: end.y, z: end.z, life: 0.12, size0: 5, size1: 2, c0: [0.5, 0.9, 1, 1], c1: [0.2, 0.5, 1, 0], frame: PF.GLOW });
        this.weaponCd -= dt;
        if (this.weaponCd <= 0) {
          this.weaponCd = w.cooldown;
          g.destruction.explode(end.x, end.y, end.z, w.radius, w.power, { fxScale: 0.45, fire: 0.15, silent: true, noCrater: true, color: [0.5, 0.85, 1] });
          if (g.audio) g.audio.laser(end);
        }
      }
      return;
    }
    if (this.weaponCd > 0 || !held) return;
    this.weaponCd = w.cooldown;
    if (type === 'pulse') {
      const p = this.pos;
      g.fx.ring(p.x, p.y, p.z, w.radius * 2.2, 0.7, [0.4, 0.85, 1]);
      g.fx.ring(p.x, p.y + 1.5, p.z, w.radius * 1.6, 0.5, [0.6, 0.9, 1]);
      g.destruction.explode(p.x, p.y + 1.2, p.z, w.radius, w.power, { noCrater: true, noDecal: true, fire: 0, color: [0.4, 0.8, 1], fxScale: 0.25, exclude: this, push: 18 });
      g.debris.impulse(p.x, p.y, p.z, w.radius * 1.5, 4);
      if (g.audio) g.audio.weapon('pulse', p);
      return;
    }
    const m = this.muzzleWorld(new THREE.Vector3());
    let dir;
    if (type === 'bomb') {
      dir = new THREE.Vector3(0, -1, 0);
      m.copy(this.pos).add(_v.set(0, -2.5, 0));
    } else {
      dir = this.aim.clone().sub(m).normalize();
      if (type === 'shell') dir.y += 0.012 * m.distanceTo(this.aim) / 100; // ballistic compensation
      const spread = type === 'mg' || type === 'autocannon' ? 0.012 : type === 'rocket' ? 0.02 : 0;
      dir.x += rnd(-spread, spread); dir.y += rnd(-spread, spread); dir.z += rnd(-spread, spread);
      dir.normalize();
    }
    g.projectiles.fire(type, m, dir, this, type === 'bomb' || this.isAircraft ? this.vel : null, this.aim);
    if (type === 'shell') { this.recoil = 0.35; g.cameraCtl.addShake(0.25); }
    if (type === 'rocket' && this.parts) this.weaponCd = w.cooldown * (Math.random() < 0.5 ? 1 : 0.6);
  }
}

// ======================================================================= ground
export class GroundVehicle extends Vehicle {
  constructor(game, def, pos, yaw) {
    super(game, def, pos, yaw);
    this.steer = 0;
    this.onGround = true;
    this.pitch = 0;
    this.roll = 0;
    this.wheelSpin = 0;
    this.bob = 0;
    this.recoil = 0;
    this.camDist = clamp(this.dims.L * 1.5 + 5, 9, 26);
  }

  groundAt(x, z, nearY) {
    const g = this.game;
    let h = g.terrain.height(x, z) + 0.07;
    const deck = g.pieces.deckHeight(x, z, nearY);
    if (deck !== null) h = Math.max(h, deck);
    h += g.buildings.heapHeight(x, z) * 0.85;
    return h;
  }

  update(dt, ctl) {
    const g = this.game;
    const def = this.def;
    this.time += dt;
    this.weaponCd -= dt;
    this.weapon2Cd -= dt;
    const thr = ctl && !this.dead ? ctl.throttle : 0;
    const st = ctl && !this.dead ? ctl.steer : 0;
    const hb = !ctl || this.dead || ctl.brake;
    this.steer = damp(this.steer, st, 7, dt);
    const fwd = this.forward(new THREE.Vector3());
    const rgt = this.right(new THREE.Vector3());
    let vf = this.vel.dot(fwd), vr = this.vel.dot(rgt);
    const water = g.terrain.waterLevel;
    const gy0 = this.groundAt(this.pos.x, this.pos.z, this.pos.y);
    const submerged = !def.hover && water > gy0 + 0.9;
    const snow = g.environment.weather.snow, wet = g.environment.weather.wet;
    const surf = def.hover ? 1 : 1 - snow * 0.6 - wet * 0.2;
    if (this.onGround) {
      const maxS = def.maxSpeed * (submerged ? 0.25 : 1);
      if (thr > 0) {
        if (vf < -0.5) vf += 18 * thr * dt;
        else vf += def.accel * thr * (1 - Math.pow(clamp(vf / maxS, 0, 1), 2)) * dt * Math.max(0.35, surf);
      } else if (thr < 0) {
        if (vf > 0.5) vf -= 16 * -thr * dt * Math.max(0.4, surf);
        else vf = Math.max(-maxS * 0.35, vf - def.accel * 0.6 * -thr * dt);
      }
      if (hb && ctl) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 9 * dt);
      if (!ctl && !this.isAI) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 6 * dt);
      vf -= vf * (0.04 + 0.0018 * Math.abs(vf)) * dt * (def.tracked ? 4 : 1);
      if (submerged) vf *= 1 - 1.5 * dt;
      const grip = def.grip * (hb && ctl ? 0.22 : 1) * surf;
      vr *= Math.exp(-grip * dt);
      let yawRate;
      if (def.tracked) {
        yawRate = this.steer * 0.9 * (vf < -0.5 ? -1 : 1);
      } else if (def.hover) {
        yawRate = this.steer * 1.4 * clamp(Math.abs(vf) / 8 + 0.4, 0.4, 1) * (vf < -0.5 ? -1 : 1);
      } else {
        const ang = this.steer * def.steer / (1 + Math.abs(vf) / 24);
        yawRate = (vf * Math.tan(ang)) / (this.model.wheelBase || 2.7);
        if (hb && ctl) yawRate *= 1.35;
      }
      this.yaw -= yawRate * dt;
    }
    const f2 = this.forward(fwd), r2 = this.right(rgt);
    const vy = this.vel.y;
    this.vel.copy(f2).multiplyScalar(vf).addScaledVector(r2, vr);
    this.vel.y = vy;

    // vertical
    const nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.z * dt;
    let gy = this.groundAt(nx, nz, this.pos.y);
    if (def.hover) gy = Math.max(gy, water) + 0.9 + Math.sin(this.time * 2) * 0.08;
    const step = gy - this.pos.y;
    if (step > (def.heavy ? 2.2 : 1.1) && this.onGround) {
      // too steep: treat as a wall
      this.vel.x *= -0.2; this.vel.z *= -0.2;
    } else {
      this.pos.x = nx;
      this.pos.z = nz;
    }
    gy = this.groundAt(this.pos.x, this.pos.z, this.pos.y);
    if (def.hover) gy = Math.max(gy, water) + 0.9 + Math.sin(this.time * 2) * 0.08;
    if (this.pos.y <= gy + 0.05 || (this.onGround && this.pos.y - gy < 0.45 && this.vel.y <= 0.5)) {
      const land = -this.vel.y;
      if (!this.onGround && land > 9) {
        this.damage((land - 9) * 4);
        g.fx.dust(this.pos.x, gy, this.pos.z, 3, { alpha: 0.4 });
        if (g.audio) g.audio.crash(this.pos.x, this.pos.y, this.pos.z, Math.min(1, land / 20));
      }
      const prevY = this.pos.y;
      this.pos.y = gy;
      this.vel.y = clamp((gy - prevY) / Math.max(dt, 1e-3), -2, 12);
      this.onGround = true;
    } else {
      this.onGround = false;
      this.vel.y -= G * dt;
      this.pos.y += this.vel.y * dt;
    }
    if (submerged && !this.dead) {
      this.vel.y += G * 0.6 * dt;
      this.damage(dt * 6);
    }

    // orientation from terrain
    const L = this.dims.L * 0.4, W = this.dims.W * 0.4;
    if (this.onGround) {
      const hf = this.groundAt(this.pos.x + f2.x * L, this.pos.z + f2.z * L, this.pos.y);
      const hbk = this.groundAt(this.pos.x - f2.x * L, this.pos.z - f2.z * L, this.pos.y);
      const hr = this.groundAt(this.pos.x + r2.x * W, this.pos.z + r2.z * W, this.pos.y);
      const hl = this.groundAt(this.pos.x - r2.x * W, this.pos.z - r2.z * W, this.pos.y);
      this.pitch = damp(this.pitch, Math.atan2(hf - hbk, 2 * L) + clamp(-(thr * 0.02) + this.recoil * 0.1, -0.05, 0.05), 10, dt);
      this.roll = damp(this.roll, Math.atan2(hr - hl, 2 * W) + clamp(-vf * this.steer * 0.004, -0.06, 0.06), 10, dt);
    } else {
      this.pitch = damp(this.pitch, clamp(this.vel.y * 0.03, -0.4, 0.3), 2, dt);
    }
    this.recoil = Math.max(0, this.recoil - dt);

    if (!this.dead) this._collide(dt);
    this._visuals(dt, vf);

    // weapons
    if (ctl && !this.dead) {
      this.aim.copy(ctl.aim);
      this.aimTurret(dt);
      this.fireWeapon(dt, ctl.fire);
      if (ctl.horn && def.siren) this.siren = !this.siren;
    }
    if (this.siren && this.parts.sirenB) {
      const ph = Math.sin(this.time * 12) > 0;
      this.parts.sirenB.visible = ph;
      this.parts.sirenR.visible = !ph;
    }
    this._damageFx(dt);
  }

  _collide(dt) {
    const g = this.game;
    const def = this.def;
    const f = this.forward(new THREE.Vector3()), r = this.right(new THREE.Vector3());
    const hl = this.dims.L / 2, hw = this.dims.W / 2;
    const pts = [[hl, 0], [hl, hw], [hl, -hw], [0, hw], [0, -hw], [-hl, hw], [-hl, -hw], [-hl, 0], [hl * 0.5, hw], [hl * 0.5, -hw]];
    const speed = Math.hypot(this.vel.x, this.vel.z);
    for (let iter = 0; iter < 3; iter++) {
      let hitAny = false;
      for (const [a, b] of pts) {
        const px = this.pos.x + f.x * a + r.x * b, pz = this.pos.z + f.z * a + r.z * b;
        const py = this.pos.y + 1.0;
        const bld = g.buildings.solidAt(px, py, pz);
        if (!bld) continue;
        hitAny = true;
        const n = _v.set(this.pos.x - px, 0, this.pos.z - pz).normalize();
        const vn = this.vel.x * n.x + this.vel.z * n.z;
        if (vn < -0.5) {
          const impact = -vn;
          if (def.heavy && impact > (def.crush ? 3 : 7)) {
            const crush = def.crush || 1;
            const power = clamp(def.mass * impact * 0.0045 * crush, 0.6, 9);
            g.buildings.damageSphere(px - n.x * 1.5, py + 0.5, pz - n.z * 1.5, 2.2 + crush * 0.9, power, { push: 5 + impact * 0.3, mode: 'fly' });
            g.debris.impulse(px, py, pz, 6, impact * 0.08 * crush);
            this.vel.x *= 0.82; this.vel.z *= 0.82;
            this.damage(impact * 0.6 / crush);
            if (g.audio && this.time - (this._crashT || 0) > 0.25) { this._crashT = this.time; g.audio.crash(px, py, pz, Math.min(1, impact / 15)); }
            g.cameraCtl.addShake(0.15);
            continue;
          }
          // bounce
          this.vel.x -= n.x * vn * 1.35;
          this.vel.z -= n.z * vn * 1.35;
          if (impact > 5) {
            this.damage((impact - 5) * (def.heavy ? 1 : 2.2));
            g.fx.sparks(px, py, pz, Math.min(25, impact * 2), impact * 0.5);
            if (impact > 14) g.buildings.addDamage(bld, impact * 0.01);
            if (g.audio && this.time - (this._crashT || 0) > 0.25) { this._crashT = this.time; g.audio.crash(px, py, pz, Math.min(1, impact / 25)); }
            g.cameraCtl.addShake(Math.min(0.8, impact * 0.03));
          }
        }
        this.pos.x += n.x * 0.12;
        this.pos.z += n.z * 0.12;
      }
      if (!hitAny) break;
    }
    // props in the way
    if (speed > 2) {
      const fx = this.pos.x + f.x * hl * 0.8, fz = this.pos.z + f.z * hl * 0.8;
      const hits = g.destruction.sweep(fx, fz, Math.max(1.6, hw + 0.6), this.vel.x, this.vel.z, def.heavy);
      if (hits > 0) {
        const k = Math.max(0.5, 1 - hits * 0.06 / Math.max(1, def.mass / 2));
        this.vel.x *= k; this.vel.z *= k;
        if (!def.heavy) this.damage(hits * 2);
      }
    }
  }

  _visuals(dt, vf) {
    const p = this.parts;
    this.root.position.copy(this.pos);
    this.root.rotation.set(0, 0, 0);
    this.root.rotation.order = 'YZX';
    this.root.rotation.y = this.yaw;
    this.root.rotation.z = this.pitch;
    this.root.rotation.x = -this.roll;
    this.wheelSpin += (vf / 0.4) * dt;
    if (p.wheels) for (const w of p.wheels) {
      w.rotation.set(0, 0, 0);
      w.rotation.order = 'YZX';
      if (w.userData.steer) w.rotation.y = -this.steer * this.def.steer * 0.8;
      w.rotation.z = -this.wheelSpin * (0.4 / (w.userData.r || 0.4));
    }
    if (p.body) {
      this.bob = damp(this.bob, this.onGround ? 0 : 0.05, 5, dt);
      p.body.position.y = Math.sin(this.time * 18) * 0.008 * Math.min(1, Math.abs(vf) / 10) + this.bob;
    }
    if (p.glow) p.glow.material.emissiveIntensity = 2.5 + Math.sin(this.time * 6) * 0.8;
    if (p.core) p.core.scale.setScalar(1 + Math.sin(this.time * 8) * 0.12);
    if (this.def.hover && this.onGround && Math.random() < 0.6) {
      const g = this.game;
      const water = g.terrain.waterLevel;
      const below = this.pos.y - 1;
      if (below < water + 0.5) g.fx.alpha.spawn({ x: this.pos.x + rnd(-2, 2), y: water + 0.2, z: this.pos.z + rnd(-2, 2), vx: rnd(-4, 4), vy: rnd(1, 3), vz: rnd(-4, 4), life: 1.2, size0: 1, size1: 3, c0: [0.85, 0.92, 1, 0.5], c1: [1, 1, 1, 0], frame: PF.SPLASH, grav: 6 });
      else if (Math.random() < 0.3) g.fx.dust(this.pos.x + rnd(-2, 2), this.pos.y - 0.8, this.pos.z + rnd(-2, 2), 1.5, { alpha: 0.2, life: 1.5 });
    }
  }
}

// ======================================================================= plane
export class Plane extends Vehicle {
  constructor(game, def, pos, yaw) {
    super(game, def, pos, yaw);
    this.q = new THREE.Quaternion().setFromAxisAngle(Y, yaw);
    this.speed = def.minSpeed * 1.3;
    this.throttle = 0.55;
    this.onGround = false;
    this.camDist = clamp(this.dims.L * 1.25 + 10, 22, 70);
    this.camHeight = this.dims.H * 0.5 + 2;
    this.propSpin = 0;
  }
  forward(out = new THREE.Vector3()) { return out.copy(X).applyQuaternion(this.q); }
  up(out = new THREE.Vector3()) { return out.copy(Y).applyQuaternion(this.q); }
  rightV(out = new THREE.Vector3()) { return out.copy(Z).applyQuaternion(this.q); }
  camHeading() {
    const f = this.forward(_v);
    return Math.atan2(-f.z, f.x);
  }
  camPitchBias() {
    const f = this.forward(_v);
    return -Math.asin(clamp(f.y, -1, 1)) * 0.6;
  }
  cockpit(pos, quat) {
    const f = this.forward(_v), u = this.up(_v2);
    pos.copy(this.pos).addScaledVector(f, this.dims.L * 0.36).addScaledVector(u, this.dims.H * 0.12 + 0.6);
    quat.copy(this.q).multiply(_q.setFromAxisAngle(Y, -Math.PI / 2));
  }
  speedAbs() { return this.dead ? this.vel.length() : this.speed; }

  update(dt, ctl) {
    const g = this.game, def = this.def;
    this.time += dt;
    this.weaponCd -= dt;
    this.weapon2Cd -= dt;
    if (this.dead) {
      // falling wreck
      this.vel.y -= G * dt;
      this.vel.multiplyScalar(1 - 0.05 * dt);
      this.pos.addScaledVector(this.vel, dt);
      this.q.multiply(_q.setFromAxisAngle(X, dt * 1.5));
      this._place();
      const gy = g.terrain.height(this.pos.x, this.pos.z);
      if (!this.crashed && (this.pos.y < gy + 1 || g.buildings.solidAt(this.pos.x, this.pos.y, this.pos.z))) this._crash(this.pos.clone(), true);
      if (this.crashed) { this.pos.y = Math.max(this.pos.y, gy + 0.5); this.vel.set(0, 0, 0); }
      this._damageFx(dt);
      return;
    }
    const pitchIn = ctl ? ctl.pitch : 0, rollIn = ctl ? ctl.roll : 0, yawIn = ctl ? ctl.yaw : 0;
    if (ctl) this.throttle = clamp(this.throttle + (ctl.thrUp - ctl.thrDown) * 0.45 * dt, 0, 1);
    const f = this.forward(new THREE.Vector3());
    const rv = this.rightV(new THREE.Vector3());
    const minS = def.minSpeed, maxS = def.maxSpeed;
    const target = lerp(minS * 0.75, maxS, this.throttle);
    this.speed += (target - this.speed) * (this.onGround ? 0.25 : 0.35) * dt;
    this.speed -= G * f.y * dt * 0.7;
    this.speed = clamp(this.speed, 0, maxS * 1.3);
    const sf = clamp(this.speed / minS, 0.2, 1.3);
    const turn = def.turn;
    const pitchRate = pitchIn * turn * 0.85 * sf;
    const rollRate = rollIn * turn * 1.7 * sf;
    const yawRate = -yawIn * turn * 0.3 * sf;
    this.q.multiply(_q.setFromAxisAngle(Z, pitchRate * dt));
    this.q.multiply(_q.setFromAxisAngle(X, rollRate * dt));
    this.q.multiply(_q.setFromAxisAngle(Y, yawRate * dt));
    // coordinated turn from bank
    const bank = rv.y; // negative when right wing down
    this.q.premultiply(_q.setFromAxisAngle(Y, bank * turn * 0.9 * dt * sf));
    // auto level roll when no input
    if (!rollIn) {
      const rollAngle = Math.asin(clamp(-rv.y, -1, 1));
      this.q.multiply(_q.setFromAxisAngle(X, -rollAngle * 0.8 * dt));
    }
    // stall
    let sink = 0;
    if (this.speed < minS * 0.7 && !def.vtol && !this.onGround) {
      this.q.multiply(_q.setFromAxisAngle(Z, -0.5 * dt));
      sink = (minS * 0.7 - this.speed) * 0.4;
    }
    this.q.normalize();
    this.forward(f);
    this.vel.copy(f).multiplyScalar(this.speed);
    this.vel.y -= sink;
    if (def.vtol && this.throttle < 0.08 && this.speed < minS) { this.vel.multiplyScalar(0.98); }
    this.pos.addScaledVector(this.vel, dt);
    // ground handling
    const gy = g.terrain.height(this.pos.x, this.pos.z);
    const gear = this.model.gearHeight || 1;
    if (this.pos.y - gear < gy) {
      const up = this.up(new THREE.Vector3());
      const vs = -this.vel.y;
      if (vs < 7 && up.y > 0.85 && this.speed < minS * 1.8 && f.y > -0.25) {
        this.pos.y = gy + gear;
        this.onGround = true;
        // level the aircraft along the ground
        const yawA = Math.atan2(-f.z, f.x);
        const level = new THREE.Quaternion().setFromAxisAngle(Y, yawA);
        if (f.y < 0) this.q.slerp(level, Math.min(1, dt * 4));
        if (this.throttle < 0.3) this.speed = Math.max(0, this.speed - 8 * dt);
        if (Math.random() < 0.3 && this.speed > 20) g.fx.dust(this.pos.x, gy, this.pos.z, 2, { alpha: 0.25 });
      } else {
        this._crash(this.pos.clone());
        return;
      }
    } else this.onGround = false;
    if (this.pos.y < g.terrain.waterLevel + 0.5) { this._crash(this.pos.clone()); return; }
    // buildings
    const L = this.dims.L / 2, W = this.dims.W / 2;
    const probes = [f.clone().multiplyScalar(L), rv.clone().multiplyScalar(W * 0.9), rv.clone().multiplyScalar(-W * 0.9), new THREE.Vector3()];
    for (const pr of probes) {
      const px = this.pos.x + pr.x, py = this.pos.y + pr.y, pz = this.pos.z + pr.z;
      if (g.buildings.solidAt(px, py, pz)) { this._crash(new THREE.Vector3(px, py, pz)); return; }
    }
    // landmarks / bridge pieces rough check
    this._place();
    // weapons
    if (ctl) {
      this.aim.copy(ctl.aim);
      this.fireWeapon(dt, ctl.fire);
      if (ctl.fire2 && this.weapon2Cd <= 0 && def.id === 'fighter') {
        this.weapon2Cd = WEAPONS.mg.cooldown;
        const m = this.pos.clone().addScaledVector(f, L * 0.7);
        g.projectiles.fire('mg', m, this.aim.clone().sub(m).normalize(), this, this.vel);
      }
      if (ctl.fire2 && this.weapon2Cd <= 0 && def.id === 'cargo') {
        this.weapon2Cd = 0.8;
        g.projectiles.fire('bomb', this.pos.clone().add(new THREE.Vector3(0, -3, 0)), new THREE.Vector3(0, -1, 0), this, this.vel);
      }
    } else if (this.beam) this.beam.visible = false;
    // engine visuals
    if (this.parts.burners) for (const b of this.parts.burners) {
      const k = 0.4 + this.throttle * 0.9;
      b.scale.x = k * (0.9 + Math.random() * 0.2);
      b.material.opacity = 0.3 + this.throttle * 0.6;
    }
    if (this.parts.props) {
      this.propSpin += dt * (10 + this.throttle * 40);
      for (const p of this.parts.props) p.rotation.x = this.propSpin;
    }
    // contrails at speed / altitude
    if (this.speed > minS * 1.3 && this.pos.y > 250 && Math.random() < 0.5) {
      for (const s of [-1, 1]) {
        const p = this.pos.clone().addScaledVector(rv, s * W * 0.85);
        g.fx.alpha.spawn({ x: p.x, y: p.y, z: p.z, life: 4, size0: 0.8, size1: 4, c0: [1, 1, 1, 0.35], c1: [1, 1, 1, 0], frame: PF.PUFF, drag: 0.5 });
      }
    }
    this._damageFx(dt);
  }

  _place() {
    this.root.position.copy(this.pos);
    this.root.quaternion.copy(this.q);
  }

  _crash(point, alreadyDead = false) {
    if (this.crashed) return;
    this.crashed = true;
    const g = this.game, def = this.def;
    const r = def.crashRadius, p = def.crashPower * clamp(this.speedAbs() / def.minSpeed, 0.6, 2.2);
    const wasDead = this.dead;
    this.dead = true;
    this.health = 0;
    g.destruction.explode(point.x, point.y, point.z, r, p, { fire: 1, exclude: this });
    // fuel fireball spreading forward
    const f = this.forward(new THREE.Vector3());
    for (let i = 1; i <= 3; i++) {
      const q = point.clone().addScaledVector(f, r * 0.5 * i).add(new THREE.Vector3(rnd(-5, 5), 0, rnd(-5, 5)));
      setTimeout(() => g.destruction.explode(q.x, q.y, q.z, r * 0.55, p * 0.45, { fire: 1, silent: i > 1, exclude: this }), i * 180);
    }
    if (!wasDead) {
      this.root.traverse((o) => {
        if (o.isMesh && o.material.blending === THREE.AdditiveBlending) o.visible = false;
        else if (o.isMesh) o.material = wreckMat();
      });
      g.stats.vehiclesDestroyed++;
      if (g.ui) g.ui.toast(`${def.name}: крушение!`, 'warn');
    }
    this.fire = g.fx.ignite(point.x, point.y, point.z, clamp(this.dims.L * 0.25, 3, 10), 90, this);
    const gy = g.terrain.height(this.pos.x, this.pos.z);
    this.pos.y = Math.max(gy + 0.5, Math.min(this.pos.y, gy + 2));
    this.vel.set(0, 0, 0);
    this.root.scale.setScalar(0.92);
    this._place();
    if (this.beam) this.beam.visible = false;
  }

  destroy() {
    if (this.dead) return;
    this.dead = true;
    this.health = 0;
    const g = this.game;
    g.destruction.explode(this.pos.x, this.pos.y, this.pos.z, 8, 1.2, { fire: 0.6, noDecal: true, exclude: this });
    this.root.traverse((o) => { if (o.isMesh && o.material.blending !== THREE.AdditiveBlending) o.material = wreckMat(); });
    this.vel.copy(this.forward(new THREE.Vector3()).multiplyScalar(this.speed * 0.8));
    g.stats.vehiclesDestroyed++;
    if (g.ui) g.ui.toast(`${this.def.name} подбит!`, 'warn');
  }
}

// ======================================================================= helicopter
export class Heli extends Vehicle {
  constructor(game, def, pos, yaw) {
    super(game, def, pos, yaw);
    this.tiltF = 0;
    this.tiltR = 0;
    this.rotorSpin = 0;
    this.camDist = 24;
    this.camHeight = 4;
    this.onGround = false;
  }
  update(dt, ctl) {
    const g = this.game, def = this.def;
    this.time += dt;
    this.weaponCd -= dt;
    this.weapon2Cd -= dt;
    const f = this.forward(new THREE.Vector3()), r = this.right(new THREE.Vector3());
    if (this.dead) {
      this.vel.y -= G * dt;
      this.yaw += dt * 3;
      this.pos.addScaledVector(this.vel, dt);
      const gy = g.terrain.height(this.pos.x, this.pos.z);
      if (!this.crashed && (this.pos.y < gy + 0.5 || g.buildings.solidAt(this.pos.x, this.pos.y, this.pos.z))) {
        this.crashed = true;
        g.destruction.explode(this.pos.x, this.pos.y, this.pos.z, def.crashRadius, def.crashPower, { fire: 1, exclude: this });
        this.fire = g.fx.ignite(this.pos.x, gy + 1, this.pos.z, 4, 80, this);
      }
      if (this.crashed) { this.pos.y = Math.max(gy + 0.3, Math.min(this.pos.y, gy + 0.5)); this.vel.set(0, 0, 0); }
      this._visuals(dt);
      this._damageFx(dt);
      return;
    }
    const fw = ctl ? ctl.throttle : 0, tr = ctl ? ctl.steer : 0, sr = ctl ? ctl.strafe : 0, up = ctl ? ctl.lift : 0;
    const acc = new THREE.Vector3().addScaledVector(f, fw * 20).addScaledVector(r, sr * 13);
    acc.y = up * 13;
    this.vel.addScaledVector(acc, dt);
    this.vel.x *= Math.exp(-0.55 * dt);
    this.vel.z *= Math.exp(-0.55 * dt);
    this.vel.y *= Math.exp(-1.8 * dt);
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (hs > def.maxSpeed) { this.vel.x *= def.maxSpeed / hs; this.vel.z *= def.maxSpeed / hs; }
    this.yaw -= tr * 1.4 * dt;
    this.pos.addScaledVector(this.vel, dt);
    const gy = Math.max(g.terrain.height(this.pos.x, this.pos.z), g.terrain.waterLevel);
    if (this.pos.y < gy + 0.1) {
      if (this.vel.y < -9) { this.destroy(); return; }
      this.pos.y = gy + 0.1;
      this.vel.y = Math.max(0, this.vel.y);
      this.onGround = true;
      this.vel.x *= 0.9; this.vel.z *= 0.9;
    } else this.onGround = false;
    this.pos.y = Math.min(this.pos.y, 1400);
    // collisions: rotor disc & body
    const probes = [[0, 0, 0], [7.2, 3.8, 0], [-7.2, 3.8, 0], [0, 3.8, 7.2], [0, 3.8, -7.2], [4, 1.5, 0], [-9.5, 2.5, 0]];
    for (const [a, h, b] of probes) {
      const px = this.pos.x + f.x * a + r.x * b, py = this.pos.y + h, pz = this.pos.z + f.z * a + r.z * b;
      const bld = g.buildings.solidAt(px, py, pz);
      if (!bld) continue;
      const sp = this.vel.length();
      if (sp > 14) { this.destroy(); return; }
      const n = _v.set(this.pos.x - px, 0.3, this.pos.z - pz).normalize();
      this.vel.addScaledVector(n, Math.max(4, sp) * 1.2);
      this.damage(10 + sp * 2);
      g.fx.sparks(px, py, pz, 20, 8);
      if (g.audio) g.audio.crash(px, py, pz, 0.6);
      break;
    }
    // weapons
    if (ctl) {
      this.aim.copy(ctl.aim);
      if (ctl.fire && this.weaponCd <= 0) {
        this.weaponCd = WEAPONS.rocket.cooldown;
        this.podSide = -(this.podSide || 1);
        const m = this.pos.clone().addScaledVector(f, 1.2).addScaledVector(r, this.podSide * 2.5).add(new THREE.Vector3(0, 1.35, 0));
        g.projectiles.fire('rocket', m, this.aim.clone().sub(m).normalize(), this, this.vel, this.aim);
      }
      if (ctl.fire2 && this.weapon2Cd <= 0) {
        this.weapon2Cd = WEAPONS.mg.cooldown;
        const m = this.pos.clone().addScaledVector(f, 4).add(new THREE.Vector3(0, 0.9, 0));
        g.projectiles.fire('mg', m, this.aim.clone().sub(m).normalize(), this, this.vel);
      }
    }
    // tilt visuals
    this.tiltF = damp(this.tiltF, -fw * 0.22 - (ctl ? 0 : 0), 3, dt);
    this.tiltR = damp(this.tiltR, sr * 0.2 + tr * 0.08, 3, dt);
    if (this.pos.y - gy < 18 && Math.random() < 0.5) {
      const water = g.terrain.waterLevel >= gy - 0.2;
      const a = Math.random() * 6.28, d = rnd(3, 10);
      if (water) g.fx.alpha.spawn({ x: this.pos.x + Math.cos(a) * d, y: gy + 0.2, z: this.pos.z + Math.sin(a) * d, vx: Math.cos(a) * 8, vy: 1.5, vz: Math.sin(a) * 8, life: 1.5, size0: 1.5, size1: 4, c0: [0.85, 0.92, 1, 0.4], c1: [1, 1, 1, 0], frame: PF.SPLASH });
      else g.fx.dust(this.pos.x + Math.cos(a) * d, gy + 0.3, this.pos.z + Math.sin(a) * d, 2.5, { vx: Math.cos(a) * 9, vz: Math.sin(a) * 9, vy: 0.5, life: 2, alpha: 0.3 });
    }
    this._visuals(dt);
    this._damageFx(dt);
  }
  _visuals(dt) {
    this.root.position.copy(this.pos);
    this.root.rotation.order = 'YXZ';
    this.root.rotation.set(this.tiltR, this.yaw, this.tiltF);
    this.rotorSpin += dt * (this.dead && this.crashed ? 0 : 28);
    if (this.parts.rotor) this.parts.rotor.rotation.y = this.rotorSpin;
    if (this.parts.tailRotor) this.parts.tailRotor.rotation.z = this.rotorSpin * 1.6;
  }
  cockpit(pos, quat) {
    const f = this.forward(_v);
    pos.copy(this.pos).addScaledVector(f, 2.3).add(_v2.set(0, 2.5, 0));
    quat.setFromEuler(new THREE.Euler(this.tiltR * 0.5, this.yaw - Math.PI / 2, 0, 'YXZ'));
    quat.multiply(_q.setFromAxisAngle(X, -this.tiltF * 0.6 - 0.12));
  }
  destroy() {
    if (this.dead) return;
    this.dead = true;
    this.health = 0;
    const g = this.game;
    g.fx.explosion(this.pos.x, this.pos.y + 2, this.pos.z, 6);
    if (g.audio) g.audio.explosion(this.pos.x, this.pos.y, this.pos.z, 0.5);
    this.root.traverse((o) => { if (o.isMesh) o.material = wreckMat(); });
    g.stats.vehiclesDestroyed++;
    if (g.ui) g.ui.toast(`${this.def.name} падает!`, 'warn');
  }
}

// ======================================================================= manager
export class VehicleManager {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.player = null;
    this.max = 14;
  }

  spawn(id, at = null, yaw = null) {
    const g = this.game;
    const def = vehicleDef(id);
    if (!def) return null;
    const cam = g.cameraCtl;
    let pos;
    this._spawnYaw = undefined;
    if (at) pos = at.clone();
    else {
      const base = cam.mode === 'top' ? cam.target.clone() : this.player ? this.player.pos.clone() : cam.focus.clone();
      if (this.player && cam.mode !== 'top') base.add(this.player.forward(new THREE.Vector3()).multiplyScalar(25));
      pos = this.findSpawnSpot(base, def);
    }
    if (yaw === null) yaw = def.cat === 'ground' && this._spawnYaw !== undefined ? this._spawnYaw : cam.mode === 'top' ? cam.yaw + Math.PI / 2 : this.player ? this.player.yaw : 0;
    let v;
    if (def.cat === 'plane') {
      pos.y = Math.max(pos.y, g.terrain.height(pos.x, pos.z)) + (def.id === 'exp' ? 90 : 160);
      v = new Plane(g, def, pos, yaw);
    } else if (def.cat === 'heli') {
      pos.y = g.terrain.height(pos.x, pos.z) + 45;
      v = new Heli(g, def, pos, yaw);
    } else {
      pos.y = g.terrain.height(pos.x, pos.z) + 0.5;
      v = new GroundVehicle(g, def, pos, yaw);
    }
    v.update(0.001, null);
    this.list.push(v);
    // remove oldest if over budget
    while (this.list.length > this.max) {
      const old = this.list.find((x) => x !== v && x !== this.player) || this.list[0];
      this.remove(old);
    }
    this.possess(v);
    if (g.audio) g.audio.setEngine(v);
    return v;
  }

  findSpawnSpot(base, def) {
    const g = this.game;
    const p = base.clone();
    if (def.cat !== 'ground') return p;
    // look for a free spot near the requested point (prefer roads)
    let best = null, bestD = Infinity;
    const roads = g.city.roads;
    for (const e of roads.edges) {
      if (e.type === 'pedestrian' && def.mass > 3) continue;
      const A = roads.nodes[e.a], B = roads.nodes[e.b];
      const dx = B.x - A.x, dz = B.z - A.z;
      const t = clamp(((p.x - A.x) * dx + (p.z - A.z) * dz) / (dx * dx + dz * dz), 0.1, 0.9);
      const x = A.x + dx * t, z = A.z + dz * t;
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < bestD) { bestD = d; best = { x, z, yaw: Math.atan2(-dz, dx) }; }
    }
    if (best && bestD < 120 && !g.buildings.solidAt(best.x, g.terrain.height(best.x, best.z) + 1, best.z)) {
      p.set(best.x, 0, best.z);
      this._spawnYaw = best.yaw;
    }
    return p;
  }

  possess(v) {
    this.player = v;
    const cam = this.game.cameraCtl;
    cam.setFollow(v);
    if (v && (cam.mode === 'top' || cam.mode === 'free')) cam.setMode('third');
    if (this.game.ui) this.game.ui.onVehicleChanged(v);
    if (this.game.audio) this.game.audio.setEngine(v);
  }

  cycle() {
    const alive = this.list.filter((v) => !v.removed);
    if (!alive.length) return;
    const i = alive.indexOf(this.player);
    this.possess(alive[(i + 1) % alive.length]);
  }

  leave() {
    this.player = null;
    const cam = this.game.cameraCtl;
    cam.setFollow(null);
    if (cam.mode === 'third' || cam.mode === 'first') cam.setMode('top');
    if (this.game.ui) this.game.ui.onVehicleChanged(null);
    if (this.game.audio) this.game.audio.setEngine(null);
  }

  remove(v) {
    v.dispose();
    this.list = this.list.filter((x) => x !== v);
    if (this.player === v) this.leave();
  }

  resetPlayer() {
    const v = this.player;
    if (!v) return;
    if (v.dead) {
      const id = v.def.id;
      const p = v.pos.clone();
      this.remove(v);
      this.spawn(id, this.findSpawnSpot(p, v.def));
      return;
    }
    if (v instanceof GroundVehicle) {
      v.pos.y = this.game.terrain.height(v.pos.x, v.pos.z) + 1.5;
      v.vel.set(0, 0, 0);
      v.pitch = v.roll = 0;
      // nudge out of buildings
      for (let i = 0; i < 40 && this.game.buildings.solidAt(v.pos.x, v.pos.y + 1, v.pos.z); i++) v.pos.x += 2;
    } else if (v instanceof Plane) {
      v.pos.y = Math.max(v.pos.y, this.game.terrain.height(v.pos.x, v.pos.z) + 150);
      const f = v.forward(new THREE.Vector3());
      v.q.setFromAxisAngle(Y, Math.atan2(-f.z, f.x));
      v.speed = v.def.minSpeed * 1.3;
    } else if (v instanceof Heli) {
      v.pos.y += 20;
      v.vel.set(0, 0, 0);
    }
  }

  buildControl(input, rawDt) {
    const g = this.game;
    const cam = g.cameraCtl;
    const k = (c) => input.key(c);
    const v = this.player;
    const ctl = {
      throttle: (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0),
      steer: (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0),
      brake: k('Space'),
      fire: k('KeyF') || (input.mouse.down[0] && cam.mode !== 'top' && !g.ui?.pointerOverUI),
      fire2: k('KeyG'),
      horn: input.wasPressed('KeyH'),
      aim: new THREE.Vector3(),
    };
    if (v instanceof Plane) {
      ctl.pitch = (k('KeyS') || k('ArrowDown') ? 1 : 0) - (k('KeyW') || k('ArrowUp') ? 1 : 0);
      ctl.roll = ctl.steer;
      ctl.yaw = (k('KeyE') ? 1 : 0) - (k('KeyQ') ? 1 : 0);
      ctl.thrUp = k('ShiftLeft') || k('ShiftRight') ? 1 : 0;
      ctl.thrDown = k('KeyZ') || k('ControlLeft') ? 1 : 0;
    } else if (v instanceof Heli) {
      ctl.strafe = (k('KeyE') ? 1 : 0) - (k('KeyQ') ? 1 : 0);
      ctl.lift = (k('Space') ? 1 : 0) - (k('ShiftLeft') || k('KeyC') ? 1 : 0);
      ctl.brake = false;
    }
    // aim point
    if (cam.mode === 'top') {
      const h = g.pickWorld(input.mouse.nx, input.mouse.ny);
      if (h) ctl.aim.copy(h.point);
      else ctl.aim.copy(v.pos).add(v.forward(new THREE.Vector3()).multiplyScalar(100));
    } else {
      this._aimT = (this._aimT || 0) - rawDt;
      if (this._aimT <= 0 || !this._aimPt) {
        this._aimT = 0.05;
        const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(g.camera.quaternion);
        const o = g.camera.position.clone();
        // start the ray past the player vehicle
        const startT = cam.mode === 'third' ? v.camDist * cam.followDist * 0.9 : 2;
        const h = g.raycast(o.clone().addScaledVector(dir, startT), dir, 2500);
        this._aimPt = h ? h.point : o.addScaledVector(dir, 2500);
      }
      ctl.aim.copy(this._aimPt);
    }
    return ctl;
  }

  update(dt, rawDt, input) {
    const g = this.game;
    let ctl = null;
    const camMode = g.cameraCtl.mode;
    if (this.player && !this.player.removed && input.enabled && !g.walker?.active && (camMode === 'third' || camMode === 'first')) {
      ctl = this.buildControl(input, rawDt);
      if (input.wasPressed('KeyR')) this.resetPlayer();
      if (input.wasPressed('Tab')) this.cycle();
    }
    this.aim = ctl ? ctl.aim : null;
    for (const v of this.list) v.update(dt, v === this.player ? ctl : null);
    // vehicle-vehicle collisions
    for (let i = 0; i < this.list.length; i++)
      for (let j = i + 1; j < this.list.length; j++) {
        const a = this.list[i], b = this.list[j];
        if (a.isAircraft && b.isAircraft) continue;
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, dy = b.pos.y - a.pos.y;
        const r = (a.dims.W + b.dims.W) * 0.5 + (a.dims.L + b.dims.L) * 0.15;
        const d = Math.hypot(dx, dz);
        if (d > r || Math.abs(dy) > 4 || d < 1e-3) continue;
        const nx = dx / d, nz = dz / d;
        const rel = (b.vel.x - a.vel.x) * nx + (b.vel.z - a.vel.z) * nz;
        const ma = a.def.mass, mb = b.def.mass;
        if (rel < 0) {
          const j2 = -1.3 * rel / (1 / ma + 1 / mb);
          a.vel.x -= (j2 / ma) * nx; a.vel.z -= (j2 / ma) * nz;
          b.vel.x += (j2 / mb) * nx; b.vel.z += (j2 / mb) * nz;
          const imp = -rel;
          if (imp > 4) {
            a.damage(imp * 3 * mb / (ma + mb));
            b.damage(imp * 3 * ma / (ma + mb));
            g.fx.sparks(a.pos.x + dx / 2, a.pos.y + 0.8, a.pos.z + dz / 2, 15, 6);
            if (g.audio) g.audio.crash(a.pos.x, a.pos.y, a.pos.z, Math.min(1, imp / 20));
          }
        }
        const push = (r - d) / 2;
        a.pos.x -= nx * push * (mb / (ma + mb)) * 2; a.pos.z -= nz * push * (mb / (ma + mb)) * 2;
        b.pos.x += nx * push * (ma / (ma + mb)) * 2; b.pos.z += nz * push * (ma / (ma + mb)) * 2;
      }
    // vehicles push debris
    for (const v of this.list) {
      if (v.isAircraft && !v.onGround) continue;
      const sp = Math.hypot(v.vel.x, v.vel.z);
      if (sp < 1.5) continue;
      const R = v.dims.L * 0.55 + 1;
      for (const p of g.debris.list) {
        if (p.dead) continue;
        const dx = p.pos.x - v.pos.x, dz = p.pos.z - v.pos.z;
        if (Math.abs(dx) > R || Math.abs(dz) > R || Math.abs(p.pos.y - v.pos.y) > 4) continue;
        const d = Math.hypot(dx, dz) + 0.1;
        if (d > R) continue;
        const k = Math.min(3, v.def.mass / Math.max(0.2, p.mass)) * 0.5;
        p.vel.x += (dx / d) * sp * 0.3 * k + v.vel.x * 0.6 * Math.min(1, k);
        p.vel.z += (dz / d) * sp * 0.3 * k + v.vel.z * 0.6 * Math.min(1, k);
        p.vel.y += sp * 0.1 * Math.min(1, k);
        p.sleep = false;
        p.sleepT = 0;
        if (p.mass > v.def.mass * 0.5 && !v.def.heavy) { v.vel.multiplyScalar(0.9); }
      }
    }
    // cleanup wrecks that are far away & old
    for (const v of this.list) if (v.dead) v.deadT += dt;
  }

  hitTest(pos, owner) {
    for (const v of this.list) {
      if (v === owner || v.removed) continue;
      const r = Math.max(v.dims.L, v.dims.W) * 0.45;
      if (pos.distanceToSquared(_v.copy(v.pos).add(_v2.set(0, v.dims.H * 0.4, 0))) < r * r) {
        return v;
      }
    }
    return null;
  }

  blast(x, y, z, r, power, exclude = null) {
    for (const v of this.list) {
      if (v === exclude || v.removed) continue;
      const d = Math.hypot(v.pos.x - x, v.pos.y + 1 - y, v.pos.z - z);
      if (d > r + v.dims.L * 0.3) continue;
      const k = Math.max(0, 1 - d / (r + v.dims.L * 0.3));
      const dmg = power * k * 60 * (v.def.heavy ? 0.6 : 1);
      v.damage(dmg);
      const push = power * k * 14 / Math.sqrt(v.def.mass);
      const n = _v.set(v.pos.x - x, 0, v.pos.z - z).normalize();
      v.vel.addScaledVector(n, push);
      if (!v.isAircraft) { v.vel.y += push * 0.6; v.onGround = false; }
    }
  }

  reset() {
    for (const v of this.list.slice()) this.remove(v);
    this.list = [];
    this.player = null;
  }
}

export { VEHICLES };
