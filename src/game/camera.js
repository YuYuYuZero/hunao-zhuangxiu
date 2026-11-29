// 相机三态：工作（固定角度，平滑跟随）/ 查看（拖动临时旋转）/ 回位（平滑回到查看前姿态）
import * as THREE from 'three';

const MIN_PITCH = THREE.MathUtils.degToRad(30);
const MAX_PITCH = THREE.MathUtils.degToRad(80);

function shortestAngle(d) {
  return Math.atan2(Math.sin(d), Math.cos(d));
}

export class CameraRig {
  constructor(camera, center, { yaw = 0.18, pitch = 0.96 } = {}) {
    this.camera = camera;
    this.center = center.clone();
    this.target = center.clone();
    this.work = { yaw, pitch, dist: 22 };
    this.cur = { ...this.work };
    this.state = 'work';
    this.saved = null;
    this.ret = null;
    this.returnDur = 0.3;
    this.onReturned = null;
    this.zoom = 1;
    this._tmp = camera.clone();
    this._v = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3();
  }

  get isWork() {
    return this.state === 'work';
  }

  poseTo(pose, cam = this.camera, target = this.target) {
    const cp = Math.cos(pose.pitch);
    cam.position.set(
      target.x + Math.sin(pose.yaw) * cp * pose.dist,
      target.y + Math.sin(pose.pitch) * pose.dist,
      target.z + Math.cos(pose.yaw) * cp * pose.dist
    );
    cam.lookAt(target);
    cam.updateMatrixWorld(true);
  }

  apply() {
    this.poseTo(this.cur);
  }

  _measure(points, dist, target) {
    const tmp = this._tmp;
    this.poseTo({ ...this.work, dist }, tmp, target);
    const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    for (const p of points) {
      this._v.copy(p).project(tmp);
      b.x0 = Math.min(b.x0, this._v.x);
      b.x1 = Math.max(b.x1, this._v.x);
      b.y0 = Math.min(b.y0, this._v.y);
      b.y1 = Math.max(b.y1, this._v.y);
    }
    return b;
  }

  // 把目标点平移 (ex, ey) 个 NDC 单位
  _shift(target, dist, ex, ey) {
    const halfH = dist * Math.tan(THREE.MathUtils.degToRad(this._tmp.fov / 2));
    const halfW = halfH * this._tmp.aspect;
    this.poseTo({ ...this.work, dist }, this._tmp, target);
    this._right.setFromMatrixColumn(this._tmp.matrixWorld, 0);
    this._up.setFromMatrixColumn(this._tmp.matrixWorld, 1);
    target.addScaledVector(this._right, ex * halfW).addScaledVector(this._up, ey * halfH);
  }

