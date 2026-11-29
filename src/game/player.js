// 角色移动、简化碰撞（圆 vs 轴对齐盒）与动画
import { PLAYER, distToRect } from '../logic/constants.js';

// 离 (x, z) 最近、角色能站下的空地：在可走区域内，且不碰任何碰撞体。找不到返回 null。
// 新的碰撞体压在角色身上时（家具归位、瞬移到门口）用它挪人，不用 resolve 的“最小穿透方向”：
// 家具贴墙时最小穿透方向正好穿墙，会把人推到屋外。
export function nearestFreeSpot(x, z, r, colliders, walkable) {
  const free = (px, pz) => walkable(px, pz) && colliders.every((b) => distToRect(b, px, pz) >= r + 0.02);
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

export class Player {
  constructor(spawn, walkable) {
    this.walkable = walkable;
    this.x = spawn.x;
    this.z = spawn.z;
    this.facing = -Math.PI / 2; // 面朝屋内
    this.moving = false;
    this.speedK = 0;
    this.walkPhase = 0;
    this.buildAnim = 0;
    this.r = PLAYER.radius;
  }

  move(dir, mag, dt, colliders, speedK = 1) {
    // 速度平滑逼近目标：起步柔和、松手停得干脆
    const tvx = dir.x * PLAYER.speed * mag * speedK;
    const tvz = dir.z * PLAYER.speed * mag * speedK;
    const rate = mag > 0 ? PLAYER.accel : PLAYER.decel;
    const k = Math.min(1, rate * dt);
    this.vx = (this.vx || 0) + (tvx - (this.vx || 0)) * k;
    this.vz = (this.vz || 0) + (tvz - (this.vz || 0)) * k;
    const sp = Math.hypot(this.vx, this.vz);
    if (mag <= 0 && sp < 0.05) {
      this.vx = this.vz = 0;
      this.moving = false;
      this.speedK = 0;
      return;
    }
    const px = this.x;
    const pz = this.z;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    if (mag > 0) {
      const target = Math.atan2(dir.x, dir.z);
      let d = target - this.facing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.facing += d * Math.min(1, dt * PLAYER.turn);
    }
    this.moving = sp > 0.15;
    this.speedK = sp / PLAYER.speed;
    this.walkPhase += dt * (6 + 6 * this.speedK);
    this.resolve(colliders);
    // 推挤把人推出了可走区域（穿墙、翻围栏）：回到这一步之前最近的空地
    if (!this.walkable(this.x, this.z)) {
      const spot = nearestFreeSpot(px, pz, this.r, colliders, this.walkable);
      if (spot) {
        this.x = spot.x;
        this.z = spot.z;
      } else if (this.walkable(px, pz)) {
        this.x = px;
        this.z = pz;
      }
      this.vx = this.vz = 0;
    }
  }

  // 被新出现的碰撞体压住时挪到最近的空地；返回是否站稳
  ejectFrom(colliders) {
    const spot = nearestFreeSpot(this.x, this.z, this.r, colliders, this.walkable);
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

  // 角色动画：小碎步、搬运抬手、施工动作、蘸漆
  animate(model, dt, { carrying, building, tool, rollerLoaded, dipping }) {
    const u = model.userData;
    model.position.set(this.x, 0, this.z);
    model.rotation.y = this.facing;
    const ph = this.walkPhase;
    if (this.moving) {
      const amp = carrying ? 0.35 : 0.6; // 搬东西时小碎步
      const freq = carrying ? 1.6 : 1;
      u.legL.rotation.x = Math.sin(ph * freq) * amp;
      u.legR.rotation.x = -Math.sin(ph * freq) * amp;
      u.body.position.y = Math.abs(Math.sin(ph * freq)) * 0.06;
    } else {
      u.legL.rotation.x *= 0.7;
      u.legR.rotation.x *= 0.7;
      u.body.position.y *= 0.7;
    }
    // 工具自动切换：刷墙/蘸漆/滚筒有漆时拿滚筒，铺地拿橡皮锤
    u.roller.visible = !carrying && ((building && tool === 'paint') || dipping > 0 || (rollerLoaded && !building));
    u.mallet.visible = building && tool === 'tile';
    u.armL.rotation.z = u.armR.rotation.z = 0;
    u.body.rotation.x = 0;
    if (building) {
      this.buildAnim += dt;
      const s = Math.sin(this.buildAnim * (tool === 'paint' ? 9 : 14));
      if (tool === 'paint') {
        u.armR.rotation.x = -2.3 + s * 0.5;
        u.armL.rotation.x = -1.4 + s * 0.2;
      } else {
        u.armR.rotation.x = -1.2 + s * 0.6;
        u.armL.rotation.x = -0.9;
        u.body.rotation.x = 0.35;
      }
    } else if (dipping > 0) {
      u.armR.rotation.x = -0.6 - Math.sin((1 - dipping) * Math.PI) * 0.5;
      u.armL.rotation.x = -0.3;
      u.body.rotation.x = 0.25 * Math.sin((1 - dipping) * Math.PI);
    } else if (carrying === 'big') {
      u.armL.rotation.x = u.armR.rotation.x = -Math.PI * 0.95;
      u.armL.rotation.z = -0.15;
      u.armR.rotation.z = 0.15;
    } else if (carrying === 'front') {
      u.armL.rotation.x = u.armR.rotation.x = -0.75;
      u.armL.rotation.z = 0.25;
      u.armR.rotation.z = -0.25;
    } else {
      u.armL.rotation.x = this.moving ? -Math.sin(ph) * 0.6 : u.armL.rotation.x * 0.8;
      u.armR.rotation.x = this.moving ? Math.sin(ph) * 0.6 : rollerLoaded ? -0.25 : u.armR.rotation.x * 0.8;
    }
  }
}
