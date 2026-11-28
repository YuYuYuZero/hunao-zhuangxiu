// 关卡数据：连续住宅平面（房间以结构、地面、固定设施与家具辨识），施工目标按房间组织。
// 可刷墙面只用朝向镜头的北墙，保证默认视角能看清每一块的颜色变化。
const HALF_PI = Math.PI / 2;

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

// 固定设施（不可搬，用来表达房间用途）
export const FIXTURE_KINDS = {
  wardrobe: { w: 1.4, d: 0.6, h: 2.0 },
  counter: { w: 3.6, d: 0.62, h: 0.9 },
  fridge: { w: 0.8, d: 0.7, h: 1.9 },
  shoecab: { w: 1.0, d: 0.4, h: 0.9 },
  armchair: { w: 0.9, d: 0.85, h: 0.85 },
  toybox: { w: 0.9, d: 0.55, h: 0.5 },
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
};

export const LEVELS = [
  {
    id: 'tutorial',
    tag: '教学',
    name: '第一次出工',
    commission: '新租客想把卧室那面墙刷亮，旧东西都不要了。',
    timeLimit: null,
    tutorial: true,
    houseX0: -2,
    dividers: [],
    rooms: [{ id: 'bed', kind: 'bed' }],
    surfaces: [{ room: 'bed', from: -1.5, to: 2.5, blocks: 4, paint: 'paint_warm' }],
    floors: [],
    pallets: [{ room: 'bed', x: 3.0, z: -2.6 }],
    trash: [
      { id: 't1', room: 'bed', kind: 'boxes', x: -0.8, z: -3.0 },
      { id: 't2', room: 'bed', kind: 'chair', x: 1.6, z: -2.9, rot: 0.5 },
    ],
    furniture: [{ id: 'f1', room: 'bed', kind: 'cabinet', start: { x: 0.0, z: 2.6, rot: 0 }, target: { x: 0.5, z: -3.685, rot: 0 } }],
    fixtures: [{ kind: 'wardrobe', x: -1.68, z: 2.4, rot: HALF_PI }],
    windows: [{ wall: 'W', at: -0.6, w: 1.4 }],
    decor: { bed: [{ kind: 'frames', x: 0.5, y: 1.8, wall: true }, { kind: 'plant', x: 2.15, z: -3.65 }] },
    rackStyles: ['paint_warm'],
  },
  {
    id: 'level1',
    tag: '第1关',
    name: '出租屋焕新',
    commission: '小林租下这套小两居：卧室要薄荷绿，客厅要暖白。',
    timeLimit: 170,
    houseX0: -6,
    dividers: [{ x: -1, door: { z0: 0.4, z1: 2.2 } }],
    rooms: [
      { id: 'bed', kind: 'bed' },
      { id: 'living', kind: 'living' },
    ],
    surfaces: [
      { room: 'bed', from: -5.6, to: -1.6, blocks: 4, paint: 'paint_mint' },
      { room: 'living', from: -0.5, to: 3.5, blocks: 4, paint: 'paint_warm' },
    ],
    floors: [],
    pallets: [
      { room: 'bed', x: -2.3, z: 3.3 },
      { room: 'living', x: 2.9, z: -1.6 },
    ],
    trash: [
      { id: 't1', room: 'bed', kind: 'boxes', x: -5.0, z: -3.1 },
      { id: 't2', room: 'bed', kind: 'chair', x: -2.3, z: -2.9, rot: 1.2 },
      { id: 't3', room: 'living', kind: 'bags', x: 0.5, z: -3.0 },
      { id: 't4', room: 'living', kind: 'oldtv', x: 2.7, z: -3.0, rot: 0.6 },
    ],
    furniture: [
      { id: 'f1', room: 'bed', kind: 'bed', start: { x: -3.7, z: 1.2, rot: HALF_PI }, target: { x: -3.6, z: -2.91, rot: 0 } },
      { id: 'f2', room: 'living', kind: 'sofa', start: { x: 1.2, z: 1.0, rot: 0 }, target: { x: 1.5, z: 3.475, rot: Math.PI }, covered: true },
    ],
    fixtures: [
      { kind: 'wardrobe', x: -5.68, z: 2.5, rot: HALF_PI },
      { kind: 'shoecab', x: 3.78, z: 3.2, rot: -HALF_PI },
    ],
    windows: [{ wall: 'W', at: -0.6, w: 1.5 }],
    decor: {
      bed: [{ kind: 'frames', x: -3.6, y: 1.85, wall: true }, { kind: 'pillow', x: -3.6, z: -3.65 }, { kind: 'plant', x: -1.65, z: -3.6 }],
      living: [{ kind: 'frames', x: 1.5, y: 1.85, wall: true }, { kind: 'rug', x: 1.5, z: 1.9 }, { kind: 'floorlamp', x: 0.0, z: 3.6 }],
    },
    rackStyles: ['paint_warm', 'paint_mint'],
  },
  {
    id: 'level2',
    tag: '第2关',
    name: '孩子的书房',
    commission: '孩子要上小学了：儿童房铺软木地、刷天空蓝，书房刷奶油黄。',
    timeLimit: 290,
    houseX0: -6,
    dividers: [{ x: -1, door: { z0: 0.4, z1: 2.2 } }],
    rooms: [
      { id: 'kids', kind: 'kids' },
      { id: 'study', kind: 'study' },
    ],
    surfaces: [
      { room: 'kids', from: -5.6, to: -1.6, blocks: 4, paint: 'paint_sky' },
      { room: 'study', from: -0.5, to: 3.5, blocks: 4, paint: 'paint_cream' },
    ],
    floors: [{ room: 'kids', tile: 'tile_cork', rect: { x0: -6, x1: -1.12, z0: -4, z1: 2.6 }, cols: 3, rows: 4 }],
    pallets: [
      { room: 'kids', x: -2.3, z: 3.35 },
      { room: 'study', x: 2.9, z: -1.6 },
    ],
    trash: [
      { id: 't1', room: 'kids', kind: 'roll', x: -4.4, z: -0.6, rot: 0.3 },
      { id: 't2', room: 'kids', kind: 'rubble', x: -2.5, z: 1.4 },
      { id: 't3', room: 'study', kind: 'boxes', x: 0.3, z: -3.0 },
      { id: 't4', room: 'study', kind: 'bags', x: 2.9, z: 3.1 },
    ],
    furniture: [
      { id: 'f1', room: 'kids', kind: 'desk', start: { x: 1.7, z: 2.9, rot: 0 }, target: { x: -3.6, z: -3.585, rot: 0 } },
      { id: 'f2', room: 'study', kind: 'shelf', start: { x: 1.2, z: 0.2, rot: 0 }, target: { x: 1.5, z: -3.735, rot: 0 } },
    ],
    fixtures: [
      { kind: 'toybox', x: -5.4, z: 3.4, rot: 0 },
      { kind: 'armchair', x: 0.0, z: 3.3, rot: Math.PI },
    ],
    windows: [{ wall: 'W', at: -0.6, w: 1.5 }],
    decor: {
      kids: [{ kind: 'frames', x: -3.6, y: 1.85, wall: true, kids: true }, { kind: 'desklamp', x: -4.1, z: -3.75, y: 0.78 }, { kind: 'rug', x: -3.6, z: -0.6, round: true }, { kind: 'toys', x: -2.6, z: 0.9 }],
      study: [{ kind: 'plant', x: 3.35, z: -3.6 }, { kind: 'books', x: 0.2, z: -3.7, y: 0 }],
    },
    rackStyles: ['paint_sky', 'paint_cream', 'tile_cork', 'tile_marble'],
  },
  {
    id: 'level3',
    tag: '第3关',
    name: '老客厅翻新',
    commission: '爸妈想保留原来的沙发：客厅刷暖白、铺木地板，厨房墙面刷灰蓝。',
    timeLimit: 290,
    houseX0: -6,
    dividers: [{ x: -1, door: { z0: 0.4, z1: 2.2 } }],
    rooms: [
      { id: 'kitchen', kind: 'kitchen' },
      { id: 'living', kind: 'living' },
    ],
    surfaces: [
      { room: 'kitchen', from: -5.3, to: -1.5, blocks: 4, paint: 'paint_greyblue' },
      { room: 'living', from: -0.5, to: 3.5, blocks: 4, paint: 'paint_warm' },
    ],
    floors: [{ room: 'living', tile: 'tile_wood', rect: { x0: -0.88, x1: 4, z0: -4, z1: 2.6 }, cols: 3, rows: 4 }],
    pallets: [
      { room: 'kitchen', x: -2.3, z: 3.3 },
      { room: 'living', x: 3.0, z: 3.3 },
    ],
    trash: [
      { id: 't1', room: 'kitchen', kind: 'bags', x: -3.4, z: -2.6 },
      { id: 't2', room: 'kitchen', kind: 'boxes', x: -4.0, z: 2.4 },
      { id: 't3', room: 'living', kind: 'rubble', x: 0.5, z: -1.4 },
      { id: 't4', room: 'living', kind: 'roll', x: 2.3, z: 0.5, rot: 0.3 },
    ],
    furniture: [
      { id: 'f1', room: 'living', kind: 'tvcabinet', start: { x: 5.9, z: 3.2, rot: 0 }, target: { x: 1.5, z: -3.685, rot: 0 } },
      { id: 'f2', room: 'living', kind: 'sofa', start: { x: 0.9, z: 3.35, rot: 0 }, target: { x: 1.5, z: 2.125, rot: Math.PI }, covered: true },
      { id: 'f3', room: 'kitchen', kind: 'table', start: { x: -3.0, z: -0.9, rot: 0 }, target: { x: -3.5, z: 0.6, rot: 0 } },
    ],
    fixtures: [
      { kind: 'counter', x: -5.67, z: -1.6, rot: HALF_PI },
      { kind: 'fridge', x: -5.63, z: 1.2, rot: HALF_PI },
    ],
    windows: [],
    decor: {
      kitchen: [{ kind: 'plant', x: -1.7, z: -3.6 }, { kind: 'frames', x: -3.4, y: 1.9, wall: true }],
      living: [{ kind: 'tv', x: 1.5, z: -3.75, y: 0.55 }, { kind: 'frames', x: 1.5, y: 2.05, wall: true }, { kind: 'cushions', x: 1.5, z: 2.125, rot: Math.PI }, { kind: 'floorlamp', x: 3.5, z: 2.1 }],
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
