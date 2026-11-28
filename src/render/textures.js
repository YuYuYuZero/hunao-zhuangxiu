// 程序化贴图：旧墙、旧地面、院子、材料包装（文字＋图标＋纹样）、新地砖等。
import * as THREE from 'three';
import { MATERIAL_STYLES, MATERIAL_TYPES } from '../logic/materials.js';

const cache = new Map();

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function toTexture(c, repeat = null) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

// 确定性伪随机
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// —— 图标（矢量绘制，避免依赖表情字体） ——
export function drawIcon(ctx, icon, cx, cy, r, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = r * 0.16;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  switch (icon) {
    case 'sun': {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62);
        ctx.lineTo(Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92);
        ctx.stroke();
      }
      break;
    }
    case 'wave': {
      for (let k = -1; k <= 1; k++) {
        ctx.beginPath();
        for (let i = 0; i <= 20; i++) {
          const x = -r + (i / 20) * 2 * r;
          const y = k * r * 0.5 + Math.sin((i / 20) * Math.PI * 2) * r * 0.18;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      break;
    }
    case 'leaf': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.7, r * 0.7);
      ctx.quadraticCurveTo(-r * 0.8, -r * 0.6, r * 0.75, -r * 0.75);
      ctx.quadraticCurveTo(r * 0.6, r * 0.8, -r * 0.7, r * 0.7);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = r * 0.09;
      ctx.beginPath();
      ctx.moveTo(-r * 0.6, r * 0.6);
      ctx.lineTo(r * 0.5, -r * 0.5);
      ctx.stroke();
      break;
    }
    case 'cloud': {
      ctx.beginPath();
      ctx.arc(-r * 0.38, r * 0.12, r * 0.38, 0, Math.PI * 2);
      ctx.arc(r * 0.05, -r * 0.18, r * 0.48, 0, Math.PI * 2);
      ctx.arc(r * 0.45, r * 0.15, r * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-r * 0.4, r * 0.1, r * 0.85, r * 0.4);
      break;
    }
    case 'star': {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
        const rr = i % 2 === 0 ? r * 0.92 : r * 0.4;
        ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'wood': {
      for (let i = 3; i >= 1; i--) {
        ctx.beginPath();
        ctx.ellipse(0, 0, (r * i) / 3.2, (r * i) / 3.8, 0.2, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.1, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'stone': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.8, r * 0.5);
      ctx.lineTo(-r * 0.55, -r * 0.45);
      ctx.lineTo(r * 0.2, -r * 0.75);
      ctx.lineTo(r * 0.85, -r * 0.1);
      ctx.lineTo(r * 0.55, r * 0.7);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = r * 0.08;
      ctx.beginPath();
      ctx.moveTo(-r * 0.3, -r * 0.2);
      ctx.lineTo(r * 0.1, r * 0.15);
      ctx.lineTo(r * 0.45, -r * 0.05);
      ctx.stroke();
      break;
    }
    case 'puzzle': {
      const s = r * 0.62;
      ctx.beginPath();
      ctx.rect(-s, -s, 2 * s, 2 * s);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(s, 0, s * 0.35, 0, Math.PI * 2);
      ctx.arc(0, -s, s * 0.35, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    default: {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// —— 纹样 ——
export function drawPattern(ctx, pattern, x, y, w, h, color, bg) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  if (bg) {
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, w, h);
  }
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  const u = Math.max(6, h / 4);
  switch (pattern) {
    case 'stripes':
      for (let yy = y; yy < y + h; yy += u * 1.2) ctx.fillRect(x, yy, w, u * 0.5);
      break;
    case 'dots':
      for (let yy = y + u * 0.6; yy < y + h; yy += u * 1.3)
        for (let xx = x + u * 0.6 + ((yy / u) % 2) * u * 0.6; xx < x + w; xx += u * 1.3) {
          ctx.beginPath();
          ctx.arc(xx, yy, u * 0.32, 0, Math.PI * 2);
          ctx.fill();
        }
      break;
    case 'zigzag':
      ctx.lineWidth = u * 0.28;
      for (let yy = y + u * 0.6; yy < y + h; yy += u * 1.4) {
        ctx.beginPath();
        for (let xx = x, i = 0; xx <= x + w + u; xx += u * 0.7, i++) ctx.lineTo(xx, yy + (i % 2 ? -u * 0.35 : u * 0.35));
        ctx.stroke();
      }
      break;
    case 'waves':
      ctx.lineWidth = u * 0.26;
      for (let yy = y + u * 0.6; yy < y + h; yy += u * 1.3) {
        ctx.beginPath();
        for (let xx = x; xx <= x + w; xx += 3) ctx.lineTo(xx, yy + Math.sin((xx / u) * 2) * u * 0.3);
        ctx.stroke();
      }
      break;
    case 'checker':
      for (let yy = y, r = 0; yy < y + h; yy += u, r++)
        for (let xx = x + (r % 2) * u; xx < x + w; xx += u * 2) ctx.fillRect(xx, yy, u, u);
      break;
    case 'wood':
      ctx.lineWidth = Math.max(1.5, u * 0.14);
      for (let yy = y + u * 0.4; yy < y + h; yy += u * 0.7) {
        ctx.beginPath();
        for (let xx = x; xx <= x + w; xx += 4) ctx.lineTo(xx, yy + Math.sin(xx / (u * 1.7) + yy) * u * 0.15);
        ctx.stroke();
      }
      break;
    case 'marble': {
      const R = rng(7);
      ctx.lineWidth = Math.max(1.2, u * 0.12);
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        let xx = x + R() * w;
        let yy = y;
        ctx.moveTo(xx, yy);
        while (yy < y + h) {
          xx += (R() - 0.5) * u * 1.6;
          yy += u * 0.5;
          ctx.lineTo(xx, yy);
        }
        ctx.stroke();
      }
      break;
    }
    case 'puzzle':
      for (let yy = y, r = 0; yy < y + h; yy += u * 1.2, r++)
        for (let xx = x, c = 0; xx < x + w; xx += u * 1.2, c++) {
          if ((r + c) % 2) ctx.fillRect(xx, yy, u * 1.2, u * 1.2);
          ctx.beginPath();
          ctx.arc(xx + u * 1.2, yy + u * 0.6, u * 0.22, 0, Math.PI * 2);
          ctx.fill();
        }
      break;
    default:
      break;
  }
  ctx.restore();
}

// —— 材料包装贴图：名称＋图标＋纹样 ——
export function packageLabelTexture(styleId) {
  const key = 'pkg_' + styleId;
  if (cache.has(key)) return cache.get(key);
  const s = MATERIAL_STYLES[styleId];
  const type = MATERIAL_TYPES[s.type];
  const c = canvas(512, 256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = s.pkg;
  ctx.fillRect(0, 0, 512, 256);
  drawPattern(ctx, s.pattern, 0, 0, 512, 56, s.ink, s.color);
  drawPattern(ctx, s.pattern, 0, 200, 512, 56, s.ink, s.color);
  // 色块
  ctx.fillStyle = s.color;
  ctx.fillRect(20, 70, 116, 116);
  ctx.strokeStyle = s.ink;
  ctx.lineWidth = 5;
  ctx.strokeRect(20, 70, 116, 116);
  drawIcon(ctx, s.icon, 78, 128, 46, s.ink);
  ctx.fillStyle = s.ink;
  ctx.font = 'bold 64px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(s.name, 150, 118);
  ctx.font = 'bold 30px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText(`${type.name} · 1${type.unit}`, 154, 170);
  const t = toTexture(c);
  cache.set(key, t);
  return t;
}

// 材料图标（DOM 用 dataURL）
export function materialIconURL(styleId, size = 96) {
  const key = `icon_${styleId}_${size}`;
  if (cache.has(key)) return cache.get(key);
  const s = MATERIAL_STYLES[styleId];
  const c = canvas(size, size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = s.pkg;
  roundRect(ctx, 2, 2, size - 4, size - 4, size * 0.18);
  ctx.fill();
  drawPattern(ctx, s.pattern, 2, size * 0.72, size - 4, size * 0.26, s.ink, s.color);
  ctx.strokeStyle = s.ink;
  ctx.lineWidth = size * 0.05;
  roundRect(ctx, 2, 2, size - 4, size - 4, size * 0.18);
  ctx.stroke();
  drawIcon(ctx, s.icon, size / 2, size * 0.4, size * 0.28, s.ink);
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}

// 纹样样本（DOM 用）
export function patternSwatchURL(styleId, w = 120, h = 40) {
  const key = `sw_${styleId}_${w}_${h}`;
  if (cache.has(key)) return cache.get(key);
  const s = MATERIAL_STYLES[styleId];
  const c = canvas(w, h);
  const ctx = c.getContext('2d');
  drawPattern(ctx, s.pattern, 0, 0, w, h, s.ink, s.color);
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// —— 旧墙：发黄、污渍、裂缝 ——
export function oldWallTexture() {
  if (cache.has('oldwall')) return cache.get('oldwall');
  const c = canvas(512, 256);
  const ctx = c.getContext('2d');
  const R = rng(11);
  ctx.fillStyle = '#a99c80';
  ctx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 26; i++) {
    const g = ctx.createRadialGradient(R() * 512, R() * 256, 2, R() * 512, R() * 256, 30 + R() * 60);
    g.addColorStop(0, `rgba(120,100,70,${0.18 + R() * 0.2})`);
    g.addColorStop(1, 'rgba(120,100,70,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);
  }
  // 剥落斑块
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = `rgba(215,205,185,${0.5 + R() * 0.3})`;
    const x = R() * 512;
    const y = R() * 256;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 7; k++) ctx.lineTo(x + (R() - 0.3) * 40, y + (R() - 0.3) * 30);
    ctx.fill();
  }
  // 裂缝
  ctx.strokeStyle = 'rgba(70,55,40,0.55)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 6; i++) {
    let x = R() * 512;
    let y = R() * 256;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 6; k++) {
      x += (R() - 0.5) * 30;
      y += R() * 18;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const t = toTexture(c, [1, 1]);
  cache.set('oldwall', t);
  return t;
}

// —— 旧地面：灰旧水泥＋水渍 ——
export function oldFloorTexture() {
  if (cache.has('oldfloor')) return cache.get('oldfloor');
  const c = canvas(512, 512);
  const ctx = c.getContext('2d');
  const R = rng(23);
  ctx.fillStyle = '#9b958a';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1800; i++) {
    ctx.fillStyle = `rgba(${R() > 0.5 ? 255 : 0},${R() > 0.5 ? 255 : 0},${R() > 0.5 ? 255 : 0},0.05)`;
    ctx.fillRect(R() * 512, R() * 512, 2 + R() * 3, 2 + R() * 3);
  }
  for (let i = 0; i < 14; i++) {
    const x = R() * 512;
    const y = R() * 512;
    const g = ctx.createRadialGradient(x, y, 4, x, y, 30 + R() * 50);
    g.addColorStop(0, 'rgba(80,70,55,0.28)');
    g.addColorStop(1, 'rgba(80,70,55,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
  }
  ctx.strokeStyle = 'rgba(60,55,50,0.25)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(0, i * 128);
    ctx.lineTo(512, i * 128);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i * 128, 0);
    ctx.lineTo(i * 128, 512);
    ctx.stroke();
  }
  const t = toTexture(c, [3, 2.25]);
  cache.set('oldfloor', t);
  return t;
}

export function yardTexture() {
  if (cache.has('yard')) return cache.get('yard');
  const c = canvas(256, 256);
  const ctx = c.getContext('2d');
  const R = rng(5);
  ctx.fillStyle = '#c7c0b2';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 4; x++) {
      const v = 190 + Math.floor(R() * 25);
      ctx.fillStyle = `rgb(${v},${v - 6},${v - 16})`;
      ctx.fillRect(x * 64 + 3, y * 64 + 3, 58, 58);
    }
  const t = toTexture(c, [4, 5]);
  cache.set('yard', t);
  return t;
}

