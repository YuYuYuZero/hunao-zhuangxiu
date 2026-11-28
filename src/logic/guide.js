// 下一步引导：根据手上拿的东西和任务进度，给出一句话和一个目标点（头顶箭头指过去）。
// 目标在门的另一边时，箭头先指门，到了门口再指目标。纯逻辑，正式关和教学关共用。
import { ROOM, DOOR, DROP_ZONE, PICK_ZONE, rectCenter } from './constants.js';
import { MATERIAL_STYLES, MATERIAL_TYPES } from './materials.js';

export const DOOR_POINT = { x: ROOM.x1, z: (DOOR.z0 + DOOR.z1) / 2 };

const verbOf = (z) => MATERIAL_TYPES[MATERIAL_STYLES[z.material].type].verb;
const styleName = (id) => MATERIAL_STYLES[id].name;
const side = (x) => (x < ROOM.x1 ? 'room' : 'yard');

// 已经站在门洞里（门内外各约一步）就不再绕门
function atDoor(p) {
  return Math.abs(p.x - ROOM.x1) < 0.8 && p.z > DOOR.z0 && p.z < DOOR.z1;
}

// state：LevelState；held：{ kind, id } | null；player：{ x, z }；anchorOf(zoneId) → 施工站位点
export function nextStep(state, held, player, anchorOf) {
  const step = pickStep(state, held, player, anchorOf);
  if (!step || !step.target) return step;
  if (side(player.x) !== side(step.target.x) && !atDoor(player)) {
    const out = side(step.target.x) === 'yard';
    return { ...step, text: `${out ? '出门' : '进屋'} → ${step.text}`, target: { ...DOOR_POINT, y: 1.0 }, viaDoor: true, final: step.target };
  }
  return step;
}

function pickStep(st, held, P, anchorOf) {
  if (held?.kind === 'trash') {
    const t = st.trash.find((x) => x.id === held.id);
    return { text: `把${t.name}送到回收车车尾的黄黑区域装车`, target: { ...rectCenter(DROP_ZONE), y: 1.2 } };
  }
  if (held?.kind === 'material') {
    const m = st.material(held.id);
    const z = st.zones.find((zz) => !zz.boundMaterialId && zz.material === m.styleId);
    if (z) return { text: `把「${styleName(m.styleId)}」送到${z.name}的材料托盘`, target: { x: z.cfg.slot.x, z: z.cfg.slot.z, y: 1.1 } };
    return { text: `「${styleName(m.styleId)}」不是图纸上的材料，回材料架免费换`, target: { ...rectCenter(PICK_ZONE), y: 2.2 }, bad: true };
  }
  if (held?.kind === 'furniture') {
    const f = st.furniture.find((x) => x.id === held.id);
    const z = st.zone(f.zone);
    if (st.targetOpen(f.id)) return { text: `把${f.name}搬到${z.name}的虚线位，按交互键归位`, target: { x: f.cfg.target.x, z: f.cfg.target.z, y: 1.3 } };
    return { text: `${z.name}${verbOf(z)}完成后${f.name}才能归位，先找空地放下`, target: null };
  }

  // 空手：越接近完工的事越先做
  for (const z of st.zones) {
    if (!st.canConstruct(z.id).ok) continue;
    const a = anchorOf(z.id);
    return { text: `站到${z.name}前，按住交互键${verbOf(z)}`, target: { x: a.x, z: a.z, y: 1.6 } };
  }
  for (const f of st.furniture) {
    if (f.state !== 'loose' || !st.targetOpen(f.id)) continue;
    const z = st.zone(f.zone);
    return { text: `${z.name}${verbOf(z)}好了，把${f.name}搬到虚线位归位`, target: { x: f.x, z: f.z, y: 1.6 } };
  }
  for (const m of st.materials) {
    if (m.state !== 'loose') continue;
    const z = st.zones.find((zz) => !zz.boundMaterialId && zz.material === m.styleId);
    if (z) return { text: `捡起地上的「${styleName(m.styleId)}」，送到${z.name}`, target: { x: m.x, z: m.z, y: 1.0 } };
  }
  const needs = st.zones.find((z) => !z.boundMaterialId);
  const toRack = needs && {
    text: `到门外材料架，按图纸选「${styleName(needs.material)}」（${needs.name}要用）`,
    target: { ...rectCenter(PICK_ZONE), y: 2.2 },
  };
  // 人已经在院子里（比如刚装完车）：顺路先选料
  if (toRack && side(P.x) === 'yard') return toRack;
  let best = null;
  let bestD = Infinity;
  for (const t of st.trash) {
    if (t.state !== 'loose') continue;
    const d = Math.hypot(t.x - P.x, t.z - P.z);
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  if (best) return { text: `把${st.zone(best.zone).name}的${best.name}搬出去装车`, target: { x: best.x, z: best.z, y: 1.3 } };
  return toRack || null;
}
