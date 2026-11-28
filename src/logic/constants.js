// 场景基础几何：一套 3D 盒子房间 + 门外回收车 + 独立材料架（所有关卡复用）
// 坐标：x 向右，z 朝向工作镜头（南），y 向上。单位约等于 1 米。

export const ROOM = { x0: -7, x1: 5, z0: -4.5, z1: 4.5, h: 2.8, t: 0.2 };
// 右墙上的宽出口（门洞）
export const DOOR = { z0: -0.6, z1: 2.4 };
// 门外院子
export const YARD = { x0: 5, x1: 12.4, z0: -4.5, z1: 4.5 };

// 回收车：车尾朝向门口（-x 方向）
export const TRUCK = { x0: 8.0, x1: 12.0, z0: -4.25, z1: -1.95 };
// 车尾垃圾提交区（黄黑斜纹）
export const DROP_ZONE = { x0: 6.2, x1: 8.0, z0: -4.2, z1: -2.0 };
// 材料架（实体）与材料领取区（蓝色地垫），与提交区不重叠
export const RACK = { x0: 9.3, x1: 10.1, z0: 1.9, z1: 4.3 };
export const PICK_ZONE = { x0: 7.0, x1: 9.3, z0: 1.9, z1: 4.3 };

export const PLAYER = {
  speed: 4.3,
  radius: 0.32,
};

export const RANGES = {
  pick: 1.25, // 拿起普通物件
  furniture: 1.75, // 拿起家具
  slot: 1.45, // 交付材料位
  target: 1.8, // 家具目标位
};

// 施工整区默认工时（秒）。文档建议比较 4～6 秒与 6～8 秒两档，原型取 5.5 秒。
export const DEFAULT_WORK_TIME = 5.5;

export function rectContains(r, x, z, pad = 0) {
  return x >= r.x0 - pad && x <= r.x1 + pad && z >= r.z0 - pad && z <= r.z1 + pad;
}

export function rectCenter(r) {
  return { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 };
}

export function expandRect(r, p) {
  return { x0: r.x0 - p, x1: r.x1 + p, z0: r.z0 - p, z1: r.z1 + p };
}

export function rectsOverlap(a, b) {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
}

// 角色中心能站的地方：屋内、门洞、围栏内的院子。碰撞推挤和瞬移之后都必须落在这里面，
// 否则角色会被推到墙外或围栏外，而外面没有回来的路。
export function isWalkable(x, z) {
  if (rectContains(ROOM, x, z)) return true;
  if (x < ROOM.x1 || x > YARD.x1 || z < YARD.z0 || z > YARD.z1) return false;
  // 右墙厚度这一段只有门洞能站
  if (x <= ROOM.x1 + ROOM.t + 0.05) return z >= DOOR.z0 && z <= DOOR.z1;
  return true;
}

export function distToRect(r, x, z) {
  const dx = Math.max(r.x0 - x, 0, x - r.x1);
  const dz = Math.max(r.z0 - z, 0, z - r.z1);
  return Math.hypot(dx, dz);
}
