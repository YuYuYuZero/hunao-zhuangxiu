import { ROOM, DEFAULT_WORK_TIME, expandRect } from './constants.js';

// 家具与旧物的占地（用于碰撞、吸附与放置判定）
export const FURNITURE_KINDS = {
  cabinet: { w: 2.2, d: 0.55, h: 0.6, name: '矮柜' },
  tvcabinet: { w: 2.4, d: 0.55, h: 0.55, name: '矮柜' },
  sofa: { w: 2.4, d: 0.95, h: 0.9, name: '沙发' },
  bed: { w: 1.6, d: 2.1, h: 0.62, name: '单人床' },
  desk: { w: 1.6, d: 0.75, h: 0.78, name: '书桌' },
  shelf: { w: 2.0, d: 0.45, h: 1.7, name: '书架' },
};

export const TRASH_KINDS = {
  boxes: { name: '旧纸箱堆' },
  chair: { name: '破椅子' },
  roll: { name: '旧地毯卷' },
  rubble: { name: '碎砖废料' },
  bags: { name: '垃圾袋' },
  oldtv: { name: '旧电视' },
};

const HALF_PI = Math.PI / 2;

export const LEVELS = [
  {
    id: 'tutorial',
    tag: '教学',
    name: '第一次出工',
    commission: '新租客想先把床头那面墙刷亮，旧东西都不要了。',
    timeLimit: null, // 教学不设失败倒计时
    tutorial: true,
    spawn: { x: 3.6, z: 0.9 },
    rackStyles: ['paint_warm'],
    zones: [
      {
        id: 'A', name: '床头墙', kind: 'wall', wall: 'back', from: -4.0, to: 0.0, blocks: 4,
        material: 'paint_warm', slot: { x: 1.3, z: -3.2 },
        decor: [
          { kind: 'frames', x: -2.0, y: 1.75, wall: 'back' },
          { kind: 'plant', x: 0.55, z: -4.05 },
        ],
      },
    ],
    trash: [
      { id: 't1', zone: 'A', kind: 'boxes', x: -3.0, z: -3.65 },
      { id: 't2', zone: 'A', kind: 'chair', x: -1.0, z: -3.5, rot: 0.5 },
    ],
    furniture: [
      { id: 'f1', zone: 'A', kind: 'cabinet', start: { x: -4.2, z: 1.8, rot: 0.35 }, target: { x: -2.0, z: -4.19, rot: 0 } },
    ],
    statics: [],
  },
  {
    id: 'level1',
    tag: '正式1',
    name: '出租屋焕新',
    commission: '刚毕业的小林租下这间屋，想要一面暖白的卧室墙，和一面薄荷绿的书桌墙。',
    timeLimit: 180,
    spawn: { x: 3.6, z: 0.9 },
    rackStyles: ['paint_warm', 'paint_mint'],
    zones: [
      {
        id: 'A', name: '卧室墙', kind: 'wall', wall: 'back', from: -6.2, to: -2.6, blocks: 4,
        material: 'paint_warm', slot: { x: -1.5, z: -3.3 },
        decor: [
          { kind: 'frames', x: -4.4, y: 1.9, wall: 'back' },
          { kind: 'plant', x: -2.25, z: -4.1 },
          { kind: 'pillow', x: -4.4, z: -4.0 },
        ],
      },
      {
        id: 'B', name: '书桌墙', kind: 'wall', wall: 'left', from: -0.9, to: 2.7, blocks: 4,
        material: 'paint_mint', slot: { x: -4.2, z: 3.6 },
        decor: [
          { kind: 'wallshelf', z: 0.9, y: 1.85, wall: 'left' },
          { kind: 'desklamp', x: -6.65, z: 0.35, y: 0.78 },
          { kind: 'chair', x: -5.85, z: 0.9, rot: -HALF_PI },
        ],
      },
    ],
    trash: [
      { id: 't1', zone: 'A', kind: 'boxes', x: -5.3, z: -3.7 },
      { id: 't2', zone: 'A', kind: 'bags', x: -3.4, z: -3.4 },
      { id: 't3', zone: 'B', kind: 'chair', x: -6.1, z: -0.2, rot: 1.2 },
      { id: 't4', zone: 'B', kind: 'oldtv', x: -6.1, z: 1.9, rot: 0.9 },
    ],
    furniture: [
      { id: 'f1', zone: 'A', kind: 'bed', start: { x: 0.9, z: -2.9, rot: 0.15 }, target: { x: -4.4, z: -3.42, rot: 0 } },
      { id: 'f2', zone: 'B', kind: 'desk', start: { x: -1.4, z: 3.5, rot: 0.1 }, target: { x: -6.595, z: 0.9, rot: HALF_PI } },
    ],
    statics: [],
  },
  {
    id: 'level2',
    tag: '正式2',
    name: '孩子的书房',
    commission: '孩子要上小学了：窗边要能写作业，角落要能收玩具。',
    timeLimit: 165,
    spawn: { x: 3.6, z: 0.9 },
    rackStyles: ['paint_sky', 'paint_cream', 'tile_cork', 'tile_marble'],
    zones: [
      {
        id: 'A', name: '窗边书桌角', kind: 'wall', wall: 'back', from: -6.3, to: -2.7, blocks: 4,
        material: 'paint_sky', slot: { x: -1.75, z: -3.0 },
        decor: [
          { kind: 'frames', x: -4.5, y: 1.85, wall: 'back', kids: true },
          { kind: 'desklamp', x: -5.6, z: -4.2, y: 0.78 },
          { kind: 'books', x: -3.6, z: -4.15, y: 0.78 },
          { kind: 'chair', x: -4.5, z: -3.35, rot: Math.PI },
        ],
      },
      {
        id: 'B', name: '收纳角', kind: 'floor', rect: { x0: -7.0, x1: -3.0, z0: 0.7, z1: 4.5 }, cols: 3, rows: 2,
        material: 'tile_cork', slot: { x: -1.5, z: 3.4 },
        decor: [
          { kind: 'rug', x: -4.6, z: 2.6, round: true },
          { kind: 'toys', x: -4.2, z: 3.7 },
          { kind: 'plant', x: -6.6, z: 4.1 },
        ],
      },
    ],
    trash: [
      { id: 't1', zone: 'A', kind: 'boxes', x: -5.5, z: -3.6 },
      { id: 't2', zone: 'A', kind: 'bags', x: -3.5, z: -3.4 },
      { id: 't3', zone: 'B', kind: 'roll', x: -5.6, z: 2.0, rot: 0.3 },
      { id: 't4', zone: 'B', kind: 'rubble', x: -4.0, z: 3.5 },
    ],
    furniture: [
      { id: 'f1', zone: 'A', kind: 'desk', start: { x: 1.2, z: 3.6, rot: 0.1 }, target: { x: -4.5, z: -4.095, rot: 0 } },
      { id: 'f2', zone: 'B', kind: 'shelf', start: { x: 2.7, z: -3.75, rot: 0 }, target: { x: -6.745, z: 2.5, rot: HALF_PI } },
    ],
    statics: [{ kind: 'window', wall: 'back', x0: -1.3, x1: 0.5, y0: 1.0, y1: 2.2 }],
  },
  {
    id: 'level3',
    tag: '正式3',
    name: '老客厅翻新',
    commission: '爸妈想保留原来的沙发，把电视角和会客角收拾得亮堂些。',
    timeLimit: 150,
    spawn: { x: 3.6, z: 0.9 },
    rackStyles: ['paint_warm', 'paint_greyblue', 'tile_wood', 'tile_marble'],
    zones: [
      {
        id: 'A', name: '电视角', kind: 'wall', wall: 'back', from: -6.4, to: -2.4, blocks: 4,
        material: 'paint_warm', slot: { x: -1.4, z: -3.3 },
        decor: [
          { kind: 'tv', x: -4.4, z: -4.25, y: 0.55 },
          { kind: 'frames', x: -4.4, y: 2.05, wall: 'back' },
          { kind: 'plant', x: -6.55, z: -4.05 },
        ],
      },
      {
        id: 'B', name: '会客角', kind: 'floor', rect: { x0: -7.0, x1: -3.0, z0: 0.6, z1: 4.5 }, cols: 3, rows: 2,
        material: 'tile_wood', slot: { x: -1.5, z: 2.0 },
        decor: [
          { kind: 'cushions', x: -5.0, z: 3.975, rot: Math.PI },
          { kind: 'floorlamp', x: -6.6, z: 4.1 },
          { kind: 'rug', x: -5.0, z: 2.3 },
        ],
      },
    ],
    trash: [
      { id: 't1', zone: 'A', kind: 'boxes', x: -5.6, z: -3.6 },
      { id: 't2', zone: 'A', kind: 'oldtv', x: -3.3, z: -3.6, rot: -0.3 },
      { id: 't3', zone: 'B', kind: 'rubble', x: -5.6, z: 1.6 },
      { id: 't4', zone: 'B', kind: 'roll', x: -4.0, z: 3.0, rot: 0.25 },
    ],
    furniture: [
      { id: 'f1', zone: 'A', kind: 'tvcabinet', start: { x: 1.8, z: -3.6, rot: 0 }, target: { x: -4.4, z: -4.19, rot: 0 } },
      { id: 'f2', zone: 'B', kind: 'sofa', start: { x: 1.3, z: 3.55, rot: Math.PI }, target: { x: -5.0, z: 3.975, rot: Math.PI }, covered: true },
    ],
    statics: [],
  },
];

