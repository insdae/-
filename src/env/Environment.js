import * as THREE from 'three';
import { clamp, lerp, smoothstep, damp } from '../core/utils.js';

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const SKY_FRAG = /* glsl */ `
uniform vec3 uSunDir;
uniform float uNight;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform float uCloud;
uniform float uTime;
uniform vec3 uCloudCol;
uniform vec3 uTint;
uniform float uTintAmt;
uniform float uSunVis;
uniform float uFlash;
varying vec3 vDir;
float sh(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float sh2(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float sn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(sh2(i), sh2(i+vec2(1,0)), f.x), mix(sh2(i+vec2(0,1)), sh2(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * sn(p); p = p * 2.02 + vec2(1.7, 9.2); a *= 0.5; } return s; }
void main() {
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  vec3 col = mix(uHorizon, uZenith, pow(h, 0.5));
  if (d.y < 0.0) col = uHorizon * mix(1.0, 0.55, clamp(-d.y * 5.0, 0.0, 1.0));
  float sd = max(dot(d, uSunDir), 0.0);
  col += vec3(1.0, 0.75, 0.45) * pow(sd, 6.0) * 0.45 * (1.0 - uNight) * uSunVis;
  col += vec3(1.0, 0.9, 0.7) * pow(sd, 64.0) * 0.8 * (1.0 - uNight) * uSunVis;
  col += vec3(1.0, 0.97, 0.9) * smoothstep(0.9993, 0.9997, sd) * 20.0 * uSunVis;
  // stars and moon
  if (uNight > 0.01) {
    vec3 p = floor(d * 420.0);
    float s = step(0.9982, sh(p)) * (0.5 + 0.5 * sin(uTime * 2.0 + sh(p + 3.0) * 30.0));
    col += vec3(s) * uNight * (1.0 - uCloud) * smoothstep(0.0, 0.25, d.y) * 1.4;
    vec3 md = normalize(vec3(-uSunDir.x, abs(uSunDir.y) + 0.25, -uSunDir.z));
    float m = dot(d, md);
    col += vec3(0.85, 0.9, 1.0) * smoothstep(0.99935, 0.9997, m) * uNight * 2.5 * (1.0 - uCloud * 0.8);
    col += vec3(0.2, 0.25, 0.4) * pow(max(m, 0.0), 200.0) * uNight * 0.6;
  }
  // clouds on a virtual plane
  if (d.y > 0.0) {
    vec2 uv = d.xz / (d.y + 0.12) * 1.4 + vec2(uTime * 0.004, uTime * 0.0015);
    float c = fbm(uv * 1.3);
    float cov = smoothstep(1.02 - uCloud * 0.95, 1.18 - uCloud * 0.85, c + 0.25);
    float shade = fbm(uv * 2.6 + 4.0);
    vec3 cc = uCloudCol * (0.72 + 0.4 * shade);
    cc += vec3(1.0, 0.8, 0.6) * pow(sd, 4.0) * 0.4 * (1.0 - uNight);
    col = mix(col, cc, cov * smoothstep(0.0, 0.12, d.y));
  }
  col = mix(col, uTint, uTintAmt);
  col += vec3(0.75, 0.8, 1.0) * uFlash;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const C = (r, g, b) => new THREE.Color(r, g, b);

export class Environment {
  constructor(renderer, scene, env) {
    this.renderer = renderer;
    this.scene = scene;
    this.env = env;
    this.hour = 11.2;
    this.daySpeed = 24 / (20 * 60); // hours per second (20 min day)
    this.timeLocked = false;
    this.flash = 0;
    this.weather = { cloud: 0.25, fog: 0, tint: C(0.6, 0.6, 0.6), tintAmt: 0, dark: 0, wet: 0, wind: 0.1, snow: 0, sand: 0, fogColor: null };
    this.target = { ...this.weather, tint: this.weather.tint.clone() };
    this.windDir = new THREE.Vector2(1, 0.3).normalize();
    this.env.uWindDir.value.copy(this.windDir);

    this.skyUniforms = {
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uNight: { value: 0 },
      uZenith: { value: C(0.2, 0.4, 0.8) },
      uHorizon: { value: C(0.7, 0.8, 0.9) },
      uCloud: { value: 0.3 },
      uTime: env.uTime,
      uCloudCol: { value: C(1, 1, 1) },
      uTint: { value: C(0.5, 0.5, 0.5) },
      uTintAmt: { value: 0 },
      uSunVis: { value: 1 },
      uFlash: { value: 0 },
    };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(4000, 48, 24), skyMat);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    scene.add(this.sky);

    // capture scene for environment reflections
    this.envScene = new THREE.Scene();
    this.envSky = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat);
    this.envScene.add(this.envSky);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(48, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x3a3c34 }));
    ground.position.y = -2;
    this.envGround = ground;
    this.envScene.add(ground);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envTimer = 0;
    this.lastEnvKey = '';

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.6;
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 3000;
    scene.add(this.sun);
    scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x5a5040, 1.0);
    scene.add(this.hemi);
    this.fog = new THREE.FogExp2(0xb8c8d8, 0.00016);
    scene.fog = this.fog;
    this.shadowSize = 260;
  }

  setShadowQuality(q) {
    // 0 off, 1 low, 2 medium, 3 high
    this.renderer.shadowMap.enabled = q > 0;
    this.sun.castShadow = q > 0;
    const size = [512, 1024, 2048, 4096][q] || 2048;
    if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    this.sun.shadow.mapSize.set(size, size);
    this.renderer.shadowMap.needsUpdate = true;
    this.scene.traverse((o) => { if (o.material && o.material.needsUpdate !== undefined) o.material.needsUpdate = true; });
  }

  sunDirection(out = new THREE.Vector3()) {
    const t = ((this.hour - 6) / 12) * Math.PI; // 0 at 6:00, PI at 18:00
    const elev = Math.sin(t) * 1.05;
    const az = t * 0.95 + 0.3;
    out.set(-Math.cos(az) * Math.cos(Math.max(elev, -0.6)), Math.sin(elev), Math.sin(az) * 0.55 - 0.35);
    return out.normalize();
  }

  update(dt, focus, camera) {
    if (!this.timeLocked) this.hour = (this.hour + dt * this.daySpeed) % 24;
    // weather smoothing
    const w = this.weather, t = this.target;
    const k = 0.6;
    for (const key of ['cloud', 'fog', 'tintAmt', 'dark', 'wet', 'wind', 'snow', 'sand']) w[key] = damp(w[key], t[key], key === 'snow' || key === 'sand' || key === 'wet' ? 0.08 : k, dt);
    w.tint.lerp(t.tint, 1 - Math.exp(-k * dt));
    this.flash = Math.max(0, this.flash - dt * 6);

    const sd = this.sunDirection();
    const elev = sd.y;
    const night = smoothstep(0.08, -0.16, elev);
    const sunset = smoothstep(0.35, 0.0, Math.abs(elev - 0.03)) * (1 - night);
    this.night = night;
    this.env.uNight.value = night;

    // sky colours
    const dayZ = C(0.11, 0.3, 0.74), dayH = C(0.6, 0.74, 0.9);
    const setZ = C(0.22, 0.28, 0.52), setH = C(1.0, 0.56, 0.32);
    const nZ = C(0.008, 0.012, 0.035), nH = C(0.03, 0.04, 0.075);
    const zen = dayZ.clone().lerp(setZ, sunset).lerp(nZ, night);
    const hor = dayH.clone().lerp(setH, sunset).lerp(nH, night);
    // overcast desaturates
    const grey = C(0.55, 0.58, 0.62).multiplyScalar(1 - night * 0.92);
    zen.lerp(grey, w.cloud * 0.75 * (1 - w.tintAmt));
    hor.lerp(grey.clone().multiplyScalar(1.1), w.cloud * 0.65 * (1 - w.tintAmt));
    zen.multiplyScalar(1 - w.dark * 0.7);
    hor.multiplyScalar(1 - w.dark * 0.6);
    const u = this.skyUniforms;
    u.uSunDir.value.copy(sd);
    u.uNight.value = night;
    u.uZenith.value.copy(zen);
    u.uHorizon.value.copy(hor);
    u.uCloud.value = clamp(w.cloud, 0, 1);
    u.uCloudCol.value.setRGB(1, 1, 1).lerp(C(1, 0.72, 0.55), sunset * 0.6).multiplyScalar(lerp(1, 0.07, night) * (1 - w.dark * 0.75) * (1 - w.cloud * 0.35));
    u.uTint.value.copy(w.tint).multiplyScalar(1 - night * 0.8);
    u.uTintAmt.value = w.tintAmt;
    u.uSunVis.value = clamp(1 - w.cloud * 1.1 - w.tintAmt, 0, 1);
    u.uFlash.value = this.flash;

    // lights
    const sunVis = clamp(1 - w.cloud * 0.75 - w.dark * 0.8 - w.tintAmt * 0.5, 0.08, 1);
    const dayI = smoothstep(-0.05, 0.25, elev);
    const moonI = night * 0.16;
    if (elev > -0.02) {
      this.sun.position.copy(sd).multiplyScalar(1500);
      this.sun.color.setRGB(1, 0.96, 0.9).lerp(C(1, 0.62, 0.38), sunset);
      this.sun.intensity = 3.1 * dayI * sunVis + 0.02;
    } else {
      const md = new THREE.Vector3(-sd.x, Math.abs(sd.y) + 0.35, -sd.z).normalize();
      this.sun.position.copy(md).multiplyScalar(1500);
      this.sun.color.setRGB(0.6, 0.7, 1.0);
      this.sun.intensity = moonI * (1 - w.cloud * 0.6);
    }
    this.sun.intensity += this.flash * 2.5;
    this.hemi.color.copy(zen).lerp(C(0.8, 0.85, 0.95), 0.35 * (1 - night));
    this.hemi.groundColor.setRGB(0.36, 0.33, 0.27).multiplyScalar(lerp(1, 0.15, night));
    this.hemi.intensity = lerp(0.62, 0.1, night) * (1 - w.dark * 0.4) + this.flash * 1.5;

    // fog
    const fogC = hor.clone().lerp(w.tint, w.tintAmt * 0.9);
    if (w.snow > 0.05) fogC.lerp(C(0.85, 0.88, 0.92).multiplyScalar(1 - night * 0.85), w.snow * 0.7);
    this.fog.color.copy(fogC);
    this.fog.density = 0.00014 + w.fog * 0.004 + w.cloud * 0.00006;
    this.renderer.toneMappingExposure = lerp(0.88, 1.2, night) * (1 + w.dark * 0.15);

    // shared shader uniforms
    this.env.uWet.value = w.wet;
    this.env.uWind.value = w.wind;
    this.env.uSnow.value = w.snow;
    this.env.uSand.value = w.sand;

    // sky follows camera
    this.sky.position.copy(camera.position);

    // shadow frustum follows focus, scaled with view distance
    const S = this.shadowSize;
    const cam = this.sun.shadow.camera;
    if (cam.right !== S) {
      cam.left = -S; cam.right = S; cam.top = S; cam.bottom = -S;
      cam.updateProjectionMatrix();
    }
    // snap to texel grid to avoid shimmering
    const texel = (2 * S) / this.sun.shadow.mapSize.x;
    const fx = Math.round(focus.x / texel) * texel, fz = Math.round(focus.z / texel) * texel;
    this.sun.target.position.set(fx, focus.y, fz);
    this.sun.position.add(this.sun.target.position);
    this.sun.target.updateMatrixWorld();

    // environment map refresh
    this.envTimer -= dt;
    const key = `${(elev * 20) | 0}_${(w.cloud * 10) | 0}_${(w.tintAmt * 10) | 0}_${(w.dark * 10) | 0}`;
    if (this.envTimer <= 0 && key !== this.lastEnvKey) {
      this.envTimer = 1.0;
      this.lastEnvKey = key;
      this.envGround.material.color.copy(C(0.24, 0.24, 0.21).multiplyScalar(lerp(1, 0.1, night)));
      const prev = this.envRT;
      this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 200);
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = lerp(0.75, 0.16, night);
      if (prev) prev.dispose();
    }
  }

  lightning(power = 1) {
    this.flash = Math.min(2.5, this.flash + power);
  }
}
