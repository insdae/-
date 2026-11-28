import * as THREE from 'three';
import { PF } from '../fx/Particles.js';
import { Precipitation } from '../fx/Precipitation.js';
import { clamp, lerp, smoothstep } from '../core/utils.js';
import { riverX, RIVER_HALF_W, HALF, ZONE } from '../world/constants.js';
import { STYLE } from '../world/styles.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ------------------------------------------------------------------ catalogue
export const DISASTERS = [
  { id: 'tornado', name: 'Торнадо', kind: 'natural', place: true, desc: 'Вихрь срывает фасады, поднимает машины и деревья' },
  { id: 'quake', name: 'Землетрясение', kind: 'natural', place: true, desc: 'Толчки, трещины в земле, обрушения' },
  { id: 'flood', name: 'Наводнение', kind: 'natural', place: false, desc: 'Ворскла выходит из берегов, ливень' },
  { id: 'tsunami', name: 'Цунами', kind: 'natural', place: false, desc: 'Волна идёт с долины Ворсклы на город' },
  { id: 'volcano', name: 'Извержение вулкана', kind: 'natural', place: true, desc: 'Вулкан вырастает прямо в городе' },
  { id: 'meteors', name: 'Метеоритный дождь', kind: 'natural', place: true, desc: 'Град раскалённых камней с неба' },
  { id: 'asteroid', name: 'Падение астероида', kind: 'natural', place: true, desc: 'Удар гигантского астероида и ударная волна' },
  { id: 'lightning', name: 'Мощная гроза', kind: 'natural', place: false, desc: 'Молнии бьют в высотки, пожары' },
  { id: 'hurricane', name: 'Ураган', kind: 'natural', place: false, desc: 'Ветер срывает крыши, валит деревья' },
  { id: 'wildfire', name: 'Пожар', kind: 'natural', place: true, desc: 'Огонь распространяется по паркам и домам' },
  { id: 'blizzard', name: 'Снежная буря', kind: 'natural', place: false, desc: 'Метель, сугробы, лёд на реке' },
  { id: 'sandstorm', name: 'Песчаная буря', kind: 'natural', place: false, desc: 'Стена песка накрывает город' },
  { id: 'hail', name: 'Сильный град', kind: 'natural', place: false, desc: 'Ледяные глыбы бьют стёкла и машины' },
  { id: 'bomb', name: 'Авиабомба', kind: 'strike', place: true, desc: 'Фугасная бомба с высоты' },
  { id: 'missile', name: 'Ракетный удар', kind: 'strike', place: true, desc: 'Крылатая ракета по выбранной точке' },
  { id: 'cluster', name: 'Кассетный удар', kind: 'strike', place: true, desc: 'Серия взрывов по площади' },
  { id: 'mega', name: 'Мега-заряд', kind: 'strike', place: true, desc: 'Огромный огненный шар' },
  { id: 'gravity', name: 'Гравитационная аномалия', kind: 'strike', place: true, desc: 'Затягивает всё вокруг и схлопывается' },
];

// ------------------------------------------------------------------ base
class Disaster {
  constructor(mgr, def, pos, intensity) {
    this.mgr = mgr;
    this.g = mgr.game;
    this.def = def;
    this.pos = pos ? pos.clone() : V3();
    this.intensity = intensity;
    this.t = 0;
    this.duration = 60;
    this.fadeIn = 3;
    this.fadeOut = 6;
    this.done = false;
    this.strength = 0;
    this.objects = [];
    this.fields = [];
  }
  get progress() { return clamp(this.t / this.duration, 0, 1); }
  _fade() {
    const a = clamp(this.t / this.fadeIn, 0, 1);
    const b = clamp((this.duration - this.t) / this.fadeOut, 0, 1);
    this.strength = Math.min(a, b);
  }
  step(dt) {
    this.t += dt;
    this._fade();
    this.update(dt);
    if (this.t >= this.duration) this.done = true;
  }
  update() {}
  weather() { return null; }
  stop() { if (this.t < this.duration - this.fadeOut) this.t = this.duration - this.fadeOut; }
  add(obj) { this.g.scene.add(obj); this.objects.push(obj); return obj; }
  field(f) { this.g.debris.addField(f); this.fields.push(f); return f; }
  dispose() {
    for (const o of this.objects) {
      this.g.scene.remove(o);
      o.traverse?.((c) => { if (c.geometry) c.geometry.dispose(); });
    }
    for (const f of this.fields) this.g.debris.removeField(f);
  }
  camDist(x, z) { const c = this.g.camera.position; return Math.hypot(c.x - x, c.z - z); }
  randomBuildingsNear(x, z, r, n) {
    const list = this.g.buildings.query(x - r, z - r, x + r, z + r, []);
    const out = [];
    for (let i = 0; i < n && list.length; i++) {
      const b = list[Math.floor(Math.random() * list.length)];
      if (b.state !== 2) out.push(b);
    }
    return out;
  }
}

