import * as THREE from 'three';

// Procedural facade shader used by every building box, building cell, and facade debris piece.
// Each instance carries building-local coordinates, so windows, balconies, shop fronts, interior
// rooms (interior mapping) and damage stay correctly attached even when a piece flies off.

const VERT_HEAD = /* glsl */ `
attribute vec3 aOffset;
attribute vec3 aSize;
attribute vec3 aBDim;
attribute vec3 aColor;
attribute vec4 aParams;
varying vec3 vLocal;
varying vec3 vObjN;
varying vec3 vViewL;
flat varying vec4 vParams;
flat varying vec3 vBDim;
flat varying vec3 vColor;
uniform float uQuake;
uniform float uTime;
`;

const VERT_BODY = /* glsl */ `
vLocal = aOffset + (position + vec3(0.5, 0.0, 0.5)) * aSize;
vObjN = normal;
vParams = aParams;
vBDim = aBDim;
vColor = aColor;
if (uQuake > 0.0 && aParams.w < 1.5) {
  float hh = vLocal.y / max(aBDim.y, 1.0);
  float sw = uQuake * hh * (0.5 + 0.5 * hh) * (0.6 + 0.4 * sin(aParams.z));
  float ph = uTime * 8.0 + aParams.z;
  transformed.x += sin(ph) * sw / max(aSize.x, 0.01);
  transformed.z += cos(ph * 1.31) * sw * 0.7 / max(aSize.z, 0.01);
}
{
  mat4 fMM = modelMatrix * instanceMatrix;
  vec3 fW = (fMM * vec4(transformed, 1.0)).xyz;
  vViewL = aSize * (inverse(mat3(fMM)) * (fW - cameraPosition));
}
`;