export function levelById(id) {
  return LEVELS.find((l) => l.id === id);
}

export function nextLevelId(id) {
  const i = LEVELS.findIndex((l) => l.id === id);
  return i >= 0 && i < LEVELS.length - 1 ? LEVELS[i + 1].id : null;
}

// —— 区域几何 ——
// buildArea：施工区本身（不可临时放物）
// workArea：角色可在其中长按施工的范围（区域边缘）
// anchor：高亮与提示锚点
export function zoneGeometry(zone) {
  const depthBuild = 1.6;
  const depthWork = 2.2;
  if (zone.kind === 'wall' && zone.wall === 'back') {
    const z0 = ROOM.z0;
    return {
      buildArea: { x0: zone.from, x1: zone.to, z0, z1: z0 + depthBuild },
      workArea: { x0: zone.from - 0.3, x1: zone.to + 0.3, z0, z1: z0 + depthWork },
      anchor: { x: (zone.from + zone.to) / 2, z: z0 + 1.3 },
      faceAngle: Math.PI, // 面朝 -z
      blockWidth: (zone.to - zone.from) / zone.blocks,
    };
  }
  if (zone.kind === 'wall' && zone.wall === 'left') {
    const x0 = ROOM.x0;
    return {
      buildArea: { x0, x1: x0 + depthBuild, z0: zone.from, z1: zone.to },
      workArea: { x0, x1: x0 + depthWork, z0: zone.from - 0.3, z1: zone.to + 0.3 },
      anchor: { x: x0 + 1.3, z: (zone.from + zone.to) / 2 },
      faceAngle: -Math.PI / 2, // 面朝 -x
      blockWidth: (zone.to - zone.from) / zone.blocks,
    };
  }
  // 地面区
  const r = zone.rect;
  return {
    buildArea: { ...r },
    workArea: expandRect(r, 0.9),
    anchor: { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 },
    faceAngle: null,
    blockCount: zone.cols * zone.rows,
  };
}

export function zoneBlockCount(zone) {
  return zone.kind === 'floor' ? zone.cols * zone.rows : zone.blocks;
}

export function zoneWorkTime(zone) {
  return zone.workTime ?? DEFAULT_WORK_TIME;
}

// 家具占地矩形（target 朝向为 90° 的整数倍）
export function furnitureFootprint(kind, x, z, rot) {
  const k = FURNITURE_KINDS[kind];
  const quarter = Math.round(rot / (Math.PI / 2));
  const swap = Math.abs(quarter) % 2 === 1;
  const hw = (swap ? k.d : k.w) / 2;
  const hd = (swap ? k.w : k.d) / 2;
  return { x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd };
}