// ------------------------------------------------------------------ shaders
const SWIRL_VERT = /* glsl */ `
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mvPosition.xyz);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const SWIRL_FRAG = /* glsl */ `
uniform float uTime; uniform vec3 uColA; uniform vec3 uColB; uniform float uOpacity; uniform float uSpeed; uniform float uLight; uniform float uRim;
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
#include <fog_pars_fragment>
float h2(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * n2(p); p *= 2.1; a *= 0.5; } return s; }
void main() {
  vec2 uv = vUv;
  float tt = uTime * uSpeed;
  float n = fbm(vec2(uv.x * 9.0 + tt * 1.7 - uv.y * 4.0, uv.y * 5.0 - tt * 0.9));
  float m = fbm(vec2(uv.x * 22.0 + tt * 3.1, uv.y * 12.0 - tt * 2.2));
  float a = smoothstep(0.28, 0.72, n * 0.75 + m * 0.4);
  float rim = pow(1.0 - abs(dot(vN, vV)), 0.7);
  a *= mix(1.0 - uRim, 1.0, rim);
  a *= smoothstep(0.0, 0.05, uv.y) * smoothstep(1.0, 0.8, uv.y) * uOpacity;
  if (a < 0.01) discard;
  vec3 col = mix(uColA, uColB, m) * uLight;
  gl_FragColor = vec4(col, a);
  #include <fog_fragment>
}`;

function swirlMaterial(colA, colB, opacity, speed = 1, rim = 0.5) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uColA: { value: new THREE.Color(...colA) }, uColB: { value: new THREE.Color(...colB) },
      uOpacity: { value: opacity }, uSpeed: { value: speed }, uLight: { value: 1 }, uRim: { value: rim },
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    },
    vertexShader: SWIRL_VERT, fragmentShader: SWIRL_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
  });
}

// ------------------------------------------------------------------ 1. tornado
class Tornado extends Disaster {
  constructor(mgr, def, pos, k) {
    super(mgr, def, pos, k);
    this.duration = 55 + 40 * k;
    this.R = 16 + 34 * k;
    this.H = 260 + 120 * k;
    this.heading = Math.random() * Math.PI * 2;
    this.speed = 7 + 7 * k;
    this.grp = this.add(new THREE.Group());
    const funnel = new THREE.CylinderGeometry(1, 0.16, 1, 48, 24, true).translate(0, 0.5, 0);
    this.mats = [swirlMaterial([0.28, 0.27, 0.26], [0.55, 0.53, 0.5], 0.85, 1.2, 0.6), swirlMaterial([0.38, 0.32, 0.25], [0.6, 0.52, 0.42], 0.7, 1.8, 0.3)];
    this.funnel = new THREE.Mesh(funnel, this.mats[0]);
    this.funnel.scale.set(this.R * 2.8, this.H, this.R * 2.8);
    this.inner = new THREE.Mesh(funnel, this.mats[1]);
    this.inner.scale.set(this.R * 1.9, this.H * 0.97, this.R * 1.9);
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1, 1, 40, 4, true).translate(0, 0.5, 0), swirlMaterial([0.42, 0.36, 0.28], [0.62, 0.55, 0.45], 0.75, 2.2, 0.2));
    skirt.scale.set(this.R * 2.2, 26 + 18 * k, this.R * 2.2);
    this.skirt = skirt;
    this.mats.push(skirt.material);
    const cloud = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(Math.PI / 2), swirlMaterial([0.18, 0.18, 0.2], [0.35, 0.35, 0.38], 0.9, 0.3, 0));
    cloud.scale.set(this.R * 14, 1, this.R * 14);
    cloud.position.y = this.H * 0.98;
    this.mats.push(cloud.material);
    this.grp.add(this.funnel, this.inner, skirt, cloud);
    this.grp.renderOrder = 4;
    this.dmgT = 0;
    this.decT = 0;
    this.lastDecal = this.pos.clone();
    this.field({
      x: 0, z: 0, r: this.R * 3.5, wakes: true,
      apply: (p, dt) => {
        const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z;
        const d = Math.hypot(dx, dz) + 0.5;
        if (d > this.R * 3.5) return;
        const rr = d / this.R;
        const s = this.strength * this.intensity * (rr < 1 ? 1 : 1 / (rr * rr));
        const m = 1 / Math.sqrt(Math.max(0.3, p.mass));
        const gy = this.g.terrain.height(p.pos.x, p.pos.z);
        const hgt = p.pos.y - gy;
        p.vel.x += (-dz / d * 55 - dx / d * 20) * s * dt * m;
        p.vel.z += (dx / d * 55 - dz / d * 20) * s * dt * m;
        if (hgt < this.H * 0.55) p.vel.y += (rr < 1.3 ? 26 : 8) * s * dt * m + 9.81 * dt * (rr < 1 ? 0.9 : 0.3) * s;
        else { p.vel.x += dx / d * 30 * s * dt; p.vel.z += dz / d * 30 * s * dt; }
        p.av.x += (Math.random() - 0.5) * 6 * s * dt;
        p.av.z += (Math.random() - 0.5) * 6 * s * dt;
        const v = p.vel.length();
        if (v > 70) p.vel.multiplyScalar(70 / v);
      },
    });
  }
  update(dt) {
    const g = this.g;
    // wander, gently steering back into the map
    this.heading += (Math.random() - 0.5) * dt * 0.8;
    const toC = Math.atan2(-this.pos.z, -this.pos.x);
    if (Math.hypot(this.pos.x, this.pos.z) > HALF * 0.8) this.heading += Math.sin(toC - this.heading) * dt;
    this.pos.x += Math.cos(this.heading) * this.speed * dt;
    this.pos.z += Math.sin(this.heading) * this.speed * dt;
    const gy = g.terrain.height(this.pos.x, this.pos.z);
    this.pos.y = gy;
    this.fields[0].x = this.pos.x;
    this.fields[0].z = this.pos.z;
    this.grp.position.set(this.pos.x, gy - 2, this.pos.z);
    const s = this.strength;
    this.grp.scale.set(0.3 + 0.7 * s, s, 0.3 + 0.7 * s);
    this.funnel.rotation.y += dt * 2.2;
    this.inner.rotation.y += dt * 3.6;
    this.funnel.position.x = Math.sin(this.t * 0.7) * this.R * 0.4;
    this.inner.position.x = this.funnel.position.x;
    const light = g.fx.alpha.uniforms.uLight.value;
    for (const m of this.mats) { m.uniforms.uTime.value = this.t; m.uniforms.uLight.value = light; }
    const near = this.camDist(this.pos.x, this.pos.z);
    // particles
    const lod = near < 600 ? 1 : near < 1500 ? 0.4 : 0.15;
    const n = Math.round(30 * dt * 60 * lod * s * g.fx.spawnScale / 6);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = this.R * rnd(0.3, 1.4);
      const x = this.pos.x + Math.cos(a) * r, z = this.pos.z + Math.sin(a) * r;
      const tx = -Math.sin(a), tz = Math.cos(a);
      g.fx.alpha.spawn({ x, y: gy + rnd(0, 6), z, vx: tx * 30, vy: rnd(4, 16), vz: tz * 30, life: rnd(2, 4), size0: this.R * 0.5, size1: this.R * 1.3, c0: [0.5, 0.44, 0.36, 0.55], c1: [0.55, 0.5, 0.45, 0], frame: PF.PUFF2, drag: 0.6 });
      if (Math.random() < 0.6) g.fx.alpha.spawn({ x, y: gy + rnd(2, 60), z, vx: tx * rnd(25, 45), vy: rnd(10, 30), vz: tz * rnd(25, 45), life: rnd(1.5, 3), size0: rnd(0.3, 1.0), size1: 0.3, rotV: rnd(-8, 8), c0: [0.25, 0.22, 0.2, 1], c1: [0.25, 0.22, 0.2, 0.5], frame: Math.random() < 0.3 ? PF.LEAF : PF.CHIP });
    }
    // destruction
    this.dmgT -= dt;
    if (this.dmgT <= 0 && s > 0.3) {
      this.dmgT = 0.18;
      const p = 0.55 + 0.9 * this.intensity;
      for (const h of [2, 10, 22, 40, 70]) {
        g.buildings.damageSphere(this.pos.x, gy + h, this.pos.z, this.R * 0.7, p * s, { push: 16, mode: 'fly', fireChance: 0 });
      }
      g.pieces.damage(this.pos.x, gy + 5, this.pos.z, this.R * 0.8, p * s);
      g.destruction.sweep(this.pos.x, this.pos.z, this.R * 1.05, Math.cos(this.heading + 1.57) * 30, Math.sin(this.heading + 1.57) * 30, true);
      const lift = (v, isVeh) => {
        const dx = v.pos.x - this.pos.x, dz = v.pos.z - this.pos.z;
        const d = Math.hypot(dx, dz) + 0.5;
        if (d > this.R * 1.6) return;
        const m = 1 / Math.sqrt(isVeh ? v.def.mass : 1);
        v.vel.x += (-dz / d * 40 - dx / d * 10) * m * 0.18;
        v.vel.z += (dx / d * 40 - dz / d * 10) * m * 0.18;
        v.vel.y += 22 * m * 0.18;
        v.onGround = false;
        v.damage?.(4 * this.intensity);
      };
      for (const v of g.vehicles.list) if (!v.isAircraft || v.def.cat === 'heli') lift(v, true);
      if (g.traffic) g.traffic.blast(this.pos.x, gy, this.pos.z, this.R * 1.3, 0.8);
    }
    // ground scar
    if (this.pos.distanceTo(this.lastDecal) > this.R * 0.8) {
      this.lastDecal.copy(this.pos);
      g.fx.decal(this.pos.x, this.pos.z, this.R * 2.2, 3);
    }
    this.mgr.levels.tornado = Math.max(this.mgr.levels.tornado, s * clamp(1 - near / 1600, 0, 1) * (0.5 + this.intensity * 0.5));
    if (near < 500) g.cameraCtl.addShake(dt * 0.6 * s * (1 - near / 500));
  }
  weather() {
    const s = this.strength;
    return { cloud: 0.9 * s, dark: 0.45 * s, wind: 0.55 * s, wet: 0.35 * s, fog: 0.04 * s, rain: 0.25 * s };
  }
}

// ------------------------------------------------------------------ 2. earthquake
class Quake extends Disaster {
  constructor(mgr, def, pos, k) {
    super(mgr, def, pos, k);
    this.duration = 22 + 12 * k;
    this.fadeIn = 2.5;
    this.fadeOut = 7;
    this.R = 800 + 1600 * k;
    this.tick = 0;
    this.crackT = 0;
    if (k > 0.45) {
      const a = Math.random() * Math.PI;
      const len = 200 + 500 * k;
      this.fissure = { a, len, done: 0, x0: pos.x - Math.cos(a) * len / 2, z0: pos.z - Math.sin(a) * len / 2 };
    }
    if (this.g.audio) this.g.audio.impactBoom(pos.x, pos.y, pos.z);
  }
  update(dt) {
    const g = this.g;
    const s = this.strength;
    const amp = s * (0.35 + 0.65 * this.intensity) * (0.75 + 0.25 * Math.sin(this.t * 5.3) * Math.sin(this.t * 2.1));
    const cam = g.camera.position;
    const dc = Math.hypot(cam.x - this.pos.x, cam.z - this.pos.z);
    const local = clamp(1 - dc / this.R, 0.1, 1);
    this.mgr.quakeAmp = Math.max(this.mgr.quakeAmp, amp * local * 0.9);
    g.cameraCtl.shake = Math.max(g.cameraCtl.shake, amp * local * 1.1);
    this.mgr.levels.rumble = Math.max(this.mgr.levels.rumble, amp * local);
    this.tick -= dt;
    if (this.tick <= 0) {
      this.tick = 0.2;
      const n = Math.round(6 + 26 * this.intensity * amp);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * this.R;
        const bx = this.pos.x + Math.cos(a) * r, bz = this.pos.z + Math.sin(a) * r;
        const list = g.buildings.query(bx - 30, bz - 30, bx + 30, bz + 30, []);
        if (!list.length) continue;
        const b = list[Math.floor(Math.random() * list.length)];
        if (b.state === 2) continue;
        const f = 1 - Math.hypot(b.x - this.pos.x, b.z - this.pos.z) / this.R;
        if (f <= 0) continue;
        const e = amp * f * (0.5 + this.intensity);
        g.buildings.addDamage(b, e * 0.12);
        const tall = b.floors / 9 + 0.25;
        const pc = e * e * 0.05 * tall / b.strength;
        if (Math.random() < pc && b.kind !== 'Сарай') g.buildings.collapseBuilding(b);
        else if (e > 0.45 && Math.random() < 0.5) {
          const lx = Math.random() * b.w, lz = Math.random() * b.d;
          const w = g.buildings.toWorld(b, lx, Math.random() * Math.min(8, b.h), lz, V3());
          g.buildings.damageSphere(w.x, w.y, w.z, 4, e * 1.3, { push: 3 });
        }
        if (Math.random() < 0.3) g.fx.dust(b.x, b.groundY + 1, b.z, Math.min(b.w, 12), { alpha: 0.35, life: 5 });
      }
      // lamps and trees topple
      const px = this.pos.x + rnd(-1, 1) * this.R * 0.6, pz = this.pos.z + rnd(-1, 1) * this.R * 0.6;
      g.props.query(px, pz, 60, (it) => {
        if (it.kind === 'lamp' && Math.random() < 0.35 * amp) { g.props.lampHide(it); g.debris.spawnLamp(it, rnd(-3, 3), rnd(-3, 3)); }
      });
      // shake loose debris near the camera
      g.debris.impulse(cam.x, g.terrain.height(cam.x, cam.z), cam.z, 120, amp * 0.06);
      for (const v of g.vehicles.list) if (!v.isAircraft && v.onGround) { v.vel.x += rnd(-1, 1) * amp * 2; v.vel.z += rnd(-1, 1) * amp * 2; v.vel.y += amp * 1.5; }
    }
    this.crackT -= dt;
    if (this.crackT <= 0) {
      this.crackT = 0.35 / (0.3 + this.intensity);
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * this.R * 0.55;
      g.fx.decal(this.pos.x + Math.cos(a) * r, this.pos.z + Math.sin(a) * r, rnd(10, 26) * (0.6 + this.intensity), 2);
    }
    if (this.fissure && this.fissure.done < this.fissure.len && this.t > 2) {
      const F = this.fissure;
      const stepL = 14;
      while (F.done < Math.min(F.len, (this.t - 2) * 60)) {
        const x = F.x0 + Math.cos(F.a) * F.done, z = F.z0 + Math.sin(F.a) * F.done;
        g.terrain.deform(x + rnd(-3, 3), z + rnd(-3, 3), 9, 2.5 + 3 * this.intensity, 0.4);
        g.fx.decal(x, z, 22, 2, F.a);
        g.buildings.damageSphere(x, g.terrain.height(x, z) + 2, z, 9, 2.5, { push: 4 });
        g.fx.dust(x, g.terrain.height(x, z) + 1, z, 8, { alpha: 0.5, life: 6 });
        F.done += stepL;
      }
    }
  }
  weather() { return { fog: 0.05 * this.strength, tint: [0.6, 0.55, 0.48], tintAmt: 0.08 * this.strength }; }
}

// ------------------------------------------------------------------ 3. flood
class Flood extends Disaster {
  constructor(mgr, def, pos, k) {
    super(mgr, def, pos, k);
    this.duration = 110;
    this.target = lerp(-11.5, 4.5, k);
    this.base = this.g.terrain.baseWaterLevel;
    this.tick = 0;
    this.fadeIn = 5;
    this.fadeOut = 30;
    this.flow = this.field({
      x: 0, z: 0, r: 1e9, wakes: false,
      apply: (p, dt) => {
        if (p.pos.y > this.g.terrain.waterLevel) return;
        p.vel.x += -2.5 * dt * this.strength;
        p.vel.z += Math.sin(p.pos.x * 0.01 + this.t * 0.2) * 1.5 * dt;
      },
    });
  }
  update(dt) {
    const g = this.g;
    const t = this.t;
    let k;
    if (t < 40) k = smoothstep(0, 40, t);
    else if (t < 70) k = 1;
    else k = 1 - smoothstep(70, this.duration, t);
    this.level = lerp(this.base, this.target, k);
    this.mgr.waterTarget = Math.max(this.mgr.waterTarget, this.level);
    this.mgr.flood = Math.max(this.mgr.flood, k);
    this.tick -= dt;
    if (this.tick <= 0) {
      this.tick = 0.5;
      const cam = g.camera.position;
      for (const b of this.randomBuildingsNear(cam.x, cam.z, 900, 12)) {
        const depth = this.level - b.groundY;
        if (depth < 0.6) continue;
        g.buildings.addDamage(b, 0.03 * depth);
        if ((b.style === STYLE.HOUSE || b.floors <= 2) && Math.random() < 0.02 * depth * this.intensity / b.strength) g.buildings.collapseBuilding(b);
      }
      g.props.query(cam.x + rnd(-300, 300), cam.z + rnd(-300, 300), 120, (it) => {
        if (it.kind === 'car' && this.level - it.y > 0.7 && Math.random() < 0.5) {
          g.props.carHide(it);
          g.debris.spawnCar(it, V3(rnd(-1, 1), 0.5, rnd(-1, 1)));
        }
      });
    }
    this.mgr.levels.water = Math.max(this.mgr.levels.water, 0.6 * k);
  }
  weather() {
    const s = this.strength;
    return { cloud: 0.95 * s, dark: 0.35 * s, wet: s, wind: 0.3 * s, fog: 0.06 * s, rain: s };
  }
}

// ------------------------------------------------------------------ 4. tsunami
class Tsunami extends Disaster {
  constructor(mgr, def, pos, k) {
    super(mgr, def, pos, k);
    this.Hw = 12 + 30 * k;
    this.speed = 28 + 18 * k;
    this.front = riverX(0) + 420;
    this.startFront = this.front;
    this.duration = (this.front + HALF + 200) / this.speed + 40;
    this.fadeIn = 1;
    this.fadeOut = 35;
    this.base = this.g.terrain.baseWaterLevel;
    // wave mesh: columns along z, rows along a curling profile
    this.prof = [[260, -0.15], [120, 0.0], [70, 0.08], [38, 0.22], [18, 0.45], [6, 0.72], [0, 0.93], [-5, 1.0], [-11, 0.98], [-15, 0.9], [-12, 0.8], [-30, 0.65], [-90, 0.45], [-220, 0.25], [-600, 0.12]];
    this.cols = 220;
    const nv = this.cols * this.prof.length;
    const vpos = new Float32Array(nv * 3);
    const col = new Float32Array(nv * 3);
    const idx = [];
    const P = this.prof.length;
    for (let i = 0; i < this.cols; i++)
      for (let j = 0; j < P; j++) {
        const v = i * P + j;
        const foam = j >= 5 && j <= 10 ? 1 : j === 4 || j === 11 ? 0.5 : 0;
        const c = [lerp(0.2, 0.92, foam), lerp(0.34, 0.95, foam), lerp(0.33, 0.97, foam)];
        col[v * 3] = c[0]; col[v * 3 + 1] = c[1]; col[v * 3 + 2] = c[2];
        if (i < this.cols - 1 && j < P - 1) {
          const a = v, b = v + 1, c2 = v + P, d = v + P + 1;
          idx.push(a, c2, b, b, c2, d);
        }
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(vpos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    this.geo = geo;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.05, transparent: true, opacity: 0.93, side: THREE.DoubleSide });
    this.mesh = this.add(new THREE.Mesh(geo, mat));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.dmgT = 0;
    this.passed = false;
    if (this.g.audio) this.g.audio.whoosh(1);
    this.surge = this.field({
      x: 0, z: 0, r: 1e9, wakes: false,
      apply: (p, dt) => {
        const dx = p.pos.x - this.front;
        if (dx > 12 || dx < -60) return;
        const h = this.g.terrain.height(p.pos.x, p.pos.z) + this.H * 0.9;
        if (p.pos.y > h) return;
        p.vel.x += -45 * dt * this.strength;
        p.vel.y += 14 * dt * this.strength;
      },
    });
  }
  get H() { return this.Hw * clamp(1 - (this.startFront - this.front) / 3200, 0.2, 1); }
  update(dt) {
    const g = this.g;
    if (!this.passed) this.front -= this.speed * dt;
    if (this.front < -HALF - 300) this.passed = true;
    const H = this.H;
    // build mesh
    const pos = this.geo.attributes.position.array;
    const P = this.prof.length;
    const z0 = -HALF - 400, z1 = HALF + 400;
    const sc = H / 20;
    for (let i = 0; i < this.cols; i++) {
      const z = z0 + ((z1 - z0) * i) / (this.cols - 1);
      const wob = Math.sin(z * 0.004 + this.t * 0.6) * 25 + Math.sin(z * 0.013) * 10;
      const fx = this.front + wob;
      const gy = Math.max(g.terrain.height(fx, z), g.terrain.waterLevel - 0.5);
      for (let j = 0; j < P; j++) {
        const [dx, dy] = this.prof[j];
        const v = (i * P + j) * 3;
        const x = fx + dx * (j < 7 ? sc * 0.6 : 1) * (j >= 11 ? 1 : 1);
        const base = j >= 11 ? Math.max(g.terrain.height(x, z), g.terrain.waterLevel) : gy;
        pos[v] = this.passed ? -1e5 : x;
        pos[v + 1] = base + dy * H * (j === 0 ? 0 : 1) + (j === 0 ? -2 : 0);
        pos[v + 2] = z;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.computeVertexNormals();
    this.mesh.visible = !this.passed;
    // flooding behind the wave
    const k = this.passed ? 1 - smoothstep(this.duration - 35, this.duration, this.t) : 1;
    const behind = this.base + (this.Hw * 0.45 + 6) * k * this.strength;
    this.mgr.waterTarget = Math.max(this.mgr.waterTarget, Math.min(behind, -14 + this.Hw * 0.38));
    this.mgr.flood = Math.max(this.mgr.flood, 0.8 * k);
    // destruction along the front
    this.dmgT -= dt;
    if (!this.passed && this.dmgT <= 0) {
      this.dmgT = 0.25;
      const cam = g.camera.position;
      const p = (0.8 + 1.5 * this.intensity) * Math.pow(H / this.Hw, 1.5);
      for (let z = -HALF; z <= HALF; z += 34) {
        const x = this.front + Math.sin(z * 0.004 + this.t * 0.6) * 25 - 4;
        const gy = g.terrain.height(x, z);
        g.buildings.damageSphere(x, gy + H * 0.3, z, H * 0.55, p, { push: 18, mode: 'fly', noWindows: false, fireChance: 0 });
        if (Math.abs(z - cam.z) < 700) g.destruction.sweep(x, z, 16, -30, 0, true);
      }
      for (const v of g.vehicles.list) {
        const dx = v.pos.x - this.front;
        if (dx < 15 && dx > -40 && v.pos.y < g.terrain.height(v.pos.x, v.pos.z) + H) { v.vel.x -= 12; v.vel.y += 4; v.onGround = false; v.damage(12 * this.intensity); }
      }
      if (g.traffic) g.traffic.sweepX(this.front, 30);
    }
    // spray near the camera
    const cam = g.camera.position;
    if (!this.passed && Math.abs(cam.x - this.front) < 900) {
      for (let i = 0; i < 10 * g.fx.spawnScale; i++) {
        const z = cam.z + rnd(-500, 500);
        const x = this.front + Math.sin(z * 0.004 + this.t * 0.6) * 25 - 4;
        const gy = Math.max(g.terrain.height(x, z), g.terrain.waterLevel);
        g.fx.alpha.spawn({ x, y: gy + H * rnd(0.6, 1.0), z, vx: rnd(-14, -4), vy: rnd(2, 12), vz: rnd(-3, 3), life: rnd(2, 4), size0: H * 0.25, size1: H * 0.7, c0: [0.92, 0.95, 0.97, 0.7], c1: [1, 1, 1, 0], frame: PF.PUFF, grav: 4, drag: 0.5 });
        if (Math.random() < 0.3) g.fx.alpha.spawn({ x: x - 8, y: gy + 2, z, vx: rnd(-20, -8), vy: rnd(1, 5), vz: rnd(-3, 3), life: rnd(2, 3), size0: 6, size1: 14, c0: [0.42, 0.36, 0.28, 0.6], c1: [0.45, 0.4, 0.33, 0], frame: PF.PUFF2, drag: 0.6 });
      }
      const d = Math.abs(cam.x - this.front);
      this.mgr.levels.tornado = Math.max(this.mgr.levels.tornado, clamp(1 - d / 900, 0, 1) * 0.9);
      this.mgr.levels.rumble = Math.max(this.mgr.levels.rumble, clamp(1 - d / 700, 0, 1) * 0.7);
      g.cameraCtl.shake = Math.max(g.cameraCtl.shake, clamp(1 - d / 400, 0, 1) * 0.5);
    }
  }
  weather() { const s = this.strength; return { cloud: 0.7 * s, wet: 0.6 * s, wind: 0.4 * s, dark: 0.2 * s }; }
}

// ------------------------------------------------------------------ 5. volcano
class Volcano extends Disaster {
  constructor(mgr, def, pos, k) {
    super(mgr, def, pos, k);
    this.R = 200 + 180 * k;
    this.Hv = 80 + 170 * k;
    this.duration = 100 + 40 * k;
    this.fadeIn = 2;
    this.fadeOut = 25;
    this.grow = 12;
    this.raiseT = 0;
    this.bombT = 0;
    this.flows = [];
    this.collapsed = new Set();
    this.base = this.g.terrain.height(pos.x, pos.z);
    if (this.g.audio) this.g.audio.impactBoom(pos.x, pos.y, pos.z);
    this.lightningT = 3;
  }
  get crater() { return V3(this.pos.x, this.g.terrain.height(this.pos.x + 1, this.pos.z + 1), this.pos.z); }
  update(dt) {
    const g = this.g;
    const t = this.t;
    const cam = g.camera.position;
    const dc = Math.hypot(cam.x - this.pos.x, cam.z - this.pos.z);
    const local = clamp(1 - dc / 2500, 0.15, 1);
    if (t < this.grow) {
      this.raiseT -= dt;
      if (this.raiseT <= 0) {
        this.raiseT = 0.2;
        const k = smoothstep(0, this.grow, t);
        g.terrain.raise(this.pos.x, this.pos.z, this.R, this.Hv * k);
        // buildings swallowed by the rising mountain
        const list = g.buildings.query(this.pos.x - this.R, this.pos.z - this.R, this.pos.x + this.R, this.pos.z + this.R, []);
        for (const b of list) {
          if (this.collapsed.has(b) || b.state === 2) continue;
          const d = Math.hypot(b.x - this.pos.x, b.z - this.pos.z) / this.R;
          if (d < 1 && this.Hv * k * Math.pow(1 - d, 1.6) > 3) { this.collapsed.add(b); g.buildings.collapseBuilding(b); }
        }
        g.props.query(this.pos.x, this.pos.z, this.R * Math.min(1, k * 1.3), (it) => {
          if (it.kind === 'tree') g.props.treeHide(it); else if (it.kind === 'lamp') g.props.lampHide(it); else if (it.kind === 'fence') g.props.fenceHide(it); else if (it.kind === 'car') g.props.carHide(it);
        });
        for (const v of g.vehicles.list) if (!v.isAircraft) { const d = Math.hypot(v.pos.x - this.pos.x, v.pos.z - this.pos.z); if (d < this.R) { v.pos.y = g.terrain.height(v.pos.x, v.pos.z) + 0.5; v.vel.y += 3; } }
      }
      this.mgr.levels.rumble = Math.max(this.mgr.levels.rumble, local);
      g.cameraCtl.shake = Math.max(g.cameraCtl.shake, local * 0.9);
      this.mgr.quakeAmp = Math.max(this.mgr.quakeAmp, local * 0.6);
      for (let i = 0; i < 4 * g.fx.spawnScale; i++) {
        const a = Math.random() * Math.PI * 2, r = this.R * rnd(0.2, 1.05);
        const x = this.pos.x + Math.cos(a) * r, z = this.pos.z + Math.sin(a) * r;
        g.fx.dust(x, g.terrain.height(x, z) + 2, z, 12, { vy: rnd(2, 6), alpha: 0.5, life: rnd(5, 9), color: [0.45, 0.42, 0.38] });
      }
      return;
    }
    const s = this.strength;
    const c = this.crater;
    const lod = dc < 2500 ? 1 : 0.4;
    // ash column
    for (let i = 0; i < 5 * lod * s * g.fx.spawnScale; i++) {
      g.fx.alpha.spawn({ x: c.x + rnd(-8, 8), y: c.y + rnd(0, 10), z: c.z + rnd(-8, 8), vx: rnd(-4, 4), vy: rnd(28, 46) * (0.6 + this.intensity * 0.5), vz: rnd(-4, 4), life: rnd(14, 24), size0: 20, size1: 90 + 60 * this.intensity, rotV: rnd(-0.2, 0.2), c0: [0.12, 0.11, 0.1, 0.85], c1: [0.3, 0.28, 0.27, 0], frame: PF.PUFF3, drag: 0.25, wind: 2, fadeIn: 0.05 });
    }
    // lava fountain
    for (let i = 0; i < 14 * lod * s * g.fx.spawnScale; i++) {
      const sp = rnd(20, 55) * (0.6 + this.intensity * 0.6);
      g.fx.add.spawn({ x: c.x + rnd(-5, 5), y: c.y, z: c.z + rnd(-5, 5), vx: rnd(-0.4, 0.4) * sp, vy: sp, vz: rnd(-0.4, 0.4) * sp, life: rnd(2, 4), size0: rnd(3, 7), size1: 1, c0: [1, 0.55, 0.12, 1], c1: [0.6, 0.08, 0.02, 0], frame: PF.FLAME, grav: 9.8, drag: 0.1 });
    }
    g.fx.lightReq.push({ x: c.x, y: c.y + 20, z: c.z, intensity: 120 + 160 * this.intensity, dist: 600, life: 0, t: 0, fire: true, color: new THREE.Color(0xff5a1a) });
    // lava bombs
    this.bombT -= dt;
    if (this.bombT <= 0) {
      this.bombT = rnd(0.15, 0.6) / (0.4 + this.intensity);
      const a = Math.random() * Math.PI * 2, out = rnd(15, 50) * (0.6 + this.intensity * 0.7);
      const rock = g.debris.spawnRock(c.x, c.y + 5, c.z, rnd(1.2, 3.5), V3(Math.cos(a) * out, rnd(40, 80), Math.sin(a) * out), true);
      if (rock) rock.onLand = (p, sp) => {
        if (p.exploded) return;
        p.exploded = true;
        g.destruction.explode(p.pos.x, p.pos.y, p.pos.z, 6 + p.scale.x, 1.2 + p.scale.x * 0.3, { fire: 0.9, fxScale: 0.5, silent: Math.random() < 0.6 });
        p.life = p.age + 25;
      };
    }
    // lava flows
    if (this.flows.length < 3 + Math.round(4 * this.intensity) && Math.random() < dt * 0.6) {
      const a = Math.random() * Math.PI * 2;
      this.flows.push({ x: c.x + Math.cos(a) * 12, z: c.z + Math.sin(a) * 12, dir: a, len: 0, max: 300 + 700 * this.intensity, t: 0, spawn: 0 });
    }
    for (const f of this.flows) {
      if (f.len >= f.max) continue;
      // follow the steepest descent
      const e = 6;
      const h = (x, z) => g.terrain.height(x, z);
      const gx = h(f.x + e, f.z) - h(f.x - e, f.z), gz = h(f.x, f.z + e) - h(f.x, f.z - e);
      const want = Math.atan2(-gz, -gx);
      if (Math.hypot(gx, gz) > 0.05) f.dir += Math.sin(want - f.dir) * dt * 1.5;
      f.dir += rnd(-0.4, 0.4) * dt;
      const sp = 4 + 4 * this.intensity;
      f.x += Math.cos(f.dir) * sp * dt;
      f.z += Math.sin(f.dir) * sp * dt;
      f.len += sp * dt;
      const y = h(f.x, f.z);
      if (y < g.terrain.waterLevel + 0.3) {
        f.len = f.max;
        for (let i = 0; i < 20; i++) g.fx.alpha.spawn({ x: f.x, y: g.terrain.waterLevel, z: f.z, vx: rnd(-2, 2), vy: rnd(4, 10), vz: rnd(-2, 2), life: rnd(4, 7), size0: 8, size1: 30, c0: [0.95, 0.95, 0.95, 0.6], c1: [1, 1, 1, 0], frame: PF.PUFF, drag: 0.4, wind: 1 });
        continue;
      }
      f.spawn -= dt;
      if (f.spawn <= 0) {
        f.spawn = 0.35;
        g.fx.add.spawn({ x: f.x, y: y + 0.6, z: f.z, life: rnd(40, 70), size0: 14 + 6 * this.intensity, size1: 10, c0: [1.0, 0.38, 0.08, 0.95], c1: [0.35, 0.05, 0.0, 0.0], frame: PF.GLOW, rot: Math.random() * 6 });
        g.fx.decal(f.x, f.z, 16, 3, Math.random() * 6, [0.2, 0.1, 0.08]);
        g.buildings.damageSphere(f.x, y + 2, f.z, 9, 1.8 * this.intensity + 0.6, { push: 2, fireChance: 0.4 });
        g.destruction.damageProps(f.x, y, f.z, 12, 2, { fire: 0.8 });
        if (Math.random() < 0.5) g.fx.ignite(f.x + rnd(-4, 4), y + 0.5, f.z + rnd(-4, 4), rnd(2, 4), rnd(15, 30));
        for (const v of g.vehicles.list) if (Math.hypot(v.pos.x - f.x, v.pos.z - f.z) < 10 && !v.isAircraft) v.damage(40);
      }
    }
    // volcanic lightning
    this.lightningT -= dt;
    if (this.lightningT <= 0) {
      this.lightningT = rnd(1.5, 5);
      this.mgr.bolt(V3(c.x + rnd(-150, 150), c.y + rnd(250, 500), c.z + rnd(-150, 150)), V3(c.x + rnd(-60, 60), c.y + rnd(80, 200), c.z + rnd(-60, 60)), 0.5);
    }
    this.mgr.levels.rumble = Math.max(this.mgr.levels.rumble, local * 0.55 * s);
    this.mgr.ash = Math.max(this.mgr.ash, s * clamp(1 - dc / 2500, 0.2, 1));
    if (this.t - this.grow < 0.1 && g.audio) g.audio.impactBoom(c.x, c.y, c.z);
  }
  weather() {
    if (this.t < this.grow) return { fog: 0.04, dark: 0.1 };
    const s = this.strength;
    return { cloud: 0.8 * s, dark: 0.5 * s, tint: [0.42, 0.22, 0.14], tintAmt: 0.35 * s, fog: 0.12 * s };
  }
}

// ------------------------------------------------------------------ 6. meteor shower
class Meteors extends Disaster {
  constructor(mgr, def, pos, k) {
    super(mgr, def, pos, k);
    this.duration = 35 + 25 * k;
    this.area = 500 + 500 * k;
    this.rate = 0.8 + 4 * k;
    this.acc = 0;
    this.list = [];
    this.dir = V3(rnd(-0.6, 0.6), -1, rnd(-0.6, 0.6)).normalize();
  }
  update(dt) {
    const g = this.g;
    const s = this.strength;
    if (this.t < this.duration - this.fadeOut) this.acc += dt * this.rate * s;
    while (this.acc > 1) {
      this.acc -= 1;
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * this.area;
      const tx = this.pos.x + Math.cos(a) * r, tz = this.pos.z + Math.sin(a) * r;
      const target = V3(tx, g.terrain.height(tx, tz), tz);
      const d = this.dir.clone().add(V3(rnd(-0.1, 0.1), 0, rnd(-0.1, 0.1))).normalize();
      const size = Math.pow(Math.random(), 2.2) * (0.5 + this.intensity) + 0.25;
      const start = target.clone().addScaledVector(d, -1600);
      this.list.push({ pos: start, vel: d.multiplyScalar(240 + rnd(0, 80)), size, target, whoosh: false });
    }
    const cam = g.camera.position;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const m = this.list[i];
      m.pos.addScaledVector(m.vel, dt);
      const sz = 3 + m.size * 6;
      g.fx.add.spawn({ x: m.pos.x, y: m.pos.y, z: m.pos.z, life: 0.25, size0: sz * 2.2, size1: sz, c0: [1, 0.85, 0.55, 1], c1: [1, 0.4, 0.1, 0], frame: PF.GLOW });
      g.fx.add.spawn({ x: m.pos.x, y: m.pos.y, z: m.pos.z, vx: m.vel.x * 0.05, vy: m.vel.y * 0.05, vz: m.vel.z * 0.05, life: rnd(0.5, 1.0), size0: sz * 1.2, size1: sz * 0.3, c0: [1, 0.55, 0.2, 0.9], c1: [0.6, 0.1, 0.02, 0], frame: PF.FLAME, drag: 1 });
      if (Math.random() < 0.6) g.fx.smoke(m.pos.x, m.pos.y, m.pos.z, sz * 1.2, { vy: 0, spread: 0.3, life: rnd(3, 6), dark: 0.3, alpha: 0.4, grow: 3 });
      if (!m.whoosh && m.pos.distanceTo(cam) < 400) { m.whoosh = true; g.audio?.whoosh(0.6); }
      const gy = g.terrain.height(m.pos.x, m.pos.z);
      if (m.pos.y <= gy || g.buildings.solidAt(m.pos.x, m.pos.y, m.pos.z) || m.pos.y < g.terrain.waterLevel) {
        this.list.splice(i, 1);
        const r = 6 + m.size * 14;
        g.destruction.explode(m.pos.x, m.pos.y, m.pos.z, r, 1.5 + m.size * 3.2, { fire: 0.7 });
        g.debris.spawnRock(m.pos.x, Math.max(gy, m.pos.y) + 2, m.pos.z, 1 + m.size * 2, V3(rnd(-3, 3), 4, rnd(-3, 3)), true);
      }
    }
  }
  weather() { return { cloud: 0.35 * this.strength, dark: 0.15 * this.strength, tint: [0.55, 0.35, 0.25], tintAmt: 0.1 * this.strength }; }
}

// ------------------------------------------------------------------ 7. asteroid
class Asteroid extends Disaster {
  constructor(mgr, def, pos, k) {
    super(mgr, def, pos, k);
    this.size = 22 + 40 * k;
    this.Rblast = 110 + 190 * k;
    this.Rshock = 550 + 1000 * k;
    this.duration = 80;
    this.fadeIn = 1;
    this.fadeOut = 40;
    this.dir = V3(rnd(-0.5, 0.5), -0.75, rnd(-0.5, 0.5)).normalize();
    this.target = V3(pos.x, this.g.terrain.height(pos.x, pos.z), pos.z);
    this.approach = 9;
    this.start = this.target.clone().addScaledVector(this.dir, -this.approach * 950);
    const geo = new THREE.IcosahedronGeometry(1, 3);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = V3(p.getX(i), p.getY(i), p.getZ(i));
      const n = 1 + 0.18 * Math.sin(v.x * 5.1) * Math.sin(v.y * 4.3) + 0.12 * Math.sin(v.z * 7.7 + v.x * 3);
      p.setXYZ(i, v.x * n, v.y * n * 0.9, v.z * n);
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0x3b3029, roughness: 0.9, emissive: 0xff5010, emissiveIntensity: 0.35 });
    this.rock = this.add(new THREE.Mesh(geo, mat));
    this.rock.scale.setScalar(this.size);
    this.impacted = false;
    this.ring = 0;
    this.prevRing = 0;
    this.processed = new Set();
  }
  update(dt) {
    const g = this.g;
    if (!this.impacted) {
      const k = clamp(this.t / this.approach, 0, 1);
      const p = this.start.clone().lerp(this.target, k);
      this.rock.position.copy(p);
      this.rock.rotation.x += dt * 0.6;
      this.rock.rotation.y += dt * 0.4;
      const s = this.size;
      for (let i = 0; i < 8 * g.fx.spawnScale; i++) {
        g.fx.add.spawn({ x: p.x + rnd(-s, s) * 0.6, y: p.y + rnd(-s, s) * 0.6, z: p.z + rnd(-s, s) * 0.6, vx: -this.dir.x * 60, vy: -this.dir.y * 60, vz: -this.dir.z * 60, life: rnd(0.6, 1.4), size0: s * 1.6, size1: s * 0.6, c0: [1, 0.7, 0.35, 0.9], c1: [0.7, 0.15, 0.03, 0], frame: PF.FLAME, drag: 0.8 });
        g.fx.smoke(p.x, p.y, p.z, s * 1.5, { vy: 0, spread: 2, life: rnd(8, 14), dark: 0.25, alpha: 0.5, grow: 2.5 });
      }
      g.fx.add.spawn({ x: p.x, y: p.y, z: p.z, life: 0.15, size0: s * 6, size1: s * 5, c0: [1, 0.8, 0.5, 0.8], c1: [1, 0.6, 0.3, 0], frame: PF.GLOW });
      g.fx.lightReq.push({ x: p.x, y: p.y, z: p.z, intensity: 400 * k, dist: 3000, life: 0, t: 0, fire: true, color: new THREE.Color(0xffb060) });
      g.environment.flash = Math.max(g.environment.flash, k * k * 0.35);
      if (k > 0.55 && !this.wh) { this.wh = true; g.audio?.whoosh(1.4); }
      g.cameraCtl.shake = Math.max(g.cameraCtl.shake, k * k * 0.4);
      if (k >= 1) this._impact();
      return;
    }
    // expanding shockwave
    this.prevRing = this.ring;
    this.ring += dt * 320;
    if (this.ring < this.Rshock) {
      const r0 = this.prevRing, r1 = this.ring;
      const list = g.buildings.query(this.target.x - r1, this.target.z - r1, this.target.x + r1, this.target.z + r1, []);
      for (const b of list) {
        if (this.processed.has(b)) continue;
        const d = Math.hypot(b.x - this.target.x, b.z - this.target.z);
        if (d > r1) continue;
        this.processed.add(b);
        const f = 1 - d / this.Rshock;
        if (f > 0.55) g.buildings.collapseBuilding(b);
        else if (f > 0.25) {
          const dx = (b.x - this.target.x) / d, dz = (b.z - this.target.z) / d;
          g.buildings.damageSphere(b.x - dx * b.w * 0.5, b.groundY + b.h * 0.5, b.z - dz * b.d * 0.5, Math.max(b.w, b.d) * 0.6, f * 6, { push: 25 * f });
        } else g.buildings.addDamage(b, f * 2.5 + 0.1);
      }
      g.props.query(this.target.x, this.target.z, r1, (it, d) => {
        if (d < r0) return;
        const f = 1 - d / this.Rshock;
        const dx = (it.x - this.target.x) / (d + 0.1), dz = (it.z - this.target.z) / (d + 0.1);
        if (it.kind === 'tree') {
          if (f > 0.3) { g.props.treeHide(it); g.debris.spawnTree(it, dx, dz, 10 + f * 20, f > 0.6); }
          else if (!it.burnt) { it.burnt = true; g.props.treeSet(it); }
        } else if (it.kind === 'lamp' && f > 0.2) { g.props.lampHide(it); g.debris.spawnLamp(it, dx * 20 * f, dz * 20 * f); }
        else if (it.kind === 'car' && f > 0.25) { g.props.carHide(it); g.debris.spawnCar(it, V3(dx * 30 * f, 8 * f, dz * 30 * f)); }
        else if (it.kind === 'fence' && f > 0.2) g.props.fenceHide(it);
      });
      g.vehicles.blast(this.target.x, this.target.y, this.target.z, r1, 6 * (1 - r1 / this.Rshock));
      if (g.traffic) g.traffic.blast(this.target.x, this.target.y, this.target.z, r1, 3);
      // dust wall
      const cam = g.camera.position;
      const n = 30 * g.fx.spawnScale;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const x = this.target.x + Math.cos(a) * r1, z = this.target.z + Math.sin(a) * r1;
        if (Math.hypot(x - cam.x, z - cam.z) > 1500) continue;
        g.fx.dust(x, g.terrain.height(x, z) + rnd(2, 15), z, 30, { vx: Math.cos(a) * 60, vz: Math.sin(a) * 60, vy: rnd(2, 8), life: rnd(5, 9), alpha: 0.6, grow: 2.5, color: [0.5, 0.44, 0.37] });
      }
      g.debris.impulse(this.target.x, this.target.y, this.target.z, r1, 0.4);
      const dc = Math.abs(Math.hypot(cam.x - this.target.x, cam.z - this.target.z) - r1);
      if (dc < 150) g.cameraCtl.shake = Math.max(g.cameraCtl.shake, 2.5 * (1 - dc / 150));
    }
    // mushroom
    if (this.t - this.tImpact < 25) {
      const T = this.target;
      for (let i = 0; i < 6 * g.fx.spawnScale; i++) {
        g.fx.alpha.spawn({ x: T.x + rnd(-1, 1) * this.Rblast * 0.3, y: T.y + 10, z: T.z + rnd(-1, 1) * this.Rblast * 0.3, vx: rnd(-6, 6), vy: rnd(35, 60), vz: rnd(-6, 6), life: rnd(14, 22), size0: 40, size1: 160, c0: [0.32, 0.26, 0.21, 0.8], c1: [0.45, 0.41, 0.38, 0], frame: PF.PUFF3, drag: 0.35, wind: 0.5, fadeIn: 0.05 });
      }
      g.fx.lightReq.push({ x: T.x, y: T.y + 60, z: T.z, intensity: 300 * (1 - (this.t - this.tImpact) / 25), dist: 1500, life: 0, t: 0, fire: true, color: new THREE.Color(0xff7a30) });
    }
    this.mgr.ash = Math.max(this.mgr.ash, this.strength * 0.7);
  }
  _impact() {
    const g = this.g;
    this.impacted = true;
    this.tImpact = this.t;
    this.rock.visible = false;
    const T = this.target;
    g.environment.lightning(3);
    g.audio?.impactBoom(T.x, T.y, T.z);
    g.terrain.deform(T.x, T.z, this.Rblast * 0.75, 18 + 30 * this.intensity, 0.35);
    g.destruction.explode(T.x, T.y + 10, T.z, this.Rblast, 30, { fire: 1, fxScale: 0.6, noCrater: true });
    g.fx.explosion(T.x, T.y + 20, T.z, this.Rblast * 0.9);
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * Math.PI * 2, r = rnd(0.5, 1.6) * this.Rblast;
      const x = T.x + Math.cos(a) * r, z = T.z + Math.sin(a) * r;
      g.fx.ignite(x, g.terrain.height(x, z) + 1, z, rnd(3, 7), rnd(40, 90));
    }
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2, out = rnd(30, 90);
      g.debris.spawnRock(T.x, T.y + 20, T.z, rnd(2, 6), V3(Math.cos(a) * out, rnd(40, 110), Math.sin(a) * out), true);
    }
    // everything within the crater is obliterated
    const list = g.buildings.query(T.x - this.Rblast, T.z - this.Rblast, T.x + this.Rblast, T.z + this.Rblast, []);
    for (const b of list) if (Math.hypot(b.x - T.x, b.z - T.z) < this.Rblast) g.buildings.collapseBuilding(b);
    g.cameraCtl.shake = 3;
    g.ui?.toast('Удар астероида!', 'warn');
  }
  weather() {
    if (!this.impacted) return { tint: [1, 0.7, 0.4], tintAmt: 0.25 * clamp(this.t / this.approach, 0, 1) };
    const s = this.strength;
    return { cloud: 0.8 * s, dark: 0.6 * s, tint: [0.45, 0.36, 0.28], tintAmt: 0.55 * s, fog: 0.25 * s };
  }
}

// ------------------------------------------------------------------ 8. lightning storm
class Storm extends Disaster {
  constructor(mgr, def, pos, k) {
    super(mgr, def, pos, k);
    this.duration = 70 + 30 * k;
    this.boltT = 2;
  }
  update(dt) {
    const g = this.g;
    this.boltT -= dt;
    if (this.boltT <= 0 && this.strength > 0.5) {
      this.boltT = rnd(0.3, 3.2) / (0.4 + this.intensity * 1.2);
      const cam = g.cameraCtl.focus;
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 1100;
      const x = cam.x + Math.cos(a) * r, z = cam.z + Math.sin(a) * r;
      // prefer the tallest building nearby
      const list = g.buildings.query(x - 70, z - 70, x + 70, z + 70, []);
      let best = null;
      for (const b of list) if (b.state !== 2 && (!best || b.baseY + b.h > best.baseY + best.h)) best = b;
      let target;
      if (best && Math.random() < 0.8) {
        target = V3(best.x + rnd(-0.3, 0.3) * best.w, best.baseY + best.h + (best.roofH || 0) * 0.5, best.z + rnd(-0.3, 0.3) * best.d);
      } else target = V3(x, g.terrain.height(x, z), z);
      const top = V3(target.x + rnd(-120, 120), 650, target.z + rnd(-120, 120));
      this.mgr.bolt(top, target, 1);
      g.destruction.explode(target.x, target.y, target.z, 3 + 3 * this.intensity, 1.2 + this.intensity, { fire: 0.7, fxScale: 0.35, silent: true, noCrater: true, color: [0.75, 0.85, 1] });
      if (best) { g.buildings.addDamage(best, 0.15); if (Math.random() < 0.6) g.fx.ignite(target.x, target.y, target.z, rnd(2.5, 5), rnd(30, 70)); }
      g.props.query(target.x, target.z, 8, (it) => { if (it.kind === 'tree' && !it.burnt) { g.fx.ignite(it.x, it.y + 5, it.z, 3, 30); it.burnt = true; g.props.treeSet(it); } });
    }
  }
  weather() {
    const s = this.strength;
    return { cloud: s, dark: 0.55 * s, wet: s, wind: 0.45 * s, fog: 0.05 * s, rain: s };
  }
}

// ------------------------------------------------------------------ 9. hurricane
class Hurricane extends Disaster {
  constructor(mgr, def, pos, k) {
    super(mgr, def, pos, k);
    this.duration = 80 + 40 * k;
    this.fadeIn = 8;
    this.fadeOut = 15;
    const a = Math.random() * Math.PI * 2;
    this.dir = new THREE.Vector2(Math.cos(a), Math.sin(a));
    this.tick = 0;
    this.boltT = 6;
    this.wind = this.field({
      x: 0, z: 0, r: 1e9, wakes: false,
      apply: (p, dt) => {
        const s = this.strength * this.intensity;
        const gust = 0.7 + 0.5 * Math.sin(this.t * 1.7 + p.pos.x * 0.01);
        const m = 1 / Math.sqrt(Math.max(0.05, p.mass));
        const f = 18 * s * gust * m * Math.min(1, (p.pos.y - this.g.terrain.height(p.pos.x, p.pos.z)) / 3 + 0.5);
        p.vel.x += this.dir.x * f * dt;
        p.vel.z += this.dir.y * f * dt;
        if (p.mass < 1) p.vel.y += 6 * s * gust * dt;
        if (f > 4 && p.sleep) { p.sleep = false; p.sleepT = 0; }
      },
    });
    this.g.environment.windDir.copy(this.dir);
    this.g.env.uWindDir.value.copy(this.dir);
  }
  update(dt) {
    const g = this.g;
    const s = this.strength * this.intensity;
    this.tick -= dt;
    const cam = g.cameraCtl.focus;
    if (this.tick <= 0 && this.strength > 0.4) {
      this.tick = 0.3;
      for (const b of this.randomBuildingsNear(cam.x, cam.z, 700, Math.round(3 + 8 * s))) {
        if (b.roofOn && b.roof > 0 && b.roof < 3 && Math.random() < 0.22 * s) {
          if (b.state === 0) g.buildings.activate(b);
          b.roofOn = false;
          g.buildings._writeRoof(b, true);
          g.buildings.roofMeshes[b.roof].instanceMatrix.needsUpdate = true;
          const roofPiece = g.debris.spawnRoof(g.buildings, b);
          if (roofPiece) { roofPiece.vel.set(this.dir.x * 18, 10, this.dir.y * 18); roofPiece.av.set(rnd(-1, 1), rnd(-0.5, 0.5), rnd(-1, 1)); }
        }
        g.buildings.addDamage(b, 0.04 * s);
        if ((b.style === STYLE.HOUSE || b.kind === 'Сарай') && Math.random() < 0.06 * s) {
          const w = g.buildings.toWorld(b, b.w / 2, b.h * 0.8, b.d / 2, V3());
          g.buildings.damageSphere(w.x, w.y, w.z, 4, 2 * s, { push: 12, mode: 'fly' });
        }
      }
      g.props.query(cam.x + rnd(-250, 250), cam.z + rnd(-250, 250), 60, (it) => {
        const r = Math.random();
        if (it.kind === 'tree' && r < 0.06 * s) { g.props.treeHide(it); g.debris.spawnTree(it, this.dir.x, this.dir.y, 6 + 10 * s); }
        else if (it.kind === 'lamp' && r < 0.08 * s) { g.props.lampHide(it); g.debris.spawnLamp(it, this.dir.x * 8, this.dir.y * 8); }
        else if (it.kind === 'fence' && r < 0.2 * s) { g.props.fenceHide(it); g.debris.spawnPlanks(it.x, it.y, it.z, this.dir.x * 12, this.dir.y * 12); }
        else if (it.kind === 'car' && r < 0.03 * s) { g.props.carHide(it); g.debris.spawnCar(it, V3(this.dir.x * 10, 2, this.dir.y * 10)); }
      });
      for (const v of g.vehicles.list) {
        const k = v.def.cat === 'heli' ? 3 : v.isAircraft ? 1.5 : 1 / Math.sqrt(v.def.mass);
        v.vel.x += this.dir.x * 2.2 * s * k;
        v.vel.z += this.dir.y * 2.2 * s * k;
      }
    }
    // flying leaves & spray near camera
    const c = g.camera.position;
    for (let i = 0; i < 8 * s * g.fx.spawnScale; i++) {
      g.fx.alpha.spawn({ x: c.x + rnd(-60, 60), y: c.y + rnd(-20, 20), z: c.z + rnd(-60, 60), vx: this.dir.x * rnd(25, 45), vy: rnd(-2, 4), vz: this.dir.y * rnd(25, 45), life: rnd(2, 4), size0: rnd(0.15, 0.35), size1: 0.2, rotV: rnd(-10, 10), c0: [0.35, 0.42, 0.2, 1], c1: [0.4, 0.35, 0.2, 0.6], frame: PF.LEAF });
    }
    this.boltT -= dt;
    if (this.boltT <= 0) {
      this.boltT = rnd(4, 10);
      const t = V3(cam.x + rnd(-800, 800), 0, cam.z + rnd(-800, 800));
      t.y = g.terrain.height(t.x, t.z);
      this.mgr.bolt(V3(t.x + rnd(-100, 100), 600, t.z + rnd(-100, 100)), t, 0.8);
    }
    this.mgr.waterTarget = Math.max(this.mgr.waterTarget, g.terrain.baseWaterLevel + 1.3 * this.strength * this.intensity);
  }
  weather() {
    const s = this.strength;
    return { cloud: s, dark: 0.5 * s, wet: s, wind: (0.6 + 0.4 * this.intensity) * s, fog: 0.1 * s, rain: s };
  }
}

// ------------------------------------------------------------------ 10. wildfire
class Wildfire extends Disaster {
  constructor(mgr, def, pos, k) {
    super(mgr, def, pos, k);
    this.duration = 240;
    this.fadeIn = 1;
    this.fadeOut = 10;
    this.burning = new Map();
    this.buildingsBurning = new Map();
    this.tick = 0;
    this.front = [];
    this.burned = new Set();
    const g = this.g;
    g.props.query(pos.x, pos.z, 45, (it) => { if (it.kind === 'tree') this._ignite(it); });
    for (let i = 0; i < 8; i++) this.front.push({ x: pos.x + rnd(-12, 12), z: pos.z + rnd(-12, 12), n: 4 });
    for (let i = 0; i < 6; i++) {
      const x = pos.x + rnd(-15, 15), z = pos.z + rnd(-15, 15);
      g.fx.ignite(x, g.terrain.height(x, z) + 0.3, z, rnd(3, 5), rnd(30, 60));
      g.fx.decal(x, z, 18, 3);
    }
    const near = g.buildings.query(pos.x - 25, pos.z - 25, pos.x + 25, pos.z + 25, []);
    for (const b of near) this._igniteBuilding(b);
  }
  _ignite(t) {
    if (t.dead || t.burnt || this.burning.has(t)) return;
    const life = rnd(18, 32);
    this.burning.set(t, life);
    this.g.fx.ignite(t.x, t.y + 3.5 * t.sc, t.z, 3.2 * t.sc, life, null);
    this.g.fx.decal(t.x, t.z, 9, 3);
  }
  _igniteBuilding(b) {
    if (b.state === 2 || this.buildingsBurning.has(b)) return;
    this.buildingsBurning.set(b, 0);
    const g = this.g;
    const n = Math.max(1, Math.round(b.w * b.d / 150));
    for (let i = 0; i < n; i++) {
      const w = g.buildings.toWorld(b, Math.random() * b.w, b.h * rnd(0.2, 1), Math.random() * b.d, V3());
      g.fx.ignite(w.x, w.y, w.z, rnd(3, 6), rnd(40, 90));
    }
  }
  update(dt) {
    const g = this.g;
    this.tick -= dt;
    if (this.tick <= 0 && this.t < this.duration - this.fadeOut) {
      this.tick = 0.25;
      const wind = g.environment.windDir;
      const ws = 6 + g.environment.weather.wind * 20;
      const spreadR = 13 + 9 * this.intensity;
      const wet = g.environment.weather.wet;
      const pSpread = (0.12 + 0.3 * this.intensity) * (1 - wet * 0.9);
      const entries = [...this.burning.entries()];
      for (const [t, life] of entries) {
        const nl = life - 0.25;
        if (nl <= 0) {
          this.burning.delete(t);
          t.burnt = true;
          g.props.treeSet(t);
          continue;
        }
        this.burning.set(t, nl);
        if (Math.random() > pSpread * 1.5) continue;
        g.props.query(t.x + wind.x * ws * 0.4, t.z + wind.y * ws * 0.4, spreadR, (it) => {
          if (it.kind === 'tree' && Math.random() < pSpread) this._ignite(it);
          else if (it.kind === 'fence' && Math.random() < 0.3) { g.props.fenceHide(it); g.fx.ignite(it.x, it.y + 0.5, it.z, 1.5, 12); }
          else if (it.kind === 'car' && Math.random() < 0.05) { g.props.carWreck(it); g.fx.ignite(it.x, it.y + 1, it.z, 2, 30); }
        });
        if (Math.random() < 0.15) {
          const bl = g.buildings.query(t.x - 10, t.z - 10, t.x + 10, t.z + 10, []);
          for (const b of bl) if (Math.random() < 0.35) this._igniteBuilding(b);
        }
        // grass fire scorch
        if (Math.random() < 0.3) {
          const x = t.x + rnd(-8, 8), z = t.z + rnd(-8, 8);
          g.fx.decal(x, z, rnd(6, 12), 3);
          if (Math.random() < 0.25) g.fx.ignite(x, g.terrain.height(x, z) + 0.2, z, rnd(1.5, 2.5), rnd(6, 12));
        }
      }
      // grass fire front
      const burnable = (x, z) => {
        const zt = g.city.zone.get(x, z);
        return zt === ZONE.EMPTY || zt === ZONE.PARK || zt === ZONE.FOREST || zt === ZONE.PLOT;
      };
      const next = [];
      for (const f of this.front) {
        const key = Math.floor(f.x / 7) * 10000 + Math.floor(f.z / 7);
        if (!this.burned.has(key)) {
          this.burned.add(key);
          const y = g.terrain.height(f.x, f.z);
          g.fx.ignite(f.x, y + 0.2, f.z, rnd(1.6, 2.6), rnd(7, 13));
          g.fx.decal(f.x, f.z, rnd(9, 14), 3);
          g.props.query(f.x, f.z, 7, (it) => { if (it.kind === 'tree') this._ignite(it); else if (it.kind === 'fence') { g.props.fenceHide(it); } });
          const bl = g.buildings.query(f.x - 4, f.z - 4, f.x + 4, f.z + 4, []);
          for (const b of bl) if (Math.random() < 0.4) this._igniteBuilding(b);
        }
        if (f.n-- <= 0) continue;
        for (let k = 0; k < 2; k++) {
          if (Math.random() > pSpread * 2.2) continue;
          const a = Math.atan2(wind.y, wind.x) + rnd(-1.6, 1.6) * (Math.random() < 0.3 ? 2 : 1);
          const d = rnd(6, 11);
          const nx = f.x + Math.cos(a) * d, nz = f.z + Math.sin(a) * d;
          const nk = Math.floor(nx / 7) * 10000 + Math.floor(nz / 7);
          if (this.burned.has(nk) || !burnable(nx, nz)) continue;
          next.push({ x: nx, z: nz, n: 3 });
        }
      }
      this.front = next.slice(0, 160);
      for (const [b, tb] of this.buildingsBurning) {
        const nt = tb + 0.25;
        this.buildingsBurning.set(b, nt);
        if (b.state === 2) { this.buildingsBurning.delete(b); continue; }
        g.buildings.addDamage(b, 0.012);
        const wooden = b.style === STYLE.HOUSE || b.kind === 'Сарай';
        if (wooden && nt > rnd(12, 30)) { g.buildings.collapseBuilding(b); this.buildingsBurning.delete(b); }
        else if (!wooden && Math.random() < 0.08) {
          const w = g.buildings.toWorld(b, Math.random() * b.w, Math.random() * b.h, Math.random() * b.d, V3());
          g.buildings.damageSphere(w.x, w.y, w.z, 4, 1.3, { push: 2, fireChance: 0.3 });
        }
        if (nt > 90) this.buildingsBurning.delete(b);
      }
      if (this.burning.size === 0 && this.buildingsBurning.size === 0 && this.front.length === 0 && this.t > 15) this.stop();
    }
  }
  weather() { const s = this.strength * Math.min(1, (this.burning.size + this.buildingsBurning.size * 3 + this.front.length * 0.3) / 40); return { tint: [0.75, 0.45, 0.25], tintAmt: 0.2 * s, dark: 0.15 * s, fog: 0.05 * s, wind: 0.25 * this.strength }; }
}

// ------------------------------------------------------------------ 11. blizzard
class Blizzard extends Disaster {
  constructor(mgr, def, pos, k) {
    super(mgr, def, pos, k);
    this.duration = 90 + 30 * k;
    this.fadeIn = 6;
    this.fadeOut = 15;
    this.tick = 3;
    const a = Math.random() * Math.PI * 2;
    this.g.environment.windDir.set(Math.cos(a), Math.sin(a));
    this.g.env.uWindDir.value.copy(this.g.environment.windDir);
  }
  update(dt) {
    const g = this.g;
    const s = this.strength;
    this.mgr.ice = Math.max(this.mgr.ice, smoothstep(10, 40, this.t) * s);
    for (const f of g.fx.fires) f.life -= dt * 2 * s;
    this.tick -= dt;
    if (this.tick <= 0 && this.t > 20) {
      this.tick = rnd(1, 3);
      const cam = g.cameraCtl.focus;
      for (const b of this.randomBuildingsNear(cam.x, cam.z, 700, 3)) {
        const weak = b.style === STYLE.INDUSTRIAL || b.style === STYLE.KHRUSH || b.style === STYLE.MALL || b.kind === 'Сарай' || b.style === STYLE.STAND;
        if (weak && b.roof === 0 && Math.random() < 0.3 * this.intensity) {
          const w = g.buildings.toWorld(b, b.w / 2, b.h - 0.5, b.d / 2, V3());
          g.buildings.damageSphere(w.x, w.y, w.z, Math.min(b.w, b.d) * 0.35, 1.6 * this.intensity + 0.4, { push: 0.5, noWindows: true });
          g.fx.alpha.spawn({ x: w.x, y: w.y + 2, z: w.z, vy: 2, life: 4, size0: 6, size1: 20, c0: [0.95, 0.97, 1, 0.8], c1: [1, 1, 1, 0], frame: PF.PUFF });
        }
      }
    }
    // blowing snow drifts near camera
    const c = g.camera.position;
    const w = g.environment.windDir;
    for (let i = 0; i < 3 * s * g.fx.spawnScale; i++) {
      const x = c.x + rnd(-80, 80), z = c.z + rnd(-80, 80);
      g.fx.alpha.spawn({ x, y: g.terrain.height(x, z) + rnd(0, 3), z, vx: w.x * 14, vy: rnd(0, 1), vz: w.y * 14, life: rnd(2, 4), size0: 6, size1: 14, c0: [0.95, 0.97, 1, 0.35], c1: [1, 1, 1, 0], frame: PF.PUFF });
    }
  }
  weather() {
    const s = this.strength;
    return { cloud: s, fog: (0.22 + 0.35 * this.intensity) * s, snow: s * (0.6 + 0.4 * this.intensity), wind: 0.7 * s, tint: [0.85, 0.9, 1], tintAmt: 0.35 * s, dark: 0.15 * s, snowfall: s };
  }
}

// ------------------------------------------------------------------ 12. sandstorm
class Sandstorm extends Disaster {
  constructor(mgr, def, pos, k) {
    super(mgr, def, pos, k);
    this.duration = 70 + 30 * k;
    this.fadeIn = 8;
    this.fadeOut = 15;
    const a = Math.random() * Math.PI * 2;
    this.dir = new THREE.Vector2(Math.cos(a), Math.sin(a));
    this.g.environment.windDir.copy(this.dir);
    this.g.env.uWindDir.value.copy(this.dir);
    this.tick = 0;
    this.field({
      x: 0, z: 0, r: 1e9, wakes: false,
      apply: (p, dt) => {
        if (p.mass > 0.6) return;
        const s = this.strength * this.intensity;
        p.vel.x += this.dir.x * 8 * s * dt;
        p.vel.z += this.dir.y * 8 * s * dt;
      },
    });
  }
  update(dt) {
    const g = this.g;
    const s = this.strength;
    const c = g.camera.position;
    // rolling sand walls
    for (let i = 0; i < 5 * s * g.fx.spawnScale; i++) {
      const x = c.x - this.dir.x * 120 + rnd(-150, 150), z = c.z - this.dir.y * 120 + rnd(-150, 150);
      g.fx.alpha.spawn({ x, y: g.terrain.height(x, z) + rnd(0, 25), z, vx: this.dir.x * rnd(18, 30), vy: rnd(0, 2), vz: this.dir.y * rnd(18, 30), life: rnd(6, 10), size0: 20, size1: 50, c0: [0.72, 0.53, 0.32, 0.4], c1: [0.75, 0.58, 0.38, 0], frame: PF.PUFF2, drag: 0.1, fadeIn: 0.15 });
    }
    this.tick -= dt;
    if (this.tick <= 0) {
      this.tick = 0.6;
      for (const b of this.randomBuildingsNear(c.x, c.z, 600, 4)) g.buildings.addDamage(b, 0.015 * this.intensity * s);
      const v = g.vehicles.player;
      if (v && !v.isAircraft) v.damage(0.6 * this.intensity * s);
      if (v && v.isAircraft) v.damage(1.5 * this.intensity * s);
    }
  }
  weather() {
    const s = this.strength;
    return { cloud: 0.6 * s, fog: (0.35 + 0.5 * this.intensity) * s, sand: 0.85 * s, wind: 0.9 * s, tint: [0.78, 0.56, 0.32], tintAmt: 0.75 * s, dark: 0.15 * s, sandfall: s };
  }
}

// ------------------------------------------------------------------ 13. hail
class Hail extends Disaster {
  constructor(mgr, def, pos, k) {
    super(mgr, def, pos, k);
    this.duration = 45 + 20 * k;
    this.acc = 0;
    this.tick = 0;
    this.size = 0.06 + 0.2 * k;
  }
  update(dt) {
    const g = this.g;
    const s = this.strength;
    const c = g.camera.position;
    const w = g.environment.windDir;
    this.acc += dt * 35 * s * (0.5 + this.intensity);
    while (this.acc > 1) {
      this.acc -= 1;
      const x = c.x + rnd(-110, 110), z = c.z + rnd(-110, 110);
      const gy = g.terrain.height(x, z);
      g.debris.spawnHail(x, Math.max(c.y, gy) + rnd(40, 70), z, this.size * rnd(0.6, 1.4), V3(w.x * 4, -30, w.y * 4));
    }
    this.tick -= dt;
    if (this.tick <= 0 && this.strength > 0.3) {
      this.tick = 0.3;
      for (const b of this.randomBuildingsNear(c.x, c.z, 400, 5)) g.buildings.addDamage(b, 0.03 * this.intensity * s);
      if (this.intensity > 0.55) g.props.query(c.x + rnd(-150, 150), c.z + rnd(-150, 150), 40, (it) => {
        if (it.kind === 'car' && !it.wreck && Math.random() < 0.06 * this.intensity) { g.props.carWreck(it); g.fx.glass(it.x, it.y + 1.2, it.z, 6); }
      });
      const v = g.vehicles.player;
      if (v && !v.def.heavy) v.damage(1.5 * this.intensity * s);
      for (let i = 0; i < 6; i++) g.fx.alpha.spawn({ x: c.x + rnd(-40, 40), y: c.y + rnd(5, 20), z: c.z + rnd(-40, 40), vx: rnd(-1, 1), vy: -2, vz: rnd(-1, 1), life: rnd(3, 5), size0: 0.25, size1: 0.2, rotV: rnd(-6, 6), c0: [0.3, 0.45, 0.2, 1], c1: [0.35, 0.4, 0.2, 0.8], frame: PF.LEAF, grav: 2 });
    }
    this.mgr.levels.hail = Math.max(this.mgr.levels.hail, s * (0.5 + this.intensity * 0.5));
  }
  weather() {
    const s = this.strength;
    return { cloud: s, dark: 0.5 * s, wet: 0.6 * s, wind: 0.35 * s, snow: 0.3 * s * this.intensity, hailfall: s, fog: 0.04 * s };
  }
}

// ------------------------------------------------------------------ strikes
class Strike extends Disaster {
  constructor(mgr, def, pos, k) {
    super(mgr, def, pos, k);
    this.duration = def.id === 'gravity' ? 12 : def.id === 'cluster' ? 6 : def.id === 'missile' ? 5 : 8;
    this.fadeIn = 0.1;
    this.fadeOut = 0.1;
    const g = this.g;
    const p = this.pos;
    if (def.id === 'bomb') {
      g.projectiles.fire('bomb', V3(p.x + rnd(-20, 20), p.y + 450, p.z + rnd(-20, 20)), V3(0, -1, 0), null, V3(0, -40, 0));
      const pr = g.projectiles.list[g.projectiles.list.length - 1];
      pr.w = { ...pr.w, radius: 14 + 14 * k, power: 3 + 4 * k };
      g.audio?.weapon('drop', p);
    } else if (def.id === 'missile') {
      const a = Math.random() * Math.PI * 2;
      const start = V3(p.x + Math.cos(a) * 700, p.y + 260, p.z + Math.sin(a) * 700);
      g.projectiles.fire('missile', start, p.clone().sub(start).normalize(), null, null, p);
      const pr = g.projectiles.list[g.projectiles.list.length - 1];
      pr.w = { ...pr.w, radius: 10 + 10 * k, power: 2.6 + 3 * k };
      pr.life = 12;
    } else if (def.id === 'cluster') {
      this.n = 10 + Math.round(14 * k);
      this.fired = 0;
    } else if (def.id === 'mega') {
      this.delay = 0.1;
    } else if (def.id === 'gravity') {
      this.center = V3(p.x, g.terrain.height(p.x, p.z) + 30, p.z);
      const sph = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.MeshBasicMaterial({ color: 0x050008 }));
      const halo = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), swirlMaterial([0.5, 0.2, 0.9], [0.9, 0.6, 1.0], 0.8, 3, 0.9));
      halo.material.blending = THREE.AdditiveBlending;
      this.halo = halo;
      this.sph = sph;
      const grp = this.add(new THREE.Group());
      grp.add(sph, halo);
      grp.position.copy(this.center);
      this.grp = grp;
      this.R = 50 + 60 * k;
      this.field({
        x: p.x, z: p.z, r: this.R * 2.5, wakes: true,
        apply: (pc, dt) => {
          const d = this.center.clone().sub(pc.pos);
          const L = d.length() + 1;
          if (L > this.R * 2.5) return;
          const f = (this.imploded ? -120 : 70) * this.intensity / Math.max(1, Math.sqrt(pc.mass)) * (1 / (1 + L / this.R));
          pc.vel.addScaledVector(d.normalize(), f * dt);
          if (!this.imploded) pc.vel.multiplyScalar(1 - 0.8 * dt);
          if (L < 8 && !this.imploded) pc.shrink = Math.max(0.05, pc.shrink - dt * 2);
        },
      });
    }
  }
  update(dt) {
    const g = this.g, p = this.pos, id = this.def.id, k = this.intensity;
    if (id === 'cluster') {
      const target = Math.min(this.n, Math.floor((this.t / 2.5) * this.n));
      while (this.fired < target) {
        this.fired++;
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * (40 + 60 * k);
        const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
        g.destruction.explode(x, g.terrain.height(x, z) + 1, z, 7 + 4 * k, 1.6 + k, { fire: 0.4, silent: this.fired % 2 === 0 });
      }
    } else if (id === 'mega') {
      if (this.delay !== null && this.t > this.delay) {
        this.delay = null;
        const R = 35 + 45 * k;
        g.destruction.explode(p.x, p.y + 5, p.z, R, 6 + 8 * k, { fire: 1, fxScale: 0.9 });
        g.environment.lightning(1.5);
        g.audio?.impactBoom(p.x, p.y, p.z);
        for (let i = 0; i < 16; i++) { const a = Math.random() * 6.28, r = rnd(0.3, 1.2) * R; g.fx.ignite(p.x + Math.cos(a) * r, g.terrain.height(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r) + 1, p.z + Math.sin(a) * r, rnd(3, 6), rnd(30, 60)); }
      }
    } else if (id === 'gravity') {
      const c = this.center;
      const grow = Math.min(1, this.t / 1.5);
      this.sph.scale.setScalar((4 + 6 * k) * grow * (this.imploded ? 0.01 : 1));
      this.halo.scale.setScalar((9 + 12 * k) * grow * (1 + 0.1 * Math.sin(this.t * 10)));
      this.halo.material.uniforms.uTime.value = this.t;
      if (!this.imploded) {
        this.tick = (this.tick || 0) - dt;
        if (this.tick <= 0) {
          this.tick = 0.2;
          // tear material towards the anomaly
          const list = g.buildings.query(c.x - this.R, c.z - this.R, c.x + this.R, c.z + this.R, []);
          for (const b of list) {
            if (b.state === 2) continue;
            const qx = clamp(c.x, b.aabb[0], b.aabb[2]), qz = clamp(c.z, b.aabb[1], b.aabb[3]);
            const d = Math.hypot(qx - c.x, qz - c.z);
            if (d > this.R) continue;
            const lx = qx + (c.x - qx) * 0.0, lz = qz;
            g.buildings.damageSphere(lx, Math.min(c.y, b.baseY + b.h * Math.random()), lz, 5 + 4 * k, 1.1 * k * (1 - d / this.R) + 0.3, { push: 2, mode: 'fly' });
          }
          g.props.query(c.x, c.z, this.R, (it, d) => {
            if (Math.random() > 0.25) return;
            const dx = (c.x - it.x) / (d + 0.1), dz = (c.z - it.z) / (d + 0.1);
            if (it.kind === 'tree') { g.props.treeHide(it); g.debris.spawnTree(it, dx, dz, 10); }
            else if (it.kind === 'car') { g.props.carHide(it); g.debris.spawnCar(it, V3(dx * 10, 8, dz * 10)); }
            else if (it.kind === 'lamp') { g.props.lampHide(it); g.debris.spawnLamp(it, dx * 8, dz * 8); }
          });
          for (const v of g.vehicles.list) {
            const d = v.pos.clone().sub(c);
            const L = d.length();
            if (L < this.R * 2) { v.vel.addScaledVector(d.normalize(), -8 * k * (1 - L / (this.R * 2))); v.onGround = false; v.damage(3); }
          }
        }
        for (let i = 0; i < 10 * g.fx.spawnScale; i++) {
          const a = Math.random() * Math.PI * 2, b = Math.random() * Math.PI - Math.PI / 2;
          const r = this.R * rnd(0.6, 1.4);
          const x = c.x + Math.cos(a) * Math.cos(b) * r, y = c.y + Math.sin(b) * r * 0.5, z = c.z + Math.sin(a) * Math.cos(b) * r;
          g.fx.add.spawn({ x, y, z, vx: (c.x - x) * 1.2, vy: (c.y - y) * 1.2, vz: (c.z - z) * 1.2, life: 0.8, size0: 0.6, size1: 0.1, c0: [0.7, 0.4, 1, 1], c1: [0.3, 0.1, 0.6, 0], frame: PF.SPARK, stretch: 1 });
        }
        g.fx.lightReq.push({ x: c.x, y: c.y, z: c.z, intensity: 80, dist: this.R * 3, life: 0, t: 0, fire: true, color: new THREE.Color(0x9b5cff) });
        this.mgr.levels.tornado = Math.max(this.mgr.levels.tornado, 0.5 * clamp(1 - this.camDist(c.x, c.z) / 900, 0, 1));
        if (this.t > this.duration - 3) {
          this.imploded = true;
          g.destruction.explode(c.x, c.y, c.z, this.R * 0.9, 4 + 6 * k, { fire: 0.2, color: [0.7, 0.45, 1], fxScale: 0.7, noCrater: true });
          g.environment.lightning(1);
          g.fx.ring(c.x, c.y - 25, c.z, this.R * 3, 0.9, [0.7, 0.5, 1]);
        }
      }
    }
  }
}

const CLASSES = {
  tornado: Tornado, quake: Quake, flood: Flood, tsunami: Tsunami, volcano: Volcano, meteors: Meteors, asteroid: Asteroid,
  lightning: Storm, hurricane: Hurricane, wildfire: Wildfire, blizzard: Blizzard, sandstorm: Sandstorm, hail: Hail,
  bomb: Strike, missile: Strike, cluster: Strike, mega: Strike, gravity: Strike,
};

// ------------------------------------------------------------------ manager
export class DisasterManager {
  constructor(game) {
    this.game = game;
    this.active = [];
    this.precip = new Precipitation(game.scene);
    this.levels = { tornado: 0, rumble: 0, hail: 0, water: 0 };
    this.bolts = [];
    this.boltMat = new THREE.MeshBasicMaterial({ color: 0xe8f0ff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.waterLevel = game.terrain.baseWaterLevel;
  }

  start(id, pos = null, intensity = 0.6) {
    const def = DISASTERS.find((d) => d.id === id);
    if (!def) return null;
    const g = this.game;
    if (!pos) pos = g.cameraCtl.focus.clone();
    pos = pos.clone();
    pos.y = g.terrain.height(pos.x, pos.z);
    const D = new CLASSES[id](this, def, pos, clamp(intensity, 0.05, 1));
    this.active.push(D);
    if (def.kind === 'natural') g.ui?.toast(`${def.name}: интенсивность ${Math.round(intensity * 100)}%`);
    g.stats.disasters = (g.stats.disasters || 0) + 1;
    return D;
  }

  stop(d) { d.stop(); }
  stopAll() { for (const d of this.active) d.stop(); }

  // lightning bolt geometry (camera-facing ribbons)
  bolt(from, to, power = 1) {
    const g = this.game;
    const segs = [];
    const build = (a, b, depth, width) => {
      const pts = [a.clone()];
      const n = 10;
      const L = a.distanceTo(b);
      for (let i = 1; i < n; i++) {
        const p = a.clone().lerp(b, i / n);
        p.x += rnd(-1, 1) * L * 0.05; p.z += rnd(-1, 1) * L * 0.05; p.y += rnd(-1, 1) * L * 0.02;
        pts.push(p);
      }
      pts.push(b.clone());
      for (let i = 0; i < pts.length - 1; i++) segs.push([pts[i], pts[i + 1], width]);
      if (depth > 0) {
        for (let k = 0; k < 3; k++) {
          const i = 2 + Math.floor(Math.random() * (pts.length - 4));
          const s = pts[i];
          const e = s.clone().add(V3(rnd(-1, 1) * L * 0.25, -L * rnd(0.1, 0.3), rnd(-1, 1) * L * 0.25));
          build(s, e, depth - 1, width * 0.5);
        }
      }
    };
    build(from, to, 2, 2.2 * power);
    const cam = g.camera.position;
    const pos = [];
    for (const [a, b, w] of segs) {
      const d = b.clone().sub(a);
      const view = a.clone().sub(cam);
      const side = d.clone().cross(view).normalize().multiplyScalar(w);
      pos.push(a.x - side.x, a.y - side.y, a.z - side.z, a.x + side.x, a.y + side.y, a.z + side.z, b.x + side.x, b.y + side.y, b.z + side.z);
      pos.push(a.x - side.x, a.y - side.y, a.z - side.z, b.x + side.x, b.y + side.y, b.z + side.z, b.x - side.x, b.y - side.y, b.z - side.z);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const mesh = new THREE.Mesh(geo, this.boltMat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 9;
    g.scene.add(mesh);
    this.bolts.push({ mesh, t: 0, life: 0.35 });
    g.environment.lightning(0.9 * power);
    g.fx.light(to.x, to.y + 10, to.z, 200 * power, 600, 0.3, 0xbfd4ff);
    g.fx.add.spawn({ x: to.x, y: to.y + 2, z: to.z, life: 0.3, size0: 30, size1: 10, c0: [0.8, 0.9, 1, 1], c1: [0.6, 0.7, 1, 0], frame: PF.GLOW });
    g.audio?.thunder(to.x, to.y, to.z, to.distanceTo(cam) < 300);
  }

  update(dt) {
    const g = this.game;
    this.levels.tornado = 0;
    this.levels.rumble = 0;
    this.levels.hail = 0;
    this.levels.water = 0;
    this.quakeAmp = 0;
    this.ash = 0;
    this.ice = 0;
    this.flood = 0;
    this.waterTarget = g.terrain.baseWaterLevel;
    for (const d of this.active) d.step(dt);
    for (let i = this.active.length - 1; i >= 0; i--) {
      if (this.active[i].done) { this.active[i].dispose(); this.active.splice(i, 1); }
    }
    // compose weather
    const base = { cloud: 0.25, fog: 0, dark: 0, wet: 0, wind: 0.1, snow: 0, sand: 0, tintAmt: 0 };
    const tint = new THREE.Color(0.6, 0.6, 0.6);
    let rain = 0, snowfall = 0, sandfall = 0, hailfall = 0, tintBest = 0;
    for (const d of this.active) {
      const w = d.weather();
      if (!w) continue;
      for (const k of ['cloud', 'fog', 'dark', 'wet', 'wind', 'snow', 'sand']) if (w[k] !== undefined) base[k] = Math.max(base[k], w[k]);
      if (w.tintAmt && w.tintAmt > tintBest) { tintBest = w.tintAmt; tint.setRGB(...w.tint); }
      rain = Math.max(rain, w.rain || 0);
      snowfall = Math.max(snowfall, w.snowfall || 0);
      sandfall = Math.max(sandfall, w.sandfall || 0);
      hailfall = Math.max(hailfall, w.hailfall || 0);
    }
    const env = g.environment;
    const T = env.target;
    for (const k of ['cloud', 'fog', 'dark', 'wet', 'wind', 'snow', 'sand']) T[k] = base[k];
    // keep snow/sand on the ground until it melts away slowly
    T.tintAmt = tintBest;
    T.tint.copy(tint);
    if (!this.active.length) { env.windDir.lerp(new THREE.Vector2(1, 0.3).normalize(), dt * 0.05); g.env.uWindDir.value.copy(env.windDir); }
    // precipitation
    const P = this.precip.levels;
    P.rain = rain * (env.weather.snow > 0.4 ? 0 : 1);
    P.snow = snowfall;
    P.sand = sandfall;
    P.hail = hailfall;
    P.ash = this.ash;
    const light = g.fx.alpha.uniforms.uLight.value;
    this.precip.update(g.env.uTime.value, g.camera.position, new THREE.Vector2(env.windDir.x * env.weather.wind * 14, env.windDir.y * env.weather.wind * 14), light);
    // water level
    this.waterLevel += (this.waterTarget - this.waterLevel) * Math.min(1, dt * 0.35);
    if (Math.abs(this.waterLevel - g.terrain.waterLevel) > 0.005) g.terrain.setWaterLevel(this.waterLevel);
    const wu = g.terrain.waterUniforms;
    wu.uFlood.value += (Math.min(0.85, this.flood) - wu.uFlood.value) * Math.min(1, dt * 0.5);
    wu.uIce.value += (this.ice - wu.uIce.value) * Math.min(1, dt * 0.15);
    // quake sway uniform
    g.env.uQuake.value += (this.quakeAmp - g.env.uQuake.value) * Math.min(1, dt * 4);
    // bolts
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.t += dt;
      b.mesh.visible = Math.random() > 0.25;
      this.boltMat.opacity = 1;
      if (b.t > b.life) { g.scene.remove(b.mesh); b.mesh.geometry.dispose(); this.bolts.splice(i, 1); }
    }
    // audio levels
    if (g.audio) {
      g.audio.levels.tornado = this.levels.tornado;
      g.audio.levels.rumble = Math.max(this.levels.rumble, this.quakeAmp);
      g.audio.levels.hail = this.levels.hail;
      if (this.levels.water) g.audio.levels.water = Math.max(g.audio.levels.water, this.levels.water);
    }
  }

  reset() {
    for (const d of this.active) d.dispose();
    this.active = [];
    for (const b of this.bolts) this.game.scene.remove(b.mesh);
    this.bolts = [];
    this.waterLevel = this.game.terrain.baseWaterLevel;
    const T = this.game.environment.target;
    Object.assign(T, { cloud: 0.25, fog: 0, dark: 0, wet: 0, wind: 0.1, snow: 0, sand: 0, tintAmt: 0 });
    const w = this.game.environment.weather;
    Object.assign(w, { cloud: 0.25, fog: 0, dark: 0, wet: 0, wind: 0.1, snow: 0, sand: 0, tintAmt: 0 });
    this.game.env.uQuake.value = 0;
  }
}
