import * as THREE from 'three';
import { PF } from '../fx/Particles.js';

const rnd = (a, b) => a + Math.random() * (b - a);

export const WEAPONS = {
  shell: { name: 'Снаряд', speed: 190, grav: 4, radius: 9, power: 2.6, cooldown: 1.6, trail: 'smoke', color: [1, 0.8, 0.4], sound: 'cannon' },
  autocannon: { name: 'Автопушка', speed: 230, grav: 2, radius: 3.5, power: 0.9, cooldown: 0.14, trail: 'tracer', color: [1, 0.9, 0.5], sound: 'gun' },
  rocket: { name: 'НУР', speed: 110, accel: 60, grav: 0.5, radius: 8, power: 2.2, cooldown: 0.28, trail: 'smoke', color: [1, 0.7, 0.3], sound: 'rocket' },
  missile: { name: 'Ракета', speed: 170, accel: 90, grav: 0, radius: 12, power: 3.4, cooldown: 0.7, trail: 'smoke', color: [1, 0.75, 0.35], sound: 'rocket', homing: true },
  bomb: { name: 'Авиабомба', speed: 0, grav: 9.8, radius: 20, power: 5, cooldown: 0.5, trail: 'none', color: [1, 0.7, 0.3], sound: 'drop', inherit: true },
  plasma: { name: 'Плазма', speed: 150, grav: 0, radius: 8, power: 2.6, cooldown: 0.35, trail: 'plasma', color: [0.3, 0.8, 1], sound: 'plasma', fxColor: [0.4, 0.85, 1] },
  mg: { name: 'Пулемёт', speed: 300, grav: 1, radius: 1.6, power: 0.45, cooldown: 0.07, trail: 'tracer', color: [1, 0.85, 0.4], sound: 'gun' },
  water: { name: 'Водомёт', continuous: true, cooldown: 0.03 },
  laser: { name: 'Лазер', continuous: true, cooldown: 0.12, radius: 4.5, power: 1.4 },
  pulse: { name: 'Импульс', cooldown: 1.2, radius: 26, power: 1.6 },
};

