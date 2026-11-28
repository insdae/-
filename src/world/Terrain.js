import * as THREE from 'three';
import { HALF, SIZE, ZN, ZONE, escarpX, riverX, RIVER_HALF_W, VALLEY_Y, RIVER_WATER_Y } from './constants.js';
import { smoothstep, lerp, fbm2, hash2, clamp } from '../core/utils.js';
import { PLACES, districtAt } from './CityGen.js';

const TN = 400; // terrain segments per side
const TS = SIZE / TN; // 10 m spacing

export function baseHeight(x, z) {
  const ex = escarpX(z);
  const t = smoothstep(ex - 40, ex + 105, x);
  let h = VALLEY_Y * t;
  // gentle undulation on plateau, flatter in the very center
  const center = smoothstep(250, 900, Math.hypot(x, z));
  h += (fbm2(x / 520 + 3.1, z / 520 - 1.7, 3) - 0.5) * 3.2 * (1 - t) * center;
  // east bank rises gently
  const rx = riverX(z);
  h += smoothstep(rx + 120, rx + 900, x) * 5;
  // river channel
  const d = Math.abs(x - rx);
  const k = 1 - smoothstep(RIVER_HALF_W - 14, RIVER_HALF_W + 18, d);
  h = lerp(h, -21.5, k);
  // pond in Park Pobedy
  const pd = Math.hypot(x - PLACES.pond.x, z - PLACES.pond.z);
  if (pd < 95) h = lerp(h, -3.2, 1 - smoothstep(PLACES.pond.r - 16, PLACES.pond.r + 10, pd));
  return h;
}

const ZONE_COLORS = {
  [ZONE.EMPTY]: [[0.27, 0.36, 0.15], [0.4, 0.43, 0.22]],
  [ZONE.ROAD]: [[0.21, 0.21, 0.22], [0.25, 0.25, 0.26]],
  [ZONE.SIDEWALK]: [[0.55, 0.54, 0.52], [0.6, 0.59, 0.56]],
  [ZONE.WATER]: [[0.27, 0.26, 0.18], [0.32, 0.3, 0.22]],
  [ZONE.PARK]: [[0.22, 0.36, 0.13], [0.3, 0.43, 0.17]],
  [ZONE.BUILDING]: [[0.3, 0.3, 0.29], [0.34, 0.33, 0.31]],
  [ZONE.PLAZA]: [[0.66, 0.62, 0.55], [0.72, 0.68, 0.6]],
  [ZONE.RAIL]: [[0.36, 0.33, 0.29], [0.42, 0.38, 0.33]],
  [ZONE.YARD]: [[0.5, 0.49, 0.46], [0.56, 0.55, 0.52]],
  [ZONE.FIELD]: [[0.22, 0.5, 0.18], [0.27, 0.58, 0.22]],
  [ZONE.SAND]: [[0.76, 0.69, 0.5], [0.83, 0.76, 0.57]],
  [ZONE.FOREST]: [[0.22, 0.31, 0.14], [0.29, 0.35, 0.17]],
  [ZONE.PLOT]: [[0.33, 0.42, 0.2], [0.42, 0.36, 0.24]],
  [ZONE.PARKING]: [[0.27, 0.27, 0.28], [0.31, 0.31, 0.32]],
  [ZONE.RESERVED]: [[0.36, 0.45, 0.22], [0.4, 0.47, 0.25]],
  [ZONE.PATH]: [[0.7, 0.65, 0.54], [0.76, 0.7, 0.58]],
};

export class Terrain {
  constructor(scene, envUniforms) {
    this.scene = scene;
    this.env = envUniforms;
    this.N = TN + 1;
    this.h = new Float32Array(this.N * this.N);
    for (let j = 0; j < this.N; j++)
      for (let i = 0; i < this.N; i++) this.h[j * this.N + i] = baseHeight(-HALF + i * TS, -HALF + j * TS);
    this.h0 = this.h.slice();
    this.waterLevel = RIVER_WATER_Y;
    this.baseWaterLevel = RIVER_WATER_Y;
  }

