// 3D 场景：玩具屋剖面风格的多房间住宅 + 门外回收车与材料架，悬浮在深蓝背景上的立体底座。
// 表现完全由统一任务状态同步；光照随关卡时间在清晨/白天/黄昏/夜晚之间过渡。
import * as THREE from 'three';
import { WALL, EXT_DOOR, YARD, TRUCK, DROP_ZONE, RACK, PICK_ZONE, rectCenter } from '../logic/constants.js';
import { furnitureFootprint } from '../logic/levels.js';
import { MATERIAL_STYLES } from '../logic/materials.js';
import {
  oldWallTexture, oldFloorTexture, yardTexture, floorTileTexture, hazardTexture, pickMatTexture, doorMatTexture, paintStreakTexture,
} from './textures.js';
import {
  M, box, makePlayer, makeTrash, makeFurniture, makeMaterial, makeTruck, makeRack, makeDecor, makeRing,
  thickDashedRect, makeFixture, makePallet, makeDoorFrame, makeWindow, makeTargetFrame, makeMarker, makeAim,
} from './models.js';

const PAINT_Y0 = 0.12;
const PAINT_H = WALL.h - PAINT_Y0 - 0.05;
const PACK_H = { paint: 0.44, tile: 0.27 };

// 光照关键帧：清晨 / 白天 / 黄昏 / 夜晚
export const PHASES = {
  dawn: { bg: '#2c2d50', sky: '#ffd6c4', ground: '#4d4160', hemi: 1.15, sun: '#ffb98c', sunI: 1.7, sunPos: [12, 6, 6], lamp: 0.25, glass: '#ffd2b0', glassI: 0.7, patch: 0.55 },
  day: { bg: '#1f2643', sky: '#fff6e8', ground: '#b5a48c', hemi: 1.55, sun: '#fff0d8', sunI: 2.3, sunPos: [-6, 16, 9], lamp: 0, glass: '#e2f3ff', glassI: 0.65, patch: 0.45 },
  dusk: { bg: '#2c2238', sky: '#ffb47e', ground: '#4b3a47', hemi: 1.0, sun: '#ff8d48', sunI: 2.0, sunPos: [-13, 5.5, 4], lamp: 0.6, glass: '#ffad6b', glassI: 0.8, patch: 0.65 },
  night: { bg: '#0c1126', sky: '#55679e', ground: '#151828', hemi: 0.42, sun: '#8ea6ff', sunI: 0.42, sunPos: [-5, 14, -7], lamp: 1, glass: '#1e2d55', glassI: 0.35, patch: 0 },
};
export const PHASE_ORDER = ['dawn', 'day', 'dusk', 'night'];

function easeOutBack(k) {
  const c1 = 1.70158;
  return 1 + (c1 + 1) * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
}
function easeInOut(k) {
  return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
}
const _c1 = new THREE.Color();
const _c2 = new THREE.Color();
function lerpColor(a, b, k, out) {
  return out.copy(_c1.set(a)).lerp(_c2.set(b), k);
}

export class World {
  constructor(level, state) {
    this.level = level;
    this.state = state;
    this.L = state.L;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(PHASES.day.bg);
    this.tweens = [];
    this.time = 0;
    this.views = { trash: new Map(), furniture: new Map(), material: new Map() };
    this.markers = { trash: new Map(), furniture: new Map() };
    this.blockViews = new Map();
    this.cellViews = new Map();
    this.walls = [];
    this.decor = new Map();
    this.targetOutlines = new Map();
    this.pickables = [];
    this.lampMeshes = [];
    this.glassMats = [];
    this.patches = [];
    this.cargoCount = 0;
    this.highlightObj = null;

    this._lights();
    this._base();
    this._house();
    this._outside();
    this._surfaces();
    this._floors();
    this._items();
    this._fx();

    this.player = makePlayer();
    this.scene.add(this.player);

    const h = this.L.house;
    const t = WALL.t;
    this.boundsPoints = [];
    for (const [x, z] of [[h.x0 - t, h.z0 - t], [h.x0 - t, h.z1 + t], [YARD.x1, YARD.z0], [YARD.x1, YARD.z1], [h.x1, YARD.z0], [h.x1, YARD.z1]]) this.boundsPoints.push(new THREE.Vector3(x, 0, z));
    this.boundsPoints.push(new THREE.Vector3(h.x0 - t, WALL.h, h.z0 - t), new THREE.Vector3(h.x1 + t, WALL.h, h.z0 - t), new THREE.Vector3(h.x0 - t, WALL.h, h.z1));
    this.boundsPoints.push(new THREE.Vector3(TRUCK.x1, 1.9, TRUCK.z0));
    this.center = new THREE.Vector3((h.x0 + YARD.x1) / 2, 0.4, (Math.min(h.z0, YARD.z0) + Math.max(h.z1, YARD.z1)) / 2);
    this.setDaylight(level.daylight ? level.daylight[0] : 'day', 0);
  }

  // ———————————————————— 搭建 ————————————————————
  _lights() {
    this.hemi = new THREE.HemisphereLight('#fff6e8', '#b5a48c', 1.55);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff0d8', 2.3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -13;
    sc.right = 13;
    sc.top = 10;
    sc.bottom = -10;
    sc.near = 1;
    sc.far = 60;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.025;
    this.scene.add(this.sun, this.sun.target);
    // 每个房间一盏室内灯（夜晚亮起；数量固定，避免切换着色器）
    this.roomLights = this.L.rooms.map((r) => {
      const l = new THREE.PointLight('#ffcf8f', 0, 9, 1.6);
      l.position.set((r.inner.x0 + r.inner.x1) / 2, 2.1, (r.inner.z0 + r.inner.z1) / 2);
      l.userData.warm = !!(r.done || r.task);
      this.scene.add(l);
      return l;
    });
    this.porchLight = new THREE.PointLight('#ffd49a', 0, 7, 1.6);
    this.porchLight.position.set(this.L.house.x1 + 1.2, 2.2, (EXT_DOOR.z0 + EXT_DOOR.z1) / 2);
    this.scene.add(this.porchLight);
  }

