// 3D 场景：连续住宅平面 + 门外回收车与材料架。表现完全由统一任务状态同步，默认画面不放任务文字与标记。
import * as THREE from 'three';
import { WALL, EXT_DOOR, YARD, TRUCK, DROP_ZONE, RACK, PICK_ZONE, rectCenter } from '../logic/constants.js';
import { furnitureFootprint } from '../logic/levels.js';
import { MATERIAL_STYLES } from '../logic/materials.js';
import {
  oldWallTexture, oldFloorTexture, yardTexture, grassTexture, floorTileTexture, hazardTexture, pickMatTexture,
  doorMatTexture, paintStreakTexture,
} from './textures.js';
import {
  M, box, sphere, makePlayer, makeTrash, makeFurniture, makeMaterial, makeTruck, makeRack, makeDecor, makeRing,
  thickDashedRect, makeFixture, makePallet, makeDoorFrame, makeWindow, makeTargetFrame,
} from './models.js';

const PAINT_Y0 = 0.12;
const PAINT_H = WALL.h - PAINT_Y0 - 0.05;
const PACK_H = { paint: 0.44, tile: 0.27 };

function easeOutBack(k) {
  const c1 = 1.70158;
  return 1 + (c1 + 1) * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
}
function easeInOut(k) {
  return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
}

export class World {
  constructor(level, state) {
    this.level = level;
    this.state = state;
    this.L = state.L;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#e9e2d4');
    this.tweens = [];
    this.time = 0;
    this.views = { trash: new Map(), furniture: new Map(), material: new Map() };
    this.blockViews = new Map();
    this.cellViews = new Map();
    this.walls = [];
    this.decor = new Map();
    this.targetOutlines = new Map();
    this.pickables = [];
    this.cargoCount = 0;
    this.highlightObj = null;

    this._lights();
    this._environment();
    this._house();
    this._outside();
    this._surfaces();
    this._floors();
    this._items();
    this._fx();

    this.player = makePlayer();
    this.scene.add(this.player);

    const h = this.L.house;
    this.boundsPoints = [];
    for (const x of [h.x0 - WALL.t, YARD.x1]) for (const z of [h.z0 - WALL.t, h.z1 + WALL.t]) this.boundsPoints.push(new THREE.Vector3(x, 0, z));
    this.boundsPoints.push(new THREE.Vector3(h.x0 - WALL.t, WALL.h, h.z0 - WALL.t));
    this.boundsPoints.push(new THREE.Vector3(h.x1 + WALL.t, WALL.h, h.z0 - WALL.t));
    this.boundsPoints.push(new THREE.Vector3(TRUCK.x1, 1.9, TRUCK.z0));
    this.center = new THREE.Vector3((h.x0 + YARD.x1) / 2, 0.4, (h.z0 + h.z1) / 2);
  }

