import * as THREE from 'three';

const rnd = (a, b) => a + Math.random() * (b - a);

// Central API every weapon / disaster / vehicle uses to damage the world.
export class Destruction {
  constructor(game) {
    this.game = game;
    this.pendingCarBlasts = [];
  }

  // Explosion at a point. radius in m, power ~ 1 (grenade) .. 30 (asteroid).
  explode(x, y, z, radius, power, opts = {}) {
    const g = this.game;
    g.stats.explosions++;
    if (!opts.noFx) g.fx.explosion(x, y, z, radius * (opts.fxScale ?? 0.6), opts);
    if (g.audio && !opts.silent) g.audio.explosion(x, y, z, Math.min(1.5, radius / 18));
    const cam = g.camera.position;
    const d = Math.hypot(cam.x - x, cam.y - y, cam.z - z);
    g.cameraCtl.addShake(Math.min(2.5, (radius * 3) / Math.max(25, d)));
    const gy = g.terrain.height(x, z);
    const nearGround = y - gy < radius * 0.5;
    if (nearGround && !opts.noDecal) {
      g.fx.decal(x, z, radius * 1.6, 0);
      if (radius > 7 && !opts.noCrater) {
        g.fx.decal(x, z, radius * 0.9, 1);
        g.terrain.deform(x, z, radius * 0.55, Math.min(6, radius * 0.16));
        g.props && this._regroundProps(x, z, radius);
      }
    }
    // buildings
    const cells = g.buildings.damageSphere(x, y, z, radius, power, { push: opts.push ?? 9, fireChance: opts.fire ?? 0.04 });
    g.pieces.damage(x, y, z, radius, power * 1.2);
    this.damageProps(x, y, z, radius * 1.3, power, opts);
    g.debris.impulse(x, y, z, radius * 1.6, power * 0.8);
    if (g.vehicles) g.vehicles.blast(x, y, z, radius * 1.4, power, opts.exclude);
    if (g.traffic) g.traffic.blast(x, y, z, radius * 1.4, power);
    // ignite
    const fires = opts.fire ?? 0.35;
    if (fires > 0 && Math.random() < fires) {
      const n = Math.max(1, Math.round(radius / 8));
      for (let i = 0; i < n; i++) {
        const fx = x + rnd(-0.6, 0.6) * radius, fz = z + rnd(-0.6, 0.6) * radius;
        g.fx.ignite(fx, g.terrain.height(fx, fz) + 0.3, fz, rnd(2, 4) * Math.min(2, radius / 10 + 0.6), rnd(15, 45));
      }
    }
    g.stats.damageUAH += cells * 180000 + radius * 25000;
    return cells;
  }

  _regroundProps(x, z, r) {
    const g = this.game;
    g.props.query(x, z, r * 0.8, (it) => {
      if (it.kind === 'tree') { g.props.treeHide(it); g.stats.treesDestroyed++; }
      else if (it.kind === 'lamp') g.props.lampHide(it);
      else if (it.kind === 'fence') g.props.fenceHide(it);
      else if (it.kind === 'car') { g.props.carHide(it); }
    });
  }

