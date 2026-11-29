// 统一任务状态：所有进度都来自真实场景状态（墙块实际颜色、已铺地格、旧物位置、家具是否在落点）。纯逻辑。
import { PAINT, TILE, rectContains, rectsOverlap } from './constants.js';
import { MATERIAL_STYLES } from './materials.js';
import { FURNITURE_KINDS, TRASH_KINDS, ROOM_KINDS, furnitureFootprint } from './levels.js';
import { buildLayout } from './layout.js';

export const UNITS = { paint: PAINT.bucketUnits, tile: TILE.boxUnits };

export class LevelState {
  constructor(level, layout = buildLayout(level)) {
    this.level = level;
    this.L = layout;
    this.allRooms = layout.rooms.map((r) => ({ ...r, celebrated: false }));
    // 任务房间：本关需要装修的房间；其他房间不计进度
    this.rooms = this.allRooms.filter((r) => r.task);
    this.surfaces = layout.surfaces.map((s) => ({
      ...s,
      blocks: s.blocks.map((b) => ({ ...b, color: null, prog: 0, progColor: null })),
    }));
    this.floors = layout.floors.map((f) => ({ ...f, cells: f.cells.map((c) => ({ ...c, laid: false, prog: 0 })) }));
    this.trash = level.trash.map((t) => ({
      id: t.id, room: t.room, kind: t.kind, name: TRASH_KINDS[t.kind].name, state: 'loose', x: t.x, z: t.z, rot: t.rot || 0,
    }));
    this.furniture = level.furniture.map((f) => ({
      id: f.id, room: f.room, kind: f.kind, name: FURNITURE_KINDS[f.kind].name, cfg: f,
      state: 'loose', x: f.start.x, z: f.start.z, rot: f.start.rot || 0, covered: !!f.covered,
    }));
    this.materials = [];
    this.roller = { color: null, units: 0 };
    this.pallets = layout.pallets.map((p) => ({ ...p, slotIds: p.slots.map(() => null) }));
    this._nextMat = 1;
  }

  // —————————— 查询 ——————————
  room(id) {
    return this.allRooms.find((r) => r.id === id);
  }
  roomName(id) {
    return ROOM_KINDS[this.room(id).kind];
  }
  surface(id) {
    return this.surfaces.find((s) => s.id === id);
  }
  floor(id) {
    return this.floors.find((f) => f.id === id);
  }
  material(id) {
    return this.materials.find((m) => m.id === id);
  }
  pallet(roomId) {
    return this.pallets.find((p) => p.room === roomId);
  }
  blockCorrect(s, b) {
    return b.color === s.paint;
  }

  // 关卡所需材料包数（按满包计算）
  packsNeeded() {
    const need = {};
    for (const s of this.surfaces) need[s.paint] = (need[s.paint] || 0) + s.blocks.length;
    for (const f of this.floors) need[f.tile] = (need[f.tile] || 0) + f.cells.length;
    let packs = 0;
    for (const [style, units] of Object.entries(need)) packs += Math.ceil(units / UNITS[MATERIAL_STYLES[style].type]);
    return packs;
  }
  get fieldCap() {
    return this.packsNeeded() + 1;
  }
  inField() {
    return this.materials.filter((m) => m.state === 'held' || m.state === 'loose' || m.state === 'pallet');
  }
  rackOptions() {
    const full = this.inField().length >= this.fieldCap;
    return this.level.rackStyles.map((styleId) => ({ styleId, available: !full, reason: full ? 'cap' : null }));
  }

  // 位于某房间、可供施工使用的材料（托盘上或放在该房间地上）
  materialsInRoom(roomId, styleId) {
    return this.materials.filter((m) => {
      if (m.styleId !== styleId || m.units <= 0) return false;
      if (m.state === 'pallet') return m.room === roomId;
      if (m.state === 'loose') return this.L.roomAt(m.x, m.z)?.id === roomId;
      return false;
    });
  }
  roomStock(roomId, styleId) {
    return this.materialsInRoom(roomId, styleId).reduce((s, m) => s + m.units, 0);
  }