  // Exact height of the rendered triangulated surface
  height(x, z) {
    let fx = (x + HALF) / TS, fz = (z + HALF) / TS;
    fx = clamp(fx, 0, TN - 1e-4);
    fz = clamp(fz, 0, TN - 1e-4);
    const i = Math.floor(fx), j = Math.floor(fz);
    const u = fx - i, v = fz - j;
    const N = this.N, h = this.h;
    const a = h[j * N + i], d = h[j * N + i + 1], b = h[(j + 1) * N + i], c = h[(j + 1) * N + i + 1];
    if (u + v <= 1) return a + (d - a) * u + (b - a) * v;
    return c + (b - c) * (1 - u) + (d - c) * (1 - v);
  }

  heightOriginal(x, z) {
    let fx = (x + HALF) / TS, fz = (z + HALF) / TS;
    fx = clamp(fx, 0, TN - 1e-4);
    fz = clamp(fz, 0, TN - 1e-4);
    const i = Math.floor(fx), j = Math.floor(fz);
    const u = fx - i, v = fz - j;
    const N = this.N, h = this.h0;
    const a = h[j * N + i], d = h[j * N + i + 1], b = h[(j + 1) * N + i], c = h[(j + 1) * N + i + 1];
    if (u + v <= 1) return a + (d - a) * u + (b - a) * v;
    return c + (b - c) * (1 - u) + (d - c) * (1 - v);
  }

  normal(x, z, out = new THREE.Vector3()) {
    const e = 2;
    const hx = this.height(x + e, z) - this.height(x - e, z);
    const hz = this.height(x, z + e) - this.height(x, z - e);
    return out.set(-hx / (2 * e), 1, -hz / (2 * e)).normalize();
  }

