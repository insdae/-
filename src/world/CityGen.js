import { RNG, hash2, fbm2, clamp, smoothstep } from '../core/utils.js';
import { HALF, ZONE, escarpX, riverX, RIVER_HALF_W } from './constants.js';
import { ZoneMap } from './ZoneMap.js';
import { RoadNetwork, ROAD_TYPES } from './RoadNetwork.js';
import { STYLE, pickColor } from './styles.js';

export function railX(z) {
  return -1250 + 60 * Math.sin(z / 600 + 0.3);
}

// Major places (used by landmarks, minimap labels and spawn points)
export const PLACES = {
  roundSquare: { x: 0, z: 0, name: 'Круглая площадь' },
  monument: { x: 0, z: 0, name: 'Монумент Славы' },
  corpusGarden: { x: 0, z: 0, r: 112, name: 'Корпусной сад' },
  whiteArbor: { x: 1040, z: -40, name: 'Белая беседка' },
  ivanovaHora: { x: 990, z: -60, name: 'Ивановая гора' },
  cathedral: { x: 968, z: -185, name: 'Успенский собор' },
  museum: { x: 350, z: 300, name: 'Краеведческий музей' },
  theatreSquare: { x: 350, z: 222, name: 'Театральная площадь' },
  stadium: { x: 470, z: 650, name: 'Стадион «Ворскла»' },
  parkPobedy: { x: -560, z: 520, name: 'Парк Победы' },
  pond: { x: -560, z: 520, r: 70 },
  dendropark: { x: 640, z: -760, name: 'Дендропарк' },
  station: { x: 0, z: -420, name: 'Вокзал Полтава-Киевская' },
  riverPark: { x: 1390, z: -60, name: 'Набережная Ворсклы' },
};
PLACES.station.x = railX(-420) + 48;

export function districtAt(x, z) {
  if (Math.abs(x) > HALF - 6 || Math.abs(z) > HALF - 6) return 'edge';
  const rx = riverX(z);
  if (Math.abs(x - rx) < RIVER_HALF_W + 16) return 'river';
  if (x > rx) return 'eastbank';
  const ex = escarpX(z);
  if (x > ex + 95) return 'valley';
  if (x > ex - 60) return 'slope';
  const r = Math.hypot(x, z);
  if (r < 212) return 'roundsq';
  const rl = railX(z);
  if (Math.abs(x - rl) < 34) return 'rail';
  if (x < rl) return z > -650 ? 'industrial' : 'panel';
  if (z < -1650) return 'outskirts';
  if (z < -900 && z > -1360 && x > -860 && x < 760) return 'commercial';
  if (r < 990 && Math.abs(z) < 930) return 'historic';
  if (x > 280 && z > 960) return 'private';
  return 'panel';
}

export const DISTRICT_LABELS = [
  { x: -250, z: -380, name: 'Центр' },
  { x: 1380, z: 520, name: 'Подол' },
  { x: 1880, z: -300, name: 'Кобыщаны' },
  { x: -1600, z: 900, name: 'Промзона' },
  { x: -700, z: -1250, name: 'Половки' },
  { x: 300, z: -1500, name: 'Алмазный' },
  { x: -700, z: 1350, name: 'Огнивка' },
  { x: 700, z: 1450, name: 'Сады' },
  { x: -100, z: -1120, name: 'Деловой квартал' },
  { x: -1600, z: -1100, name: 'Левада' },
];

function inPark(x, z) {
  if (Math.hypot(x, z) < 113) return true;
  const pp = PLACES.parkPobedy;
  if (Math.abs(x - pp.x) < 210 && Math.abs(z - pp.z) < 190) return true;
  const dp = PLACES.dendropark;
  if (Math.abs(x - dp.x) < 190 && Math.abs(z - dp.z) < 130) return true;
  const rp = PLACES.riverPark;
  if (Math.abs(x - rp.x) < 150 && Math.abs(z - rp.z) < 260) return true;
  if (Math.hypot(x - 1000, z - 1050) < 0) return true;
  if (Math.abs(x - 1880) < 110 && Math.abs(z - 650) < 300) return true; // east bank park
  if (Math.hypot(x - PLACES.ivanovaHora.x, z - PLACES.ivanovaHora.z) < 95) return true;
  return false;
}

function reservedForStreets(x, z) {
  if (inPark(x, z)) return true;
  const st = PLACES.stadium;
  if (Math.abs(x - st.x) < 125 && Math.abs(z - st.z) < 105) return true;
  const ts = PLACES.theatreSquare;
  if (Math.abs(x - ts.x) < 70 && Math.abs(z - ts.z) < 50) return true;
  if (Math.abs(x - PLACES.museum.x) < 45 && Math.abs(z - PLACES.museum.z) < 22) return true;
  if (Math.hypot(x - PLACES.cathedral.x, z - PLACES.cathedral.z) < 60) return true;
  const sx = PLACES.station.x;
  if (Math.abs(x - sx) < 70 && Math.abs(z - PLACES.station.z) < 85) return true;
  return false;
}

const BUILD_LUT = ZoneMap.lut([ZONE.EMPTY]);
const TREE_LUT = ZoneMap.lut([ZONE.EMPTY, ZONE.PARK, ZONE.FOREST, ZONE.PLOT]);