  // —————————— 材料 ——————————
  takeMaterial(styleId) {
    if (!this.level.rackStyles.includes(styleId)) return null;
    if (this.inField().length >= this.fieldCap) return null;
    const type = MATERIAL_STYLES[styleId].type;
    const m = { id: 'm' + this._nextMat++, styleId, type, units: UNITS[type], state: 'held', room: null, slot: -1, x: 0, z: 0, rot: 0 };
    this.materials.push(m);
    return m;
  }
  _leavePallet(m) {
    if (m.state !== 'pallet') return;
    const p = this.pallet(m.room);
    if (p && p.slotIds[m.slot] === m.id) p.slotIds[m.slot] = null;
    m.room = null;
    m.slot = -1;
  }
  returnMaterial(mid) {
    const m = this.material(mid);
    if (!m || !['held', 'loose', 'pallet'].includes(m.state)) return false;
    this._leavePallet(m);
    m.state = 'returned';
    return true;
  }
  pickMaterial(mid) {
    const m = this.material(mid);
    if (!m || (m.state !== 'loose' && m.state !== 'pallet')) return false;
    this._leavePallet(m);
    m.state = 'held';
    return true;
  }
  dropMaterial(mid, x, z, rot = 0) {
    const m = this.material(mid);
    if (!m || m.state !== 'held') return false;
    Object.assign(m, { state: 'loose', x, z, rot });
    return true;
  }
  palletFreeSlot(roomId) {
    const p = this.pallet(roomId);
    if (!p) return -1;
    // 先铺满底层，再叠第二层
    return p.slotIds.findIndex((id) => id === null);
  }
  putOnPallet(mid, roomId) {
    const m = this.material(mid);
    const p = this.pallet(roomId);
    if (!m || m.state !== 'held' || !p) return false;
    const slot = this.palletFreeSlot(roomId);
    if (slot < 0) return false;
    p.slotIds[slot] = m.id;
    Object.assign(m, { state: 'pallet', room: roomId, slot, x: p.slots[slot].x, z: p.slots[slot].z, rot: 0 });
    return true;
  }
  _consume(m, n = 1) {
    m.units -= n;
    if (m.units <= 0) {
      m.units = 0;
      this._leavePallet(m);
      m.state = 'empty'; // 空包装自动收走
    }
  }

  // 蘸漆：滚筒只装一种颜色；换色先倒掉余漆，不叠加容量
  dipAmount(mid) {
    const m = this.material(mid);
    if (!m || m.type !== 'paint' || m.units <= 0 || (m.state !== 'loose' && m.state !== 'pallet')) return 0;
    const cur = this.roller.color === m.styleId ? this.roller.units : 0;
    return Math.min(PAINT.rollerCap - cur, m.units);
  }
  dip(mid) {
    const add = this.dipAmount(mid);
    if (add <= 0) return 0;
    const m = this.material(mid);
    if (this.roller.color !== m.styleId) {
      this.roller.color = m.styleId;
      this.roller.units = 0;
    }
    this.roller.units += add;
    this._consume(m, add);
    return add;
  }

  // —————————— 墙面 ——————————
  // 当前滚筒颜色可以施工的墙块：不重刷正确块，也不重刷已是同色的块
  blockPaintable(s, b, color = this.roller.color) {
    if (!color) return false;
    if (this.blockCorrect(s, b)) return false;
    return b.color !== color;
  }
  // 推进一块墙；每块完成时消耗 1 份漆
  paintStep(surfaceId, i, dt) {
    const s = this.surface(surfaceId);
    const b = s.blocks[i];
    const res = { progressed: false, completed: false, correct: false, empty: false };
    if (this.roller.units < 1) {
      res.empty = true;
      return res;
    }
    if (!this.blockPaintable(s, b)) return res;
    if (b.progColor !== this.roller.color) {
      b.prog = 0;
      b.progColor = this.roller.color;
    }
    b.prog = Math.min(1, b.prog + dt / PAINT.blockTime);
    res.progressed = true;
    if (b.prog >= 1) {
      b.color = b.progColor;
      b.prog = 0;
      b.progColor = null;
      this.roller.units -= 1;
      res.completed = true;
      res.correct = this.blockCorrect(s, b);
    }
    return res;
  }

