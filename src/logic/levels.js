// 关卡数据：一套住宅里有多个房间，本关只装修其中一部分（任务房间）；其他房间可能已装修好，也可能还是旧的。
// 装修一个房间 = 房间内朝向镜头的两面墙（后墙与侧墙）整面刷完 + 配置的地面铺完 + 旧物清走 + 家具归位。
// 墙面按长度自动分块（约 1.25 米一块，门洞、窗户、靠墙设施处留空）。
const HALF_PI = Math.PI / 2;
const PI = Math.PI;

// 家具（可搬）占地：w 沿本地 x，d 沿本地 z（正面朝 +z）
export const FURNITURE_KINDS = {
  cabinet: { w: 2.0, d: 0.55, h: 0.6, name: '矮柜' },
  tvcabinet: { w: 2.2, d: 0.55, h: 0.55, name: '电视柜' },
  sofa: { w: 2.3, d: 0.95, h: 0.9, name: '沙发' },
  bed: { w: 1.6, d: 2.1, h: 0.62, name: '床' },
  desk: { w: 1.6, d: 0.75, h: 0.78, name: '书桌' },
  shelf: { w: 1.8, d: 0.45, h: 1.7, name: '书架' },
  table: { w: 1.4, d: 0.9, h: 0.75, name: '餐桌' },
};

// 固定设施（不可搬，表达房间用途）。w 可在关卡里覆盖
export const FIXTURE_KINDS = {
  wardrobe: { w: 1.4, d: 0.6, h: 2.0 },
  counter: { w: 3.6, d: 0.62, h: 0.9 },
  fridge: { w: 0.8, d: 0.7, h: 1.9 },
  shoecab: { w: 1.0, d: 0.4, h: 0.9 },
  armchair: { w: 0.9, d: 0.85, h: 0.85 },
  toybox: { w: 0.9, d: 0.55, h: 0.5 },
  oldcabinet: { w: 1.2, d: 0.5, h: 1.1 },
  // 已装修房间里的陈设（不可搬，不计任务）
  bedset: { w: 1.6, d: 2.1, h: 0.62 },
  sofaset: { w: 2.3, d: 0.95, h: 0.9 },
  dining: { w: 1.4, d: 0.9, h: 0.75 },
  bookshelf: { w: 1.8, d: 0.45, h: 1.7 },
};

export const TRASH_KINDS = {
  boxes: { name: '旧纸箱' },
  chair: { name: '破椅子' },
  roll: { name: '旧地毯' },
  rubble: { name: '碎砖' },
  bags: { name: '垃圾袋' },
  oldtv: { name: '旧电视' },
};

export const ROOM_KINDS = {
  bed: '卧室',
  living: '客厅',
  kids: '儿童房',
  study: '书房',
  kitchen: '厨房',
  entry: '玄关',
};

// 三居室模板：西侧大房间 A，东北 B，东南 C（入户）。A–C、B–C 有门，门开在墙的一端，保留整段墙面。
const HOUSE3 = { x0: -6, x1: 4, z0: -4, z1: 4 };
const WALLS3 = [
  { x: -1, z0: -4, z1: 4, doors: [[2.4, 3.8]] },
  { z: 0, x0: -1, x1: 4, doors: [[2.6, 3.8]] },
];
const R_A = { x0: -6, x1: -1, z0: -4, z1: 4 };
const R_B = { x0: -1, x1: 4, z0: -4, z1: 0 };
const R_C = { x0: -1, x1: 4, z0: 0, z1: 4 };