  // ———————————————————— 搭建 ————————————————————
  _lights() {
    this.hemi = new THREE.HemisphereLight('#fffaf0', '#b8a68c', 1.7);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff1dc', 2.1);
    this.sun.position.set(4, 18, 9);
    this.sun.target.position.set(1, 0, 0);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -11;
    sc.right = 11;
    sc.top = 8;
    sc.bottom = -8;
    sc.near = 1;
    sc.far = 40;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun, this.sun.target);
  }

  _environment() {
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 1 }));
    grass.rotation.x = -Math.PI / 2;
    grass.position.set(2, -0.02, 0);
    grass.receiveShadow = true;
    this.scene.add(grass);
    // 外围小灌木：低存在感，放在画面边缘
    const leaf = M('#9fbf86');
    const leaf2 = M('#b3cc98');
    const h = this.L.house;
    const spots = [[h.x0 - 1.8, -5.6], [h.x0 + 2, -6.0], [0.5, -6.2], [5.5, -5.9], [9.5, -5.8], [h.x0 - 2.0, 1.5]];
    spots.forEach(([x, z], i) => {
      const b = new THREE.Group();
      b.add(sphere(0.7, i % 2 ? leaf : leaf2, 0, 0.45, 0, 12));
      b.add(sphere(0.5, i % 2 ? leaf2 : leaf, 0.55, 0.35, 0.2, 10));
      b.position.set(x, 0, z);
      this.scene.add(b);
    });
  }

  _house() {
    const L = this.L;
    const h = L.house;
    const t = WALL.t;
    for (const r of L.rooms) {
      const w = r.inner.x1 - r.inner.x0;
      const d = r.inner.z1 - r.inner.z0;
      const tex = oldFloorTexture(r.kind).clone();
      tex.needsUpdate = true;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(w / 4, d / 4);
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
      floor.rotation.x = -Math.PI / 2;
      floor.position.set((r.inner.x0 + r.inner.x1) / 2, 0.002, (r.inner.z0 + r.inner.z1) / 2);
      floor.receiveShadow = true;
      floor.userData.pick = { kind: 'room', room: r.id };
      this.scene.add(floor);
      this.pickables.push(floor);
    }
    for (const d of L.doors) {
      const g = new THREE.Mesh(new THREE.PlaneGeometry(t + 0.02, d.z1 - d.z0), M('#cdb79a'));
      g.rotation.x = -Math.PI / 2;
      g.position.set(d.kind === 'ext' ? h.x1 + t / 2 : (d.x0 + d.x1) / 2, 0.003, (d.z0 + d.z1) / 2);
      g.receiveShadow = true;
      this.scene.add(g);
    }

    // 墙体：内侧旧墙面、外侧暖色外墙、顶部浅色压顶，体现厚度
    const inner = (len) => {
      const tex = oldWallTexture().clone();
      tex.needsUpdate = true;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(Math.max(0.3, len / 4), 1);
      return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 });
    };
    const outer = M('#e7b796');
    const cap = M('#f6ecdc', { r: 0.7 });
    const base = M('#7a6550');
    const groups = {};
    const groupFor = (side) => {
      if (!groups[side]) {
        const group = new THREE.Group();
        const deco = new THREE.Group();
        this.scene.add(group, deco);
        const tests = {
          N: (c) => c.z < h.z0 - t,
          S: (c) => c.z > h.z1 + t,
          W: (c) => c.x < h.x0 - t,
          E: (c) => c.x > h.x1 + t,
          I: () => false,
        };
        groups[side] = { side, group, deco, test: tests[side], cut: 0 };
        this.walls.push(groups[side]);
      }
      return groups[side];
    };
    for (const w of L.walls) {
      const sx = w.x1 - w.x0;
      const sz = w.z1 - w.z0;
      const im = inner(Math.max(sx, sz));
      // 面顺序：+x, -x, +y, -y, +z, -z
      let mats;
      if (w.side === 'N') mats = [cap, cap, cap, cap, im, outer];
      else if (w.side === 'S') mats = [cap, cap, cap, cap, outer, im];
      else if (w.side === 'W') mats = [im, outer, cap, cap, cap, cap];
      else if (w.side === 'E') mats = [outer, im, cap, cap, cap, cap];
      else mats = [im, im, cap, cap, cap, cap];
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, WALL.h, sz), mats);
      mesh.position.set((w.x0 + w.x1) / 2, WALL.h / 2, (w.z0 + w.z1) / 2);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const g = groupFor(w.side);
      g.group.add(mesh);
      if (w.side === 'N') g.group.add(box(sx, 0.1, 0.03, base, mesh.position.x, 0.05, w.z1 + 0.015, false));
      if (w.side === 'W') g.group.add(box(0.03, 0.1, sz, base, w.x1 + 0.015, 0.05, mesh.position.z, false));
      if (w.side === 'I') {
        g.group.add(box(0.03, 0.1, sz, base, w.x0 - 0.015, 0.05, mesh.position.z, false));
        g.group.add(box(0.03, 0.1, sz, base, w.x1 + 0.015, 0.05, mesh.position.z, false));
      }
    }
    this.wallBySide = groups;

    const ext = makeDoorFrame(EXT_DOOR.z1 - EXT_DOOR.z0, 'z', 2.25, t + 0.06);
    ext.position.set(h.x1 + t / 2, 0, (EXT_DOOR.z0 + EXT_DOOR.z1) / 2);
    this.scene.add(ext);
    this.extDoorFrame = ext;
    for (const d of this.level.dividers) {
      const f = makeDoorFrame(d.door.z1 - d.door.z0, 'z', 2.25, t + 0.06);
      f.position.set(d.x, 0, (d.door.z0 + d.door.z1) / 2);
      this.scene.add(f);
    }
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(1.5, EXT_DOOR.z1 - EXT_DOOR.z0 - 0.3), new THREE.MeshStandardMaterial({ map: doorMatTexture(), roughness: 1 }));
    mat.rotation.x = -Math.PI / 2;
    mat.position.set(h.x1 + t / 2 + 0.55, 0.012, (EXT_DOOR.z0 + EXT_DOOR.z1) / 2);
    mat.receiveShadow = true;
    this.scene.add(mat);

    for (const win of this.level.windows || []) {
      const wv = makeWindow(win.w, 1.1);
      wv.position.set(h.x0 + 0.012, 1.45, win.at);
      groupFor('W').deco.add(wv);
    }

    for (const f of L.fixtures) {
      const g = makeFixture(f.kind);
      g.position.set(f.x, 0, f.z);
      g.rotation.y = f.rot;
      this.scene.add(g);
    }

    for (const p of L.pallets) {
      const g = makePallet();
      g.position.set(p.x, 0, p.z);
      g.userData.pick = { kind: 'pallet', room: p.room };
      this.scene.add(g);
      this.pickables.push(g);
    }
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
    const fenceM = M('#fbf7ef');
    for (const z of [YARD.z0 - 0.1, YARD.z1 + 0.1]) {
      this.scene.add(box(YARD.x1 - yx0, 0.06, 0.05, fenceM, (yx0 + YARD.x1) / 2, 0.45, z));
      for (let x = yx0 + 0.3; x <= YARD.x1; x += 0.6) this.scene.add(box(0.07, 0.6, 0.06, fenceM, x, 0.3, z));
    }
    this.scene.add(box(0.05, 0.06, yd + 0.2, fenceM, YARD.x1 + 0.1, 0.45, 0));
    for (let z = YARD.z0; z <= YARD.z1; z += 0.6) this.scene.add(box(0.06, 0.6, 0.07, fenceM, YARD.x1 + 0.1, 0.3, z));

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
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(pz.x1 - pz.x0, pz.z1 - pz.z0), new THREE.MeshStandardMaterial({ map: pickMatTexture(), roughness: 0.9 }));
    mat.rotation.x = -Math.PI / 2;
    mat.position.set((pz.x0 + pz.x1) / 2, 0.012, (pz.z0 + pz.z1) / 2);
    mat.receiveShadow = true;
    mat.userData.pick = { kind: 'rack' };
    this.scene.add(mat);
    this.pickables.push(mat);
  }

  _surfaces() {
    const streak = paintStreakTexture();
    const wall = this.wallBySide.N;
    for (const s of this.state.surfaces) {
      for (const b of s.blocks) {
        const mk = (dz) => {
          const g = new THREE.PlaneGeometry(s.blockW + 0.004, PAINT_H);
          g.translate(0, PAINT_H / 2, 0);
          const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: streak, roughness: 0.7, color: '#ffffff' }));
          m.position.set(b.cx, PAINT_Y0, s.z + dz);
          m.receiveShadow = true;
          m.visible = false;
          wall.deco.add(m);
          return m;
        };
        const base = mk(0.012);
        const over = mk(0.018);
        base.userData.pick = { kind: 'block', sid: s.id, i: b.i };
        this.pickables.push(base);
        this.blockViews.set(`${s.id}:${b.i}`, { base, over, color: null });
      }
      // 整面完成后补顶线
      const trim = box(s.x1 - s.x0 + 0.06, 0.07, 0.05, M('#ffffff', { r: 0.5 }), (s.x0 + s.x1) / 2, PAINT_Y0 + PAINT_H + 0.01, s.z + 0.03, false);
      trim.visible = false;
      wall.deco.add(trim);
      this.blockViews.set(`${s.id}:trim`, trim);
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
    }
    const h = this.L.house;
    for (const [room, list] of Object.entries(this.level.decor || {})) {
      const items = list.map((d) => {
        const it = makeDecor(d);
        if (d.wall) {
          it.position.set(d.x, d.y, h.z0 + 0.03);
          this.wallBySide.N.deco.add(it);
        } else {
          it.position.set(d.x, d.y || 0, d.z);
          if (d.rot !== undefined) it.rotation.y = d.rot;
          this.scene.add(it);
        }
        it.visible = false;
        return it;
      });
      this.decor.set(room, items);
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

  fxBlockDone(sid, i, correct) {
    const s = this.state.surface(sid);
    const b = s.blocks[i];
    this.burst(new THREE.Vector3(b.cx, 1.3, s.z + 0.15), MATERIAL_STYLES[b.color].color, correct ? 12 : 6, { speed: 1, up: 1.2, size: 0.06, life: 0.5 });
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
    const h0 = this.hemi.intensity;
    const s0 = this.sun.intensity;
    this.tween(1.0, (k) => {
      this.hemi.intensity = h0 + 0.5 * k;
      this.sun.intensity = s0 + 0.4 * k;
    });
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
    for (const t of st.trash) {
      const g = this.views.trash.get(t.id);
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

  // 墙体按观察方向降成矮墙（保留厚度），回位时恢复
  updateWalls(camPos, dt) {
    for (const w of this.walls) {
      const want = w.test(camPos) ? 1 : 0;
      w.cut += (want - w.cut) * Math.min(1, dt * 12);
      if (Math.abs(w.cut - want) < 0.01) w.cut = want;
      w.group.scale.y = 1 - 0.86 * w.cut;
      w.deco.visible = w.cut < 0.35;
    }
    const e = this.wallBySide.E;
    if (e) for (const c of this.extDoorFrame.children) if (c.userData.lintel) c.visible = e.cut < 0.35;
  }

  snapWalls(camPos) {
    for (const w of this.walls) w.cut = w.test(camPos) ? 1 : 0;
    this.updateWalls(camPos, 0);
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
      this.frame.rotation.set(0, 0, 0);
      this.frame.position.set(b.cx, PAINT_Y0 + PAINT_H / 2, s.z + 0.03);
      this.frame.visible = this.wallBySide.N.cut < 0.35;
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

  // 家具落点只在搬运或查看该家具时显示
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
      if (kind === 'block' && !this.wallBySide.N.deco.visible) continue;
      if (kind !== 'block' && kind !== 'cell') {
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
    if (camera) this.updateWalls(camera.position, realDt);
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
