// 统一任务状态：驱动图纸、提示、计分与结算。纯逻辑，不依赖渲染。
import { MATERIAL_STYLES, MATERIAL_TYPES } from './materials.js';
import { FURNITURE_KINDS, TRASH_KINDS, zoneBlockCount, zoneWorkTime } from './levels.js';

export const SCORE = { clean: 30, arrange: 30, deliver: 10, build: 30 };

export class LevelState {
  constructor(level) {
    this.level = level;
    this.zones = level.zones.map((cfg) => ({
      id: cfg.id,
      cfg,
      name: cfg.name,
      material: cfg.material,
      blocks: zoneBlockCount(cfg),
      workTime: zoneWorkTime(cfg),
      boundMaterialId: null,
      progress: 0, // 0..1，含当前块部分进度
      constructionDone: false,
      complete: false,
    }));
    this.trash = level.trash.map((cfg) => ({
      id: cfg.id,
      cfg,
      zone: cfg.zone,
      name: TRASH_KINDS[cfg.kind].name,
      state: 'loose', // loose | held | loaded
      x: cfg.x,
      z: cfg.z,
      rot: cfg.rot || 0,
    }));
    this.furniture = level.furniture.map((cfg) => ({
      id: cfg.id,
      cfg,
      zone: cfg.zone,
      kind: cfg.kind,
      name: FURNITURE_KINDS[cfg.kind].name,
      state: 'loose', // loose | held | placed
      x: cfg.start.x,
      z: cfg.start.z,
      rot: cfg.start.rot || 0,
    }));
    this.materials = []; // 材料实例：{ id, styleId, type, state: held|loose|bound|returned, zoneId, x, z }
    this._nextMat = 1;
  }

  // —— 查询 ——
  zone(id) {
    return this.zones.find((z) => z.id === id);
  }
  trashOf(zoneId) {
    return this.trash.filter((t) => t.zone === zoneId);
  }
  furnitureOf(zoneId) {
    return this.furniture.filter((f) => f.zone === zoneId);
  }
  material(id) {
    return this.materials.find((m) => m.id === id);
  }
  zoneTrashCleared(zoneId) {
    return this.trashOf(zoneId).every((t) => t.state === 'loaded');
  }
  zoneDelivered(zoneId) {
    return !!this.zone(zoneId).boundMaterialId;
  }
  canConstruct(zoneId) {
    const z = this.zone(zoneId);
    if (z.constructionDone) return { ok: false, reason: 'done', text: '这里已经施工完成' };
    const trashOk = this.zoneTrashCleared(zoneId);
    const matOk = this.zoneDelivered(zoneId);
    if (!trashOk && !matOk) return { ok: false, reason: 'both', text: '先将对应旧物装车，并到车旁选择送来材料' };
    if (!trashOk) return { ok: false, reason: 'trash', text: '先将对应旧物装车' };
    if (!matOk) return { ok: false, reason: 'material', text: `到车旁选择并送来「${MATERIAL_STYLES[z.material].name}」` };
    return { ok: true };
  }
  targetOpen(furnitureId) {
    const f = this.furniture.find((x) => x.id === furnitureId);
    return this.zone(f.zone).constructionDone;
  }
  inField(excludeId = null) {
    return this.materials.filter((m) => (m.state === 'held' || m.state === 'loose') && m.id !== excludeId);
  }
  get inFieldCap() {
    // 已领取但未交付的在场上限：每区一份的总量
    return this.zones.length;
  }
  allDelivered() {
    return this.zones.every((z) => z.boundMaterialId);
  }
  undeliveredZonesNeeding(styleId) {
    return this.zones.filter((z) => !z.boundMaterialId && z.material === styleId);
  }
  styleNeeded(styleId) {
    return this.zones.some((z) => z.material === styleId);
  }

