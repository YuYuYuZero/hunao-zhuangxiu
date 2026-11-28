// 材料：类型 + 样式。包装用「文字 + 图标 + 纹样」区分，不只靠颜色。
// 交付判定读取 styleId，不比较颜色。

export const MATERIAL_TYPES = {
  paint: { id: 'paint', name: '墙漆', unit: '桶', verb: '刷墙' },
  tile: { id: 'tile', name: '地砖', unit: '箱', verb: '铺地' },
};

export const MATERIAL_STYLES = {
  paint_warm: {
    id: 'paint_warm', type: 'paint', name: '暖白墙漆',
    color: '#f3e9d6', pkg: '#fffaf0', ink: '#8a5a1c', icon: 'sun', pattern: 'stripes',
    desc: '太阳图标 · 横条纹',
  },
  paint_greyblue: {
    id: 'paint_greyblue', type: 'paint', name: '灰蓝墙漆',
    color: '#8fa3b8', pkg: '#dfe7f0', ink: '#2f4a66', icon: 'wave', pattern: 'zigzag',
    desc: '波浪图标 · 折线纹',
  },
  paint_mint: {
    id: 'paint_mint', type: 'paint', name: '薄荷绿墙漆',
    color: '#bfe5cf', pkg: '#eefaf2', ink: '#24704a', icon: 'leaf', pattern: 'dots',
    desc: '叶子图标 · 圆点纹',
  },
  paint_sky: {
    id: 'paint_sky', type: 'paint', name: '天空蓝墙漆',
    color: '#bcdcf4', pkg: '#eef6fd', ink: '#2a5d8f', icon: 'cloud', pattern: 'waves',
    desc: '云朵图标 · 波纹',
  },
  paint_cream: {
    id: 'paint_cream', type: 'paint', name: '奶油黄墙漆',
    color: '#f7e2a3', pkg: '#fff8e2', ink: '#8c6a10', icon: 'star', pattern: 'checker',
    desc: '星星图标 · 方格纹',
  },
  tile_wood: {
    id: 'tile_wood', type: 'tile', name: '木纹地砖',
    color: '#c58f58', pkg: '#f1dcc0', ink: '#6b3f17', icon: 'wood', pattern: 'wood',
    desc: '年轮图标 · 木纹',
  },
  tile_marble: {
    id: 'tile_marble', type: 'tile', name: '灰石纹地砖',
    color: '#cfcfca', pkg: '#ecece8', ink: '#4a4a48', icon: 'stone', pattern: 'marble',
    desc: '石块图标 · 石纹',
  },
  tile_cork: {
    id: 'tile_cork', type: 'tile', name: '拼色软木砖',
    color: '#d8b088', pkg: '#fbe9d6', ink: '#7a4a1e', icon: 'puzzle', pattern: 'puzzle',
    desc: '拼图图标 · 拼块纹',
  },
};

export function styleOf(id) {
  return MATERIAL_STYLES[id];
}

export function typeOf(styleId) {
  return MATERIAL_TYPES[MATERIAL_STYLES[styleId].type];
}
