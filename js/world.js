/* ПОЛНЫЙ ГАЗ — мир: небо, дорога, бесконечный ночной город из «чанков» */
'use strict';
(function () {
  const T = THREE, G = window.G;
  const CH = 40, NCH = 17;
  G.CH = CH;
  G.ROAD = { half: 10.8, lane: 3.6 };
  G.laneX = (i) => -9 + 3.6 * i; // 0,1 — встречка; 2..5 — попутные

  const ZINFO = {
    city: { name: 'НЕОНОВЫЙ ЦЕНТР', fog: 0x2b1746, top: 0x05030f, mid: 0x2a1050, hor: 0xff4f8b, hemi: 0x7a5aa8, sign: 'ЦЕНТР' },
    beach: { name: 'ОКЕАН-ДРАЙВ', fog: 0x3b1a4c, top: 0x07041a, mid: 0x3c1462, hor: 0xff6a6a, hemi: 0x8a5a9a, sign: 'ПЛЯЖ' },
    bridge: { name: 'МОСТ ЧЕРЕЗ ЗАЛИВ', fog: 0x1f1c4a, top: 0x03051a, mid: 0x1e1e60, hor: 0xd85098, hemi: 0x5a6ab8, sign: 'МОСТ' },
    tunnel: { name: 'ПОРТОВЫЙ ТОННЕЛЬ', fog: 0x2c1a16, top: 0x05030f, mid: 0x2a1050, hor: 0xff6a4b, hemi: 0xb07a50, sign: 'ТОННЕЛЬ' },
  };
  G.ZINFO = ZINFO;
  const NEXT = { city: ['beach', 'tunnel', 'bridge', 'beach'], beach: ['city', 'tunnel', 'bridge'], bridge: ['city', 'beach'], tunnel: ['city', 'beach', 'bridge'] };
  const LEN = { city: [26, 38], beach: [24, 34], bridge: [18, 24], tunnel: [12, 16] };

  const NEON = [[1, 0.2, 0.65], [0.2, 0.85, 1], [0.75, 0.3, 1], [1, 0.55, 0.2], [0.3, 1, 0.6]];
  const BLD_CITY = [[0.16, 0.12, 0.24], [0.1, 0.13, 0.22], [0.2, 0.13, 0.2], [0.12, 0.12, 0.15], [0.17, 0.15, 0.23], [0.08, 0.1, 0.14]];
  const BLD_BEACH = [[0.42, 0.28, 0.42], [0.25, 0.38, 0.44], [0.46, 0.36, 0.3], [0.36, 0.3, 0.46], [0.44, 0.44, 0.46]];
  const SIGNS = [
    ['HOTEL', '#ff3fb0'], ['PACIFIC', '#30e6ff'], ['NEON', '#ff4f6a'], ['CLUB 88', '#b45cff'],
    ['MOTEL', '#ff9a2e'], ['DINER', '#3dff9a'], ['CASINO', '#ffd23f'], ['BAR', '#ff3fb0'],
    ['ОТЕЛЬ', '#30e6ff'], ['ТУРБО', '#ff5a3c'], ['OCEAN', '#30b8ff'], ['24/7', '#ff3fb0'],
    ['PIZZA', '#ffb02e'], ['ДИСКО', '#c45cff'], ['SUSHI', '#ff4060'], ['ROYAL', '#ffe14d'],
  ];

  G.World = class {
    constructor(scene) {
      this.scene = scene;
      this.group = new T.Group();
      scene.add(this.group);
      this.zone = 'city';
      this.bendT = 0;
      this.bendTarget = new T.Vector2();
      this.onZone = null;
      this.makeSky();
      this.makeRoad();
      this.makePools();
      this.makeUnique();
      this.reset(1);
    }

    // ---------------- Небо и горизонт ----------------
    makeSky() {
      const zi = ZINFO.city;
      this.skyU = {
        uTop: { value: new T.Color(zi.top) }, uMid: { value: new T.Color(zi.mid) }, uHor: { value: new T.Color(zi.hor) },
        uFog: G.U.fogColor, uMoon: { value: new T.Vector3(-0.42, 0.3, -0.86).normalize() }, uTime: G.U.uTime,
      };
      const sky = new T.Mesh(new T.SphereGeometry(1900, 32, 16), new T.ShaderMaterial({
        uniforms: this.skyU, side: T.BackSide, depthWrite: false,
        vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `
uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uHor; uniform vec3 uFog; uniform vec3 uMoon; uniform float uTime;
varying vec3 vD;
float hh(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
void main(){
  vec3 d = normalize(vD); float y = d.y;
  vec3 c = mix(uFog, uMid, smoothstep(0.0, 0.22, y));
  c = mix(c, uTop, smoothstep(0.16, 0.7, y));
  c += uHor * exp(-max(y,0.0)*13.0) * 0.5;
  if (y < 0.0) c = mix(uFog + uHor*0.22, uFog*0.6, smoothstep(0.0, -0.2, y));
  vec3 q = floor(d*170.0); float h = hh(q);
  vec3 f = fract(d*170.0) - 0.5;
  float st = step(0.9955, h) * smoothstep(0.1, 0.35, y) * smoothstep(0.5, 0.05, length(f));
  st *= 0.55 + 0.45*sin(uTime*2.3 + h*100.0);
  c += vec3(0.85,0.85,1.0)*st;
  float md = dot(d, uMoon);
  c += vec3(1.0,0.94,0.9) * smoothstep(0.99955, 0.99972, md);
  c += vec3(0.6,0.45,0.8) * pow(max(md,0.0), 500.0) * 0.5 + vec3(0.35,0.2,0.5) * pow(max(md,0.0), 40.0) * 0.18;
  gl_FragColor = vec4(c, 1.0);
}`,
      }));
      sky.renderOrder = -10;
      sky.frustumCulled = false;
      this.sky = sky;
      this.group.add(sky);

      // Силуэт мегаполиса на горизонте
      const tex = G.canvasTex(2048, 512, (x, w, h) => {
        x.clearRect(0, 0, w, h);
        const r = G.mulberry(77);
        for (let i = 0; i < 90; i++) {
          const bw = 16 + r() * 60, bh = 70 + r() * 250, bx = r() * w;
          x.fillStyle = '#2c1b4c'; x.fillRect(bx, h - bh, bw, bh);
        }
        let cx = 0;
        while (cx < w) {
          const bw = 14 + r() * 48, bh = 30 + Math.pow(r(), 1.7) * 330;
          x.fillStyle = '#150b26'; x.fillRect(cx, h - bh, bw, bh);
          for (let wy = h - bh + 5; wy < h - 3; wy += 6)
            for (let wx = cx + 3; wx < cx + bw - 3; wx += 5)
              if (r() < 0.2) { x.fillStyle = r() < 0.7 ? 'rgba(255,196,120,0.95)' : 'rgba(150,205,255,0.95)'; x.fillRect(wx, wy, 2, 2); }
          if (r() < 0.22) { x.fillStyle = '#150b26'; x.fillRect(cx + bw / 2 - 1, h - bh - 34, 2, 34); x.fillStyle = '#ff3040'; x.fillRect(cx + bw / 2 - 2, h - bh - 36, 4, 4); }
          if (r() < 0.25) { x.fillStyle = r() < 0.5 ? '#ff3fb0' : '#30e0ff'; x.fillRect(cx, h - bh, bw, 3); }
          cx += bw + r() * 5;
        }
      });
      tex.wrapS = T.RepeatWrapping;
      const bd = new T.Mesh(new T.CylinderGeometry(1350, 1350, 330, 64, 1, true), new T.ShaderMaterial({
        uniforms: { map: { value: tex }, uFog: G.U.fogColor, uHor: this.skyU.uHor },
        side: T.BackSide, depthWrite: false,
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `uniform sampler2D map; uniform vec3 uFog; uniform vec3 uHor; varying vec2 vUv;
void main(){ vec4 t = texture2D(map, vec2(vUv.x*3.0, vUv.y)); if (t.a < 0.5) discard;
  vec3 c = mix(t.rgb, uFog + uHor*0.08, 0.42*(1.0 - vUv.y*0.5)); gl_FragColor = vec4(c, 1.0); }`,
      }));
      bd.position.y = 128;
      bd.renderOrder = -9;
      bd.frustumCulled = false;
      this.backdrop = bd;
      this.group.add(bd);
    }

    // ---------------- Дорога ----------------
    makeRoad() {
      const rg = new T.PlaneGeometry(22.4, 1000, 1, 110);
      rg.rotateX(-Math.PI / 2);
      this.roadU = G.uni({ uWet: { value: 1 } });
      const mat = new T.ShaderMaterial({
        uniforms: this.roadU,
        extensions: { derivatives: true },
        vertexShader: G.GLSL_BEND + `varying vec3 vW; varying float vD;
void main(){ vec4 wp = modelMatrix*vec4(position,1.0); vW = wp.xyz; vec4 mv = viewMatrix*bendW(wp); vD = -mv.z; gl_Position = projectionMatrix*mv; }`,
        fragmentShader: G.GLSL_FOG + G.GLSL_HASH + `uniform float uWet; varying vec3 vW; varying float vD;
float ln(float x, float c, float w, float aa){ return 1.0 - smoothstep(w*0.5, w*0.5+aa, abs(x-c)); }
void main(){
  float x = vW.x, z = vW.z;
  float n = n21(vec2(x*1.3, z*0.25))*0.55 + n21(vec2(x*6.0, z*6.0))*0.45;
  vec3 c = vec3(0.05,0.05,0.064) * (0.75 + 0.5*n);
  float aa = fwidth(x)*1.2 + 0.004;
  float fz = fract(z/12.0);
  float dash = smoothstep(0.38, 0.42, fz) * (1.0 - smoothstep(0.96, 0.995, fz));
  float wl = (ln(x,-7.2,0.15,aa) + ln(x,0.0,0.15,aa) + ln(x,3.6,0.15,aa) + ln(x,7.2,0.15,aa)) * dash;
  wl += ln(x,-10.45,0.2,aa) + ln(x,10.45,0.2,aa);
  float yl = ln(x,-3.78,0.13,aa) + ln(x,-3.42,0.13,aa);
  c = mix(c, vec3(0.78,0.78,0.82), clamp(wl,0.0,1.0)*0.85);
  c = mix(c, vec3(0.95,0.66,0.12), clamp(yl,0.0,1.0)*0.85);
  float sheen = smoothstep(8.0, 260.0, vD);
  float pud = smoothstep(0.55, 0.8, n21(vec2(x*0.35, z*0.06)));
  c += fogColor * (0.18 + 0.55*sheen + pud*0.6) * uWet * (0.55 + 0.45*n);
  float edge = smoothstep(6.5, 10.6, abs(x));
  float shopRefl = n21(vec2(z*0.18, sign(x)*7.0)) ;
  vec3 rc = mix(vec3(1.0,0.35,0.75), vec3(0.25,0.8,1.0), step(0.5, n21(vec2(floor(z/6.0), sign(x)))));
  c += rc * edge * (0.05 + 0.12*pud) * shopRefl * uWet * (1.0 - sheen*0.6);
  c = mix(c, fogColor, smoothstep(fogNear, fogFar, vD));
  gl_FragColor = vec4(c, 1.0);
}`,
      });
      this.road = new T.Mesh(rg, mat);
      this.road.frustumCulled = false;
      this.group.add(this.road);

      const base = new T.Mesh(new T.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), G.bend(new T.MeshBasicMaterial({ color: 0x0c0814 })));
      base.position.y = -16;
      base.frustumCulled = false;
      this.base = base;
      this.group.add(base);
    }

    // ---------------- Пулы инстансов ----------------
    makePools() {
      const P = (this.pools = []);
      const add = (p) => { P.push(p); this.group.add(p.mesh); return p; };

      // Здания (процедурные окна в шейдере)
      const bgeo = new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
      this.bld = add(new G.Pool(bgeo, this.buildingMat(), 16, NCH, { seed: true }));

      // Бетон: тротуары, отбойники, настил моста
      const cmat = G.bend(new T.MeshLambertMaterial({ color: 0xffffff }));
      this.conc = add(new G.Pool(new T.BoxGeometry(1, 1, 1), cmat, 18, NCH));

      // Земля / песок
      const gmat = G.bend(new T.MeshLambertMaterial({ color: 0xffffff }));
      this.ground = add(new G.Pool(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), gmat, 4, NCH));

      // Вода
      this.water = add(new G.Pool(new T.PlaneGeometry(1, 1, 1, 1).rotateX(-Math.PI / 2), this.waterMat(), 2, NCH));

      // Неоновые светящиеся полосы и лампы
      const nmat = G.bend(new T.MeshBasicMaterial({ color: 0xffffff }));
      this.neon = add(new G.Pool(new T.BoxGeometry(1, 1, 1), nmat, 26, NCH));

      // Фонари
      const lampGeo = G.mergeColored([
        { g: G.box(0.5, 0.4, 0.5, 0, 0.2, 0), c: [0.2, 0.2, 0.24] },
        { g: new T.CylinderGeometry(0.11, 0.16, 9, 6).translate(0, 4.5, 0), c: [0.22, 0.22, 0.26] },
        { g: G.box(3.1, 0.12, 0.12, 1.5, 8.95, 0), c: [0.22, 0.22, 0.26] },
        { g: G.box(1.0, 0.18, 0.45, 3.0, 8.9, 0), c: [0.15, 0.15, 0.18] },
      ]);
      this.lamp = add(new G.Pool(lampGeo, G.bend(new T.MeshLambertMaterial({ vertexColors: true })), 4, NCH));

      // Пальмы
      this.palm = add(new G.Pool(this.palmGeo(), G.bend(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })), 12, NCH));

      // Неоновые арки
      const arch = new T.TorusGeometry(15.5, 0.32, 6, 40, Math.PI);
      this.arch = add(new G.Pool(arch, G.bend(new T.MeshBasicMaterial({ color: 0xffffff })), 2, NCH));

      // Тоннель
      this.tun = add(new G.Pool(new T.BoxGeometry(1, 1, 1), this.tunnelMat(), 8, NCH));

      // Вывески (атлас)
      this.sign = add(new G.Pool(new T.PlaneGeometry(1, 1), this.signMat(), 5, NCH, { seed: true, order: 2 }));

      // Свечения и отблески
      const quad = new T.PlaneGeometry(1, 1);
      this.glow = add(new G.Pool(quad, G.glowMat(), 30, NCH, { order: 3 }));
      const flat = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
      this.lpool = add(new G.Pool(flat, G.flatMat({ mode: 0 }), 10, NCH, { order: 1 }));
      this.streak = add(new G.Pool(flat.clone(), G.flatMat({ mode: 1 }), 12, NCH, { order: 1 }));
    }

    buildingMat() {
      return new T.ShaderMaterial({
        uniforms: G.uni({}),
        vertexShader: G.GLSL_BEND + `
attribute float aSeed;
varying vec3 vW; varying vec3 vN; varying vec3 vCol; varying float vSeed; varying vec3 vL; varying vec3 vS; varying float vD;
void main(){
  vec4 wp = modelMatrix * instanceMatrix * vec4(position,1.0);
  vW = wp.xyz; vN = normal; vL = position; vSeed = aSeed;
  vS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vCol = instanceColor;
  vec4 mv = viewMatrix * bendW(wp); vD = -mv.z;
  gl_Position = projectionMatrix * mv;
}`,
        fragmentShader: G.GLSL_FOG + G.GLSL_HASH + `
uniform float uTime;
varying vec3 vW; varying vec3 vN; varying vec3 vCol; varying float vSeed; varying vec3 vL; varying vec3 vS; varying float vD;
vec3 pal(float s){ s = fract(s*7.13); return s<0.25? vec3(1.0,0.2,0.65) : s<0.5? vec3(0.2,0.85,1.0) : s<0.75? vec3(0.75,0.3,1.0) : vec3(1.0,0.55,0.2); }
void main(){
  float side = 1.0 - step(0.5, abs(vN.y));
  vec2 f = abs(vN.x) > 0.5 ? vec2(vW.z, vW.y) : vec2(vW.x, vW.y);
  float fl = 3.1 + floor(fract(vSeed*3.7)*3.0)*0.35;
  float ww = 1.5 + fract(vSeed*11.3)*1.2;
  vec2 gp = f/vec2(ww, fl); vec2 id = floor(gp); vec2 g = fract(gp);
  float style = fract(vSeed*5.3);
  vec2 wsz = style < 0.3 ? vec2(0.9, 0.42) : (style < 0.65 ? vec2(0.55, 0.55) : vec2(0.7, 0.36));
  vec2 e = abs(g-0.5)*2.0;
  float mw = (1.0 - step(wsz.x, e.x)) * (1.0 - step(wsz.y, e.y)) * side * step(4.6, vW.y);
  float r = h21(id + floor(vSeed*97.0));
  float litP = 0.2 + fract(vSeed*13.7)*0.35;
  float lit = step(1.0 - litP, r);
  vec3 wc = mix(vec3(1.0,0.72,0.42), vec3(0.6,0.78,1.0), step(0.6, h21(id.yx + vSeed*31.0)));
  wc = mix(wc, vec3(1.0,0.35,0.8), step(0.95, h21(id*1.37 + 3.0)));
  float br = 0.4 + 0.6*h21(id + 17.0);
  float diff = 0.4 + 0.4*max(0.0, dot(vN, normalize(vec3(-0.4,0.6,0.5)))) + 0.25*max(0.0, vN.z);
  vec3 base = vCol * diff;
  vec3 c = mix(base, vec3(0.03,0.035,0.06) + base*0.25, mw);
  c += mw*lit*wc*br*1.05;
  float far = smoothstep(110.0, 360.0, vD);
  vec3 avg = base*0.75 + side*litP*wsz.x*wsz.y*vec3(0.85,0.65,0.55)*0.55;
  c = mix(c, avg, far*0.85);
  float gfl = side * step(vW.y, 3.4) * step(0.45, vW.y);
  float sc = fract(f.x/6.0);
  vec3 shop = mix(vec3(1.0,0.78,0.5), pal(vSeed + floor(f.x/6.0)*0.37), 0.45) * (0.55 + 0.45*smoothstep(3.4, 0.5, vW.y));
  float mull = step(0.5, fract(f.x/1.5)) * 0.0 + (1.0 - smoothstep(0.0, 0.04, abs(fract(f.x/1.5)-0.5)))*0.6;
  float shopMask = gfl * step(0.25, fract(vSeed*23.0)) * (1.0 - step(0.84, sc));
  c = mix(c, shop*(1.0 - mull), shopMask*0.85);
  float awn = side * step(3.45, vW.y) * step(vW.y, 3.7) * step(0.25, fract(vSeed*23.0));
  c = mix(c, pal(vSeed*3.1 + floor(f.x/6.0)*0.71)*1.4, awn*(1.0 - step(0.84, sc)));
  float top = (1.0 - vL.y) * vS.y;
  float trimOn = step(0.42, fract(vSeed*17.0));
  vec3 nc = pal(vSeed);
  c = mix(c, nc*1.5, side * trimOn * (1.0 - smoothstep(0.3, 0.7, top)));
  float ec = abs(vN.x) > 0.5 ? abs(vL.z) : abs(vL.x);
  float vs = step(0.72, fract(vSeed*29.0)) * side * smoothstep(0.465, 0.49, ec) * step(3.0, vW.y);
  c = mix(c, nc*1.3, vs);
  c = mix(c, vCol*0.16, 1.0 - side);
  gl_FragColor = vec4(mix(c, fogColor, smoothstep(fogNear, fogFar, vD)), 1.0);
}`,
      });
    }

    waterMat() {
      return new T.ShaderMaterial({
        uniforms: G.uni({}),
        vertexShader: G.GLSL_BEND + `varying vec3 vW; varying float vD;
void main(){ vec4 wp = modelMatrix*instanceMatrix*vec4(position,1.0); vW = wp.xyz; vec4 mv = viewMatrix*bendW(wp); vD = -mv.z; gl_Position = projectionMatrix*mv; }`,
        fragmentShader: G.GLSL_FOG + G.GLSL_HASH + `uniform float uTime; varying vec3 vW; varying float vD;
void main(){
  vec2 p = vW.xz;
  float w1 = n21(p*vec2(0.05,0.012) + vec2(uTime*0.05, uTime*0.12));
  float w2 = n21(p*vec2(0.25,0.05) + vec2(-uTime*0.1, uTime*0.35));
  float fres = smoothstep(20.0, 420.0, vD);
  vec3 c = mix(vec3(0.012,0.012,0.045), fogColor*1.3, fres);
  c += vec3(1.0,0.45,0.85)*pow(w2, 9.0)*(1.0-fres*0.6)*0.9 + vec3(0.3,0.8,1.0)*pow(w1, 10.0)*0.6;
  c += (w1-0.5)*0.03;
  gl_FragColor = vec4(mix(c, fogColor, smoothstep(fogNear, fogFar*1.1, vD)), 1.0);
}`,
      });
    }

    tunnelMat() {
      return new T.ShaderMaterial({
        uniforms: G.uni({}),
        vertexShader: G.GLSL_BEND + `varying vec3 vW; varying vec3 vN; varying vec3 vCol; varying float vD;
void main(){ vec4 wp = modelMatrix*instanceMatrix*vec4(position,1.0); vW = wp.xyz; vN = normal; vCol = instanceColor;
  vec4 mv = viewMatrix*bendW(wp); vD = -mv.z; gl_Position = projectionMatrix*mv; }`,
        fragmentShader: G.GLSL_FOG + `varying vec3 vW; varying vec3 vN; varying vec3 vCol; varying float vD;
void main(){
  vec2 f = abs(vN.x) > 0.5 ? vec2(vW.z, vW.y) : (abs(vN.z) > 0.5 ? vec2(vW.x, vW.y) : vec2(vW.x, vW.z));
  vec2 g = fract(f/vec2(1.2, 0.6));
  float grout = max(step(0.94, g.x), step(0.9, g.y));
  float lb = pow(0.5 + 0.5*cos(6.2831*(vW.z+4.0)/8.0), 3.0);
  float inner = step(0.5, abs(vN.x)) + step(0.5, -vN.y);
  float light = mix(0.55, 0.35 + 0.85*lb*mix(0.6, 1.0, clamp(vW.y/8.0, 0.0, 1.0)), clamp(inner,0.0,1.0));
  vec3 c = vCol * light * (1.0 - grout*0.25);
  c *= mix(0.55, 1.0, smoothstep(0.0, 1.4, vW.y));
  gl_FragColor = vec4(mix(c, fogColor, smoothstep(fogNear, fogFar, vD)), 1.0);
}`,
      });
    }

    signMat() {
      const tex = G.canvasTex(1024, 1024, (x, w, h) => {
        x.fillStyle = '#000'; x.fillRect(0, 0, w, h);
        SIGNS.forEach((s, i) => {
          const cx = (i % 2) * 512, cy = Math.floor(i / 2) * 128;
          x.save();
          x.shadowColor = s[1]; x.shadowBlur = 18;
          x.strokeStyle = s[1]; x.lineWidth = 6;
          x.beginPath();
          if (x.roundRect) x.roundRect(cx + 16, cy + 12, 480, 104, 22); else x.rect(cx + 16, cy + 12, 480, 104);
          x.stroke();
          x.font = 'bold 74px "Russo One", "Arial Black", Arial, sans-serif';
          x.textAlign = 'center'; x.textBaseline = 'middle';
          x.fillStyle = s[1]; x.fillText(s[0], cx + 256, cy + 68);
          x.shadowBlur = 6; x.fillStyle = '#fff'; x.globalAlpha = 0.75; x.fillText(s[0], cx + 256, cy + 68);
          x.restore();
        });
      });
      return new T.ShaderMaterial({
        uniforms: G.uni({ map: { value: tex } }),
        vertexShader: G.GLSL_BEND + `attribute float aSeed; uniform float uTime; uniform float fogNear; uniform float fogFar;
varying vec2 vUv; varying float vF; varying float vK;
void main(){
  float idx = floor(aSeed + 0.5);
  vUv = vec2((uv.x + mod(idx, 2.0)) / 2.0, (uv.y + 7.0 - floor(idx/2.0)) / 8.0);
  vec4 wp = modelMatrix*instanceMatrix*vec4(position,1.0);
  vec4 mv = viewMatrix*bendW(wp); gl_Position = projectionMatrix*mv;
  vF = 1.0 - smoothstep(fogNear, fogFar*1.1, -mv.z);
  float fl = fract(sin(idx*91.7 + floor(uTime*9.0 + wp.x))*43758.5);
  vK = (mod(idx, 5.0) < 1.0 && fl < 0.12) ? 0.15 : 1.0;
}`,
        fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying float vF; varying float vK;
void main(){ vec3 c = texture2D(map, vUv).rgb; gl_FragColor = vec4(c*1.5*vF*vK, 1.0); }`,
        transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
      });
    }

    palmGeo() {
      const parts = [];
      const trunk = new T.CylinderGeometry(0.17, 0.3, 9, 6, 8).translate(0, 4.5, 0);
      const p = trunk.attributes.position;
      for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + 0.018 * y * y); }
      trunk.computeVertexNormals();
      parts.push({ g: trunk, c: [0.2, 0.13, 0.1] });
      const topX = 0.018 * 81;
      for (let k = 0; k < 8; k++) {
        const fr = new T.PlaneGeometry(0.85, 4.4, 1, 5).translate(0, 2.2, 0);
        const q = fr.attributes.position;
        for (let i = 0; i < q.count; i++) { const t = q.getY(i) / 4.4; q.setZ(i, -1.9 * t * t); q.setX(i, q.getX(i) * (1 - t * 0.7)); }
        fr.rotateX(-Math.PI / 2 + 0.55);
        fr.rotateY((k / 8) * Math.PI * 2 + 0.3);
        fr.translate(topX, 9, 0);
        fr.computeVertexNormals();
        parts.push({ g: fr, c: k % 2 ? [0.06, 0.2, 0.1] : [0.04, 0.15, 0.09] });
      }
      parts.push({ g: new T.SphereGeometry(0.45, 6, 4).translate(topX, 9, 0), c: [0.15, 0.1, 0.06] });
      return G.mergeColored(parts);
    }

    // ---------------- Уникальные объекты ----------------
    makeUnique() {
      this.gantries = [0, 1, 2].map(() => this.makeGantry());
      this.ferris = this.makeFerris();
      this.pylons = [0, 1].map(() => this.makePylon());
      this.portalSigns = [0, 1].map(() => this.makePortalSign());
      this.gi = 0; this.pi = 0; this.psi = 0;
    }

    makeGantry() {
      const g = new T.Group();
      const steel = G.bend(new T.MeshLambertMaterial({ color: 0x3a3d48 }));
      const geo = G.mergeColored([
        { g: G.box(0.45, 7.8, 0.45, -12.6, 3.9, 0), c: [1, 1, 1] },
        { g: G.box(0.45, 7.8, 0.45, 12.6, 3.9, 0), c: [1, 1, 1] },
        { g: G.box(25.6, 0.35, 0.35, 0, 7.5, 0), c: [1, 1, 1] },
        { g: G.box(25.6, 0.25, 0.25, 0, 6.9, 0.5), c: [1, 1, 1] },
      ]);
      g.add(new T.Mesh(geo, steel));
      const canvas = document.createElement('canvas');
      canvas.width = 1024; canvas.height = 300;
      const tex = new T.CanvasTexture(canvas);
      tex.anisotropy = 4;
      const board = new T.Mesh(new T.PlaneGeometry(10.5, 3.1), G.bend(new T.MeshBasicMaterial({ map: tex })));
      board.position.set(3.4, 6.1, 0.75);
      g.add(board);
      const sg = new T.PlaneGeometry(6.2, 3.1);
      const uvA = sg.attributes.uv;
      for (let i = 0; i < uvA.count; i++) uvA.setX(i, uvA.getX(i) * 0.6);
      const small = new T.Mesh(sg, G.bend(new T.MeshBasicMaterial({ map: tex })));
      small.position.set(-7.4, 6.1, 0.75);
      g.add(small);
      const gl = new T.InstancedMesh(new T.PlaneGeometry(1, 1), G.glowMat({ gain: 0.7 }), 3);
      [[0.5, 7.8], [3.4, 7.8], [6.3, 7.8]].forEach((p, i) => { G.setInst(gl, i, p[0], p[1], 1.2, 1.8, 1.8, 1, 0); });
      gl.frustumCulled = false; gl.renderOrder = 3;
      g.add(gl);
      g.userData = { canvas, tex };
      g.visible = false;
      g.traverse((o) => (o.frustumCulled = false));
      this.group.add(g);
      return g;
    }

    drawGantry(g, zone, meters) {
      const { canvas, tex } = g.userData;
      const x = canvas.getContext('2d');
      x.fillStyle = '#0d6b3a'; x.fillRect(0, 0, 1024, 300);
      x.strokeStyle = '#e8f2ea'; x.lineWidth = 10; x.strokeRect(14, 14, 996, 272);
      x.fillStyle = '#fff';
      x.font = 'bold 92px "Russo One", "Arial Black", Arial, sans-serif';
      x.textBaseline = 'middle';
      x.fillText(ZINFO[zone].sign, 60, 120);
      x.font = 'bold 58px "Exo 2", Arial, sans-serif';
      x.fillText(meters + ' м', 60, 222);
      x.beginPath(); x.moveTo(900, 70); x.lineTo(960, 150); x.lineTo(925, 150); x.lineTo(925, 240); x.lineTo(875, 240); x.lineTo(875, 150); x.lineTo(840, 150); x.closePath(); x.fill();
      tex.needsUpdate = true;
    }

    makeFerris() {
      const g = new T.Group();
      const wheel = new T.Group();
      wheel.position.y = 28;
      g.add(wheel);
      const rimMat = G.bend(new T.MeshBasicMaterial({ color: 0xff3fb0 }));
      const rimMat2 = G.bend(new T.MeshBasicMaterial({ color: 0x30e0ff }));
      const r1 = new T.Mesh(new T.TorusGeometry(24, 0.35, 6, 72), rimMat); r1.position.z = 1.3; wheel.add(r1);
      const r2 = new T.Mesh(new T.TorusGeometry(24, 0.35, 6, 72), rimMat2); r2.position.z = -1.3; wheel.add(r2);
      const r3 = new T.Mesh(new T.TorusGeometry(9, 0.25, 6, 40), rimMat2); wheel.add(r3);
      const sp = [];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const b = G.box(0.16, 24, 0.16, 0, 12, 0);
        b.rotateZ(a);
        sp.push({ g: b, c: [0.5, 0.35, 0.7] });
      }
      sp.push({ g: new T.CylinderGeometry(1.4, 1.4, 3.2, 12).rotateX(Math.PI / 2), c: [0.4, 0.4, 0.5] });
      wheel.add(new T.Mesh(G.mergeColored(sp), G.bend(new T.MeshBasicMaterial({ vertexColors: true }))));
      const bulbs = new T.InstancedMesh(new T.PlaneGeometry(1, 1), G.glowMat({ gain: 0.9 }), 64);
      bulbs.instanceColor = new T.InstancedBufferAttribute(new Float32Array(64 * 3), 3);
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        G.setInst(bulbs, i, Math.cos(a) * 24, Math.sin(a) * 24, 1.6, 2.6, 2.6, 1, 0);
        const c = new T.Color().setHSL(i / 64, 1, 0.6);
        G.setCol(bulbs, i, c.r, c.g, c.b);
      }
      bulbs.frustumCulled = false; bulbs.renderOrder = 3;
      wheel.add(bulbs);
      const gond = new T.InstancedMesh(new T.BoxGeometry(2.2, 2.4, 2.2), G.bend(new T.MeshLambertMaterial({ color: 0xffffff, emissive: 0x331144 })), 16);
      gond.instanceColor = new T.InstancedBufferAttribute(new Float32Array(48), 3);
      for (let i = 0; i < 16; i++) { const c = new T.Color().setHSL(i / 16, 0.8, 0.55); G.setCol(gond, i, c.r, c.g, c.b); }
      gond.frustumCulled = false;
      g.add(gond);
      const legs = G.mergeColored([
        { g: G.box(0.8, 31, 0.8, 0, 15.5, 0).rotateZ(-0.25).translate(-7.6, 0, 3), c: [0.3, 0.3, 0.38] },
        { g: G.box(0.8, 31, 0.8, 0, 15.5, 0).rotateZ(0.25).translate(7.6, 0, 3), c: [0.3, 0.3, 0.38] },
        { g: G.box(0.8, 31, 0.8, 0, 15.5, 0).rotateZ(-0.25).translate(-7.6, 0, -3), c: [0.3, 0.3, 0.38] },
        { g: G.box(0.8, 31, 0.8, 0, 15.5, 0).rotateZ(0.25).translate(7.6, 0, -3), c: [0.3, 0.3, 0.38] },
        { g: G.box(18, 1.2, 10, 0, 0.6, 0), c: [0.2, 0.18, 0.25] },
      ]);
      g.add(new T.Mesh(legs, G.bend(new T.MeshLambertMaterial({ vertexColors: true }))));
      g.userData = { wheel, gond, r1, r2, ang: 0 };
      g.visible = false;
      g.traverse((o) => (o.frustumCulled = false));
      this.group.add(g);
      return g;
    }

    makePylon() {
      const g = new T.Group();
      const geo = G.mergeColored([
        { g: G.box(1.8, 62, 2.4, 0, 31, 0).rotateZ(-0.1).translate(-14.5, -14, 0), c: [0.45, 0.45, 0.52] },
        { g: G.box(1.8, 62, 2.4, 0, 31, 0).rotateZ(0.1).translate(14.5, -14, 0), c: [0.45, 0.45, 0.52] },
        { g: G.box(26, 1.6, 2.2, 0, 34, 0), c: [0.4, 0.4, 0.48] },
        { g: G.box(30, 1.4, 2.2, 0, -2.5, 0), c: [0.35, 0.35, 0.42] },
      ]);
      g.add(new T.Mesh(geo, G.bend(new T.MeshLambertMaterial({ vertexColors: true }))));
      const strip = G.mergeColored([
        { g: G.box(0.12, 60, 0.12, 0, 30, 1.25).rotateZ(-0.1).translate(-14.5, -14, 0), c: [0.3, 0.9, 1] },
        { g: G.box(0.12, 60, 0.12, 0, 30, 1.25).rotateZ(0.1).translate(14.5, -14, 0), c: [0.3, 0.9, 1] },
        { g: G.box(25, 0.15, 0.12, 0, 33.1, 1.15), c: [1, 0.3, 0.7] },
      ]);
      g.add(new T.Mesh(strip, G.bend(new T.MeshBasicMaterial({ vertexColors: true }))));
      const pts = [];
      [-1, 1].forEach((sd) => {
        for (let k = 1; k <= 9; k++) {
          const dz = k * 9, ty = 44 - k * 1.4;
          const tx = sd * (14.5 - (ty + 14) * 0.1003);
          pts.push(tx, ty, 0, sd * 11.8, 1.4, dz);
          pts.push(tx, ty, 0, sd * 11.8, 1.4, -dz);
        }
      });
      const lg = new T.BufferGeometry();
      lg.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
      const lines = new T.LineSegments(lg, G.bend(new T.LineBasicMaterial({ color: 0x9fdcff })));
      g.add(lines);
      const gl = new T.InstancedMesh(new T.PlaneGeometry(1, 1), G.glowMat({ color: 0xff2030 }), 2);
      G.setInst(gl, 0, -8.3, 48.6, 0, 4, 4, 1, 0); G.setInst(gl, 1, 8.3, 48.6, 0, 4, 4, 1, 0);
      gl.renderOrder = 3;
      g.add(gl);
      g.userData = { gl };
      g.visible = false;
      g.traverse((o) => (o.frustumCulled = false));
      this.group.add(g);
      return g;
    }

    makePortalSign() {
      const tex = G.canvasTex(1024, 192, (x, w, h) => {
        x.fillStyle = '#000'; x.fillRect(0, 0, w, h);
        x.font = 'bold 110px "Russo One", "Arial Black", Arial, sans-serif';
        x.textAlign = 'center'; x.textBaseline = 'middle';
        x.shadowColor = '#ff7a2e'; x.shadowBlur = 24; x.fillStyle = '#ff8a3e';
        x.fillText('ТОННЕЛЬ', w / 2, h / 2 + 6);
        x.shadowBlur = 6; x.fillStyle = '#ffe2c8'; x.globalAlpha = 0.8; x.fillText('ТОННЕЛЬ', w / 2, h / 2 + 6);
      });
      const m = new T.Mesh(new T.PlaneGeometry(18, 3.4), G.bend(new T.MeshBasicMaterial({ map: tex, blending: T.AdditiveBlending, transparent: true, depthWrite: false })));
      m.renderOrder = 2;
      m.visible = false;
      m.frustumCulled = false;
      this.group.add(m);
      return m;
    }

    // ---------------- Расписание зон ----------------
    reset(seed, start) {
      const z0 = ZINFO[start] ? start : 'city';
      this.seed = seed >>> 0;
      this.rng = G.mulberry(seed * 9301 + 49297);
      this.segs = [z0 === 'city' ? { z: 'city', a: -1000, b: 24 } : { z: z0, a: -2, b: LEN[z0][1] }];
      this.built = new Array(NCH).fill(null);
      this.gantries.forEach((g) => (g.visible = false));
      this.ferris.visible = false;
      this.pylons.forEach((g) => (g.visible = false));
      this.portalSigns.forEach((g) => (g.visible = false));
      this.zone = z0;
      this.applyZone(z0, 1);
      G.U.uBend.value.set(0, 0);
      this.bendTarget.set(0, 0);
      this.bendT = 4;
    }

    extend() {
      const last = this.segs[this.segs.length - 1];
      const opts = NEXT[last.z];
      const z = opts[Math.floor(this.rng() * opts.length)];
      const L = LEN[z];
      const len = L[0] + Math.floor(this.rng() * (L[1] - L[0] + 1));
      this.segs.push({ z, a: last.b, b: last.b + len });
    }

    seg(n) {
      while (n + 8 >= this.segs[this.segs.length - 1].b) this.extend();
      for (let i = this.segs.length - 1; i >= 0; i--) if (n >= this.segs[i].a) return this.segs[i];
      return this.segs[0];
    }

    nextSeg(s) { const i = this.segs.indexOf(s); return this.segs[i + 1]; }

    zoneAtZ(z) { return this.seg(Math.floor(-z / CH)).z; }

    // ---------------- Построение чанка ----------------
    buildChunk(n, slot) {
      const s = this.seg(n);
      const zone = s.z, p = n - s.a, len = s.b - s.a;
      const r = G.mulberry(((n + 7919) * 2654435761) ^ this.seed);
      const z0 = -n * CH, zc = z0 - CH / 2, z1 = z0 - CH;
      for (const pool of this.pools) pool.begin(slot);

      const lampCol = zone === 'beach' ? [0.75, 0.85, 1.0] : zone === 'bridge' ? [0.85, 0.92, 1.0] : [1.0, 0.72, 0.42];

      if (zone === 'tunnel') this.buildTunnel(n, p, len, z0, zc, z1, r);
      else {
        if (zone === 'bridge') this.buildBridge(n, p, len, z0, zc, z1, r, lampCol);
        else {
          for (const side of [-1, 1]) {
            const beachSide = zone === 'beach' && side > 0;
            this.conc.add(side * 14.5, 0.09, zc, 6, 0.18, CH, 0, 0.32, 0.3, 0.36);
            this.conc.add(side * 11.65, 0.12, zc, 0.3, 0.24, CH, 0, 0.55, 0.52, 0.6);
            this.ground.add(side * 26, -0.02, zc, 17, 1, CH, 0, 0.1, 0.09, 0.13);
            if (beachSide) {
              this.ground.add(side * 60, -0.25, zc, 52, 1, CH, 0, 0.32, 0.25, 0.24);
              this.water.add(side * 420, -0.6, zc, 680, 1, CH, 0);
            } else this.ground.add(side * 360, -0.03, zc, 620, 1, CH, 0, 0.08, 0.07, 0.11);
            // Отбойник со светящейся полосой
            this.conc.add(side * 11.2, 0.45, zc, 0.55, 0.9, CH, 0, 0.42, 0.42, 0.48);
            const nc = side < 0 ? [0.25, 0.85, 1.0] : [1.0, 0.25, 0.7];
            this.neon.add(side * 10.92, 0.72, zc, 0.04, 0.08, CH, 0, nc[0], nc[1], nc[2]);
            this.streak.add(side * 10.2, 0.03, zc, 0.8, 1, CH * 0.9, 0, nc[0] * 0.25, nc[1] * 0.25, nc[2] * 0.25);
          }
          // Фонари
          const lampEvery = zone === 'beach' ? 2 : 1;
          if (n % lampEvery === 0) {
            const side = n % 2 === 0 ? 1 : -1;
            for (const sd of [side, -side]) {
              const zz = sd === side ? zc - 5 : zc + 15;
              this.addLamp(sd, zz, lampCol);
            }
          }
          if (zone === 'city') this.buildCity(n, p, len, z0, zc, z1, r);
          else this.buildBeach(n, p, len, z0, zc, z1, r);
        }
      }

      for (const pool of this.pools) pool.end();

      // Табло-указатель перед следующей зоной
      const nx = this.nextSeg(s);
      if (nx && nx.z !== zone && n === nx.a - 6) {
        const g = this.gantries[this.gi++ % this.gantries.length];
        g.position.set(0, 0, zc);
        this.drawGantry(g, nx.z, Math.round((nx.a - n) * CH / 10) * 10 - 20);
        g.visible = true;
      }
    }

    addLamp(side, zz, col) {
      this.lamp.add(side * 12.1, 0, zz, 1, 1, 1, side > 0 ? Math.PI : 0);
      const hx = side * (12.1 - 3.0);
      this.neon.add(hx, 8.78, zz, 0.85, 0.08, 0.38, 0, col[0] * 1.2, col[1] * 1.2, col[2] * 1.2);
      this.glow.add(hx, 8.55, zz, 6, 6, 1, 0, col[0] * 0.9, col[1] * 0.9, col[2] * 0.9);
      this.lpool.add(side * 7.6, 0.03, zz, 11, 1, 13, 0, col[0] * 0.32, col[1] * 0.32, col[2] * 0.32);
      this.streak.add(hx, 0.035, zz + 8, 1.5, 1, 17, 0, col[0] * 0.5, col[1] * 0.5, col[2] * 0.5);
    }

    addBuildings(side, z0, z1, r, pal, hMin, hMax, signChance, rowX) {
      let cur = z0 - r() * 2;
      let guard = 0;
      while (cur > z1 + 5 && guard++ < 6) {
        let w = 9 + r() * 15;
        if (cur - w < z1) w = cur - z1 - 0.5;
        if (w < 5) break;
        const d = 12 + r() * 18;
        const h = hMin + Math.pow(r(), 1.6) * (hMax - hMin);
        const x = side * (rowX + d / 2 + r() * 3);
        const c = pal[Math.floor(r() * pal.length)];
        this.bld.add(x, 0, cur - w / 2, d, h, w, 0, c[0], c[1], c[2], r());
        const face = x - side * d / 2;
        if (r() < signChance) {
          const si = Math.floor(r() * SIGNS.length);
          if (r() < 0.7) this.sign.add(face - side * 2.4, 5 + r() * Math.min(14, h - 7), cur - w / 2 + (r() - 0.5) * w * 0.5, 4.6, 1.15, 1, 0, 1, 1, 1, si);
          else this.sign.add(face - side * 0.25, 6 + r() * Math.min(18, h - 9), cur - w / 2, 8, 2, 1, side > 0 ? -Math.PI / 2 : Math.PI / 2, 1, 1, 1, si);
        }
        cur -= w + 1.5 + r() * 4;
      }
    }

    buildCity(n, p, len, z0, zc, z1, r) {
      for (const side of [-1, 1]) {
        this.addBuildings(side, z0, z1, r, BLD_CITY, 16, 115, 0.6, 18.5);
        const cnt = 1 + (r() < 0.6 ? 1 : 0);
        for (let i = 0; i < cnt; i++) {
          const w = 18 + r() * 18, h = 60 + r() * 150;
          const c = BLD_CITY[Math.floor(r() * BLD_CITY.length)];
          this.bld.add(side * (55 + r() * 70), 0, z0 - r() * CH, w, h, w, 0, c[0], c[1], c[2], r());
        }
        if (r() < 0.35) {
          const zz = z0 - 8 - r() * 24;
          this.palm.add(side * 14.8, 0.18, zz, 0.9, 0.9 + r() * 0.3, 0.9, r() * 6.28, 1, 1, 1);
        }
      }
      if (p % 14 === 7) {
        this.arch.add(0, 0, zc, 1, 1, 1, 0, 0.25, 0.9, 1.0);
        this.arch.add(0, 0, zc - 3, 1, 1, 1, 0, 1.0, 0.25, 0.75);
        this.glow.add(0, 15.4, zc - 1.5, 14, 10, 1, 0, 0.6, 0.35, 0.8);
        this.streak.add(0, 0.04, zc + 9, 7, 1, 22, 0, 0.35, 0.25, 0.5);
        this.lpool.add(0, 0.03, zc - 1.5, 24, 1, 14, 0, 0.3, 0.15, 0.35);
      } else if (p % 14 === 0 && p > 0) {
        // Пешеходный мост над дорогой
        this.conc.add(0, 7.2, zc, 36, 1.1, 4, 0, 0.3, 0.28, 0.36);
        this.conc.add(-13, 3.3, zc, 1, 6.6, 1, 0, 0.3, 0.28, 0.36);
        this.conc.add(13, 3.3, zc, 1, 6.6, 1, 0, 0.3, 0.28, 0.36);
        this.neon.add(0, 6.6, zc + 1.9, 32, 0.12, 0.12, 0, 1, 0.3, 0.75);
        this.neon.add(0, 8.3, zc + 1.9, 32, 0.1, 0.1, 0, 0.3, 0.9, 1);
        this.streak.add(0, 0.04, zc + 10, 16, 1, 18, 0, 0.3, 0.1, 0.25);
      }
    }

    buildBeach(n, p, len, z0, zc, z1, r) {
      this.addBuildings(-1, z0, z1, r, BLD_BEACH, 8, 32, 0.85, 18.5);
      const c = BLD_BEACH[Math.floor(r() * BLD_BEACH.length)];
      this.bld.add(-(60 + r() * 50), 0, zc, 22, 40 + r() * 80, 22, 0, c[0], c[1], c[2], r());
      for (let k = 0; k < 4; k++) {
        const zz = z0 - 5 - k * 10;
        const uc = k % 2 ? [1, 0.3, 0.75] : [0.3, 0.85, 1];
        this.palm.add(14.6, 0.18, zz, 0.95, 0.85 + r() * 0.35, 0.95, r() * 6.28, 1.1, 1, 1.15);
        this.glow.add(14.6, 1.2, zz, 3.4, 3.4, 1, 0, uc[0] * 0.55, uc[1] * 0.55, uc[2] * 0.55);
        if (k % 2 === 0) {
          this.palm.add(-14.6, 0.18, zz - 5, 0.95, 0.8 + r() * 0.35, 0.95, r() * 6.28, 1, 1, 1);
          this.glow.add(-14.6, 1.2, zz - 5, 3.2, 3.2, 1, 0, uc[1] * 0.5, uc[0] * 0.4, 0.55);
        }
      }
      if (r() < 0.5) this.palm.add(30 + r() * 30, -0.25, z0 - r() * CH, 1.1, 1.1, 1.1, r() * 6.28, 0.8, 0.8, 0.9);
      // Спасательная вышка
      if (n % 5 === 2) {
        const zz = zc + (r() - 0.5) * 20;
        this.conc.add(48, 2.2, zz, 3.2, 0.3, 3.2, 0, 0.6, 0.55, 0.5);
        this.conc.add(48, 3.6, zz, 2.6, 2.4, 2.6, 0, 0.55, 0.3, 0.3);
        this.neon.add(48, 5.0, zz, 2.8, 0.12, 2.8, 0, 1, 0.4, 0.7);
        this.glow.add(48, 5.3, zz, 6, 4, 1, 0, 0.8, 0.3, 0.6);
      }
      if (p === Math.floor(len / 2)) {
        const f = this.ferris;
        f.position.set(66, -0.25, zc);
        f.rotation.y = -0.55;
        f.visible = true;
      }
    }

    buildBridge(n, p, len, z0, zc, z1, r, lampCol) {
      this.conc.add(0, -1.36, zc, 25.6, 2.6, CH, 0, 0.3, 0.3, 0.36);
      for (const side of [-1, 1]) {
        this.conc.add(side * 11.35, 0.5, zc, 0.6, 1.0, CH, 0, 0.45, 0.45, 0.52);
        this.conc.add(side * 12.55, 1.25, zc, 0.12, 0.12, CH, 0, 0.6, 0.6, 0.7);
        this.conc.add(side * 12.55, 0.75, zc, 0.1, 0.1, CH, 0, 0.6, 0.6, 0.7);
        this.neon.add(side * 11.03, 0.82, zc, 0.04, 0.08, CH, 0, 0.5, 0.85, 1);
        this.neon.add(side * 12.85, -0.6, zc, 0.06, 0.25, CH, 0, 0.3, 0.6, 1);
        this.streak.add(side * 10.3, 0.03, zc, 0.8, 1, CH * 0.9, 0, 0.12, 0.2, 0.3);
        this.water.add(side * 362, -14, zc, 700, 1, CH, 0);
        if (p === 0 || p === len - 1) this.conc.add(side * 40, -7.5, p === 0 ? z0 - 6 : z1 + 6, 56, 15, 12, 0, 0.18, 0.17, 0.22);
      }
      if (n % 2 === 0) { this.addLamp(1, zc, lampCol); this.addLamp(-1, zc - 20, lampCol); }
      if (p === 5 || p === len - 6) {
        const g = this.pylons[this.pi++ % 2];
        g.position.set(0, 0, zc);
        g.visible = true;
      }
    }

    buildTunnel(n, p, len, z0, zc, z1, r) {
      const wc = [0.55, 0.45, 0.38];
      this.tun.add(-13.2, 4.2, zc, 1.2, 8.4, CH, 0, wc[0], wc[1], wc[2]);
      this.tun.add(13.2, 4.2, zc, 1.2, 8.4, CH, 0, wc[0], wc[1], wc[2]);
      this.tun.add(0, 8.8, zc, 27.6, 0.9, CH, 0, 0.36, 0.32, 0.3);
      this.conc.add(-11.75, 0.25, zc, 1.9, 0.5, CH, 0, 0.5, 0.48, 0.5);
      this.conc.add(11.75, 0.25, zc, 1.9, 0.5, CH, 0, 0.5, 0.48, 0.5);
      for (let k = 0; k < 5; k++) {
        const zz = z0 - 4 - k * 8;
        for (const lx of [-4.5, 4.5]) {
          this.neon.add(lx, 8.3, zz, 0.55, 0.08, 4.2, 0, 1.0, 0.82, 0.6);
          this.glow.add(lx, 8.1, zz, 4.5, 3.5, 1, 0, 0.8, 0.55, 0.32);
          this.streak.add(lx, 0.04, zz + 5, 1.6, 1, 11, 0, 0.42, 0.3, 0.18);
        }
      }
      for (const sd of [-1, 1]) {
        this.neon.add(sd * 12.58, 1.3, zc, 0.04, 0.14, CH, 0, 0.25, 0.9, 1);
        this.neon.add(sd * 12.58, 6.4, zc, 0.04, 0.1, CH, 0, 1, 0.3, 0.75);
        this.streak.add(sd * 10.6, 0.03, zc, 1.2, 1, CH * 0.95, 0, sd < 0 ? 0.08 : 0.3, sd < 0 ? 0.3 : 0.08, 0.3);
      }
      if (p === 0) {
        const pc = [0.3, 0.27, 0.3];
        this.tun.add(-73.8, 20, z0 - 2, 120, 40, 4, 0, pc[0], pc[1], pc[2]);
        this.tun.add(73.8, 20, z0 - 2, 120, 40, 4, 0, pc[0], pc[1], pc[2]);
        this.tun.add(0, 25, z0 - 2, 27.6, 31, 4, 0, pc[0], pc[1], pc[2]);
        this.neon.add(0, 9.4, z0 + 0.05, 27.6, 0.25, 0.1, 0, 1, 0.55, 0.2);
        this.glow.add(-12, 9.6, z0 + 0.4, 5, 5, 1, 0, 1, 0.5, 0.2);
        this.glow.add(12, 9.6, z0 + 0.4, 5, 5, 1, 0, 1, 0.5, 0.2);
        const ps = this.portalSigns[this.psi++ % 2];
        ps.position.set(0, 12.6, z0 + 0.3);
        ps.visible = true;
      }
    }

    // ---------------- Атмосфера ----------------
    applyZone(z, k) {
      const zi = ZINFO[z];
      const tmp = new T.Color();
      G.U.fogColor.value.lerp(tmp.set(zi.fog), k);
      this.skyU.uTop.value.lerp(tmp.set(zi.top), k);
      this.skyU.uMid.value.lerp(tmp.set(zi.mid), k);
      this.skyU.uHor.value.lerp(tmp.set(zi.hor), k);
      if (this.hemi) this.hemi.color.lerp(tmp.set(zi.hemi), k);
    }

    update(dt, cam, playerZ, mode) {
      const pn = Math.floor(-playerZ / CH);
      const first = pn - 2;
      for (let n = first; n < first + NCH; n++) {
        const slot = ((n % NCH) + NCH) % NCH;
        if (this.built[slot] !== n) { this.buildChunk(n, slot); this.built[slot] = n; }
      }
      for (const pool of this.pools) pool.flush();

      this.sky.position.copy(cam);
      this.backdrop.position.x = cam.x;
      this.backdrop.position.z = cam.z;
      this.road.position.z = cam.z - 450;
      this.base.position.x = cam.x;
      this.base.position.z = cam.z;

      const z = this.zoneAtZ(playerZ);
      if (z !== this.zone) {
        this.zone = z;
        if (this.onZone) this.onZone(z, ZINFO[z].name);
      }
      this.applyZone(this.zone, 1 - Math.exp(-1.2 * dt));

      // Изгиб дороги (повороты и холмы)
      if (mode === 'play') {
        this.bendT -= dt;
        if (this.bendT <= 0) {
          this.bendT = G.rnd(5, 10);
          const k = this.zone === 'tunnel' ? 0.3 : 1;
          this.bendTarget.set(Math.random() < 0.2 ? 0 : G.rnd(-1, 1) * 0.00042 * k, G.rnd(-0.00022, 0.0001) * k);
        }
      } else this.bendTarget.set(0, 0);
      const b = G.U.uBend.value;
      b.x = G.damp(b.x, this.bendTarget.x, 0.35, dt);
      b.y = G.damp(b.y, this.bendTarget.y, 0.35, dt);
      this.backdrop.rotation.y += b.x * dt * 30;

      // Колесо обозрения
      if (this.ferris.visible) {
        const u = this.ferris.userData;
        u.ang += dt * 0.12;
        u.wheel.rotation.z = u.ang;
        const t = G.U.uTime.value;
        u.r1.material.color.setHSL((t * 0.05) % 1, 1, 0.55);
        u.r2.material.color.setHSL((t * 0.05 + 0.5) % 1, 1, 0.55);
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2 + u.ang;
          G.setInst(u.gond, i, Math.cos(a) * 24, 28 + Math.sin(a) * 24 - 1.6, 0, 1, 1, 1, 0);
        }
        u.gond.instanceMatrix.needsUpdate = true;
      }
      const blink = Math.sin(G.U.uTime.value * 3) > 0.2 ? 1 : 0.15;
      this.pylons.forEach((pl) => { if (pl.visible) pl.userData.gl.material.uniforms.uGain.value = blink; });
    }
  };
})();
