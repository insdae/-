// Road graph: polylines are split at all intersections and merged into nodes/edges.

export const ROAD_TYPES = {
  highway: { width: 30, sidewalk: 3, lanes: 6, speed: 26, cars: true, name: 'Трасса' },
  arterial: { width: 20, sidewalk: 5, lanes: 4, speed: 17, cars: true, name: 'Проспект' },
  ring: { width: 18, sidewalk: 6, lanes: 4, speed: 13, cars: true, name: 'Кольцо' },
  street: { width: 11, sidewalk: 3.5, lanes: 2, speed: 12, cars: true, name: 'Улица' },
  lane: { width: 7, sidewalk: 1.6, lanes: 2, speed: 8, cars: true, name: 'Переулок' },
  pedestrian: { width: 16, sidewalk: 0, lanes: 0, speed: 0, cars: false, name: 'Пешеходная' },
};

const TYPE_RANK = { pedestrian: 0, lane: 1, street: 2, ring: 3, arterial: 4, highway: 5 };

export class RoadNetwork {
  constructor() {
    this.segments = []; // raw {ax,az,bx,bz,type,name}
    this.nodes = [];
    this.edges = [];
  }
  addPolyline(pts, type, name = '') {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      if (Math.hypot(bx - ax, bz - az) < 0.5) continue;
      this.segments.push({ ax, az, bx, bz, type, name });
    }
  }
  addSegment(ax, az, bx, bz, type, name = '') {
    if (Math.hypot(bx - ax, bz - az) < 0.5) return;
    this.segments.push({ ax, az, bx, bz, type, name });
  }

  build() {
    const segs = this.segments;
    const CELL = 60;
    const grid = new Map();
    const key = (i, j) => i * 100003 + j;
    segs.forEach((s, idx) => {
      s.splits = [0, 1];
      const i0 = Math.floor(Math.min(s.ax, s.bx) / CELL), i1 = Math.floor(Math.max(s.ax, s.bx) / CELL);
      const j0 = Math.floor(Math.min(s.az, s.bz) / CELL), j1 = Math.floor(Math.max(s.az, s.bz) / CELL);
      for (let i = i0; i <= i1; i++)
        for (let j = j0; j <= j1; j++) {
          const k = key(i, j);
          let a = grid.get(k);
          if (!a) grid.set(k, (a = []));
          a.push(idx);
        }
    });
    const checked = new Set();
    for (const list of grid.values()) {
      for (let x = 0; x < list.length; x++)
        for (let y = x + 1; y < list.length; y++) {
          const a = list[x], b = list[y];
          const pk = a < b ? a * 1000003 + b : b * 1000003 + a;
          if (checked.has(pk)) continue;
          checked.add(pk);
          this._intersect(segs[a], segs[b]);
        }
    }
    // Create nodes (snapped) and edges
    const nodeGrid = new Map();
    const SNAP = 2.5;
    const getNode = (x, z) => {
      const i = Math.round(x / SNAP), j = Math.round(z / SNAP);
      for (let di = -1; di <= 1; di++)
        for (let dj = -1; dj <= 1; dj++) {
          const n = nodeGrid.get(key(i + di, j + dj));
          if (n) for (const id of n) {
            const nd = this.nodes[id];
            if (Math.hypot(nd.x - x, nd.z - z) < SNAP) return id;
          }
        }
      const id = this.nodes.length;
      this.nodes.push({ id, x, z, edges: [] });
      const k = key(i, j);
      let a = nodeGrid.get(k);
      if (!a) nodeGrid.set(k, (a = []));
      a.push(id);
      return id;
    };
    const edgeSet = new Set();
    for (const s of segs) {
      const ts = [...new Set(s.splits.map((t) => Math.round(t * 1e5) / 1e5))].sort((a, b) => a - b);
      for (let i = 0; i < ts.length - 1; i++) {
        const t0 = ts[i], t1 = ts[i + 1];
        const x0 = s.ax + (s.bx - s.ax) * t0, z0 = s.az + (s.bz - s.az) * t0;
        const x1 = s.ax + (s.bx - s.ax) * t1, z1 = s.az + (s.bz - s.az) * t1;
        const n0 = getNode(x0, z0), n1 = getNode(x1, z1);
        if (n0 === n1) continue;
        const ek = n0 < n1 ? n0 * 1000003 + n1 : n1 * 1000003 + n0;
        if (edgeSet.has(ek)) continue;
        edgeSet.add(ek);
        const A = this.nodes[n0], B = this.nodes[n1];
        const len = Math.hypot(B.x - A.x, B.z - A.z);
        const e = {
          id: this.edges.length, a: n0, b: n1, type: s.type, name: s.name, len,
          dx: (B.x - A.x) / len, dz: (B.z - A.z) / len, bridge: false, damaged: 0,
        };
        this.edges.push(e);
        A.edges.push(e.id);
        B.edges.push(e.id);
      }
    }
    // node attributes
    for (const n of this.nodes) {
      let maxW = 0, rank = -1, type = 'lane';
      for (const eid of n.edges) {
        const e = this.edges[eid];
        const T = ROAD_TYPES[e.type];
        maxW = Math.max(maxW, T.width + T.sidewalk * 2);
        if (TYPE_RANK[e.type] > rank) { rank = TYPE_RANK[e.type]; type = e.type; }
      }
      n.maxW = maxW;
      n.type = type;
    }
  }

  _intersect(s, t) {
    const rx = s.bx - s.ax, rz = s.bz - s.az;
    const qx = t.bx - t.ax, qz = t.bz - t.az;
    const den = rx * qz - rz * qx;
    const ls = Math.hypot(rx, rz), lt = Math.hypot(qx, qz);
    if (Math.abs(den) > 1e-9) {
      const wx = t.ax - s.ax, wz = t.az - s.az;
      const u = (wx * qz - wz * qx) / den; // along s
      const v = (wx * rz - wz * rx) / den; // along t
      const eu = 2.5 / ls, ev = 2.5 / lt;
      if (u >= -eu && u <= 1 + eu && v >= -ev && v <= 1 + ev) {
        s.splits.push(Math.min(1, Math.max(0, u)));
        t.splits.push(Math.min(1, Math.max(0, v)));
        return;
      }
    }
    // T-junction: endpoint of one lies near the other
    const tj = (a, px, pz) => {
      const dx = a.bx - a.ax, dz = a.bz - a.az;
      const l2 = dx * dx + dz * dz;
      const u = ((px - a.ax) * dx + (pz - a.az) * dz) / l2;
      if (u <= 0 || u >= 1) return;
      const cx = a.ax + dx * u, cz = a.az + dz * u;
      if (Math.hypot(cx - px, cz - pz) < 2.5) a.splits.push(u);
    };
    tj(s, t.ax, t.az); tj(s, t.bx, t.bz);
    tj(t, s.ax, s.az); tj(t, s.bx, s.bz);
  }

  edgeWidth(e) {
    return ROAD_TYPES[e.type].width;
  }
}