  // 立体底座：房屋与院子坐落在带木边的平台上，悬浮在深色背景里
  _base() {
    const h = this.L.house;
    const t = WALL.t;
    const edge = M('#8a5a36', { r: 0.8 });
    const stone = M('#8c877d', { r: 0.95 });
    const top = M('#6f4a2e');
    const hs = new THREE.Mesh(new THREE.BoxGeometry(h.x1 - h.x0 + 2 * t + 0.3, 0.45, h.z1 - h.z0 + 2 * t + 0.3), [edge, edge, top, edge, edge, edge]);
    hs.position.set((h.x0 + h.x1) / 2, -0.23, (h.z0 + h.z1) / 2);
    hs.receiveShadow = true;
    this.scene.add(hs);
    const ys = new THREE.Mesh(new THREE.BoxGeometry(YARD.x1 - h.x1 + 0.3, 0.38, YARD.z1 - YARD.z0 + 0.5), [stone, stone, top, stone, stone, stone]);
    ys.position.set((h.x1 + YARD.x1) / 2 + 0.1, -0.2, (YARD.z0 + YARD.z1) / 2);
    ys.receiveShadow = true;
    this.scene.add(ys);
  }

  _house() {
    const L = this.L;
    const h = L.house;
    const t = WALL.t;
    // 房间地面：旧地面按用途区分；已装修房间是新地板
    for (const r of L.rooms) {
      const w = r.inner.x1 - r.inner.x0;
      const d = r.inner.z1 - r.inner.z0;
      let mat;
      if (r.done?.floor) mat = new THREE.MeshStandardMaterial({ map: floorTileTexture(r.done.floor, w, d), roughness: 0.6 });
      else {
        const tex = oldFloorTexture(r.kind).clone();
        tex.needsUpdate = true;
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(w / 4, d / 4);
        mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 });
      }
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
      floor.rotation.x = -Math.PI / 2;
      floor.position.set((r.inner.x0 + r.inner.x1) / 2, 0.002, (r.inner.z0 + r.inner.z1) / 2);
      floor.receiveShadow = true;
      floor.userData.pick = { kind: 'room', room: r.id };
      this.scene.add(floor);
      this.pickables.push(floor);
    }
    for (const d of L.doors) {
      const g = new THREE.Mesh(new THREE.PlaneGeometry(d.x1 - d.x0, d.z1 - d.z0), M('#b98d5f'));
      g.rotation.x = -Math.PI / 2;
      g.position.set((d.x0 + d.x1) / 2, 0.003, (d.z0 + d.z1) / 2);
      g.receiveShadow = true;
      this.scene.add(g);
    }

    // 墙体：每段独立材质，便于挡住角色时单独淡化
    const tests = {
      N: (c) => c.z < h.z0 - t,
      S: (c) => c.z > h.z1 + t,
      W: (c) => c.x < h.x0 - t,
      E: (c) => c.x > h.x1 + t,
      IX: () => false,
      IZ: () => false,
    };
    for (const w of L.walls) {
      const sx = w.x1 - w.x0;
      const sz = w.z1 - w.z0;
      const len = Math.max(sx, sz);
      const tex = oldWallTexture().clone();
      tex.needsUpdate = true;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(Math.max(0.3, len / 4), 1);
      const im = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 });
      const outer = M('#c9a27a');
      const cap = M('#f3e6cf', { r: 0.7 });
      let mats;
      if (w.side === 'N') mats = [cap, cap, cap, cap, im, outer];
      else if (w.side === 'S') mats = [cap, cap, cap, cap, outer, im];
      else if (w.side === 'W') mats = [im, outer, cap, cap, cap, cap];
      else if (w.side === 'E') mats = [outer, im, cap, cap, cap, cap];
      else if (w.side === 'IX') mats = [im, im, cap, cap, cap, cap];
      else mats = [cap, cap, cap, cap, im, im];
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, WALL.h, sz), mats);
      mesh.position.set((w.x0 + w.x1) / 2, WALL.h / 2, (w.z0 + w.z1) / 2);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const group = new THREE.Group();
      const deco = new THREE.Group();
      group.add(mesh);
      // 踢脚线
      const base = M('#6b4c33');
      if (w.side === 'N' || w.side === 'IZ') group.add(box(sx, 0.1, 0.03, base, mesh.position.x, 0.05, w.z1 + 0.015, false));
      if (w.side === 'W' || w.side === 'IX') group.add(box(0.03, 0.1, sz, base, w.x1 + 0.015, 0.05, mesh.position.z, false));
      this.scene.add(group, deco);
      this.walls.push({ ...w, group, deco, mesh, test: tests[w.side], cut: 0, fade: 1, fadeApplied: 1 });
    }

    // 门框
    for (const d of L.doors) {
      const f = makeDoorFrame(d.a1 - d.a0, d.axis, 2.2, t + 0.06);
      f.position.set(d.axis === 'x' ? d.at : (d.a0 + d.a1) / 2, 0, d.axis === 'x' ? (d.a0 + d.a1) / 2 : d.at);
      this.scene.add(f);
      if (d.kind === 'ext') this.extDoorFrame = f;
    }
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(1.4, EXT_DOOR.z1 - EXT_DOOR.z0 - 0.3), new THREE.MeshStandardMaterial({ map: doorMatTexture(), roughness: 1 }));
    mat.rotation.x = -Math.PI / 2;
    mat.position.set(h.x1 + t / 2 + 0.6, 0.012, (EXT_DOOR.z0 + EXT_DOOR.z1) / 2);
    mat.receiveShadow = true;
    this.scene.add(mat);

    // 窗（外墙内侧）+ 地面采光斑
    for (const win of L.windows) {
      const wv = makeWindow(win.w, 1.15);
      const wall = this._wallAt(win.wall === 'W' ? 'x' : 'z', win.wall === 'W' ? h.x0 : h.z0, win.at);
      if (win.wall === 'W') wv.position.set(h.x0 + 0.012, 1.45, win.at);
      else {
        wv.rotation.y = -Math.PI / 2;
        wv.position.set(win.at, 1.45, h.z0 + 0.012);
      }
      (wall ? wall.deco : this.scene).add(wv);
      this.glassMats.push(wv.userData.glass);
      const patch = new THREE.Mesh(new THREE.PlaneGeometry(1.8, win.w * 1.25), new THREE.MeshBasicMaterial({ map: patchTexture(), color: '#ffe2b0', transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
      patch.rotation.x = -Math.PI / 2;
      if (win.wall === 'W') patch.position.set(h.x0 + 1.1, 0.02, win.at);
      else {
        patch.rotation.z = Math.PI / 2;
        patch.position.set(win.at, 0.02, h.z0 + 1.1);
      }
      patch.renderOrder = 3;
      this.scene.add(patch);
      this.patches.push(patch);
    }

    // 固定设施与已装修房间的陈设
    for (const f of L.fixtures) {
      const g = makeFixture(f.kind, f.def);
      g.position.set(f.x, 0, f.z);
      g.rotation.y = f.rot || 0;
      this.scene.add(g);
    }
    for (const p of L.props) {
      if (p.solid) {
        const g = makeFixture(p.kind, p.def);
        g.position.set(p.x, 0, p.z);
        g.rotation.y = p.rot || 0;
        this.scene.add(g);
      } else this._placeDecor(p, null, true);
    }

    for (const p of L.pallets) {
      const g = makePallet();
      g.position.set(p.x, 0, p.z);
      g.userData.pick = { kind: 'pallet', room: p.room };
      this.scene.add(g);
      this.pickables.push(g);
    }
  }

  // 找到某个内墙面所在的墙体段
  _wallAt(axis, at, a) {
    for (const w of this.walls) {
      if (axis === 'z') {
        if ((Math.abs(w.z1 - at) < 0.02 || Math.abs((w.z0 + w.z1) / 2 + WALL.t / 2 - at) < 0.02) && a >= w.x0 - 0.01 && a <= w.x1 + 0.01) return w;
      } else if ((Math.abs(w.x1 - at) < 0.02 || Math.abs((w.x0 + w.x1) / 2 + WALL.t / 2 - at) < 0.02) && a >= w.z0 - 0.01 && a <= w.z1 + 0.01) return w;
    }
    return null;
  }

  // 装饰物摆放：wall 'N' 表示挂在所在房间的北墙上
  _placeDecor(d, roomId, visible) {
    const it = makeDecor(d);
    if (d.wall === 'N') {
      const room = roomId ? this.L.rooms.find((r) => r.id === roomId) : this.L.rooms.find((r) => d.x >= r.inner.x0 && d.x <= r.inner.x1 && Math.abs(r.inner.z0 - this.L.house.z0) < 0.01);
      const z = room ? room.inner.z0 : this.L.house.z0;
      it.position.set(d.x, d.y, z + 0.03);
      const wall = this._wallAt('z', z, d.x);
      (wall ? wall.deco : this.scene).add(it);
    } else {
      it.position.set(d.x, d.y || 0, d.z);
      if (d.rot !== undefined) it.rotation.y = d.rot;
      this.scene.add(it);
    }
    it.traverse((o) => {
      if (o.userData.lamp) this.lampMeshes.push(o);
    });
    it.visible = visible;
    return it;
  }

  _outside() {
    const h = this.L.house;
    const yx0 = h.x1 + WALL.t;
    const yw = YARD.x1 - yx0;
    const yd = YARD.z1 - YARD.z0;
    const yard = new THREE.Mesh(new THREE.PlaneGeometry(yw, yd), new THREE.MeshStandardMaterial({ map: yardTexture(), roughness: 0.95 }));
    yard.rotation.x = -Math.PI / 2;
    yard.position.set(yx0 + yw / 2, 0.002, (YARD.z0 + YARD.z1) / 2);
    yard.receiveShadow = true;
    this.scene.add(yard);
    // 木栅栏
    const fenceM = M('#a57348');
    const railM = M('#b8875a');
    const post = (x, z) => this.scene.add(box(0.08, 0.62, 0.08, fenceM, x, 0.31, z));
    for (const z of [YARD.z0 - 0.1, YARD.z1 + 0.1]) {
      this.scene.add(box(YARD.x1 - yx0, 0.06, 0.05, railM, (yx0 + YARD.x1) / 2, 0.45, z));
      for (let x = yx0 + 0.3; x <= YARD.x1; x += 0.7) post(x, z);
    }
    this.scene.add(box(0.05, 0.06, yd + 0.2, railM, YARD.x1 + 0.1, 0.45, 0));
    for (let z = YARD.z0; z <= YARD.z1; z += 0.7) post(YARD.x1 + 0.1, z);
    for (const f of this.L.yardFence) {
      this.scene.add(box(0.05, 0.06, f.z1 - f.z0, railM, (f.x0 + f.x1) / 2, 0.45, (f.z0 + f.z1) / 2));
      for (let z = f.z0; z <= f.z1; z += 0.7) post((f.x0 + f.x1) / 2, z);
    }
    // 院子里的盆栽
    for (const [x, z] of [[YARD.x1 - 0.4, 0.2], [h.x1 + 0.7, YARD.z1 - 0.4]]) {
      const p = makeDecor({ kind: 'plant' });
      p.position.set(x, 0, z);
      this.scene.add(p);
    }

    this.truck = makeTruck(TRUCK.x1 - TRUCK.x0, TRUCK.z1 - TRUCK.z0);
    this.truck.position.set(TRUCK.x0, 0, (TRUCK.z0 + TRUCK.z1) / 2);
    this.truck.userData.pick = { kind: 'truck' };
    this.scene.add(this.truck);
    this.pickables.push(this.truck);
    const dz = DROP_ZONE;
    const drop = new THREE.Mesh(new THREE.PlaneGeometry(dz.x1 - dz.x0, dz.z1 - dz.z0), new THREE.MeshStandardMaterial({ map: hazardTexture(), roughness: 0.9 }));
    drop.rotation.x = -Math.PI / 2;
    drop.position.set((dz.x0 + dz.x1) / 2, 0.012, (dz.z0 + dz.z1) / 2);
    drop.receiveShadow = true;
    drop.userData.pick = { kind: 'truck' };
    this.scene.add(drop);
    this.pickables.push(drop);

    this.rack = makeRack(this.level.rackStyles, RACK.x1 - RACK.x0, RACK.z1 - RACK.z0);
    const rc = rectCenter(RACK);
    this.rack.position.set(rc.x, 0, rc.z);
    this.rack.userData.pick = { kind: 'rack' };
    this.scene.add(this.rack);
    this.pickables.push(this.rack);
    const pz = PICK_ZONE;
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(pz.x1 - pz.x0, pz.z1 - pz.z0), new THREE.MeshStandardMaterial({ map: pickMatTexture(), roughness: 0.9 }));
    pm.rotation.x = -Math.PI / 2;
    pm.position.set((pz.x0 + pz.x1) / 2, 0.012, (pz.z0 + pz.z1) / 2);
    pm.receiveShadow = true;
    pm.userData.pick = { kind: 'rack' };
    this.scene.add(pm);
    this.pickables.push(pm);
  }

  // 墙块平面：北墙朝 +z，西墙朝 +x
  _facePlane(s, b, offset, mat) {
    const g = new THREE.PlaneGeometry(s.blockW + 0.004, PAINT_H);
    g.translate(0, PAINT_H / 2, 0);
    const m = new THREE.Mesh(g, mat);
    if (s.axis === 'z') m.position.set(b.c, PAINT_Y0, s.at + offset);
    else {
      m.rotation.y = Math.PI / 2;
      m.position.set(s.at + offset, PAINT_Y0, b.c);
    }
    m.receiveShadow = true;
    return m;
  }

  _surfaces() {
    const streak = paintStreakTexture();
    for (const s of this.state.surfaces) {
      for (const b of s.blocks) {
        const wall = this._wallAt(s.axis, s.at, b.c);
        const parent = wall ? wall.deco : this.scene;
        const base = this._facePlane(s, b, 0.012, new THREE.MeshStandardMaterial({ map: streak, roughness: 0.7, color: '#ffffff' }));
        const over = this._facePlane(s, b, 0.018, new THREE.MeshStandardMaterial({ map: streak, roughness: 0.7, color: '#ffffff' }));
        base.visible = false;
        over.visible = false;
        parent.add(base, over);
        base.userData.pick = { kind: 'block', sid: s.id, i: b.i };
        this.pickables.push(base);
        this.blockViews.set(`${s.id}:${b.i}`, { base, over, color: null, wall });
      }
      // 整面刷好后补顶线
      const trim = s.axis === 'z'
        ? box(s.a1 - s.a0 + 0.04, 0.07, 0.05, M('#fbf5ea', { r: 0.5 }), (s.a0 + s.a1) / 2, PAINT_Y0 + PAINT_H + 0.01, s.at + 0.03, false)
        : box(0.05, 0.07, s.a1 - s.a0 + 0.04, M('#fbf5ea', { r: 0.5 }), s.at + 0.03, PAINT_Y0 + PAINT_H + 0.01, (s.a0 + s.a1) / 2, false);
      trim.visible = false;
      const wall = this._wallAt(s.axis, s.at, (s.a0 + s.a1) / 2);
      (wall ? wall.deco : this.scene).add(trim);
      this.blockViews.set(`${s.id}:trim`, trim);
    }
    // 已装修房间的墙面（只做表现）
    for (const s of this.L.decoFaces) {
      const mat = new THREE.MeshStandardMaterial({ map: streak, roughness: 0.7, color: MATERIAL_STYLES[s.paint].color });
      for (const b of s.blocks) {
        const wall = this._wallAt(s.axis, s.at, b.c);
        (wall ? wall.deco : this.scene).add(this._facePlane(s, b, 0.012, mat));
      }
      const trim = s.axis === 'z'
        ? box(s.a1 - s.a0 + 0.04, 0.07, 0.05, M('#fbf5ea'), (s.a0 + s.a1) / 2, PAINT_Y0 + PAINT_H + 0.01, s.at + 0.03, false)
        : box(0.05, 0.07, s.a1 - s.a0 + 0.04, M('#fbf5ea'), s.at + 0.03, PAINT_Y0 + PAINT_H + 0.01, (s.a0 + s.a1) / 2, false);
      const wall = this._wallAt(s.axis, s.at, (s.a0 + s.a1) / 2);
      (wall ? wall.deco : this.scene).add(trim);
    }
  }

  _floors() {
    for (const f of this.state.floors) {
      const W = f.rect.x1 - f.rect.x0;
      const D = f.rect.z1 - f.rect.z0;
      const tex = floorTileTexture(f.tile, W, D);
      for (const c of f.cells) {
        const g = new THREE.PlaneGeometry(f.cw, f.ch);
        const uv = g.attributes.uv;
        for (let k = 0; k < uv.count; k++) {
          const u = uv.getX(k);
          const v = uv.getY(k);
          uv.setXY(k, (c.c + u) / f.cols, 1 - (c.r + (1 - v)) / f.rows);
        }
        const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, transparent: true }));
        m.rotation.x = -Math.PI / 2;
        m.position.set(c.cx, 0.01, c.cz);
        m.receiveShadow = true;
        m.visible = false;
        m.userData.base = m.position.clone();
        m.userData.pick = { kind: 'cell', fid: f.id, i: c.i };
        this.scene.add(m);
        this.pickables.push(m);
        this.cellViews.set(`${f.id}:${c.i}`, m);
      }
    }
  }

  _items() {
    this.state.trash.forEach((t, i) => {
      const g = makeTrash(t.kind, i + 1);
      g.userData.pick = { kind: 'trash', id: t.id };
      this.scene.add(g);
      this.pickables.push(g);
      this.views.trash.set(t.id, g);
      const mk = makeMarker('trash');
      this.scene.add(mk);
      this.markers.trash.set(t.id, mk);
    });
    for (const f of this.state.furniture) {
      const g = makeFurniture(f.kind, { covered: f.covered });
      g.userData.pick = { kind: 'furniture', id: f.id };
      this.scene.add(g);
      this.pickables.push(g);
      this.views.furniture.set(f.id, g);
      const fp = furnitureFootprint(f.kind, f.cfg.target.x, f.cfg.target.z, f.cfg.target.rot);
      const o = thickDashedRect(fp.x1 - fp.x0, fp.z1 - fp.z0, '#ffffff', 0.06, 0.2, 0.12);
      o.position.set((fp.x0 + fp.x1) / 2, 0.03, (fp.z0 + fp.z1) / 2);
      o.visible = false;
      this.scene.add(o);
      this.targetOutlines.set(f.id, o);
      const mk = makeMarker('furniture');
      this.scene.add(mk);
      this.markers.furniture.set(f.id, mk);
    }
    for (const [room, list] of Object.entries(this.level.decor || {})) {
      this.decor.set(room, list.map((d) => this._placeDecor(d, room, false)));
    }
  }

  _fx() {
    this.maxParticles = 240;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    this.particleMesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: '#ffffff' }), this.maxParticles);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.count = 0;
    this.particleMesh.frustumCulled = false;
    this.scene.add(this.particleMesh);
    this.particles = [];
    this._pm = new THREE.Matrix4();
    this._pq = new THREE.Quaternion();
    this._ps = new THREE.Vector3();
    this._axis = new THREE.Vector3(0.3, 1, 0.2).normalize();

    this.frame = makeTargetFrame();
    this.frame.visible = false;
    this.scene.add(this.frame);
    this.ring = makeRing(0.6, '#ffffff');
    this.ring.material.opacity = 0.55;
    this.ring.visible = false;
    this.scene.add(this.ring);
    this.aim = makeAim();
    this.aim.visible = false;
    this.scene.add(this.aim);
    this._ray = new THREE.Ray();
    this._box = new THREE.Box3();
    this._hit = new THREE.Vector3();
  }

  // ———————————————————— 昼夜光照 ————————————————————
  // a、b 为相邻阶段名，k 为 0..1 的过渡比例
  setDaylight(a, k = 0, b = a) {
    const A = PHASES[a];
    const B = PHASES[b];
    const mix = (x, y) => x + (y - x) * k;
    lerpColor(A.bg, B.bg, k, this.scene.background);
    lerpColor(A.sky, B.sky, k, this.hemi.color);
    lerpColor(A.ground, B.ground, k, this.hemi.groundColor);
    this.hemi.intensity = mix(A.hemi, B.hemi) * (this._brighten || 1);
    lerpColor(A.sun, B.sun, k, this.sun.color);
    this.sun.intensity = mix(A.sunI, B.sunI) * (this._brighten || 1);
    const c = this.center || new THREE.Vector3(1, 0, 0);
    this.sun.position.set(c.x + mix(A.sunPos[0], B.sunPos[0]), mix(A.sunPos[1], B.sunPos[1]), c.z + mix(A.sunPos[2], B.sunPos[2]));
    this.sun.target.position.set(c.x, 0, c.z);
    const lamp = mix(A.lamp, B.lamp);
    this.lampLevel = lamp;
    for (const l of this.roomLights) l.intensity = lamp * (l.userData.warm ? 9 : 4);
    this.porchLight.intensity = lamp * 6;
    for (const m of this.lampMeshes) {
      if (m.material.emissive) m.material.emissiveIntensity = 0.25 + lamp * 1.6;
    }
    for (const g of this.glassMats) {
      lerpColor(A.glass, B.glass, k, g.emissive);
      g.emissiveIntensity = mix(A.glassI, B.glassI);
    }
    const patch = mix(A.patch, B.patch);
    for (const p of this.patches) {
      p.visible = patch > 0.02;
      p.material.opacity = patch;
      p.material.color.copy(this.sun.color);
    }
  }

  // ———————————————————— 反馈 ————————————————————
  tween(dur, update, done) {
    this.tweens.push({ t: 0, dur, update, done });
  }

  burst(pos, color, n = 12, { speed = 2.2, up = 2.2, size = 0.07, life = 0.6, gravity = 7, spread = 1 } = {}) {
    const col = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= this.maxParticles) this.particles.shift();
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.6);
      this.particles.push({
        p: pos.clone(),
        v: new THREE.Vector3(Math.cos(a) * s * spread, up * (0.5 + Math.random() * 0.7), Math.sin(a) * s * spread),
        life,
        max: life,
        size: size * (0.6 + Math.random() * 0.8),
        color: col.clone(),
        g: gravity,
        rot: Math.random() * 3,
      });
    }
  }

  fxPick(x, z) {
    this.burst(new THREE.Vector3(x, 0.15, z), '#d9cbb0', 8, { speed: 1.4, up: 1.2, size: 0.05, life: 0.4 });
  }

  fxTruckLoad(trash) {
    const body = this.truck.userData.body;
    this.tween(0.4, (k) => {
      body.position.y = -Math.sin(k * Math.PI) * 0.12 * (1 - k * 0.5);
    }, () => (body.position.y = 0));
    const proxy = makeTrash(trash.kind, this.cargoCount + 3);
    const slots = [[0.6, -0.5], [1.6, 0.45], [1.5, -0.5], [0.6, 0.45], [2.2, 0], [1.0, 0]];
    const s = slots[this.cargoCount % slots.length];
    proxy.scale.setScalar(0.6);
    proxy.position.set(s[0], Math.floor(this.cargoCount / slots.length) * 0.35, s[1]);
    proxy.rotation.y = this.cargoCount * 1.3;
    this.truck.userData.cargo.add(proxy);
    this.cargoCount++;
  }

  fxPalletDrop(roomId) {
    const p = this.L.pallets.find((x) => x.room === roomId);
    this.burst(new THREE.Vector3(p.x, 0.3, p.z), '#e8dcc4', 8, { speed: 1.2, up: 1.4, size: 0.05, life: 0.4 });
  }

  fxDip(color, x, z) {
    this.burst(new THREE.Vector3(x, 0.55, z), MATERIAL_STYLES[color].color, 10, { speed: 1, up: 1.6, size: 0.06, life: 0.45 });
  }

  fxEmptyPack(x, z) {
    this.burst(new THREE.Vector3(x, 0.3, z), '#ffffff', 10, { speed: 1.4, up: 1.6, size: 0.05, life: 0.45 });
  }

  fxLand(x, z) {
    this.burst(new THREE.Vector3(x, 0.1, z), '#e8dcc4', 10, { speed: 1.8, up: 1.1, size: 0.06, life: 0.4 });
  }

  fxBlockDone(sid, i, correct) {
    const s = this.state.surface(sid);
    const b = s.blocks[i];
    const p = s.axis === 'z' ? new THREE.Vector3(b.c, 1.3, s.at + 0.15) : new THREE.Vector3(s.at + 0.15, 1.3, b.c);
    this.burst(p, MATERIAL_STYLES[b.color].color, correct ? 12 : 6, { speed: 1, up: 1.2, size: 0.06, life: 0.5 });
    const v = this.blockViews.get(`${sid}:${i}`);
    v.base.material.emissive.set('#ffffff');
    this.tween(0.3, (k) => (v.base.material.emissiveIntensity = 0.35 * (1 - k)), () => (v.base.material.emissiveIntensity = 0));
  }

  fxCellDone(fid, i) {
    const m = this.cellViews.get(`${fid}:${i}`);
    const b = m.userData.base;
    this.burst(new THREE.Vector3(b.x, 0.08, b.z), '#e8dcc4', 10, { speed: 1.8, up: 1.0, size: 0.06, life: 0.4 });
    m.userData.bounce = 0.0001;
  }

  fxFurniturePlaced(fid) {
    const g = this.views.furniture.get(fid);
    this.burst(new THREE.Vector3(g.position.x, 0.15, g.position.z), '#ffffff', 10, { speed: 1.6, up: 1.0, size: 0.06, life: 0.4 });
    this.tween(0.25, (k) => g.scale.set(1 + Math.sin(k * Math.PI) * 0.05, 1 - Math.sin(k * Math.PI) * 0.07, 1 + Math.sin(k * Math.PI) * 0.05), () => g.scale.set(1, 1, 1));
  }

  fxRoomComplete(roomId) {
    const items = this.decor.get(roomId) || [];
    items.forEach((it, i) => {
      it.visible = true;
      it.scale.setScalar(0.001);
      const delay = i * 0.1;
      this.tween(0.45 + delay, (k) => {
        const kk = Math.max(0, (k * (0.45 + delay) - delay) / 0.45);
        it.scale.setScalar(Math.max(0.001, easeOutBack(Math.min(1, kk))));
      }, () => it.scale.setScalar(1));
    });
    const r = this.L.rooms.find((x) => x.id === roomId).inner;
    const glow = makeRing(2.0, '#fff1a8');
    glow.position.set((r.x0 + r.x1) / 2, 0.04, (r.z0 + r.z1) / 2);
    this.scene.add(glow);
    this.tween(0.9, (k) => {
      glow.scale.setScalar(0.6 + k);
      glow.material.opacity = 0.8 * (1 - k);
    }, () => {
      this.scene.remove(glow);
      glow.geometry.dispose();
    });
  }

  fxAllComplete() {
    this.tween(1.0, (k) => (this._brighten = 1 + 0.25 * k));
  }

  fly(group, to, { dur = 0.3, arc = 0.7, rotTo = null, scaleTo = null, done } = {}) {
    const from = group.position.clone();
    const r0 = group.rotation.y;
    const s0 = group.scale.x;
    group.userData.flying = true;
    this.tween(dur, (k) => {
      const e = easeInOut(k);
      group.position.lerpVectors(from, to, e);
      group.position.y += Math.sin(k * Math.PI) * arc;
      if (rotTo !== null) {
        const d = Math.atan2(Math.sin(rotTo - r0), Math.cos(rotTo - r0));
        group.rotation.y = r0 + d * e;
      }
      if (scaleTo !== null) group.scale.setScalar(s0 + (scaleTo - s0) * e);
    }, () => {
      group.position.copy(to);
      if (rotTo !== null) group.rotation.y = rotTo;
      if (scaleTo !== null) group.scale.setScalar(scaleTo);
      group.userData.flying = false;
      if (done) done();
    });
  }

  // 投掷：线性水平运动 + 抛物线高度 + 翻滚
  throwFly(group, from, to, dur, peak, done) {
    group.userData.flying = true;
    const r0 = group.rotation.y;
    this.tween(dur, (k) => {
      group.position.set(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k + Math.sin(k * Math.PI) * peak, from.z + (to.z - from.z) * k);
      group.rotation.y = r0 + k * 4;
      group.rotation.x = Math.sin(k * Math.PI) * 0.6;
    }, () => {
      group.position.copy(to);
      group.rotation.x = 0;
      group.userData.flying = false;
      if (done) done();
    });
  }

  // 瞄准：points 为抛物线采样点，null 则隐藏
  setAim(points, landing, ok = true) {
    if (!points) {
      this.aim.visible = false;
      return;
    }
    this.aim.visible = true;
    const { dots, ring, mat } = this.aim.userData;
    dots.forEach((d, i) => {
      const p = points[Math.min(points.length - 1, Math.round((i / (dots.length - 1)) * (points.length - 1)))];
      d.position.copy(p);
    });
    ring.position.set(landing.x, 0.04, landing.z);
    // 能落进车斗或托盘时落点圈变绿
    mat.color.set('#ffffff');
    ring.material.color.set(ok ? '#7fe0a0' : '#ffffff');
    ring.scale.setScalar(ok ? 1.25 : 1);
  }

  // ———————————————————— 状态同步 ————————————————————
  ensureMaterialView(m) {
    let g = this.views.material.get(m.id);
    if (!g) {
      g = makeMaterial(m.styleId);
      g.userData.pick = { kind: 'material', id: m.id };
      this.scene.add(g);
      this.pickables.push(g);
      this.views.material.set(m.id, g);
    }
    return g;
  }

  removeMaterialView(mid) {
    const g = this.views.material.get(mid);
    if (!g) return;
    this.scene.remove(g);
    this.views.material.delete(mid);
    const i = this.pickables.indexOf(g);
    if (i >= 0) this.pickables.splice(i, 1);
  }

  carryPose(kind, player, out) {
    const a = player.facing;
    const bob = player.moving ? Math.abs(Math.sin(player.walkPhase * 2)) * 0.04 : 0;
    if (kind === 'material') out.set(player.x + Math.sin(a) * 0.42, 0.55 + bob, player.z + Math.cos(a) * 0.42);
    else if (kind === 'trash') out.set(player.x + Math.sin(a) * 0.15, 1.45 + bob, player.z + Math.cos(a) * 0.15);
    else out.set(player.x + Math.sin(a) * 0.1, 1.5 + bob, player.z + Math.cos(a) * 0.1);
    return out;
  }

  syncItems(player) {
    const st = this.state;
    const bob = Math.sin(this.time * 2.4) * 0.05;
    for (const t of st.trash) {
      const g = this.views.trash.get(t.id);
      const mk = this.markers.trash.get(t.id);
      mk.visible = t.state === 'loose' && !g.userData.flying;
      if (mk.visible) mk.position.set(t.x, 1.15 + bob, t.z);
      if (g.userData.flying) continue;
      if (t.state === 'loaded') g.visible = false;
      else if (t.state === 'held') {
        g.visible = true;
        this.carryPose('trash', player, g.position);
        g.rotation.y = player.facing;
      } else {
        g.visible = true;
        g.position.set(t.x, 0, t.z);
        g.rotation.y = t.rot;
      }
    }
    for (const f of st.furniture) {
      const g = this.views.furniture.get(f.id);
      const mk = this.markers.furniture.get(f.id);
      mk.visible = f.state === 'loose' && !g.userData.flying;
      if (mk.visible) mk.position.set(f.x, 1.55 + bob, f.z);
      if (!f.covered && !g.userData.uncovered) {
        g.traverse((o) => {
          if (o.userData.isCover) o.visible = false;
        });
        g.userData.uncovered = true;
      }
      if (g.userData.flying) continue;
      if (f.state === 'held') {
        this.carryPose('furniture', player, g.position);
        g.rotation.y = player.facing;
      } else {
        g.position.set(f.x, 0, f.z);
        g.rotation.y = f.rot;
      }
    }
    for (const m of st.materials) {
      if (m.state === 'returned' || m.state === 'empty') {
        this.removeMaterialView(m.id);
        continue;
      }
      const g = this.ensureMaterialView(m);
      if (g.userData.flying) continue;
      if (m.state === 'held') {
        this.carryPose('material', player, g.position);
        g.rotation.y = player.facing + Math.PI / 2;
      } else if (m.state === 'pallet') {
        const p = this.L.pallets.find((x) => x.room === m.room);
        const slot = p.slots[m.slot];
        let y = 0.14;
        if (slot.level) {
          const below = st.materials.find((o) => o.state === 'pallet' && o.room === m.room && o.slot === m.slot - 2);
          y += below ? PACK_H[below.type] : 0;
        }
        g.position.set(slot.x, y, slot.z);
        g.rotation.y = 0;
      } else {
        g.position.set(m.x, 0, m.z);
        g.rotation.y = m.rot || 0;
      }
    }
  }

  syncSurfaces() {
    for (const s of this.state.surfaces) {
      let allOk = true;
      for (const b of s.blocks) {
        const v = this.blockViews.get(`${s.id}:${b.i}`);
        v.base.visible = !!b.color;
        if (b.color && v.color !== b.color) {
          v.base.material.color.set(MATERIAL_STYLES[b.color].color);
          v.color = b.color;
        }
        const showOver = b.prog > 0 && !!b.progColor;
        v.over.visible = showOver;
        if (showOver) {
          v.over.material.color.set(MATERIAL_STYLES[b.progColor].color);
          v.over.scale.y = Math.max(0.001, b.prog);
        }
        if (b.color !== s.paint) allOk = false;
      }
      this.blockViews.get(`${s.id}:trim`).visible = allOk;
    }
  }

  syncFloors(dt) {
    for (const f of this.state.floors) {
      for (const c of f.cells) {
        const m = this.cellViews.get(`${f.id}:${c.i}`);
        const b = m.userData.base;
        if (c.laid) {
          m.visible = true;
          m.material.opacity = 1;
          m.material.transparent = false;
          if (m.userData.bounce !== undefined) {
            m.userData.bounce += dt / 0.22;
            const k = Math.min(1, m.userData.bounce);
            m.position.set(b.x, b.y + Math.sin(k * Math.PI) * 0.05, b.z);
            if (k >= 1) delete m.userData.bounce;
          } else m.position.copy(b);
          m.scale.setScalar(1);
        } else if (c.prog > 0) {
          m.visible = true;
          m.material.transparent = true;
          m.material.opacity = 0.35 + 0.65 * c.prog;
          m.position.set(b.x, b.y + (1 - c.prog) * 0.3, b.z);
          m.scale.setScalar(0.55 + 0.45 * c.prog);
        } else m.visible = false;
      }
    }
  }

  // 前墙按观察方向降为矮墙；挡住角色的墙体淡化成半透明
  updateWalls(camPos, dt, focus) {
    let focusDist = 0;
    if (focus) {
      this._ray.origin.copy(camPos);
      this._ray.direction.set(focus.x - camPos.x, 1.0 - camPos.y, focus.z - camPos.z);
      focusDist = this._ray.direction.length();
      this._ray.direction.normalize();
    }
    for (const w of this.walls) {
      const want = w.test(camPos) ? 1 : 0;
      w.cut += (want - w.cut) * Math.min(1, dt * 12);
      if (Math.abs(w.cut - want) < 0.01) w.cut = want;
      const s = 1 - 0.84 * w.cut;
      w.group.scale.y = s;
      w.deco.visible = w.cut < 0.35;
      // 遮挡检测
      let fadeWant = 1;
      if (focus && w.cut < 0.5) {
        this._box.min.set(w.x0, 0, w.z0);
        this._box.max.set(w.x1, WALL.h, w.z1);
        const hit = this._ray.intersectBox(this._box, this._hit);
        if (hit && camPos.distanceTo(hit) < focusDist - 0.2) fadeWant = 0.22;
      }
      w.fade += (fadeWant - w.fade) * Math.min(1, dt * 10);
      if (Math.abs(w.fade - w.fadeApplied) > 0.02 || (w.fade !== w.fadeApplied && Math.abs(w.fade - fadeWant) < 0.02)) {
        if (Math.abs(w.fade - fadeWant) < 0.02) w.fade = fadeWant;
        this._applyFade(w, w.fade);
      }
    }
    if (this.extDoorFrame) {
      const e = this.walls.find((w) => w.side === 'E');
      for (const c of this.extDoorFrame.children) if (c.userData.lintel) c.visible = !e || e.cut < 0.35;
    }
  }

  _applyFade(w, f) {
    w.fadeApplied = f;
    const set = (o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (m.userData.baseOpacity === undefined) {
          m.userData.baseOpacity = m.opacity;
          m.userData.baseTransparent = m.transparent;
        }
        m.opacity = m.userData.baseOpacity * f;
        m.transparent = f < 0.999 || m.userData.baseTransparent;
        m.depthWrite = f > 0.999;
      }
    };
    w.group.traverse(set);
    w.deco.traverse(set);
  }

  snapWalls(camPos) {
    for (const w of this.walls) {
      w.cut = w.test(camPos) ? 1 : 0;
      w.fade = 1;
      if (w.fadeApplied !== 1) this._applyFade(w, 1);
    }
    this.updateWalls(camPos, 0, null);
  }

  // 当前操作目标：墙块/地格用细框，物件用轻微提亮；无目标时不显示任何标记
  setTarget(t) {
    if (this.highlightObj && this.highlightObj !== t?.object) this._emissive(this.highlightObj, 0);
    this.highlightObj = null;
    this.frame.visible = false;
    this.ring.visible = false;
    if (!t) return;
    if (t.block) {
      const s = this.state.surface(t.block.sid);
      const b = s.blocks[t.block.i];
      this.frame.userData.setSize(s.blockW - 0.06, PAINT_H - 0.06, 0.045);
      if (s.axis === 'z') {
        this.frame.rotation.set(0, 0, 0);
        this.frame.position.set(b.c, PAINT_Y0 + PAINT_H / 2, s.at + 0.03);
      } else {
        this.frame.rotation.set(0, Math.PI / 2, 0);
        this.frame.position.set(s.at + 0.03, PAINT_Y0 + PAINT_H / 2, b.c);
      }
      this.frame.visible = true;
    } else if (t.cell) {
      const f = this.state.floor(t.cell.fid);
      const c = f.cells[t.cell.i];
      this.frame.userData.setSize(f.cw - 0.1, f.ch - 0.1, 0.05);
      this.frame.rotation.set(-Math.PI / 2, 0, 0);
      this.frame.position.set(c.cx, 0.03, c.cz);
      this.frame.visible = true;
    } else if (t.object) {
      this.highlightObj = t.object;
      this._emissive(t.object, 0.22);
    } else if (t.ring) {
      this.ring.position.set(t.ring.x, 0.03, t.ring.z);
      this.ring.scale.setScalar((t.ring.r || 0.6) / 0.6);
      this.ring.visible = true;
    }
    this.frame.userData.mat.color.set(t.bad ? '#ffb199' : '#ffffff');
  }

  _emissive(obj, k) {
    obj.traverse((o) => {
      if (!o.isMesh || !o.material || Array.isArray(o.material) || !o.material.emissive) return;
      if (o.userData.baseEmissive === undefined) {
        o.userData.baseEmissive = o.material.emissive.getHex();
        o.userData.baseEI = o.material.emissiveIntensity;
      }
      if (k > 0) {
        o.material.emissive.set('#fff1c4');
        o.material.emissiveIntensity = k;
      } else {
        o.material.emissive.setHex(o.userData.baseEmissive);
        o.material.emissiveIntensity = o.userData.baseEI;
      }
    });
  }

  showFurnitureTarget(fid) {
    for (const [id, o] of this.targetOutlines) o.visible = id === fid && this.state.furniture.find((f) => f.id === id).state !== 'placed';
  }

  raycast(ndc, camera) {
    const rc = new THREE.Raycaster();
    rc.setFromCamera(ndc, camera);
    const hits = rc.intersectObjects(this.pickables, true);
    for (const h of hits) {
      let o = h.object;
      while (o && !o.userData.pick) o = o.parent;
      if (!o) continue;
      const kind = o.userData.pick.kind;
      if (kind === 'block') {
        const v = this.blockViews.get(`${o.userData.pick.sid}:${o.userData.pick.i}`);
        if (v.wall && !v.wall.deco.visible) continue;
      } else if (kind !== 'cell') {
        let vis = true;
        for (let p = o; p; p = p.parent) if (!p.visible) vis = false;
        if (!vis) continue;
      }
      return { ...o.userData.pick, point: h.point };
    }
    return null;
  }

  update(simDt, realDt, camera, player, { roller } = {}) {
    this.time += simDt;
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tw = this.tweens[i];
      tw.t += simDt;
      const k = Math.min(1, tw.t / tw.dur);
      tw.update(k);
      if (k >= 1) {
        this.tweens.splice(i, 1);
        if (tw.done) tw.done();
      }
    }
    if (player) this.syncItems(player);
    this.syncSurfaces();
    this.syncFloors(simDt);
    const head = this.player.userData.rollerHead;
    if (head && roller) head.material.color.set(roller.color && roller.units > 0 ? MATERIAL_STYLES[roller.color].color : '#f2f2f2');
    const pm = this.particleMesh;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= simDt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.v.y -= p.g * simDt;
      p.p.addScaledVector(p.v, simDt);
      if (p.p.y < 0.02) {
        p.p.y = 0.02;
        p.v.multiplyScalar(0.5);
      }
      p.rot += simDt * 6;
    }
    let n = 0;
    for (const p of this.particles) {
      const s = p.size * Math.min(1, (p.life / p.max) * 2.2);
      this._ps.set(s, s, s);
      this._pq.setFromAxisAngle(this._axis, p.rot);
      this._pm.compose(p.p, this._pq, this._ps);
      pm.setMatrixAt(n, this._pm);
      pm.setColorAt(n, p.color);
      n++;
    }
    pm.count = n;
    pm.instanceMatrix.needsUpdate = true;
    if (pm.instanceColor) pm.instanceColor.needsUpdate = true;
    if (camera) this.updateWalls(camera.position, realDt, player);
  }

  syncAllInstant(player) {
    for (const r of this.state.rooms) if (r.celebrated) for (const it of this.decor.get(r.id) || []) it.visible = true;
    this.syncItems(player);
    this.syncSurfaces();
    this.syncFloors(0);
  }

  dispose() {
    this.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
    });
  }
}

// 窗前地面采光斑（径向渐变）
let _patch = null;
function patchTexture() {
  if (_patch) return _patch;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  // 窗棂影子
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(60, 0, 8, 128);
  ctx.fillRect(0, 56, 128, 6);
  _patch = new THREE.CanvasTexture(c);
  return _patch;
}

