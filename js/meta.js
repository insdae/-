/* ПОЛНЫЙ ГАЗ — прогресс игрока: деньги, уровень, гараж, улучшения, карьера, задания, достижения */
'use strict';
(function () {
  const G = window.G;

  // ---------- Справочники ----------
  G.PRICES = { vortex: 0, falco: 10000, kaiju: 18000, tempesta: 28000, nova: 40000, raptor: 60000 };
  const TIER = { vortex: 1, falco: 1.1, kaiju: 1.2, tempesta: 1.35, nova: 1.5, raptor: 1.7 };
  G.UPS = [
    { id: 'eng', name: 'Двигатель', hint: 'скорость и разгон' },
    { id: 'nos', name: 'Нитро', hint: 'запас и зарядка' },
    { id: 'hand', name: 'Подвеска', hint: 'управляемость' },
    { id: 'arm', name: 'Броня', hint: 'меньше урона' },
  ];
  const UP_COST = [1000, 2000, 3500, 5500, 8000];
  G.UP_MAX = UP_COST.length;
  G.upCost = (carId, lvl) => (lvl >= G.UP_MAX ? 0 : Math.round((UP_COST[lvl] * (TIER[carId] || 1)) / 50) * 50);

  // Этапы карьеры: zone — где стартуем, dist — до финиша (м), goal — главное условие
  G.STAGES = [
    { name: 'Первая ночь', zone: 'city', dist: 1500, goal: { t: 'finish' }, reward: 1000, dens: 0.75, stars: [4000, 9000] },
    { name: 'Впритык', zone: 'city', dist: 2000, goal: { t: 'near', n: 8 }, reward: 1400 },
    { name: 'Встречка', zone: 'beach', dist: 2000, goal: { t: 'onc', n: 8 }, reward: 1600 },
    { name: 'Прыжок веры', zone: 'city', dist: 2500, goal: { t: 'jump', n: 2 }, reward: 1800, ramps: 1 },
    { name: 'Гонка с часами', zone: 'bridge', dist: 3000, goal: { t: 'time', n: 62 }, reward: 2000 },
    { name: 'Комбо-мастер', zone: 'beach', dist: 2500, goal: { t: 'combo', n: 5 }, reward: 2200 },
    { name: 'Без царапин', zone: 'tunnel', dist: 2000, goal: { t: 'clean' }, reward: 2400, dens: 1.15 },
    { name: 'Бочка', zone: 'city', dist: 3000, goal: { t: 'roll', n: 1 }, reward: 2600, ramps: 1 },
    { name: 'Скорость света', zone: 'bridge', dist: 3000, goal: { t: 'speed', n: 340 }, reward: 2800 },
    { name: 'Сквозь поток', zone: 'city', dist: 3500, goal: { t: 'near', n: 25 }, reward: 3200, dens: 1.3 },
    { name: 'Ночной экспресс', zone: 'beach', dist: 4000, goal: { t: 'time', n: 72 }, reward: 3600 },
    { name: 'Полёт над заливом', zone: 'bridge', dist: 4000, goal: { t: 'jump', n: 4 }, reward: 4000, ramps: 1 },
    { name: 'Встречный ветер', zone: 'tunnel', dist: 4000, goal: { t: 'onc', n: 22 }, reward: 4500 },
    { name: 'Король комбо', zone: 'city', dist: 4500, goal: { t: 'combo', n: 10 }, reward: 5000, dens: 1.2 },
    { name: 'Полный газ', zone: 'city', dist: 6000, goal: { t: 'time', n: 98 }, reward: 8000, dens: 1.2 },
  ];
  G.STAGES.forEach((s, i) => {
    s.i = i;
    if (!s.stars) s.stars = [Math.round((s.dist * 3.5) / 500) * 500, Math.round((s.dist * 8) / 500) * 500];
  });
  G.ZONE_RU = { city: 'Даунтаун', beach: 'Океан-драйв', bridge: 'Мост через залив', tunnel: 'Тоннель' };

  const plural = (n, f) => {
    const a = Math.abs(Math.floor(n)) % 100, b = a % 10;
    return a > 10 && a < 20 ? f[2] : b > 1 && b < 5 ? f[1] : b === 1 ? f[0] : f[2];
  };
  G.plural = plural;
  const RAZ = ['раз', 'раза', 'раз'];
  const num = (n) => Math.floor(n).toLocaleString('ru-RU');

  // Текст условия этапа
  G.goalText = (g) => {
    switch (g.t) {
      case 'finish': return 'Доберись до финиша';
      case 'near': return `Сделай ${g.n} близких проездов`;
      case 'onc': return `Проедь ${g.n} с по встречке`;
      case 'jump': return `Прыгни с трамплина ${g.n} ${plural(g.n, RAZ)}`;
      case 'roll': return g.n === 1 ? 'Сделай бочку в воздухе' : `Сделай ${g.n} бочки`;
      case 'combo': return `Подними комбо до ×${g.n}`;
      case 'clean': return 'Доедь без единого удара';
      case 'speed': return `Разгонись до ${g.n} км/ч`;
      case 'time': return `Доберись до финиша за ${g.n} с`;
    }
    return '';
  };
  // Прогресс условия: { cur, n, ok, txt } по статистике заезда
  G.goalState = (g, r) => {
    const f1 = (v) => v.toFixed(1).replace('.', ',');
    switch (g.t) {
      case 'finish': return { ok: true, txt: '' };
      case 'near': return { ok: r.near >= g.n, txt: `БЛИЗКО ${Math.min(r.near, g.n)}/${g.n}`, k: r.near / g.n };
      case 'onc': return { ok: r.oncT >= g.n, txt: `ВСТРЕЧКА ${f1(Math.min(r.oncT, g.n))}/${g.n} с`, k: r.oncT / g.n };
      case 'jump': return { ok: r.jumps >= g.n, txt: `ПРЫЖКИ ${Math.min(r.jumps, g.n)}/${g.n}`, k: r.jumps / g.n };
      case 'roll': return { ok: r.rolls >= g.n, txt: `БОЧКИ ${Math.min(r.rolls, g.n)}/${g.n}`, k: r.rolls / g.n };
      case 'combo': return { ok: r.maxCombo >= g.n, txt: `КОМБО ×${Math.min(r.maxCombo, g.n)}/×${g.n}`, k: r.maxCombo / g.n };
      case 'clean': return { ok: r.hits === 0, txt: r.hits === 0 ? 'БЕЗ УДАРОВ' : 'УДАР!', k: r.hits === 0 ? 1 : 0 };
      case 'speed': return { ok: r.top >= g.n, txt: `СКОРОСТЬ ${Math.min(Math.round(r.top), g.n)}/${g.n}`, k: r.top / g.n };
      case 'time': return { ok: true, txt: '' };
    }
    return { ok: true, txt: '' };
  };

  // Ежедневные задания
  const DAILY = [
    { id: 'near', txt: (n) => `Сделай ${n} близких проездов`, ns: [15, 25, 40], r: [600, 900, 1300] },
    { id: 'tight', txt: (n) => `Проскочи впритык ${n} ${plural(n, RAZ)}`, ns: [5, 10, 16], r: [700, 1000, 1400] },
    { id: 'over', txt: (n) => `Обгони ${n} машин`, ns: [60, 120, 200], r: [500, 800, 1200] },
    { id: 'onc', txt: (n) => `Проедь ${n} с по встречке`, ns: [20, 40, 60], r: [600, 900, 1300] },
    { id: 'jump', txt: (n) => `Прыгни с трамплина ${n} ${plural(n, RAZ)}`, ns: [2, 4, 6], r: [600, 900, 1300] },
    { id: 'roll', txt: (n) => (n === 1 ? 'Сделай бочку в воздухе' : `Сделай ${n} бочки`), ns: [1, 2, 3], r: [800, 1200, 1700] },
    { id: 'dist', txt: (n) => `Проедь ${n} км`, ns: [5, 10, 15], r: [500, 800, 1200] },
    { id: 'coins', txt: (n) => `Собери ${n} монет`, ns: [40, 80, 130], r: [500, 800, 1200] },
    { id: 'score', txt: (n) => `Набери ${num(n)} очков за один заезд`, ns: [20000, 40000, 70000], r: [700, 1100, 1600], single: true },
    { id: 'combo', txt: (n) => `Подними комбо до ×${n}`, ns: [5, 7, 10], r: [600, 900, 1400], single: true },
    { id: 'stage', txt: (n) => `Пройди ${n} ${plural(n, ['этап', 'этапа', 'этапов'])} карьеры`, ns: [1, 2, 3], r: [700, 1100, 1500] },
  ];
  const DAILY_BONUS = [300, 500, 800, 1200, 1600, 2200, 3000];

  // Достижения
  G.ACH = [
    { id: 'first', name: 'Первый заезд', txt: 'Заверши любой заезд', r: 300, ok: (p) => p.totals.runs >= 1 },
    { id: 'tight100', name: 'Нервы из стали', txt: 'Проскочи впритык 100 раз', r: 1500, ok: (p) => p.totals.tight >= 100 },
    { id: 'near1000', name: 'Мастер близких', txt: '1 000 близких проездов', r: 4000, ok: (p) => p.totals.near >= 1000 },
    { id: 'roll10', name: 'Каскадёр', txt: 'Сделай 10 бочек', r: 2500, ok: (p) => p.totals.rolls >= 10 },
    { id: 'jump25', name: 'Лётчик', txt: 'Прыгни с трамплина 25 раз', r: 2000, ok: (p) => p.totals.jumps >= 25 },
    { id: 'v400', name: '400 км/ч', txt: 'Разгонись до 400 км/ч', r: 3000, ok: (p) => p.totals.top >= 400 },
    { id: 'km100', name: 'Марафонец', txt: 'Проедь 100 км', r: 5000, ok: (p) => p.totals.dist >= 100000 },
    { id: 'combo10', name: 'Комбо ×10', txt: 'Подними комбо до максимума', r: 2000, ok: (p) => p.totals.maxCombo >= 10 },
    { id: 'coins1000', name: 'Монетка к монетке', txt: 'Собери 1 000 монет', r: 2000, ok: (p) => p.totals.coins >= 1000 },
    { id: 'tune', name: 'Тюнинг', txt: 'Прокачай любой узел до максимума', r: 2000, ok: (p) => Object.values(p.up).some((u) => u.some((l) => l >= G.UP_MAX)) },
    { id: 'cars3', name: 'Коллекционер', txt: 'Собери 3 машины в гараже', r: 3000, ok: (p) => p.owned.length >= 3 },
    { id: 'cars6', name: 'Весь гараж', txt: 'Собери все 6 машин', r: 10000, ok: (p) => p.owned.length >= 6 },
    { id: 'stars30', name: 'Звезда района', txt: 'Набери 30 звёзд в карьере', r: 5000, ok: (p) => G.Meta.starsTotal() >= 30 },
    { id: 'career', name: 'Легенда ночного города', txt: 'Пройди все этапы карьеры', r: 15000, ok: (p) => p.stars.filter((s) => s > 0).length >= G.STAGES.length },
  ];

  // ---------- Профиль ----------
  const KEY = 'pg_profile';
  const dayNum = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);
  function fresh() {
    let oldBest = 0;
    try { oldBest = JSON.parse(localStorage.getItem('pg_best')) || 0; } catch (e) { /* нет хранилища */ }
    return {
      v: 1, money: 1500, xp: 0, lvl: 1,
      owned: ['vortex'], up: {}, stars: [],
      best: { endless: oldBest, time: 0 },
      totals: { runs: 0, dist: 0, near: 0, tight: 0, over: 0, rolls: 0, jumps: 0, top: 0, maxCombo: 0, coins: 0 },
      daily: null, bonus: { day: -1, streak: -1 }, ach: {},
    };
  }
  function load() {
    let p = null;
    try { p = JSON.parse(localStorage.getItem(KEY)); } catch (e) { p = null; }
    const f = fresh();
    if (!p || typeof p !== 'object') return f;
    for (const k in f) if (p[k] == null) p[k] = f[k];
    p.totals = Object.assign(f.totals, p.totals);
    p.best = Object.assign(f.best, p.best);
    if (!p.owned.includes('vortex')) p.owned.unshift('vortex');
    return p;
  }

  const Meta = {
    p: load(),
    save() { try { localStorage.setItem(KEY, JSON.stringify(this.p)); } catch (e) { /* нет хранилища */ } },
    xpNeed(l) { return 600 + 400 * (l - 1); },
    ups(id) { const p = this.p; if (!p.up[id]) p.up[id] = [0, 0, 0, 0]; return p.up[id]; },
    owns(id) { return this.p.owned.includes(id); },
    starsTotal() { return this.p.stars.reduce((a, b) => a + (b || 0), 0); },
    unlocked(i) { return i === 0 || (this.p.stars[i - 1] || 0) > 0; },
    buyCar(id) {
      const pr = G.PRICES[id] || 0;
      if (this.owns(id) || this.p.money < pr) return false;
      this.p.money -= pr; this.p.owned.push(id); this.save();
      return true;
    },
    buyUp(id, k) {
      const u = this.ups(id), cost = G.upCost(id, u[k]);
      if (!cost || this.p.money < cost) return false;
      this.p.money -= cost; u[k]++; this.save();
      return true;
    },

    // ежедневные задания — три штуки, свои на каждый день
    daily() {
      const p = this.p, d = dayNum();
      if (!p.daily || p.daily.day !== d) {
        const rnd = G.mulberry(d * 7919 + 13);
        const pool = DAILY.slice();
        const tasks = [];
        for (let i = 0; i < 3; i++) {
          const t = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
          const lv = Math.min(2, Math.floor(rnd() * 3));
          tasks.push({ id: t.id, n: t.ns[lv], r: t.r[lv], prog: 0, claimed: false });
        }
        p.daily = { day: d, tasks };
        this.save();
      }
      return p.daily.tasks.map((t) => {
        const def = DAILY.find((x) => x.id === t.id);
        return Object.assign({}, t, { txt: def ? def.txt(t.n) : '', done: t.prog >= t.n });
      });
    },
    claimDaily(i) {
      const t = this.p.daily && this.p.daily.tasks[i];
      if (!t || t.claimed || t.prog < t.n) return 0;
      t.claimed = true; this.p.money += t.r; this.save();
      return t.r;
    },
    // ежедневный бонус за вход
    bonusState() {
      const b = this.p.bonus, d = dayNum();
      if (b.day === d) return null;
      const streak = b.day === d - 1 ? (b.streak + 1) % DAILY_BONUS.length : 0;
      return { streak, amount: DAILY_BONUS[streak], all: DAILY_BONUS };
    },
    claimBonus() {
      const s = this.bonusState();
      if (!s) return 0;
      this.p.bonus = { day: dayNum(), streak: s.streak };
      this.p.money += s.amount; this.save();
      return s.amount;
    },
    achList() {
      return G.ACH.map((a) => ({ id: a.id, name: a.name, txt: a.txt, r: a.r, done: a.ok(this.p), claimed: !!this.p.ach[a.id] }));
    },
    claimAch(id) {
      const a = G.ACH.find((x) => x.id === id);
      if (!a || this.p.ach[id] || !a.ok(this.p)) return 0;
      this.p.ach[id] = true; this.p.money += a.r; this.save();
      return a.r;
    },
    readyCount() {
      return this.daily().filter((t) => t.done && !t.claimed).length + this.achList().filter((a) => a.done && !a.claimed).length + (this.bonusState() ? 1 : 0);
    },

    // итог заезда: деньги, опыт, звёзды, задания
    finishRun(r) {
      const p = this.p, out = { lines: [], money: 0, xp: 0, lvlUps: [], newStars: 0, tasks: [], record: false };
      const add = (label, v) => { if (v > 0) { out.lines.push([label, v]); out.money += v; } };
      add('Очки → кредиты', Math.floor(r.score / 20));
      add('Монеты на дороге', r.coins * 10);
      if (r.mode === 'career' && r.passed) {
        const st = G.STAGES[r.stage];
        const was = p.stars[r.stage] || 0;
        const got = 1 + (r.score >= st.stars[0] ? 1 : 0) + (r.score >= st.stars[1] ? 1 : 0);
        out.stars = got;
        if (got > was) { out.newStars = got - was; p.stars[r.stage] = got; }
        add(was ? 'Повтор этапа' : 'Награда за этап', was ? Math.round(st.reward * 0.25) : st.reward);
        if (out.newStars && was) add('Новые звёзды', out.newStars * 500);
      }
      if (r.mode === 'endless' || r.mode === 'time') {
        if (r.score > (p.best[r.mode] || 0)) { out.record = p.best[r.mode] > 0; p.best[r.mode] = Math.floor(r.score); }
      }
      p.money += out.money;

      // статистика за всё время
      const T = p.totals, s = r.stats;
      T.runs++; T.dist += r.dist; T.near += s.near; T.tight += s.tight; T.over += s.over; T.rolls += s.rolls; T.jumps += s.jumps;
      T.top = Math.max(T.top, r.top); T.maxCombo = Math.max(T.maxCombo, s.maxCombo); T.coins += r.coins;

      // задания дня
      this.daily();
      for (const t of p.daily.tasks) {
        if (t.prog >= t.n) continue;
        const before = t.prog;
        switch (t.id) {
          case 'near': t.prog += s.near; break;
          case 'tight': t.prog += s.tight; break;
          case 'over': t.prog += s.over; break;
          case 'onc': t.prog += Math.floor(s.oncT); break;
          case 'jump': t.prog += s.jumps; break;
          case 'roll': t.prog += s.rolls; break;
          case 'dist': t.prog = Math.round((t.prog + r.dist / 1000) * 10) / 10; break;
          case 'coins': t.prog += r.coins; break;
          case 'score': t.prog = Math.max(t.prog, Math.floor(r.score)); break;
          case 'combo': t.prog = Math.max(t.prog, s.maxCombo); break;
          case 'stage': if (r.mode === 'career' && r.passed) t.prog += 1; break;
        }
        t.prog = Math.min(t.prog, t.n);
        if (before < t.n && t.prog >= t.n) { const d = DAILY.find((x) => x.id === t.id); out.tasks.push(d ? d.txt(t.n) : ''); }
      }

      // опыт и уровень
      out.xp = Math.floor(r.score / 40) + Math.floor(r.dist / 20) + (r.passed ? 200 : 0);
      out.xpFrom = { lvl: p.lvl, xp: p.xp };
      p.xp += out.xp;
      while (p.xp >= this.xpNeed(p.lvl)) {
        p.xp -= this.xpNeed(p.lvl);
        p.lvl++;
        const bonus = 500 + 250 * p.lvl;
        p.money += bonus; out.money += bonus;
        out.lvlUps.push({ lvl: p.lvl, bonus });
      }
      this.save();
      return out;
    },
  };
  G.Meta = Meta;
})();
