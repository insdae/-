/* ПОЛНЫЙ ГАЗ — машины: суперкары игрока, трафик, карта отражений */
'use strict';
(function () {
  const T = THREE, G = window.G;

  // ---------- Суперкары ----------
  G.CARS = [
    {
      id: 'vortex', name: 'VORTEX GT', cls: 'Суперкар · V10', vmax: 330, t100: 2.9, hand: 1.0, nitro: 1.0,
      snd: { type: 'v10', pitch: 1.0 }, color: '#d4141c', L: 4.6, W: 2.0,
      body: [[0, 0.32], [0, 0.78], [0.25, 0.9], [1.3, 0.93], [2.0, 0.9], [3.2, 0.78], [4.25, 0.58], [4.6, 0.42], [4.6, 0.28], [4.35, 0.18], [0.25, 0.18]],
      canopy: [[1.25, 0.84], [1.85, 1.16], [2.55, 1.18], [3.45, 0.74]], cw: 0.74,
      wu: [1.0, 3.75], r: 0.36, spoiler: 'lip', tail: 'bar', tailY: 0.7, headU: 4.32, exh: [-0.3, 0.3], rim: 0x2a2c30,
    },
    {
      id: 'raptor', name: 'RAPTOR X', cls: 'Гиперкар · W16', vmax: 390, t100: 2.4, hand: 0.86, nitro: 1.1,
      snd: { type: 'w16', pitch: 0.85 }, color: '#1f4dff', L: 4.8, W: 2.06,
      body: [[0, 0.3], [0, 0.74], [0.4, 0.86], [1.6, 0.9], [2.3, 0.86], [3.4, 0.72], [4.45, 0.5], [4.8, 0.36], [4.75, 0.22], [4.5, 0.16], [0.2, 0.16]],
      canopy: [[1.5, 0.82], [2.1, 1.08], [2.75, 1.1], [3.6, 0.7]], cw: 0.7,
      wu: [1.05, 3.9], r: 0.37, spoiler: 'wing', fin: true, tail: 'quad', tailY: 0.62, headU: 4.48, exh: [-0.12, 0.12], rim: 0x8a8f99,
    },
    {
      id: 'tempesta', name: 'TEMPESTA V12', cls: 'Гран-туризмо · V12', vmax: 350, t100: 3.2, hand: 0.95, nitro: 1.0,
      snd: { type: 'v12', pitch: 1.12 }, color: '#ffc400', L: 4.75, W: 1.98,
      body: [[0, 0.35], [0, 0.82], [0.3, 0.92], [1.3, 0.95], [1.9, 0.93], [2.8, 0.9], [4.3, 0.74], [4.75, 0.52], [4.72, 0.28], [4.5, 0.18], [0.2, 0.18]],
      canopy: [[0.75, 0.88], [1.35, 1.22], [2.25, 1.24], [2.95, 0.88]], cw: 0.76,
      wu: [0.95, 3.85], r: 0.36, spoiler: 'lip', tail: 'quad', tailY: 0.76, headU: 4.45, exh: [-0.5, -0.36, 0.36, 0.5], rim: 0xb8bcc4,
    },
    {
      id: 'falco', name: 'FALCO R', cls: 'Трековый · V8', vmax: 310, t100: 2.7, hand: 1.22, nitro: 0.9,
      snd: { type: 'v8', pitch: 1.05 }, color: '#7cff2e', L: 4.35, W: 1.95,
      body: [[0, 0.34], [0, 0.84], [0.2, 0.92], [1.2, 0.94], [1.8, 0.9], [2.9, 0.8], [3.95, 0.6], [4.35, 0.42], [4.3, 0.24], [4.1, 0.17], [0.2, 0.17]],
      canopy: [[1.05, 0.86], [1.6, 1.17], [2.3, 1.19], [3.15, 0.78]], cw: 0.74,
      wu: [0.95, 3.55], r: 0.35, spoiler: 'wing', tail: 'bar', tailY: 0.74, headU: 4.05, exh: [0], rim: 0x1a1a1e,
    },
    {
      id: 'nova', name: 'NOVA S', cls: 'Электро · 4 мотора', vmax: 320, t100: 2.1, hand: 1.05, nitro: 1.25,
      snd: { type: 'ev', pitch: 1 }, color: '#f2f2f2', L: 4.7, W: 1.98,
      body: [[0, 0.36], [0, 0.8], [0.3, 0.88], [1.2, 0.92], [3.0, 0.86], [4.3, 0.68], [4.7, 0.5], [4.68, 0.3], [4.45, 0.18], [0.2, 0.18]],
      canopy: [[0.35, 0.84], [1.4, 1.2], [2.4, 1.25], [3.4, 0.82]], cw: 0.76,
      wu: [0.98, 3.8], r: 0.37, spoiler: 'none', tail: 'bar', tailY: 0.74, headU: 4.4, exh: [], lightbar: true, rim: 0x30333a,
    },
    {
      id: 'kaiju', name: 'KAIJU RS', cls: 'Маслкар · V8 турбо', vmax: 340, t100: 3.0, hand: 0.9, nitro: 1.4,
      snd: { type: 'v8', pitch: 0.78 }, color: '#ff5a00', L: 4.7, W: 2.05,
      body: [[0, 0.38], [0, 0.92], [0.15, 0.98], [1.4, 0.98], [2.0, 0.96], [3.3, 0.94], [4.55, 0.86], [4.7, 0.72], [4.7, 0.32], [4.5, 0.2], [0.2, 0.2]],
      canopy: [[0.9, 0.92], [1.55, 1.28], [2.5, 1.3], [3.2, 0.92]], cw: 0.78,
      wu: [0.95, 3.85], r: 0.37, spoiler: 'duck', scoop: true, tail: 'quad', tailY: 0.8, headU: 4.6, exh: [-0.55, -0.4, 0.4, 0.55], rim: 0x9aa0aa,
    },
  ];
  G.PAINTS = ['#d4141c', '#ff5a00', '#ffc400', '#7cff2e', '#00d0ff', '#1f4dff', '#8a2be2', '#ff2e9a', '#f2f2f2', '#18181c', '#6f7680'];
  G.NEONS = [null, '#30e6ff', '#ff2e9a', '#7cff2e', '#ff8a1e', '#a45cff'];

  // ---------- Карта отражений «ночной улицы» ----------
  G.makeEnv = function (renderer) {
    const s = new T.Scene();
    s.add(new T.Mesh(new T.SphereGeometry(50, 32, 16), new T.ShaderMaterial({
      side: T.BackSide,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP; void main(){ vec3 d = normalize(vP); float y = d.y;
  vec3 c = mix(vec3(0.22,0.08,0.3), vec3(0.03,0.02,0.07), smoothstep(0.0, 0.6, y));
  c += vec3(1.0,0.32,0.55)*exp(-abs(y)*9.0)*0.55;
  if (y < 0.0) c = mix(vec3(0.1,0.05,0.12), vec3(0.015,0.015,0.02), smoothstep(0.0,-0.35,y));
  gl_FragColor = vec4(c,1.0); }`,
    })));
    const panel = (w, h, x, y, z, col) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: col, side: T.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, y, 0); s.add(m);
    };
    for (let i = -4; i <= 4; i++) {
      const m = new T.Mesh(new T.PlaneGeometry(1.4, 5), new T.MeshBasicMaterial({ color: 0xffd9a8, side: T.DoubleSide }));
      m.rotation.x = Math.PI / 2; m.position.set(i % 2 ? 6 : -6, 14, i * 9); s.add(m);
    }
    panel(10, 4, -22, 6, -8, 0xff2e9a); panel(6, 10, -22, 9, 10, 0xb45cff); panel(8, 3, -20, 3, 22, 0xff5a7a);
    panel(10, 4, 22, 5, -10, 0x30e6ff); panel(5, 12, 22, 9, 6, 0x3d7bff); panel(9, 3, 20, 3, 20, 0x30ffc0);
    panel(30, 2, 0, 2, -40, 0xffa060); panel(30, 2, 0, 2, 40, 0xff4060);
    const rt = new T.WebGLCubeRenderTarget(128, { generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
    const cc = new T.CubeCamera(0.1, 100, rt);
    cc.update(renderer, s);
    const pm = new T.PMREMGenerator(renderer);
    const std = pm.fromCubemap(rt.texture).texture;
    pm.dispose();
    return { cube: rt.texture, std };
  };

  // ---------- Сборка суперкара ----------
  G.buildPlayerCar = function (def, env) {
    const L = def.L, W = def.W;
    const root = new T.Group();
    const body = new T.Group();
    root.add(body);
    const M = {
      paint: G.bend(new T.MeshStandardMaterial({ color: def.color, metalness: 0.55, roughness: 0.24, envMap: env, envMapIntensity: 1.35 })),
      glass: G.bend(new T.MeshStandardMaterial({ color: 0x06070b, metalness: 0.95, roughness: 0.06, envMap: env, envMapIntensity: 1.8 })),
      dark: G.bend(new T.MeshStandardMaterial({ color: 0x0e0f12, metalness: 0.45, roughness: 0.55, envMap: env, envMapIntensity: 0.6 })),
      tire: G.bend(new T.MeshStandardMaterial({ color: 0x0a0a0b, metalness: 0, roughness: 0.92 })),
      rim: G.bend(new T.MeshStandardMaterial({ color: def.rim, metalness: 1, roughness: 0.25, envMap: env, envMapIntensity: 1.2 })),
      spoke: G.bend(new T.MeshStandardMaterial({ color: 0xc8ccd4, metalness: 1, roughness: 0.2, envMap: env })),
      tail: G.bend(new T.MeshBasicMaterial({ color: 0xff1030 })),
      head: G.bend(new T.MeshBasicMaterial({ color: 0xeef6ff })),
      cal: G.bend(new T.MeshBasicMaterial({ color: 0xd01020 })),
    };
    const add = (geo, mat, parent = body) => { const m = new T.Mesh(geo, mat); parent.add(m); return m; };

    add(G.profileGeo(def.body, W, { taperTop: 0.14, y0: 0.5, y1: 1.05, taperNose: 0.1, taperTail: 0.04 }), M.paint);
    add(G.profileGeo(def.canopy, W * def.cw, { taperTop: 0.24, y0: 0.8, y1: 1.3, bevel: 0.06, L }), M.glass);

    const zOf = (u) => L / 2 - u;
    // Колёса
    const wheels = [];
    const r = def.r;
    def.wu.forEach((u, iu) => {
      [-1, 1].forEach((s) => {
        const w = new T.Group();
        w.position.set(s * (W / 2 - 0.17), r, zOf(u));
        const rr = iu === 0 ? r * 1.03 : r;
        add(new T.CylinderGeometry(rr, rr, 0.3, 24).rotateZ(Math.PI / 2), M.tire, w);
        add(new T.CylinderGeometry(rr * 0.7, rr * 0.7, 0.305, 18).rotateZ(Math.PI / 2), M.rim, w);
        const sp = [];
        for (let k = 0; k < 5; k++) sp.push({ g: G.box(0.32, rr * 1.32, 0.07).rotateX((k * Math.PI) / 5), c: 0xffffff });
        add(G.mergeColored(sp), M.spoke, w);
        add(G.box(0.08, 0.16, 0.22, -s * 0.06, 0.12, 0), M.cal, w);
        body.add(w);
        wheels.push(w);
      });
    });

    // Детали: обвес, воздухозаборники, зеркала
    const sideZ = zOf((def.wu[0] + def.wu[1]) / 2);
    [-1, 1].forEach((s) => {
      add(G.box(0.06, 0.1, (def.wu[1] - def.wu[0]) * 0.7, s * (W / 2 - 0.02), 0.24, sideZ), M.dark);
      add(G.box(0.06, 0.26, 0.62, s * (W / 2 - 0.03), 0.52, zOf(def.wu[0] + 0.62)), M.dark);
      const cu = def.canopy[3][0] - 0.25;
      add(G.box(0.2, 0.09, 0.12, s * (W * def.cw / 2 + 0.1), G.surfY(def.body, cu) + 0.12, zOf(cu)), M.paint);
    });
    add(G.box(W * 0.86, 0.04, 0.32, 0, 0.2, -L / 2 + 0.05), M.dark);
    add(G.box(W * 0.82, 0.16, 0.28, 0, 0.27, L / 2 + 0.02), M.dark);
    for (let k = -2; k <= 2; k++) add(G.box(0.03, 0.18, 0.3, k * 0.3, 0.24, L / 2 + 0.06), M.dark);

    // Задние фонари
    const ty = def.tailY;
    const tailPts = [];
    if (def.tail === 'bar') {
      add(G.box(W * 0.84, 0.055, 0.05, 0, ty, L / 2 + 0.08), M.tail);
      add(G.box(0.24, 0.12, 0.05, -W * 0.38, ty - 0.02, L / 2 + 0.08), M.tail);
      add(G.box(0.24, 0.12, 0.05, W * 0.38, ty - 0.02, L / 2 + 0.08), M.tail);
      tailPts.push([-W * 0.38, ty], [0, ty], [W * 0.38, ty]);
    } else {
      [-0.72, -0.48, 0.48, 0.72].forEach((x) => {
        add(new T.CylinderGeometry(0.085, 0.085, 0.05, 14).rotateX(Math.PI / 2).translate(x * W / 2 * 1.05, ty, L / 2 + 0.08), M.tail);
      });
      add(G.box(W * 0.3, 0.03, 0.04, 0, ty + 0.02, L / 2 + 0.08), M.tail);
      tailPts.push([-W * 0.31, ty], [0, ty], [W * 0.31, ty]);
    }
    // Фары
    const hu = def.headU;
    const hy = G.surfY(def.body, hu);
    const slope = (G.surfY(def.body, hu + 0.06) - G.surfY(def.body, hu - 0.06)) / 0.12;
    [-1, 1].forEach((s) => {
      const g = G.box(0.46, 0.05, 0.22).rotateX(Math.atan(slope)).translate(s * W * 0.3, hy + 0.055, zOf(hu));
      add(g, M.head);
      add(G.box(0.36, 0.025, 0.12).rotateX(Math.atan(slope)).translate(s * W * 0.33, hy + 0.075, zOf(hu - 0.15)), M.head);
    });
    if (def.lightbar) add(G.box(W * 0.78, 0.025, 0.05, 0, G.surfY(def.body, def.L - 0.25) + 0.05, -L / 2 + 0.2), M.head);

    // Антикрыло и прочее
    const rearTop = G.surfY(def.body, 0.2);
    if (def.spoiler === 'lip') {
      add(G.box(W * 0.8, 0.05, 0.24).rotateX(-0.25).translate(0, rearTop + 0.08, L / 2 - 0.12), M.paint);
    } else if (def.spoiler === 'wing') {
      const wy = rearTop + 0.34;
      add(G.box(W * 0.94, 0.05, 0.42).rotateX(0.12).translate(0, wy, L / 2 - 0.3), M.dark);
      [-1, 1].forEach((s) => {
        add(G.box(0.05, 0.34, 0.14, s * 0.46, wy - 0.17, L / 2 - 0.28), M.dark);
        add(G.box(0.03, 0.24, 0.5, s * W * 0.47, wy, L / 2 - 0.3), M.paint);
      });
    } else if (def.spoiler === 'duck') {
      add(G.box(W * 0.84, 0.12, 0.3).rotateX(-0.4).translate(0, rearTop + 0.09, L / 2 - 0.12), M.paint);
    }
    if (def.fin) add(G.box(0.04, 0.22, 1.3, 0, G.surfY(def.body, 1.0) + 0.1, zOf(0.95)), M.paint);
    if (def.scoop) add(G.box(0.62, 0.1, 0.8, 0, G.surfY(def.body, 3.6) + 0.06, zOf(3.6)), M.dark);

    // Выхлоп + пламя нитро
    const flames = [];
    const flameMat = new T.ShaderMaterial({
      uniforms: G.uni({ uK: { value: 0 } }),
      vertexShader: G.GLSL_BEND + 'varying float vT; void main(){ vT = position.z/0.9; gl_Position = projectionMatrix*viewMatrix*bendW(modelMatrix*vec4(position,1.0)); }',
      fragmentShader: 'uniform float uK; varying float vT; void main(){ vec3 c = mix(vec3(0.75,0.9,1.0)*2.2, vec3(0.45,0.2,1.0), clamp(vT*1.4,0.0,1.0)); c = mix(c, vec3(1.0,0.5,0.15), smoothstep(0.65,1.0,vT)*0.6); gl_FragColor = vec4(c*(1.0-vT)*uK, 1.0); }',
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
    });
    const flameGeo = new T.ConeGeometry(0.1, 0.9, 10, 1, true).translate(0, 0.45, 0).rotateX(Math.PI / 2);
    def.exh.forEach((x) => {
      add(new T.CylinderGeometry(0.06, 0.07, 0.2, 10).rotateX(Math.PI / 2).translate(x, 0.32, L / 2 + 0.08), M.dark);
      const f = new T.Mesh(flameGeo, flameMat);
      f.position.set(x, 0.32, L / 2 + 0.16);
      f.visible = false;
      body.add(f);
      flames.push(f);
    });

    // Свечения: фонари, фары, выхлоп
    const glows = new T.InstancedMesh(new T.PlaneGeometry(1, 1), G.glowMat(), 9);
    glows.instanceColor = new T.InstancedBufferAttribute(new Float32Array(27), 3);
    glows.instanceMatrix.setUsage(T.DynamicDrawUsage);
    glows.frustumCulled = false;
    glows.renderOrder = 4;
    body.add(glows);
    const gl = [];
    tailPts.forEach((p) => gl.push({ x: p[0], y: p[1], z: L / 2 + 0.2, s: 0.62, c: [0.85, 0.05, 0.1], k: 'tail' }));
    [-1, 1].forEach((s) => gl.push({ x: s * W * 0.31, y: hy + 0.08, z: zOf(hu) - 0.15, s: 1.4, c: [0.95, 0.97, 1], k: 'head' }));
    def.exh.slice(0, 4).forEach((x) => gl.push({ x, y: 0.32, z: L / 2 + 0.35, s: 0, c: [1, 0.5, 0.15], k: 'exh' }));
    while (gl.length < 9) gl.push({ x: 0, y: 0, z: 0, s: 0, c: [0, 0, 0], k: 'none' });

    // Подсветка днища, тень, свет фар на асфальте, отблеск фонарей
    const under = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), G.flatMat({ mode: 0, color: 0x30e6ff, gain: 1.1 }));
    under.scale.set(W * 2.3, 1, L * 1.45); under.position.y = 0.035; under.renderOrder = 1; under.frustumCulled = false;
    root.add(under);
    const shadow = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), G.shadowMat());
    shadow.scale.set(W * 1.18, 1, L * 1.08); shadow.position.y = 0.02; shadow.frustumCulled = false;
    root.add(shadow);
    const beam = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), G.flatMat({ mode: 0, color: 0xfff2dc, gain: 0.55 }));
    beam.scale.set(7.5, 1, 18); beam.position.set(0, 0.03, -L / 2 - 8.5); beam.renderOrder = 1; beam.frustumCulled = false;
    root.add(beam);
    const refl = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), G.flatMat({ mode: 1, color: 0xff1030, gain: 0.45 }));
    refl.scale.set(W * 0.9, 1, 4.5); refl.position.set(0, 0.03, L / 2 + 2.4); refl.renderOrder = 1; refl.frustumCulled = false;
    root.add(refl);

    root.traverse((o) => (o.frustumCulled = false));
    const car = { def, root, body, wheels, flames, flameMat, glows, gl, under, shadow, beam, refl, M };
    G.setCarGlows(car, 0, 0, 0);
    return car;
  };

  // brake 0..1, nitro 0..1, exh (вспышка выхлопа) 0..1
  G.setCarGlows = function (car, brake, nitro, exh, head = 1) {
    const m = car.glows;
    car.gl.forEach((g, i) => {
      let s = g.s, k = 1;
      if (g.k === 'head') { k = head; s = g.s * (0.55 + 0.45 * head); }
      if (g.k === 'tail') { k = 0.75 + brake * 0.9; s = g.s * (1 + brake * 0.6); }
      if (g.k === 'exh') { s = Math.max(exh * 1.6, nitro * 1.1); k = 1; }
      G.setInst(m, i, g.x, g.y, g.z, s, s, 1, 0);
      const c = g.k === 'exh' && nitro > exh ? [0.4, 0.6, 1] : g.c;
      G.setCol(m, i, c[0] * k, c[1] * k, c[2] * k);
    });
    m.instanceMatrix.needsUpdate = true;
    m.instanceColor.needsUpdate = true;
    car.M.tail.color.setRGB(1, 0.06 + brake * 0.2, 0.15 + brake * 0.1);
  };

  // ---------- Трафик ----------
  const GLASS = [0.03, 0.035, 0.05], TRIM = [0.06, 0.06, 0.07], TIRE = [0.035, 0.035, 0.04], RIM = [0.35, 0.35, 0.38];
  const TAIL = [1, 0.08, 0.12], HEAD = [1, 0.95, 0.82], AMBER = [1, 0.55, 0.1];
  G.TRAFFIC_PAINTS = ['#e8e8ea', '#b8bcc4', '#1c1d22', '#2a3a5a', '#6a1a1e', '#50555c', '#c9b79a', '#24402e', '#8a8f99', '#3a2a4a', '#5a6a80', '#7a2a2a'];

  function wheelsOf(parts, L, W, us, r, wx) {
    us.forEach((u) => [-1, 1].forEach((s) => {
      parts.push({ g: new T.CylinderGeometry(r, r, 0.26, 12).rotateZ(Math.PI / 2).translate(s * wx, r, L / 2 - u), c: TIRE });
      parts.push({ g: new T.CylinderGeometry(r * 0.55, r * 0.55, 0.27, 8).rotateZ(Math.PI / 2).translate(s * wx, r, L / 2 - u), c: RIM });
    }));
  }

  const TSPEC = {
    sedan: { L: 4.7, W: 1.84, H: 1.5, tail: [[-0.62, 0.8], [0.62, 0.8]], head: [[-0.6, 0.7], [0.6, 0.7]] },
    hatch: { L: 4.1, W: 1.78, H: 1.52, tail: [[-0.6, 0.88], [0.6, 0.88]], head: [[-0.58, 0.72], [0.58, 0.72]] },
    suv: { L: 4.8, W: 1.95, H: 1.85, tail: [[-0.7, 1.0], [0.7, 1.0]], head: [[-0.66, 0.88], [0.66, 0.88]] },
    van: { L: 5.2, W: 1.95, H: 2.35, tail: [[-0.86, 1.0], [0.86, 1.0]], head: [[-0.66, 0.82], [0.66, 0.82]] },
    pickup: { L: 5.3, W: 1.95, H: 1.8, tail: [[-0.86, 0.86], [0.86, 0.86]], head: [[-0.66, 0.82], [0.66, 0.82]] },
    truck: { L: 7.8, W: 2.45, H: 3.5, tail: [[-1.02, 0.78], [1.02, 0.78]], head: [[-0.85, 0.92], [0.85, 0.92]], big: true },
    bus: { L: 11.5, W: 2.5, H: 3.2, tail: [[-1.07, 0.95], [1.07, 0.95]], head: [[-0.92, 0.82], [0.92, 0.82]], big: true },
    ramp: { L: 10, W: 3.0, H: 3.1, tail: [[-1.25, 0.6], [1.25, 0.6]], head: [[-0.95, 0.92], [0.95, 0.92]], big: true },
  };
  TSPEC.taxi = TSPEC.sedan; TSPEC.police = TSPEC.sedan;
  G.TSPEC = TSPEC;

  G.buildTraffic = function (type, paintHex) {
    const sp = TSPEC[type];
    const L = sp.L, W = sp.W;
    const P = G.col(paintHex);
    const paint = [P.r, P.g, P.b];
    const parts = [], lights = [];
    const pg = (pts, w, o) => G.profileGeo(pts, w, Object.assign({ seg: 2, bevel: 0.06, L }, o || {}));
    const zOf = (u) => L / 2 - u;
    const sedanLike = (bodyCol) => {
      parts.push({ g: pg([[0, 0.34], [0, 0.84], [0.15, 0.92], [1.1, 0.95], [3.35, 0.95], [4.4, 0.8], [4.7, 0.62], [4.7, 0.34], [4.5, 0.22], [0.2, 0.22]], W, { taperTop: 0.1, y0: 0.5, y1: 1.0, taperNose: 0.05 }), c: bodyCol });
      parts.push({ g: pg([[0.95, 0.88], [1.45, 1.42], [3.0, 1.44], [3.6, 0.9]], W * 0.86, { taperTop: 0.18, y0: 0.9, y1: 1.45, bevel: 0.05 }), c: GLASS });
      parts.push({ g: G.box(W * 0.64, 0.06, 1.3, 0, 1.47, zOf(2.22)), c: bodyCol });
      wheelsOf(parts, L, W, [0.95, 3.7], 0.33, W / 2 - 0.15);
    };
    switch (type) {
      case 'sedan': sedanLike(paint); break;
      case 'taxi': {
        sedanLike([0.95, 0.75, 0.05]);
        parts.push({ g: G.box(W + 0.02, 0.07, 3.2, 0, 0.62, 0), c: [0.05, 0.05, 0.05] });
        lights.push({ g: G.box(0.72, 0.22, 0.3, 0, 1.62, zOf(2.2)), c: [1, 0.85, 0.4] });
        break;
      }
      case 'police': {
        sedanLike([0.06, 0.07, 0.09]);
        parts.push({ g: G.box(W + 0.03, 0.34, 2.1, 0, 0.62, zOf(2.3)), c: [0.92, 0.92, 0.94] });
        parts.push({ g: G.box(1.3, 0.08, 0.36, 0, 1.52, zOf(2.3)), c: TRIM });
        lights.push({ g: G.box(0.55, 0.12, 0.3, -0.32, 1.6, zOf(2.3)), c: [1, 0.1, 0.15] });
        lights.push({ g: G.box(0.55, 0.12, 0.3, 0.32, 1.6, zOf(2.3)), c: [0.15, 0.35, 1] });
        break;
      }
      case 'hatch': {
        parts.push({ g: pg([[0, 0.34], [0, 0.9], [2.9, 0.95], [3.85, 0.78], [4.1, 0.56], [4.1, 0.34], [3.9, 0.22], [0.2, 0.22]], W, { taperTop: 0.1, y0: 0.5, y1: 1.0 }), c: paint });
        parts.push({ g: pg([[0.05, 0.86], [0.3, 1.46], [2.25, 1.48], [3.0, 0.92]], W * 0.86, { taperTop: 0.16, y0: 0.9, y1: 1.5, bevel: 0.05 }), c: GLASS });
        parts.push({ g: G.box(W * 0.66, 0.06, 1.6, 0, 1.51, zOf(1.25)), c: paint });
        wheelsOf(parts, L, W, [0.8, 3.35], 0.31, W / 2 - 0.15);
        break;
      }
      case 'suv': {
        parts.push({ g: pg([[0, 0.44], [0, 1.05], [3.8, 1.08], [4.6, 0.96], [4.8, 0.74], [4.8, 0.44], [4.6, 0.3], [0.2, 0.3]], W, { taperTop: 0.06, y0: 0.7, y1: 1.1 }), c: paint });
        parts.push({ g: pg([[0.1, 1.0], [0.22, 1.74], [3.0, 1.77], [3.72, 1.04]], W * 0.88, { taperTop: 0.12, y0: 1.1, y1: 1.8, bevel: 0.05 }), c: GLASS });
        parts.push({ g: G.box(W * 0.72, 0.07, 2.6, 0, 1.8, zOf(1.6)), c: paint });
        parts.push({ g: G.box(0.06, 0.06, 2.4, -0.62, 1.86, zOf(1.6)), c: TRIM });
        parts.push({ g: G.box(0.06, 0.06, 2.4, 0.62, 1.86, zOf(1.6)), c: TRIM });
        parts.push({ g: G.box(W * 0.9, 0.22, 0.1, 0, 0.5, -L / 2 - 0.02), c: TRIM });
        wheelsOf(parts, L, W, [0.95, 3.85], 0.4, W / 2 - 0.15);
        break;
      }
      case 'van': {
        parts.push({ g: pg([[0, 0.36], [0, 2.25], [4.2, 2.3], [4.95, 1.28], [5.2, 1.0], [5.2, 0.36], [5.0, 0.26], [0.2, 0.26]], W, { taperTop: 0.05, y0: 1.5, y1: 2.3, bevel: 0.07 }), c: paint });
        parts.push({ g: G.slab(4.24, 2.2, 4.94, 1.33, W * 0.9, 0.2, L), c: GLASS });
        parts.push({ g: G.box(W + 0.05, 0.45, 2.8, 0, 1.82, zOf(2.2)), c: GLASS });
        parts.push({ g: G.box(W + 0.05, 0.5, 0.65, 0, 1.75, zOf(3.95)), c: GLASS });
        wheelsOf(parts, L, W, [0.95, 4.2], 0.36, W / 2 - 0.15);
        break;
      }
      case 'pickup': {
        parts.push({ g: pg([[0, 0.42], [0, 1.02], [3.4, 1.04], [4.7, 0.98], [5.3, 0.76], [5.3, 0.42], [5.1, 0.3], [0.2, 0.3]], W, { taperTop: 0.05, y0: 0.7, y1: 1.05 }), c: paint });
        parts.push({ g: pg([[2.05, 0.98], [2.2, 1.72], [3.5, 1.74], [4.15, 1.0]], W * 0.9, { taperTop: 0.12, y0: 1.1, y1: 1.75, bevel: 0.05 }), c: GLASS });
        parts.push({ g: G.box(W * 0.84, 0.06, 1.85, 0, 1.06, zOf(1.0)), c: [0.04, 0.04, 0.05] });
        parts.push({ g: G.box(W * 0.6, 0.06, 0.9, 0, 1.78, zOf(2.85)), c: paint });
        wheelsOf(parts, L, W, [0.95, 4.25], 0.4, W / 2 - 0.15);
        break;
      }
      case 'truck': {
        parts.push({ g: pg([[5.75, 0.5], [5.75, 2.95], [6.9, 3.0], [7.7, 1.9], [7.8, 1.7], [7.8, 0.5], [7.6, 0.4], [5.9, 0.4]], 2.32, { bevel: 0.07 }), c: paint });
        parts.push({ g: G.box(2.45, 2.95, 5.6, 0, 0.6 + 1.475, zOf(2.85)), c: [0.82, 0.82, 0.86] });
        parts.push({ g: G.box(2.47, 0.4, 5.0, 0, 2.3, zOf(2.85)), c: paint });
        parts.push({ g: G.box(2.2, 0.35, 7.6, 0, 0.55, 0), c: TRIM });
        parts.push({ g: G.slab(6.93, 2.92, 7.72, 1.95, 2.1, 0.22, L), c: GLASS });
        parts.push({ g: G.box(2.36, 0.6, 0.6, 0, 2.3, zOf(6.4)), c: GLASS });
        wheelsOf(parts, L, W, [1.0, 2.15, 6.9], 0.48, 1.05);
        lights.push({ g: G.box(0.12, 0.08, 0.06, -1.15, 3.5, L / 2 + 0.01), c: AMBER });
        lights.push({ g: G.box(0.12, 0.08, 0.06, 1.15, 3.5, L / 2 + 0.01), c: AMBER });
        break;
      }
      case 'bus': {
        parts.push({ g: pg([[0, 0.35], [0, 3.05], [0.1, 3.15], [11.25, 3.15], [11.5, 2.9], [11.5, 0.35], [11.3, 0.28], [0.2, 0.28]], W, { bevel: 0.08 }), c: paint });
        lights.push({ g: G.box(W + 0.04, 0.9, 9.6, 0, 2.15, zOf(5.7)), c: [0.95, 0.8, 0.55] });
        for (let k = 0; k < 9; k++) parts.push({ g: G.box(W + 0.07, 0.95, 0.14, 0, 2.15, zOf(1.0 + k * 1.15)), c: TRIM });
        parts.push({ g: G.box(W * 0.92, 1.5, 0.08, 0, 2.05, -L / 2 - 0.05), c: GLASS });
        lights.push({ g: G.box(1.6, 0.24, 0.06, 0, 2.95, -L / 2 - 0.07), c: [1, 0.55, 0.1] });
        lights.push({ g: G.box(1.2, 0.2, 0.06, 0, 2.95, L / 2 + 0.07), c: [1, 0.55, 0.1] });
        wheelsOf(parts, L, W, [2.0, 9.3], 0.5, W / 2 - 0.15);
        break;
      }
      case 'ramp': {
        parts.push({ g: pg([[7.4, 0.55], [7.4, 3.0], [8.8, 3.05], [9.85, 2.0], [10, 1.8], [10, 0.55], [9.8, 0.45], [7.6, 0.45]], 2.6, { bevel: 0.07 }), c: paint });
        parts.push({ g: G.slab(8.85, 2.98, 9.86, 2.02, 2.3, 0.22, L), c: GLASS });
        parts.push({ g: G.box(3.0, 0.34, 4.1, 0, 1.17, zOf(5.35)), c: [0.22, 0.22, 0.25] });
        parts.push({ g: pg([[0, 0.08], [3.4, 1.34], [3.4, 1.0], [0.5, 0.08]], 2.9, { bevel: 0.03 }), c: [0.3, 0.3, 0.33] });
        parts.push({ g: G.box(2.4, 0.3, 9.6, 0, 0.55, 0), c: TRIM });
        [-1, 1].forEach((s) => parts.push({ g: G.box(0.1, 0.3, 4.1, s * 1.45, 1.48, zOf(5.35)), c: [0.9, 0.75, 0.1] }));
        const th = Math.atan(1.26 / 3.4);
        [0.2, 0.42, 0.64, 0.86].forEach((t) => {
          lights.push({ g: G.box(2.6, 0.03, 0.16).rotateX(th).translate(0, 0.08 + 1.26 * t + 0.05, zOf(3.4 * t)), c: [1, 0.85, 0.1] });
        });
        lights.push({ g: G.box(0.3, 0.14, 0.3, -0.8, 3.12, zOf(8.1)), c: AMBER });
        lights.push({ g: G.box(0.3, 0.14, 0.3, 0.8, 3.12, zOf(8.1)), c: AMBER });
        wheelsOf(parts, L, W, [1.4, 2.6, 4.4, 8.9], 0.45, 1.2);
        break;
      }
    }
    sp.tail.forEach(([x, y]) => lights.push({ g: G.box(type === 'van' || type === 'pickup' ? 0.14 : 0.42, type === 'van' || type === 'pickup' ? 0.4 : 0.12, 0.05, x, y, L / 2 + 0.09), c: TAIL }));
    sp.head.forEach(([x, y]) => lights.push({ g: G.box(0.38, 0.1, 0.05, x, y, -L / 2 - 0.08), c: HEAD }));

    const root = new T.Group();
    const bodyMesh = new T.Mesh(G.mergeColored(parts), G.trafficMat);
    const lightMesh = new T.Mesh(G.mergeColored(lights), G.trafficLightMat);
    bodyMesh.frustumCulled = false; lightMesh.frustumCulled = false;
    root.add(bodyMesh, lightMesh);
    return { root, spec: sp };
  };

  G.initTrafficMats = function (env) {
    G.trafficMat = G.bend(new T.MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: 0x3a3a44, envMap: env.cube, reflectivity: 0.3, combine: T.MixOperation }));
    G.trafficLightMat = G.bend(new T.MeshBasicMaterial({ vertexColors: true }));
  };
})();
