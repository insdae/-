/* ПОЛНЫЙ ГАЗ — городской трафик: спавн, ИИ, огни */
'use strict';
(function () {
  const T = THREE, G = window.G;

  const POOL = [['sedan', 8], ['hatch', 4], ['suv', 5], ['taxi', 3], ['police', 2], ['van', 3], ['pickup', 3], ['truck', 3], ['bus', 2], ['ramp', 2]];
  const WEIGHT = { sedan: 30, hatch: 14, suv: 16, taxi: 9, police: 4, van: 8, pickup: 8, truck: 7, bus: 4 };
  const SPEED = {
    sedan: [70, 112], hatch: [62, 100], suv: [66, 106], taxi: [66, 104], police: [80, 118], van: [60, 92], pickup: [62, 100],
    truck: [55, 80], bus: [50, 72], ramp: [58, 72],
  };

  G.Traffic = class {
    constructor(scene) {
      this.scene = scene;
      this.all = [];
      for (const [type, n] of POOL) {
        for (let i = 0; i < n; i++) {
          const paint = type === 'ramp' ? (i ? '#e07a10' : '#d8b01a') : type === 'bus' ? (i ? '#2a5aa8' : '#c23a3a') : G.pick(G.TRAFFIC_PAINTS);
          const m = G.buildTraffic(type, paint);
          m.root.visible = false;
          scene.add(m.root);
          this.all.push({ type, root: m.root, spec: m.spec, L: m.spec.L, W: m.spec.W, H: m.spec.H, active: false });
        }
      }
      this.active = [];
      const quad = new T.PlaneGeometry(1, 1);
      const flat = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
      this.glow = new G.DynInst(quad, G.glowMat(), 420, 4);
      this.pool = new G.DynInst(flat, G.flatMat({ mode: 0 }), 140, 1);
      this.streak = new G.DynInst(flat.clone(), G.flatMat({ mode: 1 }), 140, 1);
      this.shadow = new G.DynInst(flat.clone(), G.shadowMat(), 80, 0);
      [this.glow, this.pool, this.streak, this.shadow].forEach((d) => scene.add(d.mesh));
      this.rampCd = 400;
      this.honk = null;
    }

    clear() {
      for (const c of this.active) { c.active = false; c.root.visible = false; }
      this.active.length = 0;
    }

    reset(P, menu) {
      this.clear();
      this.rampCd = 500;
      const n = menu ? 10 : 16;
      for (let i = 0, tries = 0; i < n && tries < 200; tries++) {
        const z = menu ? P.z - G.rnd(-200, 500) : P.z - G.rnd(45, 520);
        if (this.spawn(P, z, menu)) i++;
      }
    }

    pickType(allowRamp) {
      const free = {};
      for (const c of this.all) if (!c.active) free[c.type] = (free[c.type] || 0) + 1;
      if (allowRamp && free.ramp) return 'ramp';
      let tot = 0;
      for (const k in WEIGHT) if (free[k]) tot += WEIGHT[k];
      if (!tot) return null;
      let r = Math.random() * tot;
      for (const k in WEIGHT) if (free[k]) { r -= WEIGHT[k]; if (r <= 0) return k; }
      return null;
    }

    spawn(P, z, menu, forceRamp) {
      const type = this.pickType(forceRamp);
      if (!type) return false;
      const oncoming = type !== 'ramp' && Math.random() < 0.3;
      let lane = oncoming ? G.rndi(0, 1) : G.rndi(2, 5);
      if (menu) lane = 0;
      const x = G.laneX(lane);
      const sp = G.TSPEC[type];
      // интервал в полосе
      for (const o of this.active) {
        if (Math.abs(o.x - x) < 2.6 && Math.abs(o.z - z) < (oncoming || o.dir < 0 ? 50 : 26) + (o.L + sp.L) / 2) return false;
      }
      // гарантированный проезд: не больше трёх попутных машин «в ряд»
      if (!oncoming) {
        let cnt = 0;
        for (const o of this.active) if (o.dir > 0 && Math.abs(o.z - z) < 16) cnt++;
        if (cnt >= 2) return false;
      }
      if (!menu && Math.abs(z - P.z) < 30 && Math.abs(x - P.x) < 3) return false;
      const c = this.all.find((o) => !o.active && o.type === type);
      if (!c) return false;
      c.active = true;
      c.root.visible = true;
      c.dir = oncoming ? -1 : 1;
      c.lane = lane; c.x = x; c.z = z;
      const sr = SPEED[type];
      c.cruise = G.rnd(sr[0], sr[1]) / 3.6;
      c.speed = c.cruise;
      c.yaw = 0; c.spin = 0; c.lat = 0;
      c.wreck = false; c.passed = false; c.used = false;
      c.changing = false; c.blink = 0; c.blinkT = 0; c.changeT = G.rnd(3, 12);
      c.braking = false; c.honkT = 0;
      c.prevRel = P.z - c.z;
      c.prevRamp = null;
      this.active.push(c);
      return true;
    }

    despawn(c) {
      c.active = false;
      c.root.visible = false;
      const i = this.active.indexOf(c);
      if (i >= 0) this.active.splice(i, 1);
    }

    // mode: 'menu' | 'play'
    update(dt, P, mode, density) {
      const menu = mode === 'menu';
      // спавн
      const want = menu ? 12 : Math.round(density);
      let guard = 0;
      while (this.active.length < want && guard++ < 3) {
        let z;
        if (menu) z = Math.random() < 0.5 ? P.z - G.rnd(300, 480) : P.z + G.rnd(120, 200);
        else if (P.v < 18 && Math.random() < 0.35) z = P.z + G.rnd(100, 150);
        else z = P.z - G.rnd(300, 560);
        let ramp = false;
        if (!menu && this.rampCd <= 0) { ramp = true; }
        if (this.spawn(P, z, menu, ramp) && ramp && this.active[this.active.length - 1].type === 'ramp') this.rampCd = G.rnd(650, 1100) * (this.rampMul || 1);
      }
      this.rampCd -= P.v * dt;

      const list = this.active;
      for (let i = list.length - 1; i >= 0; i--) {
        const c = list[i];
        if (c.wreck) {
          c.speed = Math.max(0, c.speed - 14 * dt);
          c.yaw += c.spin * dt;
          c.spin *= Math.exp(-1.6 * dt);
          c.x += c.lat * dt;
          c.lat *= Math.exp(-2 * dt);
          c.x = G.clamp(c.x, -G.ROAD.half + c.W / 2, G.ROAD.half - c.W / 2);
        } else {
          // ближайший впереди в своей полосе
          let lead = 1e9, leadSpd = 0;
          for (const o of list) {
            if (o === c || Math.abs(o.x - c.x) > 2.5) continue;
            const d = c.dir > 0 ? c.z - o.z : o.z - c.z;
            if (d <= 0) continue;
            const gap = d - (o.L + c.L) / 2;
            if (gap < lead) { lead = gap; leadSpd = o.wreck || o.dir !== c.dir ? 0 : o.speed; }
          }
          if (c.dir > 0 && Math.abs(P.x - c.x) < 2.6 && P.y < 1.5 && !menu) {
            const d = c.z - P.z - (c.L + 4.6) / 2;
            if (d > -1 && d < lead) { lead = d; leadSpd = P.v; if (d < 14 && P.v < c.cruise - 3) c.honkT += dt; }
          }
          let target = c.cruise;
          if (lead < 45) target = Math.min(target, leadSpd + (lead - 9) * 0.45);
          target = Math.max(0, target);
          c.braking = target < c.speed - 0.4;
          c.speed = G.approach(c.speed, target, (target < c.speed ? 10 : 2.6) * dt);
          if (c.honkT > 1.1 && this.honk) { this.honk(c); c.honkT = -4; }

          // смена полосы (только попутные)
          if (c.dir > 0 && !menu && c.type !== 'bus' && c.type !== 'ramp') {
            c.changeT -= dt;
            const stuck = lead < 30 && leadSpd < c.cruise * 0.75;
            if (!c.changing && (c.changeT <= 0 || (stuck && c.changeT < 4))) {
              const opts = [c.lane - 1, c.lane + 1].filter((l) => l >= 2 && l <= 5);
              const tl = opts[Math.floor(Math.random() * opts.length)];
              const tx = G.laneX(tl);
              let free = true;
              for (const o of list) if (o !== c && Math.abs(o.x - tx) < 2.6 && Math.abs(o.z - c.z) < 20 + o.L) { free = false; break; }
              if (free) { c.changing = true; c.targetLane = tl; c.blink = Math.sign(tx - c.x); c.blinkT = 1.3; }
              c.changeT = G.rnd(6, 14);
            }
            if (c.changing) {
              if (c.blinkT > 0) c.blinkT -= dt;
              else {
                const tx = G.laneX(c.targetLane);
                const prev = c.x;
                c.x = G.approach(c.x, tx, 2.3 * dt);
                c.yaw = -Math.sign(c.x - prev) * 0.07;
                if (c.x === tx) { c.lane = c.targetLane; c.changing = false; c.blink = 0; c.yaw = 0; }
              }
            }
          }
        }
        c.z -= c.dir * c.speed * dt;

        const rel = P.z - c.z; // >0 — машина впереди игрока
        const behindLimit = c.dir > 0 && c.speed > P.v + 2 ? -220 : -70;
        if (rel < behindLimit || rel > 780 || (menu && rel < -260)) this.despawn(c);
      }
    }

    // Огни, тени и отражения — каждый кадр
    visuals(time, P) {
      const g = this.glow, pl = this.pool, st = this.streak, sh = this.shadow;
      g.begin(); pl.begin(); st.begin(); sh.begin();
      const blinkOn = Math.sin(time * 11) > 0;
      const siren = Math.sin(time * 14) > 0;
      for (const c of this.active) {
        const ry = (c.dir > 0 ? 0 : Math.PI) + c.yaw;
        c.root.position.set(c.x, 0, c.z);
        c.root.rotation.y = ry;
        const cs = Math.cos(ry), sn = Math.sin(ry);
        const W = (lx, lz) => [c.x + lx * cs + lz * sn, c.z - lx * sn + lz * cs];
        const sp = c.spec, L = c.L;
        sh.add(c.x, 0.018, c.z, c.W * 1.2, 1, L * 1.08, ry, 1, 1, 1);
        const facing = Math.cos(ry); // >0 — смотрит от камеры (видны задние фонари)
        if (facing > 0.2) {
          const k = c.braking || c.wreck ? 1.5 : 0.75;
          for (const [lx, ly] of sp.tail) { const p = W(lx, L / 2 + 0.2); g.add(p[0], ly, p[1], 1.2 * (c.braking ? 1.25 : 1), 1.2, 1, 0, k, 0.06 * k, 0.1 * k); }
          const p = W(0, L / 2 + 3); st.add(p[0], 0.03, p[1], c.W * 0.8, 1, 5, ry, 0.32, 0.02, 0.04);
        }
        if (facing < -0.2) {
          for (const [lx, ly] of sp.head) { const p = W(lx, -L / 2 - 0.25); g.add(p[0], ly, p[1], 2.6, 2.6, 1, 0, 1, 0.95, 0.85); }
          const p = W(0, -L / 2 - 9); pl.add(p[0], 0.03, p[1], 6, 1, 15, ry, 0.38, 0.36, 0.32);
          const q = W(0, -L / 2 - 4); st.add(q[0], 0.035, q[1], c.W * 1.1, 1, 8, ry, 0.42, 0.4, 0.35);
        } else {
          const p = W(0, -L / 2 - 8); pl.add(p[0], 0.03, p[1], 5, 1, 12, ry, 0.2, 0.19, 0.17);
        }
        if (c.blink && blinkOn) {
          const s = c.blink;
          const a = W(s * (c.W / 2 - 0.05), L / 2 + 0.1), b = W(s * (c.W / 2 - 0.05), -L / 2 - 0.1);
          g.add(a[0], sp.tail[0][1], a[1], 1.3, 1.3, 1, 0, 1, 0.55, 0.08);
          g.add(b[0], sp.head[0][1], b[1], 1.1, 1.1, 1, 0, 1, 0.55, 0.08);
        }
        if (c.type === 'police') {
          const a = W(-0.32, 0.0 + (L / 2 - 2.3)), b = W(0.32, L / 2 - 2.3);
          if (siren) g.add(a[0], 1.65, a[1], 3.2, 3.2, 1, 0, 1, 0.08, 0.12); else g.add(b[0], 1.65, b[1], 3.2, 3.2, 1, 0, 0.15, 0.35, 1);
          const q = W(0, 0);
          pl.add(q[0], 0.03, q[1], 9, 1, 9, 0, siren ? 0.45 : 0.05, 0.03, siren ? 0.06 : 0.45);
        }
        if (c.type === 'taxi') { const p = W(0, L / 2 - 2.2); g.add(p[0], 1.68, p[1], 1.4, 1.0, 1, 0, 0.8, 0.65, 0.25); }
        if (c.type === 'ramp') {
          const on = Math.sin(time * 7) > 0;
          const a = W(on ? -0.8 : 0.8, L / 2 - 8.1); g.add(a[0], 3.2, a[1], 2.6, 2.6, 1, 0, 1, 0.5, 0.05);
          const r = W(0, L / 2 - 1.2); g.add(r[0], 0.6, r[1], 4.5, 2.2, 1, 0, 0.6, 0.45, 0.05);
        }
        if (c.type === 'bus' || c.type === 'truck') {
          const p = W(0, 0); pl.add(p[0], 0.03, p[1], 5, 1, L * 0.9, ry, c.type === 'bus' ? 0.2 : 0.05, c.type === 'bus' ? 0.16 : 0.05, c.type === 'bus' ? 0.1 : 0.05);
        }
      }
      g.end(); pl.end(); st.end(); sh.end();
    }
  };
})();