  build(zone) {
    // --------------------------------------------- geometry
    const N = this.N;
    const pos = new Float32Array(N * N * 3);
    const nor = new Float32Array(N * N * 3);
    const uv = new Float32Array(N * N * 2);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const k = j * N + i;
        pos[k * 3] = -HALF + i * TS;
        pos[k * 3 + 1] = this.h[k];
        pos[k * 3 + 2] = -HALF + j * TS;
        uv[k * 2] = i / TN;
        uv[k * 2 + 1] = 1 - j / TN;
      }
    const idx = new Uint32Array(TN * TN * 6);
    let p = 0;
    for (let j = 0; j < TN; j++)
      for (let i = 0; i < TN; i++) {
        const a = j * N + i, b = (j + 1) * N + i, c = (j + 1) * N + i + 1, d = j * N + i + 1;
        idx[p++] = a; idx[p++] = b; idx[p++] = d;
        idx[p++] = b; idx[p++] = c; idx[p++] = d;
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('aDelta', new THREE.BufferAttribute(new Float32Array(N * N), 1));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.geo = g;
    this._updateNormals(0, 0, TN, TN);
    g.computeBoundingSphere();

    // --------------------------------------------- ground texture from zone raster
    const canvas = document.createElement('canvas');
    canvas.width = ZN;
    canvas.height = ZN;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(ZN, ZN);
    const d = img.data;
    const DB = 8, DN = ZN / DB;
    const dist = new Array(DN * DN);
    for (let j = 0; j < DN; j++) for (let i = 0; i < DN; i++) dist[j * DN + i] = districtAt(-HALF + (i + 0.5) * DB * 2, -HALF + (j + 0.5) * DB * 2);
    const YARD = [[0.42, 0.4, 0.36], [0.5, 0.48, 0.43]];
    const DIRT = [[0.4, 0.37, 0.3], [0.47, 0.44, 0.36]];
    for (let j = 0; j < ZN; j++)
      for (let i = 0; i < ZN; i++) {
        const k = j * ZN + i;
        const zt = zone.data[k];
        let cols = ZONE_COLORS[zt] || ZONE_COLORS[0];
        if (zt === ZONE.EMPTY) {
          const dd = dist[((j / DB) | 0) * DN + ((i / DB) | 0)];
          const hh = hash2(i >> 3, j >> 3) + fbm2(i / 25, j / 25, 2) * 0.5;
          if (dd === 'historic' && hh > 0.85) cols = YARD;
          else if (dd === 'industrial' && hh > 0.55) cols = DIRT;
          else if (dd === 'commercial' && hh > 0.7) cols = YARD;
          else if (dd === 'panel' && hh > 1.18) cols = DIRT;
        }
        let n = hash2(i >> 2, j >> 2) * 0.55 + hash2(i, j) * 0.25 + fbm2(i / 40, j / 40, 2) * 0.6 - 0.3;
        if (zt === ZONE.FIELD) n = ((i >> 3) & 1) ? 0.8 : 0.2;
        if (zt === ZONE.PLOT) n = ((Math.floor(i / 3) + Math.floor(j / 5)) & 1) ? 0.15 + hash2(i >> 3, j >> 3) * 0.6 : 0.85;
        const t = clamp(n, 0, 1);
        const o = k * 4;
        d[o] = (cols[0][0] + (cols[1][0] - cols[0][0]) * t) * 255;
        d[o + 1] = (cols[0][1] + (cols[1][1] - cols[0][1]) * t) * 255;
        d[o + 2] = (cols[0][2] + (cols[1][2] - cols[0][2]) * t) * 255;
        d[o + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
    // soften the 2 m raster stair-steps
    const soft = document.createElement('canvas');
    soft.width = soft.height = ZN;
    const sctx = soft.getContext('2d');
    sctx.filter = 'blur(0.8px)';
    sctx.drawImage(canvas, 0, 0);
    ctx.drawImage(soft, 0, 0);
    this.zoneCanvas = canvas;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.flipY = false;
    // our uv v = 1 - j/TN ; with flipY=false the canvas row 0 is at v=0 -> remap in shader
    this.groundTex = tex;

    const detail = makeNoiseTexture(256);
    const grass = makeGrassTexture();
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0 });
    const env = this.env;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uDetail = { value: detail };
      sh.uniforms.uGrass = { value: grass };
      sh.uniforms.uSnow = env.uSnow;
      sh.uniforms.uSand = env.uSand;
      sh.uniforms.uWet = env.uWet;
      sh.uniforms.uTime = env.uTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWP; attribute float aDelta; varying float vDelta;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed,1.0)).xyz; vDelta = aDelta;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying float vDelta;\nuniform sampler2D uDetail; uniform sampler2D uGrass;\nuniform float uSnow; uniform float uSand; uniform float uWet; uniform float uTime;')
        .replace('#include <map_fragment>', `
          vec2 zuv = vec2((vWP.x + ${HALF.toFixed(1)}) / ${SIZE.toFixed(1)}, (vWP.z + ${HALF.toFixed(1)}) / ${SIZE.toFixed(1)});
          vec4 sampledDiffuseColor = texture2D(map, zuv);
          diffuseColor *= sampledDiffuseColor;
          float dn = texture2D(uDetail, vWP.xz / 7.0).r * 0.6 + texture2D(uDetail, vWP.xz / 31.0).g * 0.4;
          float dn2 = texture2D(uDetail, vWP.xz / 1.7).b;
          diffuseColor.rgb *= 0.7 + 0.55 * dn + 0.22 * (dn2 - 0.5);
          diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.333))), diffuseColor.rgb, 0.82);
          {
            // crisp grass / gravel detail close to the camera
            float green = clamp((diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) * 9.0, 0.0, 1.0);
            float camD = length(vWP - cameraPosition);
            float near = 1.0 - smoothstep(40.0, 160.0, camD);
            vec3 gt = texture2D(uGrass, vWP.xz / 2.3).rgb;
            vec3 gt2 = texture2D(uGrass, vWP.xz / 0.9 + 0.37).rgb;
            float lum = dot(gt * 0.6 + gt2 * 0.4, vec3(0.333));
            diffuseColor.rgb *= mix(1.0, 0.55 + lum * 1.1, near * (0.45 + 0.55 * green));
          }
          float slope = 1.0 - clamp(vNormal.y * 1.0, 0.0, 1.0);
          float rock = smoothstep(1.5, 9.0, vDelta);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.16, 0.14, 0.13), vec3(0.3, 0.26, 0.23), dn), rock);
          float crater = smoothstep(-0.6, -3.0, vDelta);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.14, 0.11) * (0.7 + 0.5 * dn), crater * 0.85);
          float snowAmt = smoothstep(0.0, 1.0, uSnow * 1.3 - dn * 0.35);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.98), snowAmt);
          float sandAmt = smoothstep(0.0, 1.0, uSand * 1.25 - dn * 0.4);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.62, 0.40), sandAmt * 0.8);
          diffuseColor.rgb *= 1.0 - uWet * 0.28;
        `)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.35, uWet * 0.7);');
    };
    mat.customProgramCacheKey = () => 'terrain-v3';
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.receiveShadow = true;
    this.mesh.name = 'terrain';
    this.scene.add(this.mesh);

    this._buildSkirt();
    this._buildWater();
  }

  _buildSkirt() {
    // A large surrounding countryside so the world edge is never visible
    const R = 9000, S = 90;
    const g = new THREE.PlaneGeometry(R * 2, R * 2, S, S);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const inside = Math.abs(x) < HALF - 1 && Math.abs(z) < HALF - 1;
      const cx = clamp(x, -HALF, HALF), cz = clamp(z, -HALF, HALF);
      let h = baseHeight(cx, cz) - 0.4;
      if (!inside) {
        const far = Math.max(Math.abs(x), Math.abs(z)) - HALF;
        h += (fbm2(x / 900, z / 900, 3) - 0.5) * 30 * smoothstep(200, 3000, far);
        // river continues beyond the map edge
        const rx = riverX(z);
        const dr = Math.abs(x - rx);
        if (Math.abs(z) > HALF) h = lerp(h, -21.5, 1 - smoothstep(RIVER_HALF_W - 14, RIVER_HALF_W + 40, dr));
      } else h = -60;
      p.setY(i, h);
    }
    g.computeVertexNormals();
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const ctx = c.getContext('2d');
    const cols = ['#5d6e35', '#7a8040', '#8f8a4a', '#6b7a3a', '#a19656', '#56682f', '#7f7446'];
    for (let y = 0; y < 512; y += 32)
      for (let x = 0; x < 512; x += 64) {
        ctx.fillStyle = cols[Math.floor(hash2(x, y) * cols.length)];
        ctx.fillRect(x, y, 64, 32);
        ctx.fillStyle = 'rgba(0,0,0,0.06)';
        for (let k = 0; k < 64; k += 4) ctx.fillRect(x + k, y, 1, 32);
      }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(R / 220, R / 220);
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 1 });
    this.skirt = new THREE.Mesh(g, m);
    this.skirt.receiveShadow = false;
    this.scene.add(this.skirt);
  }

  _buildWater() {
    const g = new THREE.PlaneGeometry(18000, 18000, 1, 1);
    g.rotateX(-Math.PI / 2);
    const env = this.env;
    const mat = new THREE.MeshStandardMaterial({
      color: 0x24423f, roughness: 0.06, metalness: 0.0, transparent: true, opacity: 0.9,
    });
    this.waterUniforms = { uFlood: { value: 0 }, uIce: { value: 0 } };
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = env.uTime;
      sh.uniforms.uFlood = this.waterUniforms.uFlood;
      sh.uniforms.uIce = this.waterUniforms.uIce;
      sh.uniforms.uWind = env.uWind;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed,1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vWP; uniform float uTime; uniform float uFlood; uniform float uWind; uniform float uIce;
          vec2 whash(vec2 p){ p = vec2(dot(p,vec2(127.1,311.7)), dot(p,vec2(269.5,183.3))); return -1.0 + 2.0*fract(sin(p)*43758.5453); }
          float wnoise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
            return mix(mix(dot(whash(i),f), dot(whash(i+vec2(1,0)),f-vec2(1,0)),u.x), mix(dot(whash(i+vec2(0,1)),f-vec2(0,1)), dot(whash(i+vec2(1,1)),f-vec2(1,1)),u.x),u.y); }
          float wh(vec2 p){ float t = uTime; return wnoise(p*0.08 + vec2(t*0.05, t*0.03))*1.0 + wnoise(p*0.23 - vec2(t*0.09, -t*0.06))*0.5 + wnoise(p*0.71 + vec2(t*0.2, t*0.13))*0.25; }
        `)
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.33, 0.27, 0.17), uFlood);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.88, 0.94), uIce);
          diffuseColor.a = mix(diffuseColor.a, 1.0, uIce);
        `)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          {
            float e = 0.6;
            float amp = (0.55 + uWind * 1.6) * (1.0 - uIce * 0.9);
            float h0 = wh(vWP.xz);
            float hx = wh(vWP.xz + vec2(e, 0.0));
            float hz = wh(vWP.xz + vec2(0.0, e));
            vec3 pw = vec3(-(hx - h0) / e * amp, 0.0, -(hz - h0) / e * amp);
            normal = normalize(normal + (viewMatrix * vec4(pw, 0.0)).xyz);
          }
        `);
    };
    mat.customProgramCacheKey = () => 'water-v2';
    this.water = new THREE.Mesh(g, mat);
    this.water.position.y = this.waterLevel;
    this.water.renderOrder = 2;
    this.water.receiveShadow = false;
    this.scene.add(this.water);

    // Pond in Park Pobedy
    const pg = new THREE.CircleGeometry(PLACES.pond.r + 6, 48);
    pg.rotateX(-Math.PI / 2);
    this.pond = new THREE.Mesh(pg, mat);
    this.pond.position.set(PLACES.pond.x, -1.1, PLACES.pond.z);
    this.scene.add(this.pond);
  }

  setWaterLevel(y) {
    this.waterLevel = y;
    this.water.position.y = y;
  }

  // Region normal recompute using central differences of the grid
  _updateNormals(i0, j0, i1, j1) {
    const N = this.N, h = this.h;
    const nor = this.geo.attributes.normal.array;
    i0 = Math.max(0, i0); j0 = Math.max(0, j0); i1 = Math.min(TN, i1); j1 = Math.min(TN, j1);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const hl = h[j * N + Math.max(0, i - 1)], hr = h[j * N + Math.min(TN, i + 1)];
        const hu = h[Math.max(0, j - 1) * N + i], hd = h[Math.min(TN, j + 1) * N + i];
        let nx = (hl - hr) / (2 * TS), ny = 1, nz = (hu - hd) / (2 * TS);
        const l = Math.hypot(nx, ny, nz);
        const k = (j * N + i) * 3;
        nor[k] = nx / l; nor[k + 1] = ny / l; nor[k + 2] = nz / l;
      }
  }

  // Crater / deformation
  deform(x, z, radius, depth, rim = 0.25) {
    const N = this.N;
    const i0 = Math.floor((x - radius * 1.5 + HALF) / TS), i1 = Math.ceil((x + radius * 1.5 + HALF) / TS);
    const j0 = Math.floor((z - radius * 1.5 + HALF) / TS), j1 = Math.ceil((z + radius * 1.5 + HALF) / TS);
    const pos = this.geo.attributes.position.array;
    for (let j = Math.max(0, j0); j <= Math.min(TN, j1); j++)
      for (let i = Math.max(0, i0); i <= Math.min(TN, i1); i++) {
        const px = -HALF + i * TS, pz = -HALF + j * TS;
        const d = Math.hypot(px - x, pz - z) / radius;
        let dh = 0;
        if (d < 1) dh = -depth * (1 - d * d);
        else if (d < 1.5) dh = depth * rim * Math.sin(((d - 1) / 0.5) * Math.PI);
        const k = j * N + i;
        this.h[k] += dh;
        pos[k * 3 + 1] = this.h[k];
        this.geo.attributes.aDelta.array[k] = this.h[k] - this.h0[k];
      }
    this._updateNormals(i0 - 1, j0 - 1, i1 + 1, j1 + 1);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.normal.needsUpdate = true;
    this.geo.attributes.aDelta.needsUpdate = true;
    this.dirty = true;
    if (this.onDeform) this.onDeform(x, z, radius);
  }

  raise(x, z, radius, height, shape = 'cone') {
    const N = this.N;
    const i0 = Math.floor((x - radius + HALF) / TS), i1 = Math.ceil((x + radius + HALF) / TS);
    const j0 = Math.floor((z - radius + HALF) / TS), j1 = Math.ceil((z + radius + HALF) / TS);
    const pos = this.geo.attributes.position.array;
    for (let j = Math.max(0, j0); j <= Math.min(TN, j1); j++)
      for (let i = Math.max(0, i0); i <= Math.min(TN, i1); i++) {
        const px = -HALF + i * TS, pz = -HALF + j * TS;
        const d = Math.hypot(px - x, pz - z) / radius;
        if (d >= 1) continue;
        const k = j * N + i;
        let target = this.h0[k] + height * Math.pow(1 - d, 1.6);
        if (d < 0.12) target -= height * 0.25 * (1 - d / 0.12); // crater on top
        this.h[k] = Math.max(this.h[k], target);
        pos[k * 3 + 1] = this.h[k];
        this.geo.attributes.aDelta.array[k] = this.h[k] - this.h0[k];
      }
    this._updateNormals(i0 - 1, j0 - 1, i1 + 1, j1 + 1);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.normal.needsUpdate = true;
    this.geo.attributes.aDelta.needsUpdate = true;
    if (this.onDeform) this.onDeform(x, z, radius);
  }

  reset() {
    this.h.set(this.h0);
    const pos = this.geo.attributes.position.array;
    for (let k = 0; k < this.h.length; k++) pos[k * 3 + 1] = this.h[k];
    this._updateNormals(0, 0, TN, TN);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.normal.needsUpdate = true;
    this.geo.attributes.aDelta.array.fill(0);
    this.geo.attributes.aDelta.needsUpdate = true;
    this.setWaterLevel(this.baseWaterLevel);
    this.waterUniforms.uFlood.value = 0;
    this.waterUniforms.uIce.value = 0;
  }
}

export function makeGrassTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, S, S);
  let seed = 3;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 2600; i++) {
    const x = r() * S, y = r() * S, l = 3 + r() * 7, a = -Math.PI / 2 + (r() - 0.5) * 1.2;
    const v = 90 + r() * 120 | 0;
    ctx.strokeStyle = `rgb(${v},${v},${v})`;
    ctx.lineWidth = 0.8 + r();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
  for (let i = 0; i < 300; i++) {
    const v = 40 + r() * 60 | 0;
    ctx.fillStyle = `rgba(${v},${v},${v},0.6)`;
    ctx.beginPath();
    ctx.arc(r() * S, r() * S, 0.6 + r() * 1.6, 0, 6.3);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export function makeNoiseTexture(size) {
  const data = new Uint8Array(size * size * 4);
  for (let c = 0; c < 4; c++) {
    const scale = [8, 16, 32, 64][c];
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) {
        // tileable value noise
        const fx = (i / size) * scale, fz = (j / size) * scale;
        const x0 = Math.floor(fx), z0 = Math.floor(fz);
        const tx = fx - x0, tz = fz - z0;
        const sx = tx * tx * (3 - 2 * tx), sz = tz * tz * (3 - 2 * tz);
        const hh = (a, b) => hash2(((a % scale) + scale) % scale + c * 1000, ((b % scale) + scale) % scale);
        const v = lerp(lerp(hh(x0, z0), hh(x0 + 1, z0), sx), lerp(hh(x0, z0 + 1), hh(x0 + 1, z0 + 1), sx), sz);
        data[(j * size + i) * 4 + c] = v * 255;
      }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