export const LEVELS = [
  {
    id: 'tutorial',
    tag: '教学',
    name: '第一次出工',
    commission: '新租客想把卧室刷亮，旧东西都不要了。',
    timeLimit: null,
    tutorial: true,
    daylight: ['day'],
    house: { x0: 0, x1: 4, z0: -0.5, z1: 4 },
    walls: [],
    windows: [],
    rooms: [{ id: 'bed', kind: 'bed', rect: { x0: 0, x1: 4, z0: -0.5, z1: 4 }, task: { paint: 'paint_warm' } }],
    pallets: [{ room: 'bed', x: 2.8, z: 0.9 }],
    trash: [
      { id: 't1', room: 'bed', kind: 'boxes', x: 1.1, z: 0.5 },
      { id: 't2', room: 'bed', kind: 'chair', x: 2.4, z: 1.7, rot: 0.5 },
    ],
    furniture: [{ id: 'f1', room: 'bed', kind: 'cabinet', start: { x: 1.4, z: 3.0, rot: 0 }, target: { x: 2.0, z: -0.185, rot: 0 } }],
    fixtures: [{ kind: 'wardrobe', x: 0.75, z: 3.68, rot: PI }],
    props: [],
    decor: { bed: [{ kind: 'frames', wall: 'N', x: 1.2, y: 1.75 }, { kind: 'jarshelf', wall: 'N', x: 3.0, y: 1.55 }, { kind: 'plant', x: 3.55, z: -0.1 }, { kind: 'rug', x: 2.0, z: 1.6, round: true }, { kind: 'basket', x: 0.5, z: 0.0 }] },
    rackStyles: ['paint_warm'],
  },
  {
    id: 'level1',
    tag: '第1关',
    name: '出租屋焕新',
    commission: '小林租下这套三居：卧室刷薄荷绿，客厅刷暖白；厨房上个月刚翻新过。',
    timeLimit: 210,
    daylight: ['day'],
    house: HOUSE3,
    walls: WALLS3,
    windows: [{ wall: 'W', at: -0.2, w: 1.4 }],
    rooms: [
      { id: 'bed', kind: 'bed', rect: R_A, task: { paint: 'paint_mint' } },
      { id: 'kitchen', kind: 'kitchen', rect: R_B, task: null, done: { paint: 'paint_cream', floor: 'tile_marble' } },
      { id: 'living', kind: 'living', rect: R_C, task: { paint: 'paint_warm' } },
    ],
    pallets: [
      { room: 'bed', x: -4.0, z: 3.3 },
      { room: 'living', x: 1.8, z: 1.45 },
    ],
    trash: [
      { id: 't1', room: 'bed', kind: 'boxes', x: -4.8, z: -2.8 },
      { id: 't2', room: 'bed', kind: 'chair', x: -2.2, z: 0.6, rot: 1.2 },
      { id: 't3', room: 'living', kind: 'bags', x: 0.2, z: 1.0 },
      { id: 't4', room: 'living', kind: 'oldtv', x: 3.2, z: 1.0, rot: 0.6 },
    ],
    furniture: [
      { id: 'f1', room: 'bed', kind: 'bed', start: { x: -3.4, z: 1.6, rot: HALF_PI }, target: { x: -3.6, z: -2.91, rot: 0 } },
      { id: 'f2', room: 'living', kind: 'sofa', start: { x: 1.2, z: 2.7, rot: 0 }, target: { x: 1.2, z: 3.475, rot: PI }, covered: true },
    ],
    fixtures: [
      { kind: 'wardrobe', x: -1.42, z: 1.0, rot: -HALF_PI },
      { kind: 'counter', w: 2.4, x: 2.6, z: -3.67, rot: 0 },
      { kind: 'fridge', x: -0.51, z: -3.4, rot: HALF_PI },
    ],
    props: [
      { kind: 'rug', x: 1.5, z: -1.7, tone: 'warm' },
      { kind: 'dining', x: 1.5, z: -1.7, rot: 0 },
      { kind: 'plant', x: 3.5, z: -0.5 },
      { kind: 'jarshelf', wall: 'N', x: 0.6, y: 1.55 },
      { kind: 'stool', x: 3.4, z: -1.6 },
      { kind: 'hangplant', x: -0.4, z: -2.4, y: 2.0 },
    ],
    decor: {
      bed: [{ kind: 'corkboard', wall: 'N', x: -5.2, y: 1.6 }, { kind: 'frames', wall: 'N', x: -3.0, y: 1.85 }, { kind: 'plant', x: -1.6, z: -3.5 }, { kind: 'rug', x: -3.6, z: -0.8, round: true }, { kind: 'basket', x: -5.5, z: -0.9 }, { kind: 'plush', x: -3.6, z: -3.2, y: 0.5 }],
      living: [{ kind: 'frames', wall: 'N', x: 0.9, y: 1.75 }, { kind: 'rug', x: 1.2, z: 2.0 }, { kind: 'coffeetable', x: 1.2, z: 2.05, solid: true }, { kind: 'floorlamp', x: -0.4, z: 3.5 }, { kind: 'plant', x: 3.5, z: 0.6 }, { kind: 'plush', x: 0.8, z: 3.5, y: 0.45 }],
    },
    rackStyles: ['paint_warm', 'paint_mint'],
  },
  {
    id: 'level2',
    tag: '第2关',
    name: '孩子的书房',
    commission: '清晨开工：儿童房刷天空蓝、铺软木地，书房刷奶油黄。玄关先不动。',
    timeLimit: 350,
    daylight: ['dawn', 'day'],
    house: HOUSE3,
    walls: WALLS3,
    windows: [{ wall: 'W', at: -0.2, w: 1.4 }],
    rooms: [
      { id: 'kids', kind: 'kids', rect: R_A, task: { paint: 'paint_sky', floor: { tile: 'tile_cork', rect: { x0: -6, x1: -1.12, z0: -4, z1: 2.4 }, cols: 3, rows: 4 } } },
      { id: 'study', kind: 'study', rect: R_B, task: { paint: 'paint_cream' } },
      { id: 'entry', kind: 'entry', rect: R_C, task: null },
    ],
    pallets: [
      { room: 'kids', x: -3.6, z: 3.3 },
      { room: 'study', x: 1.0, z: -1.2 },
    ],
    trash: [
      { id: 't1', room: 'kids', kind: 'roll', x: -4.4, z: -0.6, rot: 0.3 },
      { id: 't2', room: 'kids', kind: 'rubble', x: -2.5, z: 1.2 },
      { id: 't3', room: 'study', kind: 'boxes', x: 0.6, z: -2.9 },
      { id: 't4', room: 'study', kind: 'bags', x: 3.0, z: -3.0 },
    ],
    furniture: [
      { id: 'f1', room: 'kids', kind: 'desk', start: { x: 1.6, z: 1.4, rot: 0 }, target: { x: -3.6, z: -3.585, rot: 0 } },
      { id: 'f2', room: 'study', kind: 'shelf', start: { x: 2.8, z: -1.9, rot: 0 }, target: { x: 1.5, z: -3.735, rot: 0 } },
    ],
    fixtures: [
      { kind: 'toybox', x: -5.4, z: 3.5, rot: 0 },
      { kind: 'oldcabinet', x: 1.4, z: 3.7, rot: PI },
      { kind: 'shoecab', x: 3.78, z: 0.8, rot: -HALF_PI },
    ],
    props: [],
    decor: {
      kids: [{ kind: 'frames', wall: 'N', x: -3.6, y: 1.85, kids: true }, { kind: 'desklamp', x: -4.1, z: -3.75, y: 0.78 }, { kind: 'rug', x: -3.6, z: -0.6, round: true }, { kind: 'toys', x: -2.6, z: 0.9 }, { kind: 'plush', x: -5.4, z: 3.5, y: 0.5 }, { kind: 'basket', x: -1.6, z: -3.5 }],
      study: [{ kind: 'plant', x: 3.4, z: -3.5 }, { kind: 'armchairD', x: 3.0, z: -1.2, rot: -2.3 }, { kind: 'floorlamp', x: 3.6, z: -2.2 }, { kind: 'jarshelf', wall: 'N', x: 3.3, y: 1.6 }, { kind: 'rug', x: 2.4, z: -1.4, round: true, tone: 'warm' }],
    },
    rackStyles: ['paint_sky', 'paint_cream', 'tile_cork', 'tile_marble'],
  },
  {
    id: 'level3',
    tag: '第3关',
    name: '老客厅翻新',
    commission: '傍晚开工：厨房刷灰蓝；客厅刷暖白、铺木地板，保留原来的沙发。卧室已经装好。',
    timeLimit: 200,
    daylight: ['dusk', 'night'],
    house: HOUSE3,
    walls: WALLS3,
    windows: [{ wall: 'W', at: -0.2, w: 1.4 }],
    rooms: [
      { id: 'bedroom', kind: 'bed', rect: R_A, task: null, done: { paint: 'paint_sky', floor: 'tile_wood' } },
      { id: 'kitchen', kind: 'kitchen', rect: R_B, task: { paint: 'paint_greyblue' } },
      { id: 'living', kind: 'living', rect: R_C, task: { paint: 'paint_warm', floor: { tile: 'tile_wood', rect: { x0: -0.88, x1: 4, z0: 0.12, z1: 2.9 }, cols: 3, rows: 2 } } },
    ],
    pallets: [
      { room: 'kitchen', x: 3.0, z: -1.6 },
      { room: 'living', x: 1.4, z: 3.45 },
    ],
    trash: [
      { id: 't1', room: 'kitchen', kind: 'bags', x: 0.6, z: -2.6 },
      { id: 't2', room: 'kitchen', kind: 'boxes', x: 1.8, z: -1.0 },
      { id: 't3', room: 'living', kind: 'rubble', x: 0.0, z: 1.0 },
      { id: 't4', room: 'living', kind: 'roll', x: 3.0, z: 0.9, rot: 0.3 },
    ],
    furniture: [
      { id: 'f1', room: 'living', kind: 'tvcabinet', start: { x: 6.0, z: 3.3, rot: 0 }, target: { x: 1.0, z: 0.425, rot: 0 } },
      { id: 'f2', room: 'living', kind: 'sofa', start: { x: 1.6, z: 1.6, rot: 0 }, target: { x: 1.0, z: 2.4, rot: PI }, covered: true },
      { id: 'f3', room: 'kitchen', kind: 'table', start: { x: 0.6, z: -0.9, rot: 0 }, target: { x: 1.4, z: -2.6, rot: 0 } },
    ],
    fixtures: [
      { kind: 'counter', w: 2.0, x: 2.8, z: -3.67, rot: 0 },
      { kind: 'fridge', x: -0.51, z: -0.55, rot: HALF_PI },
    ],
    props: [
      { kind: 'bedset', x: -3.6, z: -2.91, rot: 0 },
      { kind: 'bookshelf', x: -5.75, z: 2.4, rot: HALF_PI },
      { kind: 'rug', x: -3.6, z: 0.2, round: true },
      { kind: 'floorlamp', x: -1.6, z: -3.5 },
      { kind: 'plant', x: -5.5, z: -3.5 },
      { kind: 'frames', wall: 'N', x: -2.4, y: 1.9 },
      { kind: 'corkboard', wall: 'N', x: -5.0, y: 1.65 },
      { kind: 'cat', x: -5.86, z: -0.3, y: 0.84 },
      { kind: 'plush', x: -3.6, z: -3.3, y: 0.5 },
      { kind: 'basket', x: -2.0, z: 1.2 },
    ],
    decor: {
      kitchen: [{ kind: 'plant', x: -0.5, z: -3.5 }, { kind: 'jarshelf', wall: 'N', x: 0.45, y: 1.55 }, { kind: 'stool', x: 3.4, z: -0.9 }, { kind: 'rug', x: 1.4, z: -2.6, tone: 'warm' }],
      living: [{ kind: 'tv', x: 1.0, z: 0.35, y: 0.55 }, { kind: 'cushions', x: 1.0, z: 2.4, rot: PI }, { kind: 'rug', x: 1.0, z: 1.3 }, { kind: 'coffeetable', x: 1.0, z: 1.25, solid: true }, { kind: 'floorlamp', x: 3.4, z: 3.3 }, { kind: 'plant', x: -0.4, z: 3.5 }, { kind: 'plush', x: 0.6, z: 2.45, y: 0.45 }],
    },
    rackStyles: ['paint_warm', 'paint_greyblue', 'tile_wood', 'tile_marble'],
  },
];

export function levelById(id) {
  return LEVELS.find((l) => l.id === id);
}

export function nextLevelId(id) {
  const i = LEVELS.findIndex((l) => l.id === id);
  return i >= 0 && i < LEVELS.length - 1 ? LEVELS[i + 1].id : null;
}

// 占地矩形（朝向为 90° 的整数倍）
export function footprint(kindDef, x, z, rot) {
  const quarter = Math.round(rot / HALF_PI);
  const swap = Math.abs(quarter) % 2 === 1;
  const hw = (swap ? kindDef.d : kindDef.w) / 2;
  const hd = (swap ? kindDef.w : kindDef.d) / 2;
  return { x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd };
}

export function furnitureFootprint(kind, x, z, rot) {
  return footprint(FURNITURE_KINDS[kind], x, z, rot);
}
