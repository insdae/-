import * as THREE from 'three';

const _box = new THREE.Box3();
const _c = new THREE.Vector3();
const _sz = new THREE.Vector3();

// Generic destructible structure made of individual meshes with support relations.
export class PieceSystem {
  constructor(scene) {
    this.scene = scene;
    this.pieces = [];
    this.debris = null;
    this.fx = null;
    this.group = new THREE.Group();
    this.group.name = 'pieces';
    scene.add(this.group);
  }

  add(mesh, opts = {}) {
    mesh.updateMatrixWorld(true);
    if (!mesh.parent) this.group.add(mesh);
    mesh.updateMatrixWorld(true);
    _box.setFromObject(mesh);
    const p = {
      id: this.pieces.length,
      mesh,
      parent: mesh.parent,
      origMatrix: mesh.matrix.clone(),
      center: _box.getCenter(new THREE.Vector3()),
      half: _box.getSize(new THREE.Vector3()).multiplyScalar(0.5),
      hp: opts.hp ?? 1.5,
      hp0: opts.hp ?? 1.5,
      support: opts.support || null, // array of piece ids (any alive => supported) or function
      supportAll: opts.supportAll || false,
      minSupport: opts.minSupport ?? 1,
      alive: true,
      name: opts.name || '',
      mass: opts.mass ?? 1,
      deck: opts.deck || null, // for bridge decks: walkable surface info
      onBreak: opts.onBreak || null,
      tag: opts.tag || null,
    };
    mesh.castShadow = mesh.castShadow || opts.castShadow !== false;
    mesh.receiveShadow = true;
    this.pieces.push(p);
    return p.id;
  }

  // Spherical damage. Returns number of pieces broken
  damage(x, y, z, r, power) {
    let n = 0;
    for (const p of this.pieces) {
      if (!p.alive) continue;
      const dx = Math.max(Math.abs(x - p.center.x) - p.half.x, 0);
      const dy = Math.max(Math.abs(y - p.center.y) - p.half.y, 0);
      const dz = Math.max(Math.abs(z - p.center.z) - p.half.z, 0);
      const d = Math.hypot(dx, dy, dz);
      if (d > r) continue;
      const k = 1 - d / r;
      p.hp -= power * k;
      if (p.hp <= 0) {
        const dir = new THREE.Vector3(p.center.x - x, p.center.y - y + 2, p.center.z - z).normalize();
        const sp = Math.min(30, 6 * k * Math.sqrt(power) / Math.sqrt(p.mass));
        this.detach(p, dir.multiplyScalar(sp));
        n++;
      }
    }
    if (n) this._dirty = true;
    return n;
  }

  detach(p, vel = new THREE.Vector3()) {
    if (!p.alive) return;
    p.alive = false;
    if (p.onBreak) p.onBreak(p);
    if (this.fx) this.fx.pieceBreak(p.center, Math.max(p.half.x, p.half.z));
    if (this.debris) {
      const pivot = new THREE.Group();
      pivot.position.copy(p.center);
      this.scene.add(pivot);
      pivot.updateMatrixWorld(true);
      pivot.attach(p.mesh);
      const av = new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2);
      this.debris.spawnMesh(pivot, p.half.clone(), vel, av, p);
    } else {
      p.mesh.visible = false;
    }
    this._dirty = true;
  }

  isSupported(p) {
    if (!p.support) return true;
    if (typeof p.support === 'function') return p.support();
    let alive = 0;
    for (const id of p.support) if (this.pieces[id].alive) alive++;
    return p.supportAll ? alive === p.support.length : alive >= p.minSupport;
  }

  update() {
    if (!this._dirty && !this._external) return;
    this._dirty = false;
    let changed = true, guard = 0;
    while (changed && guard++ < 8) {
      changed = false;
      for (const p of this.pieces) {
        if (!p.alive || !p.support) continue;
        if (!this.isSupported(p)) {
          this.detach(p, new THREE.Vector3((Math.random() - 0.5), 0, (Math.random() - 0.5)));
          changed = true;
        }
      }
    }
  }

  // call when an external support predicate may have changed
  poke() { this._dirty = true; }

  // walkable deck height at (x,z), or null
  deckHeight(x, z, nearY) {
    let best = null;
    for (const p of this.pieces) {
      if (!p.alive || !p.deck) continue;
      const d = p.deck;
      const lx = (x - d.cx) * d.ux + (z - d.cz) * d.uz;
      const lz = (x - d.cx) * -d.uz + (z - d.cz) * d.ux;
      if (Math.abs(lx) > d.hl || Math.abs(lz) > d.hw) continue;
      const y = d.y0 + (d.y1 - d.y0) * ((lx + d.hl) / (2 * d.hl));
      if (nearY !== undefined && (y < nearY - 4 || y > nearY + 3)) continue;
      if (best === null || y > best) best = y;
    }
    return best;
  }

  reset() {
    for (const p of this.pieces) {
      p.alive = true;
      p.hp = p.hp0;
      if (p.mesh.parent !== p.parent) {
        const old = p.mesh.parent;
        p.parent.add(p.mesh);
        if (old && old !== p.parent && old.parent) old.parent.remove(old);
      }
      p.mesh.matrix.copy(p.origMatrix);
      p.mesh.matrix.decompose(p.mesh.position, p.mesh.quaternion, p.mesh.scale);
      p.mesh.visible = true;
      p.mesh.updateMatrixWorld(true);
    }
  }
}