export function grassTexture() {
  if (cache.has('grass')) return cache.get('grass');
  const c = canvas(256, 256);
  const ctx = c.getContext('2d');
  const R = rng(9);
  ctx.fillStyle = '#9ccf7c';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = R() > 0.5 ? 'rgba(110,170,80,0.5)' : 'rgba(180,225,140,0.45)';
    ctx.fillRect(R() * 256, R() * 256, 2, 4);
  }
  const t = toTexture(c, [14, 14]);
  cache.set('grass', t);
  return t;
}

// —— 新墙漆（细微滚筒纹理） ——
export function paintTexture(styleId) {
  const key = 'paint_' + styleId;
  if (cache.has(key)) return cache.get(key);
  const s = MATERIAL_STYLES[styleId];
  const c = canvas(128, 256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = s.color;
  ctx.fillRect(0, 0, 128, 256);
  const R = rng(3);
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.04 + R() * 0.05})`;
    ctx.fillRect(R() * 128, 0, 6 + R() * 14, 256);
  }
  const t = toTexture(c);
  cache.set(key, t);
  return t;
}

// —— 新地砖（整区一张图，长方砖错半块，边砖预裁） ——
export function floorTileTexture(styleId, w, h) {
  const key = `tile_${styleId}_${w}_${h}`;
  if (cache.has(key)) return cache.get(key);
  const s = MATERIAL_STYLES[styleId];
  const ppu = 128;
  const c = canvas(Math.round(w * ppu), Math.round(h * ppu));
  const ctx = c.getContext('2d');
  const R = rng(17);
  const W = c.width;
  const H = c.height;
  if (s.pattern === 'wood') {
    const plankH = 0.32 * ppu;
    const plankW = 1.3 * ppu;
    for (let y = 0, row = 0; y < H; y += plankH, row++) {
      const off = (row % 2) * plankW * 0.5;
      for (let x = -off; x < W; x += plankW) {
        const v = R();
        ctx.fillStyle = `hsl(28, ${45 + v * 12}%, ${50 + v * 10}%)`;
        ctx.fillRect(x, y, plankW, plankH);
        ctx.strokeStyle = 'rgba(90,50,20,0.25)';
        ctx.lineWidth = 1.5;
        for (let k = 0; k < 3; k++) {
          ctx.beginPath();
          const yy = y + plankH * (0.25 + k * 0.25);
          for (let xx = x; xx < x + plankW; xx += 6) ctx.lineTo(xx, yy + Math.sin(xx * 0.05 + k + row) * 2);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(60,30,10,0.55)';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(x, y, plankW, plankH);
      }
    }
  } else if (s.pattern === 'marble') {
    const tile = 0.9 * ppu;
    for (let y = 0; y < H; y += tile)
      for (let x = 0; x < W; x += tile) {
        const v = 200 + Math.floor(R() * 20);
        ctx.fillStyle = `rgb(${v},${v},${v - 4})`;
        ctx.fillRect(x, y, tile, tile);
        drawPattern(ctx, 'marble', x, y, tile, tile, 'rgba(120,120,115,0.35)');
        ctx.strokeStyle = 'rgba(90,90,90,0.5)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, tile, tile);
      }
  } else {
    const tile = 0.6 * ppu;
    const cols = ['#e7b98d', '#c9925f', '#f1d2a6', '#d8a679'];
    for (let y = 0, r = 0; y < H; y += tile, r++)
      for (let x = 0, k = 0; x < W; x += tile, k++) {
        ctx.fillStyle = cols[(r * 3 + k) % 4];
        ctx.fillRect(x, y, tile, tile);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        for (let i = 0; i < 25; i++) ctx.fillRect(x + R() * tile, y + R() * tile, 2, 2);
        ctx.strokeStyle = 'rgba(110,70,40,0.45)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, tile, tile);
      }
  }
  const t = toTexture(c);
  cache.set(key, t);
  return t;
}

// —— 地面标识：车尾斜纹、领料地垫 ——
export function hazardTexture() {
  if (cache.has('hazard')) return cache.get('hazard');
  const c = canvas(256, 256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f2c21b';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#2b2b2b';
  for (let i = -256; i < 512; i += 48) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 24, 0);
    ctx.lineTo(i + 24 + 256, 256);
    ctx.lineTo(i + 256, 256);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  roundRect(ctx, 48, 78, 160, 100, 20);
  ctx.fill();
  ctx.fillStyle = '#2b2b2b';
  ctx.font = 'bold 46px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('装车', 128, 128);
  const t = toTexture(c);
  cache.set('hazard', t);
  return t;
}

export function pickMatTexture() {
  if (cache.has('pickmat')) return cache.get('pickmat');
  const c = canvas(256, 256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#2f80c8';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 256; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 240, 240);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  roundRect(ctx, 48, 78, 160, 100, 20);
  ctx.fill();
  ctx.fillStyle = '#1d5d99';
  ctx.font = 'bold 46px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('选料', 128, 128);
  const t = toTexture(c);
  cache.set('pickmat', t);
  return t;
}

// 门口地垫：横跨门洞内外，绿底白色双向箭头（屋内 ⇄ 院子）+「门」字，任何机位下都能认出出入口
export function doorMatTexture() {
  if (cache.has('doormat')) return cache.get('doormat');
  const c = canvas(240, 400); // 宽对应 x（进出方向），高对应 z（门洞宽度）
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#35a853';
  ctx.fillRect(0, 0, 240, 400);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 220, 380);
  ctx.fillStyle = '#ffffff';
  const arrow = (y) => {
    ctx.beginPath();
    ctx.moveTo(28, y);
    ctx.lineTo(72, y - 30);
    ctx.lineTo(72, y - 12);
    ctx.lineTo(168, y - 12);
    ctx.lineTo(168, y - 30);
    ctx.lineTo(212, y);
    ctx.lineTo(168, y + 30);
    ctx.lineTo(168, y + 12);
    ctx.lineTo(72, y + 12);
    ctx.lineTo(72, y + 30);
    ctx.closePath();
    ctx.fill();
  };
  arrow(92);
  arrow(308);
  ctx.font = 'bold 72px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('门', 120, 200);
  const t = toTexture(c);
  cache.set('doormat', t);
  return t;
}

export function textTexture(text, { w = 512, h = 128, bg = '#ffffff', fg = '#333', font = 64 } = {}) {
  const key = `txt_${text}_${w}_${h}_${bg}_${fg}_${font}`;
  if (cache.has(key)) return cache.get(key);
  const c = canvas(w, h);
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = fg;
  ctx.font = `bold ${font}px "PingFang SC","Microsoft YaHei",sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + 2);
  const t = toTexture(c);
  cache.set(key, t);
  return t;
}

