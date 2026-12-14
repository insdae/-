/* ПОЛНЫЙ ГАЗ — core: общие утилиты, шейдеры, геометрия */
'use strict';
(function () {
  const T = THREE;
  const G = (window.G = {});

  // Общие uniform-ы: камера, изгиб мира, время, туман
  G.U = {
    uCam: { value: new T.Vector3() },
    uBend: { value: new T.Vector2() },
    uTime: { value: 0 },
    fogColor: { value: new T.Color(0x2a1745) },
    fogNear: { value: 30 },
    fogFar: { value: 600 },
  };

  G.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  G.lerp = (a, b, t) => a + (b - a) * t;
  G.damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
  G.smooth = (e0, e1, x) => { const t = G.clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
  G.rnd = (a, b) => a + Math.random() * (b - a);
  G.rndi = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
  G.pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  G.approach = (v, t, d) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));
  G.mulberry = function (a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  G.col = (c) => (Array.isArray(c) ? new T.Color().fromArray(c) : new T.Color(c));

  // ---------- GLSL ----------
  G.GLSL_BEND = `
uniform vec3 uCam; uniform vec2 uBend;
vec4 bendW(vec4 wp){ float bd = max(0.0, uCam.z - wp.z); wp.x += uBend.x*bd*bd; wp.y += uBend.y*bd*bd; return wp; }
`;
  G.GLSL_FOG = `uniform vec3 fogColor; uniform float fogNear; uniform float fogFar;\n`;
  G.GLSL_HASH = `
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float n21(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1.0,0.0)),f.x), mix(h21(i+vec2(0.0,1.0)),h21(i+vec2(1.0,1.0)),f.x), f.y); }
`;
  G.uni = (extra) => Object.assign({
    uCam: G.U.uCam, uBend: G.U.uBend, uTime: G.U.uTime,
    fogColor: G.U.fogColor, fogNear: G.U.fogNear, fogFar: G.U.fogFar,
  }, extra || {});

  // Изгиб «мира» для встроенных материалов (иллюзия поворотов и холмов)
  G.bend = function (mat) {
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.uCam = G.U.uCam;
      sh.uniforms.uBend = G.U.uBend;
      sh.vertexShader = 'uniform vec3 uCam; uniform vec2 uBend;\n' + sh.vertexShader.replace('#include <project_vertex>', `
        vec4 mvPosition = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        vec4 bwp = modelMatrix * mvPosition;
        float bd = max(0.0, uCam.z - bwp.z);
        bwp.x += uBend.x*bd*bd; bwp.y += uBend.y*bd*bd;
        mvPosition = viewMatrix * bwp;
        gl_Position = projectionMatrix * mvPosition;`);
    };
    return mat;
  };

  // ---------- Геометрия ----------
  G.box = (w, h, d, x = 0, y = 0, z = 0) => new T.BoxGeometry(w, h, d).translate(x, y, z);

  G.mergeColored = function (parts) {
    const gs = parts.map((p) => {
      let g = p.g.index ? p.g.toNonIndexed() : p.g;
      if (!g.attributes.normal) g.computeVertexNormals();
      return g;
    });
    let n = 0;
    gs.forEach((g) => (n += g.attributes.position.count));
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
    let o = 0;
    gs.forEach((g, i) => {
      const c = G.col(parts[i].c);
      const cnt = g.attributes.position.count;
      pos.set(g.attributes.position.array, o * 3);
      nor.set(g.attributes.normal.array, o * 3);
      for (let k = 0; k < cnt; k++) { col[(o + k) * 3] = c.r; col[(o + k) * 3 + 1] = c.g; col[(o + k) * 3 + 2] = c.b; }
      o += cnt;
    });
    const out = new T.BufferGeometry();
    out.setAttribute('position', new T.BufferAttribute(pos, 3));
    out.setAttribute('normal', new T.BufferAttribute(nor, 3));
    out.setAttribute('color', new T.BufferAttribute(col, 3));
    out.computeBoundingSphere();
    return out;
  };

  // Сглаженные нормали с порогом излома; «крышки» экструзии остаются плоскими
  G.creaseNormals = function (geo, deg) {
    const P = geo.attributes.position.array;
    const nt = P.length / 9;
    const fn = new Float32Array(nt * 3), fu = new Float32Array(nt * 3);
    for (let t = 0; t < nt; t++) {
      const o = t * 9;
      const ax = P[o + 3] - P[o], ay = P[o + 4] - P[o + 1], az = P[o + 5] - P[o + 2];
      const bx = P[o + 6] - P[o], by = P[o + 7] - P[o + 1], bz = P[o + 8] - P[o + 2];
      const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
      fn[t * 3] = cx; fn[t * 3 + 1] = cy; fn[t * 3 + 2] = cz;
      const l = Math.hypot(cx, cy, cz) || 1;
      fu[t * 3] = cx / l; fu[t * 3 + 1] = cy / l; fu[t * 3 + 2] = cz / l;
    }
    const cap = new Uint8Array(nt);
    if (geo.groups && geo.groups.length > 1) {
      const g0 = geo.groups[0];
      for (let t = g0.start / 3; t < (g0.start + g0.count) / 3; t++) cap[t] = 1;
    }
    const key = (i) => Math.round(P[i * 3] * 1e3) + '_' + Math.round(P[i * 3 + 1] * 1e3) + '_' + Math.round(P[i * 3 + 2] * 1e3);
    const map = new Map();
    for (let t = 0; t < nt; t++) {
      if (cap[t]) continue;
      for (let k = 0; k < 3; k++) {
        const kk = key(t * 3 + k);
        let arr = map.get(kk);
        if (!arr) map.set(kk, (arr = []));
        arr.push(t);
      }
    }
    const cs = Math.cos((deg * Math.PI) / 180);
    const N = new Float32Array(P.length);
    for (let t = 0; t < nt; t++) {
      for (let k = 0; k < 3; k++) {
        const vi = t * 3 + k;
        let nx = fu[t * 3], ny = fu[t * 3 + 1], nz = fu[t * 3 + 2];
        if (!cap[t]) {
          nx = ny = nz = 0;
          const arr = map.get(key(vi));
          for (const u of arr) {
            const d = fu[u * 3] * fu[t * 3] + fu[u * 3 + 1] * fu[t * 3 + 1] + fu[u * 3 + 2] * fu[t * 3 + 2];
            if (d > cs) { nx += fn[u * 3]; ny += fn[u * 3 + 1]; nz += fn[u * 3 + 2]; }
          }
          const l = Math.hypot(nx, ny, nz) || 1;
          nx /= l; ny /= l; nz /= l;
        }
        N[vi * 3] = nx; N[vi * 3 + 1] = ny; N[vi * 3 + 2] = nz;
      }
    }
    geo.setAttribute('normal', new T.BufferAttribute(N, 3));
    return geo;
  };

  // Кузов из бокового профиля: pts = [[u (зад→перёд), v (высота)], ...]
  G.profileGeo = function (pts, width, o = {}) {
    const shape = new T.Shape();
    shape.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
    shape.closePath();
    const bev = o.bevel != null ? o.bevel : 0.07;
    const geo = new T.ExtrudeGeometry(shape, {
      depth: Math.max(0.01, width - 2 * bev), bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev,
      bevelSegments: o.seg || 3, curveSegments: 2, steps: 1,
    });
    geo.translate(0, 0, -(width - 2 * bev) / 2);
    let L = o.L || 0;
    if (!L) pts.forEach((q) => (L = Math.max(L, q[0])));
    const p = geo.attributes.position;
    const y0 = o.y0 != null ? o.y0 : 0.5, y1 = o.y1 != null ? o.y1 : 1.0;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i), v = p.getY(i), w = p.getZ(i);
      let f = 1 - (o.taperTop || 0) * G.smooth(y0, y1, v);
      f -= (o.taperNose || 0) * G.smooth(L * 0.72, L + 0.05, u);
      f -= (o.taperTail || 0) * G.smooth(L * 0.22, -0.05, u);
      p.setXYZ(i, w * f, v, -(u - L / 2) + (o.dz || 0));
    }
    geo.deleteAttribute('uv');
    G.creaseNormals(geo, o.crease || 42);
    geo.computeBoundingSphere();
    return geo;
  };

  // Высота верхней кромки профиля в точке u
  G.surfY = function (pts, u) {
    let best = -1;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const lo = Math.min(a[0], b[0]), hi = Math.max(a[0], b[0]);
      if (u < lo || u > hi || hi - lo < 1e-6) continue;
      const v = a[1] + ((u - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
      if (v > best) best = v;
    }
    return best;
  };

  // Плита между двумя точками профиля (лобовое стекло, пандус и т.п.)
  G.slab = function (u0, v0, u1, v1, w, t, L) {
    const dz = -(u1 - u0), dy = v1 - v0;
    const len = Math.hypot(dz, dy);
    const g = new T.BoxGeometry(w, len, t);
    g.rotateX(Math.atan2(dz, dy));
    g.translate(0, (v0 + v1) / 2, L / 2 - (u0 + u1) / 2);
    return g;
  };

  // ---------- Текстуры ----------
  G.canvasTex = function (w, h, fn) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d');
    fn(x, w, h);
    const t = new T.CanvasTexture(c);
    t.anisotropy = 4;
    return t;
  };

  // ---------- Инстансинг ----------
  G.setInst = function (mesh, i, x, y, z, sx, sy, sz, ry) {
    const e = mesh.instanceMatrix.array, o = i * 16;
    const c = Math.cos(ry || 0), s = Math.sin(ry || 0);
    e[o] = c * sx; e[o + 1] = 0; e[o + 2] = -s * sx; e[o + 3] = 0;
    e[o + 4] = 0; e[o + 5] = sy; e[o + 6] = 0; e[o + 7] = 0;
    e[o + 8] = s * sz; e[o + 9] = 0; e[o + 10] = c * sz; e[o + 11] = 0;
    e[o + 12] = x; e[o + 13] = y; e[o + 14] = z; e[o + 15] = 1;
  };
  G.zeroInst = function (mesh, i) { mesh.instanceMatrix.array.fill(0, i * 16, i * 16 + 16); };
  G.setCol = function (mesh, i, r, g, b) { const a = mesh.instanceColor.array; a[i * 3] = r; a[i * 3 + 1] = g; a[i * 3 + 2] = b; };

  // Пул инстансов, разбитый на «слоты» чанков
  G.Pool = class {
    constructor(geo, mat, per, nch, opt = {}) {
      this.per = per; this.n = per * nch;
      this.mesh = new T.InstancedMesh(geo, mat, this.n);
      this.mesh.frustumCulled = false;
      this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      this.mesh.instanceMatrix.array.fill(0);
      this.mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(this.n * 3).fill(1), 3);
      if (opt.seed) { this.seed = new T.InstancedBufferAttribute(new Float32Array(this.n), 1); geo.setAttribute('aSeed', this.seed); }
      this.slot = 0; this.i = 0; this.dirty = true;
      if (opt.order != null) this.mesh.renderOrder = opt.order;
    }
    begin(slot) { this.slot = slot; this.i = 0; }
    add(x, y, z, sx, sy, sz, ry, r = 1, g = 1, b = 1, seed = 0) {
      if (this.i >= this.per) return -1;
      const idx = this.slot * this.per + this.i++;
      G.setInst(this.mesh, idx, x, y, z, sx, sy, sz, ry);
      G.setCol(this.mesh, idx, r, g, b);
      if (this.seed) this.seed.array[idx] = seed;
      return idx;
    }
    end() {
      for (; this.i < this.per; this.i++) G.zeroInst(this.mesh, this.slot * this.per + this.i);
      this.dirty = true;
    }
    flush() {
      if (!this.dirty) return;
      this.mesh.instanceMatrix.needsUpdate = true;
      this.mesh.instanceColor.needsUpdate = true;
      if (this.seed) this.seed.needsUpdate = true;
      this.dirty = false;
    }
  };

  // Динамический инстанс-буфер (заполняется каждый кадр)
  G.DynInst = class {
    constructor(geo, mat, max, order) {
      this.max = max;
      this.mesh = new T.InstancedMesh(geo, mat, max);
      this.mesh.frustumCulled = false;
      this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      this.mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3);
      this.mesh.instanceColor.setUsage(T.DynamicDrawUsage);
      this.mesh.count = 0;
      if (order != null) this.mesh.renderOrder = order;
      this.i = 0;
    }
    begin() { this.i = 0; }
    add(x, y, z, sx, sy, sz, ry, r, g, b) {
      if (this.i >= this.max) return;
      G.setInst(this.mesh, this.i, x, y, z, sx, sy, sz, ry);
      G.setCol(this.mesh, this.i, r, g, b);
      this.i++;
    }
    end() {
      this.mesh.count = this.i;
      this.mesh.instanceMatrix.needsUpdate = true;
      this.mesh.instanceColor.needsUpdate = true;
    }
  };

  // ---------- Материалы свечения ----------
  // Билборд-свечение (фонари, фары, огни)
  G.glowMat = function (opt = {}) {
    return new T.ShaderMaterial({
      uniforms: G.uni({ uColor: { value: new T.Color(opt.color != null ? opt.color : 0xffffff) }, uGain: { value: opt.gain || 1 } }),
      vertexShader: G.GLSL_BEND + `
uniform float fogNear; uniform float fogFar;
varying vec2 vUv; varying vec3 vC; varying float vF;
void main(){
  vUv = uv; vC = vec3(1.0);
#ifdef USE_INSTANCING
  vec4 wp = modelMatrix * instanceMatrix * vec4(0.0,0.0,0.0,1.0);
  vec2 sc = vec2(length((modelMatrix*instanceMatrix)[0].xyz), length((modelMatrix*instanceMatrix)[1].xyz));
#else
  vec4 wp = modelMatrix * vec4(0.0,0.0,0.0,1.0);
  vec2 sc = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
#endif
#ifdef USE_INSTANCING_COLOR
  vC = instanceColor;
#endif
  vec4 mv = viewMatrix * bendW(wp);
  mv.xy += position.xy * sc;
  gl_Position = projectionMatrix * mv;
  vF = 1.0 - smoothstep(fogNear, fogFar*1.25, -mv.z);
}`,
      fragmentShader: `
uniform vec3 uColor; uniform float uGain;
varying vec2 vUv; varying vec3 vC; varying float vF;
void main(){
  float d = length(vUv-0.5)*2.0;
  float a = exp(-d*d*4.0)*0.45 + exp(-d*d*26.0)*0.9;
  a *= 1.0 - smoothstep(0.8, 1.0, d);
  gl_FragColor = vec4(uColor*vC*a*vF*uGain, 1.0);
}`,
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    });
  };

  // Плоское свечение на асфальте: MODE 0 — пятно света, 1 — мокрый отблеск-полоса
  G.flatMat = function (opt = {}) {
    return new T.ShaderMaterial({
      defines: { MODE: opt.mode || 0 },
      uniforms: G.uni({ uColor: { value: new T.Color(opt.color != null ? opt.color : 0xffffff) }, uGain: { value: opt.gain || 1 } }),
      vertexShader: G.GLSL_BEND + `
uniform float fogNear; uniform float fogFar;
varying vec2 vUv; varying vec3 vC; varying float vF;
void main(){
  vUv = uv; vC = vec3(1.0);
#ifdef USE_INSTANCING
  vec4 wp = modelMatrix * instanceMatrix * vec4(position,1.0);
#else
  vec4 wp = modelMatrix * vec4(position,1.0);
#endif
#ifdef USE_INSTANCING_COLOR
  vC = instanceColor;
#endif
  vec4 mv = viewMatrix * bendW(wp);
  gl_Position = projectionMatrix * mv;
  vF = 1.0 - smoothstep(fogNear, fogFar, -mv.z);
}`,
      fragmentShader: `
uniform vec3 uColor; uniform float uGain;
varying vec2 vUv; varying vec3 vC; varying float vF;
void main(){
  vec2 q = (vUv-0.5)*2.0;
#if MODE == 0
  float a = exp(-dot(q,q)*2.6) * (1.0 - smoothstep(0.75, 1.0, length(q)));
#else
  float a = exp(-q.x*q.x*5.0) * (1.0 - smoothstep(0.1, 1.0, abs(q.y))) * (0.75 + 0.25*sin(q.y*9.0));
#endif
  gl_FragColor = vec4(uColor*vC*a*vF*uGain, 1.0);
}`,
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    });
  };

  // Мягкая тень под машиной
  G.shadowMat = function () {
    return new T.ShaderMaterial({
      uniforms: G.uni({}),
      vertexShader: G.GLSL_BEND + `
varying vec2 vUv;
void main(){
  vUv = uv;
#ifdef USE_INSTANCING
  vec4 wp = modelMatrix * instanceMatrix * vec4(position,1.0);
#else
  vec4 wp = modelMatrix * vec4(position,1.0);
#endif
  gl_Position = projectionMatrix * viewMatrix * bendW(wp);
}`,
      fragmentShader: `
varying vec2 vUv;
void main(){
  vec2 q = (vUv-0.5)*2.0;
  float d = length(max(abs(q)-vec2(0.55,0.72), 0.0));
  float a = (1.0 - smoothstep(0.0, 0.42, d)) * 0.72;
  gl_FragColor = vec4(0.0,0.0,0.0,a);
}`,
      transparent: true, depthWrite: false,
    });
  };

  G.isTouch = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || 'ontouchstart' in window;
})();
