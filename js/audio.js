/* ПОЛНЫЙ ГАЗ — синтезированный звук: мотор, ветер, нитро, удары, музыка synthwave */
'use strict';
(function () {
  const G = window.G;

  G.Audio = class {
    constructor() {
      this.ctx = null;
      this.sfxOn = true;
      this.musicOn = true;
      this.engineType = 'v10';
      this.pitch = 1;
    }

    init() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      let ctx;
      try { ctx = new AC(); } catch (e) { return; }
      this.ctx = ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 4;
      comp.connect(ctx.destination);
      this.master = ctx.createGain(); this.master.gain.value = 0.85; this.master.connect(comp);
      this.sfx = ctx.createGain(); this.sfx.gain.value = this.sfxOn ? 1 : 0; this.sfx.connect(this.master);
      this.mus = ctx.createGain(); this.mus.gain.value = this.musicOn ? 0.32 : 0; this.mus.connect(this.master);

      const len = ctx.sampleRate * 2;
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

      // Мотор
      this.eng = ctx.createGain(); this.eng.gain.value = 0; this.eng.connect(this.sfx);
      this.engF = ctx.createBiquadFilter(); this.engF.type = 'lowpass'; this.engF.frequency.value = 900; this.engF.Q.value = 2.5;
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(x * 2.6); }
      shaper.curve = curve;
      shaper.connect(this.engF); this.engF.connect(this.eng);
      this.o1 = ctx.createOscillator(); this.o1.type = 'sawtooth';
      this.o2 = ctx.createOscillator(); this.o2.type = 'square';
      this.o3 = ctx.createOscillator(); this.o3.type = 'sawtooth';
      this.g1 = ctx.createGain(); this.g2 = ctx.createGain(); this.g3 = ctx.createGain();
      this.g1.gain.value = 0.5; this.g2.gain.value = 0.32; this.g3.gain.value = 0.16;
      this.o1.connect(this.g1).connect(shaper); this.o2.connect(this.g2).connect(shaper); this.o3.connect(this.g3).connect(shaper);
      // «рычание»: модуляция громкости
      this.lfo = ctx.createOscillator(); this.lfo.type = 'sine'; this.lfo.frequency.value = 30;
      this.lfoG = ctx.createGain(); this.lfoG.gain.value = 0.12;
      this.lfo.connect(this.lfoG).connect(this.g1.gain);
      [this.o1, this.o2, this.o3, this.lfo].forEach((o) => o.start());

      // Ветер, визг шин, нитро, скрежет
      this.wind = this.loopNoise('bandpass', 700, 0.6);
      this.screech = this.loopNoise('bandpass', 2300, 9);
      this.nitroN = this.loopNoise('lowpass', 900, 1);
      this.scrapeN = this.loopNoise('bandpass', 3200, 3);
      this.setFx(this.sfxOn);
      this.musicStep = 0;
      this.nextNote = ctx.currentTime + 0.1;
      this.timer = setInterval(() => this.sched(), 30);
    }

    loopNoise(type, f, q) {
      const ctx = this.ctx;
      const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
      const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(fl).connect(g).connect(this.sfx);
      src.start();
      return { g, f: fl };
    }

    setFx(on) { this.sfxOn = on; if (this.ctx) this.sfx.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.05); }
    setMusic(on) { this.musicOn = on; if (this.ctx) this.mus.gain.setTargetAtTime(on ? this.musVol || 0.32 : 0, this.ctx.currentTime, 0.2); }
    duck(v) { this.musVol = v; if (this.ctx && this.musicOn) this.mus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.3); }
    setCar(def) { this.engineType = def.snd.type; this.pitch = def.snd.pitch; }

    // rpm 0..1, throttle 0..1, speed 0..1
    engine(on, rpm, thr, spd, nitro, scrape, screech) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      const ev = this.engineType === 'ev';
      let f;
      if (ev) {
        f = 120 + spd * 900;
        this.o1.type = 'sine'; this.o2.type = 'triangle'; this.o3.type = 'sine';
        this.o1.frequency.setTargetAtTime(f, t, 0.05);
        this.o2.frequency.setTargetAtTime(f * 1.5, t, 0.05);
        this.o3.frequency.setTargetAtTime(f * 0.25 + 30, t, 0.05);
        this.engF.frequency.setTargetAtTime(1800 + thr * 2000, t, 0.05);
        this.lfoG.gain.setTargetAtTime(0.02, t, 0.1);
      } else {
        const base = { v8: 34, v10: 42, v12: 50, w16: 30 }[this.engineType] || 40;
        f = (base + rpm * 175) * this.pitch;
        this.o1.type = 'sawtooth'; this.o2.type = 'square'; this.o3.type = 'sawtooth';
        this.o1.frequency.setTargetAtTime(f, t, 0.03);
        this.o2.frequency.setTargetAtTime(f * 0.5, t, 0.03);
        this.o3.frequency.setTargetAtTime(f * 2.01, t, 0.03);
        this.lfo.frequency.setTargetAtTime(f * 0.5, t, 0.03);
        this.lfoG.gain.setTargetAtTime(this.engineType === 'v8' ? 0.25 : 0.12, t, 0.1);
        this.engF.frequency.setTargetAtTime(380 + thr * 2400 + rpm * 1400, t, 0.04);
      }
      const vol = on ? (ev ? 0.07 + thr * 0.05 + spd * 0.04 : 0.11 + thr * 0.1 + rpm * 0.04) : 0;
      if (!this.cut) this.eng.gain.setTargetAtTime(vol, t, 0.05);
      this.wind.g.gain.setTargetAtTime(on ? spd * spd * 0.22 : 0, t, 0.1);
      this.wind.f.frequency.setTargetAtTime(500 + spd * 900, t, 0.1);
      this.nitroN.g.gain.setTargetAtTime(nitro ? 0.22 : 0, t, nitro ? 0.03 : 0.15);
      this.scrapeN.g.gain.setTargetAtTime(scrape ? 0.18 : 0, t, 0.03);
      this.screech.g.gain.setTargetAtTime(screech ? 0.12 * screech : 0, t, 0.05);
    }

    shift() {
      if (!this.ctx || this.engineType === 'ev') return;
      const t = this.ctx.currentTime;
      this.cut = true;
      this.eng.gain.cancelScheduledValues(t);
      this.eng.gain.setTargetAtTime(0.03, t, 0.01);
      setTimeout(() => { this.cut = false; }, 90);
      this.burst(t + 0.02, 0.16, 'bandpass', 3200, 0.14, 2);
    }

    pops(n) {
      if (!this.ctx || this.engineType === 'ev') return;
      const t = this.ctx.currentTime;
      for (let i = 0; i < n; i++) this.burst(t + 0.05 + Math.random() * 0.5, 0.04 + Math.random() * 0.04, 'lowpass', 1400, 0.35, 1);
    }

    burst(t, dur, type, f, vol, q, pan) {
      const ctx = this.ctx;
      const src = ctx.createBufferSource(); src.buffer = this.noise;
      const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q || 1;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      let node = src.connect(fl).connect(g);
      if (pan != null && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; node = node.connect(p); }
      node.connect(this.sfx);
      src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
      return fl;
    }

    tone(t, f, dur, type, vol, f2, dest) {
      const ctx = this.ctx;
      const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
      if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(dest || this.sfx);
      o.start(t); o.stop(t + dur + 0.05);
    }

    whoosh(side, tight) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      const fl = this.burst(t, tight ? 0.5 : 0.38, 'bandpass', 900, tight ? 0.7 : 0.5, 1.2, G.clamp(side, -1, 1) * 0.8);
      fl.frequency.setValueAtTime(2400, t); fl.frequency.exponentialRampToValueAtTime(350, t + 0.4);
    }

    ding(level) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      const base = 520 * Math.pow(1.06, Math.min(level, 12));
      this.tone(t, base, 0.18, 'triangle', 0.16);
      this.tone(t + 0.06, base * 1.5, 0.22, 'triangle', 0.13);
    }

    bonus() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      [523, 659, 784, 1046].forEach((f, i) => this.tone(t + i * 0.06, f, 0.25, 'square', 0.07));
    }

    coin(k) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime, f = 988 * Math.pow(1.0595, Math.min(k || 0, 12));
      this.tone(t, f, 0.08, 'square', 0.05);
      this.tone(t + 0.05, f * 1.335, 0.16, 'square', 0.05);
    }

    pickup() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      this.tone(t, 330, 0.35, 'sawtooth', 0.08, 1320);
      this.tone(t + 0.04, 660, 0.3, 'triangle', 0.08, 1760);
    }

    alarm() {
      if (!this.ctx) return;
      this.tone(this.ctx.currentTime, 880, 0.12, 'square', 0.07);
    }

    crash(power) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      const fl = this.burst(t, 0.9, 'lowpass', 3000, 0.9 * power + 0.3, 0.7);
      fl.frequency.exponentialRampToValueAtTime(200, t + 0.8);
      this.tone(t, 90, 0.5, 'sine', 0.6 * power + 0.2, 35);
      [310, 467, 733, 1130].forEach((f) => this.tone(t + 0.01, f, 0.35 + Math.random() * 0.3, 'square', 0.05 * power + 0.02, f * 0.8));
      for (let i = 0; i < 6; i++) this.burst(t + 0.05 + Math.random() * 0.4, 0.06, 'highpass', 6000, 0.12, 1);
      this.duck(0.12);
      setTimeout(() => this.duck(0.32), 1200);
    }

    clang() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      this.burst(t, 0.25, 'bandpass', 1800, 0.45, 2);
      this.tone(t, 420, 0.25, 'square', 0.06, 300);
    }

    land(hard) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      this.tone(t, 70, 0.35, 'sine', hard ? 0.7 : 0.45, 30);
      this.burst(t, 0.3, 'lowpass', 600, hard ? 0.6 : 0.35, 1);
    }

    nitroStart() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      const fl = this.burst(t, 0.7, 'lowpass', 200, 0.6, 1);
      fl.frequency.exponentialRampToValueAtTime(3000, t + 0.5);
      this.tone(t, 60, 0.5, 'sine', 0.4, 110);
    }

    horn(pan) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      const g = this.ctx.createGain(); g.gain.value = 1;
      let dest = g;
      if (this.ctx.createStereoPanner) { const p = this.ctx.createStereoPanner(); p.pan.value = G.clamp(pan || 0, -1, 1); g.connect(p); p.connect(this.sfx); } else g.connect(this.sfx);
      this.tone(t, 392, 0.55, 'square', 0.05, null, dest);
      this.tone(t, 494, 0.55, 'square', 0.04, null, dest);
    }

    beep(hi) { if (!this.ctx) return; this.tone(this.ctx.currentTime, hi ? 1046 : 523, hi ? 0.5 : 0.22, 'square', 0.1); }

    // ---------- Музыка: synthwave 100 BPM ----------
    sched() {
      const ctx = this.ctx;
      if (!ctx || ctx.state !== 'running') return;
      const spb = 60 / 100 / 4;
      while (this.nextNote < ctx.currentTime + 0.15) {
        if (this.musicOn) this.note(this.musicStep, this.nextNote);
        this.nextNote += spb;
        this.musicStep = (this.musicStep + 1) % 256;
      }
    }

    note(step, t) {
      const prog = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
      const bar = Math.floor(step / 16) % 4;
      const s = step % 16;
      const ch = prog[bar];
      const mf = (m) => 440 * Math.pow(2, (m - 69) / 12);
      const out = this.mus;
      // бас — восьмые
      if (s % 2 === 0) {
        const m = ch[0] - 24 + (s % 4 === 2 ? 12 : 0);
        this.synth(t, mf(m), 0.16, 'sawtooth', 0.22, 700, out);
      }
      // арпеджио
      const section = Math.floor(step / 64);
      if (section % 2 === 1 || step >= 128) {
        const m = ch[s % 3] + 12 + (s % 6 > 2 ? 12 : 0);
        this.synth(t, mf(m), 0.12, 'square', 0.045, 2400, out);
      }
      // пэд
      if (s === 0) ch.forEach((m) => { this.synth(t, mf(m), 2.3, 'sawtooth', 0.035, 1100, out, 0.5); this.synth(t, mf(m) * 1.005, 2.3, 'sawtooth', 0.03, 1100, out, 0.5); });
      // барабаны
      if (s % 4 === 0) this.kick(t, out);
      if (s === 4 || s === 12) this.snare(t, out);
      if (s % 2 === 1) this.hat(t, out);
    }

    synth(t, f, dur, type, vol, cut, out, att) {
      const ctx = this.ctx;
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
      const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = cut;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + (att || 0.01));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(fl).connect(g).connect(out);
      o.start(t); o.stop(t + dur + 0.05);
    }

    kick(t, out) {
      const ctx = this.ctx;
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.15);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      o.connect(g).connect(out); o.start(t); o.stop(t + 0.32);
    }

    snare(t, out) {
      const ctx = this.ctx;
      const src = ctx.createBufferSource(); src.buffer = this.noise;
      const fl = ctx.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = 1800; fl.Q.value = 0.7;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.45, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      src.connect(fl).connect(g).connect(out); src.start(t, Math.random()); src.stop(t + 0.4);
      this.synth(t, 190, 0.12, 'triangle', 0.2, 2000, out);
    }

    hat(t, out) {
      const ctx = this.ctx;
      const src = ctx.createBufferSource(); src.buffer = this.noise;
      const fl = ctx.createBiquadFilter(); fl.type = 'highpass'; fl.frequency.value = 8000;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      src.connect(fl).connect(g).connect(out); src.start(t, Math.random()); src.stop(t + 0.06);
    }
  };
})();
