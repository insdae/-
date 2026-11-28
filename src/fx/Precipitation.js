import * as THREE from 'three';

// Camera-wrapped GPU precipitation. Each layer is one draw call; intensity controls instance count.
const VERT = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime;
uniform vec3 uCam;
uniform vec3 uBox;
uniform vec3 uVel;
uniform float uSize;
uniform float uStretch;
uniform float uSwirl;
varying vec2 vUv;
varying float vFade;
#include <fog_pars_vertex>
void main() {
  vec3 p = aSeed.xyz * uBox;
  vec3 vel = uVel * (0.8 + 0.4 * aSeed.w);
  p += vel * uTime;
  p.x += sin(uTime * 1.3 + aSeed.w * 20.0) * uSwirl;
  p.z += cos(uTime * 1.1 + aSeed.w * 17.0) * uSwirl;
  // wrap around camera
  vec3 origin = uCam - uBox * 0.5;
  p = origin + mod(p - origin, uBox);
  vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 dir = normalize(vel + vec3(1e-4));
  vec3 up = mix(camUp, dir, step(0.5, uStretch));
  vec3 right = normalize(cross(up, normalize(cameraPosition - p) + vec3(1e-4)));
  if (uStretch < 0.5) right = camRight;
  float s = uSize * (0.7 + 0.6 * fract(aSeed.w * 13.0));
  vec3 wp = p + right * position.x * s + up * position.y * s * max(1.0, uStretch);
  vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  vUv = position.xy + 0.5;
  float d = length(p - uCam);
  vFade = smoothstep(uBox.x * 0.5, uBox.x * 0.3, d) * smoothstep(0.5, 3.0, d);
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uShape;
varying vec2 vUv;
varying float vFade;
#include <fog_pars_fragment>
void main() {
  vec2 c = vUv - 0.5;
  float a;
  if (uShape < 0.5) a = smoothstep(0.5, 0.0, abs(c.x) * 2.0) * smoothstep(0.5, 0.2, abs(c.y)); // streak
  else a = smoothstep(0.5, 0.15, length(c)); // round
  a *= uOpacity * vFade;
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor, a);
  #include <fog_fragment>
}`;

class Layer {
  constructor(scene, max, opts) {
    this.max = max;
    const geo = new THREE.InstancedBufferGeometry();
    const q = new THREE.PlaneGeometry(1, 1);
    geo.index = q.index;
    geo.setAttribute('position', q.attributes.position);
    const seeds = new Float32Array(max * 4);
    for (let i = 0; i < max * 4; i++) seeds[i] = Math.random();
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    geo.instanceCount = 0;
    this.uniforms = {
      uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(...opts.box) },
      uVel: { value: new THREE.Vector3(...opts.vel) }, uSize: { value: opts.size }, uStretch: { value: opts.stretch },
      uSwirl: { value: opts.swirl || 0 }, uColor: { value: new THREE.Color(...opts.color) }, uOpacity: { value: opts.opacity },
      uShape: { value: opts.shape }, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    };
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, fog: true,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    this.geo = geo;
    this.baseVel = new THREE.Vector3(...opts.vel);
    this.windK = opts.windK ?? 1;
    scene.add(this.mesh);
    this.level = 0;
  }
  update(t, cam, level, wind, light) {
    this.level = level;
    this.geo.instanceCount = Math.floor(this.max * Math.min(1, level));
    this.mesh.visible = this.geo.instanceCount > 0;
    this.uniforms.uTime.value = t;
    this.uniforms.uCam.value.copy(cam);
    this.uniforms.uVel.value.set(this.baseVel.x + wind.x * this.windK, this.baseVel.y, this.baseVel.z + wind.y * this.windK);
    this.light = light;
  }
}

export class Precipitation {
  constructor(scene) {
    this.layers = {
      rain: new Layer(scene, 14000, { box: [90, 60, 90], vel: [0, -24, 0], size: 0.06, stretch: 22, color: [0.7, 0.75, 0.82], opacity: 0.35, shape: 0, windK: 6 }),
      snow: new Layer(scene, 14000, { box: [110, 60, 110], vel: [0, -2.2, 0], size: 0.16, stretch: 0, swirl: 1.8, color: [1, 1, 1], opacity: 0.9, shape: 1, windK: 7 }),
      sand: new Layer(scene, 12000, { box: [120, 50, 120], vel: [0, -0.4, 0], size: 0.1, stretch: 6, swirl: 0.8, color: [0.85, 0.66, 0.42], opacity: 0.6, shape: 0, windK: 14 }),
      hail: new Layer(scene, 6000, { box: [90, 60, 90], vel: [0, -32, 0], size: 0.12, stretch: 2.2, color: [0.92, 0.96, 1], opacity: 0.85, shape: 1, windK: 4 }),
      ash: new Layer(scene, 9000, { box: [140, 70, 140], vel: [0, -1.4, 0], size: 0.12, stretch: 0, swirl: 1.2, color: [0.25, 0.23, 0.22], opacity: 0.85, shape: 1, windK: 4 }),
    };
    this.levels = { rain: 0, snow: 0, sand: 0, hail: 0, ash: 0 };
  }
  update(t, cam, wind, light) {
    for (const k in this.layers) {
      const L = this.layers[k];
      L.update(t, cam, this.levels[k], wind, light);
      const base = k === 'rain' ? [0.7, 0.75, 0.82] : k === 'snow' ? [1, 1, 1] : k === 'sand' ? [0.85, 0.66, 0.42] : k === 'hail' ? [0.92, 0.96, 1] : [0.25, 0.23, 0.22];
      L.uniforms.uColor.value.setRGB(base[0] * light, base[1] * light, base[2] * light);
    }
  }
}