  // 先求整屋一屏可见的距离与取景中心；再按人物在屏幕上的大小决定是否拉近并跟随
  fit(points, aspect, viewH, box = { x0: -0.97, x1: 0.97, y0: -0.94, y1: 0.8 }) {
    this.points = points;
    this.box = box;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this._tmp.copy(this.camera);
    this._tmp.aspect = aspect;
    this._tmp.updateProjectionMatrix();
    const target = this.center.clone();
    const bw = box.x1 - box.x0;
    const bh = box.y1 - box.y0;
    let dist = this.work.dist;
    for (let it = 0; it < 4; it++) {
      let lo = 6;
      let hi = 90;
      for (let i = 0; i < 26; i++) {
        const mid = (lo + hi) / 2;
        const b = this._measure(points, mid, target);
        if (b.x1 - b.x0 > bw || b.y1 - b.y0 > bh) lo = mid;
        else hi = mid;
      }
      dist = hi;
      const b = this._measure(points, dist, target);
      this._shift(target, dist, (b.x0 + b.x1) / 2 - (box.x0 + box.x1) / 2, (b.y0 + b.y1) / 2 - (box.y0 + box.y1) / 2);
    }
    this.fullTarget = target;
    // 人物（约 1.45 米）在屏幕上至少约 56px：矮屏自动拉近并平滑跟随
    const charPx = (1.45 * viewH) / (2 * dist * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    // 斜视角下整屋外接框四角留白较多，至少拉近 1.18 倍并平滑跟随
    this.zoom = THREE.MathUtils.clamp(56 / charPx, 1.18, 1.7);
    this.work.dist = dist / this.zoom;
    if (this.state === 'work') this.cur = { ...this.work };
    else if (this.saved) this.saved = { ...this.work };
    this.target.copy(target);
    this.apply();
  }

  // 跟随：只在整屋放不下时移动，且保证不露出场景之外
  followTo(p, dt, immediate = false) {
    if (this.state !== 'work' || !this.fullTarget) return;
    if (this.zoom <= 1.001) {
      this.target.copy(this.fullTarget);
      this.apply();
      return;
    }
    const desired = new THREE.Vector3(p.x, 0.5, p.z);
    const dist = this.work.dist;
    const box = this.box;
    for (let i = 0; i < 2; i++) {
      const b = this._measure(this.points, dist, desired);
      let ex = 0;
      let ey = 0;
      if (b.x1 - b.x0 > box.x1 - box.x0) {
        if (b.x0 > box.x0) ex = b.x0 - box.x0;
        else if (b.x1 < box.x1) ex = b.x1 - box.x1;
      } else ex = (b.x0 + b.x1) / 2 - (box.x0 + box.x1) / 2;
      if (b.y1 - b.y0 > box.y1 - box.y0) {
        if (b.y0 > box.y0) ey = b.y0 - box.y0;
        else if (b.y1 < box.y1) ey = b.y1 - box.y1;
      } else ey = (b.y0 + b.y1) / 2 - (box.y0 + box.y1) / 2;
      if (Math.abs(ex) < 1e-4 && Math.abs(ey) < 1e-4) break;
      this._shift(desired, dist, ex, ey);
    }
    if (immediate) this.target.copy(desired);
    else this.target.lerp(desired, 1 - Math.exp(-dt * 3.2));
    this.apply();
  }

  beginView() {
    if (this.state !== 'work') return false;
    this.saved = { ...this.cur };
    this.state = 'view';
    return true;
  }

  drag(dx, dy) {
    if (this.state !== 'view') return;
    this.cur.yaw -= dx * 0.0042;
    this.cur.pitch = THREE.MathUtils.clamp(this.cur.pitch + dy * 0.003, MIN_PITCH, MAX_PITCH);
    this.apply();
  }

  endView() {
    if (this.state !== 'view') return;
    this.state = 'return';
    this.ret = { from: { ...this.cur }, t: 0 };
  }

  snapBack() {
    if (this.state === 'work') return;
    this.cur = { ...this.saved };
    this.state = 'work';
    this.ret = null;
    this.apply();
    if (this.onReturned) this.onReturned();
  }

  update(realDt) {
    if (this.state !== 'return') return;
    this.ret.t += realDt / this.returnDur;
    const k = Math.min(1, this.ret.t);
    const e = 1 - Math.pow(1 - k, 3);
    const f = this.ret.from;
    const s = this.saved;
    this.cur.yaw = f.yaw + shortestAngle(s.yaw - f.yaw) * e;
    this.cur.pitch = f.pitch + (s.pitch - f.pitch) * e;
    this.cur.dist = f.dist + (s.dist - f.dist) * e;
    if (k >= 1) {
      this.cur = { ...s };
      this.state = 'work';
      this.ret = null;
      this.apply();
      if (this.onReturned) this.onReturned();
      return;
    }
    this.apply();
  }

  // 摇杆方向按固定工作镜头的屏幕方向映射
  screenToWorld(jx, jy) {
    const yaw = this.work.yaw;
    return { x: Math.cos(yaw) * jx - Math.sin(yaw) * jy, z: -Math.sin(yaw) * jx - Math.cos(yaw) * jy };
  }
}
