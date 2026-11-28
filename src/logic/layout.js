// 由关卡配置推导平面几何：墙体、门洞、房间、可刷墙块、地面格、材料托盘、碰撞体与可走区域。纯逻辑。
import {
  WALL, HOUSE_Z0, HOUSE_Z1, HOUSE_X1, EXT_DOOR, YARD, TRUCK, RACK, rectContains, expandRect,
} from './constants.js';
import { FIXTURE_KINDS, ROOM_KINDS, footprint } from './levels.js';

export function buildLayout(level) {
  const t = WALL.t;
  const house = { x0: level.houseX0, x1: HOUSE_X1, z0: HOUSE_Z0, z1: HOUSE_Z1 };

  // —— 墙体（盒子）——
  const walls = [];
  const addWall = (side, r, extra = {}) => walls.push({ id: `${side}${walls.length}`, side, ...r, ...extra });
  addWall('N', { x0: house.x0 - t, x1: house.x1 + t, z0: house.z0 - t, z1: house.z0 }, { exterior: true });
  addWall('S', { x0: house.x0 - t, x1: house.x1 + t, z0: house.z1, z1: house.z1 + t }, { exterior: true });
  addWall('W', { x0: house.x0 - t, x1: house.x0, z0: house.z0 - t, z1: house.z1 + t }, { exterior: true });
  addWall('E', { x0: house.x1, x1: house.x1 + t, z0: house.z0 - t, z1: EXT_DOOR.z0 }, { exterior: true });
  addWall('E', { x0: house.x1, x1: house.x1 + t, z0: EXT_DOOR.z1, z1: house.z1 + t }, { exterior: true });
  const doors = [{ kind: 'ext', x0: house.x1 - 0.2, x1: house.x1 + t + 0.2, z0: EXT_DOOR.z0, z1: EXT_DOOR.z1 }];
  for (const d of level.dividers) {
    addWall('I', { x0: d.x - t / 2, x1: d.x + t / 2, z0: house.z0, z1: d.door.z0 });
    addWall('I', { x0: d.x - t / 2, x1: d.x + t / 2, z0: d.door.z1, z1: house.z1 });
    doors.push({ kind: 'int', x0: d.x - t / 2 - 0.2, x1: d.x + t / 2 + 0.2, z0: d.door.z0, z1: d.door.z1 });
  }

  // —— 房间（按隔墙从西到东切分）——
  const cuts = [house.x0, ...level.dividers.map((d) => d.x).sort((a, b) => a - b), house.x1];
  const rooms = level.rooms.map((cfg, i) => {
    const rect = { x0: cuts[i], x1: cuts[i + 1], z0: house.z0, z1: house.z1 };
    const inner = {
      x0: i === 0 ? rect.x0 : rect.x0 + t / 2,
      x1: i === level.rooms.length - 1 ? rect.x1 : rect.x1 - t / 2,
      z0: rect.z0,
      z1: rect.z1,
    };
    return { id: cfg.id, kind: cfg.kind, name: ROOM_KINDS[cfg.kind], rect, inner };
  });
  const roomAt = (x, z) => rooms.find((r) => rectContains(r.inner, x, z)) || null;

  // —— 可刷墙块（北墙内侧，朝 +z）——
  const surfaces = level.surfaces.map((s, si) => {
    const w = (s.to - s.from) / s.blocks;
    return {
      id: 's' + si,
      room: s.room,
      paint: s.paint,
      z: house.z0,
      x0: s.from,
      x1: s.to,
      blockW: w,
      blocks: Array.from({ length: s.blocks }, (_, i) => ({ i, x0: s.from + i * w, x1: s.from + (i + 1) * w, cx: s.from + (i + 0.5) * w })),
    };
  });

  // —— 地面格 ——
  const floors = level.floors.map((f, fi) => {
    const cw = (f.rect.x1 - f.rect.x0) / f.cols;
    const ch = (f.rect.z1 - f.rect.z0) / f.rows;
    const cells = [];
    for (let r = 0; r < f.rows; r++) {
      for (let c = 0; c < f.cols; c++) {
        const x0 = f.rect.x0 + c * cw;
        const z0 = f.rect.z0 + r * ch;
        cells.push({ i: cells.length, c, r, x0, x1: x0 + cw, z0, z1: z0 + ch, cx: x0 + cw / 2, cz: z0 + ch / 2 });
      }
    }
    return { id: 'fl' + fi, room: f.room, tile: f.tile, rect: { ...f.rect }, cols: f.cols, rows: f.rows, cw, ch, cells };
  });

  // —— 材料托盘：两格并排，可再叠一层 ——
  const pallets = level.pallets.map((p) => ({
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

  // —— 固定设施 ——
  const fixtures = (level.fixtures || []).map((f) => ({ ...f, rect: footprint(FIXTURE_KINDS[f.kind], f.x, f.z, f.rot) }));

  // —— 碰撞体 ——
  const ft = 0.25;
  const colliders = [
    ...walls.map((w) => ({ x0: w.x0, x1: w.x1, z0: w.z0, z1: w.z1 })),
    { x0: house.x1, x1: YARD.x1 + ft, z0: YARD.z0 - ft, z1: YARD.z0 },
    { x0: house.x1, x1: YARD.x1 + ft, z0: YARD.z1, z1: YARD.z1 + ft },
    { x0: YARD.x1, x1: YARD.x1 + ft, z0: YARD.z0 - ft, z1: YARD.z1 + ft },
    { ...TRUCK },
    { ...RACK },
    ...fixtures.map((f) => ({ ...f.rect })),
  ];

  // 角色中心能站的地方：屋内（不在墙体里）、外门洞、围栏内的院子
  const yardRect = { x0: house.x1 + t, x1: YARD.x1, z0: YARD.z0, z1: YARD.z1 };
  const extDoorRect = { x0: house.x1 - 0.01, x1: house.x1 + t + 0.01, z0: EXT_DOOR.z0, z1: EXT_DOOR.z1 };
  const inWall = (x, z) => walls.some((w) => x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1);
  const walkable = (x, z) => {
    if (rectContains(house, x, z) && !inWall(x, z)) return true;
    if (rectContains(extDoorRect, x, z)) return true;
    return rectContains(yardRect, x, z);
  };

  // 不允许临时放物的区域：门洞、投放区、领料区、车与架、托盘
  const noDrop = [
    ...doors.map((d) => expandRect(d, 0.9)),
    ...pallets.map((p) => expandRect(p.rect, 0.25)),
  ];

  return { house, walls, doors, rooms, roomAt, surfaces, floors, pallets, fixtures, colliders, walkable, noDrop, yardRect };
}