  // —————————— 地面 ——————————
  cellBlocked(f, c) {
    const cr = { x0: c.x0 + 0.12, x1: c.x1 - 0.12, z0: c.z0 + 0.12, z1: c.z1 - 0.12 };
    for (const fu of this.furniture) {
      if (fu.state === 'held') continue;
      if (rectsOverlap(cr, furnitureFootprint(fu.kind, fu.x, fu.z, fu.rot))) return fu.name;
    }
    for (const t of this.trash) if (t.state === 'loose' && rectContains(c, t.x, t.z, 0.1)) return t.name;
    for (const m of this.materials) if (m.state === 'loose' && rectContains(c, m.x, m.z, 0.05)) return MATERIAL_STYLES[m.styleId].name;
    for (const p of this.pallets) if (rectsOverlap(cr, p.rect)) return '材料托盘';
    return null;
  }
  layStep(floorId, i, dt) {
    const f = this.floor(floorId);
    const c = f.cells[i];
    const res = { progressed: false, completed: false, noStock: false, emptied: null };
    if (c.laid || this.cellBlocked(f, c)) return res;
    const stock = this.materialsInRoom(f.room, f.tile).sort((a, b) => a.units - b.units);
    if (!stock.length) {
      res.noStock = true;
      return res;
    }
    c.prog = Math.min(1, c.prog + dt / TILE.cellTime);
    res.progressed = true;
    if (c.prog >= 1) {
      c.prog = 0;
      c.laid = true;
      res.completed = true;
      const box = stock[0];
      this._consume(box, 1);
      if (box.state === 'empty') res.emptied = box.id;
    }
    return res;
  }

  // —————————— 清运与家具 ——————————
  pickTrash(id) {
    const t = this.trash.find((x) => x.id === id);
    if (!t || t.state !== 'loose') return false;
    t.state = 'held';
    return true;
  }
  dropTrash(id, x, z, rot = 0) {
    const t = this.trash.find((x2) => x2.id === id);
    if (!t || t.state !== 'held') return false;
    Object.assign(t, { state: 'loose', x, z, rot });
    return true;
  }
  loadTrash(id) {
    const t = this.trash.find((x) => x.id === id);
    if (!t || t.state !== 'held') return false;
    t.state = 'loaded';
    return true;
  }
  pickFurniture(id) {
    const f = this.furniture.find((x) => x.id === id);
    if (!f || f.state === 'held') return false;
    f.state = 'held'; // 已归位的家具被搬走即撤销归位
    return true;
  }
  dropFurniture(id, x, z, rot) {
    const f = this.furniture.find((x2) => x2.id === id);
    if (!f || f.state !== 'held') return false;
    Object.assign(f, { state: 'loose', x, z, rot });
    return true;
  }
  placeFurniture(id) {
    const f = this.furniture.find((x) => x.id === id);
    if (!f || f.state !== 'held') return false;
    Object.assign(f, { state: 'placed', x: f.cfg.target.x, z: f.cfg.target.z, rot: f.cfg.target.rot, covered: false });
    return true;
  }