export class Projectiles {
  constructor(game) {
    this.game = game;
    this.list = [];
    const g = new THREE.CylinderGeometry(0.12, 0.12, 1, 6).rotateZ(Math.PI / 2);
    this.meshes = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0x3d4146, roughness: 0.4, metalness: 0.8 }), 300);
    this.meshes.count = 0;
    this.meshes.frustumCulled = false;
    game.scene.add(this.meshes);
    const bg = new THREE.CylinderGeometry(0.35, 0.35, 1, 8).rotateZ(Math.PI / 2);
    this.bombs = new THREE.InstancedMesh(bg, new THREE.MeshStandardMaterial({ color: 0x3a3f36, roughness: 0.6, metalness: 0.5 }), 100);
    this.bombs.count = 0;
    this.bombs.frustumCulled = false;
    game.scene.add(this.bombs);
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
  }

  fire(type, pos, dir, owner, inheritVel = null, target = null) {
    const w = WEAPONS[type];
    const vel = dir.clone().normalize().multiplyScalar(w.speed);
    if (inheritVel) vel.add(inheritVel);
    this.list.push({ type, w, pos: pos.clone(), vel, owner, life: type === 'bomb' ? 30 : 6, age: 0, target: target ? target.clone() : null, trailT: 0 });
    const fx = this.game.fx;
    if (type !== 'bomb') {
      fx.add.spawn({ x: pos.x, y: pos.y, z: pos.z, life: 0.08, size0: type === 'mg' || type === 'autocannon' ? 1.2 : 3, size1: 0.5, c0: [...(w.fxColor || [1, 0.8, 0.4]), 1], c1: [1, 0.5, 0.1, 0], frame: PF.GLOW });
      if (type === 'shell') for (let i = 0; i < 6; i++) fx.smoke(pos.x, pos.y, pos.z, 2, { vy: rnd(0.5, 2), life: rnd(2, 4), dark: 0.55, alpha: 0.45 });
    }
    if (this.game.audio) this.game.audio.weapon(w.sound || type, pos);
  }

  update(dt) {
    const g = this.game;
    const fx = g.fx;
    let ni = 0, nb = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.age += dt;
      const w = p.w;
      if (w.accel) p.vel.addScaledVector(p.vel.clone().normalize(), w.accel * dt);
      if (w.homing && p.target && p.age > 0.15) {
        const want = p.target.clone().sub(p.pos).normalize().multiplyScalar(p.vel.length());
        p.vel.lerp(want, Math.min(1, dt * 3));
      }
      p.vel.y -= (w.grav || 0) * dt;
      const steps = Math.max(1, Math.ceil((p.vel.length() * dt) / 3));
      let hit = null;
      const sub = dt / steps;
      for (let s = 0; s < steps && !hit; s++) {
        p.pos.addScaledVector(p.vel, sub);
        const gy = g.terrain.height(p.pos.x, p.pos.z);
        if (p.pos.y <= gy) hit = 'ground';
        else if (p.pos.y <= g.terrain.waterLevel) hit = 'water';
        else if (g.buildings.solidAt(p.pos.x, p.pos.y, p.pos.z)) hit = 'building';
        else if (g.vehicles && g.vehicles.hitTest(p.pos, p.owner)) hit = 'vehicle';
        else if (g.traffic && g.traffic.hitTest(p.pos)) hit = 'vehicle';
      }
      // trails
      p.trailT -= dt;
      if (p.trailT <= 0) {
        p.trailT = w.trail === 'tracer' ? 0.0 : 0.02;
        if (w.trail === 'smoke') {
          fx.smoke(p.pos.x, p.pos.y, p.pos.z, 1.1, { vy: 0.3, spread: 0.3, life: rnd(2.5, 4), dark: 0.75, alpha: 0.45, grow: 2.5 });
          fx.add.spawn({ x: p.pos.x, y: p.pos.y, z: p.pos.z, life: 0.1, size0: 1.4, size1: 0.4, c0: [1, 0.7, 0.3, 1], c1: [1, 0.3, 0.1, 0], frame: PF.GLOW });
        } else if (w.trail === 'plasma') {
          fx.add.spawn({ x: p.pos.x, y: p.pos.y, z: p.pos.z, life: 0.25, size0: 2.2, size1: 0.5, c0: [0.4, 0.85, 1, 1], c1: [0.1, 0.3, 1, 0], frame: PF.GLOW });
        } else if (w.trail === 'tracer') {
          fx.add.spawn({ x: p.pos.x, y: p.pos.y, z: p.pos.z, vx: p.vel.x * 0.02, vy: p.vel.y * 0.02, vz: p.vel.z * 0.02, life: 0.06, size0: 0.35, size1: 0.2, c0: [1, 0.85, 0.4, 1], c1: [1, 0.6, 0.2, 0], frame: PF.SPARK, stretch: 3 });
        }
      }
      if (hit || p.age > p.life) {
        this.list.splice(i, 1);
        if (hit) this.impact(p, hit);
        continue;
      }
      if (p.type === 'bomb') {
        this._q.setFromUnitVectors(new THREE.Vector3(1, 0, 0), p.vel.clone().normalize());
        this._m.compose(p.pos, this._q, new THREE.Vector3(2.2, 1, 1));
        this.bombs.setMatrixAt(nb++, this._m);
      } else if (p.type !== 'plasma' && p.type !== 'mg' && p.type !== 'autocannon') {
        this._q.setFromUnitVectors(new THREE.Vector3(1, 0, 0), p.vel.clone().normalize());
        this._m.compose(p.pos, this._q, new THREE.Vector3(p.type === 'shell' ? 0.8 : 2.2, 1, 1));
        this.meshes.setMatrixAt(ni++, this._m);
      }
    }
    this.meshes.count = ni;
    this.bombs.count = nb;
    this.meshes.instanceMatrix.needsUpdate = true;
    this.bombs.instanceMatrix.needsUpdate = true;
  }

  impact(p, hit) {
    const g = this.game;
    const w = p.w;
    const pos = p.pos;
    if (hit === 'water') {
      for (let i = 0; i < 14; i++) g.fx.alpha.spawn({ x: pos.x, y: g.terrain.waterLevel, z: pos.z, vx: rnd(-3, 3), vy: rnd(6, 16) * (w.radius / 8), vz: rnd(-3, 3), life: rnd(1, 2), size0: 1.2, size1: 3, c0: [0.85, 0.9, 0.95, 0.8], c1: [1, 1, 1, 0], frame: PF.SPLASH, grav: 9.8 });
      if (g.audio) g.audio.splash(pos.x, pos.y, pos.z, w.radius / 10);
      if (w.radius > 6) g.destruction.explode(pos.x, pos.y, pos.z, w.radius * 0.6, w.power * 0.5, { noDecal: true, fire: 0 });
      return;
    }
    if (p.type === 'mg' || p.type === 'autocannon') {
      g.fx.sparks(pos.x, pos.y, pos.z, 5, 6);
      g.fx.dust(pos.x, pos.y, pos.z, 1.2, { life: 1.5, alpha: 0.35 });
      g.buildings.damageSphere(pos.x, pos.y, pos.z, w.radius, w.power, { push: 4 });
      g.destruction.damageProps(pos.x, pos.y, pos.z, w.radius, w.power * 0.8, { fire: 0.05 });
      if (g.vehicles) g.vehicles.blast(pos.x, pos.y, pos.z, w.radius, w.power * 0.6);
      if (g.traffic) g.traffic.blast(pos.x, pos.y, pos.z, w.radius, w.power * 0.6);
      g.pieces.damage(pos.x, pos.y, pos.z, w.radius, w.power);
      if (p.type === 'autocannon' && Math.random() < 0.3) g.fx.decal(pos.x, pos.z, 1.5, 0);
      if (g.audio && Math.random() < 0.3) g.audio.thud(pos.x, pos.y, pos.z, 0.25);
      return;
    }
    g.destruction.explode(pos.x, pos.y, pos.z, w.radius, w.power, { fire: p.type === 'bomb' ? 0.7 : 0.4, color: w.fxColor });
  }

  reset() { this.list.length = 0; this.meshes.count = 0; this.bombs.count = 0; }
}
