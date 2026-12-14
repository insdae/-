/* ПОЛНЫЙ ГАЗ — игра: физика, очки, трюки, камера, интерфейс */
'use strict';
(function () {
  const T = THREE, G = window.G;
  const $ = (id) => document.getElementById(id);
  const TAU = Math.PI * 2;

  // ---------- Хранилище ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem('pg_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('pg_' + k, JSON.stringify(v)); } catch (e) { /* нет хранилища */ } },
  };
  const S = Object.assign({ quality: 'auto', sound: true, music: true, autogas: false, cam: 0, sens: 1 }, store.get('settings', {}));
  const M = G.Meta;
  const paints = store.get('paints', {});
  const neons = store.get('neons', {});
  const saveSettings = () => store.set('settings', S);

  // ---------- Рендер ----------
  const canvas = $('c');
  let renderer;
  for (const opt of [{ antialias: !G.isTouch, powerPreference: 'high-performance' }, { antialias: false, powerPreference: 'default', failIfMajorPerformanceCaveat: false }]) {
    try { renderer = new T.WebGLRenderer(Object.assign({ canvas, stencil: false }, opt)); break; } catch (e) { renderer = null; }
  }
  if (!renderer) {
    $('load').innerHTML = '<div style="max-width:520px;padding:24px;text-align:center">Не получилось запустить 3D-графику.<br><small style="font:500 16px Exo 2,sans-serif;color:#c9b8ff">Открой игру в свежем Chrome или Safari, включи аппаратное ускорение в настройках браузера и обнови страницу.</small></div>';
    return;
  }
  renderer.setClearColor(0x000000, 1);
  const scene = new T.Scene();
  scene.fog = new T.Fog(0x2a1745, G.U.fogNear.value, G.U.fogFar.value);
  scene.fog.color = G.U.fogColor.value;
  const camera = new T.PerspectiveCamera(60, 1, 0.3, 2600);
  const hemi = new T.HemisphereLight(0x7a5aa8, 0x140a1c, 0.95);
  scene.add(hemi);
  const moon = new T.DirectionalLight(0x9ab4ff, 0.6);
  moon.position.set(-30, 60, -40);
  scene.add(moon);
  const rimL = new T.DirectionalLight(0xff4fa0, 0.4);
  rimL.position.set(40, 10, 20);
  scene.add(rimL);

  const env = G.makeEnv(renderer);
  G.initTrafficMats(env);
  const world = new G.World(scene);
  world.hemi = hemi;
  const traffic = new G.Traffic(scene);
  const sparks = new G.Particles(scene, 900, true);
  const smoke = new G.Particles(scene, 300, false);
  const lines = new G.SpeedLines(scene);
  traffic.honk = (c) => { if (state === 'play') audio.horn(G.clamp((c.x - P.x) / 8, -1, 1)); };
  const post = new G.Post(renderer);
  const audio = new G.Audio();
  audio.sfxOn = S.sound;
  audio.musicOn = S.music;

  const cars = G.CARS.map((def) => {
    const c = G.buildPlayerCar(def, env.std);
    c.root.visible = false;
    c.body.rotation.order = 'YXZ';
    c.wheels.forEach((w) => (w.rotation.order = 'YXZ'));
    scene.add(c.root);
    return c;
  });
  let carIdx = G.clamp(store.get('car', 0) | 0, 0, G.CARS.length - 1);
  let car = null, CAR = null;

  // ---------- Качество ----------
  const QP = {
    low: { pr: 0.85, post: false, msaa: 0 },
    medium: { pr: 1.35, post: true, msaa: 0 },
    high: { pr: 2, post: true, msaa: 4 },
  };
  let qName = S.quality === 'auto' ? (G.isTouch ? 'medium' : 'high') : S.quality;
  let Q = QP[qName];

  // ---------- Состояние ----------
  let state = 'menu';
  const P = {};
  let stats = {};
  let timeScale = 1;
  let nmHist = [], lastNM = null;
  let cdT = 0, cdShown = 0;
  let camZoff = 7, camPull = 0, fovCur = 62, orbitA = 0.6, orbitV = 0, camBlend = 1;
  const camPos = new T.Vector3(), camLook = new T.Vector3();
  let gearTops = [];
  let prevGas = 0;
  let seed = (Math.random() * 1e9) | 0;

  function resetPlayer() {
    Object.assign(P, {
      x: G.laneX(3), y: 0, z: 0, v: 0, vy: 0, lat: 0, steer: 0, acc: 0,
      air: false, airT: 0, airRoll: 0, airRollV: 0, airPts: 0, rampC: null,
      spin: 0, spinA: 0, hp: 100, nitro: 0.5, nitroOn: false, invul: 0,
      score: 0, combo: 1, comboT: 0, dist: 0, nextKm: 1000, oncT: 0, oncPts: 0,
      gear: 1, rpm: 0.1, dead: false, deadT: 0, scrapeT: 0, slowT: 0, shake: 0, flash: 0, hurt: 0,
      exhFlash: 0, top: 0, speedMs: 200, rampSeen: null,
    });
    stats = { near: 0, tight: 0, over: 0, oncT: 0, jumps: 0, rolls: 0, jumpOver: 0, threads: 0, slaloms: 0, maxCombo: 1, crashes: 0, hits: 0 };
    nmHist = []; lastNM = null;
    timeScale = 1;
  }

  // характеристики с учётом улучшений
  function carSpec(def) {
    const u = M.ups(def.id);
    return {
      vmax: def.vmax * (1 + 0.025 * u[0]), t100: def.t100 / (1 + 0.06 * u[0]),
      hand: def.hand * (1 + 0.05 * u[2]), nitro: def.nitro * (1 + 0.12 * u[1]), arm: 1 - 0.09 * u[3],
    };
  }
  function derive(def) {
    const sp = carSpec(def);
    const vmax = sp.vmax / 3.6;
    gearTops = [];
    for (let i = 1; i <= 7; i++) gearTops.push(vmax * 1.03 * Math.pow(i / 7, 0.78));
    return { def, vmax, acc: (27.78 / sp.t100) * 1.12, hand: sp.hand, nitroCap: sp.nitro, arm: sp.arm, L: def.L, W: def.W, ev: def.snd.type === 'ev' };
  }

  // ---------- Выбор машины ----------
  let viewIdx = carIdx;
  // в гараже машины идут от дешёвой к дорогой
  const ORDER = G.CARS.map((d, i) => i).sort((a, b) => (G.PRICES[G.CARS[a].id] || 0) - (G.PRICES[G.CARS[b].id] || 0));
  const stepCar = (d) => showCar(ORDER[(ORDER.indexOf(viewIdx) + d + ORDER.length) % ORDER.length]);
  if (!M.owns(G.CARS[carIdx].id)) carIdx = 0;
  function showCar(i) {
    viewIdx = (i + G.CARS.length) % G.CARS.length;
    cars.forEach((c, k) => (c.root.visible = k === viewIdx));
    car = cars[viewIdx];
    CAR = derive(car.def);
    car.M.paint.color.set(paints[car.def.id] || car.def.color);
    setNeon(neons[car.def.id] != null ? neons[car.def.id] : 1);
    audio.setCar(car.def);
    if (page === 'garage') renderGarage();
  }
  function chooseCar(i) {
    carIdx = i;
    store.set('car', i);
    showCar(i);
  }
  function setNeon(i) {
    const c = G.NEONS[i];
    car.under.visible = !!c;
    if (c) car.under.material.uniforms.uColor.value.set(c);
  }

  // ---------- Экраны меню ----------
  let page = 'home';
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const coinHtml = (n) => `<i class="coin"></i>${fmt(n)}`;
  function showPage(name) {
    if (page === 'garage' && name !== 'garage' && viewIdx !== carIdx) showCar(carIdx);
    page = name;
    ['home', 'garage', 'career', 'tasks'].forEach((n) => $('pg' + n[0].toUpperCase() + n.slice(1)).classList.toggle('hide', n !== name));
    renderProfile();
    if (name === 'home') renderHome();
    if (name === 'garage') renderGarage();
    if (name === 'career') renderCareer();
    if (name === 'tasks') renderTasks();
  }
  function renderProfile() {
    const p = M.p;
    $('pLvl').textContent = p.lvl;
    $('pXp').style.width = Math.round((p.xp / M.xpNeed(p.lvl)) * 100) + '%';
    $('pMoney').textContent = fmt(p.money);
  }
  function nextStage() {
    for (let i = 0; i < G.STAGES.length; i++) if (!(M.p.stars[i] > 0)) return i;
    return G.STAGES.length - 1;
  }
  function renderHome() {
    const st = M.starsTotal(), all = G.STAGES.length * 3;
    const ns = nextStage();
    $('mCareer').textContent = `${st}/${all} ★ · этап ${ns + 1}: ${G.STAGES[ns].name}`;
    $('mEndless').textContent = 'трафик гуще с каждым км · рекорд ' + fmt(M.p.best.endless);
    $('mTime').textContent = 'чекпоинты добавляют секунды · рекорд ' + fmt(M.p.best.time);
    const n = M.readyCount();
    $('taskBadge').textContent = n;
    $('taskBadge').classList.toggle('hide', !n);
    $('curCar').textContent = G.CARS[carIdx].name;
  }
  function renderGarage() {
    const d = car.def, sp = carSpec(d), own = M.owns(d.id);
    $('cName').textContent = d.name;
    const price = G.PRICES[d.id] || 0;
    $('cCls').innerHTML = esc(d.cls + '  ·  ' + (ORDER.indexOf(viewIdx) + 1) + '/' + G.CARS.length) + (own ? '' : ` · <b style="color:var(--gold)">${coinHtml(price)}</b>`);
    const bar = (b, v) => { const fb = G.clamp(b, 0.06, 1), fv = G.clamp(v, 0.06, 1); return `<u style="width:${Math.round(fb * 100)}%"></u><u style="width:${Math.max(0, Math.round((fv - fb) * 100))}%"></u>`; };
    const rows = [
      ['Макс. скорость', Math.round(sp.vmax) + ' км/ч', bar((d.vmax - 270) / 150, (sp.vmax - 270) / 150)],
      ['Разгон 0–100', sp.t100.toFixed(1).replace('.', ',') + ' с', bar((3.6 - d.t100) / 1.8, (3.6 - sp.t100) / 1.8)],
      ['Управление', Math.round(sp.hand * 100), bar((d.hand - 0.7) / 0.85, (sp.hand - 0.7) / 0.85)],
      ['Нитро', Math.round(sp.nitro * 100), bar((d.nitro - 0.7) / 1.4, (sp.nitro - 0.7) / 1.4)],
    ];
    $('stats').innerHTML = rows.map((r) => `<div class="st"><span>${r[0]}</span><b>${r[1]}</b><i>${r[2]}</i></div>`).join('');
    const u = M.ups(d.id), money = M.p.money;
    $('ups').innerHTML = G.UPS.map((up, k) => {
      const lv = u[k], cost = G.upCost(d.id, lv);
      const pips = Array.from({ length: G.UP_MAX }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
      const btn = !cost ? '<button class="buy done" disabled>МАКС</button>'
        : `<button class="buy" data-up="${k}" ${own && money >= cost ? '' : 'disabled'}>${coinHtml(cost)}</button>`;
      return `<div class="up"><b>${up.name}</b><small>${up.hint}</small><div class="pips">${pips}</div>${btn}</div>`;
    }).join('');
    const cur = paints[d.id] || d.color;
    $('paints').innerHTML = G.PAINTS.map((c, i) => `<button class="swatch${c === cur ? ' on' : ''}" style="--c:${c}" data-p="${c}" aria-label="Цвет ${i + 1}"></button>`).join('');
    const ni = neons[d.id] != null ? neons[d.id] : 1;
    $('neons').innerHTML = G.NEONS.map((c, i) => `<button class="swatch${c ? '' : ' off'}${i === ni ? ' on' : ''}" style="--c:${c || '#333'}" data-n="${i}" aria-label="${c ? 'Неон ' + i : 'Без неона'}"></button>`).join('');
    const act = $('carAct');
    act.className = 'big';
    act.disabled = false;
    if (own && viewIdx === carIdx) { act.classList.add('ok'); act.textContent = '✓ НА НЕЙ И ПОЕДЕШЬ'; act.disabled = true; }
    else if (own) act.textContent = 'ВЫБРАТЬ';
    else {
      act.classList.add('gold');
      act.innerHTML = (money >= price ? 'КУПИТЬ ' : 'НУЖНО ') + coinHtml(price);
      act.disabled = money < price;
    }
  }
  function renderCareer() {
    $('cStars').textContent = M.starsTotal() + '/' + G.STAGES.length * 3 + ' ★';
    const ns = nextStage();
    $('stages').innerHTML = G.STAGES.map((st, i) => {
      const got = M.p.stars[i] || 0, lock = !M.unlocked(i);
      const stars = [0, 1, 2].map((k) => `<span class="${k < got ? 'on' : ''}">★</span>`).join('');
      return `<button class="stg${lock ? ' lock' : ''}${i === ns && !got ? ' next' : ''}" data-st="${i}"><em>ЭТАП ${i + 1}${lock ? ' · закрыт' : ''}</em><b>${esc(st.name)}</b><small>${esc(G.goalText(st.goal))}</small><span class="stars">${stars}</span></button>`;
    }).join('');
  }
  function renderTasks() {
    const daily = M.daily();
    $('daily').innerHTML = daily.map((t, i) => {
      const prog = t.id === 'dist' ? String(t.prog).replace('.', ',') : fmt(t.prog);
      const btn = t.claimed ? '<button class="buy done" disabled>ПОЛУЧЕНО</button>'
        : t.done ? `<button class="buy" data-d="${i}">ЗАБРАТЬ</button>` : `<button class="buy" disabled>${coinHtml(t.r)}</button>`;
      return `<div class="task${t.claimed ? ' got' : ''}"><b>${esc(t.txt)}</b><small>${prog} / ${fmt(t.n)} · награда ${fmt(t.r)}</small><div class="bar"><i style="width:${Math.round(Math.min(1, t.prog / t.n) * 100)}%"></i></div>${btn}</div>`;
    }).join('');
    $('achs').innerHTML = M.achList().map((a) => {
      const btn = a.claimed ? '<button class="buy done" disabled>ПОЛУЧЕНО</button>'
        : a.done ? `<button class="buy" data-a="${a.id}">ЗАБРАТЬ</button>` : `<button class="buy" disabled>${coinHtml(a.r)}</button>`;
      return `<div class="task${a.claimed ? ' got' : ''}"><b>${esc(a.name)}</b><small>${esc(a.txt)}</small>${btn}</div>`;
    }).join('');
  }
  function openBrief(i) {
    const st = G.STAGES[i];
    briefIdx = i;
    $('bZone').textContent = 'ЭТАП ' + (i + 1) + ' · ' + G.ZONE_RU[st.zone].toUpperCase();
    $('bName').textContent = st.name;
    $('bGoal').textContent = G.goalText(st.goal);
    $('bStars').innerHTML = `<span>★ — выполни цель</span><b>${fmt(st.reward)}</b><span>★★ — набери очков</span><b>${fmt(st.stars[0])}</b><span>★★★ — набери очков</span><b>${fmt(st.stars[1])}</b>`;
    const got = M.p.stars[i] || 0;
    $('bInfo').textContent = 'Дистанция ' + (st.dist / 1000).toFixed(1).replace('.', ',') + ' км' + (st.ramps ? ' · много трамплинов' : '') + (st.dens > 1 ? ' · плотный трафик' : '') + (got ? ' · твой результат: ' + '★'.repeat(got) : '');
    showOnly('brief');
  }
  let briefIdx = 0;
  function openBonus() {
    const b = M.bonusState();
    if (!b) return false;
    $('days').innerHTML = b.all.map((v, i) => `<div class="${i < b.streak ? 'past' : i === b.streak ? 'now' : ''}">ДЕНЬ ${i + 1}<b>${fmt(v)}</b></div>`).join('');
    showOnly('bonus');
    return true;
  }

  // ---------- Ввод ----------
  const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', Space: 'nitro', ShiftLeft: 'nitro', ShiftRight: 'nitro', KeyN: 'nitro' };
  const kb = { left: 0, right: 0, gas: 0, brake: 0, nitro: 0 };
  const tch = { left: 0, right: 0, gas: 0, brake: 0, nitro: 0 };
  const inp = { left: 0, right: 0, gas: 0, brake: 0, nitro: 0 };
  addEventListener('keydown', (e) => {
    audio.init();
    const k = KEYS[e.code];
    if (k) { kb[k] = 1; if (state !== 'menu' || k !== 'nitro') e.preventDefault(); }
    if (e.repeat) return;
    if (e.code === 'KeyC') cycleCam();
    if (e.code === 'KeyP' || e.code === 'Escape') { if (state === 'play' || state === 'countdown') pause(); else if (state === 'pause') resume(); }
    if (e.code === 'KeyM') { S.music = !S.music; audio.setMusic(S.music); saveSettings(); }
    if (e.code === 'Enter' && state === 'menu' && !anyModal() && page === 'home') startRun('endless');
    if (state === 'menu' && !anyModal() && page === 'garage') { if (e.code === 'ArrowLeft') stepCar(-1); if (e.code === 'ArrowRight') stepCar(1); }
    if (e.code === 'Escape' && state === 'menu' && !anyModal() && page !== 'home') showPage('home');
  });
  addEventListener('keyup', (e) => { const k = KEYS[e.code]; if (k) kb[k] = 0; });
  addEventListener('blur', () => { for (const k in kb) kb[k] = 0; for (const k in tch) tch[k] = 0; });

  const touchEl = $('touch');
  const tbtns = [...touchEl.querySelectorAll('.tb')];
  const ptrs = new Map();
  let rects = [];
  const cacheRects = () => { rects = tbtns.map((b) => ({ k: b.dataset.k, r: b.getBoundingClientRect(), el: b })); };
  const hitKey = (x, y) => {
    let bestK = null, bd = 1e9;
    for (const o of rects) {
      const r = o.r, pad = 18;
      if (x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad) {
        const d = Math.hypot(x - (r.left + r.right) / 2, y - (r.top + r.bottom) / 2);
        if (d < bd) { bd = d; bestK = o.k; }
      }
    }
    return bestK;
  };
  const syncTouch = () => {
    for (const k in tch) tch[k] = 0;
    for (const k of ptrs.values()) if (k) tch[k] = 1;
    for (const o of rects) o.el.classList.toggle('on', !!tch[o.k]);
  };
  touchEl.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.init();
    if (!rects.length) cacheRects();
    ptrs.set(e.pointerId, hitKey(e.clientX, e.clientY));
    try { touchEl.setPointerCapture(e.pointerId); } catch (err) { /* нет захвата */ }
    syncTouch();
  });
  touchEl.addEventListener('pointermove', (e) => { if (ptrs.has(e.pointerId)) { ptrs.set(e.pointerId, hitKey(e.clientX, e.clientY)); syncTouch(); } });
  const ptrEnd = (e) => { ptrs.delete(e.pointerId); syncTouch(); };
  touchEl.addEventListener('pointerup', ptrEnd);
  touchEl.addEventListener('pointercancel', ptrEnd);
  touchEl.addEventListener('contextmenu', (e) => e.preventDefault());

  function readInput() {
    for (const k in inp) inp[k] = Math.max(kb[k], tch[k]);
  }

  // вращение машины в гараже пальцем / мышью
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => { if (state === 'menu' || state === 'over') { drag = { x: e.clientX }; audio.init(); } });
  addEventListener('pointermove', (e) => { if (drag) { const dx = e.clientX - drag.x; drag.x = e.clientX; orbitA -= dx * 0.008; orbitV = -dx * 0.4; } });
  addEventListener('pointerup', () => (drag = null));

  // ---------- Интерфейс ----------
  const fmt = (n) => Math.floor(n).toLocaleString('ru-RU');
  const hud = {
    score: $('score'), best: $('bestL'), combo: $('combo'), comboBox: $('comboBox'), comboBar: $('comboBar').firstElementChild,
    hp: $('hpBar'), dist: $('dist'), pops: $('pops'), zone: $('zone'),
    onc: $('chOnc'), air: $('chAir'), nos: $('chNos'), ramp: $('chRamp'),
  };
  const fxEl = $('fx');
  let lastTxt = {};
  const setText = (el, key, txt) => { if (lastTxt[key] !== txt) { lastTxt[key] = txt; el.textContent = txt; } };
  const setShow = (el, on) => { if (el._on !== on) { el._on = on; el.classList.toggle('hide', !on); } };

  function popup(label, pts, cls, sub) {
    const el = document.createElement('div');
    el.className = 'pop ' + (cls || '');
    const b = document.createElement('b');
    b.textContent = label;
    el.appendChild(b);
    if (pts || sub) {
      const s = document.createElement('span');
      s.textContent = sub || '+' + fmt(pts);
      el.appendChild(s);
    }
    hud.pops.prepend(el);
    while (hud.pops.children.length > 4) hud.pops.lastChild.remove();
    setTimeout(() => el.remove(), 1650);
  }

  function zoneBanner(name, small) {
    const z = hud.zone;
    z.innerHTML = '';
    const s = document.createElement('small'); s.textContent = small || 'ЗОНА';
    z.appendChild(s);
    z.appendChild(document.createTextNode(name));
    z.classList.remove('show'); void z.offsetWidth; z.classList.add('show');
  }
  world.onZone = (z, name) => { if (state === 'play') zoneBanner(name); };

  let toastT = null;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('show'), 2400);
  }
  const vibrate = (p) => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* нет вибрации */ } };

  // ---------- Спидометр ----------
  const spd = $('speedo'), sx = spd.getContext('2d');
  function drawSpeedo() {
    const S2 = spd.width, c = sx;
    c.clearRect(0, 0, S2, S2);
    const cx = S2 / 2, cy = S2 / 2, R = S2 * 0.4;
    const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25, maxK = 400;
    const kmh = P.v * 3.6;
    c.fillStyle = 'rgba(8,4,20,0.55)';
    c.beginPath(); c.arc(cx, cy, S2 * 0.48, 0, TAU); c.fill();
    c.lineCap = 'round';
    c.lineWidth = S2 * 0.05; c.strokeStyle = 'rgba(255,255,255,0.12)';
    c.beginPath(); c.arc(cx, cy, R, a0, a1); c.stroke();
    c.lineWidth = S2 * 0.008; c.strokeStyle = 'rgba(255,255,255,0.55)';
    for (let k = 0; k <= maxK; k += 20) {
      const a = a0 + (a1 - a0) * (k / maxK), big = k % 100 === 0;
      const r1 = R - S2 * (big ? 0.085 : 0.06), r2 = R - S2 * 0.04;
      c.beginPath(); c.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); c.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2); c.stroke();
    }
    const f = Math.min(1, kmh / maxK);
    if (f > 0.002) {
      const gr = c.createLinearGradient(0, S2, S2, 0);
      gr.addColorStop(0, '#2de2ff'); gr.addColorStop(0.6, '#b45cff'); gr.addColorStop(1, '#ff2e88');
      c.strokeStyle = gr; c.lineWidth = S2 * 0.05; c.shadowColor = '#ff2e88'; c.shadowBlur = S2 * 0.05;
      c.beginPath(); c.arc(cx, cy, R, a0, a0 + (a1 - a0) * f); c.stroke();
      c.shadowBlur = 0;
    }
    c.lineWidth = S2 * 0.025;
    c.strokeStyle = 'rgba(255,255,255,0.1)';
    c.beginPath(); c.arc(cx, cy, R * 0.8, a0, a1); c.stroke();
    if (P.nitro > 0.003) {
      c.strokeStyle = P.nitroOn ? '#9ff4ff' : '#3a9cff';
      if (P.nitroOn) { c.shadowColor = '#2de2ff'; c.shadowBlur = S2 * 0.05; }
      c.beginPath(); c.arc(cx, cy, R * 0.8, a0, a0 + (a1 - a0) * P.nitro); c.stroke();
      c.shadowBlur = 0;
    }
    // огни переключения передач
    const leds = 8;
    for (let i = 0; i < leds; i++) {
      const on = P.rpm > 0.45 + (i / leds) * 0.52;
      const col = i < 4 ? '#3dff9a' : i < 6 ? '#ffd23f' : '#ff3050';
      c.fillStyle = on ? col : 'rgba(255,255,255,0.12)';
      c.beginPath(); c.arc(cx - S2 * 0.175 + i * S2 * 0.05, cy - S2 * 0.2, S2 * 0.016, 0, TAU); c.fill();
    }
    c.fillStyle = '#fff';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `italic ${Math.round(S2 * 0.25)}px "Russo One", sans-serif`;
    c.fillText(String(Math.round(kmh)), cx, cy + S2 * 0.03);
    c.font = `700 ${Math.round(S2 * 0.07)}px "Exo 2", sans-serif`;
    c.fillStyle = '#c9b8ff';
    c.fillText('КМ/Ч', cx, cy + S2 * 0.17);
    c.fillStyle = 'rgba(255,255,255,0.12)';
    c.fillRect(cx - S2 * 0.06, cy + S2 * 0.24, S2 * 0.12, S2 * 0.12);
    c.fillStyle = P.rpm > 0.93 && !CAR.ev ? '#ff3050' : '#fff';
    c.font = `italic ${Math.round(S2 * 0.09)}px "Russo One", sans-serif`;
    c.fillText(CAR.ev ? 'D' : String(P.gear), cx, cy + S2 * 0.305);
  }

  // ---------- Игровые события ----------
  function addPts(base, label, cls) {
    const pts = Math.round(base * P.combo);
    P.score += pts;
    if (label) popup(label, pts, cls);
    return pts;
  }
  function comboUp(n = 1) {
    const before = P.combo;
    P.combo = Math.min(10, P.combo + n);
    P.comboT = 5;
    stats.maxCombo = Math.max(stats.maxCombo, P.combo);
    if (P.combo !== before) { hud.combo.classList.remove('bump'); void hud.combo.offsetWidth; hud.combo.classList.add('bump'); }
  }
  function comboLose() { P.combo = 1; P.comboT = 0; }

  function onPass(c, dx) {
    if (state !== 'play' || P.dead) return;
    if (c.dir > 0 && !c.wreck) { stats.over++; P.score += 10 * P.combo; P.nitro = Math.min(1, P.nitro + 0.006); }
    if (P.air) {
      if (P.y > c.H - 0.4) { stats.jumpOver++; comboUp(); addPts(400, 'НАД МАШИНОЙ!', 'air'); audio.ding(P.combo); }
      return;
    }
    const gap = Math.abs(dx) - (c.W + CAR.W) / 2;
    if (gap > 1.2 || P.v < 15 || c.wreck) return;
    const tight = gap < 0.45;
    let base = tight ? 250 : 100;
    let label = tight ? 'ВПРИТЫК!' : 'БЛИЗКО!';
    if (c.dir < 0) { base *= 2; label += ' ×2'; }
    if (c.spec.big) base = Math.round(base * 1.25);
    comboUp();
    addPts(base, label, tight ? 'hot' : '');
    stats.near++;
    if (tight) stats.tight++;
    P.nitro = Math.min(1, P.nitro + (tight ? 0.09 : 0.055) / Math.sqrt(CAR.nitroCap));
    const side = Math.sign(dx) || 1;
    audio.whoosh(side, tight);
    audio.ding(P.combo);
    P.shake = Math.max(P.shake, tight ? 0.22 : 0.12);
    vibrate(tight ? 25 : 12);
    const now = G.U.uTime.value;
    if (lastNM && now - lastNM.t < 0.5 && lastNM.side === -side) { stats.threads++; comboUp(); addPts(600, 'СКВОЗЬ ЩЕЛЬ!', 'mega'); audio.bonus(); }
    nmHist.push({ t: now, side });
    if (nmHist.length > 3) nmHist.shift();
    if (nmHist.length === 3 && now - nmHist[0].t < 3.2 && nmHist[0].side !== nmHist[1].side && nmHist[1].side !== nmHist[2].side) {
      stats.slaloms++; addPts(500, 'СЛАЛОМ!', 'mega'); audio.bonus(); nmHist = [];
    }
    lastNM = { t: now, side };
    if (Math.random() < 0.2) setTimeout(() => audio.horn(side * 0.7), 260);
  }

  function damage(d, label) {
    d = Math.max(1, Math.round(d * CAR.arm));
    stats.hits++;
    P.hp = Math.max(0, P.hp - d);
    P.hurt = 1;
    popup(label, null, 'bad', '−' + d + '%');
    if (P.hp <= 0 && !P.dead) die();
  }

  function die() {
    P.dead = true;
    state = 'dying';
    run.passed = false;
    run.title = 'МАШИНА РАЗБИТА';
    P.deadT = 2.4;
    P.nitroOn = false;
    setTimeout(() => popup('МАШИНА РАЗБИТА', null, 'bad'), 400);
    audio.duck(0.1);
  }

  function sparkBurst(x, y, z, n, dirX, spread = 1) {
    for (let i = 0; i < n; i++) {
      const hot = Math.random();
      sparks.emit(x, y, z, dirX * G.rnd(1, 7) * spread + G.rnd(-2, 2), G.rnd(1, 6), -P.v * G.rnd(0.55, 0.95) + G.rnd(-3, 3),
        G.rnd(0.25, 0.7), G.rnd(0.1, 0.24), 1, 0.45 + hot * 0.4, 0.12 + hot * 0.2, 14, 1.2);
    }
  }

  function crashFX(x, z, power) {
    sparkBurst(x, 0.6, z, 90 + power * 2, 0, 1.6);
    for (let i = 0; i < 40; i++) sparks.emit(x, 0.9, z, G.rnd(-5, 5), G.rnd(1, 5), -P.v * 0.5 + G.rnd(-4, 4), G.rnd(0.4, 0.9), G.rnd(0.05, 0.1), 0.7, 0.9, 1, 12, 1);
    for (let i = 0; i < 26; i++) smoke.emit(x + G.rnd(-1, 1), 0.6, z + G.rnd(-1, 1), G.rnd(-2, 2), G.rnd(0.5, 2.5), -P.v * 0.3 + G.rnd(-2, 2), G.rnd(1, 2.2), G.rnd(0.8, 1.6), 0.16, 0.15, 0.18, -0.4, 1.2, 2.2);
    P.flash = 1;
  }

  function collide(c, dx, dz) {
    const ox = (c.W + CAR.W) / 2 - Math.abs(dx), oz = (c.L + CAR.L) / 2 - Math.abs(dz);
    const relV = c.dir > 0 ? Math.abs(P.v - c.speed) : P.v + c.speed;
    const s = dx > 0 ? -1 : 1;
    const cx = P.x - s * CAR.W / 2;
    if (ox < 0.75 && ox < oz * 0.5) {
      P.x += s * (ox + 0.06);
      P.lat = s * 5;
      c.x -= s * 0.2;
      P.v *= 0.9;
      P.invul = 0.35;
      sparkBurst(cx, 0.55, P.z, 45, -s);
      audio.clang();
      P.shake = 0.6;
      vibrate(50);
      comboLose();
      damage(Math.round((c.dir > 0 ? 7 : 14) + relV * 0.12), 'ЗАДЕЛ!');
    } else {
      const dmg = Math.round(G.clamp((relV * 3.6) / 4.5, 14, 45));
      if (c.dir > 0) {
        if (dz < 0) { P.v = Math.min(P.v, c.speed * 0.8); c.speed = Math.min(c.speed + relV * 0.5, 45); }
        else P.v += relV * 0.3;
      } else P.v *= 0.1;
      P.spin = (Math.random() < 0.5 ? -1 : 1) * G.rnd(2.5, 4.5) * G.clamp(relV / 25, 0.4, 1.2);
      c.wreck = true; c.spin = (Math.random() < 0.5 ? -1 : 1) * G.rnd(1.5, 3.5); c.lat = -s * G.rnd(2, 5); c.blink = 0; c.changing = false;
      P.invul = 1.8; P.slowT = 0.5; P.shake = 1.3;
      crashFX(P.x - s * 0.8, P.z + (dz > 0 ? 1.5 : -1.5), relV);
      audio.crash(G.clamp(relV / 40, 0.3, 1));
      vibrate([90, 40, 140]);
      stats.crashes++;
      comboLose();
      damage(dmg, 'АВАРИЯ!');
    }
  }

  function launch(c, dx) {
    const vrel = P.v - c.speed;
    P.air = true; P.y = 0.45;
    P.vy = G.clamp(5 + vrel * 0.36, 9.5, 17);
    P.airT = 0; P.airRoll = 0; P.airPts = 0; P.rampC = c;
    P.airRollV = Math.abs(dx) > 0.7 ? Math.sign(dx) * (2.5 + Math.abs(dx) * 2) : 0;
    stats.jumps++;
    comboUp();
    popup('ТРАМПЛИН!', null, 'air');
    audio.nitroStart();
    P.shake = 0.45;
    sparkBurst(P.x, 0.2, P.z + CAR.L / 2, 30, 0);
  }

  function land() {
    const vyI = -P.vy;
    P.y = 0; P.air = false; P.vy = 0; P.rampC = null;
    const n = Math.round(P.airRoll / TAU);
    const r = P.airRoll - n * TAU;
    if (Math.abs(r) < 0.8) {
      P.airRoll = r;
      if (P.airT > 0.25) popup('ПОЛЁТ ' + P.airT.toFixed(1).replace('.', ',') + ' с', P.airPts, 'air');
      if (n !== 0) {
        const k = Math.abs(n);
        stats.rolls += k;
        comboUp(2);
        addPts(1500 * k, k > 1 ? 'БОЧКА ×' + k + '!' : 'БОЧКА!', 'mega');
        P.nitro = Math.min(1, P.nitro + 0.3);
        audio.bonus();
        vibrate([30, 30, 30]);
      }
      comboUp();
      addPts(400, 'ЧИСТОЕ ПРИЗЕМЛЕНИЕ', '');
      audio.land(vyI > 12);
      P.shake = 0.55;
      sparkBurst(P.x, 0.15, P.z + 1.4, 36, 0, 1.4);
    } else {
      P.airRoll = 0;
      P.spin = (Math.random() < 0.5 ? -1 : 1) * 3.2;
      P.v *= 0.45; P.invul = 1.5; P.slowT = 0.45; P.shake = 1.2;
      crashFX(P.x, P.z, 30);
      audio.crash(0.7);
      vibrate([90, 40, 140]);
      stats.crashes++;
      comboLose();
      damage(30, 'ЖЁСТКАЯ ПОСАДКА');
    }
  }

  // ---------- Физика игрока ----------
  function stepPlayer(h) {
    const ctrl = state === 'play' && !P.dead;
    const steerIn = ctrl ? inp.right - inp.left : 0;
    const gas = ctrl ? (S.autogas ? 1 : inp.gas) : 0;
    const brake = ctrl ? inp.brake : (P.dead || state === 'finish' ? 0.35 : 0);

    const wantN = ctrl && inp.nitro && P.nitro > 0.01 && P.v > 6;
    if (wantN && !P.nitroOn) { P.nitroOn = true; audio.nitroStart(); P.shake = Math.max(P.shake, 0.35); }
    if (!wantN && P.nitroOn) P.nitroOn = false;
    if (P.nitroOn) { P.nitro = Math.max(0, P.nitro - (h * 0.2) / CAR.nitroCap); if (P.nitro <= 0) P.nitroOn = false; }

    const vmax = CAR.vmax * (P.nitroOn ? 1.15 : 1);
    let a = 0;
    if (state === 'countdown') a = 0;
    else if (!P.air) {
      if (gas > 0 && !brake) a += CAR.acc * gas * Math.max(0, 1 - Math.pow(P.v / vmax, 2.2));
      if (P.nitroOn) a += CAR.acc * 0.8 * Math.max(0.2, 1 - Math.pow(P.v / vmax, 3));
      if (P.v > vmax) a -= (P.v - vmax) * 0.8;
      if (brake) a -= 24 * brake;
      if (!gas || brake) a -= 1.2 + P.v * 0.016;
      if (P.scrapeT > 0) a -= P.v * 0.4;
    } else a = -0.4;
    P.acc = a;
    P.v = Math.max(0, P.v + a * h);

    P.steer = G.approach(P.steer, steerIn, h * (steerIn === 0 ? 7 : 4.6));
    const latMax = CAR.hand * S.sens * (2.6 + Math.min(P.v, 70) * 0.12);
    if (!P.air) P.lat = G.damp(P.lat, P.steer * latMax, 9 * CAR.hand, h);
    else {
      P.airRoll += (P.airRollV - P.steer * 7.5) * h;
      P.airRollV *= Math.exp(-0.25 * h);
      P.lat *= Math.exp(-0.4 * h);
    }
    if (P.dead) P.lat *= Math.exp(-1.5 * h);
    P.x += P.lat * h;

    if (P.spin) {
      P.spinA += P.spin * h;
      P.spin *= Math.exp(-2.4 * h);
      if (Math.abs(P.spin) < 0.08) P.spin = 0;
    } else P.spinA = G.damp(P.spinA, Math.round(P.spinA / TAU) * TAU, 3.5, h);

    // отбойники
    const lim = G.ROAD.half - CAR.W / 2 - 0.12;
    if (Math.abs(P.x) > lim) {
      const s = Math.sign(P.x);
      P.x = s * lim;
      if (P.lat * s > 0) {
        if (P.lat * s > 4 && P.invul <= 0 && state === 'play') {
          audio.clang(); P.shake = 0.5; vibrate(40);
          sparkBurst(P.x + s * CAR.W / 2, 0.5, P.z, 30, -s);
          damage(4, 'ОТБОЙНИК!');
          comboLose();
          P.invul = 0.3;
        }
        P.lat = -P.lat * 0.25;
      }
      if (P.v > 5 && !P.air) P.scrapeT = 0.15;
    }
    P.scrapeT -= h;

    if (P.air) {
      P.vy -= 18 * h;
      P.y += P.vy * h;
      if (P.y <= 0) land();
    }
    P.z -= P.v * h;
    P.dist += P.v * h;
    if (P.invul > 0) P.invul -= h;
  }

  function interact() {
    for (const c of traffic.active) {
      const dx = c.x - P.x, dz = c.z - P.z;
      const rel = -dz;
      if (c.type === 'ramp' && !P.air && !c.wreck && !P.dead) {
        const pr = (P.z - CAR.L / 2) - (c.z + c.L / 2);
        if (c.prevRamp != null && c.prevRamp > 0 && pr <= 0 && Math.abs(dx) < (c.W + CAR.W) / 2 - 0.25 && P.v - c.speed > 5) {
          c.prevRamp = pr; c.prevRel = rel;
          launch(c, dx);
          continue;
        }
        c.prevRamp = pr;
      }
      const skip = P.air && P.rampC === c;
      if (!skip && !P.dead && P.invul <= 0 && Math.abs(dx) < (c.W + CAR.W) / 2 - 0.08 && Math.abs(dz) < (c.L + CAR.L) / 2 - 0.1 && P.y < c.H - 0.3) {
        collide(c, dx, dz);
      }
      if (c.prevRel >= 0 && rel < 0 && !c.passed) { c.passed = true; onPass(c, dx); }
      c.prevRel = rel;
    }
  }

  function updateGear(dt) {
    let g = 1;
    while (g < 7 && P.v > gearTops[g - 1]) g++;
    const lo = g === 1 ? 0 : gearTops[g - 2], hi = gearTops[g - 1];
    let rpm = g === 1 ? 0.14 + 0.84 * (P.v / hi) : 0.52 + 0.46 * ((P.v - lo) / (hi - lo));
    const gas = state === 'play' && !P.dead ? (S.autogas ? 1 : inp.gas) : state === 'countdown' ? inp.gas || (S.autogas ? 1 : 0) : 0;
    if (state === 'countdown') rpm = gas ? 0.82 + Math.sin(G.U.uTime.value * 23) * 0.05 : 0.12;
    if (state === 'menu') rpm = 0.1;
    if (g > P.gear && state === 'play' && !CAR.ev) { audio.shift(); P.exhFlash = 1; }
    if (prevGas && !gas && P.rpm > 0.6 && state === 'play' && !CAR.ev) { audio.pops(G.rndi(3, 6)); P.exhFlash = 1; }
    prevGas = gas;
    P.gear = g;
    P.rpm = G.damp(P.rpm, G.clamp(rpm, 0, 1), state === 'countdown' ? 6 : 14, dt);
    P.thr = gas;
  }

  // ---------- Очки во времени ----------
  function scoring(dt) {
    if (state !== 'play' || P.dead) return;
    const kmh = P.v * 3.6;
    P.top = Math.max(P.top, kmh);
    P.score += Math.max(0, kmh - 40) * 0.35 * dt * (1 + (P.combo - 1) * 0.2);
    const onc = P.x < -3.6 && !P.air && kmh > 70;
    if (onc) {
      P.oncT += dt;
      const pts = (kmh - 50) * 1.6 * dt * P.combo;
      P.oncPts += pts; P.score += pts;
      P.nitro = Math.min(1, P.nitro + 0.035 * dt);
      stats.oncT += dt;
      P.comboT = Math.max(P.comboT, 1.2);
    } else if (P.oncT > 0) {
      if (P.oncT > 1.2) popup('ВСТРЕЧКА ' + P.oncT.toFixed(1).replace('.', ',') + ' с', P.oncPts, 'hot');
      P.oncT = 0; P.oncPts = 0;
    }
    if (kmh > 280) { P.score += 60 * dt * P.combo; P.comboT = Math.max(P.comboT, 0.8); }
    if (P.air) { const a = 350 * dt * P.combo; P.airT += dt; P.airPts += a; P.score += a; P.nitro = Math.min(1, P.nitro + 0.1 * dt); }
    if (P.dist > P.nextKm) {
      addPts(300, '+1 КМ  (' + Math.round(P.nextKm / 1000) + ' км)', 'info');
      P.nextKm += 1000;
    }
    for (const m of [200, 300, 350, 400]) {
      if (kmh >= m && P.speedMs <= m) { P.speedMs = m + 1; addPts(m, m + ' КМ/Ч!', 'hot'); }
    }
    if (P.combo > 1) {
      P.comboT -= dt;
      if (P.comboT <= 0) { if (P.combo >= 4) popup('КОМБО СГОРЕЛО', null, 'info'); comboLose(); }
    }
    // предупреждение о трамплине
    let ramp = false;
    for (const c of traffic.active) if (c.type === 'ramp' && !c.wreck) { const d = P.z - c.z; if (d > 20 && d < 260) ramp = true; }
    P.rampAhead = ramp;
  }

  // ---------- Эффекты ----------
  function effects(dt) {
    const L = CAR.L;
    const yaw = car.body.rotation.y;
    const back = (lx, lz) => [P.x + lx * Math.cos(yaw) + lz * Math.sin(yaw), P.z - lx * Math.sin(yaw) + lz * Math.cos(yaw)];
    if (P.nitroOn) {
      for (const ex of car.def.exh.length ? car.def.exh : [0]) {
        const p = back(ex, L / 2 + 0.5);
        sparks.emit(p[0], 0.32 + P.y, p[1], G.rnd(-0.6, 0.6), G.rnd(-0.2, 0.6), -P.v * 0.85 + G.rnd(2, 6), G.rnd(0.15, 0.3), G.rnd(0.14, 0.26), 0.35, 0.6, 1, 0, 2);
      }
    }
    if (P.scrapeT > 0 && P.v > 5) {
      const s = Math.sign(P.x);
      for (let i = 0; i < 3; i++) sparks.emit(P.x + s * CAR.W / 2, 0.4, P.z + G.rnd(-1.5, 1.5), -s * G.rnd(1, 4), G.rnd(1, 4), -P.v * 0.6, G.rnd(0.2, 0.5), G.rnd(0.1, 0.2), 1, 0.6, 0.2, 12, 1);
    }
    if (P.hp < 55 && Math.random() < (60 - P.hp) / 40) {
      const p = back(0, -L * 0.2);
      smoke.emit(p[0] + G.rnd(-0.3, 0.3), 0.9 + P.y, p[1], G.rnd(-0.5, 0.5), G.rnd(0.5, 1.5), -P.v * 0.7, G.rnd(0.8, 1.6), G.rnd(0.4, 0.8), 0.14, 0.13, 0.15, -0.6, 1.5, 1.8);
      if (P.hp < 25 && Math.random() < 0.5) sparks.emit(p[0], 0.9 + P.y, p[1], G.rnd(-1, 1), G.rnd(1, 3), -P.v * 0.7, 0.4, 0.2, 1, 0.45, 0.1, -1, 1);
    }
    if (inp.brake && P.v > 22 && !P.air && state === 'play') {
      for (const s of [-1, 1]) { const p = back(s * (CAR.W / 2 - 0.2), L / 2 - 1); smoke.emit(p[0], 0.25, p[1], G.rnd(-0.5, 0.5), G.rnd(0.3, 1), -P.v * 0.3, G.rnd(0.6, 1.2), 0.5, 0.55, 0.55, 0.6, -0.3, 1.2, 2); }
    }
    if (P.exhFlash > 0.5 && Math.random() < 0.6) {
      for (const ex of car.def.exh.slice(0, 2)) { const p = back(ex, L / 2 + 0.3); sparks.emit(p[0], 0.32 + P.y, p[1], 0, 0.2, -P.v * 0.9 + 3, 0.12, 0.35, 1, 0.5, 0.15, 0, 3); }
    }
    P.exhFlash = Math.max(0, P.exhFlash - dt * 5);
  }

  // ---------- Визуал машины ----------
  function updateCarVisual(dt) {
    const root = car.root, b = car.body;
    root.position.set(P.x, P.y, P.z);
    const sp = P.v / CAR.vmax;
    const yaw = -Math.atan2(P.lat, Math.max(P.v, 6)) * 0.9 + P.spinA;
    let pitch, roll;
    if (P.air) { pitch = G.clamp(P.vy * 0.025, -0.3, 0.3); roll = P.airRoll; }
    else {
      pitch = G.clamp(P.acc * 0.003, -0.07, 0.035);
      P.airRoll = G.damp(P.airRoll, 0, 9, dt);
      roll = P.airRoll + P.steer * 0.035 * Math.min(1, sp * 1.5);
    }
    b.rotation.y = yaw;
    b.rotation.x = G.damp(b.rotation.x, pitch, 8, dt);
    b.rotation.z = P.air ? roll : G.damp(b.rotation.z, roll, 10, dt);
    b.position.y = (state === 'play' ? Math.sin(G.U.uTime.value * 57) * 0.004 * sp : 0) + (state === 'countdown' && P.thr ? Math.sin(G.U.uTime.value * 40) * 0.006 : 0);
    car.wheels.forEach((w, i) => {
      w.rotation.x -= (P.v * dt) / car.def.r;
      if (i >= 2) w.rotation.y = P.steer * 0.28;
    });
    car.shadow.visible = true;
    car.shadow.position.y = 0.02 - P.y;
    const sh = 1 / (1 + P.y * 0.25);
    car.shadow.scale.set(CAR.W * 1.18 * (1 + P.y * 0.1), 1, CAR.L * 1.08 * (1 + P.y * 0.1));
    car.shadow.material.opacity = sh;
    car.under.position.y = 0.035 - P.y;
    car.beam.position.y = 0.03 - P.y;
    car.refl.position.y = 0.03 - P.y;
    car.beam.visible = car.refl.visible = !P.air || P.y < 3;
    const flicker = 0.85 + Math.random() * 0.4;
    car.flames.forEach((f) => { f.visible = P.nitroOn; f.scale.set(1, 1, flicker * (1 + sp * 0.6)); });
    car.flameMat.uniforms.uK.value = P.nitroOn ? 1 : 0;
    const brake = (inp.brake && state === 'play') || P.dead ? 1 : 0;
    G.setCarGlows(car, brake, P.nitroOn ? 1 : 0, P.exhFlash, state === 'menu' || state === 'over' ? 0.3 : 1);
    car.root.visible = !(P.invul > 0.05 && P.invul < 1.75 && Math.floor(G.U.uTime.value * 16) % 2 === 0 && state === 'play');
  }

  // ---------- Камера ----------
  const CAMS = [
    { d: 7.2, h: 2.3, look: 10, lh: 1.0, fov: 63 },
    { d: 10, h: 3.4, look: 13, lh: 1.0, fov: 58 },
    { d: 0, h: 1.0, look: 22, lh: 0.95, fov: 70, hood: true },
  ];
  function cycleCam() {
    if (state !== 'play' && state !== 'countdown') return;
    S.cam = (S.cam + 1) % CAMS.length;
    saveSettings();
    popup(['КАМЕРА: БЛИЗКО', 'КАМЕРА: ДАЛЕКО', 'КАМЕРА: БАМПЕР'][S.cam], null, 'info');
  }
  const portrait = () => innerHeight > innerWidth * 1.05;

  function applyFov(f) {
    const asp = camera.aspect;
    let v = f;
    if (asp < 1.55) {
      const hf = 2 * Math.atan(Math.tan((f * Math.PI) / 360) * 1.6);
      v = (2 * Math.atan(Math.tan(hf / 2) / asp) * 180) / Math.PI;
      v = Math.min(v, f + 30);
    }
    if (Math.abs(camera.fov - v) > 0.01) { camera.fov = v; camera.updateProjectionMatrix(); }
  }

  function menuOffset(on) {
    const w = innerWidth, h = innerHeight;
    if (!on) { if (camera.view && camera.view.enabled) camera.clearViewOffset(); return; }
    if (portrait() || w < 640) camera.setViewOffset(w, h, 0, h * 0.2, w, h);
    else camera.setViewOffset(w, h, -w * 0.2, 0, w, h);
  }

  function updateCamera(dtR) {
    const t = G.U.uTime.value;
    if (state === 'menu' || state === 'over') {
      if (!drag) { orbitV = G.damp(orbitV, 0, 3, dtR); orbitA += dtR * (state === 'menu' ? 0.2 : 0.12) + orbitV * dtR * 0.02; }
      const r = portrait() ? 9.2 : 7.4;
      const ox = state === 'over' ? 2 : 0;
      camPos.set(P.x + Math.sin(orbitA) * r, (portrait() ? 2.0 : 1.55) + ox * 0.6, P.z + Math.cos(orbitA) * r);
      camera.position.copy(camPos);
      camLook.set(P.x, 0.55, P.z);
      camera.lookAt(camLook);
      menuOffset(state === 'menu');
      fovCur = 40;
      applyFov(portrait() ? 46 : 40);
      return;
    }
    menuOffset(false);
    const m = CAMS[S.cam];
    const pt = portrait() && !m.hood;
    const sp = P.v / CAR.vmax;
    camPull = G.damp(camPull, G.clamp(P.acc * 0.05, -0.5, 0.9) + (P.nitroOn ? 1.0 : 0), 2.5, dtR);
    const d = m.d + (pt ? 2.6 : 0) + (m.hood ? 0 : camPull) + (P.air ? 2 : 0);
    const hgt = m.h + (pt ? 1.9 : 0) + (P.air && !m.hood ? 1.2 : 0);
    const look = m.look + (pt ? 6 : 0);
    let tx, ty, tz;
    if (m.hood) {
      const yaw = car.body.rotation.y;
      tx = P.x - Math.sin(yaw) * (CAR.L / 2 - 0.4); ty = P.y + hgt; tz = P.z - Math.cos(yaw) * (CAR.L / 2 - 0.4);
      camPos.set(tx, ty, tz);
    } else {
      camZoff = G.damp(camZoff, d, 5, dtR);
      tx = P.x * 0.86; ty = P.y * 0.75 + hgt; tz = P.z + camZoff;
      camPos.x = G.damp(camPos.x, tx, 7, dtR);
      camPos.y = G.damp(camPos.y, ty, P.air ? 3 : 6, dtR);
      camPos.z = tz;
    }
    // плавный переход из гаража
    if (camBlend < 1) {
      camBlend = Math.min(1, camBlend + dtR / 1.4);
      const k = G.smooth(0, 1, camBlend);
      camera.position.lerpVectors(camera.userData.from, camPos, k);
    } else camera.position.copy(camPos);
    const shake = P.shake + sp * sp * 0.035 + (P.nitroOn ? 0.05 : 0);
    if (shake > 0.002) {
      camera.position.x += (Math.random() - 0.5) * shake * 0.35;
      camera.position.y += (Math.random() - 0.5) * shake * 0.25;
    }
    camLook.set(P.x * 0.95, m.lh + P.y * 0.85, P.z - look);
    if (m.hood) { const yaw = car.body.rotation.y; camLook.set(P.x - Math.sin(yaw) * look, P.y + 0.9, P.z - Math.cos(yaw) * look); }
    camera.lookAt(camLook);
    camera.rotateZ(-P.steer * 0.028 - (m.hood ? car.body.rotation.z * 0.6 : 0));
    const fovT = m.fov + sp * 15 + (P.nitroOn ? 11 : 0) + (P.air ? 4 : 0);
    fovCur = G.damp(fovCur, fovT, 3.5, dtR);
    applyFov(fovCur);
    P.shake = Math.max(0, P.shake - dtR * 2.2);
    void t;
  }

  // ---------- Арка финиша / чекпоинта ----------
  const arch = (() => {
    const g = new T.Group();
    const steel = G.bend(new T.MeshLambertMaterial({ color: 0x2c2f3c }));
    g.add(new T.Mesh(G.mergeColored([
      { g: G.box(0.9, 8.6, 0.9, -12.5, 4.3, 0), c: [1, 1, 1] },
      { g: G.box(0.9, 8.6, 0.9, 12.5, 4.3, 0), c: [1, 1, 1] },
    ]), steel));
    const cv = document.createElement('canvas');
    cv.width = 1024; cv.height = 128;
    const tex = new T.CanvasTexture(cv);
    const board = new T.Mesh(new T.PlaneGeometry(25.9, 3.24), G.bend(new T.MeshBasicMaterial({ map: tex, side: T.DoubleSide })));
    board.position.set(0, 7.3, 0);
    g.add(board);
    const cv2 = document.createElement('canvas');
    cv2.width = 512; cv2.height = 48;
    const x2 = cv2.getContext('2d');
    for (let i = 0; i < 32; i++) for (let j = 0; j < 3; j++) { x2.fillStyle = (i + j) % 2 ? '#111' : '#f4f4f4'; x2.fillRect(i * 16, j * 16, 16, 16); }
    const strip = new T.Mesh(new T.PlaneGeometry(21.6, 2.0), G.bend(new T.MeshBasicMaterial({ map: new T.CanvasTexture(cv2), polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })));
    strip.rotation.x = -Math.PI / 2;
    strip.position.y = 0.05;
    g.add(strip);
    const gm = G.glowMat({ gain: 0.9 });
    const gl = new T.InstancedMesh(new T.PlaneGeometry(1, 1), gm, 12);
    for (let i = 0; i < 10; i++) G.setInst(gl, i, -11.6 + i * 2.58, 9.1, 0.3, 2.4, 2.4, 1, 0);
    G.setInst(gl, 10, -12.5, 8.9, 0.6, 5, 5, 1, 0);
    G.setInst(gl, 11, 12.5, 8.9, 0.6, 5, 5, 1, 0);
    gl.renderOrder = 3;
    g.add(gl);
    g.traverse((o) => (o.frustumCulled = false));
    g.visible = false;
    scene.add(g);
    return {
      g, set(z, label, col) {
        const x = cv.getContext('2d');
        x.fillStyle = '#0b0716'; x.fillRect(0, 0, 1024, 128);
        for (let i = 0; i < 64; i++) for (let j = 0; j < 2; j++) {
          x.fillStyle = (i + j) % 2 ? '#111' : '#eee';
          x.fillRect(i * 16, j * 9, 16, 9); x.fillRect(i * 16, 110 + j * 9, 16, 9);
        }
        x.font = 'italic 78px "Russo One", "Arial Black", Arial, sans-serif';
        x.textAlign = 'center'; x.textBaseline = 'middle';
        x.shadowColor = col; x.shadowBlur = 24; x.fillStyle = col;
        x.fillText(label, 512, 66);
        x.shadowBlur = 0; x.fillStyle = '#fff'; x.globalAlpha = 0.35; x.fillText(label, 512, 66); x.globalAlpha = 1;
        tex.needsUpdate = true;
        gm.uniforms.uColor.value.set(col);
        g.position.set(0, 0, z);
        g.visible = true;
      },
    };
  })();

  // ---------- Монеты и канистры нитро на дороге ----------
  const coinGeo = new T.CylinderGeometry(0.62, 0.62, 0.16, 22);
  coinGeo.rotateX(Math.PI / 2);
  const coinI = new G.DynInst(coinGeo, G.bend(new T.MeshPhongMaterial({ color: 0xffd040, emissive: 0xc88400, specular: 0xffffff, shininess: 60 })), 140);
  const canI = new G.DynInst(new T.CylinderGeometry(0.42, 0.42, 1.25, 16), G.bend(new T.MeshPhongMaterial({ color: 0x3aa0ff, emissive: 0x0a3a90, specular: 0xffffff, shininess: 90 })), 16);
  const pickGlow = new G.DynInst(new T.PlaneGeometry(1, 1), G.glowMat({ gain: 0.6 }), 160, 3);
  [coinI, canI, pickGlow].forEach((d) => scene.add(d.mesh));
  coinI.mesh.material.envMap = env.cube; coinI.mesh.material.reflectivity = 0.6;
  const picks = [];
  let coinStreak = 0, coinStreakT = 0;
  function clearPicks() { picks.length = 0; run.pz = -160; }
  function spawnPicks() {
    while (run.pz > P.z - 560) {
      const z0 = run.pz, r = Math.random();
      const lane = G.rndi(1, 5);
      let lane2 = G.clamp(lane + (Math.random() < 0.5 ? -1 : 1), 1, 5);
      if (lane2 === lane) lane2 = lane === 5 ? 4 : lane + 1;
      if (r < 0.5) for (let i = 0; i < 6; i++) picks.push({ x: G.laneX(lane), z: z0 - i * 7, k: 0 });
      else if (r < 0.85) for (let i = 0; i < 8; i++) { const k = G.smooth(2, 5, i); picks.push({ x: G.lerp(G.laneX(lane), G.laneX(lane2), k), z: z0 - i * 7, k: 0 }); }
      else for (let i = 0; i < 7; i++) picks.push({ x: G.laneX(lane) + Math.sin((i / 6) * Math.PI * 2) * 2.2, z: z0 - i * 7, k: 0 });
      if (Math.random() < 0.28) picks.push({ x: G.laneX(lane2), z: z0 - 70, k: 1 });
      run.pz -= G.rnd(230, 380);
    }
  }
  function updatePicks(dt, zPrev) {
    if (state === 'play' || state === 'countdown') spawnPicks();
    coinStreakT -= dt;
    if (coinStreakT <= 0) coinStreak = 0;
    for (let i = picks.length - 1; i >= 0; i--) {
      const c = picks[i];
      if (c.z > P.z + 15) { picks.splice(i, 1); continue; }
      if (state === 'play' && !P.dead && c.z <= zPrev + 1.6 && c.z >= P.z - 1.6 && Math.abs(c.x - P.x) < (c.k ? 1.8 : 1.6) && P.y < 2.2) {
        picks.splice(i, 1);
        if (c.k) {
          P.nitro = Math.min(1, P.nitro + 0.4);
          popup('НИТРО +40%', null, 'air');
          audio.pickup();
          for (let j = 0; j < 30; j++) sparks.emit(c.x, 1.1, c.z, G.rnd(-3, 3), G.rnd(0, 4), -P.v * 0.6 + G.rnd(-2, 2), G.rnd(0.3, 0.6), G.rnd(0.1, 0.2), 0.3, 0.7, 1, 4, 1.4);
        } else {
          run.coins++;
          P.score += 25 * P.combo;
          coinStreak++; coinStreakT = 0.6;
          audio.coin(coinStreak);
          for (let j = 0; j < 8; j++) sparks.emit(c.x, 1.1, c.z, G.rnd(-2, 2), G.rnd(0, 3), -P.v * 0.7 + G.rnd(-1, 1), G.rnd(0.2, 0.4), G.rnd(0.08, 0.16), 1, 0.8, 0.2, 4, 1.4);
        }
      }
    }
  }
  function drawPicks() {
    const t = G.U.uTime.value;
    coinI.begin(); canI.begin(); pickGlow.begin();
    for (const c of picks) {
      if (c.z < P.z - 620) continue;
      const y = 1.05 + Math.sin(t * 3 + c.z * 0.3) * 0.12;
      if (c.k) {
        canI.add(c.x, y + 0.1, c.z, 1, 1, 1, t * 2, 1, 1, 1);
        pickGlow.add(c.x, y, c.z, 3.4, 3.4, 1, 0, 0.25, 0.6, 1.4);
      } else {
        coinI.add(c.x, y, c.z, 1, 1, 1, t * 4 + c.z * 0.15, 1, 1, 1);
        pickGlow.add(c.x, y, c.z, 2.2, 2.2, 1, 0, 1.0, 0.62, 0.12);
      }
    }
    coinI.end(); canI.end(); pickGlow.end();
  }

  // ---------- Основные переходы ----------
  const MODALS = ['pause', 'over', 'settings', 'howto', 'brief', 'bonus'];
  function showOnly(id) {
    MODALS.forEach((m) => $(m).classList.toggle('hide', m !== id));
  }
  const anyModal = () => MODALS.some((m) => !$(m).classList.contains('hide'));
  let bonusShown = false;

  function toMenu(pg) {
    state = 'menu';
    seed = (Math.random() * 1e9) | 0;
    resetPlayer();
    world.reset(seed);
    traffic.reset(P, true);
    sparks.clear(); smoke.clear();
    clearPicks();
    arch.g.visible = false;
    if (viewIdx !== carIdx) showCar(carIdx);
    CAR = derive(car.def);
    $('menu').classList.remove('hide');
    $('rotate').classList.add('hide');
    $('hud').classList.add('hide');
    touchEl.classList.add('hide');
    $('count').innerHTML = '';
    showOnly(null);
    showPage(pg || 'home');
    audio.duck(0.3);
    if (!bonusShown) { bonusShown = true; openBonus(); }
  }

  const run = { mode: 'endless', stage: -1, st: null, t: 0, left: 0, cpZ: 0, cpK: 0, coins: 0, passed: false, title: '', pz: -160, lastSec: 99 };
  function startRun(mode, stage) {
    audio.init();
    if (mode) { run.mode = mode; run.stage = stage == null ? -1 : stage; }
    run.st = run.mode === 'career' ? G.STAGES[run.stage] : null;
    const fromMenu = state === 'menu';
    if (viewIdx !== carIdx) showCar(carIdx);
    CAR = derive(car.def);
    seed = (Math.random() * 1e9) | 0;
    resetPlayer();
    world.reset(seed, run.st ? run.st.zone : 'city');
    traffic.rampMul = run.st && run.st.ramps ? 0.38 : 1;
    traffic.reset(P, false);
    if (run.st && run.st.ramps) traffic.rampCd = 250;
    sparks.clear(); smoke.clear();
    clearPicks();
    Object.assign(run, { t: 0, coins: 0, passed: false, title: '', cpK: 0, lastSec: 99 });
    arch.g.visible = false;
    if (run.mode === 'time') { run.left = 45; run.cpZ = -1500; arch.set(run.cpZ, 'ЧЕКПОИНТ', '#2de2ff'); }
    else if (run.st) { run.left = run.st.goal.t === 'time' ? run.st.goal.n : 0; arch.set(-run.st.dist, 'ФИНИШ', '#3dff9a'); }
    const timed = run.mode === 'time' || (run.st && run.st.goal.t === 'time');
    $('hud').classList.toggle('timed', !!timed);
    setShow($('timer'), !!timed);
    setShow($('prog'), run.mode !== 'endless');
    setShow($('goal'), !!(run.st && run.st.goal.t !== 'finish' && run.st.goal.t !== 'time'));
    state = 'countdown';
    cdT = 3.4; cdShown = 0;
    camera.userData.from = camera.position.clone();
    camBlend = fromMenu ? 0 : 1;
    camZoff = CAMS[S.cam].d + 4;
    camPos.copy(camera.position);
    $('menu').classList.add('hide');
    $('rotate').classList.toggle('hide', !G.isTouch);
    setTimeout(() => $('rotate').classList.add('hide'), 4000);
    $('hud').classList.remove('hide');
    touchEl.classList.toggle('hide', !G.isTouch);
    document.body.classList.toggle('touch', G.isTouch);
    document.body.classList.toggle('auto', !!S.autogas);
    showOnly(null);
    lastTxt = {};
    cacheRectsSoon();
    const bestNow = run.mode === 'career' ? 0 : M.p.best[run.mode] || 0;
    setText(hud.best, 'best', run.st ? 'ЭТАП ' + (run.stage + 1) + ' · ' + run.st.name.toUpperCase() : 'РЕКОРД ' + fmt(bestNow));
    audio.duck(0.22);
  }
  const cacheRectsSoon = () => requestAnimationFrame(() => requestAnimationFrame(cacheRects));

  function countdown(dtR) {
    cdT -= dtR;
    const n = Math.ceil(cdT - 0.4);
    if (n !== cdShown && cdT > 0.4) {
      cdShown = n;
      if (n >= 1 && n <= 3) { $('count').innerHTML = '<span>' + n + '</span>'; audio.beep(false); }
    }
    if (cdT <= 0.4 && cdShown !== 0) {
      cdShown = 0;
      $('count').innerHTML = '<span class="go">ВПЕРЁД!</span>';
      audio.beep(true);
      state = 'play';
      if (run.st) { zoneBanner(run.st.name.toUpperCase(), 'ЭТАП ' + (run.stage + 1)); popup(G.goalText(run.st.goal), null, 'info'); }
      else if (run.mode === 'time') zoneBanner('НА ВРЕМЯ', 'РЕЖИМ');
      else zoneBanner(G.ZINFO[world.zone].name);
      const gas = S.autogas || inp.gas;
      if (gas) { P.v = 9; P.nitro = Math.min(1, P.nitro + 0.25); addPts(500, 'ИДЕАЛЬНЫЙ СТАРТ!', 'hot'); P.shake = 0.4; }
      setTimeout(() => { if (state !== 'countdown') $('count').innerHTML = ''; }, 900);
    }
  }

  // цель этапа, время, чекпоинты
  function modeLogic(dt) {
    run.t += dt;
    const timed = run.mode === 'time' || (run.st && run.st.goal.t === 'time');
    if (timed) {
      run.left -= dt;
      const sec = Math.ceil(run.left);
      if (sec !== run.lastSec) { run.lastSec = sec; if (sec <= 10 && sec > 0) audio.alarm(); }
    }
    if (run.mode === 'time') {
      if (P.z <= run.cpZ) {
        const add = Math.max(12, 22 - run.cpK * 2);
        run.left += add; run.cpK++;
        popup('ЧЕКПОИНТ', null, 'mega', '+' + add + ' с');
        addPts(500 * run.cpK, null);
        audio.bonus();
        run.cpZ -= 1500;
        arch.set(run.cpZ, 'ЧЕКПОИНТ', '#2de2ff');
      }
      if (run.left <= 0) { run.left = 0; endRun(false, 'ВРЕМЯ ВЫШЛО'); }
      return;
    }
    if (!run.st) return;
    const g = run.st.goal;
    if (g.t === 'time' && run.left <= 0) { run.left = 0; endRun(false, 'ВРЕМЯ ВЫШЛО'); return; }
    if (g.t === 'clean' && stats.hits > 0) { endRun(false, 'БЫЛ УДАР'); return; }
    if (P.dist >= run.st.dist) {
      const ok = G.goalState(g, goalStats()).ok;
      endRun(ok, ok ? 'ФИНИШ!' : 'ЦЕЛЬ НЕ ВЫПОЛНЕНА');
    }
  }
  const goalStats = () => Object.assign({}, stats, { top: P.top });

  function endRun(ok, title) {
    if (state !== 'play') return;
    run.passed = ok;
    run.title = title;
    state = 'finish';
    P.deadT = ok ? 2.6 : 2.0;
    P.nitroOn = false;
    const sp = document.createElement('span');
    sp.className = (ok ? 'go' : 'bad') + (title.length > 8 ? ' msg' : '');
    sp.textContent = title;
    $('count').innerHTML = '';
    $('count').appendChild(sp);
    if (ok) {
      audio.bonus();
      for (let i = 0; i < 160; i++) {
        const hue = Math.random();
        sparks.emit(P.x + G.rnd(-10, 10), G.rnd(4, 9), P.z - G.rnd(5, 25), G.rnd(-4, 4), G.rnd(-1, 4), -P.v * 0.5, G.rnd(0.8, 1.6), G.rnd(0.12, 0.24),
          hue < 0.33 ? 1 : 0.3, hue > 0.33 && hue < 0.66 ? 1 : 0.4, hue > 0.66 ? 1 : 0.5, 9, 1.2);
      }
      vibrate([40, 40, 80]);
    } else { audio.beep(false); vibrate(120); }
    audio.duck(0.1);
  }

  function pause() {
    if (state !== 'play' && state !== 'countdown') return;
    P.prevState = state;
    state = 'pause';
    const pg = $('pGoal');
    pg.classList.toggle('hide', !run.st);
    if (run.st) pg.textContent = 'Этап ' + (run.stage + 1) + ' · цель: ' + G.goalText(run.st.goal).toLowerCase();
    showOnly('pause');
    audio.engine(false, 0, 0, 0, false, false, 0);
  }
  function resume() {
    if (state !== 'pause') return;
    state = P.prevState || 'play';
    showOnly(null);
    last = performance.now();
  }

  function showResults() {
    state = 'over';
    const res = M.finishRun({ mode: run.mode, stage: run.stage, passed: !!run.passed, score: P.score, dist: P.dist, coins: run.coins, top: P.top, stats });
    const km = (P.dist / 1000).toFixed(2).replace('.', ',');
    let title = run.title || 'ЗАЕЗД ОКОНЧЕН', sub = km + ' км · макс. ' + Math.round(P.top) + ' км/ч';
    if (run.mode === 'career') {
      title = run.passed ? 'ЭТАП ПРОЙДЕН!' : 'ЭТАП НЕ ПРОЙДЕН';
      sub = 'Этап ' + (run.stage + 1) + ' · ' + run.st.name + (run.passed ? '' : ' — ' + (run.title || '').toLowerCase());
    } else if (run.mode === 'time') sub = 'Чекпоинтов: ' + run.cpK + ' · ' + sub;
    $('oTitle').textContent = title;
    $('oSub').textContent = sub;
    $('oStars').innerHTML = run.mode === 'career' && run.passed ? [0, 1, 2].map((k) => `<span class="${k < res.stars ? 'on' : ''}">★</span>`).join('') : '';
    $('oScore').textContent = fmt(P.score);
    $('oRec').classList.toggle('hide', !res.record);
    $('oEarn').innerHTML = res.lines.map((l) => `<div><span>${esc(l[0])}</span><b>+${fmt(l[1])}</b></div>`).join('')
      + res.lvlUps.map((u) => `<div><span>Бонус за уровень ${u.lvl}</span><b>+${fmt(u.bonus)}</b></div>`).join('')
      + `<div class="tot"><span>Итого</span><b>${coinHtml(res.money)}</b></div>`;
    const p = M.p;
    $('oLvl').innerHTML = res.lvlUps.map((u) => `<div class="lvup">НОВЫЙ УРОВЕНЬ ${u.lvl}!</div>`).join('')
      + `<div>Уровень ${p.lvl} · +${fmt(res.xp)} опыта</div><div class="xp"><i style="width:${Math.round((p.xp / M.xpNeed(p.lvl)) * 100)}%"></i></div>`;
    $('oTasks').innerHTML = res.tasks.map((t) => `<div>✓ Задание выполнено: ${esc(t)}</div>`).join('');
    const rows = [
      ['Дистанция', km + ' км'], ['Макс. скорость', Math.round(P.top) + ' км/ч'], ['Монеты', run.coins],
      ['Близкие проезды', stats.near], ['Впритык', stats.tight], ['Обгоны', stats.over], ['Встречка', stats.oncT.toFixed(1).replace('.', ',') + ' с'],
      ['Прыжки', stats.jumps], ['Бочки', stats.rolls], ['Сквозь щель', stats.threads], ['Слаломы', stats.slaloms],
      ['Макс. комбо', '×' + stats.maxCombo], ['Аварии', stats.crashes],
    ];
    $('oStats').innerHTML = rows.map((r) => `<div><span>${r[0]}</span><b>${r[1]}</b></div>`).join('');
    const hasNext = run.mode === 'career' && run.passed && run.stage < G.STAGES.length - 1;
    $('oNext').classList.toggle('hide', !hasNext);
    $('oAgain').classList.toggle('primary', !hasNext);
    showOnly('over');
    touchEl.classList.add('hide');
    $('hud').classList.add('hide');
    $('count').innerHTML = '';
    audio.duck(0.3);
  }

  // ---------- Обновление игры ----------
  function updateGame(dtR) {
    let ts = 1;
    if (P.slowT > 0) { P.slowT -= dtR; ts = 0.3; }
    else if (P.air && P.y > 2.5) ts = 0.62;
    if (state === 'dying') ts = 0.5;
    if (state === 'finish') ts = run.passed ? 0.55 : 0.8;
    timeScale = G.damp(timeScale, ts, P.slowT > 0 ? 25 : 3.5, dtR);
    const dt = dtR * timeScale;
    if (state === 'countdown') countdown(dtR);
    const n = Math.min(8, Math.max(1, Math.ceil(dt / (1 / 120))));
    const h = dt / n;
    const density = (13 + Math.min(17, P.dist / 650)) * ((run.st && run.st.dens) || 1);
    const zPrev = P.z;
    for (let i = 0; i < n; i++) {
      stepPlayer(h);
      traffic.update(h, P, 'play', state === 'countdown' ? 0 : density);
      if (state === 'play') interact();
    }
    updateGear(dt);
    scoring(dt);
    updatePicks(dt, zPrev);
    if (state === 'play') modeLogic(dt);
    effects(dt);
    if (state === 'dying' || state === 'finish') { P.deadT -= dtR; if (P.deadT <= 0) showResults(); }
    return dt;
  }

  function updateHUD(dtR) {
    if (state === 'menu' || state === 'over') return;
    setText(hud.score, 'score', fmt(P.score));
    setText(hud.combo, 'combo', 'x' + P.combo);
    hud.comboBox.classList.toggle('on', P.combo > 1);
    hud.comboBar.style.width = (P.combo > 1 ? G.clamp(P.comboT / 5, 0, 1) * 100 : 0) + '%';
    hud.hp.firstElementChild.style.width = P.hp + '%';
    hud.hp.classList.toggle('low', P.hp < 35);
    const km = (v) => (v / 1000).toFixed(1).replace('.', ',');
    setText(hud.dist, 'dist', run.st ? km(Math.min(P.dist, run.st.dist)) + ' / ' + km(run.st.dist) + ' км' : km(P.dist) + ' км');
    setText($('coinsN'), 'coins', String(run.coins));
    if (run.mode !== 'career') {
      const b = M.p.best[run.mode] || 0;
      if (P.score > b && b > 0) setText(hud.best, 'best', 'НОВЫЙ РЕКОРД!');
    }
    if (run.mode !== 'endless') {
      const k = run.st ? P.dist / run.st.dist : 1 - (P.z - run.cpZ) / 1500;
      $('prog').firstElementChild.style.width = (G.clamp(k, 0, 1) * 100).toFixed(1) + '%';
    }
    if (run.st && run.st.goal.t !== 'finish' && run.st.goal.t !== 'time') {
      const gs = G.goalState(run.st.goal, goalStats());
      setText($('goalT'), 'goal', (gs.ok ? '✓ ' : 'ЦЕЛЬ: ') + gs.txt);
      $('goal').classList.toggle('ok', gs.ok);
      $('goal').querySelector('.gbar i').style.width = (G.clamp(gs.k || 0, 0, 1) * 100).toFixed(0) + '%';
    }
    if (run.mode === 'time' || (run.st && run.st.goal.t === 'time')) {
      const sec = Math.max(0, Math.ceil(run.left));
      setText($('timer'), 'timer', Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'));
      $('timer').classList.toggle('low', run.left < 10);
    }
    setShow(hud.onc, P.oncT > 0.25);
    if (P.oncT > 0.25) setText(hud.onc, 'onc', 'ВСТРЕЧКА +' + fmt(P.oncPts));
    setShow(hud.air, P.air && P.airT > 0.15);
    if (P.air) setText(hud.air, 'air', 'ПОЛЁТ ' + P.airT.toFixed(1).replace('.', ',') + ' с');
    setShow(hud.nos, P.nitroOn);
    setShow(hud.ramp, !!P.rampAhead && !P.air && state === 'play');
    drawSpeedo();
    void dtR;
  }

  // ---------- Рендер ----------
  const pp = { bloom: 1, blur: 0, ca: 0, vig: 0.4, flash: new T.Vector3(), tint: new T.Vector3() };
  function render(dtR) {
    const play = state === 'play' || state === 'countdown' || state === 'dying' || state === 'finish' || state === 'pause';
    const sp = play ? P.v / CAR.vmax : 0;
    const kmh = P.v * 3.6;
    P.flash = Math.max(0, (P.flash || 0) - dtR * 2.5);
    P.hurt = Math.max(0, (P.hurt || 0) - dtR * 1.5);
    const f = P.flash * P.flash;
    const low = play && P.hp < 35 ? (0.5 + 0.5 * Math.sin(G.U.uTime.value * 6)) * 0.12 : 0;
    if (Q.post) {
      pp.blur = play ? G.clamp((kmh - 150) / 260, 0, 1) * 0.05 + (P.nitroOn ? 0.045 : 0) : 0;
      pp.ca = play ? (P.nitroOn ? 0.006 : 0) + f * 0.02 : 0;
      pp.vig = 0.35 + sp * 0.35;
      pp.bloom = 1.05;
      pp.flash.set(f * 0.7, f * 0.62, f * 0.55);
      const nt = P.nitroOn ? 0.1 : 0;
      pp.tint.set(P.hurt * 0.35 + low, nt * 0.35, nt);
      post.render(scene, camera, pp);
    } else {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      const a = Math.max(f * 0.8, P.hurt * 0.4, low * 2, P.nitroOn ? 0.35 : 0);
      fxEl.style.opacity = a.toFixed(3);
      if (a > 0.01) fxEl.style.background = f > 0.05 ? 'rgba(255,240,220,.9)' : P.hurt > 0.05 || low ? 'radial-gradient(ellipse at center, transparent 45%, rgba(255,0,40,.8))' : 'radial-gradient(ellipse at center, transparent 50%, rgba(40,200,255,.7))';
    }
  }

  function resize() {
    const w = innerWidth, h = innerHeight;
    const pr = Math.min(window.devicePixelRatio || 1, Q.pr);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    if (Q.post) post.setSize(Math.round(w * pr), Math.round(h * pr), Q.msaa);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    fxEl.style.opacity = 0;
    cacheRectsSoon();
  }
  addEventListener('resize', resize);
  addEventListener('orientationchange', () => setTimeout(resize, 200));

  function applyQuality(name) {
    qName = name;
    Q = QP[qName];
    resize();
  }

  // адаптивная графика
  let fpsT = 0, fpsN = 0;
  function perf(dtR) {
    if (state !== 'play' || S.quality !== 'auto') { fpsT = 0; fpsN = 0; return; }
    fpsT += dtR; fpsN++;
    if (fpsT > 4) {
      const fps = fpsN / fpsT;
      fpsT = 0; fpsN = 0;
      if (fps < 40 && qName !== 'low') { applyQuality(qName === 'high' ? 'medium' : 'low'); toast('Графика снижена для плавности'); }
    }
  }

  // ---------- Главный цикл ----------
  let last = performance.now();
  let firstFrames = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dtR = Math.min(0.05, Math.max(0.0005, (now - last) / 1000));
    last = now;
    if (state === 'pause') { render(0); return; }
    G.U.uTime.value += dtR;
    readInput();
    let dt = dtR;
    if (state === 'play' || state === 'countdown' || state === 'dying' || state === 'finish') dt = updateGame(dtR);
    else if (state === 'menu') { traffic.update(dtR, P, 'menu', 12); updateGear(dtR); }
    else if (state === 'over') { traffic.update(dtR, P, 'play', 0); P.v = G.damp(P.v, 0, 2, dtR); }
    updateCarVisual(dt);
    updateCamera(dtR);
    world.update(dtR, camera.position, P.z, state === 'play' ? 'play' : 'other');
    G.U.uCam.value.copy(camera.position);
    traffic.visuals(G.U.uTime.value, P);
    drawPicks();
    sparks.update(dt); smoke.update(dt);
    const pxs = (renderer.getPixelRatio() * innerHeight) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    sparks.mat.uniforms.uScale.value = pxs; smoke.mat.uniforms.uScale.value = pxs;
    const lk = state === 'play' ? G.clamp((P.v * 3.6 - 170) / 200, 0, 1) * 0.8 + (P.nitroOn ? 0.5 : 0) : 0;
    lines.update(dt, camera.position, P.v, Math.min(1, lk), P.nitroOn ? 1 : 0);
    updateHUD(dtR);
    const playing = state === 'play' || state === 'countdown' || state === 'dying' || state === 'finish' || state === 'menu';
    audio.engine(playing, P.rpm, P.thr || 0, P.v / CAR.vmax, P.nitroOn, P.scrapeT > 0 && P.v > 5, inp.brake && P.v > 22 && state === 'play' ? 1 : 0);
    render(dtR);
    perf(dtR);
    if (firstFrames < 3 && ++firstFrames === 3) $('load').classList.add('hide');
  }

  // ---------- Кнопки ----------
  const click = (fn) => (e) => { audio.init(); fn(e); };
  $('prev').onclick = click(() => stepCar(-1));
  $('next').onclick = click(() => stepCar(1));
  $('paints').onclick = (e) => {
    const b = e.target.closest('[data-p]'); if (!b) return;
    paints[car.def.id] = b.dataset.p; store.set('paints', paints);
    car.M.paint.color.set(b.dataset.p); renderGarage();
  };
  $('neons').onclick = (e) => {
    const b = e.target.closest('[data-n]'); if (!b) return;
    neons[car.def.id] = +b.dataset.n; store.set('neons', neons);
    setNeon(+b.dataset.n); renderGarage();
  };
  $('ups').onclick = click((e) => {
    const b = e.target.closest('[data-up]'); if (!b) return;
    if (M.buyUp(car.def.id, +b.dataset.up)) {
      CAR = derive(car.def);
      audio.bonus(); vibrate(20);
      toast(G.UPS[+b.dataset.up].name + ': уровень ' + M.ups(car.def.id)[+b.dataset.up]);
      renderProfile(); renderGarage();
    }
  });
  $('carAct').onclick = click(() => {
    const id = car.def.id;
    if (M.owns(id)) { chooseCar(viewIdx); renderGarage(); renderHome(); return; }
    if (M.buyCar(id)) {
      chooseCar(viewIdx);
      audio.bonus(); vibrate([30, 30, 60]);
      toast(car.def.name + ' теперь в твоём гараже!');
      renderProfile(); renderGarage();
    }
  });
  document.querySelectorAll('#menu .mode').forEach((b) => {
    b.onclick = click(() => { const m = b.dataset.mode; if (m === 'career') showPage('career'); else startRun(m); });
  });
  document.querySelectorAll('#menu [data-go]').forEach((b) => { b.onclick = click(() => showPage(b.dataset.go)); });
  document.querySelectorAll('#menu .back').forEach((b) => { b.onclick = click(() => showPage('home')); });
  $('stages').onclick = click((e) => {
    const b = e.target.closest('[data-st]'); if (!b) return;
    const i = +b.dataset.st;
    if (!M.unlocked(i)) { toast('Сначала пройди этап ' + i); return; }
    openBrief(i);
  });
  $('daily').onclick = click((e) => {
    const b = e.target.closest('[data-d]'); if (!b) return;
    const v = M.claimDaily(+b.dataset.d);
    if (v) { audio.bonus(); toast('+' + fmt(v) + ' кредитов'); renderProfile(); renderTasks(); }
  });
  $('achs').onclick = click((e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const v = M.claimAch(b.dataset.a);
    if (v) { audio.bonus(); toast('+' + fmt(v) + ' кредитов'); renderProfile(); renderTasks(); }
  });
  $('bStart').onclick = click(() => startRun('career', briefIdx));
  $('bBack').onclick = () => showOnly(null);
  $('bonusGet').onclick = click(() => {
    const v = M.claimBonus();
    showOnly(null);
    if (v) { audio.bonus(); toast('Ежедневный бонус: +' + fmt(v)); }
    renderProfile(); renderHome();
  });
  $('bHow').onclick = () => showOnly('howto');
  $('hClose').onclick = () => showOnly(state === 'pause' ? 'pause' : null);
  $('bFull').onclick = () => {
    const d = document.documentElement;
    const req = d.requestFullscreen || d.webkitRequestFullscreen;
    if (!req) { toast('Полный экран недоступен'); return; }
    try {
      const p = req.call(d);
      if (p && p.then) p.then(() => { try { screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* нет блокировки */ } }).catch(() => toast('Полный экран недоступен здесь'));
    } catch (e) { toast('Полный экран недоступен здесь'); }
  };
  $('bPause').onclick = () => pause();
  $('bCam').onclick = () => cycleCam();
  $('pCont').onclick = () => resume();
  $('pRestart').onclick = () => startRun();
  $('pMenu').onclick = () => toMenu(run.mode === 'career' ? 'career' : 'home');
  $('pSet').onclick = () => { openSettings(); };
  $('oAgain').onclick = () => startRun();
  $('oNext').onclick = () => { toMenu('career'); openBrief(run.stage + 1); };
  $('oMenu').onclick = () => toMenu(run.mode === 'career' ? 'career' : 'home');
  $('bSet').onclick = () => openSettings();
  let settingsBack = null;
  function openSettings() {
    settingsBack = state === 'pause' ? 'pause' : null;
    document.querySelectorAll('#settings .seg').forEach((sg) => {
      const k = sg.dataset.s;
      const v = typeof S[k] === 'boolean' ? (S[k] ? '1' : '0') : String(S[k]);
      sg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    });
    $('sens').value = S.sens;
    showOnly('settings');
  }
  document.querySelectorAll('#settings .seg').forEach((sg) => {
    sg.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const k = sg.dataset.s, v = b.dataset.v;
      if (k === 'quality') { S.quality = v; applyQuality(v === 'auto' ? (G.isTouch ? 'medium' : 'high') : v); }
      else if (k === 'cam') S.cam = +v;
      else S[k] = v === '1';
      if (k === 'sound') audio.setFx(S.sound);
      if (k === 'music') audio.setMusic(S.music);
      if (k === 'autogas') document.body.classList.toggle('auto', S.autogas);
      sg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      saveSettings();
    };
  });
  $('sens').oninput = (e) => { S.sens = +e.target.value; saveSettings(); };
  $('sClose').onclick = () => showOnly(settingsBack);

  document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); if (audio.ctx) audio.ctx.suspend().catch(() => {}); } else if (audio.ctx) audio.ctx.resume().catch(() => {}); });

  // ---------- Старт ----------
  document.body.classList.toggle('touch', G.isTouch);
  showCar(carIdx);
  resize();
  toMenu();
  G.debug = { P, S, get state() { return state; }, get page() { return page; }, startRun, toMenu, showPage, endRun, run, picks, M, traffic, world, camera, renderer, inp, kb, setQuality: applyQuality };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { lastTxt = {}; });
  requestAnimationFrame(frame);
})();
