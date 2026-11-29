// 单局会话：输入 → 目标判定 → 任务状态 → 表现与 HUD；计时、暂停嵌套与一次性结算。
import * as THREE from 'three';
import {
  DROP_ZONE, PICK_ZONE, SPAWN, TRUCK, THROW, nearTruck, nearRack, PAINT, TILE, RANGES, rectContains, expandRect, distToRect, rectsOverlap,
} from '../logic/constants.js';
import { FURNITURE_KINDS, furnitureFootprint } from '../logic/levels.js';
import { MATERIAL_STYLES } from '../logic/materials.js';
import { LevelState } from '../logic/state.js';
import { PauseManager } from '../logic/pause.js';
import { tutorialHint } from '../logic/guide.js';
import { World } from '../render/world.js';
import { CameraRig } from './camera.js';
import { Player, nearestFreeSpot } from './player.js';
import { sfx } from './audio.js';
import { icon } from '../ui/icons.js';
import { fmtTime } from '../ui/ui.js';

// 玩具屋斜视角：从东南方向看，北墙与西墙都朝向镜头
const WORK_YAW = 0.56;
const WORK_PITCH = THREE.MathUtils.degToRad(52);
const BUILD_CANCEL_MAG = 0.5; // 摇杆超过此幅度视为有效移动，中断施工
const QUARTER = Math.PI / 2;

const sw = (style) => `<span class="dot" style="background:${MATERIAL_STYLES[style].color}"></span>`;

export class Game {
  constructor({ renderer, level, ui, save }) {
    this.renderer = renderer;
    this.level = level;
    this.ui = ui;
    this.save = save;
    this.state = new LevelState(level);
    this.L = this.state.L;
    this.pause = new PauseManager();
    this.world = new World(level, this.state);
    this.player = new Player(SPAWN, this.L.walkable);
    // 近裁剪面放远，提高深度精度（手机上避免共面闪烁）
    this.camera = new THREE.PerspectiveCamera(32, 16 / 9, 3, 150);
    this.camRig = new CameraRig(this.camera, this.world.center, { yaw: WORK_YAW, pitch: WORK_PITCH });
    this.camRig.onReturned = () => this.pause.remove('camera');
    this.held = null; // { kind: 'trash'|'material'|'furniture', id }
    this.target = null;
    this.alt = null;
    this.building = null; // 'paint' | 'tile'
    this.buildTarget = null;
    this.panel = false;
    this.status = 'ready';
    this.settled = false;
    this.disposed = false;
    this.timeLeft = level.timeLimit ?? null;
    this.elapsed = 0;
    this.realPlay = 0;
    this.dipAnim = 0;
    this.inspectSel = null;
    this.workShowUntil = -1;
    this.staticExtra = [];
    this.pause.add('start');
    this.pause.onChange((p) => this.ui.hud.setPaused(p));
    this._rebuildColliders();
    this.world.player.position.set(this.player.x, 0, this.player.z);
    this.world.player.rotation.y = this.player.facing;
    this._v = new THREE.Vector3();
  }

  // ———————————————————— 生命周期 ————————————————————
  resize(w, h) {
    this.viewW = w;
    this.viewH = h;
    const short = h <= 480;
    this.camRig.fit(this.world.boundsPoints, w / h, h, {
      x0: -0.98,
      x1: 0.98,
      y0: -0.97,
      y1: 1 - (2 * (short ? 46 : 60)) / h,
    });
    this.camRig.followTo(this.player, 0, true);
    this.world.snapWalls(this.camera.position);
  }

