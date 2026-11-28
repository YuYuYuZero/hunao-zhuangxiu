// 相机三态：工作（固定）/ 查看（拖动临时旋转）/ 回位（平滑回到查看前姿态）
import * as THREE from 'three';

const MIN_PITCH = THREE.MathUtils.degToRad(24);
const MAX_PITCH = THREE.MathUtils.degToRad(78);

function shortestAngle(d) {
  return Math.atan2(Math.sin(d), Math.cos(d));
}

export class CameraRig {
  constructor(camera, target, { yaw = 0.3, pitch = 0.92 } = {}) {
    this.camera = camera;
    this.target = target.clone();
    this.work = { yaw, pitch, dist: 22 };
    this.cur = { ...this.work };
    this.state = 'work';
    this.saved = null;
    this.ret = null;
    this.returnDur = 0.3; // 0.2～0.4 秒
    this.onReturned = null;
  }

  get isWork() {
    return this.state === 'work';
  }

  poseTo(pose, cam = this.camera) {
    const cp = Math.cos(pose.pitch);
    cam.position.set(
      this.target.x + Math.sin(pose.yaw) * cp * pose.dist,
      this.target.y + Math.sin(pose.pitch) * pose.dist,
      this.target.z + Math.cos(pose.yaw) * cp * pose.dist
    );
    cam.lookAt(this.target);
    cam.updateMatrixWorld(true);
  }

  apply() {
    this.poseTo(this.cur);
  }

  // 根据画面比例自动确定距离与取景中心，让所有必要交互点一屏可见，并避开 HUD
  // box：期望的 NDC 取景框（左侧留给进度面板，顶部留给计时）
  fit(points, aspect, box = { x0: -0.7, x1: 0.97, y0: -0.92, y1: 0.8 }) {
    if (!this.baseTarget) this.baseTarget = this.target.clone();
    this.target.copy(this.baseTarget);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    const tmp = this.camera.clone();
    const v = new THREE.Vector3();
    const measure = (dist) => {
      this.poseTo({ ...this.work, dist }, tmp);
      tmp.updateProjectionMatrix();
      const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
      for (const p of points) {
        v.copy(p).project(tmp);
        b.x0 = Math.min(b.x0, v.x);
        b.x1 = Math.max(b.x1, v.x);
        b.y0 = Math.min(b.y0, v.y);
        b.y1 = Math.max(b.y1, v.y);
      }
      return b;
    };
    const bw = box.x1 - box.x0;
    const bh = box.y1 - box.y0;
    const right = new THREE.Vector3();
    const up = new THREE.Vector3();
    let dist = this.work.dist;
    for (let it = 0; it < 4; it++) {
      let lo = 6;
      let hi = 90;
      for (let i = 0; i < 28; i++) {
        const mid = (lo + hi) / 2;
        const b = measure(mid);
        if (b.x1 - b.x0 > bw || b.y1 - b.y0 > bh) lo = mid;
        else hi = mid;
      }
      dist = hi;
      const b = measure(dist);
      const ex = (b.x0 + b.x1) / 2 - (box.x0 + box.x1) / 2;
      const ey = (b.y0 + b.y1) / 2 - (box.y0 + box.y1) / 2;
      const halfH = dist * Math.tan(THREE.MathUtils.degToRad(tmp.fov / 2));
      const halfW = halfH * aspect;
      right.setFromMatrixColumn(tmp.matrixWorld, 0);
      up.setFromMatrixColumn(tmp.matrixWorld, 1);
      this.target.addScaledVector(right, ex * halfW).addScaledVector(up, ey * halfH);
    }
    this.work.dist = dist;
    if (this.state === 'work') this.cur = { ...this.work };
    else if (this.saved) this.saved = { ...this.work };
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
    this.cur.yaw -= dx * 0.0068;
    this.cur.pitch = THREE.MathUtils.clamp(this.cur.pitch + dy * 0.0045, MIN_PITCH, MAX_PITCH);
    this.apply();
  }

  endView() {
    if (this.state !== 'view') return;
    this.state = 'return';
    this.ret = { from: { ...this.cur }, t: 0 };
  }

  // 立即回到保存姿态（切后台、打开图纸、触摸取消等）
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
      // 精确回到原姿态，无累计偏移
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
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    return { x: rx * jx + fx * jy, z: rz * jx + fz * jy };
  }
}
