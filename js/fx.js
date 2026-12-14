/* ПОЛНЫЙ ГАЗ — спецэффекты: свечение (bloom), размытие скорости, частицы, линии скорости */
'use strict';
(function () {
  const T = THREE, G = window.G;

  const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

  G.Post = class {
    constructor(renderer) {
      this.r = renderer;
      this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      this.scene = new T.Scene();
      this.quad = new T.Mesh(new T.PlaneGeometry(2, 2));
      this.quad.frustumCulled = false;
      this.scene.add(this.quad);
      this.bright = new T.ShaderMaterial({
        uniforms: { t: { value: null }, uTexel: { value: new T.Vector2() }, uTh: { value: 0.62 } },
        vertexShader: VS, depthTest: false, depthWrite: false,
        fragmentShader: `uniform sampler2D t; uniform vec2 uTexel; uniform float uTh; varying vec2 vUv;
void main(){
  vec3 c = texture2D(t, vUv + uTexel*vec2(-1.0,-1.0)).rgb + texture2D(t, vUv + uTexel*vec2(1.0,-1.0)).rgb
         + texture2D(t, vUv + uTexel*vec2(-1.0,1.0)).rgb + texture2D(t, vUv + uTexel*vec2(1.0,1.0)).rgb;
  c *= 0.25;
  float l = max(c.r, max(c.g, c.b));
  gl_FragColor = vec4(c * smoothstep(uTh, uTh + 0.3, l), 1.0);
}`,
      });
      this.blur = new T.ShaderMaterial({
        uniforms: { t: { value: null }, uDir: { value: new T.Vector2() } },
        vertexShader: VS, depthTest: false, depthWrite: false,
        fragmentShader: `uniform sampler2D t; uniform vec2 uDir; varying vec2 vUv;
void main(){
  vec3 c = texture2D(t, vUv).rgb*0.227027;
  c += texture2D(t, vUv + uDir*1.3846).rgb*0.316216; c += texture2D(t, vUv - uDir*1.3846).rgb*0.316216;
  c += texture2D(t, vUv + uDir*3.2307).rgb*0.07027; c += texture2D(t, vUv - uDir*3.2307).rgb*0.07027;
  gl_FragColor = vec4(c, 1.0);
}`,
      });
      this.comp = new T.ShaderMaterial({
        uniforms: {
          tS: { value: null }, tA: { value: null }, tB: { value: null },
          uBloom: { value: 1 }, uBlur: { value: 0 }, uCA: { value: 0 }, uVig: { value: 0.5 },
          uFlash: { value: new T.Vector3() }, uCenter: { value: new T.Vector2(0.5, 0.45) }, uTint: { value: new T.Vector3() },
        },
        vertexShader: VS, depthTest: false, depthWrite: false,
        fragmentShader: `uniform sampler2D tS; uniform sampler2D tA; uniform sampler2D tB;
uniform float uBloom; uniform float uBlur; uniform float uCA; uniform float uVig; uniform vec3 uFlash; uniform vec2 uCenter; uniform vec3 uTint;
varying vec2 vUv;
void main(){
  vec2 d = vUv - uCenter;
  vec3 c;
  if (uBlur > 0.002) {
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 8; i++) { float k = float(i)/7.0; acc += texture2D(tS, uCenter + d*(1.0 - uBlur*k)).rgb; }
    c = acc / 8.0;
  } else c = texture2D(tS, vUv).rgb;
  if (uCA > 0.0005) {
    c.r = mix(c.r, texture2D(tS, uCenter + d*(1.0 + uCA)).r, 0.85);
    c.b = mix(c.b, texture2D(tS, uCenter + d*(1.0 - uCA)).b, 0.85);
  }
  c += (texture2D(tA, vUv).rgb*0.9 + texture2D(tB, vUv).rgb*1.25) * uBloom;
  float l = dot(c, vec3(0.299,0.587,0.114));
  c = mix(vec3(l), c, 1.12);
  float r = length(d*vec2(1.0, 0.8));
  c *= mix(1.0, smoothstep(0.95, 0.2, r), uVig);
  c += uTint * smoothstep(0.25, 0.9, r);
  c += uFlash;
  gl_FragColor = vec4(c, 1.0);
}`,
      });
      this.w = 0;
    }

    setSize(w, h, samples) {
      if (this.rtS) [this.rtS, this.rtA, this.rtB, this.rtC, this.rtD].forEach((t) => t.dispose());
      const o = { depthBuffer: false, stencilBuffer: false };
      this.rtS = new T.WebGLRenderTarget(w, h, { samples: samples || 0, stencilBuffer: false });
      const w4 = Math.max(1, w >> 2), h4 = Math.max(1, h >> 2), w8 = Math.max(1, w >> 3), h8 = Math.max(1, h >> 3);
      this.rtA = new T.WebGLRenderTarget(w4, h4, o); this.rtB = new T.WebGLRenderTarget(w4, h4, o);
      this.rtC = new T.WebGLRenderTarget(w8, h8, o); this.rtD = new T.WebGLRenderTarget(w8, h8, o);
      this.w = w; this.h = h; this.w4 = w4; this.h4 = h4; this.w8 = w8; this.h8 = h8;
    }

    pass(mat, target) {
      this.quad.material = mat;
      this.r.setRenderTarget(target);
      this.r.render(this.scene, this.cam);
    }

    render(scene, camera, p) {
      const r = this.r;
      r.setRenderTarget(this.rtS);
      r.render(scene, camera);
      this.bright.uniforms.t.value = this.rtS.texture;
      this.bright.uniforms.uTexel.value.set(1 / this.w, 1 / this.h);
      this.pass(this.bright, this.rtA);
      const b = this.blur.uniforms;
      b.t.value = this.rtA.texture; b.uDir.value.set(1.2 / this.w4, 0); this.pass(this.blur, this.rtB);
      b.t.value = this.rtB.texture; b.uDir.value.set(0, 1.2 / this.h4); this.pass(this.blur, this.rtA);
      b.t.value = this.rtA.texture; b.uDir.value.set(1.6 / this.w4, 0); this.pass(this.blur, this.rtD);
      b.t.value = this.rtD.texture; b.uDir.value.set(0, 1.6 / this.h8); this.pass(this.blur, this.rtC);
      const c = this.comp.uniforms;
      c.tS.value = this.rtS.texture; c.tA.value = this.rtA.texture; c.tB.value = this.rtC.texture;
      c.uBloom.value = p.bloom; c.uBlur.value = p.blur; c.uCA.value = p.ca; c.uVig.value = p.vig;
      c.uFlash.value.copy(p.flash); c.uTint.value.copy(p.tint);
      this.pass(this.comp, null);
    }
  };

  // ---------- Частицы ----------
  G.Particles = class {
    constructor(scene, max, additive) {
      this.max = max;
      this.pos = new Float32Array(max * 3);
      this.col = new Float32Array(max * 3);
      this.size = new Float32Array(max);
      this.alpha = new Float32Array(max);
      this.vel = new Float32Array(max * 3);
      this.life = new Float32Array(max);
      this.maxLife = new Float32Array(max);
      this.grav = new Float32Array(max);
      this.drag = new Float32Array(max);
      this.grow = new Float32Array(max);
      this.i = 0;
      const g = new T.BufferGeometry();
      this.aPos = new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage);
      this.aCol = new T.BufferAttribute(this.col, 3).setUsage(T.DynamicDrawUsage);
      this.aSize = new T.BufferAttribute(this.size, 1).setUsage(T.DynamicDrawUsage);
      this.aAlpha = new T.BufferAttribute(this.alpha, 1).setUsage(T.DynamicDrawUsage);
      g.setAttribute('position', this.aPos);
      g.setAttribute('aColor', this.aCol);
      g.setAttribute('aSize', this.aSize);
      g.setAttribute('aAlpha', this.aAlpha);
      this.mat = new T.ShaderMaterial({
        uniforms: G.uni({ uScale: { value: 400 } }),
        vertexShader: G.GLSL_BEND + `attribute vec3 aColor; attribute float aSize; attribute float aAlpha; uniform float uScale;
varying vec3 vC; varying float vA;
void main(){ vC = aColor; vA = aAlpha; vec4 mv = viewMatrix * bendW(modelMatrix * vec4(position,1.0));
  gl_Position = projectionMatrix * mv; gl_PointSize = aAlpha > 0.0 ? aSize * uScale / max(0.5, -mv.z) : 0.0; }`,
        fragmentShader: additive
          ? 'varying vec3 vC; varying float vA; void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(vC*a*a*vA*1.6, 1.0); }'
          : 'varying vec3 vC; varying float vA; void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5, 0.1, d); gl_FragColor = vec4(vC, a*vA*0.75); }',
        transparent: true, depthWrite: false, blending: additive ? T.AdditiveBlending : T.NormalBlending,
      });
      this.points = new T.Points(g, this.mat);
      this.points.frustumCulled = false;
      this.points.renderOrder = additive ? 6 : 5;
      scene.add(this.points);
    }

    emit(x, y, z, vx, vy, vz, life, size, r, g, b, grav = 0, drag = 0, grow = 0) {
      const i = this.i;
      this.i = (this.i + 1) % this.max;
      this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
      this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
      this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b;
      this.size[i] = size; this.life[i] = life; this.maxLife[i] = life;
      this.grav[i] = grav; this.drag[i] = drag; this.grow[i] = grow; this.alpha[i] = 1;
    }

    clear() { this.life.fill(0); this.alpha.fill(0); }

    update(dt) {
      for (let i = 0; i < this.max; i++) {
        if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
        this.life[i] -= dt;
        const k = Math.exp(-this.drag[i] * dt);
        this.vel[i * 3] *= k; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * k - this.grav[i] * dt; this.vel[i * 3 + 2] *= k;
        this.pos[i * 3] += this.vel[i * 3] * dt;
        this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
        this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
        if (this.pos[i * 3 + 1] < 0.02 && this.grav[i] > 0) { this.pos[i * 3 + 1] = 0.02; this.vel[i * 3 + 1] *= -0.35; }
        this.size[i] += this.grow[i] * dt;
        this.alpha[i] = Math.max(0, this.life[i] / this.maxLife[i]);
      }
      this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; this.aSize.needsUpdate = true; this.aAlpha.needsUpdate = true;
    }
  };

  // ---------- Линии скорости вокруг камеры ----------
  G.SpeedLines = class {
    constructor(scene, n = 70) {
      this.n = n;
      this.mat = new T.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false });
      this.mesh = new T.InstancedMesh(new T.BoxGeometry(0.025, 0.025, 1), this.mat, n);
      this.mesh.frustumCulled = false;
      this.mesh.renderOrder = 7;
      this.p = [];
      for (let i = 0; i < n; i++) this.p.push(this.respawn({}, true));
      scene.add(this.mesh);
    }
    respawn(o, init) {
      const a = Math.random() * Math.PI * 2, r = 2.2 + Math.random() * 6;
      o.x = Math.cos(a) * r; o.y = Math.sin(a) * r * 0.65 + 1.0; o.z = init ? -Math.random() * 70 : -70 - Math.random() * 10;
      if (o.y < 0.15) o.y = 0.15 + Math.random() * 0.5;
      return o;
    }
    update(dt, cam, v, k, nitro) {
      this.mat.opacity = k * 0.55;
      this.mat.color.setRGB(0.75 + nitro * 0.1, 0.9, 1);
      this.mesh.visible = k > 0.02;
      if (!this.mesh.visible) return;
      const len = 2 + k * 9;
      for (let i = 0; i < this.n; i++) {
        const o = this.p[i];
        o.z += (v * 1.6 + 25) * dt;
        if (o.z > 6) this.respawn(o, false);
        G.setInst(this.mesh, i, cam.x + o.x, cam.y + o.y - 1.5, cam.z + o.z, 1, 1, len, 0);
      }
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  };
})();
