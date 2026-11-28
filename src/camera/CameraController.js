import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp } from '../core/utils.js';
import { HALF } from '../world/constants.js';

export const CAM_MODES = ['top', 'third', 'first', 'free'];
export const CAM_NAMES = { top: 'Сверху', third: 'От 3-го лица', first: 'От 1-го лица', free: 'Свободная', walk: 'Пешком' };

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');

export class CameraController {
  constructor(camera, input, game) {
    this.camera = camera;
    this.input = input;
    this.game = game;
    this.mode = 'top';
    this.target = new THREE.Vector3(0, 0, 60);
    this.dist = 900;
    this.distT = 900;
    this.yaw = -0.6;
    this.pitch = 0.95;
    this.yawT = this.yaw;
    this.pitchT = this.pitch;
    this.follow = null;
    this.orbitYaw = 0;
    this.orbitPitch = 0.18;
    this.followDist = 1;
    this.lastOrbitInput = 0;
    this.freePos = new THREE.Vector3(0, 120, 300);
    this.freeYaw = 0;
    this.freePitch = -0.3;
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.shake = 0;
    this.blend = 1;
    this.fromPos = new THREE.Vector3();
    this.fromQuat = new THREE.Quaternion();
    this.sensitivity = 1;
    this.invertY = false;
    this.focus = new THREE.Vector3();
    this._camPos = new THREE.Vector3();
    this._camQuat = new THREE.Quaternion();
    this.menuOrbit = false;
    this.menuT = 0;
  }

  setMode(mode, instant = false) {
    if (mode === this.mode) return;
    if ((mode === 'third' || mode === 'first') && !this.follow) return false;
    if (!instant) {
      this.fromPos.copy(this.camera.position);
      this.fromQuat.copy(this.camera.quaternion);
      this.blend = 0;
    }
    if (mode === 'free') {
      this.freePos.copy(this.camera.position);
      _e.setFromQuaternion(this.camera.quaternion, 'YXZ');
      this.freeYaw = _e.y;
      this.freePitch = _e.x;
    }
    if (mode === 'top' && this.mode !== 'top') {
      const ref = this.follow ? this.follow.pos : this.camera.position;
      this.target.set(ref.x, 0, ref.z);
      if (this.mode === 'free') {
        // project the free camera view onto the ground
        this.target.set(this.camera.position.x, 0, this.camera.position.z);
      }
      this.distT = Math.max(this.distT, 140);
    }
    if (mode === 'first') { this.lookYaw = 0; this.lookPitch = 0; }
    this.mode = mode;
    return true;
  }

  setFollow(v) {
    this.follow = v;
    this.orbitYaw = 0;
    this.orbitPitch = v && v.isAircraft ? 0.08 : 0.2;
    this.followDist = 1;
  }

  addShake(a) { this.shake = Math.min(3, this.shake + a); }

