// 图纸材质示意卡：简化的立体墙角。墙面卡突出墙面颜色、地面弱化；地板卡突出地面纹理与铺设方向、墙面弱化。
import { MATERIAL_STYLES } from '../logic/materials.js';

function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * k)));
  const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * k)));
  const b = Math.min(255, Math.max(0, Math.round((n & 255) * k)));
  return `rgb(${r},${g},${b})`;
}

// 在单位正方形 [0,1]² 内画地面纹样（u 为铺设方向）
function floorPattern(ctx, style) {
  const s = MATERIAL_STYLES[style];
  ctx.fillStyle = s.color;
  ctx.fillRect(0, 0, 1, 1);
  ctx.lineWidth = 0.012;
  if (s.pattern === 'wood') {
    const rows = 7;
    for (let r = 0; r < rows; r++) {
      const v0 = r / rows;
      const off = (r % 2) * 0.25;
      ctx.fillStyle = r % 3 === 0 ? shade(s.color, 0.92) : r % 3 === 1 ? shade(s.color, 1.04) : s.color;
      ctx.fillRect(0, v0, 1, 1 / rows);
      ctx.strokeStyle = shade(s.color, 0.62);
      ctx.beginPath();
      ctx.moveTo(0, v0);
      ctx.lineTo(1, v0);
      for (let u = -off; u < 1; u += 0.5) {
        if (u <= 0) continue;
        ctx.moveTo(u, v0);
        ctx.lineTo(u, v0 + 1 / rows);
      }
      ctx.stroke();
    }
  } else if (s.pattern === 'marble') {
    const n = 4;
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        ctx.fillStyle = (r + c) % 2 ? shade(s.color, 0.95) : shade(s.color, 1.05);
        ctx.fillRect(c / n, r / n, 1 / n, 1 / n);
      }
    ctx.strokeStyle = shade(s.color, 0.7);
    ctx.beginPath();
    for (let i = 1; i < n; i++) {
      ctx.moveTo(i / n, 0);
      ctx.lineTo(i / n, 1);
      ctx.moveTo(0, i / n);
      ctx.lineTo(1, i / n);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(90,90,90,0.35)';
    ctx.beginPath();
    ctx.moveTo(0.1, 0.2);
    ctx.lineTo(0.35, 0.45);
    ctx.lineTo(0.3, 0.7);
    ctx.moveTo(0.6, 0.1);
    ctx.lineTo(0.75, 0.35);
    ctx.stroke();
  } else {
    const n = 5;
    const cols = [s.color, shade(s.color, 0.85), shade(s.color, 1.1), shade(s.color, 0.95)];
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        ctx.fillStyle = cols[(r * 3 + c) % 4];
        ctx.fillRect(c / n, r / n, 1 / n, 1 / n);
      }
    ctx.strokeStyle = shade(s.color, 0.65);
    ctx.beginPath();
    for (let i = 1; i < n; i++) {
      ctx.moveTo(i / n, 0);
      ctx.lineTo(i / n, 1);
      ctx.moveTo(0, i / n);
      ctx.lineTo(1, i / n);
    }
    ctx.stroke();
  }
}

export function drawCornerCard(canvas, { mode, style }) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = canvas.clientWidth || 120;
  const H = canvas.clientHeight || 96;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  // 等距墙角
  const cx = W / 2;
  const top = { x: cx, y: H * 0.44 };
  const right = { x: W * 0.94, y: H * 0.68 };
  const bottom = { x: cx, y: H * 0.94 };
  const left = { x: W * 0.06, y: H * 0.68 };
  const wallH = H * 0.4;
  const quad = (pts, fill) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  const up = (p) => ({ x: p.x, y: p.y - wallH });
  const paint = mode === 'wall' ? MATERIAL_STYLES[style].color : null;
  // 墙
  quad([left, top, up(top), up(left)], paint ? shade(paint, 0.88) : '#e6e0d5');
  quad([top, right, up(right), up(top)], paint || '#efeae1');
  if (paint) {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const t = i / 4;
      ctx.beginPath();
      ctx.moveTo(top.x + (right.x - top.x) * t, top.y + (right.y - top.y) * t);
      ctx.lineTo(top.x + (right.x - top.x) * t, top.y + (right.y - top.y) * t - wallH);
      ctx.stroke();
    }
  }
  // 地面
  if (mode === 'floor') {
    ctx.save();
    ctx.beginPath();
    [top, right, bottom, left].forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.clip();
    // 单位正方形 → 菱形：u 沿 top→right，v 沿 top→left
    ctx.transform(right.x - top.x, right.y - top.y, left.x - top.x, left.y - top.y, top.x, top.y);
    floorPattern(ctx, style);
    ctx.restore();
  } else {
    quad([top, right, bottom, left], '#e9e4da');
  }
  // 轮廓
  ctx.strokeStyle = 'rgba(70,55,40,0.55)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(up(left).x, up(left).y);
  ctx.lineTo(left.x, left.y);
  ctx.lineTo(bottom.x, bottom.y);
  ctx.lineTo(right.x, right.y);
  ctx.lineTo(up(right).x, up(right).y);
  ctx.lineTo(up(top).x, up(top).y);
  ctx.closePath();
  ctx.moveTo(top.x, top.y);
  ctx.lineTo(up(top).x, up(top).y);
  ctx.moveTo(left.x, left.y);
  ctx.lineTo(top.x, top.y);
  ctx.lineTo(right.x, right.y);
  ctx.stroke();
}

// 选料卡大样本：墙漆为色块+滚刷痕，地砖为纹理
export function drawSwatch(canvas, style) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = canvas.clientWidth || 120;
  const H = canvas.clientHeight || 80;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const s = MATERIAL_STYLES[style];
  if (s.type === 'paint') {
    ctx.fillStyle = s.color;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    for (let i = 0; i < 6; i++) ctx.fillRect((i * W) / 6 + 4, 0, W / 14, H);
  } else {
    ctx.save();
    ctx.scale(W, H);
    floorPattern(ctx, style);
    ctx.restore();
  }
}