  // —————————— 进度与完成 ——————————
  roomStatus(roomId) {
    const trash = this.trash.filter((t) => t.room === roomId);
    const furn = this.furniture.filter((f) => f.room === roomId);
    const walls = {};
    for (const s of this.surfaces.filter((x) => x.room === roomId)) {
      const w = (walls[s.paint] = walls[s.paint] || { style: s.paint, done: 0, total: 0, wrong: 0 });
      for (const b of s.blocks) {
        w.total++;
        if (this.blockCorrect(s, b)) w.done++;
        else if (b.color) w.wrong++;
      }
    }
    const floors = this.floors
      .filter((f) => f.room === roomId)
      .map((f) => ({ id: f.id, style: f.tile, done: f.cells.filter((c) => c.laid).length, total: f.cells.length }));
    // 送料：该房间剩余施工所需的材料都已在房间内（或在滚筒上）
    const needs = {};
    for (const w of Object.values(walls)) if (w.total - w.done > 0) needs[w.style] = (needs[w.style] || 0) + w.total - w.done;
    for (const f of floors) if (f.total - f.done > 0) needs[f.style] = (needs[f.style] || 0) + f.total - f.done;
    const hasNeeds = Object.keys(walls).length + floors.length > 0;
    let delivered = true;
    for (const [style, n] of Object.entries(needs)) {
      const roller = this.roller.color === style ? this.roller.units : 0;
      if (this.roomStock(roomId, style) + roller < n) delivered = false;
    }
    const tDone = trash.filter((t) => t.state === 'loaded').length;
    const fDone = furn.filter((f) => f.state === 'placed').length;
    const complete =
      tDone === trash.length &&
      Object.values(walls).every((w) => w.done === w.total) &&
      floors.every((f) => f.done === f.total) &&
      fDone === furn.length;
    return {
      trash: { done: tDone, total: trash.length },
      furniture: { done: fDone, total: furn.length, items: furn },
      walls: Object.values(walls),
      floors,
      delivery: hasNeeds ? delivered : null,
      complete,
    };
  }
  // 新完成且尚未庆祝过的房间
  newlyCompletedRooms() {
    const out = [];
    for (const r of this.rooms) {
      if (!r.celebrated && this.roomStatus(r.id).complete) {
        r.celebrated = true;
        out.push(r.id);
      }
    }
    return out;
  }
  progress() {
    let done = 0;
    let total = 0;
    for (const t of this.trash) {
      total += 1;
      if (t.state === 'loaded') done += 1;
    }
    for (const s of this.surfaces)
      for (const b of s.blocks) {
        total += 1;
        if (this.blockCorrect(s, b)) done += 1;
      }
    for (const f of this.floors)
      for (const c of f.cells) {
        total += 1;
        if (c.laid) done += 1;
      }
    for (const f of this.furniture) {
      total += 2;
      if (f.state === 'placed') done += 2;
    }
    return { done, total, ratio: total ? done / total : 1 };
  }
  allComplete() {
    return this.rooms.every((r) => this.roomStatus(r.id).complete);
  }

  // 失败时给一条最有帮助的提示
  hint() {
    for (const r of this.rooms) {
      const st = this.roomStatus(r.id);
      const name = r.name;
      if (st.complete) continue;
      for (const w of st.walls) if (w.done < w.total) return `${name}的墙还差 ${w.total - w.done} 块${w.wrong ? '（有刷错颜色的块）' : ''}`;
      for (const f of st.floors) if (f.done < f.total) return `${name}的地板还差 ${f.total - f.done} 块`;
      if (st.trash.done < st.trash.total) return `${name}还有 ${st.trash.total - st.trash.done} 件旧物没装车`;
      const f = st.furniture.items.find((x) => x.state !== 'placed');
      if (f) return `${name}的${f.name}还没归位`;
    }
    return '';
  }

  // 仅用于生成「最终效果」示意
  forceCompleteAll() {
    for (const t of this.trash) t.state = 'loaded';
    for (const s of this.surfaces) for (const b of s.blocks) b.color = s.paint;
    for (const f of this.floors) for (const c of f.cells) c.laid = true;
    for (const f of this.furniture) Object.assign(f, { state: 'placed', x: f.cfg.target.x, z: f.cfg.target.z, rot: f.cfg.target.rot, covered: false });
    for (const r of this.rooms) r.celebrated = true;
  }
}