  update(dt, rawDt) {
    const inp = this.input;
    const m = inp.mouse;
    const sens = this.sensitivity;
    const terrain = this.game.terrain;
    const cam = this.camera;
    const pos = this._camPos;
    const quat = this._camQuat;

    if (this.menuOrbit) {
      this.menuT += rawDt;
      const a = this.menuT * 0.04;
      const r = 650;
      pos.set(Math.cos(a) * r, 260, Math.sin(a) * r + 80);
      cam.position.copy(pos);
      cam.lookAt(0, 20, 60);
      this.focus.set(0, 0, 60);
      this._finish(rawDt);
      return;
    }

    if (this.mode === 'walk' && this.game.walker?.active) {
      this.game.walker.camera(pos, quat);
      this.focus.copy(this.game.walker.pos);
    } else if (this.mode === 'top') {
      const speed = this.dist * 0.9 * (inp.key('ShiftLeft') ? 2.5 : 1);
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
      const ax = inp.axis('KeyA', 'KeyD');
      const az = inp.axis('KeyS', 'KeyW');
      this.target.x += (rx * ax + fx * az) * speed * rawDt;
      this.target.z += (rz * ax + fz * az) * speed * rawDt;
      if (inp.key('ArrowLeft')) this.yawT += 1.4 * rawDt;
      if (inp.key('ArrowRight')) this.yawT -= 1.4 * rawDt;
      if (inp.key('ArrowUp')) this.pitchT += 0.8 * rawDt;
      if (inp.key('ArrowDown')) this.pitchT -= 0.8 * rawDt;
      if (m.down[2]) {
        this.yawT -= m.dx * 0.005 * sens;
        this.pitchT += m.dy * 0.004 * sens * (this.invertY ? -1 : 1);
      }
      if (m.down[1]) {
        const k = this.dist * 0.0018;
        this.target.x -= (rx * m.dx - fx * m.dy) * k;
        this.target.z -= (rz * m.dx - fz * m.dy) * k;
      }
      if (m.wheel) {
        const before = this.distT;
        this.distT = clamp(this.distT * Math.pow(1.13, m.wheel), 25, 3200);
        // zoom towards the cursor
        if (m.wheel < 0 && this.game.pickGround) {
          const p = this.game.pickGround(m.nx, m.ny);
          if (p) {
            const f = 1 - this.distT / before;
            this.target.x += (p.x - this.target.x) * f * 0.9;
            this.target.z += (p.z - this.target.z) * f * 0.9;
          }
        }
      }
      this.pitchT = clamp(this.pitchT, 0.32, 1.5);
      this.target.x = clamp(this.target.x, -HALF - 400, HALF + 400);
      this.target.z = clamp(this.target.z, -HALF - 400, HALF + 400);
      this.yaw = dampAngle(this.yaw, this.yawT, 12, rawDt);
      this.pitch = damp(this.pitch, this.pitchT, 12, rawDt);
      this.dist = damp(this.dist, this.distT, 9, rawDt);
      const gy = terrain.height(this.target.x, this.target.z);
      this.target.y = damp(this.target.y, gy, 6, rawDt);
      const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      pos.set(
        this.target.x + Math.sin(this.yaw) * cp * this.dist,
        this.target.y + sp * this.dist,
        this.target.z + Math.cos(this.yaw) * cp * this.dist,
      );
      const minY = terrain.height(pos.x, pos.z) + 3;
      if (pos.y < minY) pos.y = minY;
      _e.set(-this.pitch, this.yaw, 0, 'YXZ');
      quat.setFromEuler(_e);
      this.focus.copy(this.target);
    } else if ((this.mode === 'third' || this.mode === 'first') && this.follow) {
      const v = this.follow;
      if (this.mode === 'third') {
        if (m.down[2]) {
          this.orbitYaw -= m.dx * 0.005 * sens;
          this.orbitPitch += m.dy * 0.004 * sens * (this.invertY ? -1 : 1);
          this.lastOrbitInput = 0;
        } else this.lastOrbitInput += rawDt;
        if (m.wheel) this.followDist = clamp(this.followDist * Math.pow(1.12, m.wheel), 0.35, 4);
        this.orbitPitch = clamp(this.orbitPitch, -0.25, 1.35);
        if (this.lastOrbitInput > 2.5 && v.speedAbs() > 3) {
          this.orbitYaw = dampAngle(this.orbitYaw, 0, 1.6, rawDt);
          this.orbitPitch = damp(this.orbitPitch, v.isAircraft ? 0.08 : 0.2, 1.6, rawDt);
        }
        const d = v.camDist * this.followDist;
        const heading = v.camHeading();
        const yaw = heading + Math.PI + this.orbitYaw;
        const pitch = this.orbitPitch + (v.isAircraft ? v.camPitchBias() : 0);
        const tgt = _v.copy(v.pos);
        tgt.y += v.camHeight;
        const cp = Math.cos(pitch);
        const want = _v2.set(tgt.x + Math.sin(yaw) * cp * d, tgt.y + Math.sin(pitch) * d, tgt.z + Math.cos(yaw) * cp * d);
        // avoid entering buildings
        const steps = 10;
        let free = 1;
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          const x = lerp(tgt.x, want.x, t), y = lerp(tgt.y, want.y, t), z = lerp(tgt.z, want.z, t);
          if (this.game.buildings.solidAt(x, y, z) || y < terrain.height(x, z) + 0.6) { free = Math.max(0.15, (i - 1) / steps); break; }
        }
        want.lerpVectors(tgt, want, free);
        const minY = terrain.height(want.x, want.z) + 1;
        if (want.y < minY) want.y = minY;
        if (!this._tp) this._tp = want.clone();
        const lam = this.blend < 1 ? 30 : 10;
        this._tp.x = damp(this._tp.x, want.x, lam, rawDt);
        this._tp.y = damp(this._tp.y, want.y, lam, rawDt);
        this._tp.z = damp(this._tp.z, want.z, lam, rawDt);
        if (this._tp.distanceTo(want) > d * 3) this._tp.copy(want);
        pos.copy(this._tp);
        cam.position.copy(pos);
        cam.lookAt(tgt);
        quat.copy(cam.quaternion);
        this.focus.copy(v.pos);
      } else {
        if (m.down[2]) {
          this.lookYaw -= m.dx * 0.004 * sens;
          this.lookPitch += m.dy * 0.003 * sens * (this.invertY ? 1 : -1);
        } else {
          this.lookYaw = damp(this.lookYaw, 0, 1.5, rawDt);
          this.lookPitch = damp(this.lookPitch, 0, 1.5, rawDt);
        }
        this.lookYaw = clamp(this.lookYaw, -2.2, 2.2);
        this.lookPitch = clamp(this.lookPitch, -1.0, 1.0);
        v.cockpit(pos, quat);
        _q.setFromEuler(_e.set(this.lookPitch, this.lookYaw, 0, 'YXZ'));
        quat.multiply(_q);
        this.focus.copy(v.pos);
      }
    } else {
      // free camera
      if (m.down[2] || inp.locked) {
        this.freeYaw -= m.dx * 0.003 * sens;
        this.freePitch -= m.dy * 0.003 * sens * (this.invertY ? -1 : 1);
      }
      this.freePitch = clamp(this.freePitch, -1.55, 1.55);
      _e.set(this.freePitch, this.freeYaw, 0, 'YXZ');
      quat.setFromEuler(_e);
      const sp = (inp.key('ShiftLeft') ? 160 : 40) * (1 + Math.max(0, this.freePos.y - 50) / 150);
      const f = _v.set(0, 0, -1).applyQuaternion(quat);
      const r = _v2.set(1, 0, 0).applyQuaternion(quat);
      const ax = inp.axis('KeyA', 'KeyD'), az = inp.axis('KeyS', 'KeyW');
      const ay = (inp.key('Space') ? 1 : 0) - (inp.key('KeyC') || inp.key('KeyQ') ? 1 : 0);
      this.freePos.addScaledVector(f, az * sp * rawDt).addScaledVector(r, ax * sp * rawDt);
      this.freePos.y += ay * sp * rawDt;
      if (m.wheel) this.freePos.addScaledVector(f, -m.wheel * 12);
      const minY = terrain.height(this.freePos.x, this.freePos.z) + 1.2;
      if (this.freePos.y < minY) this.freePos.y = minY;
      pos.copy(this.freePos);
      this.focus.set(pos.x + f.x * 80, terrain.height(pos.x + f.x * 80, pos.z + f.z * 80), pos.z + f.z * 80);
    }
    this._finish(rawDt);
  }

  _finish(dt) {
    const cam = this.camera;
    if (!this.menuOrbit) {
      if (this.blend < 1) {
        this.blend = Math.min(1, this.blend + dt / 0.75);
        const t = this.blend * this.blend * (3 - 2 * this.blend);
        cam.position.lerpVectors(this.fromPos, this._camPos, t);
        cam.quaternion.slerpQuaternions(this.fromQuat, this._camQuat, t);
      } else {
        cam.position.copy(this._camPos);
        cam.quaternion.copy(this._camQuat);
      }
    }
    if (this.shake > 0.001) {
      const s = this.shake;
      cam.position.x += (Math.random() - 0.5) * s;
      cam.position.y += (Math.random() - 0.5) * s;
      cam.position.z += (Math.random() - 0.5) * s;
      this.shake = Math.max(0, this.shake - dt * (1.5 + this.shake));
    }
    const h = cam.position.y - this.game.terrain.height(cam.position.x, cam.position.z);
    const near = clamp(h * 0.004, 0.25, 6);
    if (Math.abs(cam.near - near) / near > 0.15) {
      cam.near = near;
      cam.updateProjectionMatrix();
    }
  }
}
