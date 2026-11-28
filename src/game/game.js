// 单局会话：输入 → 交互判定 → 任务状态 → 表现与 HUD；计时、暂停嵌套与一次性结算。
import * as THREE from 'three';
import {
  ROOM, DOOR, YARD, DROP_ZONE, PICK_ZONE, TRUCK, RACK, RANGES,
  rectContains, rectCenter, expandRect, distToRect,
} from '../logic/constants.js';
import { zoneGeometry, furnitureFootprint, FURNITURE_KINDS } from '../logic/levels.js';
import { MATERIAL_STYLES, MATERIAL_TYPES } from '../logic/materials.js';
import { LevelState } from '../logic/state.js';
import { PauseManager } from '../logic/pause.js';
import { World } from '../render/world.js';
import { CameraRig } from './camera.js';
import { Player, staticColliders } from './player.js';
import { sfx } from './audio.js';

const WORK_YAW = 0.3;
const WORK_PITCH = THREE.MathUtils.degToRad(54);
const BUILD_CANCEL_MAG = 0.5; // 摇杆超过此幅度视为有效移动，中断施工

export class Game {
  constructor({ renderer, level, ui, labels, save }) {
    this.renderer = renderer;
    this.level = level;
    this.ui = ui;
    this.labels = labels;
    this.save = save;
    this.state = new LevelState(level);
    this.pause = new PauseManager();
    this.world = new World(level, this.state, labels);
    this.player = new Player(level.spawn);
    this.camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.5, 200);
    this.camRig = new CameraRig(this.camera, this.world.workTarget, { yaw: WORK_YAW, pitch: WORK_PITCH });
    this.camRig.onReturned = () => this.pause.remove('camera');
    this.zoneGeo = new Map(level.zones.map((z) => [z.id, zoneGeometry(z)]));
    this.colliders = staticColliders();
    this.held = null; // { kind: 'trash'|'material'|'furniture', id }
    this.target = null;
    this.building = null;
    this.panel = null;
    this.status = 'briefing';
    this.settled = false;
    this.timeLeft = level.timeLimit ?? null;
    this.elapsed = 0; // 不含暂停的挑战用时
    this.realPlay = 0; // 实际游玩时长（含暂停，供测试分析）
    this.lastTick = null;
    this.tutorialFlags = { viewed: false, viewPromptAt: null };
    this.pause.add('briefing');
    this.pause.onChange((p) => this.ui.hud.setPaused(p));
    this._lastRemainingKey = '';
    this.world.player.position.set(this.player.x, 0, this.player.z);
    this.world.player.rotation.y = this.player.facing;
  }

  // ———————————————————— 生命周期 ————————————————————
  resize(w, h) {
    this.viewW = w;
    this.viewH = h;
    const panelW = h <= 480 ? 178 : 200;
    this.camRig.fit(this.world.boundsPoints, w / h, {
      x0: Math.max(-0.75, Math.min(-0.45, -1 + (2 * panelW) / w)),
      x1: 0.97,
      y0: -0.94,
      y1: 1 - (2 * (h <= 480 ? 44 : 56)) / h,
    });
    this.world.snapWalls(this.camera.position);
  }

  // 生成同机位的「当前旧屋」与「最终效果」图
  prepareImages() {
    const finalState = new LevelState(this.level);
    finalState.forceCompleteAll();
    const fw = new World(this.level, finalState, null);
    const dummy = { x: this.level.spawn.x, z: this.level.spawn.z, facing: -Math.PI / 2, moving: false, walkPhase: 0 };
    fw.player.position.set(dummy.x, 0, dummy.z);
    fw.player.rotation.y = dummy.facing;
    fw.syncAllInstant(dummy);
    this.finalImage = this.capture(fw);
    fw.dispose();
    this.beforeImage = this.capture(this.world);
  }

  capture(world) {
    const cam = this.camera.clone();
    this.camRig.poseTo(this.camRig.work, cam);
    cam.updateProjectionMatrix();
    world.snapWalls(cam.position);
    world.update(0, 0, null, this.player);
    this.renderer.render(world.scene, cam);
    // 裁出场景区域（同一固定工作机位），让前后对比图聚焦房屋
    const src = this.renderer.domElement;
    const v = new THREE.Vector3();
    let x0 = 1, x1 = -1, y0 = 1, y1 = -1;
    for (const p of world.boundsPoints) {
      v.copy(p).project(cam);
      x0 = Math.min(x0, v.x);
      x1 = Math.max(x1, v.x);
      y0 = Math.min(y0, v.y);
      y1 = Math.max(y1, v.y);
    }
    const m = 0.04;
    const sx = Math.max(0, ((x0 - m) * 0.5 + 0.5) * src.width);
    const ex = Math.min(src.width, ((x1 + m) * 0.5 + 0.5) * src.width);
    const sy = Math.max(0, (1 - ((y1 + m) * 0.5 + 0.5)) * src.height);
    const ey = Math.min(src.height, (1 - ((y0 - m) * 0.5 + 0.5)) * src.height);
    const c = document.createElement('canvas');
    c.width = 720;
    c.height = Math.round((720 * (ey - sy)) / (ex - sx));
    c.getContext('2d').drawImage(src, sx, sy, ex - sx, ey - sy, 0, 0, c.width, c.height);
    world.snapWalls(this.camera.position);
    return c.toDataURL('image/jpeg', 0.86);
  }

  begin() {
    this.status = 'playing';
    this.pause.remove('briefing');
    this.ui.hud.show(this);
    this._refreshHud(true);
    if (this.level.tutorial) {
      this.ui.hud.guide('走到墙边旧物旁，点右下角交互键拿起（一次拿一件）');
    } else {
      this.ui.hud.toast('拖动场景空白处可旋转查看，松手回到工作视角', 'info', 3600);
    }
  }

  dispose() {
    sfx.stopAllLoops();
    this.labels.clear();
    this.world.dispose();
  }

  // ———————————————————— 输入接口 ————————————————————
  canWork() {
    return this.status === 'playing' && !this.settled && this.camRig.isWork && !this.pause.paused && !this.panel;
  }
  canView() {
    return this.status === 'playing' && !this.settled && this.camRig.isWork && !this.pause.paused && !this.panel;
  }
  onViewStart() {
    if (!this.canView()) return false;
    if (!this.camRig.beginView()) return false;
    this.pause.add('camera');
    this.input.interruptWork();
    this.stopBuilding();
    this.tutorialFlags.viewed = true;
    this.ui.hud.setViewing(true);
    return true;
  }
  onViewDrag(dx, dy) {
    this.camRig.drag(dx, dy);
  }
  onViewEnd() {
    this.camRig.endView();
    this.ui.hud.setViewing(false);
  }
  // 切后台、打开图纸、触摸取消：清理查看手势并恢复原工作姿态
  forceCameraHome() {
    this.input.cancelView();
    if (!this.camRig.isWork) this.camRig.snapBack();
    this.ui.hud.setViewing(false);
  }

  onBackground(hidden) {
    if (hidden) {
      this.forceCameraHome();
      this.input.interruptWork();
      this.stopBuilding();
      this.pause.add('background');
      sfx.suspend();
    } else {
      this.pause.remove('background');
      sfx.resume();
    }
  }

  openBlueprint() {
    if (this.status !== 'playing' || this.settled || this.pause.has('blueprint') || this.pause.has('menu')) return;
    this.forceCameraHome();
    this.input.interruptWork();
    this.stopBuilding();
    this.pause.add('blueprint');
    sfx.play('panel');
    this.ui.blueprint.open(this, () => {
      this.pause.remove('blueprint');
    });
  }

  openMenu() {
    if (this.status !== 'playing' || this.settled || this.pause.has('menu')) return;
    this.forceCameraHome();
    this.input.interruptWork();
    this.stopBuilding();
    this.pause.add('menu');
    sfx.play('panel');
    this.ui.menu.open({
      onResume: () => this.pause.remove('menu'),
      onUnstuck: () => {
        this.unstuck();
        this.pause.remove('menu');
      },
      onRestart: () => this.onRestart && this.onRestart(),
      onExit: () => this.onExit && this.onExit(),
    });
  }

  onActDown() {
    if (!this.canWork()) return;
    sfx.unlock();
    const t = this.target; // 按下确认目标
    if (!t) return;
    this._doAction(t);
  }

  onActUp() {
    if (this.building) this.stopBuilding();
  }

  // ———————————————————— 主循环 ————————————————————
  update(realDt) {
    this.camRig.update(realDt);
    const simRunning = this.status === 'playing' && !this.pause.paused;
    let simDt = simRunning ? realDt : 0;
    if (this.status === 'ending') simDt = realDt; // 结算演出
    if (this.status === 'playing') this.realPlay += realDt;

    if (simRunning && !this.settled) {
      // 截止时间内的输入与任务更新
      let dt = simDt;
      if (this.timeLeft !== null) dt = Math.min(dt, Math.max(0, this.timeLeft));
      this._simulate(dt);
      this.elapsed += dt;
      if (this.timeLeft !== null) this.timeLeft -= dt;
      // 先检查全任务完成，再检查归零，结算只发生一次
      if (this.state.allComplete()) this.settle('complete');
      else if (this.timeLeft !== null && this.timeLeft <= 1e-6) {
        this.timeLeft = 0;
        this.settle('timeout');
      }
      this._refreshHud(false);
    }

    this.player.animate(this.world.player, simDt, {
      carrying: this.held ? (this.held.kind === 'material' ? 'shoulder' : 'big') : null,
      building: !!this.building,
      tool: this.building ? this.state.zone(this.building).cfg.kind === 'wall' ? 'paint' : 'tile' : null,
    });
    this.world.update(simDt, realDt, this.camera, this.player);
    this.labels.update(this.camera, this.viewW, this.viewH);
  }

  render() {
    this.renderer.render(this.world.scene, this.camera);
  }

  _simulate(dt) {
    // 移动（选料面板打开时角色停止工作）
    let mv = this.panel ? { x: 0, y: 0, mag: 0 } : this.input.moveVector();
    if (this._auto && !this.panel) mv = this._autoVector();
    if (this.building) {
      if (mv.mag > BUILD_CANCEL_MAG) this.stopBuilding();
      else mv = { x: 0, y: 0, mag: 0 }; // 施工时站定，摇杆微抖不取消
    }
    const dir = this.camRig.screenToWorld(mv.x, mv.y);
    const dl = Math.hypot(dir.x, dir.z) || 1;
    this.player.move({ x: dir.x / dl, z: dir.z / dl }, mv.mag, dt, this.colliders);

    // 施工推进
    if (this.building) {
      const zid = this.building;
      const geo = this.zoneGeo.get(zid);
      if (!rectContains(geo.workArea, this.player.x, this.player.z, 0.15)) {
        this.stopBuilding();
      } else {
        const face = geo.faceAngle ?? Math.atan2(geo.anchor.x - this.player.x, geo.anchor.z - this.player.z);
        this.player.faceTo(face, dt);
        const res = this.state.addProgress(zid, dt);
        const z = this.state.zone(zid);
        for (const idx of res.completedBlocks) {
          this.world.fxBlockDone(zid, idx);
          sfx.play(z.cfg.kind === 'wall' ? 'block' : 'tile');
        }
        if (res.constructionDone) {
          this.world.fxConstructionDone(zid);
          sfx.play('zone');
          const f = this.state.furnitureOf(zid)[0];
          const verb = MATERIAL_TYPES[MATERIAL_STYLES[z.material].type].verb;
          this.ui.hud.toast(`${z.name}${verb}完成！${f ? `${f.name}位已开放` : ''}`, 'good');
          this.stopBuilding();
        }
      }
    }

    // 区域完成
    for (const zid of this.state.updateZones()) {
      this.world.fxZoneComplete(zid);
      sfx.play('zone');
      const z = this.state.zone(zid);
      this.ui.hud.toast(`✨ ${z.id} ${z.name} 完工！`, 'good', 2000);
    }

    // 目标选择（唯一高亮）
    this._updateTarget();
    this._updateArrows();
    if (this.level.tutorial) this._updateTutorial();
  }

  // 调试自动寻路（仅供自动化测试；沿路径点直线行走，转换为摇杆输入）
  autoWalk(points) {
    this._auto = points.map((p) => ({ ...p }));
  }
  _autoVector() {
    const p = this._auto[0];
    const dx = p.x - this.player.x;
    const dz = p.z - this.player.z;
    const d = Math.hypot(dx, dz);
    if (d < (p.tol ?? 0.15)) {
      this._auto.shift();
      if (!this._auto.length) this._auto = null;
      return { x: 0, y: 0, mag: 0 };
    }
    const yaw = this.camRig.work.yaw;
    const jx = (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / d;
    const jy = (-dx * Math.sin(yaw) - dz * Math.cos(yaw)) / d;
    const mag = Math.min(1, 0.35 + d);
    return { x: jx, y: jy, mag };
  }

  // ———————————————————— 交互判定 ————————————————————
  _faceScore(d, tx, tz) {
    const ax = tx - this.player.x;
    const az = tz - this.player.z;
    const len = Math.hypot(ax, az) || 1;
    const cos = (Math.sin(this.player.facing) * ax + Math.cos(this.player.facing) * az) / len;
    return d * (1 + 0.45 * (1 - cos));
  }

  _furnitureDist(f) {
    const k = FURNITURE_KINDS[f.kind];
    const dx = this.player.x - f.x;
    const dz = this.player.z - f.z;
    const c = Math.cos(-f.rot);
    const s = Math.sin(-f.rot);
    const lx = dx * c + dz * s;
    const lz = -dx * s + dz * c;
    const ex = Math.max(Math.abs(lx) - k.w / 2, 0);
    const ez = Math.max(Math.abs(lz) - k.d / 2, 0);
    return Math.hypot(ex, ez);
  }

  _candidates() {
    const P = this.player;
    const st = this.state;
    const out = [];
    const inDrop = rectContains(DROP_ZONE, P.x, P.z, 0.35);
    const inPick = rectContains(PICK_ZONE, P.x, P.z, 0.35);
    if (!this.held) {
      for (const t of st.trash) {
        if (t.state !== 'loose') continue;
        const d = Math.hypot(t.x - P.x, t.z - P.z);
        if (d < RANGES.pick + 0.2) out.push({ type: 'pickTrash', id: t.id, score: this._faceScore(d, t.x, t.z), pos: { x: t.x, z: t.z } });
      }
      for (const m of st.materials) {
        if (m.state !== 'loose') continue;
        const d = Math.hypot(m.x - P.x, m.z - P.z);
        if (d < RANGES.pick) out.push({ type: 'pickMaterial', id: m.id, score: this._faceScore(d, m.x, m.z), pos: { x: m.x, z: m.z } });
      }
      for (const f of st.furniture) {
        if (f.state !== 'loose') continue;
        const d = this._furnitureDist(f);
        if (d < 0.9) out.push({ type: 'pickFurniture', id: f.id, score: this._faceScore(d + 0.25, f.x, f.z), pos: { x: f.x, z: f.z } });
      }
      if (inPick) out.push({ type: 'rack', score: 0.3, pos: rectCenter(PICK_ZONE) });
      for (const z of st.zones) {
        if (z.constructionDone) continue;
        const geo = this.zoneGeo.get(z.id);
        if (rectContains(geo.workArea, P.x, P.z)) {
          const ok = st.canConstruct(z.id).ok;
          out.push({ type: 'build', id: z.id, score: ok ? 0.45 : 3.0, pos: geo.anchor });
        }
      }
      if (inDrop) out.push({ type: 'hint', id: 'emptyTruck', score: 2.5, text: '空手无需装车', short: '车尾装车区', pos: rectCenter(DROP_ZONE) });
    } else if (this.held.kind === 'trash') {
      if (inDrop) out.push({ type: 'loadTrash', id: this.held.id, score: 0, pos: rectCenter(DROP_ZONE) });
      else if (inPick) out.push({ type: 'hint', id: 'rackNoTrash', score: 0.1, bad: true, text: '材料架不收垃圾，请到车尾黄色区域装车', short: '材料架不收垃圾', pos: rectCenter(PICK_ZONE) });
      else out.push({ type: 'drop', score: 9 });
    } else if (this.held.kind === 'material') {
      const m = st.material(this.held.id);
      if (inPick) out.push({ type: 'rackReturn', id: m.id, score: 0, pos: rectCenter(PICK_ZONE) });
      for (const z of st.zones) {
        const s = z.cfg.slot;
        const d = Math.hypot(s.x - P.x, s.z - P.z);
        if (d < RANGES.slot) {
          const chk = st.deliverCheck(m.id, z.id);
          if (chk.ok) out.push({ type: 'deliver', id: z.id, score: d * 0.5, pos: s });
          else out.push({ type: 'wrongDeliver', id: z.id, score: d * 0.5 + 0.2, bad: true, text: chk.text, short: chk.reason === 'already' ? '已收到材料' : '不符合图纸', pos: s });
        }
      }
      if (inDrop) out.push({ type: 'hint', id: 'truckNoMat', score: 0.2, bad: true, text: '垃圾车不收材料，材料请送到屋内材料托盘', short: '垃圾车不收材料', pos: rectCenter(DROP_ZONE) });
      out.push({ type: 'drop', score: 9 });
    } else if (this.held.kind === 'furniture') {
      const f = st.furniture.find((x) => x.id === this.held.id);
      for (const g of st.furniture) {
        if (g.state === 'placed') continue;
        const fp = furnitureFootprint(g.kind, g.cfg.target.x, g.cfg.target.z, g.cfg.target.rot);
        const d = distToRect(fp, P.x, P.z);
        if (d > 1.0) continue;
        const c = rectCenter(fp);
        if (g.id === f.id) {
          if (st.targetOpen(f.id)) out.push({ type: 'place', id: f.id, score: d * 0.5, pos: c, radius: 1.1 });
          else {
            const z = st.zone(f.zone);
            const verb = MATERIAL_TYPES[MATERIAL_STYLES[z.material].type].verb;
            out.push({ type: 'hint', id: 'locked_' + f.id, score: d * 0.5 + 0.1, bad: true, text: `${z.name}${verb}完成后，${f.name}才能归位`, short: '施工后才能归位', pos: c, radius: 1.1 });
          }
        } else if (g.id !== f.id) {
          out.push({ type: 'hint', id: 'other_' + g.id, score: d * 0.5 + 0.6, bad: true, text: `这里是${g.name}的位置`, short: `这是${g.name}位`, pos: c, radius: 1.1 });
        }
      }
      out.push({ type: 'drop', score: 9 });
    }
    return out;
  }

  _updateTarget() {
    const cands = this._candidates();
    cands.sort((a, b) => a.score - b.score);
    let best = cands[0] || null;
    const prev = this.target;
    // 目标切换采用适度迟滞
    if (prev && best && !(prev.type === best.type && prev.id === best.id)) {
      const still = cands.find((c) => c.type === prev.type && c.id === prev.id);
      if (still && still.score <= best.score + 0.3) best = still;
    }
    this.target = best;
    this._applyHighlight(best);
    this._updateActionLabel(best);
  }

  _applyHighlight(t) {
    if (!t || t.type === 'drop') {
      this.world.setHighlight(null);
      this.labels.set('focus', { visible: false });
      return;
    }
    let object = null;
    let radius = 0.75;
    if (t.type === 'pickTrash') object = this.world.views.trash.get(t.id);
    else if (t.type === 'pickMaterial') {
      object = this.world.views.material.get(t.id);
      radius = 0.5;
    } else if (t.type === 'pickFurniture') {
      object = this.world.views.furniture.get(t.id);
      radius = 1.2;
    } else if (t.type === 'rack' || t.type === 'rackReturn') {
      object = this.world.rack;
      radius = 1.1;
    } else if (t.type === 'loadTrash') {
      object = this.world.truck;
      radius = 1.0;
    } else if (t.type === 'deliver' || t.type === 'wrongDeliver') {
      object = this.world.zoneViews.get(t.id).slot;
      radius = 0.7;
    } else if (t.type === 'build') {
      radius = 1.2;
    } else if (t.radius) radius = t.radius;
    this.world.setHighlight({ object, pos: t.pos, radius, bad: !!t.bad });
  }

  _actionInfo(t) {
    if (!t) return { label: '', mode: 'idle' };
    const st = this.state;
    switch (t.type) {
      case 'pickTrash':
        return { label: `拿起\n${st.trash.find((x) => x.id === t.id).name}`, mode: 'tap' };
      case 'pickMaterial':
        return { label: `拿起\n${MATERIAL_STYLES[st.material(t.id).styleId].name}`, mode: 'tap' };
      case 'pickFurniture':
        return { label: `搬起\n${st.furniture.find((x) => x.id === t.id).name}`, mode: 'tap' };
      case 'rack':
        return st.allDelivered() ? { label: '材料\n已送齐', mode: 'bad' } : { label: '选料', mode: 'tap' };
      case 'build': {
        const z = st.zone(t.id);
        const chk = st.canConstruct(t.id);
        const verb = MATERIAL_TYPES[MATERIAL_STYLES[z.material].type].verb;
        if (chk.ok) return { label: `按住\n${verb}`, mode: 'hold' };
        return { label: chk.reason === 'material' ? '缺材料' : chk.reason === 'both' ? '先清运\n再送料' : '先清运', mode: 'bad' };
      }
      case 'loadTrash':
        return { label: '装车', mode: 'tap' };
      case 'drop':
        return { label: '放下', mode: 'tap' };
      case 'rackReturn':
        return { label: '退回\n更换', mode: 'tap' };
      case 'deliver':
        return { label: '交付\n材料', mode: 'tap' };
      case 'wrongDeliver':
        return { label: t.short, mode: 'bad' };
      case 'place':
        return { label: '归位', mode: 'tap' };
      case 'hint':
        return { label: t.short, mode: 'bad' };
      default:
        return { label: '', mode: 'idle' };
    }
  }

  _updateActionLabel(t) {
    const info = this.building ? { label: '施工中…', mode: 'holding' } : this._actionInfo(t);
    this.ui.hud.setAction(info.label, info.mode);
  }

  _doAction(t) {
    const st = this.state;
    const P = this.player;
    switch (t.type) {
      case 'pickTrash': {
        const tr = st.trash.find((x) => x.id === t.id);
        tr.state = 'held';
        this.held = { kind: 'trash', id: tr.id };
        sfx.play('pick');
        this.world.fxPick(tr);
        break;
      }
      case 'pickMaterial': {
        const m = st.material(t.id);
        m.state = 'held';
        this.held = { kind: 'material', id: m.id };
        sfx.play('pick');
        break;
      }
      case 'pickFurniture': {
        const f = st.furniture.find((x) => x.id === t.id);
        f.state = 'held';
        this.held = { kind: 'furniture', id: f.id };
        sfx.play('pick');
        this.world.fxPick(f);
        break;
      }
      case 'rack':
        if (st.allDelivered()) {
          this.ui.hud.toast('所有区域的材料都已送齐', 'info');
          sfx.play('hint');
        } else this.openPanel('pick');
        break;
      case 'rackReturn':
        this.openPanel('exchange');
        break;
      case 'build': {
        const chk = st.canConstruct(t.id);
        if (!chk.ok) {
          this.ui.hud.toast(chk.text, 'bad');
          sfx.play('error');
        } else this.startBuilding(t.id);
        break;
      }
      case 'loadTrash': {
        const tr = st.trash.find((x) => x.id === t.id);
        st.loadTrash(tr.id);
        this.held = null;
        const view = this.world.views.trash.get(tr.id);
        view.visible = true;
        const to = new THREE.Vector3(TRUCK.x0 + 1.2, 1.1, (TRUCK.z0 + TRUCK.z1) / 2);
        this.world.fly(view, to, {
          dur: 0.28, arc: 0.9, scaleTo: 0.6,
          done: () => {
            view.visible = false;
            view.scale.setScalar(1);
            this.world.fxTruckLoad(tr);
          },
        });
        sfx.play('truck');
        const z = st.zone(tr.zone);
        const left = st.trashOf(tr.zone).filter((x) => x.state !== 'loaded').length;
        this.ui.hud.toast(left ? `${tr.name}已装车（${z.name}还剩${left}组）` : `${z.name}旧物清运完成`, 'good', 1400);
        break;
      }
      case 'drop':
        this.dropHeld();
        break;
      case 'deliver': {
        const m = st.material(this.held.id);
        const res = st.deliver(m.id, t.id);
        if (!res.ok) break;
        this.held = null;
        const v = this.world.zoneViews.get(t.id);
        const g = this.world.views.material.get(m.id);
        this.world.fly(g, new THREE.Vector3(v.slot.position.x, 0.08, v.slot.position.z), {
          dur: 0.22, arc: 0.4, rotTo: 0, scaleTo: 1,
          done: () => this.world.fxMaterialToSlot(t.id),
        });
        sfx.play('tray');
        const z = st.zone(t.id);
        const chk = st.canConstruct(t.id);
        this.ui.hud.toast(chk.ok ? `材料已到：${z.name}，空手按住交互键施工` : `材料已到：${z.name}（${chk.text}）`, 'good', 1800);
        break;
      }
      case 'wrongDeliver':
      case 'hint':
        this.ui.hud.toast(t.text, t.bad ? 'bad' : 'info');
        sfx.play(t.bad ? 'error' : 'hint');
        break;
      case 'place': {
        const f = st.furniture.find((x) => x.id === t.id);
        if (!st.placeFurniture(f.id)) break;
        this.held = null;
        const g = this.world.views.furniture.get(f.id);
        this.world.fly(g, new THREE.Vector3(f.x, 0, f.z), {
          dur: 0.3, arc: 0.35, rotTo: f.rot,
          done: () => {
            this.world.fxFurniturePlaced(f.id);
            // 落位轻弹
            this.world.tween(0.25, (k) => g.scale.set(1 + Math.sin(k * Math.PI) * 0.06, 1 - Math.sin(k * Math.PI) * 0.08, 1 + Math.sin(k * Math.PI) * 0.06), () => g.scale.set(1, 1, 1));
          },
        });
        sfx.play('snap');
        this.colliders.push(furnitureFootprint(f.kind, f.x, f.z, f.rot));
        P.resolve(this.colliders);
        break;
      }
    }
  }

  // ———————————————————— 施工 ————————————————————
  startBuilding(zid) {
    this.building = zid;
    this.world.setBuilding(zid);
    const z = this.state.zone(zid);
    sfx.startLoop(z.cfg.kind === 'wall' ? 'paint' : 'tile');
    this.player.buildAnim = 0;
    // 按下立即有局部变化
    this.state.addProgress(zid, 0.03);
  }

  stopBuilding() {
    if (!this.building) return;
    this.building = null;
    this.world.setBuilding(null);
    sfx.stopLoop('paint');
    sfx.stopLoop('tile');
  }

  // ———————————————————— 放下与脱困 ————————————————————
  _noDropRects() {
    if (this._noDrop) return this._noDrop;
    const r = [];
    for (const z of this.level.zones) {
      r.push(this.zoneGeo.get(z.id).buildArea);
      r.push(expandRect({ x0: z.slot.x, x1: z.slot.x, z0: z.slot.z, z1: z.slot.z }, 0.6));
    }
    for (const f of this.level.furniture) r.push(expandRect(furnitureFootprint(f.kind, f.target.x, f.target.z, f.target.rot), 0.2));
    r.push(expandRect(DROP_ZONE, 0.2), expandRect(PICK_ZONE, 0.2), expandRect(TRUCK, 0.4), expandRect(RACK, 0.4));
    r.push({ x0: ROOM.x1 - 0.9, x1: ROOM.x1 + 1.0, z0: DOOR.z0 - 0.2, z1: DOOR.z1 + 0.2 });
    this._noDrop = r;
    return r;
  }

  _itemRadius(kind, id) {
    if (kind === 'material') return 0.32;
    if (kind === 'trash') return 0.45;
    const f = this.state.furniture.find((x) => x.id === id);
    const k = FURNITURE_KINDS[f.kind];
    return Math.max(k.w, k.d) * 0.5;
  }

  _dropValid(x, z, rad, selfId) {
    const inRoom = rectContains(ROOM, x, z, -rad - 0.05);
    const inYard = rectContains({ x0: ROOM.x1 + 0.3, x1: YARD.x1, z0: YARD.z0, z1: YARD.z1 }, x, z, -rad - 0.05);
    if (!inRoom && !inYard) return false;
    for (const r of this._noDropRects()) if (distToRect(r, x, z) < rad * 0.55) return false;
    for (const c of this.colliders) if (distToRect(c, x, z) < rad * 0.8) return false;
    const st = this.state;
    for (const t of st.trash) if (t.state === 'loose' && t.id !== selfId && Math.hypot(t.x - x, t.z - z) < rad + 0.4) return false;
    for (const m of st.materials) if (m.state === 'loose' && m.id !== selfId && Math.hypot(m.x - x, m.z - z) < rad + 0.3) return false;
    for (const f of st.furniture) {
      if (f.state !== 'loose' || f.id === selfId) continue;
      const k = FURNITURE_KINDS[f.kind];
      if (Math.hypot(f.x - x, f.z - z) < rad + Math.max(k.w, k.d) * 0.45) return false;
    }
    return true;
  }

  findDropSpot(kind, id) {
    const P = this.player;
    const rad = this._itemRadius(kind, id);
    const fx = Math.sin(P.facing);
    const fz = Math.cos(P.facing);
    // 放在身前：家具按自身进深计算，放下后可立即重新拿起
    const fwd = kind === 'furniture' ? 0.42 + FURNITURE_KINDS[this.state.furniture.find((x) => x.id === id).kind].d / 2 : 0.4 + rad * 0.6;
    const base = { x: P.x + fx * fwd, z: P.z + fz * fwd };
    if (this._dropValid(base.x, base.z, rad, id)) return base;
    let best = null;
    let bestD = Infinity;
    for (let r = 0.35; r <= 3.2; r += 0.35) {
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        const x = base.x + Math.cos(a) * r;
        const z = base.z + Math.sin(a) * r;
        if (!this._dropValid(x, z, rad, id)) continue;
        const d = Math.hypot(x - base.x, z - base.z) + Math.hypot(x - P.x, z - P.z) * 0.3;
        if (d < bestD) {
          bestD = d;
          best = { x, z };
        }
      }
      if (best) return best;
    }
    return null;
  }

  dropHeld() {
    if (!this.held) return;
    const { kind, id } = this.held;
    const spot = this.findDropSpot(kind, id);
    if (!spot) {
      this.ui.hud.toast('这里放不下，换个空地', 'bad');
      sfx.play('error');
      return;
    }
    const st = this.state;
    const obj = kind === 'trash' ? st.trash.find((x) => x.id === id) : kind === 'material' ? st.material(id) : st.furniture.find((x) => x.id === id);
    obj.state = 'loose';
    obj.x = spot.x;
    obj.z = spot.z;
    obj.rot = this.player.facing;
    this.held = null;
    const view = kind === 'trash' ? this.world.views.trash.get(id) : kind === 'material' ? this.world.views.material.get(id) : this.world.views.furniture.get(id);
    if (view) this.world.fly(view, new THREE.Vector3(spot.x, 0, spot.z), { dur: 0.2, arc: 0.25, rotTo: obj.rot, scaleTo: 1 });
    sfx.play('drop');
    if (kind === 'trash') this.ui.hud.toast('临时放下不算清运，装车才算', 'info', 1400);
  }

  // 免费脱困：保持物品类型和任务状态，不复制物品
  unstuck() {
    this.stopBuilding();
    this.player.x = this.level.spawn.x;
    this.player.z = this.level.spawn.z;
    this.player.facing = -Math.PI / 2;
    this.player.resolve(this.colliders);
    const st = this.state;
    const fix = (obj, kind) => {
      if (obj.state !== 'loose') return;
      const rad = this._itemRadius(kind, obj.id);
      const inRoom = rectContains(ROOM, obj.x, obj.z, -0.1);
      const inYard = rectContains(YARD, obj.x, obj.z, -0.1);
      if (inRoom || inYard) return;
      for (let r = 0.5; r < 6; r += 0.5) {
        for (let i = 0; i < 16; i++) {
          const x = this.level.spawn.x - 1.5 + Math.cos((i / 16) * Math.PI * 2) * r;
          const z = this.level.spawn.z + Math.sin((i / 16) * Math.PI * 2) * r;
          if (this._dropValid(x, z, rad, obj.id)) {
            obj.x = x;
            obj.z = z;
            return;
          }
        }
      }
    };
    st.trash.forEach((t) => fix(t, 'trash'));
    st.materials.forEach((m) => fix(m, 'material'));
    st.furniture.forEach((f) => fix(f, 'furniture'));
    this.ui.hud.toast('已回到门口，手上的东西和进度都保留', 'info');
  }

  // ———————————————————— 选料面板 ————————————————————
  openPanel(mode) {
    this.panel = { mode };
    this.input.interruptWork();
    this.stopBuilding();
    sfx.play('panel');
    const refresh = () => {
      if (!this.panel) return;
      const heldId = this.held && this.held.kind === 'material' ? this.held.id : null;
      this.ui.materialPanel.render({
        mode: this.panel.mode,
        options: this.state.rackOptions(mode === 'exchange' ? heldId : null),
        heldStyle: heldId ? this.state.material(heldId).styleId : null,
        state: this.state,
      });
    };
    this.ui.materialPanel.open({
      onPick: (styleId) => this._panelPick(styleId),
      onReturn: () => this._panelReturn(),
      onCancel: () => this.closePanel(),
      onBlueprint: () => {
        this.openBlueprintFromPanel(refresh);
      },
    });
    refresh();
  }

  openBlueprintFromPanel(refresh) {
    if (this.pause.has('blueprint')) return;
    this.pause.add('blueprint');
    sfx.play('panel');
    this.ui.blueprint.open(this, () => {
      this.pause.remove('blueprint');
      refresh();
    });
  }

  _panelAccepting() {
    // 时间耗尽或已结算时不生成材料
    return this.panel && !this.settled && this.status === 'playing' && !this.pause.has('blueprint');
  }

  _panelPick(styleId) {
    if (!this._panelAccepting()) return;
    const st = this.state;
    let m = null;
    if (this.panel.mode === 'exchange' && this.held && this.held.kind === 'material') {
      m = st.exchangeMaterial(this.held.id, styleId);
      if (m) this.world.removeMaterialView(this.held.id);
    } else if (!this.held) {
      m = st.takeMaterial(styleId);
    }
    if (!m) {
      sfx.play('error');
      return;
    }
    this.held = { kind: 'material', id: m.id };
    sfx.play('pick');
    this.closePanel();
    const s = MATERIAL_STYLES[styleId];
    this.ui.hud.toast(`拿到「${s.name}」，搬回屋内对应材料托盘`, 'info', 1600);
  }

  _panelReturn() {
    if (!this._panelAccepting()) return;
    if (!this.held || this.held.kind !== 'material') return;
    this.state.returnMaterial(this.held.id);
    this.world.removeMaterialView(this.held.id);
    this.held = null;
    sfx.play('drop');
    this.closePanel();
    this.ui.hud.toast('已退回材料架', 'info', 1200);
  }

  closePanel() {
    if (!this.panel) return;
    this.panel = null;
    this.ui.materialPanel.close();
  }

  // ———————————————————— 提示 ————————————————————
  _updateArrows() {
    const st = this.state;
    const rem = st.remainingTasks();
    const key = rem.map((r) => r.kind + r.id).join('|');
    if (rem.length === 0 || rem.length > 2 || this.level.tutorial) {
      this.world.setArrows([]);
      this._lastRemainingKey = key;
      return;
    }
    const pts = [];
    for (const r of rem) {
      if (r.kind === 'trash') {
        const t = st.trash.find((x) => x.id === r.id);
        if (t.state === 'held') pts.push({ ...rectCenter(DROP_ZONE), y: 1.2 });
        else pts.push({ x: t.x, z: t.z, y: 1.3 });
      } else if (r.kind === 'deliver') {
        const z = st.zone(r.zone);
        const heldOk = this.held && this.held.kind === 'material' && st.material(this.held.id).styleId === z.material;
        const loose = st.materials.find((m) => m.state === 'loose' && m.styleId === z.material);
        if (heldOk) pts.push({ x: z.cfg.slot.x, z: z.cfg.slot.z, y: 1.1 });
        else if (loose) pts.push({ x: loose.x, z: loose.z, y: 1.0 });
        else pts.push({ ...rectCenter(PICK_ZONE), y: 2.2 });
      } else if (r.kind === 'build') {
        const g = this.zoneGeo.get(r.zone);
        pts.push({ x: g.anchor.x, z: g.anchor.z, y: 1.6 });
      } else if (r.kind === 'furniture') {
        const f = st.furniture.find((x) => x.id === r.id);
        if (f.state === 'held') pts.push({ x: f.cfg.target.x, z: f.cfg.target.z, y: 1.3 });
        else pts.push({ x: f.x, z: f.z, y: 1.6 });
      }
    }
    this.world.setArrows(pts);
    if (key !== this._lastRemainingKey) {
      this._lastRemainingKey = key;
      this.ui.hud.toast(`最后${rem.length}项：${rem.map((r) => r.text).join('；')}`, 'info', 2600);
    }
  }

  _updateTutorial() {
    const st = this.state;
    const z = st.zones[0];
    const style = MATERIAL_STYLES[z.material];
    const flags = this.tutorialFlags;
    let text;
    const trashLeft = st.trashOf(z.id).filter((t) => t.state !== 'loaded').length;
    if (this.held?.kind === 'trash') text = '拿着旧物出门，走到回收车车尾的黄色区域，点交互键装车';
    else if (this.held?.kind === 'material') {
      text = st.material(this.held.id).styleId === z.material
        ? `把「${style.name}」搬回屋内，走到墙边的木托盘旁，点交互键交付`
        : '这不是图纸上的材料，回材料架点交互键可以免费更换';
    } else if (this.held?.kind === 'furniture') {
      text = z.constructionDone ? '把矮柜搬到黄色虚线位置，点交互键自动归位' : '刷完墙才能归位，可以先找空地放下';
    } else if (trashLeft > 0 && trashLeft < st.trashOf(z.id).length && !flags.viewed) {
      text = '小技巧：在场景空白处按住拖动可旋转查看，松手自动回到工作视角';
      if (flags.viewPromptAt === null) flags.viewPromptAt = this.elapsed;
      if (this.elapsed - flags.viewPromptAt > 7) flags.viewed = true;
    } else if (trashLeft > 0) text = `还有${trashLeft}组旧物：走到墙边旧物旁，点交互键拿起`;
    else if (!z.boundMaterialId) text = `出门到蓝色地垫的材料架，按图纸选「${style.name}」（太阳图标·横条纹）`;
    else if (!z.constructionDone) text = '空手站在墙前，按住交互键刷墙；松手会保留进度';
    else if (st.furnitureOf(z.id).some((f) => f.state !== 'placed')) text = '墙刷好了！把矮柜搬到墙前的黄色虚线位置归位';
    else text = '完工！';
    this.ui.hud.guide(text);
  }

  _refreshHud(force) {
    const hud = this.ui.hud;
    if (this.timeLeft !== null) {
      const t = Math.max(0, this.timeLeft);
      const s = Math.ceil(t);
      hud.setTimer(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, t <= 20);
      if (t <= 10 && t > 0 && this._lastTickSec !== s && !this.settled) {
        this._lastTickSec = s;
        sfx.play('tick');
      }
    } else {
      const s = Math.floor(this.elapsed);
      hud.setTimer(`用时 ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, false);
    }
    hud.setGoals(this.state, force);
  }

  // ———————————————————— 结算 ————————————————————
  settle(reason) {
    if (this.settled) return;
    this.settled = true;
    this.stopBuilding();
    this.closePanel();
    this.input.interruptWork();
    this.forceCameraHome();
    this.world.setHighlight(null);
    this.world.setArrows([]);
    this.ui.hud.setAction('', 'idle');
    this.ui.hud.guide(null);
    const st = this.state;
    const score = st.score();
    const stars = st.stars();
    const complete = st.allComplete();
    const time = complete ? this.elapsed : null;
    const rec = this.save.record(this.level.id, { stars, score: score.total, time, complete, tutorial: !!this.level.tutorial });
    this.result = {
      reason, score, stars, complete, time, elapsed: this.elapsed, realPlay: this.realPlay,
      remaining: st.remainingTasks(), hint: st.hint(), rec,
    };
    this.status = 'ending';
    if (complete) {
      sfx.play('complete');
      this.world.fxAllComplete();
      this.ui.hud.banner('整屋焕新！', 'good');
    } else {
      sfx.play('timeup');
      this.ui.hud.banner('时间到！', 'bad');
    }
    setTimeout(() => {
      this.result.before = this.beforeImage;
      this.result.after = this.capture(this.world);
      this.status = 'done';
      if (this.onSettled) this.onSettled(this.result);
    }, complete ? 1900 : 1300);
  }
}
