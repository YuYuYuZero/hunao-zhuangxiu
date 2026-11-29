// 场景基础几何与通用数值。房屋平面按关卡配置（见 layout.js），门外院子、回收车、材料架所有关卡共用。
// 坐标：x 向右（东），z 朝向镜头（南），y 向上。单位约等于 1 米。

export const WALL = { t: 0.24, h: 2.5 };
export const HOUSE_X1 = 4;
// 东墙上的出口（入户门）
export const EXT_DOOR = { z0: 1.6, z1: 3.6 };

export const YARD = { x0: HOUSE_X1, x1: 10.6, z0: -4, z1: 4 };
// 回收车车尾朝向门口（-x）；车身四周都能装车。材料架周围都能取料、退料
export const TRUCK = { x0: 6.9, x1: 10.5, z0: -3.9, z1: -1.8 };
export const DROP_ZONE = { x0: 5.1, x1: 6.9, z0: -3.8, z1: -1.9 };
export const RACK = { x0: 9.7, x1: 10.5, z0: 1.4, z1: 3.9 };
export const PICK_ZONE = { x0: 7.3, x1: 9.7, z0: 1.4, z1: 3.9 };
export const SPAWN = { x: 3.0, z: 2.6 };

// 移动：起步约 0.07 秒到速、松手约 0.05 秒停稳；转向跟手但不抖
export const PLAYER = { speed: 4.2, radius: 0.3, accel: 24, decel: 32, turn: 15 };

// 施工与材料节奏（依据见 README「参数选择」）
export const PAINT = {
  rollerCap: 4, // 滚筒一次蘸漆可刷 4 块
  bucketUnits: 8, // 一桶漆可刷 8 块
  blockTime: 0.8, // 每块墙面按住约 0.8 秒
  blockLen: 1.25, // 墙面按约 1.25 米一块分割
  reach: 1.45, // 角色与墙块的最大作业距离
};
export const TILE = {
  boxUnits: 8, // 一箱地砖可铺 8 块
  cellTime: 0.7, // 每块地面按住约 0.7 秒
  reach: 1.25,
};

export const RANGES = {
  pick: 1.15,
  furniture: 0.75, // 到家具边缘的距离
  bucket: 1.25, // 蘸漆距离
  pallet: 1.6, // 放到材料托盘
  target: 1.3, // 家具吸附到落点
  truck: 1.3, // 离车身任意一侧多近可以装车
  rack: 1.7, // 离材料架多近可以取料/退料
};

// 投掷：长按蓄力后松开
export const THROW = { minHold: 0.22, fullHold: 0.9, minDist: 1.4, maxDist: 6.0, flight: 0.45 };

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

export function distToRect(r, x, z) {
  const dx = Math.max(r.x0 - x, 0, x - r.x1);
  const dz = Math.max(r.z0 - z, 0, z - r.z1);
  return Math.hypot(dx, dz);
}

// 是否在车边或车尾可装车的范围内
export function nearTruck(x, z) {
  return distToRect(TRUCK, x, z) < RANGES.truck || rectContains(DROP_ZONE, x, z, 0.3);
}
// 是否在材料架附近可取料/退料的范围内
export function nearRack(x, z) {
  return distToRect(RACK, x, z) < RANGES.rack || rectContains(PICK_ZONE, x, z, 0.3);
}