  // 同机位截图（用于前后对比与验收）
  capture(world = this.world) {
    const cam = this.camera.clone();
    world.snapWalls(cam.position);
    this.renderer.render(world.scene, cam);
    const src = this.renderer.domElement;
    const c = document.createElement('canvas');
    c.width = 800;
    c.height = Math.round((800 * src.height) / src.width);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.86);
  }

  showStart(onBack) {
    this.ui.hud.show(this);
    this._refreshHud();
    this.ui.blueprint.open(this, { mode: 'start', onClose: () => this.begin(), onBack });
  }

  begin() {
    if (this.status !== 'ready') return;
    this.beforeImage = this.capture();
    this.status = 'playing';
    this.pause.remove('start');
    this._refreshHud();
  }

  dispose() {
    this.disposed = true;
    sfx.stopAllLoops();
    this.ui.hud.hideInspect();
    this.ui.hud.hideWork();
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
    if (!this.canView() || !this.camRig.beginView()) return false;
    this.pause.add('camera');
    this.input.interruptWork();
    this.stopBuilding();
    this.ui.hud.hideInspect();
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
  forceCameraHome() {
    this.input.cancelView();
    if (!this.camRig.isWork) this.camRig.snapBack();
    this.ui.hud.setViewing(false);
  }

  // 点击场景：只选中查看，不执行动作
  onTap(clientX, clientY) {
    if (this.status !== 'playing' || this.settled || this.pause.paused) return;
    const ndc = new THREE.Vector2((clientX / this.viewW) * 2 - 1, -(clientY / this.viewH) * 2 + 1);
    const hit = this.world.raycast(ndc, this.camera);
    const info = hit ? this._inspectInfo(hit) : null;
    if (!info) {
      this.inspectSel = null;
      this.ui.hud.hideInspect();
      this.world.showFurnitureTarget(this.held?.kind === 'furniture' ? this.held.id : null);
      return;
    }
    sfx.play('click');
    this.inspectSel = { ...info, until: this.realPlay + 4 };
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

  openBlueprint(onClosed) {
    if (this.status !== 'playing' || this.settled || this.pause.has('blueprint')) return;
    this.forceCameraHome();
    this.input.interruptWork();
    this.stopBuilding();
    this.pause.add('blueprint');
    sfx.play('panel');
    const wasPanel = this.panel;
    if (wasPanel) this.ui.materialPanel.el.classList.add('hidden');
    this.ui.blueprint.open(this, {
      mode: 'view',
      onClose: () => {
        this.pause.remove('blueprint');
        if (wasPanel && this.panel) this.ui.materialPanel.el.classList.remove('hidden');
        if (onClosed) onClosed();
      },
    });
  }

  openMenu() {
    if (this.status !== 'playing' || this.settled || this.pause.has('menu')) return;
    this.forceCameraHome();
    this.input.interruptWork();
    this.stopBuilding();
    this.pause.add('menu');
    sfx.play('panel');
    this.ui.menu.open(
      {
        onResume: () => this.pause.remove('menu'),
        onUnstuck: () => {
          this.unstuck();
          this.pause.remove('menu');
        },
        onRestart: () => this.onRestart && this.onRestart(),
        onExit: () => this.onExit && this.onExit(),
        onBlueprint: (back) => {
          // 从暂停进入：关闭图纸后回到暂停菜单，暂停不被解除
          this.pause.add('blueprint');
          this.ui.blueprint.open(this, {
            mode: 'view',
            onClose: () => {
              this.pause.remove('blueprint');
              back();
            },
          });
        },
        onSound: (m) => {
          this.save.setMuted(m);
          sfx.setMuted(m);
        },
      },
      !!this.save.data.muted
    );
  }

  onActDown() {
    if (!this.canWork()) return;
    sfx.unlock();
    // 手里有东西：先进入蓄力，松开时按时长决定是普通动作还是投掷
    if (this.held) {
      this.charge = { t: 0 };
      return;
    }
    const t = this.target; // 按下确认目标
    if (t) this._doAction(t);
  }

  onActUp(cancel = false) {
    if (this.building) this.stopBuilding();
    if (this.charge) {
      const c = this.charge;
      this.charge = null;
      this.world.setAim(null);
      if (cancel || !this.held || !this.canWork()) return;
      const throwable = this.held.kind !== 'furniture';
      if (c.t >= THROW.minHold && throwable) this.throwHeld(this._throwPower(c.t));
      else if (this.target) this._doAction(this.target);
    }
  }

  onAlt() {
    if (!this.canWork() || !this.alt) return;
    sfx.unlock();
    this._doAction(this.alt);
  }

  // ———————————————————— 主循环 ————————————————————
  update(realDt) {
    this.camRig.update(realDt);
    const simRunning = this.status === 'playing' && !this.pause.paused;
    let simDt = simRunning ? realDt : 0;
    if (this.status === 'ending') simDt = realDt;
    if (this.status === 'playing') this.realPlay += realDt;

    if (simRunning && !this.settled) {
      let dt = simDt;
      if (this.timeLeft !== null) dt = Math.min(dt, Math.max(0, this.timeLeft));
      this._simulate(dt);
      this.elapsed += dt;
      if (this.timeLeft !== null) this.timeLeft -= dt;
      // 先判完成，再判超时；结算只发生一次
      if (this.state.allComplete()) this.settle('complete');
      else if (this.timeLeft !== null && this.timeLeft <= 1e-6) {
        this.timeLeft = 0;
        this.settle('timeout');
      }
      this._refreshHud();
    }
    if (this.camRig.isWork && this.status !== 'done') this.camRig.followTo(this.player, realDt);
    this._updateDaylight();

    this.dipAnim = Math.max(0, this.dipAnim - simDt / 0.35);
    const rollerLoaded = this.state.roller.units > 0;
    this.player.animate(this.world.player, simDt, {
      carrying: this.held ? (this.held.kind === 'material' ? 'front' : 'big') : null,
      building: !!this.building && !!this.buildTarget,
      tool: this.building,
      rollerLoaded,
      dipping: this.dipAnim,
    });
    this.world.workView = this.camRig.isWork;
    this.world.update(simDt, realDt, this.camera, this.player, { roller: this.state.roller });
    this._updateFloating();
  }

  render() {
    this.renderer.render(this.world.scene, this.camera);
  }

  // 关卡光照日程：如 ['dawn','day'] 表示随倒计时从清晨过渡到白天
  daylightAt(elapsed) {
    const seq = this.level.daylight || ['day'];
    if (seq.length < 2 || !this.level.timeLimit) return { a: seq[0], b: seq[0], k: 0 };
    const f = Math.max(0, Math.min(1, elapsed / this.level.timeLimit)) * (seq.length - 1);
    const i = Math.min(seq.length - 2, Math.floor(f));
    return { a: seq[i], b: seq[i + 1], k: f - i };
  }
  _updateDaylight() {
    const d = this.daylightAt(this.elapsed);
    const key = `${d.a}|${d.b}|${d.k.toFixed(3)}|${this.world._brighten || 1}`;
    if (key === this._dayKey) return;
    this._dayKey = key;
    this.world.setDaylight(d.a, d.k, d.b);
    this.ui.hud.setPhase(d.k < 0.5 ? d.a : d.b);
  }

  _simulate(dt) {
    let mv = this.panel ? { x: 0, y: 0, mag: 0 } : this.input.moveVector();
    if (this._auto && !this.panel) mv = this._autoVector();
    if (this.building) {
      if (mv.mag > BUILD_CANCEL_MAG) this.stopBuilding();
      else mv = { x: 0, y: 0, mag: 0 }; // 施工时站定，摇杆微抖不取消
    }
    const dir = this.camRig.screenToWorld(mv.x, mv.y);
    const dl = Math.hypot(dir.x, dir.z) || 1;
    // 蓄力投掷时可以转向瞄准，移动放慢
    this.player.move({ x: dir.x / dl, z: dir.z / dl }, mv.mag, dt, this.colliders, this.charge ? 0.35 : 1);
    if (this.charge) {
      this.charge.t += dt;
      if (this.charge.t >= THROW.minHold && this.held && this.held.kind !== 'furniture') {
        const plan = this._throwPlan(this._throwPower(this.charge.t));
        this.world.setAim(plan.arc, plan.land, plan.into !== null);
      } else this.world.setAim(null);
    }
    if (!this.L.walkable(this.player.x, this.player.z)) this.unstuck(true);

    if (this.building) this._buildTick(dt);

    for (const rid of this.state.newlyCompletedRooms()) {
      this.world.fxRoomComplete(rid);
      sfx.play('zone');
      // 完工后出现的实体陈设（如茶几）加入碰撞
      const solids = (this.level.decor?.[rid] || []).filter((d) => d.solid);
      if (solids.length) {
        for (const d of solids) this.staticExtra.push({ x0: d.x - 0.5, x1: d.x + 0.5, z0: d.z - 0.5, z1: d.z + 0.5 });
        this._rebuildColliders();
        this.player.ejectFrom(this.colliders);
      }
    }
    this._updateTarget();
    if (this.level.tutorial) this.ui.hud.hint(tutorialHint(this.state, this.held, this.state.roller));
  }

  // ———————————————————— 施工 ————————————————————
  _paintCandidates() {
    const st = this.state;
    const P = this.player;
    const room = this.L.roomAt(P.x, P.z);
    if (!room) return [];
    const out = [];
    for (const s of st.surfaces) {
      if (s.room !== room.id) continue;
      // 北墙（常量 z）在角色北侧，西墙（常量 x）在角色西侧；不隔墙施工
      const along = s.axis === 'z' ? P.x : P.z;
      const across = s.axis === 'z' ? P.z - s.at : P.x - s.at;
      if (across <= 0) continue;
      for (const b of s.blocks) {
        if (st.blockCorrect(s, b)) continue;
        const d = Math.hypot(Math.max(b.a0 + 0.1 - along, 0, along - (b.a1 - 0.1)), across);
        if (d > PAINT.reach) continue;
        const tx = s.axis === 'z' ? b.c : s.at;
        const tz = s.axis === 'z' ? s.at : b.c;
        out.push({ s, b, d, score: this._faceScore(d, tx, tz) });
      }
    }
    return out.sort((a, b) => a.score - b.score);
  }

  _cellCandidates() {
    const st = this.state;
    const P = this.player;
    const room = this.L.roomAt(P.x, P.z);
    if (!room) return [];
    const out = [];
    for (const f of st.floors) {
      if (f.room !== room.id) continue;
      for (const c of f.cells) {
        if (c.laid) continue;
        const d = distToRect(c, P.x, P.z);
        if (d > TILE.reach) continue;
        out.push({ f, c, d, blocked: st.cellBlocked(f, c), score: this._faceScore(d + 0.05, c.cx, c.cz) });
      }
    }
    return out.sort((a, b) => a.score - b.score);
  }

  _pickBuildTarget(kind) {
    const st = this.state;
    if (kind === 'paint') {
      const c = this._paintCandidates().find((x) => st.blockPaintable(x.s, x.b));
      return c ? { block: { sid: c.s.id, i: c.b.i }, x: c.s.axis === 'z' ? c.b.c : c.s.at, z: c.s.axis === 'z' ? c.s.at : c.b.c } : null;
    }
    const c = this._cellCandidates().find((x) => !x.blocked);
    return c ? { cell: { fid: c.f.id, i: c.c.i }, x: c.c.cx, z: c.c.cz } : null;
  }

  startBuilding(kind) {
    this.building = kind;
    this.buildTarget = this._pickBuildTarget(kind);
    this.player.buildAnim = 0;
    this.workShowUntil = Infinity;
    sfx.startLoop(kind === 'paint' ? 'paint' : 'tile');
  }

  stopBuilding() {
    if (!this.building) return;
    this.building = null;
    this.buildTarget = null;
    this.workShowUntil = this.realPlay + 1.2;
    sfx.stopLoop('paint');
    sfx.stopLoop('tile');
  }

  _buildTick(dt) {
    const st = this.state;
    // 当前块完成后才换下一块；只连续执行同类施工
    if (!this.buildTarget || !this._buildTargetValid(this.buildTarget)) this.buildTarget = this._pickBuildTarget(this.building);
    const t = this.buildTarget;
    if (!t) return;
    this.player.faceTo(Math.atan2(t.x - this.player.x, t.z - this.player.z), dt);
    if (t.block) {
      const res = st.paintStep(t.block.sid, t.block.i, dt);
      if (res.empty) {
        this.ui.hud.flashGauge();
        this.ui.hud.toast('滚筒没漆了，回漆桶蘸漆', 'bad');
        sfx.play('error');
        this.stopBuilding();
        return;
      }
      if (res.completed) {
        this.world.fxBlockDone(t.block.sid, t.block.i, res.correct);
        sfx.play(res.correct ? 'block' : 'error');
        this.buildTarget = null;
        if (st.roller.units === 0) {
          this.ui.hud.flashGauge();
          this.stopBuilding();
        }
      }
    } else {
      const res = st.layStep(t.cell.fid, t.cell.i, dt);
      if (res.noStock) {
        this.ui.hud.toast('地砖用完了，再取一箱放到这个房间', 'bad');
        sfx.play('error');
        this.stopBuilding();
        return;
      }
      if (res.completed) {
        this.world.fxCellDone(t.cell.fid, t.cell.i);
        sfx.play('tile');
        if (res.emptied) {
          const g = this.world.views.material.get(res.emptied);
          if (g) this.world.fxEmptyPack(g.position.x, g.position.z);
        }
        this.buildTarget = null;
      }
    }
  }

  _buildTargetValid(t) {
    const st = this.state;
    if (t.block) {
      const s = st.surface(t.block.sid);
      const b = s.blocks[t.block.i];
      if (!st.blockPaintable(s, b)) return false;
      return this._paintCandidates().some((c) => c.s === s && c.b === b);
    }
    const f = st.floor(t.cell.fid);
    const c = f.cells[t.cell.i];
    return !c.laid && !st.cellBlocked(f, c) && distToRect(c, this.player.x, this.player.z) <= TILE.reach;
  }

  // ———————————————————— 目标判定 ————————————————————
  _faceScore(d, tx, tz) {
    const ax = tx - this.player.x;
    const az = tz - this.player.z;
    const len = Math.hypot(ax, az) || 1;
    const cos = (Math.sin(this.player.facing) * ax + Math.cos(this.player.facing) * az) / len;
    return d * (1 + 0.5 * (1 - cos));
  }

  _furnitureDist(f) {
    return distToRect(furnitureFootprint(f.kind, f.x, f.z, f.rot), this.player.x, this.player.z);
  }

  _pickables() {
    const st = this.state;
    const P = this.player;
    const out = [];
    for (const t of st.trash) {
      if (t.state !== 'loose') continue;
      const d = Math.hypot(t.x - P.x, t.z - P.z);
      if (d < RANGES.pick + 0.15) out.push({ type: 'pickTrash', id: t.id, score: this._faceScore(d, t.x, t.z), x: t.x, z: t.z });
    }
    for (const m of st.materials) {
      if (m.state !== 'loose' && m.state !== 'pallet') continue;
      const d = Math.hypot(m.x - P.x, m.z - P.z);
      if (d < RANGES.pick + 0.15) out.push({ type: 'pickMaterial', id: m.id, score: this._faceScore(d, m.x, m.z) + 0.1, x: m.x, z: m.z });
    }
    for (const f of st.furniture) {
      if (f.state === 'held') continue;
      const d = this._furnitureDist(f);
      if (d < RANGES.furniture) out.push({ type: 'pickFurniture', id: f.id, score: this._faceScore(d + 0.3, f.x, f.z), x: f.x, z: f.z });
    }
    return out.sort((a, b) => a.score - b.score);
  }

  _dipCandidate() {
    const st = this.state;
    const P = this.player;
    let best = null;
    for (const m of st.materials) {
      if (m.type !== 'paint' || (m.state !== 'loose' && m.state !== 'pallet') || m.units <= 0) continue;
      const d = Math.hypot(m.x - P.x, m.z - P.z);
      if (d > RANGES.bucket) continue;
      if (st.dipAmount(m.id) <= 0) continue;
      if (!best || d < best.d) best = { type: 'dip', id: m.id, d, x: m.x, z: m.z };
    }
    return best;
  }

  _palletNear() {
    const P = this.player;
    const room = this.L.roomAt(P.x, P.z);
    let best = null;
    for (const p of this.state.pallets) {
      const d = distToRect(p.rect, P.x, P.z);
      if (d > RANGES.pallet - 0.6) continue;
      if (room && room.id !== p.room) continue;
      if (!best || d < best.d) best = { p, d };
    }
    return best?.p || null;
  }

  _computeTargets() {
    const st = this.state;
    const P = this.player;
    // 车边、车尾都能装车；材料架周围都能取料、退料
    const inDrop = nearTruck(P.x, P.z);
    const inPick = nearRack(P.x, P.z);
    if (this.held) {
      const k = this.held.kind;
      const drop = { type: 'drop', icon: 'down', label: '放下' };
      if (k === 'trash') {
        if (inDrop) return { main: { type: 'loadTrash', icon: 'truck', label: '装车', object: this.world.truck }, alt: drop };
        return { main: drop, alt: null };
      }
      if (k === 'material') {
        if (inPick) return { main: { type: 'returnMat', icon: 'back', label: '退回', object: this.world.rack }, alt: drop };
        const p = this._palletNear();
        if (p && st.palletFreeSlot(p.room) >= 0) return { main: { type: 'toPallet', room: p.room, icon: 'place', label: '放托盘', ring: { x: p.x, z: p.z, r: 0.85 } }, alt: drop };
        return { main: drop, alt: null };
      }
      const f = st.furniture.find((x) => x.id === this.held.id);
      const fp = furnitureFootprint(f.kind, f.cfg.target.x, f.cfg.target.z, f.cfg.target.rot);
      const room = this.L.roomAt(P.x, P.z);
      if (room?.id === f.room && distToRect(fp, P.x, P.z) < RANGES.target && this._targetFree(f)) {
        return { main: { type: 'place', id: f.id, icon: 'place', label: '归位' }, alt: drop };
      }
      return { main: drop, alt: null };
    }

    // 空手
    const picks = this._pickables();
    const isPlaced = (p) => p.type === 'pickFurniture' && st.furniture.find((f) => f.id === p.id).state === 'placed';
    // 已归位的家具只能用次要按钮搬开，主按钮不会意外撤销归位
    const pick = picks.find((p) => !isPlaced(p)) || null;
    const pickAct = pick ? { ...pick, icon: 'hand', label: '拿起', object: this._objectOf(pick) } : null;
    const placedPick = picks.find(isPlaced);
    const placedAct = placedPick ? { ...placedPick, icon: 'hand', label: '搬开', object: this._objectOf(placedPick) } : null;
    const paints = this._paintCandidates();
    const roller = st.roller;
    const paintOk = paints.find((c) => st.blockPaintable(c.s, c.b));
    const cells = this._cellCandidates();
    const cellOk = cells.find((c) => !c.blocked);
    const dip = this._dipCandidate();
    let main = null;
    // 施工优先：面前有可刷的墙块且滚筒有漆 / 有可铺的地格且房间有砖
    const paintT = paintOk && roller.units > 0 ? { type: 'paint', icon: 'roller', label: '刷墙', mode: 'hold', block: { sid: paintOk.s.id, i: paintOk.b.i }, score: paintOk.score } : null;
    const tileStock = cellOk ? st.roomStock(cellOk.f.room, cellOk.f.tile) : 0;
    const layT = cellOk && tileStock > 0 ? { type: 'lay', icon: 'trowel', label: '铺地', mode: 'hold', cell: { fid: cellOk.f.id, i: cellOk.c.i }, score: cellOk.score } : null;
    if (paintT && layT) main = paintT.score <= layT.score ? paintT : layT;
    else main = paintT || layT;
    if (!main && dip) main = { ...dip, icon: 'dip', label: '蘸漆', object: this.world.views.material.get(dip.id) };
    if (!main && pickAct) main = pickAct;
    if (!main && inPick) main = { type: 'rack', icon: 'rack', label: '选料', object: this.world.rack };
    if (!main) {
      // 不满足条件：按钮状态表达，不执行
      if (paints.length && paints.some((c) => !st.blockCorrect(c.s, c.b))) {
        const c = paints[0];
        main = { type: 'hintPaint', icon: 'roller', label: roller.units > 0 ? '已刷同色' : '没漆', mode: 'bad', block: { sid: c.s.id, i: c.b.i }, bad: true };
      } else if (cells.length) {
        const c = cells[0];
        main = c.blocked
          ? { type: 'hintBlocked', icon: 'trowel', label: '先挪开', mode: 'bad', cell: { fid: c.f.id, i: c.c.i }, bad: true, text: `先把${c.blocked}挪开` }
          : { type: 'hintStock', icon: 'trowel', label: '缺砖', mode: 'bad', cell: { fid: c.f.id, i: c.c.i }, bad: true };
      }
    }
    let alt = null;
    if (main && !main.type.startsWith('pick') && pickAct) alt = { ...pickAct, label: '拿起' };
    else if (main && main.type.startsWith('pick') && dip) alt = { ...dip, icon: 'dip', label: '蘸漆' };
    else if (placedAct && (!main || main.type !== 'pickFurniture')) alt = placedAct;
    return { main, alt };
  }

  _targetFree(f) {
    const fp = furnitureFootprint(f.kind, f.cfg.target.x, f.cfg.target.z, f.cfg.target.rot);
    return this.state.furniture.every((o) => o.id === f.id || o.state === 'held' || !rectsOverlap(expandRect(fp, -0.05), furnitureFootprint(o.kind, o.x, o.z, o.rot)));
  }

  _objectOf(a) {
    if (a.type === 'pickTrash') return this.world.views.trash.get(a.id);
    if (a.type === 'pickMaterial') return this.world.views.material.get(a.id);
    if (a.type === 'pickFurniture') return this.world.views.furniture.get(a.id);
    return null;
  }

  _updateTarget() {
    const { main, alt } = this._computeTargets();
    const prev = this.target;
    let t = main;
    // 目标切换迟滞：同类且仍有效时保留
    if (prev && t && prev.type === t.type && prev.type.startsWith('pick') && prev.id !== t.id) {
      const still = this._pickables().find((p) => p.type === prev.type && p.id === prev.id);
      if (still && still.score <= (t.score ?? 0) + 0.25) t = { ...t, ...still, object: this._objectOf(still) };
    }
    this.target = t;
    this.alt = alt;
    const hud = this.ui.hud;
    if (this.charge && this.charge.t >= THROW.minHold && this.held && this.held.kind !== 'furniture') hud.setAction({ icon: 'next', label: '投掷', mode: 'holding' });
    else if (this.building) hud.setAction({ icon: this.building === 'paint' ? 'roller' : 'trowel', label: this.building === 'paint' ? '刷墙中' : '铺地中', mode: 'holding' });
    else if (t) hud.setAction({ icon: t.icon, label: t.label, mode: t.mode || (t.bad ? 'bad' : 'tap') });
    else hud.setAction({ icon: '', label: '', mode: 'idle' });
    hud.setAlt(alt && !this.building ? { icon: alt.icon, label: alt.label } : null);
    // 只高亮当前目标
    const vt = this.building && this.buildTarget ? this.buildTarget : t;
    if (vt && (vt.block || vt.cell)) this.world.setTarget({ block: vt.block, cell: vt.cell, bad: vt.bad });
    else if (vt && vt.object) this.world.setTarget({ object: vt.object });
    else if (vt && vt.ring) this.world.setTarget({ ring: vt.ring });
    else this.world.setTarget(null);
    // 家具落点：仅在搬运或查看该家具时显示
    const showF = this.held?.kind === 'furniture' ? this.held.id : this.inspectSel?.kind === 'furniture' ? this.inspectSel.id : null;
    this.world.showFurnitureTarget(showF);
    // 滚筒余量只在有漆或与刷墙相关时显示
    const paintCtx = this.building === 'paint' || ['paint', 'hintPaint', 'dip'].includes(t?.type) || alt?.type === 'dip';
    hud.setRoller(this.state.roller, this.state.roller.units > 0 || paintCtx);
  }

  _doAction(t) {
    const st = this.state;
    const P = this.player;
    switch (t.type) {
      case 'pickTrash':
        if (st.pickTrash(t.id)) {
          this.held = { kind: 'trash', id: t.id };
          sfx.play('pick');
          this.world.fxPick(t.x, t.z);
        }
        break;
      case 'pickMaterial':
        if (st.pickMaterial(t.id)) {
          this.held = { kind: 'material', id: t.id };
          sfx.play('pick');
        }
        break;
      case 'pickFurniture':
        if (st.pickFurniture(t.id)) {
          this.held = { kind: 'furniture', id: t.id };
          this._rebuildColliders();
          sfx.play('pick');
          this.world.fxPick(t.x, t.z);
        }
        break;
      case 'rack':
        this.openPanel();
        break;
      case 'returnMat': {
        const id = this.held.id;
        if (st.returnMaterial(id)) {
          this.world.removeMaterialView(id);
          this.held = null;
          sfx.play('drop');
        }
        break;
      }
      case 'dip': {
        const m = st.material(t.id);
        if (st.dip(t.id) > 0) {
          this.dipAnim = 1;
          this.player.faceTo(Math.atan2(m.x - P.x, m.z - P.z), 1);
          this.world.fxDip(m.styleId, m.x, m.z);
          sfx.play('tray');
          if (m.state === 'empty') this.world.fxEmptyPack(m.x, m.z);
        }
        break;
      }
      case 'paint':
        this.startBuilding('paint');
        break;
      case 'lay':
        this.startBuilding('tile');
        break;
      case 'hintPaint':
        this.ui.hud.flashGauge();
        this.ui.hud.toast(st.roller.units > 0 ? '这块已是同一种颜色' : '先到漆桶旁蘸漆', 'bad');
        sfx.play('error');
        break;
      case 'hintStock':
        this.ui.hud.toast('这个房间没有对应的地砖', 'bad');
        sfx.play('error');
        break;
      case 'hintBlocked':
        this.ui.hud.toast(t.text, 'bad');
        sfx.play('error');
        break;
      case 'loadTrash': {
        const tr = st.trash.find((x) => x.id === this.held.id);
        st.loadTrash(tr.id);
        this.held = null;
        const view = this.world.views.trash.get(tr.id);
        view.visible = true;
        this.world.fly(view, new THREE.Vector3(8.2, 1.1, -2.85), {
          dur: 0.28, arc: 0.9, scaleTo: 0.6,
          done: () => {
            view.visible = false;
            view.scale.setScalar(1);
            this.world.fxTruckLoad(tr);
          },
        });
        sfx.play('truck');
        break;
      }
      case 'toPallet': {
        const id = this.held.id;
        if (st.putOnPallet(id, t.room)) {
          this.held = null;
          this.world.fxPalletDrop(t.room);
          sfx.play('tray');
        }
        break;
      }
      case 'place': {
        const f = st.furniture.find((x) => x.id === t.id);
        if (!st.placeFurniture(f.id)) break;
        this.held = null;
        const g = this.world.views.furniture.get(f.id);
        this.world.fly(g, new THREE.Vector3(f.x, 0, f.z), { dur: 0.28, arc: 0.3, rotTo: f.rot, done: () => this.world.fxFurniturePlaced(f.id) });
        sfx.play('snap');
        this._rebuildColliders();
        P.ejectFrom(this.colliders);
        break;
      }
      case 'drop':
        this.dropHeld();
        break;
    }
  }

  // ———————————————————— 投掷 ————————————————————
  _throwPower(t) {
    return Math.max(0, Math.min(1, (t - THROW.minHold) / (THROW.fullHold - THROW.minHold)));
  }

  // 沿朝向前进，碰到墙或设施就落在之前；旧物飞进车身算装车，材料落在托盘上算上托盘
  _throwPlan(power) {
    const P = this.player;
    const kind = this.held.kind;
    const dx = Math.sin(P.facing);
    const dz = Math.cos(P.facing);
    const dist = THROW.minDist + (THROW.maxDist - THROW.minDist) * power;
    const blocked = (x, z) => !this.L.walkable(x, z) || this.colliders.some((c) => c !== TRUCK && rectContains(c, x, z, 0.05));
    let land = { x: P.x + dx * 0.4, z: P.z + dz * 0.4 };
    let into = null;
    for (let d = 0.4; d <= dist + 1e-6; d += 0.08) {
      const x = P.x + dx * d;
      const z = P.z + dz * d;
      // 飞向车身：碰到车就落进车斗
      if (kind === 'trash' && rectContains(TRUCK, x, z, 0.2)) {
        into = { truck: true };
        land = { x, z };
        break;
      }
      if (rectContains(TRUCK, x, z, 0.05)) break;
      if (blocked(x, z)) break;
      land = { x, z };
    }
    // 落点在车尾装车区也算装车
    if (!into && kind === 'trash' && rectContains(DROP_ZONE, land.x, land.z, 0.1)) into = { truck: true };
    if (!into && kind === 'material') {
      const p = this.state.pallets.find((pp) => rectContains(pp.rect, land.x, land.z, 0.3) && this.state.palletFreeSlot(pp.room) >= 0);
      if (p) into = { pallet: p.room };
    }
    // 抛物线采样（用于瞄准显示）
    const arc = [];
    const h0 = kind === 'material' ? 0.6 : 1.45;
    const peak = 0.6 + 0.9 * power;
    for (let i = 0; i <= 16; i++) {
      const k = i / 16;
      arc.push(new THREE.Vector3(P.x + (land.x - P.x) * k, h0 + (0.15 - h0) * k + Math.sin(k * Math.PI) * peak, P.z + (land.z - P.z) * k));
    }
    return { land, into, arc, peak, h0 };
  }

  throwHeld(power) {
    if (!this.held) return;
    const st = this.state;
    const { kind, id } = this.held;
    const plan = this._throwPlan(power);
    const view = kind === 'trash' ? this.world.views.trash.get(id) : this.world.views.material.get(id);
    const from = view ? view.position.clone() : new THREE.Vector3(this.player.x, plan.h0, this.player.z);
    const dur = THROW.flight * (0.7 + 0.3 * power);
    sfx.play('throw');
    if (kind === 'trash' && plan.into?.truck) {
      const tr = st.trash.find((x) => x.id === id);
      st.loadTrash(id);
      this.held = null;
      this.world.throwFly(view, from, new THREE.Vector3(8.2, 1.1, -2.85), dur, plan.peak, () => {
        view.visible = false;
        this.world.fxTruckLoad(tr);
        sfx.play('truck');
      });
      return;
    }
    if (kind === 'material' && plan.into?.pallet) {
      st.putOnPallet(id, plan.into.pallet);
      this.held = null;
      const m = st.material(id);
      this.world.throwFly(view, from, new THREE.Vector3(m.x, 0.14, m.z), dur, plan.peak, () => {
        this.world.fxPalletDrop(plan.into.pallet);
        sfx.play('tray');
      });
      return;
    }
    // 普通落地：落点附近找合法空地
    let spot = null;
    for (let r = 0; r <= 1.6 && !spot; r += 0.2) {
      for (let i = 0; i < (r ? 12 : 1); i++) {
        const a = (i / 12) * Math.PI * 2;
        const x = plan.land.x + Math.cos(a) * r;
        const z = plan.land.z + Math.sin(a) * r;
        if (this._dropValid(kind, id, x, z, 0)) {
          spot = { x, z };
          break;
        }
      }
    }
    if (!spot) {
      this.dropHeld();
      return;
    }
    if (kind === 'trash') st.dropTrash(id, spot.x, spot.z, this.player.facing);
    else st.dropMaterial(id, spot.x, spot.z, this.player.facing);
    this.held = null;
    this.world.throwFly(view, from, new THREE.Vector3(spot.x, 0, spot.z), dur, plan.peak, () => {
      this.world.fxLand(spot.x, spot.z);
      sfx.play('drop');
    });
  }

  _rebuildColliders() {
    this.colliders = [
      ...this.L.colliders,
      ...(this.staticExtra || []),
      ...this.state.furniture.filter((f) => f.state !== 'held').map((f) => furnitureFootprint(f.kind, f.x, f.z, f.rot)),
    ];
  }

  // ———————————————————— 放下与脱困 ————————————————————
  _dropValid(kind, id, x, z, rot) {
    const st = this.state;
    const L = this.L;
    const yardRect = L.yardRect;
    const inside = (r, pad) => (rectContains(L.house, r.x0, r.z0, -pad) && rectContains(L.house, r.x1, r.z1, -pad)) || (rectContains(yardRect, r.x0, r.z0, -pad) && rectContains(yardRect, r.x1, r.z1, -pad));
    let rect;
    if (kind === 'furniture') {
      const f = st.furniture.find((o) => o.id === id);
      rect = furnitureFootprint(f.kind, x, z, rot);
      if (!inside(rect, 0.02)) return false;
      if (L.colliders.some((c) => rectsOverlap(expandRect(rect, 0.02), c))) return false;
      for (const o of st.furniture) {
        if (o.id === id || o.state === 'held') continue;
        if (rectsOverlap(expandRect(rect, 0.05), furnitureFootprint(o.kind, o.x, o.z, o.rot))) return false;
        // 不压住其他家具的落点
        if (rectsOverlap(rect, furnitureFootprint(o.kind, o.cfg.target.x, o.cfg.target.z, o.cfg.target.rot))) return false;
      }
      if (distToRect(rect, this.player.x, this.player.z) < this.player.r + 0.05) return false;
      for (const zr of [DROP_ZONE, PICK_ZONE]) if (rectsOverlap(rect, expandRect(zr, 0.3))) return false;
    } else {
      const rad = kind === 'material' ? 0.3 : 0.42;
      rect = { x0: x - rad, x1: x + rad, z0: z - rad, z1: z + rad };
      if (!inside(rect, 0)) return false;
      if (L.colliders.some((c) => rectsOverlap(rect, c))) return false;
      for (const o of st.furniture) if (o.state !== 'held' && rectsOverlap(rect, furnitureFootprint(o.kind, o.x, o.z, o.rot))) return false;
      for (const t of st.trash) if (t.state === 'loose' && t.id !== id && Math.hypot(t.x - x, t.z - z) < rad + 0.45) return false;
      for (const m of st.materials) if (m.state === 'loose' && m.id !== id && Math.hypot(m.x - x, m.z - z) < rad + 0.35) return false;
      if (kind === 'material' && rectContains(DROP_ZONE, x, z, 0.2)) return false;
    }
    for (const r of L.noDrop) if (rectsOverlap(rect, r)) return false;
    return true;
  }

  findDropSpot(kind, id) {
    const P = this.player;
    const fx = Math.sin(P.facing);
    const fz = Math.cos(P.facing);
    let rot = 0;
    let fwd = 0.7;
    if (kind === 'furniture') {
      const f = this.state.furniture.find((o) => o.id === id);
      rot = Math.round(P.facing / QUARTER) * QUARTER;
      const k = FURNITURE_KINDS[f.kind];
      fwd = 0.42 + k.d / 2;
    }
    const base = { x: P.x + fx * fwd, z: P.z + fz * fwd };
    if (this._dropValid(kind, id, base.x, base.z, rot)) return { ...base, rot };
    for (let r = 0.25; r <= 2.6; r += 0.25) {
      let best = null;
      let bestD = Infinity;
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        const x = base.x + Math.cos(a) * r;
        const z = base.z + Math.sin(a) * r;
        for (const rr of kind === 'furniture' ? [rot, rot + QUARTER] : [0]) {
          if (!this._dropValid(kind, id, x, z, rr)) continue;
          const d = Math.hypot(x - P.x, z - P.z);
          if (d < bestD) {
            bestD = d;
            best = { x, z, rot: rr };
          }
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
      this.ui.hud.toast('这里放不下', 'bad');
      sfx.play('error');
      return;
    }
    const st = this.state;
    if (kind === 'trash') st.dropTrash(id, spot.x, spot.z, this.player.facing);
    else if (kind === 'material') st.dropMaterial(id, spot.x, spot.z, this.player.facing);
    else {
      st.dropFurniture(id, spot.x, spot.z, spot.rot);
      this._rebuildColliders();
    }
    this.held = null;
    const view = kind === 'trash' ? this.world.views.trash.get(id) : kind === 'material' ? this.world.views.material.get(id) : this.world.views.furniture.get(id);
    if (view) this.world.fly(view, new THREE.Vector3(spot.x, 0, spot.z), { dur: 0.2, arc: 0.2, rotTo: kind === 'furniture' ? spot.rot : this.player.facing });
    sfx.play('drop');
    if (kind === 'furniture') this.player.ejectFrom(this.colliders);
  }

  // 免费脱困：回到门口附近，物品与进度保留
  unstuck(silent = false) {
    this.stopBuilding();
    const spot = nearestFreeSpot(SPAWN.x, SPAWN.z, this.player.r, this.colliders, this.L.walkable);
    if (spot) {
      this.player.x = spot.x;
      this.player.z = spot.z;
    }
    this.camRig.followTo(this.player, 0, true);
    if (!silent) this.ui.hud.toast('已回到门口，手上的东西和进度都保留', 'info');
  }

  // ———————————————————— 选料面板 ————————————————————
  openPanel() {
    this.panel = true;
    this.input.interruptWork();
    this.stopBuilding();
    sfx.play('panel');
    this.ui.materialPanel.open({
      onPick: (styleId) => this._panelPick(styleId),
      onCancel: () => this.closePanel(),
      onBlueprint: () => this.openBlueprint(),
    });
    this._renderPanel();
  }
  _renderPanel() {
    const options = this.state.rackOptions();
    this.ui.materialPanel.render({ options, full: options.some((o) => o.reason === 'cap') });
  }
  _panelPick(styleId) {
    // 时间耗尽、已结算或图纸打开时不生成材料
    if (!this.panel || this.settled || this.status !== 'playing' || this.pause.paused || this.held) return;
    const m = this.state.takeMaterial(styleId);
    if (!m) {
      sfx.play('error');
      this._renderPanel();
      return;
    }
    this.held = { kind: 'material', id: m.id };
    sfx.play('pick');
    this.closePanel();
  }
  closePanel() {
    if (!this.panel) return;
    this.panel = false;
    this.ui.materialPanel.close();
  }

  // ———————————————————— 浮动卡片 ————————————————————
  _screenOf(x, y, z) {
    this._v.set(x, y, z).project(this.camera);
    return { x: (this._v.x * 0.5 + 0.5) * this.viewW, y: (-this._v.y * 0.5 + 0.5) * this.viewH };
  }

  _inspectInfo(hit) {
    const st = this.state;
    const k = hit.kind;
    if (k === 'block') {
      const s = st.surface(hit.sid);
      const mid = (s.a0 + s.a1) / 2;
      return { kind: 'surface', id: s.id, anchor: s.axis === 'z' ? { x: mid, y: 2.2, z: s.at } : { x: s.at, y: 2.2, z: mid } };
    }
    if (k === 'cell' || k === 'room') {
      const f = k === 'cell' ? st.floor(hit.fid) : st.floors.find((fl) => rectContains(fl.rect, hit.point.x, hit.point.z));
      if (!f) return null;
      return { kind: 'floor', id: f.id, anchor: { x: hit.point.x, y: 0.2, z: hit.point.z } };
    }
    if (k === 'trash') {
      const t = st.trash.find((x) => x.id === hit.id);
      return t.state === 'loose' ? { kind: 'trash', id: t.id, anchor: { x: t.x, y: 0.8, z: t.z } } : null;
    }
    if (k === 'furniture') {
      const f = st.furniture.find((x) => x.id === hit.id);
      return { kind: 'furniture', id: f.id, anchor: { x: f.x, y: 1.0, z: f.z } };
    }
    if (k === 'material') {
      const m = st.material(hit.id);
      return m ? { kind: 'material', id: m.id, anchor: { x: m.x, y: 0.7, z: m.z } } : null;
    }
    if (k === 'pallet') {
      const p = st.pallet(hit.room);
      return { kind: 'pallet', id: p.room, anchor: { x: p.x, y: 0.6, z: p.z } };
    }
    if (k === 'truck') return { kind: 'truck', anchor: { x: 6.0, y: 1.2, z: -2.9 } };
    if (k === 'rack') return { kind: 'rack', anchor: { x: 8.5, y: 2.0, z: 2.6 } };
    return null;
  }

  _inspectHtml(sel) {
    const st = this.state;
    switch (sel.kind) {
      case 'surface': {
        const s = st.surface(sel.id);
        const done = s.blocks.filter((b) => st.blockCorrect(s, b)).length;
        const wrong = s.blocks.filter((b) => b.color && !st.blockCorrect(s, b)).length;
        return `${icon('roller')}${sw(s.paint)}<b>${done}/${s.blocks.length}</b>${wrong ? `<span class="bad">${icon('cross')}${wrong}</span>` : ''}`;
      }
      case 'floor': {
        const f = st.floor(sel.id);
        const done = f.cells.filter((c) => c.laid).length;
        return `${icon('trowel')}${sw(f.tile)}<b>${done}/${f.cells.length}</b><span class="sep"></span>${icon('tilebox')}<b>${st.roomStock(f.room, f.tile)}</b>`;
      }
      case 'trash':
        return `${icon('trash')}<span>${st.trash.find((x) => x.id === sel.id).name}</span>${icon('next')}${icon('truck')}`;
      case 'furniture': {
        const f = st.furniture.find((x) => x.id === sel.id);
        return `${icon('sofa')}<span>${f.name}</span>${f.state === 'placed' ? icon('check', 'ok') : `${icon('next')}${icon('place')}`}`;
      }
      case 'material': {
        const m = st.material(sel.id);
        if (!m || m.state === 'empty' || m.state === 'returned') return null;
        const cap = m.type === 'paint' ? PAINT.bucketUnits : TILE.boxUnits;
        return `${icon(m.type === 'paint' ? 'bucket' : 'tilebox')}${sw(m.styleId)}<span>${MATERIAL_STYLES[m.styleId].name}</span><b>${m.units}/${cap}</b>`;
      }
      case 'pallet': {
        const items = st.materials.filter((m) => m.state === 'pallet' && m.room === sel.id);
        if (!items.length) return `${icon('tilebox')}<span>空托盘</span>`;
        return items.map((m) => `${icon(m.type === 'paint' ? 'bucket' : 'tilebox')}${sw(m.styleId)}<b>${m.units}</b>`).join('<span class="sep"></span>');
      }
      case 'truck': {
        const n = st.trash.filter((t) => t.state === 'loaded').length;
        return `${icon('truck')}<b>${n}/${st.trash.length}</b>`;
      }
      case 'rack':
        return `${icon('rack')}<span>空手靠近选料</span>`;
    }
    return null;
  }

  _workHtml() {
    const st = this.state;
    const t = this.buildTarget || this._lastBuild;
    if (!t) return null;
    if (t.block) {
      const s = st.surface(t.block.sid);
      const done = s.blocks.filter((b) => st.blockCorrect(s, b)).length;
      return `${icon('roller')}${sw(s.paint)}<b>${done}/${s.blocks.length}</b>`;
    }
    const f = st.floor(t.cell.fid);
    const done = f.cells.filter((c) => c.laid).length;
    return `${icon('trowel')}<b>${done}/${f.cells.length}</b><span class="sep"></span>${icon('tilebox')}<b>${st.roomStock(f.room, f.tile)}</b>`;
  }

  _updateFloating() {
    const hud = this.ui.hud;
    if (this.status !== 'playing' || this.pause.paused) {
      hud.hideInspect();
      hud.hideWork();
      return;
    }
    const avoid = hud.avoidRects();
    const ps = this._screenOf(this.player.x, 1.6, this.player.z);
    avoid.push({ x0: ps.x - 26, x1: ps.x + 26, y0: ps.y - 10, y1: ps.y + 70 });
    // 本墙/本房地板进度：施工中及结束后片刻显示
    if (this.buildTarget) this._lastBuild = this.buildTarget;
    // 查看卡打开时不叠加施工进度
    const inspecting = this.inspectSel && this.realPlay < this.inspectSel.until;
    const showWork = !inspecting && (this.building || this.realPlay < this.workShowUntil);
    const wh = showWork ? this._workHtml() : null;
    if (wh) hud.work(wh, ps.x, ps.y - 6, avoid.slice(0, -1));
    else hud.hideWork();
    // 查看卡
    const sel = this.inspectSel;
    if (sel && this.realPlay < sel.until) {
      const html = this._inspectHtml(sel);
      if (html) {
        const a = this._screenOf(sel.anchor.x, sel.anchor.y, sel.anchor.z);
        hud.inspect(html, a.x, a.y, avoid);
        return;
      }
    }
    if (sel) this.inspectSel = null;
    hud.hideInspect();
  }

  _refreshHud() {
    const hud = this.ui.hud;
    if (this.timeLeft !== null) {
      const t = Math.max(0, this.timeLeft);
      hud.setTimer(fmtTime(t), t <= 20);
      const s = Math.ceil(t);
      if (t <= 10 && t > 0 && this._lastTickSec !== s && !this.settled && this.status === 'playing') {
        this._lastTickSec = s;
        sfx.play('tick');
      }
    } else hud.setTimer(fmtTime(this.elapsed), false);
    hud.setProgress(this.state.progress().ratio);
  }

  // 调试自动寻路（仅供自动化测试）：网格 A* 规划路径，再以摇杆输入沿路行走，走真实移动与碰撞
  freeAt(x, z, pad = 0.04) {
    return this.L.walkable(x, z) && this.colliders.every((c) => distToRect(c, x, z) >= this.player.r + pad);
  }
  nearestFree(x, z, pad = 0.08) {
    if (this.freeAt(x, z, pad)) return { x, z };
    for (let r = 0.1; r < 3; r += 0.1) {
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const px = x + Math.cos(a) * r;
        const pz = z + Math.sin(a) * r;
        if (this.freeAt(px, pz, pad)) return { x: px, z: pz };
      }
    }
    return null;
  }
  planPath(tx, tz) {
    const step = 0.2;
    const x0 = this.L.house.x0 - 0.2;
    const z0 = Math.min(this.L.house.z0, this.L.yardRect.z0) - 0.2;
    const nx = Math.ceil((this.L.yardRect.x1 + 0.2 - x0) / step);
    const nz = Math.ceil((Math.max(this.L.house.z1, this.L.yardRect.z1) + 0.2 - z0) / step);
    const idx = (i, j) => j * nx + i;
    const free = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) free[idx(i, j)] = this.freeAt(x0 + i * step, z0 + j * step, 0.06) ? 1 : 0;
    // 吸附到离目标最近的可走网格点（网格点本身必须是空地）
    const snap = (x, z) => {
      const ci = Math.round((x - x0) / step);
      const cj = Math.round((z - z0) / step);
      let best = null;
      let bd = Infinity;
      for (let dj = -8; dj <= 8; dj++)
        for (let di = -8; di <= 8; di++) {
          const i = ci + di;
          const j = cj + dj;
          if (i < 0 || j < 0 || i >= nx || j >= nz || !free[idx(i, j)]) continue;
          const d = Math.hypot(x0 + i * step - x, z0 + j * step - z);
          if (d < bd) {
            bd = d;
            best = [i, j];
          }
        }
      return best;
    };
    const s = snap(this.player.x, this.player.z);
    const g = snap(tx, tz);
    if (!s || !g) return null;
    const dist = new Float32Array(nx * nz).fill(Infinity);
    const prev = new Int32Array(nx * nz).fill(-1);
    const open = [[0, idx(s[0], s[1])]];
    dist[idx(s[0], s[1])] = 0;
    const goal = idx(g[0], g[1]);
    const dirs = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    while (open.length) {
      open.sort((a, b) => a[0] - b[0]);
      const [, cur] = open.shift();
      if (cur === goal) break;
      const ci = cur % nx;
      const cj = Math.floor(cur / nx);
      for (const [di, dj, c] of dirs) {
        const ni = ci + di;
        const nj = cj + dj;
        if (ni < 0 || nj < 0 || ni >= nx || nj >= nz) continue;
        const n = idx(ni, nj);
        if (!free[n] || (di && dj && (!free[idx(ci + di, cj)] || !free[idx(ci, cj + dj)]))) continue;
        const nd = dist[cur] + c;
        if (nd < dist[n]) {
          dist[n] = nd;
          prev[n] = cur;
          open.push([nd + Math.hypot(ni - g[0], nj - g[1]), n]);
        }
      }
    }
    if (dist[goal] === Infinity) return null;
    const pts = [];
    for (let c = goal; c !== -1; c = prev[c]) pts.unshift({ x: x0 + (c % nx) * step, z: z0 + Math.floor(c / nx) * step });
    // 抽稀
    const out = pts.filter((_, i) => i % 3 === 0 || i === pts.length - 1).map((p) => ({ ...p, tol: 0.22 }));
    out[out.length - 1].tol = 0.12;
    return out;
  }
  autoWalkTo(x, z) {
    const path = this.planPath(x, z);
    if (path) this.autoWalk(path);
    return !!path;
  }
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
    return { x: (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / d, y: (-dx * Math.sin(yaw) - dz * Math.cos(yaw)) / d, mag: Math.min(1, 0.35 + d) };
  }

  // ———————————————————— 结算 ————————————————————
  settle(reason) {
    if (this.settled) return;
    this.settled = true;
    this.stopBuilding();
    this.closePanel();
    this.input.interruptWork();
    this.forceCameraHome();
    this.world.setTarget(null);
    this.world.showFurnitureTarget(null);
    this.ui.hud.setAction({ icon: '', label: '', mode: 'idle' });
    this.ui.hud.setAlt(null);
    this.charge = null;
    this.world.setAim(null);
    this.ui.hud.setRoller(this.state.roller, false);
    this.ui.hud.hint(null);
    this.ui.hud.hideInspect();
    this.ui.hud.hideWork();
    const st = this.state;
    const complete = reason === 'complete';
    const progress = st.progress().ratio;
    const rec = this.save.record(this.level.id, { complete, time: complete ? this.elapsed : null, progress });
    this.result = { reason, complete, progress, elapsed: this.elapsed, realPlay: this.realPlay, hint: st.hint(), rec };
    this.status = 'ending';
    if (complete) {
      sfx.play('complete');
      this.world.fxAllComplete();
      this.ui.hud.banner('完工！', 'good');
    } else {
      sfx.play('timeup');
      this.ui.hud.banner('时间到', 'bad');
    }
    setTimeout(() => {
      if (this.disposed) return; // 重玩/退出后不再触发旧回调
      this.result.after = this.capture();
      this.result.before = this.beforeImage;
      this.status = 'done';
      if (this.onSettled) this.onSettled(this.result);
    }, complete ? 1500 : 1100);
  }
}

