import * as THREE from 'three';
import { ICONS } from './icons.js';
import { VEHICLES } from '../vehicles/VehicleModels.js';
import { DISASTERS } from '../disasters/Disasters.js';
import { CAM_NAMES } from '../camera/CameraController.js';
import { HALF } from '../world/constants.js';
import { fmtInt, clamp } from '../core/utils.js';
import { DEFAULT_SETTINGS } from '../core/Game.js';

const DISTRICT_NAMES = {
  historic: 'Исторический центр', roundsq: 'Круглая площадь', panel: 'Спальный микрорайон', commercial: 'Деловой квартал',
  industrial: 'Промзона', private: 'Частный сектор', valley: 'Подол', eastbank: 'Левый берег', outskirts: 'Окраина',
  slope: 'Ивановая гора', rail: 'Вокзал',
};

function h(tag, cls = '', html = '') {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

export class UI {
  constructor(game) {
    this.game = game;
    this.root = document.getElementById('ui');
    this.state = 'menu';
    this.panel = null;
    this.armed = null;
    this.intensity = 0.6;
    this.thumbs = null;
    this.hudT = 0;
    this.tipT = 0;
    this.mapT = 0;
    this.toasts = h('div', 'toasts passthrough');
    this.root.appendChild(this.toasts);
    game.onAfterUpdate = (dt, rawDt) => this.frame(dt, rawDt);
    this._buildMapBase();
  }

  // ================================================================ main menu
  showMainMenu() {
    this.state = 'menu';
    this.clearScreen();
    const g = this.game;
    g.cameraCtl.menuOrbit = true;
    g.input.enabled = false;
    const scr = h('div', 'menu-screen');
    const col = h('div', 'menu-col');
    col.appendChild(h('div', 'logo', 'ПОЛТАВА <span>SMASH</span>'));
    col.appendChild(h('div', 'menu-tag', 'Огромная песочница разрушений в открытом мире. Полтава — от Круглой площади и Белой беседки до Подола и Левого берега. Стихии, техника, полная свобода.'));
    const btns = h('div', 'menu-btns');
    const mb = (label, icon, fn, primary = false) => {
      const b = h('button', 'menu-btn' + (primary ? ' primary' : ''), `${ICONS[icon]}<span>${label}</span>`);
      b.onclick = () => { g.audio.init(); fn(); };
      btns.appendChild(b);
      return b;
    };
    mb('ИГРАТЬ', 'play', () => this.startPlay(), true);
    mb('ТРАНСПОРТ', 'car', () => this.openGallery('vehicles'));
    mb('КАТАСТРОФЫ', 'storm', () => this.openGallery('disasters'));
    mb('НАСТРОЙКИ', 'gear', () => this.openSettings());
    mb('СБРОС ГОРОДА', 'reset', () => this.confirm('Восстановить город полностью? Все разрушения, техника и катастрофы будут удалены.', () => { g.resetCity(); this.toast('Город восстановлен'); }));
    col.appendChild(btns);
    col.appendChild(h('div', 'menu-foot', '<span class="flag"></span>Город вдохновлён реальной Полтавой. Все объекты созданы процедурно.<br>Совет: нажмите <span class="kbd">F1</span> в игре, чтобы увидеть управление.'));
    scr.appendChild(col);
    this.root.appendChild(scr);
    this.menuEl = scr;
  }

  clearScreen() {
    for (const c of [...this.root.children]) if (c !== this.toasts) c.remove();
    this.panel = null;
    this.hud = null;
  }

  startPlay(then = null) {
    const g = this.game;
    this.clearScreen();
    this.state = 'play';
    g.input.enabled = true;
    const c = g.cameraCtl;
    if (c.menuOrbit) {
      c.menuOrbit = false;
      c.fromPos.copy(g.camera.position);
      c.fromQuat.copy(g.camera.quaternion);
      c.blend = 0;
      c.mode = 'top';
      c.target.set(30, 0, 60);
      c.dist = c.distT = 700;
      c.yaw = c.yawT = -0.55;
      c.pitch = c.pitchT = 0.85;
    }
    g.paused = false;
    this.buildHUD();
    if (then) then();
    if (!this.welcomed) {
      this.welcomed = true;
      this.toast('Добро пожаловать в Полтаву! B — катастрофы, V — транспорт, F1 — управление');
    }
  }

  // ================================================================ HUD
  buildHUD() {
    const g = this.game;
    const hud = h('div', 'hud');
    this.hud = hud;
    // stats
    const tl = h('div', 'top-left');
    const stats = h('div', 'glass stats');
    stats.innerHTML = `<h4>Разрушения</h4>
      <div class="stat-big" data-s="uah">0 ₴</div>
      <div class="meter"><i data-s="meter"></i></div>
      <div class="stat-row" style="margin-top:8px"><span>Разрушено зданий</span><b data-s="destroyed">0</b></div>
      <div class="stat-row"><span>Повреждено</span><b data-s="damaged">0</b></div>
      <div class="stat-row"><span>Обломков</span><b data-s="debris">0</b></div>
      <div class="stat-row"><span>Пожаров</span><b data-s="fires">0</b></div>
      <div class="stat-row"><span>Взрывов</span><b data-s="explosions">0</b></div>
      <div class="stat-row"><span>Техники уничтожено</span><b data-s="veh">0</b></div>
      <div class="stat-row"><span>Деревьев повалено</span><b data-s="trees">0</b></div>`;
    tl.appendChild(stats);
    this.statEls = {};
    stats.querySelectorAll('[data-s]').forEach((e) => (this.statEls[e.dataset.s] = e));
    hud.appendChild(tl);

    // top center: time
    const tc = h('div', 'top-center glass');
    const pauseB = h('button', 'btn icon', ICONS.pause);
    pauseB.title = 'Пауза симуляции (P)';
    pauseB.onclick = () => this.togglePauseSim();
    this.pauseSimBtn = pauseB;
    tc.appendChild(pauseB);
    const clock = h('div', 'clock', '12:00');
    clock.style.cursor = 'pointer';
    clock.title = 'Время суток';
    clock.onclick = () => this.togglePanel('time');
    this.clockEl = clock;
    tc.appendChild(clock);
    const seg = h('div', 'seg');
    for (const sp of [0.25, 0.5, 1, 2]) {
      const b = h('button', sp === 1 ? 'on' : '', `${sp}×`);
      b.title = 'Скорость времени';
      b.onclick = () => { g.timeScale = sp; g.paused = false; this._syncTime(); };
      b.dataset.sp = sp;
      seg.appendChild(b);
    }
    this.speedSeg = seg;
    tc.appendChild(seg);
    hud.appendChild(tc);

    // top right: camera + minimap
    const tr = h('div', 'top-right');
    const cams = h('div', 'cam-modes glass');
    this.camBtns = {};
    const camDefs = [['top', 'camTop', '1'], ['third', 'camThird', '2'], ['first', 'camFirst', '3'], ['free', 'camFree', '4']];
    for (const [m, ic, k] of camDefs) {
      const b = h('button', '', `${ICONS[ic]}<span>${CAM_NAMES[m]}</span><span class="k">${k}</span>`);
      b.onclick = () => this.setCam(m);
      this.camBtns[m] = b;
      cams.appendChild(b);
    }
    tr.appendChild(cams);
    const mm = h('div', 'minimap glass');
    const mc = document.createElement('canvas');
    mc.width = 440; mc.height = 440;
    mm.appendChild(mc);
    const ml = h('div', 'mm-label', '');
    mm.appendChild(ml);
    this.mmLabel = ml;
    mc.onclick = (e) => {
      const r = mc.getBoundingClientRect();
      const u = (e.clientX - r.left) / r.width - 0.5, v = (e.clientY - r.top) / r.height - 0.5;
      const f = g.cameraCtl.focus;
      this.flyTo(f.x + u * this.mmRange, f.z + v * this.mmRange);
    };
    tr.appendChild(mm);
    this.mmCanvas = mc;
    hud.appendChild(tr);
    this.fpsEl = h('div', 'fps', '');
    hud.appendChild(this.fpsEl);

    // left tool bar
    const lb = h('div', 'left-bar glass');
    const tb = (id, icon, label, fn, key) => {
      const b = h('button', '', `${ICONS[icon]}<span>${label}</span>`);
      b.title = `${label}${key ? ' (' + key + ')' : ''}`;
      b.onclick = fn;
      b.dataset.id = id;
      lb.appendChild(b);
      return b;
    };
    this.barBtns = {
      disasters: tb('disasters', 'storm', 'Стихии', () => this.togglePanel('disasters'), 'B'),
      vehicles: tb('vehicles', 'car', 'Транспорт', () => this.togglePanel('vehicles'), 'V'),
      walk: tb('walk', 'walk', 'Пешком', () => this.toggleWalk(), 'E'),
      map: tb('map', 'map', 'Карта', () => this.openMap(), 'M'),
      time: tb('time', 'clock', 'Время', () => this.togglePanel('time'), 'T'),
    };
    lb.appendChild(h('div', 'sep'));
    tb('reset', 'reset', 'Сброс', () => this.confirm('Сбросить город? Все разрушения будут восстановлены.', () => { g.resetCity(); this.toast('Город восстановлен'); this.closePanel(); }));
    tb('settings', 'gear', 'Опции', () => this.openSettings());
    tb('help', 'help', 'Помощь', () => this.openHelp(), 'F1');
    tb('pause', 'pause', 'Меню', () => this.openPause(), 'Esc');
    hud.appendChild(lb);

    // bottom help, vehicle hud, crosshair, tooltip
    this.helpEl = h('div', 'bottom-help glass passthrough');
    hud.appendChild(this.helpEl);
    this.vhud = h('div', 'vehicle-hud glass');
    this.vhud.style.display = 'none';
    hud.appendChild(this.vhud);
    this.cross = h('div', 'crosshair passthrough');
    this.cross.style.display = 'none';
    hud.appendChild(this.cross);
    this.tip = h('div', 'tooltip glass passthrough');
    this.tip.style.display = 'none';
    hud.appendChild(this.tip);
    this.placeHint = h('div', 'place-hint glass passthrough');
    this.placeHint.style.display = 'none';
    hud.appendChild(this.placeHint);
    this.prompt = h('div', 'prompt glass passthrough');
    this.prompt.style.display = 'none';
    hud.appendChild(this.prompt);
    this.root.appendChild(hud);
    this._syncCam();
    this._syncHelp();
    this.onVehicleChanged(g.vehicles.player);
  }

  setCam(m) {
    const g = this.game;
    if (g.walker?.active) {
      if (m === 'first' || m === 'third') { g.walker.view = m; if (m === 'third') g.input.unlock(); this._syncCam(); return; }
      g.walker.exit();
    }
    if ((m === 'third' || m === 'first') && !g.cameraCtl.follow) {
      this.toast('Сначала выберите транспорт (V) — камера следует за ним', 'warn');
      return;
    }
    g.cameraCtl.setMode(m);
    this._syncCam();
    this._syncHelp();
  }

  _syncCam() {
    if (!this.camBtns) return;
    const c = this.game.cameraCtl;
    const w = this.game.walker?.active;
    for (const m in this.camBtns) {
      this.camBtns[m].classList.toggle('on', w ? this.game.walker.view === m : c.mode === m);
      this.camBtns[m].disabled = (m === 'third' || m === 'first') && !c.follow && !w;
    }
  }

  _syncTime() {
    const g = this.game;
    if (!this.speedSeg) return;
    for (const b of this.speedSeg.children) b.classList.toggle('on', !g.paused && parseFloat(b.dataset.sp) === g.timeScale);
    this.pauseSimBtn.classList.toggle('active', g.paused);
    this.pauseSimBtn.innerHTML = g.paused ? ICONS.play : ICONS.pause;
  }

  togglePauseSim() {
    this.game.paused = !this.game.paused;
    this._syncTime();
    this.toast(this.game.paused ? 'Симуляция на паузе (камера свободна)' : 'Симуляция продолжается');
  }

  _syncHelp() {
    if (!this.helpEl) return;
    const g = this.game;
    const c = g.cameraCtl;
    const v = g.vehicles.player;
    const K = (k) => `<span class="kbd">${k}</span>`;
    let items = [];
    if (g.walker?.active) {
      items = [`${K('W A S D')} идти`, `${K('Shift')} бег`, `${K('Пробел')} прыжок`, `${K('ПКМ')} обзор`, `${K('E')} войти/выйти/лифт`, `${K('Esc')} меню`];
    } else if (c.mode === 'top') {
      items = [`${K('W A S D')} перемещение`, `${K('←')} ${K('→')} / ${K('ПКМ')} поворот`, `${K('Колесо')} масштаб`, `${K('СКМ')} сдвиг`, `${K('ЛКМ')} ${this.armed ? 'запустить' : 'инфо'}`, `${K('B')} стихии`, `${K('V')} транспорт`];
    } else if (c.mode === 'free') {
      items = [`${K('W A S D')} полёт`, `${K('Пробел')}/${K('C')} вверх/вниз`, `${K('Shift')} быстрее`, `${K('ПКМ')} обзор`, `${K('1')} вид сверху`];
    } else if (v) {
      if (v.def.cat === 'plane') items = [`${K('W')}/${K('S')} тангаж`, `${K('A')}/${K('D')} крен`, `${K('Q')}/${K('E')} рыскание`, `${K('Shift')}/${K('Z')} тяга`, `${K('F')}/${K('ЛКМ')} огонь`, `${K('G')} доп. оружие`, `${K('R')} сброс`];
      else if (v.def.cat === 'heli') items = [`${K('W')}/${K('S')} вперёд/назад`, `${K('A')}/${K('D')} поворот`, `${K('Q')}/${K('E')} боком`, `${K('Пробел')}/${K('Shift')} высота`, `${K('F')}/${K('ЛКМ')} ракеты`, `${K('G')} пулемёт`];
      else items = [`${K('W')}/${K('S')} газ/тормоз`, `${K('A')}/${K('D')} руль`, `${K('Пробел')} ручник`, v.def.weapon ? `${K('F')}/${K('ЛКМ')} огонь` : null, v.def.siren ? `${K('H')} сирена` : null, `${K('R')} перевернуть`, `${K('Tab')} след. машина`, `${K('X')} выйти`].filter(Boolean);
      items.push(`${K('ПКМ')} камера`);
    }
    this.helpEl.innerHTML = items.map((s) => `<span>${s}</span>`).join('');
  }

  onVehicleChanged(v) {
    this._syncCam();
    this._syncHelp();
    if (!this.vhud) return;
    this.vhud.style.display = v ? '' : 'none';
    if (this.panel === 'vehicles') this.renderPanel();
  }

  // ================================================================ panels
  togglePanel(name) {
    if (this.panel === name) this.closePanel();
    else this.openPanel(name);
  }
  openPanel(name) {
    this.closePanel();
    this.panel = name;
    const p = h('div', 'panel glass');
    this.panelEl = p;
    this.hud.appendChild(p);
    this.hud.classList.add('panel-open');
    for (const k in this.barBtns) this.barBtns[k].classList.toggle('on', k === name);
    this.renderPanel();
  }
  closePanel() {
    if (this.panelEl) this.panelEl.remove();
    this.panelEl = null;
    this.panel = null;
    this.hud?.classList.remove('panel-open');
    if (this.barBtns) for (const k in this.barBtns) this.barBtns[k].classList.remove('on');
  }

  renderPanel() {
    const p = this.panelEl;
    if (!p) return;
    p.innerHTML = '';
    const head = h('div', 'panel-head');
    const body = h('div', 'panel-body');
    const close = h('button', 'close', '×');
    close.onclick = () => this.closePanel();
    if (this.panel === 'disasters') { head.appendChild(h('h3', '', 'Стихии и удары')); this._disasterPanel(body); }
    else if (this.panel === 'vehicles') { head.appendChild(h('h3', '', 'Транспорт')); this._vehiclePanel(body); }
    else if (this.panel === 'time') { head.appendChild(h('h3', '', 'Время и погода')); this._timePanel(body); }
    head.appendChild(close);
    p.appendChild(head);
    p.appendChild(body);
  }

  _disasterPanel(body) {
    const g = this.game;
    this.dTab = this.dTab || 'natural';
    const tabs = h('div', 'tabs');
    for (const [id, label] of [['natural', 'Стихийные бедствия'], ['strike', 'Удары']]) {
      const b = h('button', this.dTab === id ? 'on' : '', label);
      b.onclick = () => { this.dTab = id; this.renderPanel(); };
      tabs.appendChild(b);
    }
    body.appendChild(tabs);
    const row = h('div', 'slider-row');
    row.innerHTML = `<label>Интенсивность</label><input type="range" min="5" max="100" value="${Math.round(this.intensity * 100)}"><span class="val">${Math.round(this.intensity * 100)}%</span>`;
    const inp = row.querySelector('input');
    inp.oninput = () => { this.intensity = inp.value / 100; row.querySelector('.val').textContent = inp.value + '%'; };
    body.appendChild(row);
    const grid = h('div', 'grid');
    const colors = { tornado: '#9aa3ad', quake: '#c9a36b', flood: '#3fa7ff', tsunami: '#1fb4c9', volcano: '#ff6b35', meteors: '#ffb703', asteroid: '#ff8c42', lightning: '#b8c4ff', hurricane: '#7fd1ff', wildfire: '#ff5533', blizzard: '#e8f1ff', sandstorm: '#d9a35b', hail: '#c8e3ff', bomb: '#ff6b6b', missile: '#ffa94d', cluster: '#ff8787', mega: '#ffd43b', gravity: '#b197fc' };
    for (const d of DISASTERS.filter((x) => x.kind === this.dTab)) {
      const c = h('div', 'card' + (this.armed === d.id ? ' on' : ''));
      c.title = d.desc;
      c.innerHTML = `<div class="ico" style="color:${colors[d.id]};background:${colors[d.id]}22">${ICONS[d.id]}</div><div>${d.name}</div><small>${d.place ? 'укажите место' : 'на весь город'}</small>`;
      c.onclick = () => {
        if (d.place) {
          this.armed = this.armed === d.id ? null : d.id;
          this.renderPanel();
          this._syncHelp();
          if (this.armed && g.cameraCtl.mode !== 'top') this.toast('Подсказка: место удобно выбирать в режиме «Сверху» (1)');
        } else {
          g.disasters.start(d.id, null, this.intensity);
          this.renderPanel();
        }
      };
      grid.appendChild(c);
    }
    body.appendChild(grid);
    if (this.armed) {
      const def = DISASTERS.find((x) => x.id === this.armed);
      const go = h('button', 'btn primary', `Запустить «${def.name}» в центре экрана`);
      go.style.marginTop = '10px';
      go.style.width = '100%';
      go.style.justifyContent = 'center';
      go.onclick = () => this._launchArmed(this._screenCenterPoint());
      body.appendChild(go);
    }
    body.appendChild(h('div', 'hint-line', this.armed ? 'Кликните ЛКМ по карте, чтобы выбрать место. Можно запускать несколько катастроф одновременно.' : 'Выберите бедствие. Несколько катастроф могут идти одновременно.'));
    const act = h('div', 'active-list');
    this.activeListEl = act;
    body.appendChild(act);
    this._renderActive();
  }

  _renderActive() {
    const el = this.activeListEl;
    if (!el || !el.isConnected) return;
    const g = this.game;
    const list = g.disasters.active.filter((d) => d.def.kind === 'natural');
    const key = list.map((d) => d.def.id + Math.round(d.progress * 20)).join(',');
    if (key === this._activeKey) return;
    this._activeKey = key;
    el.innerHTML = '';
    if (!list.length) return;
    el.appendChild(h('div', 'hint-line', '<b>Активные:</b>'));
    for (const d of list) {
      const it = h('div', 'active-item');
      it.innerHTML = `<span>${d.def.name}</span><div class="bar"><i style="width:${Math.round(d.progress * 100)}%"></i></div>`;
      const b = h('button', '', 'Стоп');
      b.onclick = () => { d.stop(); this._activeKey = ''; };
      it.appendChild(b);
      el.appendChild(it);
    }
    const all = h('button', 'btn danger', 'Остановить все');
    all.style.marginTop = '4px';
    all.onclick = () => { g.disasters.stopAll(); this._activeKey = ''; };
    el.appendChild(all);
  }

  _screenCenterPoint() {
    const g = this.game;
    const hit = g.pickWorld(0, 0);
    return hit ? hit.point : g.cameraCtl.focus.clone();
  }

  _launchArmed(point) {
    if (!this.armed || !point) return;
    const g = this.game;
    g.disasters.start(this.armed, point, this.intensity);
    const def = DISASTERS.find((x) => x.id === this.armed);
    if (def.kind === 'strike') this.toast(`${def.name}!`);
    this._activeKey = '';
  }

  _vehiclePanel(body) {
    const g = this.game;
    this._ensureThumbs();
    const groups = {};
    for (const v of VEHICLES) (groups[v.group] = groups[v.group] || []).push(v);
    for (const grp in groups) {
      body.appendChild(h('div', 'hint-line', `<b>${grp}</b>`));
      const grid = h('div', 'grid');
      for (const v of groups[grp]) {
        const c = h('div', 'card');
        c.innerHTML = `<img src="${this.thumbs[v.id]}" alt=""><div>${v.name}</div>`;
        c.onclick = () => { g.vehicles.spawn(v.id); this.closePanel(); this.toast(`${v.name}: вы за рулём`); };
        grid.appendChild(c);
      }
      body.appendChild(grid);
    }
    const mine = g.vehicles.list.filter((v) => !v.removed);
    if (mine.length) {
      body.appendChild(h('div', 'hint-line', '<b>Ваша техника</b> (Tab — переключение)'));
      const al = h('div', 'active-list');
      for (const v of mine) {
        const it = h('div', 'active-item');
        it.innerHTML = `<span>${v.def.name}${v === g.vehicles.player ? ' • <b style="color:var(--accent)">управляется</b>' : ''}${v.dead ? ' (обломки)' : ''}</span>`;
        const b = h('button', '', 'Сесть');
        b.style.background = 'rgba(63,167,255,.2)';
        b.style.color = '#cfe8ff';
        b.onclick = () => { if (g.walker?.active) g.walker.exit(); g.vehicles.possess(v); this.renderPanel(); };
        const r = h('button', '', 'Убрать');
        r.onclick = () => { g.vehicles.remove(v); this.renderPanel(); };
        it.appendChild(b);
        it.appendChild(r);
        al.appendChild(it);
      }
      if (g.vehicles.player) {
        const ex = h('button', 'btn', `${ICONS.exit} Выйти из транспорта (X)`);
        ex.onclick = () => { g.vehicles.leave(); this.renderPanel(); };
        al.appendChild(ex);
      }
      body.appendChild(al);
    }
  }

  _timePanel(body) {
    const g = this.game;
    const env = g.environment;
    const row = h('div', 'slider-row');
    row.innerHTML = `<label>Время суток</label><input type="range" min="0" max="2399" value="${Math.round(env.hour * 100)}"><span class="val"></span>`;
    const inp = row.querySelector('input');
    const val = row.querySelector('.val');
    const show = () => { const hr = Math.floor(env.hour), mn = Math.floor((env.hour % 1) * 60); val.textContent = `${String(hr).padStart(2, '0')}:${String(mn).padStart(2, '0')}`; };
    show();
    inp.oninput = () => { env.hour = inp.value / 100; env.lastEnvKey = ''; env.envTimer = 0; show(); };
    body.appendChild(row);
    const presets = h('div', 'tabs');
    for (const [label, hr] of [['Утро', 7.2], ['День', 12.5], ['Закат', 18.6], ['Ночь', 23]]) {
      const b = h('button', '', label);
      b.onclick = () => { env.hour = hr; env.envTimer = 0; inp.value = hr * 100; show(); };
      presets.appendChild(b);
    }
    body.appendChild(presets);
    const r2 = h('div', 'slider-row');
    r2.innerHTML = `<label>Смена дня и ночи</label><select>
      <option value="0">Остановить время</option><option value="0.5">Медленно (40 мин)</option><option value="1">Обычно (20 мин)</option>
      <option value="2">Быстро (10 мин)</option><option value="6">Очень быстро</option></select>`;
    const sel = r2.querySelector('select');
    sel.value = env.timeLocked ? '0' : String(g.settings.daySpeed);
    sel.onchange = () => {
      const v = parseFloat(sel.value);
      env.timeLocked = v === 0;
      if (v > 0) { g.settings.daySpeed = v; g.applySettings(); }
    };
    body.appendChild(r2);
    const r3 = h('div', 'slider-row');
    r3.innerHTML = `<label>Скорость симуляции</label><input type="range" min="10" max="300" value="${Math.round(g.timeScale * 100)}"><span class="val">${g.timeScale.toFixed(2)}×</span>`;
    const ts = r3.querySelector('input');
    ts.oninput = () => { g.timeScale = ts.value / 100; r3.querySelector('.val').textContent = g.timeScale.toFixed(2) + '×'; this._syncTime(); };
    body.appendChild(r3);
    const clear = h('button', 'btn', 'Ясная погода (остановить все бедствия)');
    clear.style.marginTop = '8px';
    clear.onclick = () => { g.disasters.stopAll(); this.toast('Погода проясняется'); };
    body.appendChild(clear);
    body.appendChild(h('div', 'hint-line', 'Пауза симуляции (P) замораживает мир — камерой можно продолжать двигаться для красивых кадров.'));
    this.timeSlider = { inp, show };
  }

  // ================================================================ galleries from main menu
  openGallery(kind) {
    const ov = h('div', 'overlay');
    const m = h('div', 'modal glass');
    m.style.width = 'min(860px, 94vw)';
    const head = h('div', 'panel-head');
    head.appendChild(h('h3', '', kind === 'vehicles' ? 'Выберите транспорт' : 'Выберите катастрофу'));
    const close = h('button', 'close', '×');
    close.onclick = () => ov.remove();
    head.appendChild(close);
    const body = h('div', 'panel-body');
    const grid = h('div', 'grid');
    grid.style.gridTemplateColumns = 'repeat(auto-fill, minmax(150px, 1fr))';
    if (kind === 'vehicles') {
      this._ensureThumbs();
      for (const v of VEHICLES) {
        const c = h('div', 'card');
        c.innerHTML = `<img src="${this.thumbs[v.id]}"><div>${v.name}</div><small>${v.group}</small>`;
        c.onclick = () => { ov.remove(); this.startPlay(() => this.game.vehicles.spawn(v.id)); };
        grid.appendChild(c);
      }
    } else {
      for (const d of DISASTERS) {
        const c = h('div', 'card');
        c.innerHTML = `<div class="ico" style="color:var(--accent);background:rgba(255,183,3,.12)">${ICONS[d.id]}</div><div>${d.name}</div><small>${d.desc}</small>`;
        c.onclick = () => {
          ov.remove();
          this.startPlay(() => {
            if (d.place) { this.dTab = d.kind; this.armed = d.id; this.openPanel('disasters'); this._syncHelp(); }
            else this.game.disasters.start(d.id, null, this.intensity);
          });
        };
        grid.appendChild(c);
      }
    }
    body.appendChild(grid);
    m.appendChild(head);
    m.appendChild(body);
    ov.appendChild(m);
    ov.onclick = (e) => { if (e.target === ov) ov.remove(); };
    this.root.appendChild(ov);
  }

  _ensureThumbs() {
    if (this.thumbs) return;
    this.thumbs = {};
    const W = 256, H = 160;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    let r;
    try {
      r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    } catch (e) {
      for (const v of VEHICLES) this.thumbs[v.id] = '';
      return;
    }
    r.setSize(W, H, false);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x444038, 1.6));
    const d = new THREE.DirectionalLight(0xffffff, 2.6);
    d.position.set(5, 8, 6);
    scene.add(d);
    const cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 1000);
    for (const v of VEHICLES) {
      const m = v.build();
      scene.add(m.root);
      const box = new THREE.Box3().setFromObject(m.root);
      const size = box.getSize(new THREE.Vector3()).length();
      const c = box.getCenter(new THREE.Vector3());
      cam.position.set(c.x + size * 0.85, c.y + size * 0.45, c.z + size * 1.15);
      cam.lookAt(c);
      r.render(scene, cam);
      this.thumbs[v.id] = canvas.toDataURL();
      scene.remove(m.root);
    }
    r.dispose();
    r.forceContextLoss?.();
  }

  // ================================================================ modals
  modal(title, build, opts = {}) {
    const ov = h('div', 'overlay');
    const m = h('div', 'modal glass');
    if (opts.width) m.style.width = opts.width;
    const head = h('div', 'panel-head');
    head.appendChild(h('h3', '', title));
    const close = h('button', 'close', '×');
    const done = () => { ov.remove(); if (opts.onClose) opts.onClose(); };
    close.onclick = done;
    head.appendChild(close);
    const body = h('div', 'panel-body');
    build(body, done);
    m.appendChild(head);
    m.appendChild(body);
    ov.appendChild(m);
    ov.onclick = (e) => { if (e.target === ov) done(); };
    this.root.appendChild(ov);
    this.modalEl = ov;
    return done;
  }

  confirm(text, yes) {
    this.modal('Подтверждение', (body, done) => {
      body.appendChild(h('div', '', `<p style="margin:0 0 16px;line-height:1.5">${text}</p>`));
      const row = h('div', '');
      row.style.display = 'flex';
      row.style.gap = '10px';
      const y = h('button', 'btn primary', 'Да');
      y.onclick = () => { done(); yes(); };
      const n = h('button', 'btn', 'Отмена');
      n.onclick = done;
      row.appendChild(y);
      row.appendChild(n);
      body.appendChild(row);
    }, { width: 'min(440px, 92vw)' });
  }

  openPause() {
    const g = this.game;
    if (this.state !== 'play') return;
    const wasPaused = g.paused;
    g.paused = true;
    this._syncTime();
    this.state = 'pause';
    this.modal('Пауза', (body, done) => {
      const b = h('div', 'pause-btns');
      const mb = (label, icon, fn, primary) => {
        const x = h('button', 'menu-btn' + (primary ? ' primary' : ''), `${ICONS[icon]}<span>${label}</span>`);
        x.onclick = fn;
        b.appendChild(x);
      };
      mb('ПРОДОЛЖИТЬ', 'play', () => done(), true);
      mb('НАСТРОЙКИ', 'gear', () => { done(); this.openSettings(); });
      mb('УПРАВЛЕНИЕ', 'help', () => { done(); this.openHelp(); });
      mb('СБРОС ГОРОДА', 'reset', () => { done(); this.confirm('Сбросить город?', () => { g.resetCity(); this.toast('Город восстановлен'); }); });
      mb('ГЛАВНОЕ МЕНЮ', 'exit', () => { this.modalEl?.remove(); g.paused = false; if (g.walker?.active) g.walker.exit(); g.vehicles.leave(); this.showMainMenu(); });
      body.appendChild(b);
    }, {
      width: 'min(420px, 92vw)',
      onClose: () => { if (this.state === 'pause') { this.state = 'play'; g.paused = wasPaused; this._syncTime(); } },
    });
  }

  openHelp() {
    const K = (k) => `<span class="kbd">${k}</span>`;
    this.modal('Управление', (body) => {
      body.innerHTML = `
      <div class="set-section"><h5>Общее</h5>
        <div class="stat-row"><span>Камера: сверху / 3-е лицо / 1-е лицо / свободная</span><b>${K('1')} ${K('2')} ${K('3')} ${K('4')}</b></div>
        <div class="stat-row"><span>Стихии и удары</span><b>${K('B')}</b></div>
        <div class="stat-row"><span>Транспорт</span><b>${K('V')}</b></div>
        <div class="stat-row"><span>Карта города</span><b>${K('M')}</b></div>
        <div class="stat-row"><span>Пешком: выйти из машины / войти в здание, лифт</span><b>${K('E')}</b></div>
        <div class="stat-row"><span>Пешком: вид от 1-го / 3-го лица</span><b>${K('3')} ${K('2')}</b></div>
        <div class="stat-row"><span>Пауза симуляции</span><b>${K('P')}</b></div>
        <div class="stat-row"><span>Меню / закрыть окно</span><b>${K('Esc')}</b></div></div>
      <div class="set-section"><h5>Вид сверху</h5>
        <div class="stat-row"><span>Перемещение</span><b>${K('W A S D')} / ${K('СКМ')}</b></div>
        <div class="stat-row"><span>Поворот и наклон</span><b>${K('←')} ${K('→')} ${K('↑')} ${K('↓')} / ${K('ПКМ')}</b></div>
        <div class="stat-row"><span>Масштаб (к курсору)</span><b>${K('Колесо')}</b></div>
        <div class="stat-row"><span>Запуск выбранной катастрофы</span><b>${K('ЛКМ')}</b></div></div>
      <div class="set-section"><h5>Наземный транспорт</h5>
        <div class="stat-row"><span>Газ / тормоз / руль</span><b>${K('W')} ${K('S')} ${K('A')} ${K('D')}</b></div>
        <div class="stat-row"><span>Ручник (занос)</span><b>${K('Пробел')}</b></div>
        <div class="stat-row"><span>Огонь (танк, БТР, ховер, водомёт, импульс)</span><b>${K('F')} / ${K('ЛКМ')}</b></div>
        <div class="stat-row"><span>Сирена · перевернуть · следующая · выйти</span><b>${K('H')} ${K('R')} ${K('Tab')} ${K('X')}</b></div></div>
      <div class="set-section"><h5>Самолёты</h5>
        <div class="stat-row"><span>Тангаж / крен / рыскание</span><b>${K('W')}${K('S')} ${K('A')}${K('D')} ${K('Q')}${K('E')}</b></div>
        <div class="stat-row"><span>Тяга больше / меньше</span><b>${K('Shift')} ${K('Z')}</b></div>
        <div class="stat-row"><span>Ракеты / лазер · пушка / бомбы</span><b>${K('F')} ${K('G')}</b></div></div>
      <div class="set-section"><h5>Вертолёт</h5>
        <div class="stat-row"><span>Вперёд-назад · поворот · боком</span><b>${K('W')}${K('S')} ${K('A')}${K('D')} ${K('Q')}${K('E')}</b></div>
        <div class="stat-row"><span>Вверх / вниз</span><b>${K('Пробел')} ${K('Shift')}</b></div>
        <div class="stat-row"><span>Ракеты · пулемёт</span><b>${K('F')} ${K('G')}</b></div></div>
      <div class="set-section"><h5>Камера за транспортом</h5>
        <div class="stat-row"><span>Вращение камеры / дистанция</span><b>${K('ПКМ')} / ${K('Колесо')}</b></div></div>`;
    }, { width: 'min(640px, 94vw)' });
  }

  openSettings() {
    const g = this.game;
    const s = g.settings;
    this.modal('Настройки', (body) => {
      const sec = (title) => { const d = h('div', 'set-section'); d.appendChild(h('h5', '', title)); body.appendChild(d); return d; };
      const slider = (parent, label, key, min, max, step, fmt, apply) => {
        const row = h('div', 'slider-row');
        row.innerHTML = `<label>${label}</label><input type="range" min="${min}" max="${max}" step="${step}" value="${s[key]}"><span class="val">${fmt(s[key])}</span>`;
        const inp = row.querySelector('input');
        inp.oninput = () => { s[key] = parseFloat(inp.value); row.querySelector('.val').textContent = fmt(s[key]); if (apply) apply(); else g.applySettings(); };
        parent.appendChild(row);
      };
      const select = (parent, label, key, opts) => {
        const row = h('div', 'slider-row');
        row.innerHTML = `<label>${label}</label><select>${opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>`;
        const sel = row.querySelector('select');
        sel.value = String(s[key]);
        sel.onchange = () => { s[key] = parseFloat(sel.value); g.applySettings(); };
        parent.appendChild(row);
      };
      const toggle = (parent, label, key, apply) => {
        const row = h('div', 'slider-row');
        row.innerHTML = `<label>${label}</label><span style="flex:1"></span>`;
        const t = h('button', 'toggle' + (s[key] ? ' on' : ''));
        t.onclick = () => { s[key] = !s[key]; t.classList.toggle('on', s[key]); if (apply) apply(); else g.applySettings(); };
        row.appendChild(t);
        parent.appendChild(row);
      };
      const gfx = sec('Графика');
      select(gfx, 'Качество теней', 'shadows', [[0, 'Выкл'], [1, 'Низкое'], [2, 'Среднее'], [3, 'Высокое']]);
      slider(gfx, 'Дальность прорисовки', 'drawDistance', 1200, 4500, 100, (v) => `${(v / 1000).toFixed(1)} км`);
      slider(gfx, 'Детализация деревьев', 'treeLod', 200, 1200, 50, (v) => `${v} м`);
      slider(gfx, 'Разрешение рендера', 'pixelRatio', 0.5, 1, 0.05, (v) => `${Math.round(v * 100)}%`);
      toggle(gfx, 'Свечение (bloom)', 'bloom');
      slider(gfx, 'Лимит обломков', 'maxDebris', 400, 3000, 100, (v) => fmtInt(v), () => { g.debris.setLimit(s.maxDebris); g.saveSettings(); });
      slider(gfx, 'Плотность трафика', 'traffic', 0, 2, 0.1, (v) => `${Math.round(v * 100)}%`, () => { g.traffic?.setDensity(s.traffic); g.saveSettings(); });
      toggle(gfx, 'Показывать FPS', 'showFps', () => g.saveSettings());
      const snd = sec('Звук');
      const pct = (v) => `${Math.round(v * 100)}%`;
      slider(snd, 'Общая громкость', 'master', 0, 1, 0.05, pct);
      slider(snd, 'Эффекты', 'sfx', 0, 1, 0.05, pct);
      slider(snd, 'Окружение', 'ambient', 0, 1, 0.05, pct);
      slider(snd, 'Двигатели', 'engines', 0, 1, 0.05, pct);
      const ctl = sec('Управление');
      slider(ctl, 'Чувствительность мыши', 'sensitivity', 0.3, 2.5, 0.05, (v) => v.toFixed(2));
      toggle(ctl, 'Инверсия оси Y', 'invertY');
      const reset = h('button', 'btn', 'Сбросить настройки');
      reset.onclick = () => { Object.assign(g.settings, DEFAULT_SETTINGS); g.applySettings(); g.debris.setLimit(g.settings.maxDebris); this.modalEl?.remove(); this.openSettings(); };
      body.appendChild(reset);
    }, { width: 'min(560px, 94vw)' });
  }

  // ================================================================ map
  _buildMapBase() {
    const g = this.game;
    const src = g.terrain.zoneCanvas;
    const N = 2000;
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const ctx = c.getContext('2d');
    ctx.drawImage(src, 0, 0, N, N);
    ctx.fillStyle = 'rgba(10,12,16,0.25)';
    ctx.fillRect(0, 0, N, N);
    const k = N / (HALF * 2);
    ctx.fillStyle = '#4a4e57';
    for (const b of g.buildings.buildings) {
      ctx.save();
      ctx.translate((b.x + HALF) * k, (b.z + HALF) * k);
      ctx.rotate(-b.rot);
      ctx.fillRect((-b.w / 2) * k, (-b.d / 2) * k, b.w * k, b.d * k);
      ctx.restore();
    }
    this.mapBase = c;
    this.mapDamage = document.createElement('canvas');
    this.mapDamage.width = this.mapDamage.height = 1000;
    this.mmRange = 1400;
  }

  _updateDamageLayer() {
    const g = this.game;
    const c = this.mapDamage;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    const k = c.width / (HALF * 2);
    for (const b of g.buildings.buildings) {
      if (b.state === 0 && b.damage < 0.2) continue;
      const hp = g.buildings.healthOf(b);
      ctx.fillStyle = hp < 0.35 ? 'rgba(255,60,50,0.95)' : hp < 0.75 ? 'rgba(255,150,40,0.9)' : 'rgba(255,220,80,0.75)';
      ctx.save();
      ctx.translate((b.x + HALF) * k, (b.z + HALF) * k);
      ctx.rotate(-b.rot);
      ctx.fillRect((-b.w / 2) * k - 0.5, (-b.d / 2) * k - 0.5, b.w * k + 1, b.d * k + 1);
      ctx.restore();
    }
    ctx.fillStyle = 'rgba(255,120,30,0.9)';
    for (const f of g.fx.fires) {
      ctx.beginPath();
      ctx.arc((f.x + HALF) * k, (f.z + HALF) * k, 1.6, 0, 6.3);
      ctx.fill();
    }
  }

  _drawMinimap() {
    const g = this.game;
    const c = this.mmCanvas;
    if (!c) return;
    const ctx = c.getContext('2d');
    const W = c.width;
    const f = g.cameraCtl.focus;
    const R = this.mmRange;
    const k = this.mapBase.width / (HALF * 2);
    ctx.fillStyle = '#20251e';
    ctx.fillRect(0, 0, W, W);
    const sx = (f.x - R / 2 + HALF) * k, sz = (f.z - R / 2 + HALF) * k;
    ctx.drawImage(this.mapBase, sx, sz, R * k, R * k, 0, 0, W, W);
    const kd = this.mapDamage.width / (HALF * 2);
    ctx.drawImage(this.mapDamage, (f.x - R / 2 + HALF) * kd, (f.z - R / 2 + HALF) * kd, R * kd, R * kd, 0, 0, W, W);
    const toS = (x, z) => [((x - f.x) / R + 0.5) * W, ((z - f.z) / R + 0.5) * W];
    this._drawMarkers(ctx, toS, W / R);
    // camera frustum wedge
    const cam = g.camera;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const a = Math.atan2(dir.z, dir.x);
    const [cx, cz] = toS(cam.position.x, cam.position.z);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.moveTo(cx, cz);
    ctx.arc(cx, cz, 60, a - 0.5, a + 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(cx, cz, 4, 0, 6.3);
    ctx.fill();
    // district label
    if (this.mmLabel) {
      const d = DISTRICT_NAMES[g.cityDistrict(f.x, f.z)] || '';
      this.mmLabel.textContent = d;
    }
  }

  _drawMarkers(ctx, toS, scale) {
    const g = this.game;
    for (const d of g.disasters.active) {
      const [x, y] = toS(d.pos.x, d.pos.z);
      ctx.strokeStyle = d.def.kind === 'strike' ? '#ff6b6b' : '#ffb703';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 7 + Math.sin(performance.now() / 200) * 2, 0, 6.3);
      ctx.stroke();
    }
    for (const v of g.vehicles.list) {
      const [x, y] = toS(v.pos.x, v.pos.z);
      ctx.fillStyle = v === g.vehicles.player ? '#3fa7ff' : v.dead ? '#555' : '#9cc9ff';
      ctx.beginPath();
      ctx.arc(x, y, v === g.vehicles.player ? 5 : 3.5, 0, 6.3);
      ctx.fill();
    }
    if (g.walker?.active) {
      const [x, y] = toS(g.walker.pos.x, g.walker.pos.z);
      ctx.fillStyle = '#3ddc97';
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, 6.3);
      ctx.fill();
    }
  }

  openMap() {
    const g = this.game;
    this._updateDamageLayer();
    this.modal('Карта Полтавы', (body) => {
      body.style.padding = '0';
      const wrap = h('div', 'bigmap');
      const c = document.createElement('canvas');
      const S = 1100;
      c.width = c.height = S;
      wrap.appendChild(c);
      body.appendChild(wrap);
      const draw = () => {
        const ctx = c.getContext('2d');
        ctx.drawImage(this.mapBase, 0, 0, S, S);
        ctx.drawImage(this.mapDamage, 0, 0, S, S);
        const toS = (x, z) => [((x + HALF) / (HALF * 2)) * S, ((z + HALF) / (HALF * 2)) * S];
        this._drawMarkers(ctx, toS, S / (HALF * 2));
        const f = g.cameraCtl.focus;
        const [fx, fz] = toS(f.x, f.z);
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.strokeRect(fx - 12, fz - 12, 24, 24);
        for (const l of g.city.labels) {
          if (l.name === 'Монумент Славы' || l.name === 'Ивановая гора' || l.name === 'Театральная площадь') continue;
          const [x, y] = toS(l.x, l.z);
          ctx.font = l.kind === 'district' ? '800 17px Manrope, sans-serif' : '700 12.5px Manrope, sans-serif';
          ctx.textAlign = 'center';
          ctx.lineWidth = 3.5;
          ctx.strokeStyle = 'rgba(0,0,0,0.75)';
          ctx.fillStyle = l.kind === 'district' ? 'rgba(255,255,255,0.9)' : '#ffd166';
          ctx.strokeText(l.name.toUpperCase ? (l.kind === 'district' ? l.name.toUpperCase() : l.name) : l.name, x, y);
          ctx.fillText(l.kind === 'district' ? l.name.toUpperCase() : l.name, x, y);
          if (l.kind === 'place') { ctx.beginPath(); ctx.arc(x, y + 6, 2.5, 0, 6.3); ctx.fill(); }
        }
      };
      draw();
      c.onclick = (e) => {
        const r = c.getBoundingClientRect();
        const x = ((e.clientX - r.left) / r.width) * HALF * 2 - HALF;
        const z = ((e.clientY - r.top) / r.height) * HALF * 2 - HALF;
        this.flyTo(x, z);
        this.modalEl?.remove();
      };
      wrap.appendChild(h('div', 'map-title', 'Клик — переместить камеру'));
    }, { width: 'auto' });
  }

  flyTo(x, z) {
    const g = this.game;
    const c = g.cameraCtl;
    if (g.walker?.active) g.walker.exit();
    if (c.mode !== 'top') c.setMode('top');
    c.target.set(clamp(x, -HALF, HALF), 0, clamp(z, -HALF, HALF));
    c.distT = Math.min(c.distT, 450);
    this._syncCam();
    this._syncHelp();
  }

  toggleWalk() {
    const g = this.game;
    if (!g.walker) return;
    if (g.walker.active) g.walker.exit();
    else g.walker.enter();
    this._syncCam();
    this._syncHelp();
  }

  // ================================================================ toasts
  toast(msg, kind = '') {
    const t = h('div', 'toast glass' + (kind ? ' ' + kind : ''), msg);
    this.toasts.appendChild(t);
    while (this.toasts.children.length > 4) this.toasts.firstChild.remove();
    setTimeout(() => { t.style.transition = 'opacity .4s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 450); }, 3200);
  }

  // ================================================================ per-frame
  frame(dt, rawDt) {
    const g = this.game;
    const inp = g.input;
    // keyboard shortcuts (work even when input is gated for the game)
    if (this.state === 'play' || this.state === 'pause') {
      const pressed = inp.pressed;
      if (pressed.has('Escape')) {
        if (this.modalEl && this.modalEl.isConnected) { this.modalEl.querySelector('.close')?.click(); }
        else if (this.panel) this.closePanel();
        else if (this.armed) { this.armed = null; this._syncHelp(); }
        else this.openPause();
      }
      if (this.state === 'play' && !(this.modalEl && this.modalEl.isConnected)) {
        const walk = g.walker?.active;
        if (pressed.has('Digit1')) this.setCam('top');
        if (pressed.has('Digit2')) this.setCam('third');
        if (pressed.has('Digit3')) this.setCam('first');
        if (pressed.has('Digit4')) this.setCam('free');
        if (pressed.has('KeyB')) this.togglePanel('disasters');
        if (pressed.has('KeyV')) this.togglePanel('vehicles');
        if (pressed.has('KeyT')) this.togglePanel('time');
        if (pressed.has('KeyM')) this.openMap();
        if (pressed.has('KeyP')) this.togglePauseSim();
        if (pressed.has('F1')) this.openHelp();
        if (pressed.has('KeyX') && g.vehicles.player) { g.vehicles.leave(); this.toast('Вы вышли из транспорта'); }
        if (pressed.has('KeyE') && !walk && (g.cameraCtl.mode === 'top' || g.cameraCtl.mode === 'free')) this.toggleWalk();
        else if (pressed.has('KeyE') && !walk && g.vehicles.player && g.cameraCtl.mode !== 'free' && !(g.vehicles.player.isAircraft && !g.vehicles.player.onGround)) {
          // step out of the vehicle on foot
          g.walker?.enter(g.vehicles.player.pos);
          this._syncCam(); this._syncHelp();
        }
      }
      // clicks on the world
      if (this.state === 'play' && inp.mouse.clicked.includes(0)) {
        const c = g.cameraCtl;
        if (this.armed && (c.mode === 'top' || c.mode === 'free')) {
          const p = g.pickWorld(inp.mouse.nx, inp.mouse.ny);
          if (p) this._launchArmed(p.point);
        }
      }
    }
    if (this.state !== 'play' && this.state !== 'pause') return;
    if (!this.hud) return;
    // vehicle HUD every frame
    const v = g.vehicles.player;
    const cm = g.cameraCtl.mode;
    if (v && this.vhud) {
      const sp = Math.round(v.speedAbs() * 3.6);
      const hp = Math.max(0, v.health / v.maxHealth);
      let extra = '';
      if (v.isAircraft) {
        const alt = Math.round(v.pos.y - g.terrain.height(v.pos.x, v.pos.z));
        extra = `<div class="vrow"><span>Высота</span><b>${alt} м</b></div>`;
        if (v.throttle !== undefined) extra += `<div class="vrow"><span>Тяга</span><b>${Math.round(v.throttle * 100)}%</b></div>`;
      }
      const wpn = v.def.weapon ? { shell: 'Пушка 125 мм', autocannon: 'Автопушка 30 мм', rocket: 'НУР + пулемёт', missile: 'Ракеты + пушка', bomb: 'Бомбы (G)', plasma: 'Плазменная пушка', water: 'Водомёт', laser: 'Лазер', pulse: 'Гравиимпульс' }[v.def.weapon] : 'Нет';
      this.vhud.innerHTML = `<div class="vname">${v.def.name}${v.dead ? ' — уничтожен' : ''}</div>
        <div class="speed">${sp}<small>км/ч</small></div>
        <div class="vrow"><span>Прочность</span><b>${Math.round(hp * 100)}%</b></div>
        <div class="hp"><i style="width:${hp * 100}%;background-position:${(1 - hp) * -250}px 0"></i></div>
        <div class="vrow"><span>Вооружение</span><b>${wpn}</b></div>${extra}
        ${v.dead ? '<div class="vrow"><span>Нажмите R — новая машина</span></div>' : ''}`;
      this.vhud.style.display = cm === 'third' || cm === 'first' ? '' : 'none';
    }
    this.cross.style.display = v && (cm === 'third' || cm === 'first') && v.def.weapon && !g.walker?.active ? '' : 'none';
    const W = g.walker;
    if (W?.active && W.prompt) { this.prompt.style.display = ''; this.prompt.innerHTML = W.prompt.replace(/^E/, '<span class="kbd">E</span>'); }
    else this.prompt.style.display = 'none';
    if (!this.floorEl) { this.floorEl = h('div', 'interior-hud glass passthrough'); this.hud.appendChild(this.floorEl); }
    this.floorEl.style.display = W?.active && W.floorLabel ? '' : 'none';
    if (W?.active && W.floorLabel) this.floorEl.textContent = W.floorLabel;
    // armed hint
    if (this.armed) {
      const d = DISASTERS.find((x) => x.id === this.armed);
      this.placeHint.style.display = '';
      this.placeHint.innerHTML = `Выбрано: <b>${d.name}</b> — кликните по городу, чтобы запустить · ${Math.round(this.intensity * 100)}% · <span class="kbd">Esc</span> отмена`;
    } else this.placeHint.style.display = 'none';
    // building tooltip (top/free view)
    this.tipT -= rawDt;
    if (this.tipT <= 0) {
      this.tipT = 0.15;
      if ((cm === 'top' || cm === 'free') && !g.walker?.active) {
        const hit = g.pickWorld(inp.mouse.nx, inp.mouse.ny);
        if (hit && hit.building && !this.panelEl?.matches(':hover')) {
          const b = hit.building;
          const hp = g.buildings.healthOf(b);
          this.tip.style.display = '';
          this.tip.style.left = inp.mouse.x + 'px';
          this.tip.style.top = inp.mouse.y + 'px';
          this.tip.innerHTML = `<b>${b.kind}</b>${b.floors} эт. · ${DISTRICT_NAMES[b.district] || ''}${b.interior ? ' · <span style="color:#3ddc97">можно войти</span>' : ''}
            <div class="stat-row"><span>Состояние</span><b>${Math.round(hp * 100)}%</b></div><div class="meter"><i style="width:${(1 - hp) * 100}%"></i></div>`;
        } else this.tip.style.display = 'none';
      } else this.tip.style.display = 'none';
    }
    // slower updates
    this.hudT -= rawDt;
    if (this.hudT <= 0) {
      this.hudT = 0.25;
      const env = g.environment;
      const hr = Math.floor(env.hour), mn = Math.floor((env.hour % 1) * 60);
      this.clockEl.textContent = `${String(hr).padStart(2, '0')}:${String(mn).padStart(2, '0')}`;
      if (this.timeSlider && this.timeSlider.inp.isConnected && document.activeElement !== this.timeSlider.inp) { this.timeSlider.inp.value = Math.round(env.hour * 100); this.timeSlider.show(); }
      this.fpsEl.style.display = g.settings.showFps ? '' : 'none';
      this.fpsEl.textContent = `${Math.round(g.fps)} FPS`;
      const S = this.statEls;
      S.uah.textContent = `${fmtInt(g.stats.damageUAH)} ₴`;
      S.debris.textContent = fmtInt(g.debris.count);
      S.fires.textContent = g.fx.fires.length;
      S.explosions.textContent = fmtInt(g.stats.explosions);
      S.veh.textContent = g.stats.vehiclesDestroyed;
      S.trees.textContent = fmtInt(g.stats.treesDestroyed);
      this._renderActive();
      this._syncCam();
      if (this._lastMode !== cm || this._lastWalk !== !!g.walker?.active) { this._lastMode = cm; this._lastWalk = !!g.walker?.active; this._syncHelp(); }
      if (this.barBtns?.walk) this.barBtns.walk.classList.toggle('on', !!g.walker?.active);
    }
    this.mapT -= rawDt;
    if (this.mapT <= 0) {
      this.mapT = 1.5;
      const rep = g.buildings.damageReport();
      this.statEls.destroyed.textContent = `${fmtInt(rep.destroyed)} / ${fmtInt(rep.total)}`;
      this.statEls.damaged.textContent = fmtInt(rep.damaged);
      this.statEls.meter.style.width = `${Math.min(100, ((rep.destroyed + rep.damaged * 0.3) / rep.total) * 100 * 4)}%`;
      this._updateDamageLayer();
    }
    this._drawMinimap();
  }
}