  damageProps(x, y, z, r, power, opts = {}) {
    const g = this.game;
    const P = g.props;
    P.query(x, z, r, (it, d) => {
      const k = 1 - d / r;
      if (Math.abs((it.y ?? 0) - y) > r + 12) return;
      const dx = (it.x - x) / (d + 0.01), dz = (it.z - z) / (d + 0.01);
      const e = power * k;
      if (it.kind === 'tree') {
        if (e > 0.6 || k > 0.55) {
          P.treeHide(it);
          g.debris.spawnTree(it, dx, dz, 4 + e * 3, e > 1.5);
          g.stats.treesDestroyed++;
          if (Math.random() < 0.3 * (opts.fire ?? 0.35)) g.fx.ignite(it.x, it.y + 3, it.z, 2.5, 20);
        } else if (e > 0.2 && !it.burnt) {
          it.burnt = true;
          P.treeSet(it);
        }
      } else if (it.kind === 'lamp') {
        if (e > 0.25) {
          P.lampHide(it);
          g.debris.spawnLamp(it, dx * (3 + e * 4), dz * (3 + e * 4));
          g.fx.sparks(it.x, it.y + it.h, it.z, 10, 6, { color: [0.7, 0.85, 1, 1] });
          g.stats.propsDestroyed++;
        }
      } else if (it.kind === 'fence') {
        if (e > 0.2) {
          P.fenceHide(it);
          g.debris.spawnPlanks(it.x, it.y, it.z, dx * 6 * k, dz * 6 * k);
          g.stats.propsDestroyed++;
        }
      } else if (it.kind === 'car') {
        if (e > 0.35) {
          P.carHide(it);
          const v = new THREE.Vector3(dx * (4 + e * 6), 3 + e * 5, dz * (4 + e * 6));
          it.wreck = true;
          const p = g.debris.spawnCar(it, v);
          g.stats.vehiclesDestroyed++;
          // chain reaction: delayed fuel-tank explosion
          if (Math.random() < 0.55) this.pendingCarBlasts.push({ t: rnd(0.6, 2.5), p });
          if (p) g.fx.ignite(it.x, it.y + 1, it.z, 2.2, rnd(20, 50), p);
        } else if (e > 0.12 && !it.wreck) {
          P.carWreck(it);
          g.fx.ignite(it.x, it.y + 1, it.z, 1.8, rnd(15, 30));
        }
      }
    });
  }

  // Knock props over with a moving body (vehicle, tornado...). Returns slowdown factor.
  sweep(x, z, r, vx, vz, heavy = false) {
    const g = this.game;
    let hits = 0;
    g.props.query(x, z, r, (it) => {
      const sp = Math.hypot(vx, vz);
      if (it.kind === 'tree') {
        if (sp < 4 && !heavy) return;
        g.props.treeHide(it);
        g.debris.spawnTree(it, vx / (sp + 0.1), vz / (sp + 0.1), sp * 0.4);
        g.stats.treesDestroyed++;
        hits += heavy ? 0.2 : 1.5;
      } else if (it.kind === 'lamp') {
        if (sp < 3) return;
        g.props.lampHide(it);
        g.debris.spawnLamp(it, vx * 0.5, vz * 0.5);
        g.fx.sparks(it.x, it.y + 1, it.z, 8, 5);
        if (g.audio) g.audio.thud(it.x, it.y, it.z, 0.5);
        g.stats.propsDestroyed++;
        hits += 0.5;
      } else if (it.kind === 'fence') {
        if (sp < 2) return;
        g.props.fenceHide(it);
        g.debris.spawnPlanks(it.x, it.y, it.z, vx * 0.6, vz * 0.6);
        hits += 0.15;
      } else if (it.kind === 'car') {
        if (sp < 2) return;
        g.props.carHide(it);
        g.debris.spawnCar(it, new THREE.Vector3(vx * 0.8, 1 + sp * 0.15, vz * 0.8));
        if (g.audio) g.audio.crash(it.x, it.y, it.z, Math.min(1, sp / 25));
        g.fx.sparks(it.x, it.y + 0.6, it.z, 12, 6);
        hits += heavy ? 0.3 : 2.5;
      }
    });
    return hits;
  }

  update(dt) {
    for (let i = this.pendingCarBlasts.length - 1; i >= 0; i--) {
      const c = this.pendingCarBlasts[i];
      c.t -= dt;
      if (c.t <= 0) {
        this.pendingCarBlasts.splice(i, 1);
        if (c.p && !c.p.dead) this.explode(c.p.pos.x, c.p.pos.y, c.p.pos.z, 7, 1.2, { fire: 0.8, noCrater: true });
      }
    }
  }

  reset() { this.pendingCarBlasts.length = 0; }
}