const FRAG_HEAD = /* glsl */ `
varying vec3 vLocal;
varying vec3 vObjN;
varying vec3 vViewL;
flat varying vec4 vParams;
flat varying vec3 vBDim;
flat varying vec3 vColor;
uniform float uNight;
uniform float uTime;
uniform float uSnow;
uniform float uSand;
uniform float uWet;
vec3 gEmis = vec3(0.0);
float gRough = 0.9;
float gMetal = 0.0;
float gLodMix = 0.0;
vec3 gFarCol = vec3(0.5);
vec3 gFarEmis = vec3(0.0);

float fh1(float n) { return fract(sin(n) * 43758.5453123); }
float fh2(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float fh3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float fnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fh2(i), fh2(i + vec2(1.0, 0.0)), f.x), mix(fh2(i + vec2(0.0, 1.0)), fh2(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec3 pastel(float h) {
  vec3 c = 0.5 + 0.5 * cos(6.2831 * (h + vec3(0.0, 0.33, 0.67)));
  return mix(vec3(0.86, 0.82, 0.74), c, 0.28);
}

// Interior mapping: ray-trace a virtual room behind the window
vec3 interiorRoom(vec2 f, vec3 V, vec3 T, vec3 N, float bw, float fhgt, float depth, float rid, int kind) {
  vec3 d = vec3(dot(V, T) / bw, V.y / fhgt, dot(V, -N) / depth);
  d.z = max(d.z, 1e-3);
  vec3 o = vec3(f, 0.0);
  float tx = (d.x > 0.0 ? (1.0 - o.x) : o.x) / max(abs(d.x), 1e-4);
  float ty = (d.y > 0.0 ? (1.0 - o.y) : o.y) / max(abs(d.y), 1e-4);
  float tz = 1.0 / d.z;
  float t = min(min(tx, ty), tz);
  vec3 p = o + d * t;
  vec3 wc = kind == 1 ? vec3(0.88, 0.88, 0.86) : kind == 2 ? mix(vec3(0.95, 0.9, 0.8), pastel(rid), 0.5) : pastel(rid);
  vec3 c;
  float fr = fh1(rid * 7.3);
  if (t == tz) {
    c = wc * 0.85;
    if (kind == 2) {
      // shop shelves
      float sh = step(0.5, fract(p.y * 5.0));
      c = mix(c, mix(vec3(0.8, 0.3, 0.2), vec3(0.2, 0.5, 0.8), fh1(floor(p.x * 6.0) + rid)), sh * step(p.y, 0.8));
    } else if (kind == 1) {
      if (p.y < 0.35 && abs(fract(p.x * 2.0) - 0.5) < 0.3) c = vec3(0.35, 0.36, 0.4);
    } else {
      if (p.y < 0.45 && abs(p.x - (0.3 + 0.4 * fr)) < 0.22) c = mix(vec3(0.3, 0.2, 0.13), vec3(0.55, 0.5, 0.45), fh1(rid * 3.7));
      if (p.y > 0.52 && p.y < 0.72 && abs(p.x - (0.72 - 0.44 * fr)) < 0.12) c = fr > 0.5 ? vec3(0.06) : vec3(0.62, 0.42, 0.3);
    }
  } else if (t == ty) {
    if (d.y > 0.0) {
      c = vec3(0.92);
      float lp = length((p.xz - vec2(0.5, 0.45)) * vec2(1.0, 1.5));
      c += vec3(1.0, 0.9, 0.7) * smoothstep(0.2, 0.0, lp) * 2.0;
      if (kind == 1) c += vec3(1.5) * step(0.82, fract(p.x * 3.0)) * step(0.5, fract(p.z * 3.0));
    } else {
      c = kind == 1 ? vec3(0.42, 0.44, 0.47) : mix(vec3(0.42, 0.28, 0.17), vec3(0.6, 0.47, 0.33), fh1(rid * 2.1));
      if (kind == 0 && length((p.xz - vec2(0.5, 0.55)) * vec2(1.0, 1.4)) < 0.25) c = mix(c, pastel(rid + 0.4) * 0.7, 0.8);
    }
  } else {
    c = wc * 0.7;
    if (kind == 0 && p.y < 0.5 && p.z > 0.4) c = mix(c, vec3(0.3, 0.22, 0.16), 0.6 * step(0.5, fr));
  }
  c *= 1.0 - 0.5 * p.z;
  return c;
}

void facadeEval(inout vec3 albedo) {
  int pk = int(vParams.x + 0.5);
  int style = pk - (pk / 32) * 32;
  int front = pk / 32;
  float floorH = max(vParams.y, 1.0);
  float seed = vParams.z;
  float dmg = vParams.w;
  bool isDebris = dmg > 1.5;
  if (isDebris) dmg -= 2.0;
  vec3 n = vObjN;
  vec3 L = vLocal;
  vec3 B = vBDim;
  float eps = 0.09;
  vec3 wall = vColor;
  float dist = length(vViewL);
  gRough = 0.88; gMetal = 0.0; gEmis = vec3(0.0);
  float fwPix = max(max(fwidth(vLocal.x), fwidth(vLocal.y)), fwidth(vLocal.z));

  int face;
  bool ext;
  float hc = 0.0, wallLen = 1.0;
  vec3 T = vec3(1.0, 0.0, 0.0), N = vec3(0.0, 0.0, 1.0);
  if (n.y > 0.5) { face = 4; ext = L.y > B.y - eps; }
  else if (n.y < -0.5) { face = 5; ext = L.y < eps; }
  else if (n.x > 0.5) { face = 1; ext = L.x > B.x - eps; hc = B.z - L.z; wallLen = B.z; T = vec3(0.0, 0.0, -1.0); N = vec3(1.0, 0.0, 0.0); }
  else if (n.x < -0.5) { face = 3; ext = L.x < eps; hc = L.z; wallLen = B.z; T = vec3(0.0, 0.0, 1.0); N = vec3(-1.0, 0.0, 0.0); }
  else if (n.z > 0.5) { face = 0; ext = L.z > B.z - eps; hc = L.x; wallLen = B.x; T = vec3(1.0, 0.0, 0.0); N = vec3(0.0, 0.0, 1.0); }
  else { face = 2; ext = L.z < eps; hc = B.x - L.x; wallLen = B.x; T = vec3(-1.0, 0.0, 0.0); N = vec3(0.0, 0.0, -1.0); }

  float fl = floor(L.y / floorH);
  float fy = fract(L.y / floorH);
  float soot = dmg * smoothstep(0.3, 0.75, fnoise(L.xy * 0.21 + L.zy * 0.19 + seed));

  // ---------------------------------------------------------------- exposed interiors
  if (!ext) {
    if (face == 4) {
      float r = fh2(vec2(fl, floor(L.x / 4.0) + floor(L.z / 4.0) * 7.0) + seed);
      float plank = fh2(floor(L.xz * vec2(0.6, 5.0)));
      albedo = r < 0.55 ? vec3(0.5, 0.36, 0.22) * (0.8 + 0.25 * plank) : vec3(0.62, 0.6, 0.56) * (0.9 + 0.1 * step(0.5, fract(L.x * 2.0)));
    } else if (face == 5) {
      albedo = vec3(0.85, 0.84, 0.82);
    } else {
      float rid = fh3(vec3(fl, floor(hc / 3.5), seed));
      albedo = pastel(rid);
      if (fy < 0.07 || fy > 0.95) albedo = vec3(0.56, 0.55, 0.53);
      else if (fy < 0.11) albedo = vec3(0.32, 0.23, 0.17);
    }
    if (style == 8 || style == 12 || style == 15 || style == 14) albedo = vec3(0.55, 0.54, 0.5);
    albedo *= 0.82 + 0.18 * fnoise(L.xz * 1.3 + L.y);
    albedo *= 1.0 - 0.8 * max(soot, isDebris ? 0.25 : 0.0);
    return;
  }

  // ---------------------------------------------------------------- roofs
  if (face == 4) {
    float edge = min(min(L.x, B.x - L.x), min(L.z, B.z - L.z));
    float gn = fnoise(L.xz * 0.45 + seed) * 0.6 + fnoise(L.xz * 3.1) * 0.4;
    albedo = mix(vec3(0.22, 0.22, 0.23), vec3(0.36, 0.35, 0.33), gn);
    if (style == 12) {
      float row = fract(L.z / 0.85);
      albedo = mix(vec3(0.95, 0.8, 0.12), vec3(0.1, 0.42, 0.22), step(0.5, fract(L.x / 14.0)));
      albedo *= row < 0.35 ? 0.5 : 1.0;
    } else if (style == 15) {
      albedo = vec3(0.08);
    } else if (edge < 0.45) albedo = mix(wall, vec3(0.62), 0.5);
    else if (style == 6 || style == 5) {
      // mall/office roof: light membrane with HVAC grid
      albedo = mix(vec3(0.55, 0.56, 0.57), vec3(0.65), gn);
    }
    float sn = smoothstep(0.1, 0.9, uSnow * 1.4 - gn * 0.3);
    albedo = mix(albedo, vec3(0.94, 0.96, 1.0), sn);
    albedo = mix(albedo, vec3(0.78, 0.62, 0.4), smoothstep(0.0, 1.0, uSand * 1.2 - gn * 0.3) * 0.85);
    albedo *= 1.0 - 0.85 * soot;
    gRough = 0.95;
    return;
  }
  if (face == 5) { albedo = vec3(0.3); return; }

  // ---------------------------------------------------------------- walls
  float bayW = 3.2;
  vec2 wx = vec2(0.25, 0.75);
  vec2 wy = vec2(0.25, 0.82);
  vec3 frameC = vec3(0.93);
  vec3 trim = mix(wall, vec3(1.0), 0.45);
  int kind = 0;
  bool seams = false, brick = false, cornice = false, pilaster = false, shop = false, ribs = false;
  bool arch = false, trapez = false, rustic = false, curtainWall = false, noWin = false;
  float balcony = 0.0;
  float roomDepth = 4.5;
  bool isFront = face == front;
  float bh = fh1(seed * 1.7);

  if (style == 0) { bayW = 3.8; wx = vec2(0.3, 0.7); wy = vec2(0.2, 0.8); cornice = true; pilaster = bh > 0.4; rustic = true;
    shop = fl < 0.5 && isFront && bh < 0.55; frameC = bh > 0.5 ? vec3(0.95) : vec3(0.36, 0.25, 0.16); }
  else if (style == 1) { bayW = 3.3; wx = vec2(0.28, 0.72); wy = vec2(0.22, 0.8); cornice = true; balcony = 0.22; rustic = true;
    shop = fl < 0.5 && isFront && bh < 0.6; trim = mix(wall, vec3(1.0), 0.35); }
  else if (style == 2) { bayW = 3.0; wx = vec2(0.24, 0.66); wy = vec2(0.3, 0.8); brick = bh < 0.65; balcony = (face == 0 || face == 2) ? 0.5 : 0.0;
    frameC = bh > 0.3 ? vec3(0.93) : vec3(0.4, 0.3, 0.2); }
  else if (style == 3) { bayW = 3.0; wx = vec2(0.22, 0.78); wy = vec2(0.3, 0.8); seams = true; balcony = (face == 0 || face == 2) ? 0.45 : 0.0; }
  else if (style == 4) { bayW = 3.0; wx = vec2(0.12, 0.88); wy = vec2(0.14, 0.9); balcony = 0.3; shop = fl < 0.5 && bh < 0.6;
    frameC = vec3(0.25, 0.26, 0.28); roomDepth = 5.0; }
  else if (style == 5) { curtainWall = true; kind = 1; roomDepth = 6.0; }
  else if (style == 6) { bayW = 6.0; noWin = fl > 0.5; shop = fl < 0.5; wx = vec2(0.04, 0.96); wy = vec2(0.06, 0.68); kind = 2; roomDepth = 9.0; }
  else if (style == 7) { bayW = 3.4; wx = vec2(0.3, 0.7); wy = vec2(0.32, 0.78); frameC = bh > 0.3 ? vec3(0.95) : vec3(0.45, 0.3, 0.18); brick = bh > 0.85; }
  else if (style == 8) { bayW = 6.0; ribs = true; wx = vec2(0.06, 0.94); wy = vec2(0.66, 0.86); frameC = vec3(0.5); roomDepth = 10.0; }
  else if (style == 9) { bayW = 3.4; wx = vec2(0.1, 0.9); wy = vec2(0.22, 0.86); seams = bh > 0.5; brick = bh < 0.3; }
  else if (style == 10) { bayW = 4.6; wx = vec2(0.36, 0.64); wy = vec2(0.18, 0.78); arch = true; pilaster = true; cornice = true; frameC = vec3(0.5, 0.42, 0.25); trim = vec3(0.98); }
  else if (style == 11) { bayW = 4.4; wx = vec2(0.28, 0.72); wy = vec2(0.18, 0.74); trapez = true; frameC = vec3(0.4, 0.26, 0.15); cornice = true; }
  else if (style == 12) { noWin = true; }
  else if (style == 13) { bayW = 5.2; wx = vec2(0.22, 0.78); wy = vec2(0.14, 0.82); arch = true; pilaster = true; cornice = true; rustic = true; trim = vec3(0.97, 0.96, 0.92); }
  else if (style == 14) { bayW = 3.6; wx = vec2(0.14, 0.86); wy = vec2(0.32, 0.76); seams = true; }
  else if (style == 15) { noWin = true; }

  float nb = max(1.0, floor(wallLen / bayW + 0.5));
  float bw = wallLen / nb;
  {
    float wf = noWin ? 0.0 : curtainWall ? 0.75 : (wx.y - wx.x) * (wy.y - wy.x) + balcony * 0.3;
    gLodMix = smoothstep(0.55, 1.5, fwPix * 7.0 / min(bw, floorH));
    gFarCol = mix(wall * 0.92, curtainWall ? wall * 0.7 : vec3(0.17, 0.19, 0.22), clamp(wf, 0.0, 0.9));
    if (style == 15) gFarCol = vec3(0.85, 0.55, 0.5);
    if (style == 12) gFarCol = vec3(0.62);
    float cellLit = step(fh3(vec3(floor(hc / (bw * 2.0)), floor(fl / 2.0), float(face) + seed)), 0.3 * uNight);
    gFarEmis = vec3(1.0, 0.78, 0.5) * cellLit * uNight * 0.05 * wf;
  }
  float bay = floor(hc / bw);
  float fx = fract(hc / bw);
  float wid = fh3(vec3(bay, fl, float(face) + seed * 3.17));
  float stack = fh3(vec3(bay, 7.0, float(face) + seed * 1.37));
  float topBand = B.y - L.y;

  // base wall material
  vec3 col = wall;
  float wn = fnoise(vec2(hc * 0.35, L.y * 0.08) + seed);
  col *= 0.9 + 0.14 * wn;
  if (brick) {
    float rowH = 0.077;
    float row = floor(L.y / rowH);
    float off = mod(row, 2.0) * 0.125;
    vec2 bc = vec2(floor((hc + off) / 0.25), row);
    float mortar = step(fract(L.y / rowH), 0.13) + step(fract((hc + off) / 0.25), 0.05);
    col *= 0.86 + 0.22 * fh2(bc + seed);
    if (mortar > 0.0 && dist < 120.0) col = mix(col, vec3(0.8, 0.78, 0.74), 0.55);
  }
  if (seams && dist < 400.0) {
    if (fx < 0.012 || fx > 0.988 || fy < 0.018) col *= 0.72;
    // accent stripe for panel blocks
    if (style == 3 && bh > 0.55 && abs(fx - 0.5) > 0.42) col = mix(col, 0.5 + 0.5 * cos(6.2831 * (bh + vec3(0.0, 0.33, 0.67))), 0.45);
  }
  if (style == 4) {
    float grp = fh1(floor(bay / 3.0) + seed);
    if (grp > 0.55) col = mix(col, 0.45 + 0.4 * cos(6.2831 * (fh1(seed * 9.1) + vec3(0.0, 0.33, 0.67))), 0.65);
  }
  if (ribs) {
    col *= 0.86 + 0.14 * step(0.5, fract(hc / 0.32));
  }
  if (style == 12) {
    // stadium stand: concrete with vertical ribs; field side shows seat rows
    col = vec3(0.62, 0.62, 0.6) * (0.85 + 0.15 * step(0.5, fract(hc / 4.0)));
    if (isFront) {
      float row = fract(L.y / 0.6);
      col = mix(vec3(0.95, 0.8, 0.1), vec3(0.1, 0.42, 0.22), step(0.5, fract(hc / 14.0)));
      col *= row < 0.3 ? 0.45 : 1.0;
    }
  }
  if (style == 15) {
    col = mod(floor(L.y / 7.0), 2.0) < 0.5 ? vec3(0.78, 0.22, 0.17) : vec3(0.92, 0.9, 0.86);
    col *= mix(1.0, 0.45, smoothstep(B.y - 6.0, B.y, L.y));
  }
  if (style == 6) {
    // mall: big composite panels and sign band
    col *= 0.9 + 0.1 * step(0.5, fract(hc / 3.0)) * step(0.5, fract(L.y / 1.5) + 0.3);
    if (fl < 0.5 && fy > 0.74 && fy < 0.95) {
      vec3 sc = 0.5 + 0.5 * cos(6.2831 * (fh1(seed + bay * 0.37) + vec3(0.0, 0.33, 0.67)));
      col = sc;
      gEmis = sc * uNight * 0.9;
    }
  }
  if (rustic && fl < 0.5 && dist < 250.0) {
    if (fract(L.y / 0.45) < 0.08) col *= 0.75;
  }
  if (pilaster && (fx < 0.07 || fx > 0.93) && fl > 0.5) col = mix(col, trim, 0.6);
  if (cornice) {
    if (topBand < 1.1) col = mix(col, trim, 0.8) * (topBand < 0.25 ? 0.75 : 1.0) * (abs(topBand - 0.7) < 0.08 ? 0.7 : 1.0);
    if (fl > 0.5 && fl < 1.5 && fy < 0.07) col = mix(col, trim, 0.8);
  }
  // plinth & ground dirt
  if (L.y < 0.6 && style != 15) col = wall * 0.55;
  col *= mix(0.72, 1.0, smoothstep(0.0, 2.6, L.y));
  // corner AO
  float ce = min(hc, wallLen - hc);
  col *= 0.86 + 0.14 * smoothstep(0.0, 0.7, ce);
  // grime streaks
  col *= 0.92 + 0.08 * fnoise(vec2(hc * 1.7, L.y * 0.06) + seed * 2.0);
  albedo = col;

  // ---------------------------------------------------------------- openings
  if (noWin || L.y < 0.55 || topBand < 0.3) {
    albedo *= 1.0 - 0.85 * soot;
    albedo *= 1.0 - uWet * 0.22;
    return;
  }
  float lit = step(fh1(wid * 91.7 + 3.0), 0.06 + uNight * 0.4);
  vec3 warm = mix(vec3(1.0, 0.76, 0.48), vec3(0.85, 0.92, 1.0), step(0.78, fh1(wid * 13.1)));
  float dayIn = 0.2 * (1.0 - uNight);
  bool broken = isDebris || wid < dmg * 1.15;

  if (curtainWall) {
    // glass curtain wall with mullions and spandrels
    float mx = fract(hc / 1.5);
    bool mull = mx < 0.035 || mx > 0.965;
    bool spand = fy < 0.2;
    if (mull) { albedo = vec3(0.3, 0.32, 0.34); gMetal = 0.7; gRough = 0.35; }
    else if (spand) { albedo = wall * 0.55; gMetal = 0.6; gRough = 0.2; }
    else {
      vec2 f = vec2(fx, (fy - 0.2) / 0.8);
      vec3 inter = dist < 380.0 ? interiorRoom(vec2(mx, f.y), vViewL, T, N, 1.5, floorH * 0.8, roomDepth, wid, 1) : vec3(0.5);
      float litO = step(fh1(wid * 31.7), 0.15 + uNight * 0.55);
      albedo = wall * 0.75 + 0.05;
      gMetal = 0.82; gRough = 0.05;
      gEmis = inter * (dayIn * 0.6 + litO * uNight * 1.6 * vec3(0.92, 0.95, 1.0));
      if (broken) { albedo = vec3(0.02); gMetal = 0.0; gRough = 1.0; gEmis = inter * 0.04; }
    }
    albedo *= 1.0 - 0.85 * soot;
    return;
  }

  // door on the front face, ground floor
  bool door = false;
  if (fl < 0.5 && isFront && !shop) {
    float doorEvery = style == 7 ? 99.0 : (style == 3 || style == 2 ? 4.0 : 3.0);
    float db = style == 7 ? floor(nb * 0.5) : bay;
    if (style == 7 ? (bay == db) : (mod(bay + 1.0, doorEvery) < 0.5)) {
      if (fx > 0.3 && fx < 0.7 && fy < 0.72) door = true;
      if (fx > 0.24 && fx < 0.76 && fy > 0.74 && fy < 0.8 && style != 7) { albedo = vec3(0.8); }
    }
  }
  if (door) {
    albedo = style == 7 ? vec3(0.4, 0.26, 0.15) : vec3(0.22, 0.2, 0.18);
    if (abs(fx - 0.5) < 0.012) albedo *= 0.5;
    gRough = 0.6;
    gEmis = vec3(1.0, 0.85, 0.6) * uNight * step(0.66, fy) * 0.6;
    return;
  }

  // shop front
  if (shop) {
    vec2 sx = style == 6 ? wx : vec2(0.06, 0.94);
    vec2 sy = style == 6 ? wy : vec2(0.07, 0.7);
    if (style != 6 && fy > 0.76 && fy < 0.94 && fx > 0.04 && fx < 0.96) {
      vec3 sc = 0.5 + 0.5 * cos(6.2831 * (fh1(seed * 3.3 + bay * 0.21) + vec3(0.0, 0.33, 0.67)));
      albedo = sc * 0.9;
      gEmis = sc * uNight * 1.2;
      return;
    }
    if (fx > sx.x && fx < sx.y && fy > sy.x && fy < sy.y) {
      float wu = (fx - sx.x) / (sx.y - sx.x);
      bool fr = abs(wu - 0.5) < 0.008 || fy < sy.x + 0.02 || fy > sy.y - 0.02;
      if (fr) { albedo = vec3(0.2); return; }
      vec2 f = vec2(fx, (fy - sy.x) / (sy.y - sy.x));
      vec3 inter = dist < 380.0 ? interiorRoom(f, vViewL, T, N, bw, floorH * (sy.y - sy.x), roomDepth, wid, 2) : vec3(0.6);
      albedo = vec3(0.4, 0.43, 0.46);
      gMetal = 0.7; gRough = 0.05;
      gEmis = inter * (0.45 * (1.0 - uNight) + uNight * 1.5);
      if (broken) { albedo = vec3(0.02); gMetal = 0.0; gRough = 1.0; gEmis = inter * 0.04; }
      return;
    }
  }

  // balconies (vertical stacks)
  if (balcony > 0.0 && fl > 0.5 && stack < balcony && fx > 0.07 && fx < 0.93 && fy < 0.86) {
    float bt = fh1(wid * 17.3);
    vec3 panelC = bt < 0.33 ? vec3(0.9, 0.89, 0.86) : bt < 0.55 ? mix(wall, vec3(0.6, 0.7, 0.85), 0.5) : bt < 0.75 ? vec3(0.72, 0.68, 0.6) : vec3(0.55, 0.57, 0.6);
    if (fy < 0.045) { albedo = vec3(0.45); return; }
    if (fy < 0.4) {
      albedo = panelC;
      if (bt > 0.75 && dist < 150.0) albedo *= 0.85 + 0.15 * step(0.5, fract(hc * 8.0));
      albedo *= 1.0 - 0.85 * soot;
      return;
    }
    bool glazed = fh1(wid * 23.9) < 0.6;
    float wu = fx;
    if (glazed && (fract(wu * 4.0) < 0.06 || fy < 0.43 || fy > 0.83)) { albedo = vec3(0.92); return; }
    vec3 inter = dist < 380.0 ? interiorRoom(vec2(fx, (fy - 0.4) / 0.46), vViewL, T, N, bw, floorH * 0.46, 1.6, wid, 0) : vec3(0.4);
    albedo = glazed ? vec3(0.42, 0.45, 0.5) : vec3(0.05);
    gMetal = glazed ? 0.7 : 0.0; gRough = glazed ? 0.06 : 0.9;
    gEmis = inter * (dayIn + lit * uNight * 1.4 * warm) * (glazed ? 1.0 : 0.6);
    if (broken) { albedo = vec3(0.03); gMetal = 0.0; gRough = 1.0; }
    return;
  }

  // regular windows
  bool inWin = fx > wx.x && fx < wx.y && fy > wy.x && fy < wy.y;
  float wwm = (wx.y - wx.x) * bw;
  float whm = (wy.y - wy.x) * floorH;
  float wu = (fx - wx.x) / (wx.y - wx.x);
  float wv = (fy - wy.x) / (wy.y - wy.x);
  if (inWin && arch) {
    float r = wwm * 0.5;
    float yy = wv * whm - (whm - r);
    if (yy > 0.0 && length(vec2((wu - 0.5) * wwm, yy)) > r) inWin = false;
  }
  if (inWin && trapez && wv > 0.78) {
    if (abs(wu - 0.5) > 0.5 - (wv - 0.78) * 1.6) inWin = false;
  }
  // window surround / sill
  float sur = 0.14;
  bool nearWin = fx > wx.x - sur / bw && fx < wx.y + sur / bw && fy > wy.x - sur / floorH && fy < wy.y + sur / floorH;
  if (!inWin) {
    if (nearWin && (style == 0 || style == 1 || style == 13 || style == 10 || style == 11)) albedo = mix(albedo, trim, 0.7);
    if (fx > wx.x - 0.02 && fx < wx.y + 0.02 && fy < wy.x && fy > wy.x - 0.05) albedo = vec3(0.7);
    if (style == 11 && fy > 0.86 && fy < 0.97) {
      // majolica ornament band
      float o = step(0.5, fract(hc / 0.6 + step(0.5, fract(L.y * 3.0)) * 0.5));
      albedo = mix(vec3(0.18, 0.45, 0.6), vec3(0.25, 0.55, 0.35), o);
      if (abs(fract(hc / 1.2) - 0.5) < 0.12) albedo = vec3(0.85, 0.7, 0.2);
    }
    albedo *= 1.0 - 0.85 * soot;
    albedo *= 1.0 - uWet * 0.22;
    gRough = mix(gRough, 0.4, uWet * 0.5);
    return;
  }
  float ft = 0.07;
  bool frame = wu * wwm < ft || (1.0 - wu) * wwm < ft || wv * whm < ft || (1.0 - wv) * whm < ft;
  if (wwm > 1.1 && abs(wu - 0.5) * wwm < 0.035) frame = true;
  if (abs(wv - 0.72) * whm < 0.03 && !arch) frame = true;
  if (frame && !broken) { albedo = frameC; gRough = 0.5; return; }
  int ik = style == 9 ? 1 : 0;
  vec3 inter = dist < 380.0 ? interiorRoom(vec2(fx, fy), vViewL, T, N, bw, floorH, roomDepth, wid, ik) : pastel(wid) * 0.45;
  vec3 em = inter * (dayIn + lit * uNight * 1.6 * warm);
  float cur = fh1(wid * 5.3);
  if (cur < 0.42 && style != 10) {
    float cw = 0.16 + 0.12 * cur;
    if (wu < cw || wu > 1.0 - cw) em = mix(vec3(0.75, 0.6, 0.45), vec3(0.6, 0.65, 0.78), fh1(wid * 2.2)) * (dayIn * 1.5 + lit * uNight * 1.3 * warm);
  }
  if (style == 10) em = inter * dayIn + vec3(1.0, 0.7, 0.35) * uNight * 0.5;
  albedo = vec3(0.4, 0.43, 0.47);
  gMetal = 0.72; gRough = 0.05;
  gEmis = em;
  if (broken) { albedo = vec3(0.02); gMetal = 0.0; gRough = 1.0; gEmis = inter * 0.03; }
}
`;