export function generateCity(seed = 1709) {
  const rng = new RNG(seed);
  const zone = new ZoneMap();
  const roads = new RoadNetwork();
  const buildings = [];
  const trees = [];
  const lamps = [];
  const fences = [];
  const parked = [];
  const labels = [];

  // ---------------------------------------------------------------- base zones
  for (let j = 0; j < 2000; j++) {
    const z = -HALF + j * 2 + 1;
    const rx = riverX(z), ex = escarpX(z);
    for (let i = 0; i < 2000; i++) {
      const x = -HALF + i * 2 + 1;
      const k = j * 2000 + i;
      const dr = Math.abs(x - rx);
      if (dr < RIVER_HALF_W) zone.data[k] = ZONE.WATER;
      else if (dr < RIVER_HALF_W + 9) zone.data[k] = hash2(i >> 3, j >> 3) > 0.45 ? ZONE.SAND : ZONE.FOREST;
      else if (x > ex - 58 && x < ex + 95) zone.data[k] = ZONE.FOREST;
      else if (inPark(x, z)) zone.data[k] = ZONE.PARK;
    }
  }
  // pond
  zone.fillCircle(PLACES.pond.x, PLACES.pond.z, PLACES.pond.r, ZONE.WATER);
  // Corpus garden paths + monument plaza
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4 + Math.PI / 8;
    zone.fillSegment(Math.cos(a) * 20, Math.sin(a) * 20, Math.cos(a) * 112, Math.sin(a) * 112, 5, ZONE.PATH);
  }
  zone.fillRing(0, 0, 60, 66, ZONE.PATH);
  zone.fillCircle(0, 0, 24, ZONE.PLAZA);
  // Ivanova Hora plaza
  zone.fillCircle(PLACES.whiteArbor.x - 10, PLACES.whiteArbor.z, 46, ZONE.PLAZA);
  zone.fillCircle(PLACES.cathedral.x, PLACES.cathedral.z, 52, ZONE.PLAZA);
  zone.fillRect(PLACES.theatreSquare.x, PLACES.theatreSquare.z, 130, 86, 0, ZONE.PLAZA);
  zone.fillRect(PLACES.station.x + 30, PLACES.station.z, 90, 150, 0, ZONE.PLAZA);
  // park pobedy paths
  const pp = PLACES.parkPobedy;
  zone.fillRing(pp.x, pp.z, 82, 88, ZONE.PATH, [ZONE.PARK]);
  zone.fillSegment(pp.x - 205, pp.z, pp.x - 86, pp.z, 6, ZONE.PATH, [ZONE.PARK]);
  zone.fillSegment(pp.x + 86, pp.z, pp.x + 205, pp.z, 6, ZONE.PATH, [ZONE.PARK]);
  zone.fillSegment(pp.x, pp.z - 185, pp.x, pp.z - 86, 6, ZONE.PATH, [ZONE.PARK]);
  zone.fillSegment(pp.x, pp.z + 86, pp.x, pp.z + 185, 6, ZONE.PATH, [ZONE.PARK]);
  // river promenade
  for (let z = -320; z < 200; z += 4) {
    const x = riverX(z) - RIVER_HALF_W - 14;
    zone.fillCircle(x, z, 4, ZONE.PATH);
  }
  // stadium
  const st = PLACES.stadium;
  zone.fillRect(st.x, st.z, 240, 200, 0, ZONE.YARD);
  zone.fillRect(st.x, st.z, 112, 74, 0, ZONE.FIELD);
  // railway corridor
  for (let z = -HALF; z < HALF; z += 4) {
    const w = Math.abs(z - PLACES.station.z) < 260 ? 46 : 26;
    zone.fillRect(railX(z), z, w, 6, 0, ZONE.RAIL);
  }

  // ---------------------------------------------------------------- roads
  const ringPts = [];
  for (let k = 0; k <= 48; k++) {
    const a = (k / 48) * Math.PI * 2;
    ringPts.push([Math.cos(a) * 128, Math.sin(a) * 128]);
  }
  roads.addPolyline(ringPts, 'ring', 'Круглая площадь');
  const ring2 = [];
  for (let k = 0; k <= 56; k++) {
    const a = (k / 56) * Math.PI * 2;
    ring2.push([Math.cos(a) * 212, Math.sin(a) * 212]);
  }
  roads.addPolyline(ring2, 'street', 'ул. Кольцевая');

  const radialNames = ['ул. Соборная', 'ул. Сковороды', 'ул. Котляревского', 'ул. Небесной Сотни', 'ул. Европейская', 'ул. Шевченко', 'ул. Пушкина', 'ул. Гоголя'];
  // East: Soborna pedestrian to Ivanova Hora
  roads.addPolyline([[128, 0], [420, -6], [700, -16], [935, -34]], 'pedestrian', radialNames[0]);
  // SE: descends to Podil and crosses the Vorskla
  {
    const pts = [];
    for (let r = 128; r <= 1560; r += 40) pts.push([r * 0.7071, r * 0.7071]);
    pts.push([1300, 1180], [1560, 1240], [1800, 1280], [2000, 1300]);
    roads.addPolyline(pts, 'arterial', radialNames[1]);
  }
  // S
  roads.addPolyline([[0, 128], [0, 600], [0, 1200], [0, 2000]], 'arterial', radialNames[2]);
  // SW
  roads.addPolyline([[-90.5, 90.5], [-700, 700], [-1400, 1400], [-1990, 1990]], 'arterial', radialNames[3]);
  // W
  roads.addPolyline([[-128, 0], [-800, 0], [-1400, 0], [-2000, 0]], 'arterial', radialNames[4]);
  // NW
  roads.addPolyline([[-90.5, -90.5], [-700, -700], [-1400, -1400], [-1990, -1990]], 'arterial', radialNames[5]);
  // N
  roads.addPolyline([[0, -128], [0, -700], [0, -1400], [0, -2000]], 'arterial', radialNames[6]);
  // NE: to the escarpment, down to the valley and across the river
  {
    const pts = [];
    for (let r = 128; r <= 1420; r += 40) pts.push([r * 0.7071, -r * 0.7071]);
    pts.push([1180, -1080], [1420, -1150], [1700, -1210], [2000, -1250]);
    roads.addPolyline(pts, 'arterial', radialNames[7]);
  }
  // Highways
  {
    const pts = [];
    for (let x = -2000; x <= 2000; x += 100) pts.push([x, -1720 - 40 * Math.sin(x / 900)]);
    roads.addPolyline(pts, 'highway', 'Трасса М-03 Киев — Харьков');
    const w = [];
    for (let z = -1720; z <= 2000; z += 100) w.push([-1830 + 30 * Math.sin(z / 700), z]);
    w[0] = [-1830 + 30 * Math.sin(-1720 / 700), -1720 - 40 * Math.sin(-1830 / 900)];
    roads.addPolyline(w, 'highway', 'Объездная дорога');
  }
  // Valley road along the river (Podil embankment) and east bank road
  {
    const pts = [];
    for (let z = -2000; z <= 2000; z += 50) pts.push([escarpX(z) + 150 + 30 * Math.sin(z / 300), z]);
    roads.addPolyline(pts, 'street', 'ул. Подольская');
    const pe = [];
    for (let z = -2000; z <= 2000; z += 50) pe.push([riverX(z) + RIVER_HALF_W + 70, z]);
    roads.addPolyline(pe, 'street', 'ул. Набережная');
  }

  // Grid streets by district
  const addGrid = (x0, x1, z0, z1, step, offX, offZ, typeFn, distSet) => {
    for (let gx = Math.ceil((x0 - offX) / step) * step + offX; gx <= x1; gx += step) {
      addClippedLine(gx, z0, gx, z1, typeFn(gx, true), distSet);
    }
    for (let gz = Math.ceil((z0 - offZ) / step) * step + offZ; gz <= z1; gz += step) {
      addClippedLine(x0, gz, x1, gz, typeFn(gz, false), distSet);
    }
  };
  function addClippedLine(ax, az, bx, bz, type, distSet) {
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.ceil(len / 6);
    let start = -1;
    const ok = (t) => {
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      if (!distSet.has(districtAt(x, z))) return false;
      if (reservedForStreets(x, z)) return false;
      return true;
    };
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const good = ok(t);
      if (good && start < 0) start = t;
      if ((!good || i === n) && start >= 0) {
        let end = good ? t : (i - 1) / n;
        // extend slightly to meet bordering roads (ring/ grid of other districts)
        const t0 = Math.max(0, start - 3 / n), t1 = Math.min(1, end + 3 / n);
        if ((t1 - t0) * len > 40) {
          roads.addSegment(ax + (bx - ax) * t0, az + (bz - az) * t0, ax + (bx - ax) * t1, az + (bz - az) * t1, type);
        }
        start = -1;
      }
    }
  }
  const histSet = new Set(['historic']);
  addGrid(-1000, 1000, -940, 940, 125, 62.5, 62.5, (v) => (Math.abs(Math.abs(v) - 562.5) < 1 ? 'arterial' : 'street'), histSet);
  // Clip historic grid at round square outer ring analytically -> handled by district roundsq (r<212)
  const panelSet = new Set(['panel', 'commercial']);
  addGrid(-1900, 1900, -1950, 1950, 400, 200, 200, () => 'arterial', new Set(['panel', 'commercial', 'outskirts']));
  addGrid(-1900, 1900, -1950, 1950, 200, 0, 0, () => 'lane', new Set(['panel']));
  addGrid(-1900, 1900, -1950, 1950, 150, 75, 75, () => 'street', new Set(['commercial']));
  addGrid(-2000, 2000, -2000, 2000, 75, 0, 37.5, () => 'lane', new Set(['private', 'valley', 'eastbank', 'outskirts']));
  addGrid(-2000, 2000, -700, 2000, 260, 130, 130, () => 'street', new Set(['industrial']));
  // Railway service road
  {
    const pts = [];
    for (let z = -1700; z <= 1900; z += 60) pts.push([railX(z) + 105, z]);
    roads.addPolyline(pts, 'street', 'ул. Привокзальная');
  }

  roads.build();

  // Bridges: detect edges crossing the river corridor
  const bridges = [];
  for (const e of roads.edges) {
    const A = roads.nodes[e.a], B = roads.nodes[e.b];
    const sideA = A.x - riverX(A.z), sideB = B.x - riverX(B.z);
    if (Math.sign(sideA) !== Math.sign(sideB)) {
      // find param range over water corridor
      let t0 = -1, t1 = -1;
      for (let i = 0; i <= 200; i++) {
        const t = i / 200;
        const x = A.x + (B.x - A.x) * t, z = A.z + (B.z - A.z) * t;
        if (Math.abs(x - riverX(z)) < RIVER_HALF_W + 30) {
          if (t0 < 0) t0 = t;
          t1 = t;
        }
      }
      if (t0 >= 0 && t1 > t0) {
        e.bridge = true;
        bridges.push({ edge: e.id, t0, t1 });
      }
    }
  }

  // Mark road zones
  for (const e of roads.edges) {
    const A = roads.nodes[e.a], B = roads.nodes[e.b];
    const T = ROAD_TYPES[e.type];
    const sw = T.width + T.sidewalk * 2;
    zone.fillSegment(A.x, A.z, B.x, B.z, sw, ZONE.SIDEWALK, [ZONE.EMPTY, ZONE.PARK, ZONE.FOREST, ZONE.PATH, ZONE.SAND]);
    zone.fillSegment(A.x, A.z, B.x, B.z, T.width, e.type === 'pedestrian' ? ZONE.PLAZA : ZONE.ROAD, [ZONE.EMPTY, ZONE.PARK, ZONE.FOREST, ZONE.SIDEWALK, ZONE.PATH, ZONE.SAND, ZONE.PLAZA, ZONE.RAIL]);
  }

  // ---------------------------------------------------------------- landmark buildings
  const addB = (spec) => {
    spec.id = buildings.length;
    spec.color = spec.color || pickColor(spec.style, rng);
    spec.seed = spec.seed ?? rng.next() * 1000;
    spec.roof = spec.roof ?? 0;
    spec.front = spec.front ?? 2;
    spec.floorH = spec.floorH ?? 3;
    buildings.push(spec);
    zone.fillRect(spec.x, spec.z, spec.w, spec.d, spec.rot, ZONE.BUILDING);
    return spec;
  };
  // Round Square ring of classical buildings (between the 8 radials)
  for (let k = 0; k < 8; k++) {
    const a0 = (k * Math.PI) / 4 + 0.15, a1 = ((k + 1) * Math.PI) / 4 - 0.15;
    const parts = 3;
    for (let p = 0; p < parts; p++) {
      const aa = a0 + ((a1 - a0) * p) / parts, ab = a0 + ((a1 - a0) * (p + 1)) / parts;
      const am = (aa + ab) / 2;
      const r = 162;
      const chord = 2 * r * Math.sin((ab - aa) / 2) + 1.5;
      const cx = Math.cos(am) * r, cz = Math.sin(am) * r;
      // building local x along tangent: tangent = (-sin, cos)
      const tx = -Math.sin(am), tz = Math.cos(am);
      const rot = Math.atan2(-tz, tx);
      addB({
        x: cx, z: cz, w: chord, d: 18, rot, floors: p === 1 ? 3 : 2, floorH: 4.6,
        style: STYLE.HISTORIC, color: k % 2 ? [0.9, 0.78, 0.45] : [0.93, 0.91, 0.86], roof: 2,
        roofColor: [0.42, 0.5, 0.44], district: 'roundsq', front: 0, kind: 'Административное здание (классицизм)',
      });
    }
  }
  // Regional museum (Krychevsky building)
  {
    const m = PLACES.museum;
    const body = addB({ x: m.x, z: m.z, w: 72, d: 24, rot: 0, floors: 2, floorH: 6, style: STYLE.MUSEUM,
      color: [0.95, 0.94, 0.9], roof: 2, roofColor: [0.62, 0.27, 0.2], district: 'historic', front: 2,
      kind: 'Краеведческий музей им. Кричевского', landmark: 'museum', interior: 'museum' });
    addB({ x: m.x - 30, z: m.z + 18, w: 12, d: 16, rot: 0, floors: 2, floorH: 6, style: STYLE.MUSEUM,
      color: [0.95, 0.94, 0.9], roof: 2, roofColor: [0.62, 0.27, 0.2], district: 'historic', kind: 'Музей (крыло)' });
    addB({ x: m.x + 30, z: m.z + 18, w: 12, d: 16, rot: 0, floors: 2, floorH: 6, style: STYLE.MUSEUM,
      color: [0.95, 0.94, 0.9], roof: 2, roofColor: [0.62, 0.27, 0.2], district: 'historic', kind: 'Музей (крыло)' });
    addB({ x: m.x, z: m.z - 2, w: 12, d: 12, rot: 0, floors: 1, floorH: 9, style: STYLE.MUSEUM, base: 12,
      color: [0.95, 0.94, 0.9], roof: 3, roofColor: [0.62, 0.27, 0.2], district: 'historic', stackOn: body.id, kind: 'Башня музея' });
  }
  // Railway station
  {
    const s = PLACES.station;
    const sx = railX(s.z) + 40;
    const body = addB({ x: sx, z: s.z, w: 110, d: 22, rot: Math.PI / 2, floors: 2, floorH: 6.5, style: STYLE.ARCH,
      color: [0.78, 0.86, 0.78], roof: 2, roofColor: [0.38, 0.42, 0.45], district: 'rail', front: 0,
      kind: 'Железнодорожный вокзал', landmark: 'station', interior: 'station' });
    addB({ x: sx, z: s.z, w: 16, d: 16, rot: Math.PI / 2, floors: 1, floorH: 10, base: 13, stackOn: body.id,
      style: STYLE.ARCH, color: [0.78, 0.86, 0.78], roof: 3, roofColor: [0.3, 0.46, 0.38], district: 'rail', kind: 'Башня вокзала' });
  }
  // Uspensky cathedral & bell tower bodies
  {
    const c = PLACES.cathedral;
    addB({ x: c.x, z: c.z, w: 34, d: 22, rot: 0, floors: 1, floorH: 14, style: STYLE.CHURCH, color: [0.97, 0.97, 0.95],
      roof: 0, district: 'slope', kind: 'Успенский собор', landmark: 'cathedral' });
    let base = addB({ x: c.x - 34, z: c.z, w: 13, d: 13, rot: 0, floors: 1, floorH: 13, style: STYLE.CHURCH,
      color: [0.97, 0.97, 0.95], district: 'slope', kind: 'Колокольня' });
    base = addB({ x: c.x - 34, z: c.z, w: 10, d: 10, rot: 0, floors: 1, floorH: 10, style: STYLE.CHURCH, base: 13, stackOn: base.id,
      color: [0.97, 0.97, 0.95], district: 'slope', kind: 'Колокольня' });
    addB({ x: c.x - 34, z: c.z, w: 7.5, d: 7.5, rot: 0, floors: 1, floorH: 8, style: STYLE.CHURCH, base: 23, stackOn: base.id,
      color: [0.97, 0.97, 0.95], district: 'slope', kind: 'Колокольня', landmark: 'belltower' });
  }
  // Stadium stands
  {
    const s = PLACES.stadium;
    const mk = (x, z, w, d, rot, h, base, kind) => addB({ x: s.x + x, z: s.z + z, w, d, rot, floors: 1, floorH: h, base,
      style: STYLE.STAND, color: [0.72, 0.72, 0.7], district: 'historic', kind: 'Трибуна стадиона', front: 0 });
    mk(0, -48, 118, 12, 0, 6, 0); mk(0, -60, 118, 12, 0, 12, 0);
    mk(0, 48, 118, 12, Math.PI, 6, 0); mk(0, 60, 118, 12, Math.PI, 12, 0);
    mk(-68, 0, 76, 12, Math.PI / 2, 6, 0); mk(68, 0, 76, 12, -Math.PI / 2, 6, 0);
  }

  // ---------------------------------------------------------------- generic building specs
  const tallCluster = (x, z) => fbm2(x / 700 + 13, z / 700 - 7, 3);
  function specFor(district, x, z, frontage) {
    switch (district) {
      case 'historic': {
        const near = Math.hypot(x, z);
        const r = rng.next();
        if (r < 0.62) {
          const floors = rng.weighted([[2, 3], [3, 4], [4, 3], [5, 1.5]]);
          return { w: rng.range(14, 34), d: rng.range(12, 17), floors, floorH: rng.range(3.8, 4.3), style: STYLE.HISTORIC,
            roof: rng.weighted([[2, 5], [1, 2], [0, 3]]), setback: 0, gap: rng.chance(0.6) ? 0.3 : rng.range(2, 8), kind: 'Исторический дом' };
        }
        if (r < 0.84 || near < 500) {
          return { w: rng.range(24, 60), d: rng.range(13, 18), floors: rng.int(4, 7), floorH: 3.4, style: STYLE.STALIN,
            roof: rng.chance(0.45) ? 2 : 0, setback: rng.range(0, 3), gap: rng.range(0.3, 6), kind: 'Сталинка' };
        }
        return { w: rng.range(20, 40), d: rng.range(15, 22), floors: rng.int(6, 14), floorH: 3.1, style: STYLE.MODERN,
          roof: 0, setback: rng.range(2, 6), gap: rng.range(4, 10), kind: 'Современный жилой дом' };
      }
      case 'commercial': {
        const r = rng.next();
        if (r < 0.3) return { w: rng.range(70, 130), d: rng.range(45, 80), floors: rng.int(2, 4), floorH: 5.5, style: STYLE.MALL,
          roof: 0, setback: 46, gap: 10, kind: 'Торговый центр', parking: true, interior: 'mall' };
        if (r < 0.7) return { w: rng.range(26, 42), d: rng.range(22, 34), floors: rng.int(8, 24), floorH: 3.7, style: STYLE.OFFICE,
          roof: 0, setback: rng.range(8, 16), gap: rng.range(10, 20), kind: 'Бизнес-центр', interior: 'office' };
        return { w: rng.range(30, 60), d: rng.range(16, 20), floors: rng.int(10, 20), floorH: 3.0, style: STYLE.MODERN,
          roof: 0, setback: 10, gap: 14, kind: 'Жилой комплекс' };
      }
      case 'panel': {
        const modern = tallCluster(x, z) > 0.58;
        const r = rng.next();
        if (modern && r < 0.7) {
          if (rng.chance(0.5)) return { w: rng.range(26, 32), d: rng.range(24, 30), floors: rng.int(16, 26), floorH: 3.0, style: STYLE.MODERN,
            roof: 0, setback: 18, gap: 22, kind: 'Жилой комплекс (высотка)' };
          return { w: rng.range(50, 90), d: rng.range(16, 19), floors: rng.int(10, 18), floorH: 3.0, style: STYLE.MODERN,
            roof: 0, setback: 18, gap: 20, kind: 'Жилой комплекс' };
        }
        if (r < 0.06) return { w: rng.range(60, 80), d: rng.range(16, 20), floors: 3, floorH: 3.6, style: STYLE.SCHOOL,
          roof: 0, setback: 22, gap: 24, kind: 'Школа' };
        if (r < 0.4) return { w: rng.range(55, 85), d: 12, floors: 5, floorH: 2.8, style: STYLE.KHRUSH,
          roof: rng.chance(0.25) ? 1 : 0, setback: 16, gap: 18, kind: 'Хрущёвка (5 эт.)' };
        if (r < 0.85) return { w: rng.range(60, 120), d: 13, floors: 9, floorH: 2.8, style: STYLE.PANEL,
          roof: 0, setback: 18, gap: 20, kind: 'Панельный дом (9 эт.)', interior: 'apartment' };
        return { w: rng.range(24, 30), d: rng.range(22, 26), floors: rng.int(12, 16), floorH: 2.8, style: STYLE.PANEL,
          roof: 0, setback: 18, gap: 22, kind: 'Панельная башня' };
      }
      case 'industrial': {
        if (rng.chance(0.08)) return { w: 5, d: 5, floors: 1, floorH: rng.range(35, 60), style: STYLE.CHIMNEY,
          roof: 0, setback: 20, gap: 14, kind: 'Заводская труба', color: [0.75, 0.3, 0.25] };
        if (rng.chance(0.2)) return { w: rng.range(20, 40), d: rng.range(14, 20), floors: rng.int(2, 4), floorH: 3.6, style: STYLE.CONCRETE,
          roof: 0, setback: 10, gap: 10, kind: 'Административный корпус' };
        return { w: rng.range(40, 120), d: rng.range(30, 70), floors: rng.int(1, 2), floorH: rng.range(6, 9), style: STYLE.INDUSTRIAL,
          roof: rng.chance(0.3) ? 1 : 0, setback: 12, gap: 12, kind: 'Заводской цех', interior: 'warehouse' };
      }
      case 'outskirts':
        if (rng.chance(0.35)) return { w: rng.range(40, 90), d: rng.range(30, 50), floors: 1, floorH: 8, style: STYLE.INDUSTRIAL,
          roof: 0, setback: 14, gap: 14, kind: 'Склад' };
      // falls through
      case 'private':
      case 'valley':
      case 'eastbank': {
        if (district === 'valley' && rng.chance(0.12)) return { w: rng.range(14, 26), d: rng.range(11, 15), floors: rng.int(2, 3), floorH: 3.4,
          style: STYLE.HISTORIC, roof: 2, setback: 1, gap: 4, kind: 'Старый дом на Подоле' };
        return { w: rng.range(8, 13), d: rng.range(8, 11), floors: rng.chance(0.3) ? 2 : 1, floorH: 3.0, style: STYLE.HOUSE,
          roof: rng.weighted([[1, 5], [2, 4], [0, 0.4]]), setback: rng.range(4, 8), gap: 0, kind: 'Частный дом', plot: true, interior: 'house' };
      }
    }
    return null;
  }

  const placeBuilding = (cx, cz, rot, s, district) => {
    const pad = s.gap ?? 2;
    if (!zone.isFree(cx, cz, s.w + pad, s.d + pad, rot, BUILD_LUT)) return null;
    if (districtAt(cx, cz) !== district) return null;
    return addB({ x: cx, z: cz, w: s.w, d: s.d, rot, floors: s.floors, floorH: s.floorH, style: s.style,
      roof: s.roof, district, kind: s.kind, front: s.front ?? 2, color: s.color, interior: s.interior });
  };

  // Frontage placement along every edge
  const edgesShuffled = roads.edges.slice().sort((a, b) => ROAD_TYPES[b.type].width - ROAD_TYPES[a.type].width);
  for (const e of edgesShuffled) {
    if (e.type === 'highway' || e.bridge) continue;
    const A = roads.nodes[e.a], B = roads.nodes[e.b];
    const T = ROAD_TYPES[e.type];
    const nx = -e.dz, nz = e.dx; // local +z of building
    const rot = Math.atan2(-e.dz, e.dx);
    for (const side of [1, -1]) {
      let t = A.maxW / 2 + 3;
      const tEnd = e.len - B.maxW / 2 - 3;
      let guard = 0;
      while (t < tEnd && guard++ < 400) {
        const px = A.x + e.dx * t, pz = A.z + e.dz * t;
        const probe = districtAt(px + nx * side * 20, pz + nz * side * 20);
        const s = specFor(probe, px, pz, true);
        if (!s) { t += 8; continue; }
        if (t + s.w > tEnd) { t += 4; continue; }
        const off = T.width / 2 + T.sidewalk + (s.setback ?? 0) + s.d / 2 + 0.6;
        const cx = A.x + e.dx * (t + s.w / 2) + nx * side * off;
        const cz = A.z + e.dz * (t + s.w / 2) + nz * side * off;
        s.front = side === 1 ? 2 : 0;
        if (s.plot) {
          // the whole garden plot must be free so fences never cut through neighbours
          s.plotW = s.w + rng.range(6, 12);
          s.plotD = rng.range(28, 36);
          const off0 = T.width / 2 + T.sidewalk + 0.4;
          const pcx = A.x + e.dx * (t + s.w / 2) + nx * side * (off0 + s.plotD / 2);
          const pcz = A.z + e.dz * (t + s.w / 2) + nz * side * (off0 + s.plotD / 2);
          if (!zone.isFree(pcx, pcz, s.plotW + 1, s.plotD - 1.5, rot, BUILD_LUT)) { t += 3; continue; }
        }
        const b = placeBuilding(cx, cz, rot, s, probe);
        if (b) {
          if (s.plot) addPlot(b, side, e, T, s, rot, nx, nz, t);
          if (s.parking) addParking(b, side, e, T, s, rot, nx, nz, t);
          t += (s.plot ? Math.max(s.w, s.plotW) + 0.5 : s.w) + (s.gap ?? 2);
        } else t += 3;
      }
    }
  }

  function addPlot(b, side, e, T, s, rot, nx, nz, t) {
    const A = roads.nodes[e.a];
    const plotW = s.plotW;
    const plotD = s.plotD;
    const off0 = T.width / 2 + T.sidewalk + 0.4;
    const cx = A.x + e.dx * (t + s.w / 2) + nx * side * (off0 + plotD / 2);
    const cz = A.z + e.dz * (t + s.w / 2) + nz * side * (off0 + plotD / 2);
    zone.fillRect(cx, cz, plotW, plotD, rot, ZONE.PLOT, [ZONE.EMPTY]);
    // fence polygon (front with gate, sides, back)
    const corners = [];
    for (const [u, v] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
      const lx = u * plotW, lz = v * plotD * side;
      corners.push([cx + e.dx * lx + nx * lz, cz + e.dz * lx + nz * lz]);
    }
    const fenceColor = rng.int(0, 5);
    for (let i = 0; i < 4; i++) {
      const a = corners[i], c = corners[(i + 1) % 4];
      if (i === 0) {
        // front fence with a gate gap
        const gx = a[0] + (c[0] - a[0]) * 0.72, gz = a[1] + (c[1] - a[1]) * 0.72;
        const hx = a[0] + (c[0] - a[0]) * 0.86, hz = a[1] + (c[1] - a[1]) * 0.86;
        fences.push({ ax: a[0], az: a[1], bx: gx, bz: gz, kind: fenceColor });
        fences.push({ ax: hx, az: hz, bx: c[0], bz: c[1], kind: fenceColor });
      } else fences.push({ ax: a[0], az: a[1], bx: c[0], bz: c[1], kind: fenceColor });
    }
    // garden trees and a shed
    const nt = rng.int(1, 4);
    for (let i = 0; i < nt; i++) {
      const lx = rng.range(-0.42, 0.42) * plotW, lz = rng.range(0.25, 0.46) * plotD * side;
      const px = cx + e.dx * lx + nx * lz, pz = cz + e.dz * lx + nz * lz;
      if (zone.get(px, pz) === ZONE.PLOT) trees.push({ x: px, z: pz, s: rng.range(0.55, 0.9), t: rng.chance(0.15) ? 1 : 2 });
    }
    if (rng.chance(0.55)) {
      const lx = rng.range(-0.3, 0.3) * plotW, lz = 0.38 * plotD * side;
      const px = cx + e.dx * lx + nx * lz, pz = cz + e.dz * lx + nz * lz;
      if (zone.isFree(px, pz, 5, 4, rot, ZoneMap.lut([ZONE.PLOT]))) {
        addB({ x: px, z: pz, w: rng.range(4, 6), d: rng.range(3.5, 4.5), rot, floors: 1, floorH: 2.6, style: STYLE.HOUSE,
          roof: 1, district: b.district, kind: 'Сарай', color: [0.55, 0.45, 0.35], roofColor: [0.45, 0.45, 0.45] });
      }
    }
  }

  function addParking(b, side, e, T, s, rot, nx, nz, t) {
    const A = roads.nodes[e.a];
    const off0 = T.width / 2 + T.sidewalk + 2;
    const depth = (s.setback ?? 40) - 4;
    const cx = A.x + e.dx * (t + s.w / 2) + nx * side * (off0 + depth / 2);
    const cz = A.z + e.dz * (t + s.w / 2) + nz * side * (off0 + depth / 2);
    zone.fillRect(cx, cz, s.w, depth, rot, ZONE.PARKING, [ZONE.EMPTY, ZONE.SIDEWALK]);
    for (let row = 0; row < 3; row++) {
      const lz = (-depth / 2 + 6 + row * 13) * side;
      for (let lx = -s.w / 2 + 3; lx < s.w / 2 - 3; lx += 2.8) {
        if (!rng.chance(0.62)) continue;
        parked.push({ x: cx + e.dx * lx + nx * lz, z: cz + e.dz * lx + nz * lz, rot: rot + Math.PI / 2 + (rng.chance(0.5) ? Math.PI : 0), c: rng.int(0, 15) });
      }
    }
  }

  // Interior fill for big blocks
  const fillDistricts = ['panel', 'industrial', 'commercial', 'historic'];
  for (let attempt = 0; attempt < 40000; attempt++) {
    const x = rng.range(-HALF + 30, HALF - 30), z = rng.range(-HALF + 30, HALF - 30);
    const d = districtAt(x, z);
    if (!fillDistricts.includes(d)) continue;
    if (d === 'historic' && rng.chance(0.6)) continue;
    const s = specFor(d, x, z, false);
    if (!s) continue;
    const superRot = hash2(Math.floor(x / 400), Math.floor(z / 400)) > 0.5 ? 0 : Math.PI / 2;
    const rot = (d === 'panel' ? superRot + (rng.chance(0.25) ? Math.PI / 2 : 0) : rng.chance(0.5) ? 0 : Math.PI / 2) + (d === 'historic' ? 0 : rng.range(-0.02, 0.02));
    s.gap = Math.max(s.gap ?? 4, d === 'historic' ? 6 : 14);
    s.front = rng.chance(0.5) ? 0 : 2;
    placeBuilding(x, z, rot, s, d);
  }

  // ---------------------------------------------------------------- trees
  // street trees
  for (const e of roads.edges) {
    if (e.type === 'highway' || e.bridge || e.type === 'lane') continue;
    const A = roads.nodes[e.a], B = roads.nodes[e.b];
    const T = ROAD_TYPES[e.type];
    const nx = -e.dz, nz = e.dx;
    const step = e.type === 'pedestrian' ? 14 : 11;
    for (const side of [1, -1]) {
      const off = e.type === 'pedestrian' ? T.width / 2 - 2.5 : T.width / 2 + T.sidewalk - 1.3;
      for (let t = A.maxW / 2 + 6; t < e.len - B.maxW / 2 - 6; t += step) {
        if (!rng.chance(e.type === 'pedestrian' ? 0.9 : 0.72)) continue;
        const x = A.x + e.dx * t + nx * side * off, z = A.z + e.dz * t + nz * side * off;
        const zn = zone.get(x, z);
        if (zn === ZONE.SIDEWALK || zn === ZONE.PLAZA) trees.push({ x, z, s: rng.range(0.75, 1.05), t: 0, street: true });
      }
    }
  }
  // parks, forests, yards
  for (let attempt = 0; attempt < 260000 && trees.length < 23000; attempt++) {
    const x = rng.range(-HALF + 5, HALF - 5), z = rng.range(-HALF + 5, HALF - 5);
    const zn = zone.get(x, z);
    let p = 0;
    if (zn === ZONE.PARK) p = 0.5;
    else if (zn === ZONE.FOREST) p = 0.65;
    else if (zn === ZONE.EMPTY) {
      const d = districtAt(x, z);
      p = d === 'panel' ? 0.16 : d === 'historic' ? 0.08 : d === 'industrial' ? 0.03 : 0.06;
    } else if (zn === ZONE.PLOT) p = 0.05;
    if (!rng.chance(p)) continue;
    if (!zone.isFree(x, z, 3, 3, 0, TREE_LUT)) continue;
    const conifer = zn === ZONE.FOREST ? rng.chance(0.35) : rng.chance(0.12);
    trees.push({ x, z, s: rng.range(0.7, 1.25), t: conifer ? 1 : rng.chance(0.4) ? 2 : 0 });
  }

  // ---------------------------------------------------------------- street lamps & parked cars
  for (const e of roads.edges) {
    if (e.bridge) continue;
    const A = roads.nodes[e.a], B = roads.nodes[e.b];
    const T = ROAD_TYPES[e.type];
    const nx = -e.dz, nz = e.dx;
    const step = e.type === 'highway' ? 45 : e.type === 'lane' ? 45 : 32;
    const sides = e.type === 'lane' || e.type === 'street' ? [1] : [1, -1];
    for (const side of sides) {
      const off = e.type === 'pedestrian' ? T.width / 2 - 1.2 : T.width / 2 + 0.7;
      let k = 0;
      for (let t = A.maxW / 2 + 4; t < e.len - B.maxW / 2 - 4; t += step, k++) {
        const s2 = e.type === 'street' ? (k % 2 ? 1 : -1) : side;
        const x = A.x + e.dx * t + nx * s2 * off, z = A.z + e.dz * t + nz * s2 * off;
        const lz = zone.get(x, z);
        if (lz === ZONE.WATER || lz === ZONE.BUILDING) continue;
        lamps.push({ x, z, rot: Math.atan2(nx * s2, nz * s2) + Math.PI, h: e.type === 'highway' ? 11 : e.type === 'lane' ? 7 : 9, type: e.type === 'pedestrian' ? 1 : 0 });
      }
    }
    // parked cars along streets
    if (e.type === 'street' || (e.type === 'arterial' && rng.chance(0.3))) {
      const d = districtAt((A.x + B.x) / 2, (A.z + B.z) / 2);
      const prob = d === 'historic' ? 0.5 : d === 'panel' ? 0.42 : d === 'commercial' ? 0.45 : 0.15;
      for (const side of [1, -1]) {
        const off = T.width / 2 - 1.3;
        for (let t = A.maxW / 2 + 10; t < e.len - B.maxW / 2 - 10; t += 5.8) {
          if (!rng.chance(prob)) continue;
          const x = A.x + e.dx * t + nx * side * off, z = A.z + e.dz * t + nz * side * off;
          parked.push({ x, z, rot: Math.atan2(-e.dz, e.dx) + (side > 0 ? 0 : Math.PI) + rng.range(-0.04, 0.04), c: rng.int(0, 15) });
        }
      }
    }
  }
  // Microdistrict courtyard parking
  for (let attempt = 0; attempt < 3000; attempt++) {
    const x = rng.range(-HALF + 30, HALF - 30), z = rng.range(-HALF + 30, HALF - 30);
    if (districtAt(x, z) !== 'panel') continue;
    const rot = hash2(Math.floor(x / 400), Math.floor(z / 400)) > 0.5 ? 0 : Math.PI / 2;
    if (!zone.isFree(x, z, 34, 16, rot, BUILD_LUT)) continue;
    zone.fillRect(x, z, 30, 14, rot, ZONE.PARKING);
    const c = Math.cos(rot), s = Math.sin(rot);
    for (const lz of [-4.5, 4.5]) for (let lx = -13; lx <= 13; lx += 2.7) {
      if (!rng.chance(0.7)) continue;
      parked.push({ x: x + c * lx + s * lz, z: z - s * lx + c * lz, rot: rot + Math.PI / 2 + (lz > 0 ? Math.PI : 0), c: rng.int(0, 15) });
    }
  }

  for (const k of Object.keys(PLACES)) if (PLACES[k].name) labels.push({ ...PLACES[k], kind: 'place' });
  for (const l of DISTRICT_LABELS) labels.push({ ...l, kind: 'district' });

  return { zone, roads, bridges, buildings, trees, lamps, fences, parked, labels, rng };
}
