// 由关卡配置推导平面几何：墙体、门洞、房间、可刷墙块、地面格、材料托盘、碰撞体与可走区域。纯逻辑。
// 镜头从东南方向斜看，每个房间朝向镜头的是北墙（内面朝 +z）与西墙（内面朝 +x），这两面整面都要刷；
// 南墙与东墙在玩具屋剖面里降为矮墙。
import { WALL, EXT_DOOR, YARD, TRUCK, RACK, PAINT, rectContains, expandRect } from './constants.js';
import { FIXTURE_KINDS, ROOM_KINDS, footprint } from './levels.js';

const EPS = 1e-6;

// 从区间 [a0,a1] 中挖去若干区间，返回剩余片段
function subtract(a0, a1, holes) {
  let segs = [[a0, a1]];
  for (const [h0, h1] of holes) {
    const next = [];
    for (const [s0, s1] of segs) {
      if (h1 <= s0 || h0 >= s1) next.push([s0, s1]);
      else {
        if (h0 > s0) next.push([s0, h0]);
        if (h1 < s1) next.push([h1, s1]);
      }
    }
    segs = next;
  }
  return segs;
}

export function buildLayout(level) {
  const t = WALL.t;
  const house = { ...level.house };

  // —— 墙体（盒子）与门洞 ——
  const walls = [];
  const doors = [];
  const add = (side, r, extra = {}) => walls.push({ id: `${side}${walls.length}`, side, ...r, ...extra });
  add('N', { x0: house.x0 - t, x1: house.x1 + t, z0: house.z0 - t, z1: house.z0 }, { exterior: true });
  add('S', { x0: house.x0 - t, x1: house.x1 + t, z0: house.z1, z1: house.z1 + t }, { exterior: true });
  add('W', { x0: house.x0 - t, x1: house.x0, z0: house.z0, z1: house.z1 }, { exterior: true });
  for (const [z0, z1] of subtract(house.z0, house.z1, [[EXT_DOOR.z0, EXT_DOOR.z1]])) add('E', { x0: house.x1, x1: house.x1 + t, z0, z1 }, { exterior: true });
  doors.push({ kind: 'ext', axis: 'x', at: house.x1 + t / 2, a0: EXT_DOOR.z0, a1: EXT_DOOR.z1, x0: house.x1 - 0.2, x1: house.x1 + t + 0.2, z0: EXT_DOOR.z0, z1: EXT_DOOR.z1 });
  for (const w of level.walls || []) {
    if (w.x !== undefined) {
      for (const [z0, z1] of subtract(w.z0, w.z1, w.doors || [])) add('IX', { x0: w.x - t / 2, x1: w.x + t / 2, z0, z1 }, { line: w.x });
      for (const [a0, a1] of w.doors || []) doors.push({ kind: 'int', axis: 'x', at: w.x, a0, a1, x0: w.x - t / 2 - 0.2, x1: w.x + t / 2 + 0.2, z0: a0, z1: a1 });
    } else {
      const crosses = (x) => (level.walls || []).some((o) => o.x !== undefined && Math.abs(o.x - x) < EPS && o.z0 <= w.z && o.z1 >= w.z);
      const x0 = crosses(w.x0) ? w.x0 + t / 2 : w.x0;
      const x1 = crosses(w.x1) ? w.x1 - t / 2 : w.x1;
      for (const [a, b] of subtract(x0, x1, w.doors || [])) add('IZ', { x0: a, x1: b, z0: w.z - t / 2, z1: w.z + t / 2 }, { line: w.z });
      for (const [a0, a1] of w.doors || []) doors.push({ kind: 'int', axis: 'z', at: w.z, a0, a1, x0: a0, x1: a1, z0: w.z - t / 2 - 0.2, z1: w.z + t / 2 + 0.2 });
    }
  }

  // —— 房间 ——
  const onHouse = { x0: (v) => Math.abs(v - house.x0) < EPS, x1: (v) => Math.abs(v - house.x1) < EPS, z0: (v) => Math.abs(v - house.z0) < EPS, z1: (v) => Math.abs(v - house.z1) < EPS };
  const rooms = level.rooms.map((cfg) => {
    const r = cfg.rect;
    const inner = {
      x0: onHouse.x0(r.x0) ? r.x0 : r.x0 + t / 2,
      x1: onHouse.x1(r.x1) ? r.x1 : r.x1 - t / 2,
      z0: onHouse.z0(r.z0) ? r.z0 : r.z0 + t / 2,
      z1: onHouse.z1(r.z1) ? r.z1 : r.z1 - t / 2,
    };
    return { id: cfg.id, kind: cfg.kind, name: ROOM_KINDS[cfg.kind], rect: { ...r }, inner, task: cfg.task || null, done: cfg.done || null };
  });
  const roomAt = (x, z) => rooms.find((r) => rectContains(r.inner, x, z)) || null;

  // —— 固定设施与已装修房间的陈设（实体） ——
  const fixtures = (level.fixtures || []).map((f) => {
    const def = { ...FIXTURE_KINDS[f.kind], ...(f.w ? { w: f.w } : {}) };
    return { ...f, def, rect: footprint(def, f.x, f.z, f.rot || 0) };
  });
  const props = (level.props || []).map((p) => {
    const def = FIXTURE_KINDS[p.kind];
    return { ...p, solid: !!def, def, rect: def ? footprint(def, p.x, p.z, p.rot || 0) : null };
  });
  const solids = [...fixtures.map((f) => f.rect), ...props.filter((p) => p.solid).map((p) => p.rect)];

  // —— 房间朝向镜头的两面墙（北、西），按门洞/窗/靠墙设施留空后分块 ——
  const windows = level.windows || [];
  const faceOf = (room, side) => {
    const r = room.rect;
    if (side === 'N') {
      const at = room.inner.z0;
      const holes = [];
      if (onHouse.z0(r.z0)) for (const w of windows) if (w.wall === 'N') holes.push([w.at - w.w / 2 - 0.1, w.at + w.w / 2 + 0.1]);
      for (const d of doors) if (d.axis === 'z' && Math.abs(d.at - r.z0) < EPS) holes.push([d.a0, d.a1]);
      for (const s of solids) if (s.z0 <= at + 0.15 && s.z1 > at) holes.push([s.x0, s.x1]);
      return { axis: 'z', at, segs: subtract(room.inner.x0, room.inner.x1, holes) };
    }
    const at = room.inner.x0;
    const holes = [];
    if (onHouse.x0(r.x0)) for (const w of windows) if (w.wall === 'W') holes.push([w.at - w.w / 2 - 0.1, w.at + w.w / 2 + 0.1]);
    for (const d of doors) if (d.axis === 'x' && Math.abs(d.at - r.x0) < EPS) holes.push([d.a0, d.a1]);
    for (const s of solids) if (s.x0 <= at + 0.15 && s.x1 > at) holes.push([s.z0, s.z1]);
    return { axis: 'x', at, segs: subtract(room.inner.z0, room.inner.z1, holes) };
  };
  const surfaces = [];
  const decoFaces = []; // 已装修房间：只做表现
  for (const room of rooms) {
    const paint = room.task?.paint || room.done?.paint;
    if (!paint) continue;
    for (const side of ['N', 'W']) {
      const f = faceOf(room, side);
      for (const [a0, a1] of f.segs) {
        const len = a1 - a0;
        if (len < 0.6) continue;
        const n = Math.max(1, Math.round(len / PAINT.blockLen));
        const bw = len / n;
        const surf = {
          id: `s${surfaces.length + decoFaces.length}`,
          room: room.id,
          paint,
          side,
          axis: f.axis, // 'z'：北墙，常量 z；'x'：西墙，常量 x
          at: f.at,
          a0,
          a1,
          blockW: bw,
          blocks: Array.from({ length: n }, (_, i) => ({ i, a0: a0 + i * bw, a1: a0 + (i + 1) * bw, c: a0 + (i + 0.5) * bw })),
        };
        if (room.task?.paint) surfaces.push(surf);
        else decoFaces.push(surf);
      }
    }
  }

  // —— 地面格 ——
  const floors = [];
  const decoFloors = [];
  for (const room of rooms) {
    if (room.task?.floor) {
      const f = room.task.floor;
      const rect = f.rect ? { ...f.rect } : { ...room.inner };
      const cw = (rect.x1 - rect.x0) / f.cols;
      const ch = (rect.z1 - rect.z0) / f.rows;
      const cells = [];
      for (let r = 0; r < f.rows; r++)
        for (let c = 0; c < f.cols; c++) {
          const x0 = rect.x0 + c * cw;
          const z0 = rect.z0 + r * ch;
          cells.push({ i: cells.length, c, r, x0, x1: x0 + cw, z0, z1: z0 + ch, cx: x0 + cw / 2, cz: z0 + ch / 2 });
        }
      floors.push({ id: 'fl' + floors.length, room: room.id, tile: f.tile, rect, cols: f.cols, rows: f.rows, cw, ch, cells });
    } else if (room.done?.floor) decoFloors.push({ room: room.id, tile: room.done.floor, rect: { ...room.inner } });
  }

  // —— 材料托盘：两格并排，可再叠一层 ——
  const pallets = (level.pallets || []).map((p) => ({
    room: p.room,
    x: p.x,
    z: p.z,
    rect: { x0: p.x - 0.75, x1: p.x + 0.75, z0: p.z - 0.45, z1: p.z + 0.45 },
    slots: [
      { x: p.x - 0.36, z: p.z, level: 0 },
      { x: p.x + 0.36, z: p.z, level: 0 },
      { x: p.x - 0.36, z: p.z, level: 1 },
      { x: p.x + 0.36, z: p.z, level: 1 },
    ],
  }));

  // —— 碰撞体与可走区域 ——
  const ft = 0.25;
  const colliders = [
    ...walls.map((w) => ({ x0: w.x0, x1: w.x1, z0: w.z0, z1: w.z1 })),
    { x0: house.x1, x1: YARD.x1 + ft, z0: YARD.z0 - ft, z1: YARD.z0 },
    { x0: house.x1, x1: YARD.x1 + ft, z0: YARD.z1, z1: YARD.z1 + ft },
    { x0: YARD.x1, x1: YARD.x1 + ft, z0: YARD.z0 - ft, z1: YARD.z1 + ft },
    { ...TRUCK },
    { ...RACK },
    ...solids.map((r) => ({ ...r })),
  ];
  // 房屋比院子窄时，院子西边界在房屋南北两侧补上围栏
  const yardFence = [];
  if (house.z0 - t > YARD.z0) yardFence.push({ x0: house.x1, x1: house.x1 + t, z0: YARD.z0 - ft, z1: house.z0 - t });
  if (house.z1 + t < YARD.z1) yardFence.push({ x0: house.x1, x1: house.x1 + t, z0: house.z1 + t, z1: YARD.z1 + ft });
  colliders.push(...yardFence);
  // 房屋比院子窄时，院子西侧（房屋南北两侧之外）不可走
  const yardRect = { x0: house.x1 + t, x1: YARD.x1, z0: YARD.z0, z1: YARD.z1 };
  const extDoorRect = { x0: house.x1 - 0.01, x1: house.x1 + t + 0.01, z0: EXT_DOOR.z0, z1: EXT_DOOR.z1 };
  const inWall = (x, z) => walls.some((w) => x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1);
  const walkable = (x, z) => {
    if (rectContains(house, x, z) && !inWall(x, z)) return true;
    if (rectContains(extDoorRect, x, z)) return true;
    return rectContains(yardRect, x, z);
  };
  const noDrop = [...doors.map((d) => expandRect(d, 0.9)), ...pallets.map((p) => expandRect(p.rect, 0.25))];

  return { house, walls, doors, windows, rooms, roomAt, surfaces, decoFaces, floors, decoFloors, pallets, fixtures, props, colliders, yardFence, walkable, noDrop, yardRect };
}