export function createFacadeMaterial(shared) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = shared.uNight;
    sh.uniforms.uTime = shared.uTime;
    sh.uniforms.uSnow = shared.uSnow;
    sh.uniforms.uSand = shared.uSand;
    sh.uniforms.uWet = shared.uWet;
    sh.uniforms.uQuake = shared.uQuake;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_HEAD)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_BODY);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_HEAD)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfacadeEval(diffuseColor.rgb);\nif (gLodMix > 0.0) { diffuseColor.rgb = mix(diffuseColor.rgb, gFarCol, gLodMix); gEmis = mix(gEmis, gFarEmis, gLodMix); gMetal = mix(gMetal, 0.2, gLodMix); gRough = mix(gRough, 0.7, gLodMix); }')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = gRough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = gMetal;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gEmis;');
  };
  mat.customProgramCacheKey = () => 'facade-v3';
  return mat;
}

// Instanced attribute helper for facade meshes
export function addFacadeAttributes(geometry, capacity) {
  const mk = (n) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * n), n);
    a.setUsage(THREE.DynamicDrawUsage);
    return a;
  };
  const attrs = { aOffset: mk(3), aSize: mk(3), aBDim: mk(3), aColor: mk(3), aParams: mk(4) };
  for (const k in attrs) geometry.setAttribute(k, attrs[k]);
  return attrs;
}

export function setFacadeInstance(attrs, i, off, size, bdim, color, params) {
  attrs.aOffset.setXYZ(i, off[0], off[1], off[2]);
  attrs.aSize.setXYZ(i, size[0], size[1], size[2]);
  attrs.aBDim.setXYZ(i, bdim[0], bdim[1], bdim[2]);
  attrs.aColor.setXYZ(i, color[0], color[1], color[2]);
  attrs.aParams.setXYZW(i, params[0], params[1], params[2], params[3]);
}

export function copyFacadeInstance(src, si, dst, di) {
  for (const k of ['aOffset', 'aSize', 'aBDim', 'aColor', 'aParams']) {
    const a = src[k], b = dst[k], n = a.itemSize;
    for (let c = 0; c < n; c++) b.array[di * n + c] = a.array[si * n + c];
  }
}

// Unit box with y in [0,1], x/z in [-0.5,0.5]
export function makeUnitBox() {
  const g = new THREE.BoxGeometry(1, 1, 1);
  g.translate(0, 0.5, 0);
  return g;
}
