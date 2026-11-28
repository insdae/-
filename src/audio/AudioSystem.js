// Fully procedural sound design with the Web Audio API.
const SPEED_OF_SOUND = 343;

function noiseBuffer(ctx, seconds, type) {
  const n = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0, b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    if (type === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    else if (type === 'pink') { b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; }
    else if (type === 'crackle') { d[i] = Math.random() < 0.0012 ? (Math.random() * 2 - 1) * 0.9 : w * 0.02; }
    else if (type === 'hail') { d[i] = Math.random() < 0.004 ? (Math.random() * 2 - 1) : d[i - 1] ? d[i - 1] * 0.8 : 0; }
    else d[i] = w;
  }
  return buf;
}

export class AudioSystem {
  constructor(game) {
    this.game = game;
    this.ctx = null;
    this.ready = false;
    this.levels = { wind: 0, rain: 0, fire: 0, tornado: 0, rumble: 0, hail: 0, city: 0.5, water: 0 };
    this.recent = {};
  }

  init() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    comp.attack.value = 0.005;
    comp.release.value = 0.25;
    this.master.connect(comp).connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.amb = ctx.createGain();
    this.eng = ctx.createGain();
    this.sfx.connect(this.master);
    this.amb.connect(this.master);
    this.eng.connect(this.master);
    this.buf = {
      white: noiseBuffer(ctx, 2, 'white'),
      brown: noiseBuffer(ctx, 4, 'brown'),
      pink: noiseBuffer(ctx, 3, 'pink'),
      crackle: noiseBuffer(ctx, 3, 'crackle'),
      hail: noiseBuffer(ctx, 2, 'hail'),
    };
    // ambient loops
    this.loops = {};
    const loop = (name, buffer, filters, gain = 0) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      let node = src;
      const fl = [];
      for (const f of filters) {
        const bq = ctx.createBiquadFilter();
        bq.type = f[0];
        bq.frequency.value = f[1];
        bq.Q.value = f[2] ?? 0.7;
        node.connect(bq);
        node = bq;
        fl.push(bq);
      }
      const g = ctx.createGain();
      g.gain.value = gain;
      node.connect(g).connect(this.amb);
      src.start(0, Math.random() * 1.5);
      this.loops[name] = { src, g, fl };
    };
    loop('wind', this.buf.pink, [['bandpass', 500, 0.6]]);
    loop('rain', this.buf.white, [['highpass', 1400], ['lowpass', 9000]]);
    loop('fire', this.buf.crackle, [['highpass', 600]]);
    loop('tornado', this.buf.brown, [['lowpass', 380, 1.2]]);
    loop('rumble', this.buf.brown, [['lowpass', 90, 1.5]]);
    loop('hail', this.buf.hail, [['highpass', 1800]]);
    loop('city', this.buf.brown, [['lowpass', 260]]);
    loop('water', this.buf.white, [['bandpass', 1200, 0.5]]);
    this.engine = null;
    this.ready = true;
    this.setVolumes(this.game.settings);
  }

  setVolumes(s) {
    if (!this.ready) return;
    this.master.gain.value = s.master;
    this.sfx.gain.value = s.sfx;
    this.amb.gain.value = s.ambient;
    this.eng.gain.value = s.engines;
  }

  // distance attenuation + pan relative to the camera
  _spatial(x, y, z) {
    const cam = this.game.camera;
    const dx = x - cam.position.x, dy = y - cam.position.y, dz = z - cam.position.z;
    const d = Math.hypot(dx, dy, dz);
    const gain = 1 / (1 + d / 90);
    // pan: project onto camera right vector
    const e = cam.matrixWorld.elements;
    const rx = e[0], rz = e[2];
    const pan = Math.max(-1, Math.min(1, (dx * rx + dz * rz) / (d + 1)));
    return { d, gain, pan, delay: Math.min(2.5, d / SPEED_OF_SOUND) };
  }

  _out(pan, gain) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = gain;
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (p) { p.pan.value = pan; g.connect(p).connect(this.sfx); }
    else g.connect(this.sfx);
    return g;
  }

  _noise(out, t0, { buf = 'white', dur = 0.5, attack = 0.005, filter = 'lowpass', f0 = 1000, f1 = f0, q = 0.8, vol = 1, rate = 1 }) {
    const ctx = this.ctx;
    const s = ctx.createBufferSource();
    s.buffer = this.buf[buf];
    s.playbackRate.value = rate;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(f0, t0);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f).connect(g).connect(out);
    s.start(t0, Math.random() * 1.5);
    s.stop(t0 + dur + 0.05);
  }

  _tone(out, t0, { type = 'sine', f0 = 100, f1 = f0, dur = 0.5, vol = 0.5, attack = 0.005 }) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(out);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  _limit(key, minGap) {
    const now = performance.now();
    if (this.recent[key] && now - this.recent[key] < minGap) return false;
    this.recent[key] = now;
    return true;
  }

  // ------------------------------------------------------------ one-shots
  explosion(x, y, z, size = 1) {
    if (!this.ready || !this._limit('exp', 40)) return;
    const sp = this._spatial(x, y, z);
    if (sp.gain < 0.02) return;
    const t = this.ctx.currentTime + sp.delay;
    const far = sp.d > 600;
    const out = this._out(sp.pan, sp.gain * (0.6 + size * 0.5));
    const len = 1.2 + size * 2.2;
    this._noise(out, t, { buf: 'brown', dur: len, attack: 0.01, filter: 'lowpass', f0: far ? 400 : 1400, f1: 70, vol: 1.0 });
    this._tone(out, t, { f0: 70, f1: 28, dur: 0.6 + size, vol: 0.9 });
    if (!far) this._noise(out, t, { buf: 'white', dur: 0.35, attack: 0.002, filter: 'highpass', f0: 1800, f1: 600, vol: 0.5 });
    if (size > 0.6) this._noise(out, t + 0.15, { buf: 'crackle', dur: len * 0.8, filter: 'highpass', f0: 900, f1: 400, vol: 0.6 });
  }

  collapse(x, y, z, size = 1) {
    if (!this.ready || !this._limit('col', 150)) return;
    const sp = this._spatial(x, y, z);
    const t = this.ctx.currentTime + sp.delay * 0.5;
    const out = this._out(sp.pan, sp.gain * (0.7 + size * 0.6));
    const len = 3 + size * 4;
    this._noise(out, t, { buf: 'brown', dur: len, attack: 0.4, filter: 'lowpass', f0: 500, f1: 90, vol: 0.9 });
    this._noise(out, t + 0.2, { buf: 'crackle', dur: len * 0.9, attack: 0.3, filter: 'bandpass', f0: 1500, f1: 600, q: 0.5, vol: 0.8, rate: 0.7 });
    this._tone(out, t, { f0: 45, f1: 30, dur: len * 0.7, vol: 0.5, attack: 0.5 });
  }

  glass(x, y, z, amount = 0.5) {
    if (!this.ready || !this._limit('glass', 90)) return;
    const sp = this._spatial(x, y, z);
    if (sp.gain < 0.03) return;
    const out = this._out(sp.pan, sp.gain * 0.6 * (0.5 + amount));
    const t = this.ctx.currentTime + sp.delay * 0.3;
    this._noise(out, t, { buf: 'white', dur: 0.5, filter: 'bandpass', f0: 5500, f1: 3500, q: 1.5, vol: 0.6 });
    const n = 4 + Math.floor(amount * 8);
    for (let i = 0; i < n; i++) {
      const f = 2500 + Math.random() * 5000;
      this._tone(out, t + 0.04 + Math.random() * 0.6, { f0: f, f1: f * 0.98, dur: 0.12 + Math.random() * 0.25, vol: 0.12 });
    }
  }

  thud(x, y, z, k = 0.5) {
    if (!this.ready || !this._limit('thud', 45)) return;
    const sp = this._spatial(x, y, z);
    if (sp.gain < 0.04) return;
    const out = this._out(sp.pan, sp.gain * k);
    const t = this.ctx.currentTime;
    this._noise(out, t, { buf: 'brown', dur: 0.35, filter: 'lowpass', f0: 600, f1: 120, vol: 0.9 });
    this._tone(out, t, { f0: 90 + Math.random() * 40, f1: 45, dur: 0.25, vol: 0.4 });
  }

  crash(x, y, z, k = 0.5) {
    if (!this.ready || !this._limit('crash', 80)) return;
    const sp = this._spatial(x, y, z);
    const out = this._out(sp.pan, sp.gain * (0.5 + k * 0.7));
    const t = this.ctx.currentTime;
    this._noise(out, t, { buf: 'white', dur: 0.45, filter: 'bandpass', f0: 1800, f1: 700, q: 0.9, vol: 0.8 });
    this._tone(out, t, { type: 'square', f0: 220 + Math.random() * 200, f1: 120, dur: 0.25, vol: 0.12 });
    this._tone(out, t + 0.03, { type: 'triangle', f0: 600 + Math.random() * 400, f1: 380, dur: 0.4, vol: 0.12 });
    this._noise(out, t, { buf: 'brown', dur: 0.4, filter: 'lowpass', f0: 400, f1: 100, vol: 0.7 });
  }

  splash(x, y, z, k = 0.5) {
    if (!this.ready || !this._limit('splash', 60)) return;
    const sp = this._spatial(x, y, z);
    const out = this._out(sp.pan, sp.gain * (0.4 + k * 0.5));
    this._noise(out, this.ctx.currentTime + sp.delay * 0.3, { buf: 'white', dur: 0.9, attack: 0.02, filter: 'bandpass', f0: 1400, f1: 400, q: 0.6, vol: 0.8 });
  }

  weapon(kind, pos) {
    if (!this.ready) return;
    if (!this._limit('w' + kind, kind === 'gun' ? 50 : 60)) return;
    const sp = this._spatial(pos.x, pos.y, pos.z);
    const out = this._out(sp.pan, sp.gain);
    const t = this.ctx.currentTime;
    switch (kind) {
      case 'cannon':
        this._noise(out, t, { buf: 'white', dur: 0.25, filter: 'lowpass', f0: 4000, f1: 300, vol: 1 });
        this._noise(out, t, { buf: 'brown', dur: 1.4, filter: 'lowpass', f0: 900, f1: 60, vol: 1 });
        this._tone(out, t, { f0: 90, f1: 35, dur: 0.6, vol: 0.9 });
        break;
      case 'gun':
        this._noise(out, t, { buf: 'white', dur: 0.08, filter: 'bandpass', f0: 1600, f1: 500, q: 0.7, vol: 0.7 });
        this._tone(out, t, { f0: 160, f1: 60, dur: 0.07, vol: 0.4 });
        break;
      case 'rocket':
        this._noise(out, t, { buf: 'white', dur: 0.9, attack: 0.03, filter: 'bandpass', f0: 700, f1: 2400, q: 0.8, vol: 0.6 });
        this._noise(out, t, { buf: 'brown', dur: 0.4, filter: 'lowpass', f0: 500, f1: 100, vol: 0.6 });
        break;
      case 'plasma':
        this._tone(out, t, { type: 'sawtooth', f0: 1400, f1: 120, dur: 0.35, vol: 0.18 });
        this._tone(out, t, { type: 'sine', f0: 600, f1: 80, dur: 0.5, vol: 0.4 });
        break;
      case 'drop':
        this._tone(out, t, { type: 'sine', f0: 1800, f1: 500, dur: 2.2, vol: 0.12, attack: 0.3 });
        break;
      case 'pulse':
        this._tone(out, t, { f0: 120, f1: 25, dur: 1.2, vol: 1 });
        this._noise(out, t, { buf: 'pink', dur: 1.2, filter: 'bandpass', f0: 300, f1: 3000, q: 0.6, vol: 0.6 });
        break;
      default:
        this._noise(out, t, { buf: 'white', dur: 0.2, filter: 'lowpass', f0: 2000, f1: 300, vol: 0.5 });
    }
  }

  laser(pos) {
    if (!this.ready || !this._limit('laser', 110)) return;
    const sp = this._spatial(pos.x, pos.y, pos.z);
    const out = this._out(sp.pan, Math.max(0.25, sp.gain));
    const t = this.ctx.currentTime;
    this._tone(out, t, { type: 'sawtooth', f0: 2400, f1: 900, dur: 0.15, vol: 0.1 });
    this._noise(out, t, { buf: 'brown', dur: 0.3, filter: 'lowpass', f0: 600, f1: 100, vol: 0.5 });
  }

  water(dt) { this.levels.water = 1; }

  thunder(x, y, z, near = false) {
    if (!this.ready) return;
    const sp = this._spatial(x, y, z);
    const t = this.ctx.currentTime + Math.min(4, sp.delay);
    const out = this._out(sp.pan, Math.min(1.2, sp.gain * 3 + 0.25));
    if (near || sp.d < 400) this._noise(out, t, { buf: 'white', dur: 0.4, filter: 'highpass', f0: 1200, f1: 400, vol: 0.9 });
    this._noise(out, t + 0.05, { buf: 'brown', dur: 5 + Math.random() * 3, attack: 0.15, filter: 'lowpass', f0: 600, f1: 60, vol: 1 });
    this._tone(out, t, { f0: 55, f1: 28, dur: 3, vol: 0.6, attack: 0.1 });
  }

  impactBoom(x, y, z) {
    // asteroid / volcano huge boom
    if (!this.ready) return;
    const sp = this._spatial(x, y, z);
    const out = this._out(sp.pan, 1.2);
    const t = this.ctx.currentTime + Math.min(3, sp.delay);
    this._noise(out, t, { buf: 'brown', dur: 9, attack: 0.05, filter: 'lowpass', f0: 1200, f1: 40, vol: 1.2 });
    this._tone(out, t, { f0: 45, f1: 18, dur: 6, vol: 1.2 });
    this._noise(out, t, { buf: 'crackle', dur: 7, filter: 'highpass', f0: 800, f1: 300, vol: 0.8 });
  }

  whoosh(k = 1) {
    if (!this.ready || !this._limit('whoosh', 400)) return;
    const out = this._out(0, 0.5 * k);
    this._noise(out, this.ctx.currentTime, { buf: 'pink', dur: 2.5, attack: 1.2, filter: 'bandpass', f0: 300, f1: 1800, q: 0.7, vol: 0.8 });
  }

  // ------------------------------------------------------------ engine
  setEngine(v) {
    if (!this.ready) return;
    if (this.engine) {
      const e = this.engine;
      e.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
      setTimeout(() => { e.nodes.forEach((n) => { try { n.stop(); } catch (er) { /* already stopped */ } }); }, 600);
      this.engine = null;
    }
    if (!v) return;
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = 0;
    g.connect(this.eng);
    const kind = v.def.cat === 'plane' ? (v.def.id === 'cargo' ? 'prop' : 'jet') : v.def.cat === 'heli' ? 'heli' : v.def.hover ? 'hover' : v.def.tracked || v.def.heavy ? 'diesel' : 'car';
    const nodes = [];
    const e = { g, kind, nodes, v };
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    lp.connect(g);
    e.lp = lp;
    if (kind === 'car' || kind === 'diesel') {
      const o1 = ctx.createOscillator(); o1.type = 'sawtooth';
      const o2 = ctx.createOscillator(); o2.type = 'square';
      const og = ctx.createGain(); og.gain.value = 0.25;
      o1.connect(og); o2.connect(og); og.connect(lp);
      o1.start(); o2.start();
      e.o1 = o1; e.o2 = o2;
      nodes.push(o1, o2);
    }
    const n = ctx.createBufferSource();
    n.buffer = this.buf[kind === 'jet' ? 'pink' : 'brown'];
    n.loop = true;
    const ng = ctx.createGain();
    ng.gain.value = kind === 'jet' ? 0.9 : kind === 'heli' ? 1.0 : 0.4;
    const nb = ctx.createBiquadFilter();
    nb.type = kind === 'jet' ? 'bandpass' : 'lowpass';
    nb.frequency.value = kind === 'jet' ? 1200 : 400;
    n.connect(nb).connect(ng).connect(lp);
    n.start();
    nodes.push(n);
    e.ng = ng; e.nb = nb;
    if (kind === 'heli' || kind === 'prop') {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = kind === 'heli' ? 17 : 32;
      const lg = ctx.createGain(); lg.gain.value = 0.8;
      lfo.connect(lg).connect(ng.gain);
      lfo.start();
      nodes.push(lfo);
      e.lfo = lfo;
    }
    if (kind === 'jet' || kind === 'hover') {
      const w = ctx.createOscillator(); w.type = 'sine';
      const wg = ctx.createGain(); wg.gain.value = kind === 'hover' ? 0.25 : 0.05;
      w.connect(wg).connect(g);
      w.start();
      nodes.push(w);
      e.whine = w;
    }
    // siren
    if (v.def.siren) {
      const s = ctx.createOscillator(); s.type = 'square';
      const sg = ctx.createGain(); sg.gain.value = 0;
      const sl = ctx.createBiquadFilter(); sl.type = 'lowpass'; sl.frequency.value = 2000;
      s.connect(sl).connect(sg).connect(this.sfx);
      s.start();
      nodes.push(s);
      e.siren = s; e.sirenG = sg;
    }
    this.engine = e;
  }

  update(dt) {
    if (!this.ready) return;
    const g = this.game;
    const t = this.ctx.currentTime;
    const L = this.levels;
    // ambient levels from the world
    const env = g.environment;
    const camH = g.camera.position.y - g.terrain.height(g.camera.position.x, g.camera.position.z);
    const windL = Math.min(1, env.weather.wind * 1.2 + 0.05 + Math.min(0.25, camH / 3000));
    const set = (name, v, k = 0.4) => { const l = this.loops[name]; if (l) l.g.gain.setTargetAtTime(v, t, k); };
    set('wind', windL * 0.5);
    this.loops.wind.fl[0].frequency.setTargetAtTime(350 + env.weather.wind * 500 + Math.sin(t * 0.7) * 120, t, 0.5);
    set('rain', Math.min(1, env.weather.wet * 0.9 * (L.rain || 1)) * 0.45);
    // fire loudness from nearby fires
    let fireL = 0;
    const cam = g.camera.position;
    for (const f of g.fx.fires) {
      const d = Math.hypot(f.x - cam.x, f.y - cam.y, f.z - cam.z);
      fireL += f.size / (1 + d / 25);
    }
    set('fire', Math.min(1, fireL * 0.15) * 0.8);
    set('tornado', L.tornado * 0.9, 0.6);
    set('rumble', L.rumble * 1.0, 0.3);
    set('hail', L.hail * 0.6, 0.4);
    set('city', (0.12 + 0.12 * (1 - env.night)) * Math.max(0, 1 - camH / 800), 1);
    set('water', L.water * 0.35, 0.1);
    L.water = Math.max(0, L.water - dt * 4);
    // birds by day / crickets by night
    this._ambT = (this._ambT || 0) - dt;
    if (this._ambT <= 0 && camH < 120) {
      this._ambT = 0.6 + Math.random() * 2.5;
      const out = this._out(Math.random() * 2 - 1, 0.05);
      if (env.night < 0.5 && env.weather.wet < 0.3) {
        const f = 2500 + Math.random() * 2500;
        for (let i = 0; i < 3; i++) this._tone(out, t + i * 0.09, { f0: f, f1: f * (1.2 + Math.random() * 0.3), dur: 0.07, vol: 0.4 });
      } else if (env.night > 0.6) {
        for (let i = 0; i < 4; i++) this._tone(out, t + i * 0.05, { f0: 4400, f1: 4300, dur: 0.035, vol: 0.25 });
      }
    }
    // engine
    const e = this.engine;
    if (e && e.v && !e.v.removed) {
      const v = e.v;
      const sp = v.speedAbs();
      const dead = v.dead;
      const vol = dead ? 0 : 0.55;
      e.g.gain.setTargetAtTime(vol, t, 0.15);
      if (e.o1) {
        const maxS = v.def.maxSpeed || 30;
        const gear = Math.min(4, Math.floor((sp / maxS) * 5));
        const rpm = 0.25 + ((sp / maxS) * 5 - gear) * 0.6 + gear * 0.06;
        const base = e.kind === 'diesel' ? 32 : 55;
        e.o1.frequency.setTargetAtTime(base + rpm * base * 2.2, t, 0.08);
        e.o2.frequency.setTargetAtTime((base + rpm * base * 2.2) * 0.5, t, 0.08);
        e.lp.frequency.setTargetAtTime(500 + rpm * 1400, t, 0.1);
      } else if (e.kind === 'jet') {
        const th = v.throttle ?? 0.5;
        e.nb.frequency.setTargetAtTime(600 + th * 2200, t, 0.2);
        e.whine.frequency.setTargetAtTime(1800 + th * 2400, t, 0.2);
        e.lp.frequency.setTargetAtTime(2500 + th * 4000, t, 0.2);
      } else if (e.kind === 'heli') {
        e.lfo.frequency.setTargetAtTime(15 + Math.min(6, sp * 0.08), t, 0.3);
        e.lp.frequency.setTargetAtTime(700, t, 0.3);
      } else if (e.kind === 'prop') {
        const th = v.throttle ?? 0.5;
        e.lfo.frequency.setTargetAtTime(25 + th * 25, t, 0.3);
        e.lp.frequency.setTargetAtTime(900 + th * 900, t, 0.3);
      } else if (e.kind === 'hover') {
        e.whine.frequency.setTargetAtTime(160 + sp * 6, t, 0.15);
        e.lp.frequency.setTargetAtTime(600 + sp * 25, t, 0.15);
      }
      if (e.siren) {
        const on = v.siren && !dead;
        e.sirenG.gain.setTargetAtTime(on ? 0.06 : 0, t, 0.05);
        e.siren.frequency.setTargetAtTime(Math.sin(t * 3.5) > 0 ? 960 : 720, t, 0.02);
      }
    }
  }

  stopLoops() {
    if (!this.ready) return;
    for (const k in this.levels) if (k !== 'city') this.levels[k] = 0;
  }

  suspend() { this.ctx?.suspend?.(); }
  resume() { this.ctx?.resume?.(); }
}
