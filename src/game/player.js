// 角色移动、简化碰撞（圆 vs 轴对齐盒）与动画
import { ROOM, DOOR, YARD, TRUCK, RACK, PLAYER, isWalkable, distToRect } from '../logic/constants.js';

// 离 (x, z) 最近、角色能站下的空地：在可走区域内，且不碰任何碰撞体。找不到返回 null。
// 新的碰撞体压在角色身上时（家具归位、瞬移到门口）用它挪人，不用 resolve 的“最小穿透方向”：
// 家具贴墙时最小穿透方向正好穿墙，会把人推到屋外。
export function nearestFreeSpot(x, z, r, colliders) {
  const free = (px, pz) => isWalkable(px, pz) && colliders.every((b) => distToRect(b, px, pz) >= r + 0.02);
  if (free(x, z)) return { x, z };
  for (let d = 0.1; d <= 4.05; d += 0.1) {
    const n = Math.max(16, Math.round(d * 32));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const px = x + Math.cos(a) * d;
      const pz = z + Math.sin(a) * d;
      if (free(px, pz)) return { x: px, z: pz };
    }
  }
  return null;
}

export function staticColliders() {
  const t = 0.25;
  const c = [];
  // 房间四墙（右墙留门洞）
  c.push({ x0: ROOM.x0 - t, x1: ROOM.x1 + t, z0: ROOM.z0 - t, z1: ROOM.z0 });
  c.push({ x0: ROOM.x0 - t, x1: ROOM.x1 + t, z0: ROOM.z1, z1: ROOM.z1 + t });
  c.push({ x0: ROOM.x0 - t, x1: ROOM.x0, z0: ROOM.z0 - t, z1: ROOM.z1 + t });
  c.push({ x0: ROOM.x1, x1: ROOM.x1 + 0.2, z0: ROOM.z0 - t, z1: DOOR.z0 });
  c.push({ x0: ROOM.x1, x1: ROOM.x1 + 0.2, z0: DOOR.z1, z1: ROOM.z1 + t });
  // 院子围栏
  c.push({ x0: ROOM.x1, x1: YARD.x1 + t, z0: YARD.z0 - t, z1: YARD.z0 });
  c.push({ x0: ROOM.x1, x1: YARD.x1 + t, z0: YARD.z1, z1: YARD.z1 + t });
  c.push({ x0: YARD.x1, x1: YARD.x1 + t, z0: YARD.z0 - t, z1: YARD.z1 + t });
  // 回收车、材料架
  c.push({ ...TRUCK });
  c.push({ ...RACK });
  return c;
}

export class Player {
  constructor(spawn) {
    this.x = spawn.x;
    this.z = spawn.z;
    this.facing = -Math.PI / 2; // 面朝屋内
    this.moving = false;
    this.speedK = 0;
    this.walkPhase = 0;
    this.buildAnim = 0;
    this.r = PLAYER.radius;
  }

  move(dir, mag, dt, colliders) {
    if (mag <= 0) {
      this.moving = false;
      this.speedK = 0;
      return;
    }
    const sp = PLAYER.speed * (0.35 + 0.65 * mag);
    const px = this.x;
    const pz = this.z;
    this.x += dir.x * sp * dt;
    this.z += dir.z * sp * dt;
    // 平滑转向
    const target = Math.atan2(dir.x, dir.z);
    let d = target - this.facing;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.facing += d * Math.min(1, dt * 16);
    this.moving = true;
    this.speedK = mag;
    this.walkPhase += dt * (6 + 6 * mag);
    this.resolve(colliders);
    // 推挤把人推出了可走区域（穿墙、翻围栏）：回到这一步之前最近的空地
    if (!isWalkable(this.x, this.z)) {
      const spot = nearestFreeSpot(px, pz, this.r, colliders);
      if (spot) {
        this.x = spot.x;
        this.z = spot.z;
      } else if (isWalkable(px, pz)) {
        this.x = px;
        this.z = pz;
      }
    }
  }

  // 被新出现的碰撞体压住时挪到最近的空地；返回是否站稳
  ejectFrom(colliders) {
    const spot = nearestFreeSpot(this.x, this.z, this.r, colliders);
    if (!spot) return false;
    this.x = spot.x;
    this.z = spot.z;
    return true;
  }

  resolve(colliders) {
    for (let iter = 0; iter < 3; iter++) {
      for (const b of colliders) {
        const cx = Math.max(b.x0, Math.min(this.x, b.x1));
        const cz = Math.max(b.z0, Math.min(this.z, b.z1));
        const dx = this.x - cx;
        const dz = this.z - cz;
        const d = Math.hypot(dx, dz);
        if (d < this.r) {
          if (d > 1e-5) {
            this.x += (dx / d) * (this.r - d);
            this.z += (dz / d) * (this.r - d);
          } else {
            // 中心在盒内：沿最小穿透方向推出
            const pen = [
              [this.x - b.x0 + this.r, -1, 0],
              [b.x1 - this.x + this.r, 1, 0],
              [this.z - b.z0 + this.r, 0, -1],
              [b.z1 - this.z + this.r, 0, 1],
            ].sort((a, b2) => a[0] - b2[0])[0];
            this.x += pen[1] * pen[0];
            this.z += pen[2] * pen[0];
          }
        }
      }
    }
  }

  faceTo(angle, dt) {
    let d = angle - this.facing;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.facing += d * Math.min(1, dt * 14);
  }

  // 角色动画：小碎步、搬运抬手、施工动作
  animate(model, dt, { carrying, building, tool }) {
    const u = model.userData;
    model.position.set(this.x, 0, this.z);
    model.rotation.y = this.facing;
    const ph = this.walkPhase;
    if (this.moving) {
      const amp = carrying ? 0.35 : 0.6; // 搬大件小碎步
      const freq = carrying ? 1.6 : 1;
      u.legL.rotation.x = Math.sin(ph * freq) * amp;
      u.legR.rotation.x = -Math.sin(ph * freq) * amp;
      u.body.position.y = Math.abs(Math.sin(ph * freq)) * 0.06;
    } else {
      u.legL.rotation.x *= 0.7;
      u.legR.rotation.x *= 0.7;
      u.body.position.y *= 0.7;
    }
    u.roller.visible = building && tool === 'paint';
    u.mallet.visible = building && tool === 'tile';
    if (building) {
      this.buildAnim += dt;
      const s = Math.sin(this.buildAnim * (tool === 'paint' ? 9 : 14));
      u.armR.rotation.x = -1.9 + s * 0.45;
      u.armL.rotation.x = -1.2 + s * 0.2;
      u.body.rotation.x = 0.08 + s * 0.03;
    } else if (carrying === 'big') {
      u.armL.rotation.x = u.armR.rotation.x = -Math.PI * 0.95;
      u.armL.rotation.z = -0.15;
      u.armR.rotation.z = 0.15;
      u.body.rotation.x = 0;
    } else if (carrying === 'shoulder') {
      u.armR.rotation.x = -Math.PI * 0.9;
      u.armR.rotation.z = 0.25;
      u.armL.rotation.x = this.moving ? -Math.sin(ph) * 0.5 : 0;
      u.armL.rotation.z = 0;
      u.body.rotation.x = 0;
    } else {
      u.armL.rotation.x = this.moving ? -Math.sin(ph) * 0.6 : u.armL.rotation.x * 0.8;
      u.armR.rotation.x = this.moving ? Math.sin(ph) * 0.6 : u.armR.rotation.x * 0.8;
      u.armL.rotation.z = u.armR.rotation.z = 0;
      u.body.rotation.x = 0;
    }
  }
}
