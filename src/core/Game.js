import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Input } from './Input.js';
import { generateCity, PLACES } from '../world/CityGen.js';
import { Terrain } from '../world/Terrain.js';
import { Roads } from '../world/Roads.js';
import { BuildingSystem } from '../world/BuildingSystem.js';
import { Props } from '../world/Props.js';
import { PieceSystem } from '../world/Pieces.js';
import { buildLandmarks } from '../world/Landmarks.js';
import { Environment } from '../env/Environment.js';
import { CameraController } from '../camera/CameraController.js';
import { Effects } from '../fx/Effects.js';
import { Debris } from '../physics/Debris.js';
import { Destruction } from './Destruction.js';
import { Projectiles } from '../vehicles/Weapons.js';
import { VehicleManager } from '../vehicles/Vehicles.js';
import { AudioSystem } from '../audio/AudioSystem.js';
import { DisasterManager } from '../disasters/Disasters.js';
import { Traffic } from '../vehicles/Traffic.js';
import { Walker } from './Walker.js';
import { districtAt } from '../world/CityGen.js';
import { clamp } from './utils.js';

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

export const DEFAULT_SETTINGS = {
  shadows: 2,
  drawDistance: 3200,
  treeLod: 480,
  pixelRatio: 1,
  bloom: true,
  fog: true,
  maxDebris: 2500,
  showFps: true,
  master: 0.8,
  sfx: 0.9,
  ambient: 0.6,
  engines: 0.7,
  sensitivity: 1,
  invertY: false,
  daySpeed: 1,
  traffic: 1,
};

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.settings = { ...DEFAULT_SETTINGS };
    try {
      const saved = JSON.parse(localStorage.getItem('poltava-smash-settings') || 'null');
      if (saved) Object.assign(this.settings, saved);
    } catch (e) { /* storage unavailable */ }
    this.timeScale = 1;
    this.paused = false;
    this.started = false;
    this.clock = new THREE.Clock();
    this.systems = [];
    this.env = {
      uTime: { value: 0 }, uNight: { value: 0 }, uSnow: { value: 0 }, uSand: { value: 0 }, uWet: { value: 0 },
      uQuake: { value: 0 }, uWind: { value: 0.1 }, uWindDir: { value: new THREE.Vector2(1, 0) },
    };
    this.stats = { explosions: 0, vehiclesDestroyed: 0, treesDestroyed: 0, propsDestroyed: 0, damageUAH: 0 };
    this.fps = 60;
  }

  saveSettings() {
    if (this.testMode) return;
    try { localStorage.setItem('poltava-smash-settings', JSON.stringify(this.settings)); } catch (e) { /* ignore */ }
  }

  async init(progress = () => {}) {
    const renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2) * this.settings.pixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = renderer;
    renderer.info.autoReset = false;
    const params = new URLSearchParams(location.search);
    if (params.has('lowres')) { this.settings.pixelRatio = 0.5; this.settings.shadows = Math.min(this.settings.shadows, 1); this.testMode = true; }
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.5, 12000);
    this.input = new Input(this.canvas);

    progress(0.05, 'Генерация плана города…');
    await nextFrame();
    this.city = generateCity(1709);
    progress(0.25, 'Рельеф и река Ворскла…');
    await nextFrame();
    this.environment = new Environment(renderer, this.scene, this.env);
    this.terrain = new Terrain(this.scene, this.env);
    this.terrain.build(this.city.zone);
    progress(0.4, 'Улицы и проспекты…');
    await nextFrame();
    this.roads = new Roads(this.scene, this.terrain, this.env);
    this.roads.build(this.city);
    this.terrain.onDeform = (x, z, r) => this.roads.deform(x, z, r);
    progress(0.55, 'Здания…');
    await nextFrame();
    this.buildings = new BuildingSystem(this.scene, this.terrain, this.env);
    this.buildings.build(this.city.buildings);
    progress(0.7, 'Деревья, фонари, автомобили…');
    await nextFrame();
    this.props = new Props(this.scene, this.terrain, this.env);
    this.props.build(this.city);
    progress(0.8, 'Достопримечательности…');
    await nextFrame();
    this.pieces = new PieceSystem(this.scene);
    this.landmarks = buildLandmarks(this.pieces, this.terrain, this.buildings, this.roads, this.city);

    progress(0.86, 'Физика и эффекты…');
    await nextFrame();
    this.fx = new Effects(this);
    this.debris = new Debris(this.scene, this);
    this.debris.init();
    this.debris.onImpact = (p, s) => this.fx.debrisImpact(p, s);
    this.buildings.debris = this.debris;
    this.buildings.fx = this.fx;
    this.pieces.debris = this.debris;
    this.pieces.fx = this.fx;
    this.destruction = new Destruction(this);
    this.projectiles = new Projectiles(this);
    this.vehicles = new VehicleManager(this);
    this.audio = new AudioSystem(this);
    this.disasters = new DisasterManager(this);
    this.traffic = new Traffic(this);
    this.walker = new Walker(this);
    const unlock = () => { this.audio.init(); };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);

    this.cameraCtl = new CameraController(this.camera, this.input, this);
    this.cameraCtl.sensitivity = this.settings.sensitivity;
    this.cameraCtl.invertY = this.settings.invertY;

    progress(0.9, 'Подготовка графики…');
    await nextFrame();
    this._setupPost();
    this.applySettings();
    window.addEventListener('resize', () => this.resize());
    // warm up shaders
    this.environment.update(0.016, this.cameraCtl.focus, this.camera);
    this.cameraCtl.update(0.016, 0.016);
    renderer.compile(this.scene, this.camera);
    progress(1, 'Готово');
  }

  _setupPost() {
    const size = new THREE.Vector2();
    this.renderer.getDrawingBufferSize(size);
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.45, 0.55, 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  applySettings() {
    const s = this.settings;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2) * s.pixelRatio);
    this.resize();
    this.environment.setShadowQuality(s.shadows);
    this.bloom.enabled = s.bloom;
    this.camera.far = Math.max(4000, s.drawDistance + 2500);
    this.camera.updateProjectionMatrix();
    this.environment.daySpeed = (24 / (20 * 60)) * s.daySpeed;
    if (this.cameraCtl) { this.cameraCtl.sensitivity = s.sensitivity; this.cameraCtl.invertY = s.invertY; }
    if (this.audio) this.audio.setVolumes(s);
    this.saveSettings();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
    }
  }

  cityDistrict(x, z) { return districtAt(x, z); }

  // Screen-space pick against terrain + buildings. nx, ny in NDC.
  pickRay(nx, ny) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    return ray.ray;
  }

  raycast(origin, dir, maxDist = 6000, opts = {}) {
    let t = 0;
    let prevT = 0;
    const p = new THREE.Vector3();
    while (t < maxDist) {
      const step = Math.max(0.6, t * 0.006);
      t += step;
      p.copy(origin).addScaledVector(dir, t);
      if (Math.abs(p.x) > 2600 || Math.abs(p.z) > 2600) {
        if (p.y < -30) return null;
      }
      const gh = this.terrain.height(p.x, p.z);
      const water = this.terrain.waterLevel;
      let hit = null;
      if (p.y <= gh) hit = 'ground';
      else if (!opts.ignoreWater && p.y <= water) hit = 'water';
      else if (!opts.ignoreBuildings) {
        const b = this.buildings.solidAt(p.x, p.y, p.z);
        if (b) hit = b;
      }
      if (hit) {
        // refine
        let a = prevT, c = t;
        for (let i = 0; i < 8; i++) {
          const m = (a + c) / 2;
          const q = origin.clone().addScaledVector(dir, m);
          const solid = q.y <= this.terrain.height(q.x, q.z) || (!opts.ignoreWater && q.y <= water) || (!opts.ignoreBuildings && this.buildings.solidAt(q.x, q.y, q.z));
          if (solid) c = m; else a = m;
        }
        const point = origin.clone().addScaledVector(dir, c);
        return { point, building: typeof hit === 'object' ? hit : null, type: typeof hit === 'object' ? 'building' : hit, dist: c };
      }
      prevT = t;
    }
    return null;
  }

  pickGround(nx, ny) {
    const r = this.pickRay(nx, ny);
    const h = this.raycast(r.origin, r.direction, 8000, { ignoreBuildings: true, ignoreWater: true });
    return h ? h.point : null;
  }

  pickWorld(nx, ny) {
    const r = this.pickRay(nx, ny);
    return this.raycast(r.origin, r.direction, 8000);
  }

  resetCity() {
    this.disasters.reset();
    this.vehicles.reset();
    this.projectiles.reset();
    this.debris.reset();
    this.fx.reset();
    this.destruction.reset();
    this.buildings.reset();
    this.pieces.reset();
    this.props.reset();
    this.terrain.reset();
    this.roads.reset();
    if (this.traffic) this.traffic.reset();
    if (this.walker) this.walker.reset?.();
    this.audio?.stopLoops();
    this.stats = { explosions: 0, vehiclesDestroyed: 0, treesDestroyed: 0, propsDestroyed: 0, damageUAH: 0 };
  }

  // Advance the simulation without rendering (testing/benchmarks)
  debugStep(n = 60, dt = 1 / 60) {
    for (let i = 0; i < n; i++) this.update(dt, dt);
  }

  start() {
    this.renderer.setAnimationLoop(() => this.frame());
  }

  frame() {
    const rawDt = Math.min(0.05, this.clock.getDelta());
    this.fps = this.fps * 0.95 + (1 / Math.max(rawDt, 1e-4)) * 0.05;
    const dt = this.paused ? 0 : rawDt * this.timeScale;
    this.env.uTime.value += dt;
    this.update(dt, rawDt);
    this.render();
    this.input.endFrame();
  }

  update(dt, rawDt) {
    if (this.onBeforeUpdate) this.onBeforeUpdate(dt, rawDt);
    this.vehicles.update(dt, rawDt, this.input);
    this.walker.update(dt, rawDt);
    this.traffic.update(dt);
    this.projectiles.update(dt);
    for (const s of this.systems) s.update(dt, rawDt);
    this.disasters.update(dt);
    this.destruction.update(dt);
    this.buildings.update(dt);
    this.pieces.update();
    this.debris.update(dt);
    this.fx.update(dt);
    this.cameraCtl.update(dt, rawDt);
    this.audio.update(rawDt);
    const cam = this.camera.position;
    this.environment.shadowSize = clamp((cam.y - this.terrain.height(cam.x, cam.z)) * 1.1 + 120, 160, 900);
    this.environment.update(dt, this.cameraCtl.focus, this.camera);
    this.props.update(cam, this.settings, this.environment.night);
    const n = this.environment.night;
    this.bloom.threshold = 2.6 - 1.85 * n;
    this.bloom.strength = 0.22 + 0.4 * n;
    this.bloom.radius = 0.5;
    for (const l of this.landmarks.materials ? [this.landmarks.materials.lampPanel] : []) l.emissiveIntensity = this.environment.night * 4;
    if (this.onAfterUpdate) this.onAfterUpdate(dt, rawDt);
  }

  render() {
    this.renderer.info.reset();
    this.composer.render();
    const r = this.renderer.info.render;
    this.renderStats = { calls: r.calls, tris: r.triangles };
  }
}
