// 俯视图纸：旧物、施工区与所需材料（名称/图标/纹样）、家具最终位置、回收车/材料区/材料位
import { ROOM, DOOR, YARD, TRUCK, DROP_ZONE, RACK, PICK_ZONE } from '../logic/constants.js';
import { zoneGeometry, furnitureFootprint } from '../logic/levels.js';
import { MATERIAL_STYLES } from '../logic/materials.js';
import { drawIcon, drawPattern, roundRect } from '../render/textures.js';

const FONT = '"PingFang SC","Microsoft YaHei",sans-serif';

export function drawBlueprintMap(canvas, level, state) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssW = canvas.clientWidth || 860;
  const X0 = ROOM.x0 - 0.5;
  const X1 = YARD.x1 + 0.5;
  const Z0 = ROOM.z0 - 1.45;
  const Z1 = ROOM.z1 + 0.6;
  const cssH = (cssW * (Z1 - Z0)) / (X1 - X0);
  canvas.style.height = cssH + 'px';
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const s = cssW / (X1 - X0);
  const px = (x) => (x - X0) * s;
  const pz = (z) => (z - Z0) * s;
  const rect = (r) => [px(r.x0), pz(r.z0), (r.x1 - r.x0) * s, (r.z1 - r.z0) * s];
  const fs = Math.max(10, s * 0.32);

  ctx.fillStyle = '#e9f1f7';
  ctx.fillRect(0, 0, cssW, cssH);
  // 网格
  ctx.strokeStyle = 'rgba(70,120,170,0.12)';
  ctx.lineWidth = 1;
  for (let x = Math.ceil(X0); x <= X1; x++) {
    ctx.beginPath();
    ctx.moveTo(px(x), 0);
    ctx.lineTo(px(x), cssH);
    ctx.stroke();
  }
  for (let z = Math.ceil(Z0); z <= Z1; z++) {
    ctx.beginPath();
    ctx.moveTo(0, pz(z));
    ctx.lineTo(cssW, pz(z));
    ctx.stroke();
  }
  // 院子、房间
  ctx.fillStyle = '#dcdcd4';
  ctx.fillRect(...rect({ x0: ROOM.x1, x1: YARD.x1, z0: YARD.z0, z1: YARD.z1 }));
  ctx.fillStyle = '#f5efe3';
  ctx.fillRect(...rect(ROOM));
  ctx.strokeStyle = '#3c4a5a';
  ctx.lineWidth = Math.max(3, s * 0.18);
  ctx.beginPath();
  ctx.moveTo(px(ROOM.x1), pz(DOOR.z0));
  ctx.lineTo(px(ROOM.x1), pz(ROOM.z0));
  ctx.lineTo(px(ROOM.x0), pz(ROOM.z0));
  ctx.lineTo(px(ROOM.x0), pz(ROOM.z1));
  ctx.lineTo(px(ROOM.x1), pz(ROOM.z1));
  ctx.lineTo(px(ROOM.x1), pz(DOOR.z1));
  ctx.stroke();
  ctx.fillStyle = '#3c4a5a';
  ctx.font = `bold ${fs}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('出口', px(ROOM.x1 + 0.55), pz((DOOR.z0 + DOOR.z1) / 2));

  // 回收车 + 车尾装车区
  ctx.fillStyle = '#3c9a5f';
  roundRect(ctx, ...rect(TRUCK), 6);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.fillText('♻ 回收车', px((TRUCK.x0 + TRUCK.x1) / 2 + 0.3), pz((TRUCK.z0 + TRUCK.z1) / 2));
  drawPattern(ctx, 'stripes', ...rect(DROP_ZONE), '#2b2b2b', '#f2c21b');
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  const dc = [px((DROP_ZONE.x0 + DROP_ZONE.x1) / 2), pz((DROP_ZONE.z0 + DROP_ZONE.z1) / 2)];
  roundRect(ctx, dc[0] - fs * 1.6, dc[1] - fs * 0.8, fs * 3.2, fs * 1.6, 5);
  ctx.fill();
  ctx.fillStyle = '#2b2b2b';
  ctx.fillText('旧物装车', dc[0], dc[1]);
  // 材料架 + 领取区
  ctx.fillStyle = '#2f80c8';
  ctx.fillRect(...rect(PICK_ZONE));
  ctx.fillStyle = '#5b6b7a';
  ctx.fillRect(...rect(RACK));
  ctx.fillStyle = '#fff';
  ctx.fillText('材料架选料', px((PICK_ZONE.x0 + PICK_ZONE.x1) / 2), pz((PICK_ZONE.z0 + PICK_ZONE.z1) / 2));

  // 施工区
  for (const z of level.zones) {
    const g = zoneGeometry(z);
    const st = MATERIAL_STYLES[z.material];
    const zs = state ? state.zone(z.id) : null;
    let r;
    if (z.kind === 'wall') {
      const band = 0.45;
      r = z.wall === 'back' ? { x0: z.from, x1: z.to, z0: ROOM.z0, z1: ROOM.z0 + band } : { x0: ROOM.x0, x1: ROOM.x0 + band, z0: z.from, z1: z.to };
    } else r = z.rect;
    drawPattern(ctx, st.pattern, ...rect(r), st.ink, st.color);
    if (z.kind === 'floor') {
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fillRect(...rect(r));
    }
    ctx.strokeStyle = st.ink;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(...rect(r));
    ctx.setLineDash([]);
    // 区域标签
    const a = g.anchor;
    // 标签放在区域外侧，避免压住旧物与家具位
    const lx = z.kind === 'floor' ? px(a.x) : z.wall === 'back' ? px(a.x) : px(ROOM.x0 + 2.4);
    const lz = z.kind === 'floor' ? pz(z.rect.z0 - 0.55) : z.wall === 'back' ? pz(ROOM.z0 - 0.58) : pz(a.z);
    const label = `${z.id} ${z.name}`;
    const sub = st.name;
    ctx.font = `bold ${fs * 1.05}px ${FONT}`;
    const w = Math.max(ctx.measureText(label).width, ctx.measureText(sub).width + fs * 1.6) + fs;
    ctx.fillStyle = zs?.complete ? 'rgba(220,255,220,0.95)' : 'rgba(255,255,255,0.93)';
    roundRect(ctx, lx - w / 2, lz - fs * 1.3, w, fs * 2.6, 6);
    ctx.fill();
    ctx.strokeStyle = st.ink;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#223';
    ctx.fillText(label + (zs?.complete ? ' ✓' : ''), lx, lz - fs * 0.6);
    ctx.font = `bold ${fs * 0.95}px ${FONT}`;
    ctx.fillStyle = st.ink;
    drawIcon(ctx, st.icon, lx - ctx.measureText(sub).width / 2 - fs * 0.6, lz + fs * 0.62, fs * 0.55, st.ink);
    ctx.fillText(sub, lx + fs * 0.3, lz + fs * 0.62);

    // 材料位（托盘）
    const sx = px(z.slot.x);
    const sz = pz(z.slot.z);
    const tw = s * 0.95;
    const th = s * 0.75;
    ctx.fillStyle = '#c9a46c';
    roundRect(ctx, sx - tw / 2, sz - th / 2, tw, th, 4);
    ctx.fill();
    ctx.strokeStyle = st.ink;
    ctx.lineWidth = 2;
    ctx.stroke();
    drawIcon(ctx, st.icon, sx, sz, fs * 0.6, st.ink);
    ctx.font = `${fs * 0.8}px ${FONT}`;
    ctx.fillStyle = '#5a4020';
    ctx.fillText(zs?.boundMaterialId ? '✓已收料' : `${z.id}材料位`, sx, sz + th / 2 + fs * 0.6);
  }

  // 家具最终位置（虚线轮廓）
  for (const f of level.furniture) {
    const fp = furnitureFootprint(f.kind, f.target.x, f.target.z, f.target.rot);
    const fs2 = state ? state.furniture.find((x) => x.id === f.id) : null;
    ctx.strokeStyle = fs2?.state === 'placed' ? '#3c9a5f' : '#c08a2a';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([7, 5]);
    ctx.strokeRect(...rect(fp));
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,230,160,0.35)';
    ctx.fillRect(...rect(fp));
    ctx.fillStyle = '#7a5410';
    ctx.font = `bold ${fs * 0.85}px ${FONT}`;
    const name = (fs2?.name || '') + (fs2?.state === 'placed' ? ' ✓' : '位');
    ctx.fillText(name, px((fp.x0 + fp.x1) / 2), pz((fp.z0 + fp.z1) / 2));
  }

  // 旧物
  for (const t of level.trash) {
    const ts = state ? state.trash.find((x) => x.id === t.id) : null;
    const loaded = ts?.state === 'loaded';
    const x = px(t.x);
    const z = pz(t.z);
    const r = s * 0.32;
    ctx.fillStyle = loaded ? 'rgba(120,180,120,0.9)' : 'rgba(225,70,60,0.92)';
    ctx.beginPath();
    ctx.arc(x, z, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    if (loaded) {
      ctx.moveTo(x - r * 0.5, z);
      ctx.lineTo(x - r * 0.1, z + r * 0.4);
      ctx.lineTo(x + r * 0.5, z - r * 0.4);
    } else {
      ctx.moveTo(x - r * 0.45, z - r * 0.45);
      ctx.lineTo(x + r * 0.45, z + r * 0.45);
      ctx.moveTo(x + r * 0.45, z - r * 0.45);
      ctx.lineTo(x - r * 0.45, z + r * 0.45);
    }
    ctx.stroke();
    ctx.font = `${fs * 0.78}px ${FONT}`;
    ctx.fillStyle = loaded ? '#3c7a3c' : '#a02a20';
    ctx.fillText(ts?.name || '', x, z + r + fs * 0.6);
  }

  // 角色位置
  if (state && state._playerPos) {
    const p = state._playerPos;
    ctx.fillStyle = '#f08a3c';
    ctx.beginPath();
    ctx.arc(px(p.x), pz(p.z), s * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#c05a10';
    ctx.font = `bold ${fs * 0.8}px ${FONT}`;
    ctx.fillText('你', px(p.x), pz(p.z) - s * 0.45);
  }
}
