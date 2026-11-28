import * as THREE from 'three';
import { RNG } from '../core/utils.js';

// Texture atlas frames (4x4)
export const PF = {
  PUFF: 0, PUFF2: 1, FLAME: 2, SPARK: 3, CHIP: 4, STREAK: 5, FLAKE: 6, RING: 7,
  SHARD: 8, LEAF: 9, PUFF3: 10, GLOW: 11, EMBER: 12, SPLASH: 13, HAIL: 14, SAND: 15,
};

function makeAtlas() {
  const S = 128, N = 4;
  const c = document.createElement('canvas');
  c.width = c.height = S * N;
  const ctx = c.getContext('2d');
  const rng = new RNG(1234);
  const cell = (i, fn) => {
    const x = (i % N) * S, y = Math.floor(i / N) * S;
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.rect(0, 0, S, S);
    ctx.clip();
    fn(ctx);
    ctx.restore();
  };
  const puff = (ctx, blobs, soft) => {
    for (let k = 0; k < blobs; k++) {
      const r = rng.range(18, 40) * (soft ? 1.1 : 0.9);
      const px = 64 + rng.range(-26, 26), py = 64 + rng.range(-26, 26);
      const g = ctx.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, `rgba(255,255,255,${soft ? 0.32 : 0.45})`);
      g.addColorStop(0.6, `rgba(255,255,255,${soft ? 0.14 : 0.2})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S, S);
    }
    // global soft falloff
    const g = ctx.createRadialGradient(64, 64, 20, 64, 64, 64);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    ctx.globalCompositeOperation = 'source-over';
  };
  cell(PF.PUFF, (ctx) => puff(ctx, 9, true));
  cell(PF.PUFF2, (ctx) => puff(ctx, 14, false));
  cell(PF.PUFF3, (ctx) => puff(ctx, 22, false));
  cell(PF.FLAME, (ctx) => {
    for (let k = 0; k < 6; k++) {
      const px = 64 + rng.range(-12, 12), py = 74 + rng.range(-14, 14);
      const g = ctx.createRadialGradient(px, py, 0, px, py, rng.range(30, 50));
      g.addColorStop(0, 'rgba(255,255,255,0.7)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.25)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S, S);
    }
  });
  cell(PF.SPARK, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.15, 'rgba(255,255,255,0.8)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.15)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  });
  cell(PF.GLOW, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.3, 'rgba(255,255,255,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  });
  cell(PF.EMBER, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 28);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  });
  cell(PF.CHIP, (ctx) => {
    ctx.fillStyle = '#fff';
    for (let k = 0; k < 1; k++) {
      ctx.beginPath();
      ctx.moveTo(40, 30); ctx.lineTo(92, 40); ctx.lineTo(100, 86); ctx.lineTo(60, 100); ctx.lineTo(28, 72);
      ctx.fill();
    }
  });
  cell(PF.STREAK, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, S);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.8)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(58, 0, 12, S);
  });
  cell(PF.FLAKE, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 40);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.6)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  });
  cell(PF.RING, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 30, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.75, 'rgba(255,255,255,0.8)');
    g.addColorStop(0.9, 'rgba(255,255,255,0.3)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  });
  cell(PF.SHARD, (ctx) => {
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath(); ctx.moveTo(64, 20); ctx.lineTo(84, 100); ctx.lineTo(48, 80); ctx.fill();
  });
  cell(PF.LEAF, (ctx) => {
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(64, 20); ctx.quadraticCurveTo(100, 64, 64, 108); ctx.quadraticCurveTo(28, 64, 64, 20); ctx.fill();
  });
  cell(PF.SPLASH, (ctx) => {
    for (let k = 0; k < 30; k++) {
      ctx.fillStyle = `rgba(255,255,255,${rng.range(0.3, 0.8)})`;
      ctx.beginPath(); ctx.arc(64 + rng.range(-40, 40), 64 + rng.range(-40, 40), rng.range(2, 6), 0, 6.3); ctx.fill();
    }
  });
  cell(PF.HAIL, (ctx) => {
    const g = ctx.createRadialGradient(54, 54, 4, 64, 64, 44);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.8, 'rgba(220,235,255,0.9)');
    g.addColorStop(1, 'rgba(220,235,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(64, 64, 44, 0, 6.3); ctx.fill();
  });
  cell(PF.SAND, (ctx) => {
    for (let k = 0; k < 60; k++) {
      ctx.fillStyle = `rgba(255,255,255,${rng.range(0.2, 0.7)})`;
      ctx.fillRect(rng.range(10, 118), rng.range(10, 118), 2, 2);
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const VERT = /* glsl */ `
attribute vec3 iPos;
attribute vec4 iColor;
attribute vec4 iData; // size, rotation, frame, stretch
attribute vec3 iVel;
varying vec2 vUv;
varying vec4 vColor;
uniform float uLight;
#include <fog_pars_vertex>
void main() {
  float size = iData.x;
  float rot = iData.y;
  float frame = iData.z;
  float stretch = iData.w;
  vec4 mvPosition = modelViewMatrix * vec4(iPos, 1.0);
  #define mv mvPosition
  vec2 corner = position.xy;
  if (stretch > 0.0) {
    vec3 vv = (modelViewMatrix * vec4(iVel, 0.0)).xyz;
    vec2 d = normalize(vv.xy + vec2(1e-5));
    vec2 n = vec2(-d.y, d.x);
    float len = size * (1.0 + stretch * length(iVel) * 0.08);
    mv.xy += d * corner.y * len + n * corner.x * size * 0.35;
  } else {
    float c = cos(rot), s = sin(rot);
    mv.xy += vec2(c * corner.x - s * corner.y, s * corner.x + c * corner.y) * size;
  }
  gl_Position = projectionMatrix * mv;
  #include <fog_vertex>
  float fx = mod(frame, 4.0), fy = floor(frame / 4.0);
  vUv = (vec2(fx, 3.0 - fy) + (corner + 0.5)) / 4.0;
  vColor = iColor;
  #ifdef LIT
  vColor.rgb *= uLight;
  #endif
  // fade very near camera to hide clipping
  float dz = -mv.z;
  vColor.a *= smoothstep(0.5, 3.0, dz);
}`;

const FRAG = /* glsl */ `
uniform sampler2D uMap;
#include <fog_pars_fragment>
varying vec2 vUv;
varying vec4 vColor;
void main() {
  vec4 t = texture2D(uMap, vUv);
  vec4 c = vec4(vColor.rgb * t.rgb, vColor.a * t.a);
  if (c.a < 0.004) discard;
  gl_FragColor = c;
  #include <fog_fragment>
}`;

export class ParticleSystem {
  constructor(scene, { max = 5000, additive = false, lit = false, atlas }) {
    this.max = max;
    this.n = 0;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.size0 = new Float32Array(max);
    this.size1 = new Float32Array(max);
    this.rot = new Float32Array(max);
    this.rotV = new Float32Array(max);
    this.c0 = new Float32Array(max * 4);
    this.c1 = new Float32Array(max * 4);
    this.frame = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.stretch = new Float32Array(max);
    this.wind = new Float32Array(max);
    this.fadeIn = new Float32Array(max);

    const geo = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aVel = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aData = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPos', this.aPos);
    geo.setAttribute('iVel', this.aVel);
    geo.setAttribute('iColor', this.aColor);
    geo.setAttribute('iData', this.aData);
    geo.instanceCount = 0;
    this.uniforms = { uMap: { value: atlas }, uLight: { value: 1 }, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) };
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      fog: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      defines: lit ? { LIT: 1 } : {},
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 6 : 5;
    this.geo = geo;
    scene.add(this.mesh);
    this.windX = 0;
    this.windZ = 0;
  }

  // p: {x,y,z, vx,vy,vz, life, size0, size1, rot, rotV, c0:[r,g,b,a], c1:[...], frame, grav, drag, stretch, wind}
  spawn(p) {
    let i;
    if (this.n < this.max) i = this.n++;
    else i = Math.floor(Math.random() * this.max); // overwrite random when saturated
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = p.vx || 0; this.vel[i * 3 + 1] = p.vy || 0; this.vel[i * 3 + 2] = p.vz || 0;
    this.life[i] = 0;
    this.maxLife[i] = p.life || 1;
    this.size0[i] = p.size0 ?? 1;
    this.size1[i] = p.size1 ?? this.size0[i];
    this.rot[i] = p.rot ?? Math.random() * 6.28;
    this.rotV[i] = p.rotV ?? 0;
    const c0 = p.c0 || [1, 1, 1, 1], c1 = p.c1 || c0;
    for (let k = 0; k < 4; k++) { this.c0[i * 4 + k] = c0[k]; this.c1[i * 4 + k] = c1[k]; }
    this.frame[i] = p.frame ?? 0;
    this.grav[i] = p.grav ?? 0;
    this.drag[i] = p.drag ?? 0;
    this.stretch[i] = p.stretch ?? 0;
    this.wind[i] = p.wind ?? 0;
    this.fadeIn[i] = p.fadeIn ?? 0;
    return i;
  }

  update(dt, groundFn) {
    let n = this.n;
    const P = this.pos, V = this.vel;
    const ap = this.aPos.array, av = this.aVel.array, ac = this.aColor.array, ad = this.aData.array;
    let w = 0;
    for (let i = 0; i < n; i++) {
      const l = this.life[i] + dt;
      if (l >= this.maxLife[i]) continue;
      this.life[i] = l;
      const t = l / this.maxLife[i];
      const d = 1 - this.drag[i] * dt;
      V[i * 3] = V[i * 3] * d + this.windX * this.wind[i] * dt;
      V[i * 3 + 1] = V[i * 3 + 1] * d - this.grav[i] * dt;
      V[i * 3 + 2] = V[i * 3 + 2] * d + this.windZ * this.wind[i] * dt;
      P[i * 3] += V[i * 3] * dt;
      P[i * 3 + 1] += V[i * 3 + 1] * dt;
      P[i * 3 + 2] += V[i * 3 + 2] * dt;
      if (this.grav[i] > 0 && groundFn && (i & 3) === 0) {
        const gy = groundFn(P[i * 3], P[i * 3 + 2]);
        if (P[i * 3 + 1] < gy) { P[i * 3 + 1] = gy; V[i * 3 + 1] *= -0.25; V[i * 3] *= 0.6; V[i * 3 + 2] *= 0.6; }
      }
      this.rot[i] += this.rotV[i] * dt;
      // compact into slot w
      if (w !== i) {
        P[w * 3] = P[i * 3]; P[w * 3 + 1] = P[i * 3 + 1]; P[w * 3 + 2] = P[i * 3 + 2];
        V[w * 3] = V[i * 3]; V[w * 3 + 1] = V[i * 3 + 1]; V[w * 3 + 2] = V[i * 3 + 2];
        this.life[w] = l; this.maxLife[w] = this.maxLife[i];
        this.size0[w] = this.size0[i]; this.size1[w] = this.size1[i];
        this.rot[w] = this.rot[i]; this.rotV[w] = this.rotV[i];
        for (let k = 0; k < 4; k++) { this.c0[w * 4 + k] = this.c0[i * 4 + k]; this.c1[w * 4 + k] = this.c1[i * 4 + k]; }
        this.frame[w] = this.frame[i]; this.grav[w] = this.grav[i]; this.drag[w] = this.drag[i];
        this.stretch[w] = this.stretch[i]; this.wind[w] = this.wind[i]; this.fadeIn[w] = this.fadeIn[i];
      }
      ap[w * 3] = P[w * 3]; ap[w * 3 + 1] = P[w * 3 + 1]; ap[w * 3 + 2] = P[w * 3 + 2];
      av[w * 3] = V[w * 3]; av[w * 3 + 1] = V[w * 3 + 1]; av[w * 3 + 2] = V[w * 3 + 2];
      const a = this.fadeIn[w] > 0 ? Math.min(1, t / this.fadeIn[w]) : 1;
      for (let k = 0; k < 4; k++) ac[w * 4 + k] = this.c0[w * 4 + k] + (this.c1[w * 4 + k] - this.c0[w * 4 + k]) * t;
      ac[w * 4 + 3] *= a;
      ad[w * 4] = this.size0[w] + (this.size1[w] - this.size0[w]) * t;
      ad[w * 4 + 1] = this.rot[w];
      ad[w * 4 + 2] = this.frame[w];
      ad[w * 4 + 3] = this.stretch[w];
      w++;
    }
    this.n = w;
    this.geo.instanceCount = w;
    for (const a of [this.aPos, this.aVel, this.aColor, this.aData]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, w * a.itemSize);
      a.needsUpdate = true;
    }
  }

  clear() { this.n = 0; this.geo.instanceCount = 0; }
}

export function createParticleSystems(scene) {
  const atlas = makeAtlas();
  return {
    atlas,
    alpha: new ParticleSystem(scene, { max: 7000, additive: false, lit: true, atlas }),
    add: new ParticleSystem(scene, { max: 5000, additive: true, lit: false, atlas }),
  };
}
