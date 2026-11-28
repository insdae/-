import * as THREE from 'three';
import { createParticleSystems, PF } from './Particles.js';
import { RNG, clamp } from '../core/utils.js';

const rnd = (a, b) => a + Math.random() * (b - a);

function decalAtlas() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S * 2;
  const ctx = c.getContext('2d');
  const rng = new RNG(9);
  // 0 scorch
  ctx.save(); ctx.translate(0, 0);
  for (let i = 0; i < 40; i++) {
    const r = rng.range(30, 110), x = 128 + rng.range(-40, 40), y = 128 + rng.range(-40, 40);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(10,8,6,0.35)');
    g.addColorStop(1, 'rgba(10,8,6,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  }
  ctx.restore();
  // 1 crater
  ctx.save(); ctx.translate(S, 0);
  let g = ctx.createRadialGradient(128, 128, 10, 128, 128, 128);
  g.addColorStop(0, 'rgba(25,20,16,0.95)');
  g.addColorStop(0.45, 'rgba(45,38,30,0.9)');
  g.addColorStop(0.7, 'rgba(80,68,55,0.6)');
  g.addColorStop(1, 'rgba(60,50,40,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 300; i++) {
    const a = rng.range(0, 6.28), r = rng.range(60, 125);
    ctx.fillStyle = `rgba(${rng.range(40, 90) | 0},${rng.range(35, 75) | 0},${rng.range(30, 60) | 0},0.7)`;
    ctx.fillRect(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, rng.range(2, 6), rng.range(2, 6));
  }
  ctx.restore();
  // 2 crack
  ctx.save(); ctx.translate(0, S);
  ctx.strokeStyle = 'rgba(15,12,10,0.95)';
  ctx.lineCap = 'round';
  const crack = (x, y, a, len, w, depth) => {
    if (depth <= 0 || len < 6) return;
    ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(x, y);
    let cx = x, cy = y;
    for (let i = 0; i < 6; i++) { a += rng.range(-0.4, 0.4); cx += Math.cos(a) * len / 6; cy += Math.sin(a) * len / 6; ctx.lineTo(cx, cy); }
    ctx.stroke();
    if (rng.chance(0.8)) crack(cx, cy, a + rng.range(-0.8, 0.8), len * 0.7, w * 0.7, depth - 1);
    if (rng.chance(0.5)) crack(cx, cy, a + rng.range(-1.2, 1.2), len * 0.5, w * 0.6, depth - 1);
  };
  crack(10, 128, 0, 120, 7, 5);
  crack(246, 128, Math.PI, 110, 6, 4);
  ctx.restore();
  // 3 burn / ash
  ctx.save(); ctx.translate(S, S);
  for (let i = 0; i < 70; i++) {
    const r = rng.range(20, 70), x = 128 + rng.range(-60, 60), y = 128 + rng.range(-60, 60);
    const gg = ctx.createRadialGradient(x, y, 0, x, y, r);
    gg.addColorStop(0, 'rgba(20,18,16,0.25)');
    gg.addColorStop(1, 'rgba(20,18,16,0)');
    ctx.fillStyle = gg; ctx.fillRect(0, 0, S, S);
  }
  ctx.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Effects {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    const ps = createParticleSystems(this.scene);
    this.alpha = ps.alpha;
    this.add = ps.add;
    this.fires = [];
    this.lightReq = [];
    this.lights = [];
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight(0xffaa55, 0, 120, 1.6);
      l.castShadow = false;
      this.scene.add(l);
      this.lights.push(l);
    }
    // decals
    const dg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const uvA = new THREE.InstancedBufferAttribute(new Float32Array(2500 * 2), 2);
    dg.setAttribute('aTile', uvA);
    const dm = new THREE.MeshLambertMaterial({ map: decalAtlas(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16 });
    dm.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aTile;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vMapUv * 0.5 + aTile * 0.5;');
    };
    dm.customProgramCacheKey = () => 'decal-v1';
    this.decals = new THREE.InstancedMesh(dg, dm, 2500);
    this.decals.count = 0;
    this.decals.frustumCulled = false;
    this.decals.renderOrder = 3;
    this.decals.receiveShadow = true;
    this.decalTile = uvA;
    this.decalN = 0;
    this.scene.add(this.decals);
    // shockwave rings
    this.rings = [];
    const rg = new THREE.RingGeometry(0.85, 1, 64).rotateX(-Math.PI / 2);
    this.ringGeo = rg;
    this.budget = { dust: 0, glass: 0 };
    this.spawnScale = 1;
  }

  // ------------------------------------------------------------ primitives
  smoke(x, y, z, size, opts = {}) {
    const dark = opts.dark ?? 0.25;
    const c = opts.color || [dark, dark * 0.97, dark * 0.95];
    this.alpha.spawn({
      x, y, z, vx: rnd(-1, 1) * (opts.spread ?? 1), vy: opts.vy ?? rnd(2, 5), vz: rnd(-1, 1) * (opts.spread ?? 1),
      life: opts.life ?? rnd(5, 9), size0: size * 0.6, size1: size * (opts.grow ?? 2.4), rotV: rnd(-0.3, 0.3),
      c0: [c[0], c[1], c[2], opts.alpha ?? 0.55], c1: [c[0] * 1.1, c[1] * 1.1, c[2] * 1.1, 0], frame: Math.random() < 0.5 ? PF.PUFF3 : PF.PUFF2,
      drag: opts.drag ?? 0.35, wind: 1, fadeIn: 0.08,
    });
  }

  dust(x, y, z, size, opts = {}) {
    const c = opts.color || [0.62, 0.58, 0.52];
    this.alpha.spawn({
      x, y, z, vx: opts.vx ?? rnd(-3, 3), vy: opts.vy ?? rnd(0.5, 2.5), vz: opts.vz ?? rnd(-3, 3), life: opts.life ?? rnd(4, 8),
      size0: size * 0.5, size1: size * (opts.grow ?? 2.2), rotV: rnd(-0.2, 0.2),
      c0: [c[0], c[1], c[2], opts.alpha ?? 0.5], c1: [c[0], c[1], c[2], 0], frame: Math.random() < 0.5 ? PF.PUFF : PF.PUFF2, drag: 0.6, wind: 1, fadeIn: 0.1,
    });
  }

  flame(x, y, z, size, opts = {}) {
    this.add.spawn({
      x: x + rnd(-0.3, 0.3) * size, y, z: z + rnd(-0.3, 0.3) * size, vx: rnd(-0.6, 0.6), vy: opts.vy ?? rnd(2, 5), vz: rnd(-0.6, 0.6),
      life: opts.life ?? rnd(0.5, 1.1), size0: size * 0.9, size1: size * 0.25, rotV: rnd(-1, 1),
      c0: opts.c0 || [1.0, 0.55, 0.18, 0.9], c1: opts.c1 || [0.7, 0.12, 0.02, 0], frame: PF.FLAME, drag: 0.4, wind: 0.6,
    });
  }

  sparks(x, y, z, n, speed = 12, opts = {}) {
    for (let i = 0; i < n * this.spawnScale; i++) {
      const a = Math.random() * 6.28, u = Math.random() * 1.2 - 0.2;
      const s = speed * rnd(0.4, 1);
      this.add.spawn({
        x, y, z, vx: Math.cos(a) * s * (1 - Math.abs(u) * 0.5), vy: u * s + 3, vz: Math.sin(a) * s * (1 - Math.abs(u) * 0.5),
        life: rnd(0.4, 1.4), size0: opts.size ?? 0.25, size1: 0.05, c0: opts.color || [1, 0.75, 0.35, 1], c1: [1, 0.3, 0.05, 0],
        frame: PF.SPARK, grav: 9.8, drag: 0.3, stretch: 1,
      });
    }
  }

  chips(x, y, z, n, speed = 10, color = [0.3, 0.28, 0.25]) {
    for (let i = 0; i < n * this.spawnScale; i++) {
      const a = Math.random() * 6.28;
      const s = speed * rnd(0.3, 1);
      this.alpha.spawn({
        x, y, z, vx: Math.cos(a) * s, vy: rnd(0.3, 1.2) * s, vz: Math.sin(a) * s, life: rnd(1.5, 3.5), size0: rnd(0.15, 0.5), size1: 0.1,
        rotV: rnd(-8, 8), c0: [color[0], color[1], color[2], 1], c1: [color[0], color[1], color[2], 0.6], frame: PF.CHIP, grav: 9.8, drag: 0.1,
      });
    }
  }

  glass(x, y, z, n, out = null) {
    for (let i = 0; i < n * this.spawnScale; i++) {
      const vx = out ? out.x * rnd(2, 6) + rnd(-1.5, 1.5) : rnd(-3, 3);
      const vz = out ? out.z * rnd(2, 6) + rnd(-1.5, 1.5) : rnd(-3, 3);
      this.alpha.spawn({
        x: x + rnd(-1, 1), y: y + rnd(-1, 1), z: z + rnd(-1, 1), vx, vy: rnd(-1, 2), vz, life: rnd(1.5, 3), size0: rnd(0.08, 0.22), size1: 0.06,
        rotV: rnd(-12, 12), c0: [0.85, 0.92, 1.0, 0.9], c1: [0.8, 0.9, 1, 0.5], frame: PF.SHARD, grav: 9.8, drag: 0.05,
      });
    }
  }

  ring(x, y, z, r1, life = 0.6, color = [1, 0.85, 0.6]) {
    this.add.spawn({ x, y: y + 1, z, life, size0: r1 * 0.1, size1: r1 * 2, rot: 0, c0: [color[0], color[1], color[2], 0.8], c1: [color[0], color[1], color[2], 0], frame: PF.RING });
  }

  decal(x, z, size, tile, rot = Math.random() * 6.28, color = [1, 1, 1]) {
    const i = this.decalN % 2500;
    this.decalN++;
    this.decals.count = Math.min(2500, this.decalN);
    const y = this.game.terrain.height(x, z) + 0.12;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot), new THREE.Vector3(size, 1, size));
    this.decals.setMatrixAt(i, m);
    this.decals.setColorAt(i, new THREE.Color(color[0], color[1], color[2]));
    this.decalTile.setXY(i, tile % 2, tile < 2 ? 1 : 0);
    this.decals.instanceMatrix.needsUpdate = true;
    this.decals.instanceColor.needsUpdate = true;
    this.decalTile.needsUpdate = true;
  }

  light(x, y, z, intensity, dist, life, color = 0xffaa55) {
    this.lightReq.push({ x, y, z, intensity, dist, life, t: 0, color: new THREE.Color(color) });
  }

  // ------------------------------------------------------------ fire
  ignite(x, y, z, size = 3, life = 40, attach = null) {
    if (this.fires.length > 260) return null;
    for (const f of this.fires) {
      if (Math.abs(f.x - x) < size * 0.6 && Math.abs(f.z - z) < size * 0.6 && Math.abs(f.y - y) < size) {
        f.life = Math.max(f.life, life);
        f.size = Math.max(f.size, size);
        return f;
      }
    }
    const f = { x, y, z, size, life, t: 0, attach, emit: 0, smokeT: 0, intensity: 1 };
    this.fires.push(f);
    return f;
  }

  extinguish(x, z, r, amount) {
    for (const f of this.fires) {
      if (Math.hypot(f.x - x, f.z - z) < r) {
        f.life -= amount;
        f.intensity = Math.max(0.2, f.intensity - amount * 0.05);
        if (Math.random() < 0.3) this.alpha.spawn({ x: f.x, y: f.y + 1, z: f.z, vy: 3, life: 2.5, size0: f.size, size1: f.size * 3, c0: [0.9, 0.9, 0.92, 0.5], c1: [1, 1, 1, 0], frame: PF.PUFF, drag: 0.4, wind: 1 });
      }
    }
  }

  // ------------------------------------------------------------ composite events
  explosion(x, y, z, radius, opts = {}) {
    const g = this.game;
    const big = radius > 25;
    const n = Math.min(60, 10 + radius * 1.6) * this.spawnScale;
    const col = opts.color || null;
    // flash
    this.add.spawn({ x, y: y + 1, z, life: 0.25 + radius * 0.006, size0: radius * 1.6, size1: radius * 2.6, c0: col ? [...col, 1] : [1, 0.85, 0.6, 1], c1: [1, 0.5, 0.2, 0], frame: PF.GLOW });
    // fireball
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, u = Math.random();
      const s = radius * rnd(0.6, 1.7);
      this.add.spawn({
        x: x + rnd(-0.2, 0.2) * radius, y: y + rnd(0, 0.4) * radius, z: z + rnd(-0.2, 0.2) * radius,
        vx: Math.cos(a) * s * (1 - u * 0.6), vy: s * (0.25 + u * 0.9), vz: Math.sin(a) * s * (1 - u * 0.6),
        life: rnd(0.5, 1.2) + radius * 0.012, size0: radius * rnd(0.35, 0.6), size1: radius * rnd(0.15, 0.3), rotV: rnd(-2, 2),
        c0: col ? [col[0], col[1], col[2], 0.95] : [1.0, rnd(0.55, 0.75), 0.25, 0.95], c1: [0.6, 0.12, 0.02, 0], frame: PF.FLAME, drag: 2.2,
      });
    }
    // smoke column
    for (let i = 0; i < n * 0.8; i++) {
      const a = Math.random() * 6.28;
      const s = radius * rnd(0.2, 0.9);
      this.alpha.spawn({
        x: x + rnd(-0.3, 0.3) * radius, y: y + rnd(0, 0.5) * radius, z: z + rnd(-0.3, 0.3) * radius,
        vx: Math.cos(a) * s, vy: rnd(1.5, 4.5) + radius * 0.12, vz: Math.sin(a) * s, life: rnd(6, 12) + radius * 0.1,
        size0: radius * 0.5, size1: radius * rnd(1.4, 2.4), rotV: rnd(-0.3, 0.3),
        c0: [0.16, 0.14, 0.13, 0.75], c1: [0.32, 0.31, 0.3, 0], frame: PF.PUFF3, drag: 1.6, wind: 1, fadeIn: 0.12,
      });
    }
    // ground dust ring
    const gy = g.terrain.height(x, z);
    if (y - gy < radius) {
      for (let i = 0; i < n * 0.6; i++) {
        const a = Math.random() * 6.28;
        const s = radius * rnd(0.6, 1.4);
        this.dust(x + Math.cos(a) * radius * 0.3, gy + 1, z + Math.sin(a) * radius * 0.3, radius * 0.45,
          { vx: Math.cos(a) * s, vy: rnd(0.5, 2), vz: Math.sin(a) * s, life: rnd(4, 8), color: [0.5, 0.46, 0.4], alpha: 0.5 });
      }
      this.ring(x, gy, z, radius * 1.8, 0.5 + radius * 0.01);
    }
    this.sparks(x, y, z, Math.min(40, 8 + radius), radius * 1.2);
    this.chips(x, y, z, Math.min(30, 6 + radius * 0.8), radius * 1.1);
    this.light(x, y + radius * 0.5, z, 30 + radius * 6, radius * 8, 0.35 + radius * 0.01, col ? new THREE.Color(...col).getHex() : 0xffa040);
    if (big && y - gy < radius * 0.8) {
      // rising mushroom stem for very large blasts
      for (let i = 0; i < 18; i++) {
        this.alpha.spawn({
          x: x + rnd(-1, 1) * radius * 0.2, y: gy + radius * 0.3, z: z + rnd(-1, 1) * radius * 0.2, vx: rnd(-1, 1), vy: rnd(8, 16), vz: rnd(-1, 1),
          life: rnd(10, 18), size0: radius * 0.5, size1: radius * 1.8, c0: [0.35, 0.3, 0.26, 0.6], c1: [0.5, 0.48, 0.46, 0], frame: PF.PUFF3, drag: 0.3, wind: 0.6, fadeIn: 0.1,
        });
      }
    }
  }

  // ------------------------------------------------------------ building hooks
  cellBreak(pos, size, mode, fireChance) {
    if (this.budget.dust > 0) {
      this.budget.dust -= 1;
      this.dust(pos.x, pos.y, pos.z, size * 1.2, { vy: rnd(-0.5, 1.5), life: rnd(4, 7), alpha: 0.42 });
      if (Math.random() < 0.4) this.chips(pos.x, pos.y, pos.z, 4, 6, [0.5, 0.48, 0.45]);
    }
    if (fireChance && Math.random() < fireChance) this.ignite(pos.x, pos.y - size * 0.3, pos.z, size * 1.1, rnd(25, 60));
  }

  windowsBreak(b, amount) {
    if (this.budget.glass <= 0) return;
    this.budget.glass -= 1;
    const n = Math.min(40, Math.round(amount * (b.w + b.d) * b.floors * 0.4)) + 2;
    const g = this.game.buildings;
    for (let k = 0; k < Math.min(6, Math.ceil(n / 8)); k++) {
      const side = Math.floor(Math.random() * 4);
      const u = Math.random(), hy = Math.random() * b.h;
      let lx, lz, nx = 0, nz = 0;
      if (side === 0) { lx = u * b.w; lz = b.d + 0.3; nz = 1; }
      else if (side === 1) { lx = b.w + 0.3; lz = u * b.d; nx = 1; }
      else if (side === 2) { lx = u * b.w; lz = -0.3; nz = -1; }
      else { lx = -0.3; lz = u * b.d; nx = -1; }
      const p = g.toWorld(b, lx, hy, lz, new THREE.Vector3());
      const out = new THREE.Vector3(b.cos * nx + b.sin * nz, 0, -b.sin * nx + b.cos * nz);
      this.glass(p.x, p.y, p.z, 8, out);
    }
    if (this.game.audio) this.game.audio.glass(b.x, b.baseY + b.h * 0.5, b.z, Math.min(1, amount * 2));
  }

  collapseStart(b, n) {
    const g = this.game;
    if (g.audio) g.audio.collapse(b.x, b.baseY, b.z, Math.min(1, n / 400));
    const d = g.camera.position.distanceTo(new THREE.Vector3(b.x, b.baseY, b.z));
    g.cameraCtl.addShake(Math.min(1.2, (n / 300) * 120 / Math.max(60, d)));
    g.stats.collapses = (g.stats.collapses || 0) + 1;
  }

  collapseDust(pos, size) {
    if (this.budget.dust <= -6) return;
    this.budget.dust -= 0.5;
    const a = Math.random() * 6.28;
    const s = rnd(2, 7);
    this.dust(pos.x, pos.y + 1, pos.z, size * 1.4, { vx: Math.cos(a) * s, vy: rnd(0.3, 2), vz: Math.sin(a) * s, life: rnd(7, 13), alpha: 0.55, grow: 3.2, color: [0.6, 0.57, 0.52] });
  }

  pieceBreak(c, size) {
    this.dust(c.x, c.y, c.z, size * 1.5, { alpha: 0.45 });
    this.chips(c.x, c.y, c.z, 8, 7, [0.75, 0.73, 0.7]);
  }

  debrisImpact(p, speed) {
    if (p.kind === 'hail') return;
    if (speed > 5 && this.budget.dust > 0 && (p.kind === 'cell' || p.kind === 'roof1' || p.kind === 'roof2' || p.kind === 'mesh' || p.kind === 'car')) {
      this.budget.dust -= 0.5;
      this.dust(p.pos.x, p.pos.y, p.pos.z, Math.max(p.half.x, p.half.z) * 1.6, { vy: rnd(0.5, 2), alpha: 0.4 });
    }
    if (p.kind === 'cell' && speed > 11 && Math.random() < 0.45) {
      // break the facade block into rubble on hard landings
      const m = new THREE.Matrix4().compose(p.pos, p.q, new THREE.Vector3(1, 1, 1));
      this.game.debris.spawnChunks(m, p.scale.x, p.scale.y, p.scale.z, [0.6, 0.58, 0.55], p.vel.x * 0.3, 2, p.vel.z * 0.3, 3);
      this.game.debris._remove(p);
    }
    if (this.game.audio && speed > 6) this.game.audio.thud(p.pos.x, p.pos.y, p.pos.z, Math.min(1, speed / 20 * Math.sqrt(p.mass)));
  }

  // ------------------------------------------------------------ update
  update(dt) {
    const g = this.game;
    const cam = g.camera.position;
    this.budget.dust = Math.min(14, this.budget.dust + dt * 90);
    this.budget.glass = Math.min(6, this.budget.glass + dt * 12);
    const fps = g.fps;
    this.spawnScale = fps < 30 ? 0.5 : fps < 45 ? 0.75 : 1;
    // fires
    const raining = g.environment.weather.wet > 0.5;
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      f.t += dt;
      f.life -= dt * (raining ? 3 : 1);
      if (f.attach && f.attach.dead) f.life = Math.min(f.life, 3);
      if (f.life <= 0 || g.terrain.waterLevel > f.y + 0.5) { this.fires.splice(i, 1); continue; }
      const fade = Math.min(1, f.life / 6) * f.intensity;
      const d = Math.hypot(f.x - cam.x, f.z - cam.z, f.y - cam.y);
      const lod = d < 300 ? 1 : d < 800 ? 0.45 : d < 1800 ? 0.15 : 0;
      f.emit += dt * f.size * 6 * lod * fade * this.spawnScale;
      while (f.emit > 1) {
        f.emit -= 1;
        this.flame(f.x, f.y, f.z, f.size * rnd(0.6, 1.1), { vy: rnd(1.5, 3.5) + f.size * 0.3 });
      }
      f.smokeT -= dt;
      if (f.smokeT <= 0 && lod > 0) {
        f.smokeT = 0.35 / lod;
        this.smoke(f.x, f.y + f.size, f.z, f.size * 1.2, { dark: 0.12, vy: rnd(2, 4) + f.size * 0.2, life: rnd(8, 14), alpha: 0.5 * fade });
      }
      if (lod > 0.4 && Math.random() < dt * 4) this.add.spawn({ x: f.x, y: f.y + f.size * 0.5, z: f.z, vx: rnd(-1, 1), vy: rnd(3, 7), vz: rnd(-1, 1), life: rnd(1, 2.5), size0: 0.12, size1: 0.04, c0: [1, 0.6, 0.2, 1], c1: [1, 0.2, 0, 0], frame: PF.EMBER, drag: 0.5, wind: 1.5 });
      if (fade > 0.3) this.lightReq.push({ x: f.x, y: f.y + f.size, z: f.z, intensity: 4 + f.size * 4, dist: f.size * 14, life: 0, t: 0, fire: true, color: new THREE.Color(0xff8a3a) });
      if (g.onFireTick) g.onFireTick(f, dt);
    }
    // lights: choose strongest close requests
    const reqs = this.lightReq;
    for (const r of reqs) r.score = r.intensity / (1 + Math.hypot(r.x - cam.x, r.z - cam.z) / 120);
    reqs.sort((a, b) => b.score - a.score);
    const flick = 0.85 + Math.random() * 0.3;
    for (let i = 0; i < this.lights.length; i++) {
      const l = this.lights[i];
      const r = reqs[i];
      if (r) {
        l.position.set(r.x, r.y, r.z);
        const k = r.life > 0 ? Math.max(0, 1 - r.t / r.life) : 1;
        l.intensity = r.intensity * k * (r.fire ? flick : 1) * 60;
        l.distance = r.dist;
        l.color.copy(r.color);
      } else l.intensity = 0;
    }
    for (let i = reqs.length - 1; i >= 0; i--) {
      const r = reqs[i];
      if (r.fire || (r.t += dt) > r.life) reqs.splice(i, 1);
    }
    const night = g.environment.night;
    this.alpha.uniforms.uLight.value = 0.25 + 0.75 * (1 - night) * (1 - g.environment.weather.dark * 0.5);
    this.alpha.windX = this.add.windX = g.environment.windDir.x * (1 + g.environment.weather.wind * 18);
    this.alpha.windZ = this.add.windZ = g.environment.windDir.y * (1 + g.environment.weather.wind * 18);
    const ground = (x, z) => g.terrain.height(x, z);
    this.alpha.update(dt, ground);
    this.add.update(dt, ground);
  }

  reset() {
    this.fires.length = 0;
    this.lightReq.length = 0;
    this.alpha.clear();
    this.add.clear();
    this.decals.count = 0;
    this.decalN = 0;
    for (const l of this.lights) l.intensity = 0;
  }
}