  // 材料架选项。excludeId：正在退换的手持材料（视为已退回后再判断）
  rackOptions(excludeId = null) {
    const all = this.allDelivered();
    const field = this.inField(excludeId);
    return this.level.rackStyles.map((styleId) => {
      const needZones = this.undeliveredZonesNeeding(styleId);
      const sameInField = field.filter((m) => m.styleId === styleId).length;
      let reason = null;
      if (all) reason = 'closed';
      else if (this.styleNeeded(styleId) && needZones.length === 0) reason = 'sentAll';
      else if (needZones.length > 0 && sameInField >= needZones.length) reason = 'enough';
      else if (field.length >= this.inFieldCap) reason = 'cap';
      return { styleId, available: !reason, reason };
    });
  }
  canTake(styleId, excludeId = null) {
    const opt = this.rackOptions(excludeId).find((o) => o.styleId === styleId);
    return !!opt && opt.available;
  }

  // —— 材料操作 ——
  takeMaterial(styleId) {
    if (!this.canTake(styleId)) return null;
    const m = {
      id: 'm' + this._nextMat++,
      styleId,
      type: MATERIAL_STYLES[styleId].type,
      state: 'held',
      zoneId: null,
      x: 0,
      z: 0,
    };
    this.materials.push(m);
    return m;
  }
  returnMaterial(mid) {
    const m = this.material(mid);
    if (!m || (m.state !== 'held' && m.state !== 'loose')) return false;
    m.state = 'returned';
    return true;
  }
  exchangeMaterial(mid, styleId) {
    const m = this.material(mid);
    if (!m || m.state !== 'held') return null;
    if (!this.canTake(styleId, mid)) return null;
    m.state = 'returned';
    return this.takeMaterial(styleId);
  }
  deliverCheck(mid, zoneId) {
    const m = this.material(mid);
    const z = this.zone(zoneId);
    if (!m || m.state !== 'held') return { ok: false, reason: 'invalid' };
    if (z.boundMaterialId) return { ok: false, reason: 'already', text: `${z.name}已收到材料，不需要更多` };
    if (m.styleId !== z.material) {
      return { ok: false, reason: 'wrong', text: `不符合图纸：需要「${MATERIAL_STYLES[z.material].name}」` };
    }
    return { ok: true };
  }
  deliver(mid, zoneId) {
    const chk = this.deliverCheck(mid, zoneId);
    if (!chk.ok) return chk;
    const m = this.material(mid);
    m.state = 'bound';
    m.zoneId = zoneId;
    this.zone(zoneId).boundMaterialId = mid;
    return { ok: true };
  }

  // —— 清运 ——
  loadTrash(tid) {
    const t = this.trash.find((x) => x.id === tid);
    if (!t || t.state === 'loaded') return false;
    t.state = 'loaded';
    return true;
  }

  // —— 施工 ——
  // 返回 { completedBlocks: [index...], constructionDone }
  addProgress(zoneId, dt) {
    const z = this.zone(zoneId);
    const res = { completedBlocks: [], constructionDone: false };
    if (!this.canConstruct(zoneId).ok) return res;
    const before = Math.floor(z.progress * z.blocks + 1e-9);
    z.progress = Math.min(1, z.progress + dt / z.workTime);
    const after = Math.floor(z.progress * z.blocks + 1e-9);
    for (let i = before; i < Math.min(after, z.blocks); i++) res.completedBlocks.push(i);
    if (z.progress >= 1) {
      z.progress = 1;
      z.constructionDone = true;
      res.constructionDone = true;
    }
    return res;
  }

  // —— 家具 ——
  placeFurniture(fid) {
    const f = this.furniture.find((x) => x.id === fid);
    if (!f || f.state === 'placed' || !this.targetOpen(fid)) return false;
    f.state = 'placed';
    f.x = f.cfg.target.x;
    f.z = f.cfg.target.z;
    f.rot = f.cfg.target.rot;
    return true;
  }