export function frameArtTexture(seed, kids = false) {
  const key = `art_${seed}_${kids}`;
  if (cache.has(key)) return cache.get(key);
  const c = canvas(128, 160);
  const ctx = c.getContext('2d');
  const R = rng(seed * 31 + 1);
  if (kids) {
    ctx.fillStyle = '#fffdf6';
    ctx.fillRect(0, 0, 128, 160);
    ctx.fillStyle = '#ffcf3d';
    ctx.beginPath();
    ctx.arc(30, 32, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7dc96b';
    ctx.fillRect(0, 120, 128, 40);
    ctx.fillStyle = ['#ff7a7a', '#6aa8ff', '#c48bff'][seed % 3];
    ctx.fillRect(50, 70, 44, 50);
    ctx.beginPath();
    ctx.moveTo(44, 72);
    ctx.lineTo(72, 44);
    ctx.lineTo(100, 72);
    ctx.fill();
  } else {
    const hue = Math.floor(R() * 360);
    const g = ctx.createLinearGradient(0, 0, 0, 160);
    g.addColorStop(0, `hsl(${hue},60%,78%)`);
    g.addColorStop(1, `hsl(${(hue + 40) % 360},55%,60%)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 160);
    ctx.fillStyle = `hsla(${(hue + 180) % 360},50%,40%,0.8)`;
    ctx.beginPath();
    ctx.moveTo(0, 120);
    ctx.lineTo(40, 80);
    ctx.lineTo(70, 105);
    ctx.lineTo(100, 70);
    ctx.lineTo(128, 100);
    ctx.lineTo(128, 160);
    ctx.lineTo(0, 160);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(90, 40, 14, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = toTexture(c);
  cache.set(key, t);
  return t;
}