  // —— 区域完成 ——
  updateZones() {
    const newly = [];
    for (const z of this.zones) {
      if (z.complete) continue;
      const ok =
        this.zoneTrashCleared(z.id) &&
        z.boundMaterialId &&
        z.constructionDone &&
        this.furnitureOf(z.id).every((f) => f.state === 'placed');
      if (ok) {
        z.complete = true;
        newly.push(z.id);
      }
    }
    return newly;
  }
  allComplete() {
    return this.zones.every((z) => z.complete);
  }

  zoneStatus(zoneId) {
    const z = this.zone(zoneId);
    if (z.complete) return { key: 'complete', text: '已完工' };
    if (z.constructionDone) return { key: 'built', text: '施工完成' };
    if (z.boundMaterialId) return { key: 'arrived', text: '材料已到' };
    return { key: 'nomat', text: '未送料' };
  }

  // —— 计分 ——（内部保留精度，星级读取真实值）
  score() {
    const tTotal = this.trash.length;
    const fTotal = this.furniture.length;
    const zTotal = this.zones.length;
    const clean = tTotal ? (SCORE.clean * this.trash.filter((t) => t.state === 'loaded').length) / tTotal : SCORE.clean;
    const arrange = fTotal ? (SCORE.arrange * this.furniture.filter((f) => f.state === 'placed').length) / fTotal : SCORE.arrange;
    const deliver = (SCORE.deliver * this.zones.filter((z) => z.boundMaterialId).length) / zTotal;
    const build = (SCORE.build * this.zones.reduce((s, z) => s + z.progress, 0)) / zTotal;
    return { clean, arrange, deliver, build, renovate: deliver + build, total: clean + arrange + deliver + build };
  }
  stars() {
    if (this.allComplete()) return 3;
    return this.score().total >= 60 ? 2 : 1;
  }

  // 剩余任务（真实状态）
  remainingTasks() {
    const out = [];
    for (const z of this.zones) {
      for (const t of this.trashOf(z.id)) {
        if (t.state !== 'loaded') out.push({ kind: 'trash', zone: z.id, id: t.id, text: `${z.name}：${t.name}未装车` });
      }
      if (!z.boundMaterialId) {
        out.push({ kind: 'deliver', zone: z.id, id: z.id, text: `${MATERIAL_STYLES[z.material].name}还未送到${z.name}` });
      }
      if (!z.constructionDone) {
        const verb = MATERIAL_TYPES[MATERIAL_STYLES[z.material].type].verb;
        out.push({ kind: 'build', zone: z.id, id: z.id, text: `${z.name}还没${verb}完（${Math.floor(z.progress * 100)}%）` });
      }
      for (const f of this.furnitureOf(z.id)) {
        if (f.state !== 'placed') out.push({ kind: 'furniture', zone: z.id, id: f.id, text: `${f.name}还没归位到${z.name}` });
      }
    }
    return out;
  }

  // 一条最有帮助的提示
  hint() {
    const rem = this.remainingTasks();
    if (!rem.length) return '全部完工，干得漂亮！';
    const order = ['deliver', 'trash', 'build', 'furniture'];
    rem.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
    const r = rem[0];
    if (r.kind === 'trash') {
      const n = rem.filter((x) => x.kind === 'trash').length;
      return n > 1 ? `还有${n}组旧物没装车，装车才算清运完成` : r.text;
    }
    return r.text;
  }

  // 仅用于生成「最终效果」预览
  forceCompleteAll() {
    for (const t of this.trash) t.state = 'loaded';
    for (const z of this.zones) {
      const m = { id: 'm' + this._nextMat++, styleId: z.material, type: MATERIAL_STYLES[z.material].type, state: 'bound', zoneId: z.id, x: 0, z: 0 };
      this.materials.push(m);
      z.boundMaterialId = m.id;
      z.progress = 1;
      z.constructionDone = true;
    }
    for (const f of this.furniture) this.placeFurniture(f.id);
    this.updateZones();
  }
}
