// 3D 场景：根据关卡配置搭建，并从统一任务状态同步表现（含动作级/区域级/整屋级反馈）。
import * as THREE from 'three';
import { ROOM, DOOR, YARD, TRUCK, DROP_ZONE, RACK, PICK_ZONE, rectCenter } from '../logic/constants.js';
import { zoneGeometry, furnitureFootprint, FURNITURE_KINDS } from '../logic/levels.js';
import { MATERIAL_STYLES } from '../logic/materials.js';
import {
  oldWallTexture, oldFloorTexture, yardTexture, grassTexture, paintTexture, floorTileTexture,
  hazardTexture, pickMatTexture, doorMatTexture, materialIconURL,
} from './textures.js';
import {
  M, box, cyl, sphere, makePlayer, makeTrash, makeFurniture, makeMaterial, makeTruck, makeRack,
  makeDecor, makeRing, makeArrow, thickDashedRect,
} from './models.js';

const PAINT_Y0 = 0.12;
const PAINT_H = ROOM.h - PAINT_Y0 - 0.06;
const _v = new THREE.Vector3();

function easeOutBack(k) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
}
function easeInOut(k) {
  return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
}

export class World {
  constructor(level, state, labels = null) {
    this.level = level;
    this.state = state;
    this.labels = labels;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#cfe8f5');
    this.tweens = [];
    this.time = 0;
    this.buildingZone = null;
    this.highlight = null;
    this.views = { trash: new Map(), furniture: new Map(), material: new Map() };
    this.zoneViews = new Map();
    this.targetViews = new Map();
    this.walls = [];
    this.cargoCount = 0;

    this._lights();
    this._environment();
    this._room();
    this._outside();
    this._zones();
    this._items();
    this._fx();

    this.player = makePlayer();
    this.scene.add(this.player);

    this.workTarget = new THREE.Vector3((ROOM.x0 + YARD.x1) / 2, 0.6, (ROOM.z0 + ROOM.z1) / 2 + 0.2);
    // 工作镜头需完整看到的点
    this.boundsPoints = [];
    for (const x of [ROOM.x0 - 0.2, YARD.x1]) for (const z of [ROOM.z0 - 0.2, ROOM.z1 + 0.2]) this.boundsPoints.push(new THREE.Vector3(x, 0, z));
    for (const x of [ROOM.x0 - 0.2, ROOM.x1]) this.boundsPoints.push(new THREE.Vector3(x, ROOM.h, ROOM.z0 - 0.2));
    this.boundsPoints.push(new THREE.Vector3(TRUCK.x1, 2.0, TRUCK.z0));
    this.boundsPoints.push(new THREE.Vector3(RACK.x1, 2.4, RACK.z1));
  }

  // ———————————————————— 搭建 ————————————————————
  _lights() {
    this.hemi = new THREE.HemisphereLight('#ffffff', '#b9a58a', 1.55);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff4e0', 2.3);
    this.sun.position.set(3, 16, 9);
    this.sun.target.position.set(2, 0, 0);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -12;
    sc.right = 12;
    sc.top = 9;
    sc.bottom = -9;
    sc.near = 1;
    sc.far = 40;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun, this.sun.target);
    this.baseLight = { hemi: this.hemi.intensity, sun: this.sun.intensity };
  }

  _environment() {
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 1 }));
    grass.rotation.x = -Math.PI / 2;
    grass.position.set(2, -0.02, 0);
    grass.receiveShadow = true;
    this.scene.add(grass);
    // 远处树丛（不放在镜头前方，避免遮挡）
    const trunk = M('#8a6040');
    const leaf = M('#5fb35a');
    const leaf2 = M('#7cc66d');
    const trees = [[-9, -7], [-4, -7.5], [1, -7.2], [6, -7.4], [11, -7], [15, -3], [15.5, 2], [-10, -2], [-10, 3]];
    trees.forEach(([x, z], i) => {
      const t = new THREE.Group();
      t.add(cyl(0.15, 0.2, 1.2, trunk, 0, 0.6, 0, 8));
      t.add(sphere(0.9, i % 2 ? leaf : leaf2, 0, 1.8, 0, 12));
      t.add(sphere(0.6, i % 2 ? leaf2 : leaf, 0.4, 2.4, 0.1, 10));
      t.position.set(x, 0, z);
      t.scale.setScalar(0.9 + (i % 3) * 0.15);
      this.scene.add(t);
    });
  }

  _room() {
    const w = ROOM.x1 - ROOM.x0;
    const d = ROOM.z1 - ROOM.z0;
    const floorTex = oldFloorTexture();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set((ROOM.x0 + ROOM.x1) / 2, 0.001, (ROOM.z0 + ROOM.z1) / 2);
    floor.receiveShadow = true;
    this.scene.add(floor);

    const t = ROOM.t;
    const H = ROOM.h;
    const mkWallMat = (len) => {
      const tex = oldWallTexture().clone();
      tex.needsUpdate = true;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(len / 4, 1);
      return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 });
    };
    const edge = M('#8f826c');
    const base = M('#6d5a45');
    const addWall = (side, segs, normal, test) => {
      const group = new THREE.Group();
      const deco = new THREE.Group();
      for (const s of segs) {
        const mat = mkWallMat(Math.max(s.w, s.d));
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h ?? H, s.d), [edge, edge, edge, edge, mat, mat]);
        if (s.d > s.w) mesh.material = [mat, mat, edge, edge, edge, edge];
        mesh.position.set(s.x, (s.y0 ?? 0) + (s.h ?? H) / 2, s.z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
        // 踢脚线
        if (!s.noBase) {
          const bw = s.d > s.w ? s.w + 0.04 : s.w;
          const bd = s.d > s.w ? s.d : s.d + 0.04;
          group.add(box(bw, 0.1, bd, base, s.x, 0.05, s.z, false));
        }
      }
      this.scene.add(group);
      this.scene.add(deco);
      const wall = { side, group, deco, normal, test, cut: 0 };
      this.walls.push(wall);
      return wall;
    };
    const cx = (ROOM.x0 + ROOM.x1) / 2;
    addWall('back', [{ x: cx, z: ROOM.z0 - t / 2, w: w + 2 * t, d: t }], 'z-', (c) => c.z < ROOM.z0);
    addWall('front', [{ x: cx, z: ROOM.z1 + t / 2, w: w + 2 * t, d: t }], 'z+', (c) => c.z > ROOM.z1);
    addWall('left', [{ x: ROOM.x0 - t / 2, z: (ROOM.z0 + ROOM.z1) / 2, w: t, d: d }], 'x-', (c) => c.x < ROOM.x0);
    const rx = ROOM.x1 + t / 2;
    const segA = { x: rx, z: (ROOM.z0 + DOOR.z0) / 2, w: t, d: DOOR.z0 - ROOM.z0 };
    const segB = { x: rx, z: (DOOR.z1 + ROOM.z1) / 2, w: t, d: ROOM.z1 - DOOR.z1 };
    const right = addWall('right', [segA, segB], 'x+', (c) => c.x > ROOM.x1);
    const doorZ = (DOOR.z0 + DOOR.z1) / 2;
    // 门楣放在 deco 里：墙降成矮墙时整根隐藏。原来跟着墙一起压扁，会变成膝盖高的一道横杠，看起来像门被堵死
    const lintelMat = mkWallMat(DOOR.z1 - DOOR.z0);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(t, H - 2.25, DOOR.z1 - DOOR.z0), [lintelMat, lintelMat, edge, edge, edge, edge]);
    lintel.position.set(rx, 2.25 + (H - 2.25) / 2, doorZ);
    lintel.castShadow = true;
    right.deco.add(lintel);
    // 门框：亮橙色，墙降低后是矮墙两端的橙色端头，一眼看出缺口
    const jambM = M('#ff9f1c');
    right.group.add(box(t + 0.1, 2.25, 0.14, jambM, rx, 1.125, DOOR.z0 - 0.07));
    right.group.add(box(t + 0.1, 2.25, 0.14, jambM, rx, 1.125, DOOR.z1 + 0.07));
    // 门口地垫：横跨门洞内外
    this.doorMat = new THREE.Mesh(
      new THREE.PlaneGeometry(1.8, DOOR.z1 - DOOR.z0),
      new THREE.MeshStandardMaterial({ map: doorMatTexture(), roughness: 0.9, emissive: '#7dffa0', emissiveIntensity: 0 }),
    );
    this.doorMat.rotation.x = -Math.PI / 2;
    this.doorMat.position.set(ROOM.x1 + 0.1, 0.014, doorZ);
    this.doorMat.receiveShadow = true;
    this.scene.add(this.doorMat);

    this.wallBySide = Object.fromEntries(this.walls.map((w) => [w.side, w]));

    // 静态装饰（窗户）
    for (const s of this.level.statics || []) {
      if (s.kind === 'window' && s.wall === 'back') {
        const wd = s.x1 - s.x0;
        const hh = s.y1 - s.y0;
        const g = new THREE.Group();
        g.add(box(wd, hh, 0.02, M('#bfe6ff', { r: 0.15, extra: { emissive: '#9fd4ff', emissiveIntensity: 0.55 } }), 0, 0, 0, false));
        const fr = M('#ffffff');
        g.add(box(wd + 0.12, 0.08, 0.06, fr, 0, hh / 2 + 0.04, 0.02));
        g.add(box(wd + 0.12, 0.1, 0.12, fr, 0, -hh / 2 - 0.05, 0.05));
        g.add(box(0.08, hh, 0.06, fr, -wd / 2 - 0.02, 0, 0.02));
        g.add(box(0.08, hh, 0.06, fr, wd / 2 + 0.02, 0, 0.02));
        g.add(box(0.05, hh, 0.04, fr, 0, 0, 0.02));
        g.add(box(0.3, hh + 0.2, 0.04, M('#f3b6a5'), -wd / 2 - 0.2, 0, 0.06));
        g.add(box(0.3, hh + 0.2, 0.04, M('#f3b6a5'), wd / 2 + 0.2, 0, 0.06));
        g.position.set((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, ROOM.z0 + 0.012);
        this.wallBySide.back.deco.add(g);
      }
    }
  }

  _outside() {
    // 院子地面
    const yw = YARD.x1 - ROOM.x1 - ROOM.t;
    const yd = YARD.z1 - YARD.z0;
    const yard = new THREE.Mesh(new THREE.PlaneGeometry(yw, yd), new THREE.MeshStandardMaterial({ map: yardTexture(), roughness: 0.95 }));
    yard.rotation.x = -Math.PI / 2;
    yard.position.set(ROOM.x1 + ROOM.t + yw / 2, 0.002, (YARD.z0 + YARD.z1) / 2);
    yard.receiveShadow = true;
    this.scene.add(yard);
    // 栅栏
    const fenceM = M('#ffffff');
    const fx0 = ROOM.x1 + ROOM.t;
    for (const z of [YARD.z0 - 0.1, YARD.z1 + 0.1]) {
      this.scene.add(box(YARD.x1 - fx0, 0.06, 0.05, fenceM, (fx0 + YARD.x1) / 2, 0.5, z));
      for (let x = fx0 + 0.3; x <= YARD.x1; x += 0.6) this.scene.add(box(0.08, 0.7, 0.06, fenceM, x, 0.35, z));
    }
    this.scene.add(box(0.05, 0.06, yd + 0.2, fenceM, YARD.x1 + 0.1, 0.5, 0));
    for (let z = YARD.z0; z <= YARD.z1; z += 0.6) this.scene.add(box(0.06, 0.7, 0.08, fenceM, YARD.x1 + 0.1, 0.35, z));

    // 回收车
    this.truck = makeTruck(TRUCK.x1 - TRUCK.x0, TRUCK.z1 - TRUCK.z0);
    this.truck.position.set(TRUCK.x0, 0, (TRUCK.z0 + TRUCK.z1) / 2);
    this.scene.add(this.truck);
    // 车尾提交区
    const dz = DROP_ZONE;
    const drop = new THREE.Mesh(new THREE.PlaneGeometry(dz.x1 - dz.x0, dz.z1 - dz.z0), new THREE.MeshStandardMaterial({ map: hazardTexture(), roughness: 0.9 }));
    drop.rotation.x = -Math.PI / 2;
    drop.position.set((dz.x0 + dz.x1) / 2, 0.012, (dz.z0 + dz.z1) / 2);
    drop.receiveShadow = true;
    this.scene.add(drop);
    this.dropDecal = drop;

    // 材料架 + 领取地垫
    this.rack = makeRack(this.level.rackStyles, RACK.x1 - RACK.x0, RACK.z1 - RACK.z0);
    const rc = rectCenter(RACK);
    this.rack.position.set(rc.x, 0, rc.z);
    this.scene.add(this.rack);
    const pz = PICK_ZONE;
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(pz.x1 - pz.x0, pz.z1 - pz.z0), new THREE.MeshStandardMaterial({ map: pickMatTexture(), roughness: 0.9 }));
    mat.rotation.x = -Math.PI / 2;
    mat.position.set((pz.x0 + pz.x1) / 2, 0.012, (pz.z0 + pz.z1) / 2);
    mat.receiveShadow = true;
    this.scene.add(mat);

    if (this.labels) {
      this.labels.add('truck', '♻ 回收车 · 车尾装车', 'sign truck');
      this.labels.set('truck', { pos: new THREE.Vector3((dz.x0 + dz.x1) / 2, 2.3, (dz.z0 + dz.z1) / 2) });
      this.labels.add('rack', '🧰 材料架 · 按图选料', 'sign rack');
      this.labels.set('rack', { pos: new THREE.Vector3((pz.x0 + pz.x1) / 2 + 0.6, 2.7, (pz.z0 + pz.z1) / 2) });
      this.labels.add('door', '🚪 门口 · 进出走这里', 'sign door');
      this.labels.set('door', { pos: new THREE.Vector3(ROOM.x1 + 0.1, 2.9, (DOOR.z0 + DOOR.z1) / 2) });
    }
  }

  _zones() {
    for (const zs of this.state.zones) {
      const cfg = zs.cfg;
      const geo = zoneGeometry(cfg);
      const view = { cfg, geo, blocks: [], decor: new THREE.Group(), decorItems: [], trim: new THREE.Group(), anim: [] };
      const style = MATERIAL_STYLES[cfg.material];
      if (cfg.kind === 'wall') {
        const wall = this.wallBySide[cfg.wall];
        const bw = geo.blockWidth;
        const paintTex = paintTexture(cfg.material);
        for (let i = 0; i < cfg.blocks; i++) {
          const g = new THREE.PlaneGeometry(bw + 0.002, PAINT_H);
          g.translate(0, PAINT_H / 2, 0);
          const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: paintTex, roughness: 0.7 }));
          m.receiveShadow = true;
          const c = cfg.from + bw * (i + 0.5);
          if (cfg.wall === 'back') {
            m.position.set(c, PAINT_Y0, ROOM.z0 + 0.012);
          } else {
            m.rotation.y = Math.PI / 2;
            m.position.set(ROOM.x0 + 0.012, PAINT_Y0, c);
          }
          m.scale.y = 0.0001;
          m.visible = false;
          wall.deco.add(m);
          view.blocks.push(m);
        }
        // 墙面虚线轮廓
        const len = cfg.to - cfg.from;
        const outline = thickDashedRect(len, PAINT_H, '#ffffff', 0.05);
        outline.rotation.x = Math.PI / 2;
        const oc = (cfg.from + cfg.to) / 2;
        if (cfg.wall === 'back') outline.position.set(oc, PAINT_Y0 + PAINT_H / 2, ROOM.z0 + 0.02);
        else {
          outline.rotation.set(Math.PI / 2, 0, Math.PI / 2);
          outline.rotation.order = 'YXZ';
          outline.rotation.set(Math.PI / 2, Math.PI / 2, 0);
          outline.position.set(ROOM.x0 + 0.02, PAINT_Y0 + PAINT_H / 2, oc);
        }
        wall.deco.add(outline);
        view.outline = outline;
        // 地面施工站位提示
        const wa = geo.workArea;
        const floorOutline = thickDashedRect(wa.x1 - wa.x0 - 0.1, wa.z1 - wa.z0 - 0.1, '#ffffff', 0.035, 0.16, 0.16);
        floorOutline.position.set((wa.x0 + wa.x1) / 2, 0.02, (wa.z0 + wa.z1) / 2);
        floorOutline.userData.mat.opacity = 0.35;
        this.scene.add(floorOutline);
        view.floorOutline = floorOutline;
        // 完工补边：顶线 + 踢脚
        const trimM = M('#ffffff', { r: 0.5 });
        if (cfg.wall === 'back') {
          view.trim.add(box(len + 0.08, 0.08, 0.06, trimM, oc, PAINT_Y0 + PAINT_H + 0.02, ROOM.z0 + 0.03, false));
          view.trim.add(box(len + 0.08, 0.13, 0.05, trimM, oc, 0.065, ROOM.z0 + 0.04, false));
        } else {
          view.trim.add(box(0.06, 0.08, len + 0.08, trimM, ROOM.x0 + 0.03, PAINT_Y0 + PAINT_H + 0.02, oc, false));
          view.trim.add(box(0.05, 0.13, len + 0.08, trimM, ROOM.x0 + 0.04, 0.065, oc, false));
        }
        view.trim.visible = false;
        wall.deco.add(view.trim);
        // 滚筒（当前块施工前沿）
        const roller = new THREE.Group();
        const rc = cyl(0.07, 0.07, Math.min(0.5, bw * 0.6), M('#ffffff'), 0, 0, 0, 12);
        rc.rotation.z = Math.PI / 2;
        roller.add(rc);
        roller.add(cyl(0.02, 0.02, 0.9, M('#7a5a3a'), 0, -0.45, 0.08, 6));
        if (cfg.wall === 'left') roller.rotation.y = Math.PI / 2;
        roller.visible = false;
        this.scene.add(roller);
        view.roller = roller;
      } else {
        const r = cfg.rect;
        const W = r.x1 - r.x0;
        const D = r.z1 - r.z0;
        const tex = floorTileTexture(cfg.material, W, D);
        const uw = W / cfg.cols;
        const uh = D / cfg.rows;
        for (let row = 0; row < cfg.rows; row++) {
          for (let col = 0; col < cfg.cols; col++) {
            const g = new THREE.PlaneGeometry(uw, uh);
            const uv = g.attributes.uv;
            for (let k = 0; k < uv.count; k++) {
              const u = uv.getX(k);
              const vv = uv.getY(k);
              uv.setXY(k, (col + u) / cfg.cols, 1 - (row + (1 - vv)) / cfg.rows);
            }
            const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, transparent: true, opacity: 1 }));
            m.rotation.x = -Math.PI / 2;
            m.position.set(r.x0 + uw * (col + 0.5), 0.012, r.z0 + uh * (row + 0.5));
            m.receiveShadow = true;
            m.visible = false;
            m.userData.base = m.position.clone();
            this.scene.add(m);
            view.blocks.push(m);
          }
        }
        const outline = thickDashedRect(W - 0.06, D - 0.06, '#ffffff', 0.05);
        outline.position.set((r.x0 + r.x1) / 2, 0.025, (r.z0 + r.z1) / 2);
        this.scene.add(outline);
        view.outline = outline;
        const trimM = M('#a87b4f');
        view.trim.add(box(W, 0.03, 0.06, trimM, (r.x0 + r.x1) / 2, 0.02, r.z0 + 0.03, false));
        view.trim.add(box(W, 0.03, 0.06, trimM, (r.x0 + r.x1) / 2, 0.02, r.z1 - 0.03, false));
        view.trim.add(box(0.06, 0.03, D, trimM, r.x0 + 0.03, 0.02, (r.z0 + r.z1) / 2, false));
        view.trim.add(box(0.06, 0.03, D, trimM, r.x1 - 0.03, 0.02, (r.z0 + r.z1) / 2, false));
        view.trim.visible = false;
        this.scene.add(view.trim);
        const mallet = new THREE.Group();
        mallet.add(box(0.3, 0.12, 0.12, M('#333'), 0, 0, 0));
        mallet.add(cyl(0.02, 0.02, 0.4, M('#7a5a3a'), 0, 0.22, 0, 6));
        mallet.visible = false;
        this.scene.add(mallet);
        view.roller = mallet;
      }

      // 材料位（托盘轮廓，与家具虚线区分）
      const slot = new THREE.Group();
      const tray = box(0.95, 0.06, 0.75, M('#c9a46c'), 0, 0.03, 0);
      slot.add(tray);
      for (const x of [-0.3, 0, 0.3]) slot.add(box(0.12, 0.02, 0.75, M('#a8824e'), x, 0.07, 0, false));
      const slotRing = new THREE.Mesh(
        new THREE.RingGeometry(0.62, 0.7, 4, 1, Math.PI / 4),
        new THREE.MeshBasicMaterial({ color: style.ink, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide })
      );
      slotRing.rotation.x = -Math.PI / 2;
      slotRing.position.y = 0.02;
      slotRing.scale.set(1.15, 0.95, 1);
      slot.add(slotRing);
      slot.position.set(cfg.slot.x, 0, cfg.slot.z);
      this.scene.add(slot);
      view.slot = slot;
      view.slotRing = slotRing;

      // 装饰（区域完工后出现）
      for (const d of cfg.decor || []) {
        const item = makeDecor(d);
        if (d.wall === 'back') item.position.set(d.x, d.y, ROOM.z0 + 0.03);
        else if (d.wall === 'left') {
          item.position.set(ROOM.x0 + 0.15, d.y, d.z);
          item.rotation.y = Math.PI / 2;
          if (d.kind === 'frames') item.position.x = ROOM.x0 + 0.03;
        } else item.position.set(d.x, d.y || 0, d.z);
        if (d.rot !== undefined) item.rotation.y = d.rot;
        item.visible = false;
        item.userData.wall = d.wall;
        if (d.wall) this.wallBySide[d.wall].deco.add(item);
        else view.decor.add(item);
        view.decorItems.push(item);
      }
      this.scene.add(view.decor);

      if (this.labels) {
        this.labels.add('zone_' + cfg.id, `<b>${cfg.id}</b> ${cfg.name}`, 'zone');
        const a = geo.anchor;
        const lp = cfg.kind === 'wall'
          ? (cfg.wall === 'back' ? new THREE.Vector3(a.x, ROOM.h - 0.25, ROOM.z0 + 0.05) : new THREE.Vector3(ROOM.x0 + 0.05, ROOM.h - 0.25, a.z))
          : new THREE.Vector3(a.x, 0.05, cfg.rect.z0 + 0.1);
        this.labels.set('zone_' + cfg.id, { pos: lp });
        this.labels.add('slot_' + cfg.id, '', 'slot', 'top');
        this.labels.set('slot_' + cfg.id, { pos: new THREE.Vector3(cfg.slot.x, 0.02, cfg.slot.z + 0.42) });
      }
      this.zoneViews.set(cfg.id, view);
    }

    // 家具目标位（虚线轮廓）
    for (const f of this.state.furniture) {
      const fp = furnitureFootprint(f.kind, f.cfg.target.x, f.cfg.target.z, f.cfg.target.rot);
      const o = thickDashedRect(fp.x1 - fp.x0, fp.z1 - fp.z0, '#9aa0a6', 0.06, 0.2, 0.12);
      o.position.set((fp.x0 + fp.x1) / 2, 0.035, (fp.z0 + fp.z1) / 2);
      this.scene.add(o);
      this.targetViews.set(f.id, o);
      if (this.labels) {
        this.labels.add('ft_' + f.id, `${f.name}位`, 'ftarget');
        this.labels.set('ft_' + f.id, { pos: new THREE.Vector3((fp.x0 + fp.x1) / 2, 0.5, (fp.z0 + fp.z1) / 2), visible: false });
      }
    }
  }

  _items() {
    this.state.trash.forEach((t, i) => {
      const g = makeTrash(t.cfg.kind, i + 1);
      g.position.set(t.x, 0, t.z);
      g.rotation.y = t.rot;
      this.scene.add(g);
      this.views.trash.set(t.id, g);
    });
    for (const f of this.state.furniture) {
      const g = makeFurniture(f.kind, { covered: !!f.cfg.covered });
      g.position.set(f.x, 0, f.z);
      g.rotation.y = f.rot;
      this.scene.add(g);
      this.views.furniture.set(f.id, g);
    }
  }

  _fx() {
    // 粒子（InstancedMesh）
    this.maxParticles = 260;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    this.particleMesh = new THREE.InstancedMesh(geo, mat, this.maxParticles);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.count = 0;
    this.particleMesh.frustumCulled = false;
    this.scene.add(this.particleMesh);
    this.particles = [];
    this._pm = new THREE.Matrix4();
    this._pq = new THREE.Quaternion();
    this._ps = new THREE.Vector3();
    this._pc = new THREE.Color();

    this.ring = makeRing(0.75);
    this.ring.visible = false;
    this.scene.add(this.ring);
    this.arrows = [];
    for (let i = 0; i < 4; i++) {
      const a = makeArrow();
      a.scale.setScalar(1.8); // 工作机位离得远，原尺寸只有几个像素
      a.visible = false;
      this.scene.add(a);
      this.arrows.push(a);
    }
    // 「下一步」目标脚下的闪烁光圈（与交互高亮的黄圈分开）
    this.guideRing = makeRing(0.7, '#ff7a2f');
    this.guideRing.visible = false;
    this.scene.add(this.guideRing);
  }

  // ———————————————————— 反馈 ————————————————————
  tween(dur, update, done) {
    this.tweens.push({ t: 0, dur, update, done });
  }

  burst(pos, color, n = 14, { speed = 2.5, up = 2.5, size = 0.07, life = 0.7, gravity = 7, spread = 1 } = {}) {
    const col = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= this.maxParticles) this.particles.shift();
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.6);
      this.particles.push({
        p: pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.2 * spread, 0, (Math.random() - 0.5) * 0.2 * spread)),
        v: new THREE.Vector3(Math.cos(a) * s * spread, up * (0.5 + Math.random() * 0.7), Math.sin(a) * s * spread),
        life,
        max: life,
        size: size * (0.6 + Math.random() * 0.8),
        color: col.clone().offsetHSL((Math.random() - 0.5) * 0.05, 0, (Math.random() - 0.5) * 0.1),
        g: gravity,
        rot: Math.random() * 3,
      });
    }
  }

  confetti() {
    const cols = ['#ff6b6b', '#ffd93d', '#6bcB77', '#4d96ff', '#c77dff', '#ff9f45'];
    for (let k = 0; k < 6; k++) {
      const p = new THREE.Vector3(ROOM.x0 + 1 + Math.random() * (ROOM.x1 - ROOM.x0 - 2), 3.5, ROOM.z0 + 1 + Math.random() * 7);
      this.burst(p, cols[k % cols.length], 30, { speed: 3, up: 3.5, size: 0.11, life: 1.6, gravity: 4, spread: 1.4 });
    }
  }

  fxPick(pos) {
    this.burst(_v.set(pos.x, 0.2, pos.z).clone(), '#d9cbb0', 10, { speed: 1.6, up: 1.5, size: 0.06, life: 0.45 });
  }

  fxTruckLoad(trash) {
    // 车身一沉 + 货厢里出现旧物
    const body = this.truck.userData.body;
    this.tween(0.42, (k) => {
      body.position.y = -Math.sin(k * Math.PI) * 0.12 * (1 - k * 0.5);
      body.rotation.z = Math.sin(k * Math.PI * 2) * 0.015 * (1 - k);
    }, () => {
      body.position.y = 0;
      body.rotation.z = 0;
    });
    const proxy = makeTrash(trash.cfg.kind, this.cargoCount + 3);
    const slots = [[0.6, -0.5], [1.6, 0.45], [1.5, -0.5], [0.6, 0.45], [2.2, 0], [1.0, 0]];
    const s = slots[this.cargoCount % slots.length];
    proxy.scale.setScalar(0.6);
    proxy.position.set(s[0], Math.floor(this.cargoCount / slots.length) * 0.35, s[1]);
    proxy.rotation.y = this.cargoCount * 1.3;
    this.truck.userData.cargo.add(proxy);
    this.cargoCount++;
    this.burst(new THREE.Vector3(TRUCK.x0 + 0.8, 1.2, (TRUCK.z0 + TRUCK.z1) / 2), '#c8b898', 16, { speed: 1.8, up: 2.4, size: 0.08 });
  }

  fxMaterialToSlot(zoneId) {
    const v = this.zoneViews.get(zoneId);
    const p = v.slot.position;
    this.burst(new THREE.Vector3(p.x, 0.4, p.z), MATERIAL_STYLES[v.cfg.material].color, 14, { speed: 1.6, up: 2, size: 0.07, life: 0.55 });
    this.tween(0.3, (k) => v.slot.scale.set(1 + Math.sin(k * Math.PI) * 0.12, 1 - Math.sin(k * Math.PI) * 0.2, 1 + Math.sin(k * Math.PI) * 0.12), () => v.slot.scale.set(1, 1, 1));
  }

  fxBlockDone(zoneId, idx) {
    const v = this.zoneViews.get(zoneId);
    const m = v.blocks[idx];
    if (!m) return;
    const style = MATERIAL_STYLES[v.cfg.material];
    if (v.cfg.kind === 'wall') {
      const bw = v.geo.blockWidth;
      const c = v.cfg.from + bw * (idx + 0.5);
      const p = v.cfg.wall === 'back' ? new THREE.Vector3(c, 1.4, ROOM.z0 + 0.15) : new THREE.Vector3(ROOM.x0 + 0.15, 1.4, c);
      this.burst(p, style.color, 18, { speed: 1.2, up: 1.6, size: 0.07, life: 0.6 });
      // 漂亮收刷：块整体轻闪
      m.material.emissive = new THREE.Color('#ffffff');
      this.tween(0.35, (k) => (m.material.emissiveIntensity = 0.45 * (1 - k)), () => (m.material.emissiveIntensity = 0));
    } else {
      const b = m.userData.base;
      this.burst(new THREE.Vector3(b.x, 0.1, b.z), '#e8dcc4', 16, { speed: 2.2, up: 1.2, size: 0.07, life: 0.5 });
      m.userData.bounce = 0.0001;
    }
  }

  fxConstructionDone(zoneId) {
    const v = this.zoneViews.get(zoneId);
    v.trim.visible = true;
    v.trim.scale.set(1, 0.01, 1);
    this.tween(0.35, (k) => v.trim.scale.set(1, Math.max(0.01, easeOutBack(k)), 1));
    const a = v.geo.anchor;
    this.burst(new THREE.Vector3(a.x, 1.2, a.z), '#fff4a8', 26, { speed: 2.6, up: 2.8, size: 0.08, life: 0.9 });
  }

  fxFurniturePlaced(fid) {
    const g = this.views.furniture.get(fid);
    // 盖布掀掉
    g.traverse((o) => {
      if (o.userData.isCover) o.visible = false;
    });
    this.burst(new THREE.Vector3(g.position.x, 0.2, g.position.z), '#ffffff', 14, { speed: 2, up: 1.4, size: 0.07, life: 0.5 });
  }

  fxZoneComplete(zoneId) {
    const v = this.zoneViews.get(zoneId);
    v.decorItems.forEach((it, i) => {
      it.visible = true;
      it.scale.setScalar(0.001);
      const delay = i * 0.12;
      this.tween(0.5 + delay, (k) => {
        const kk = Math.max(0, (k * (0.5 + delay) - delay) / 0.5);
        it.scale.setScalar(Math.max(0.001, easeOutBack(Math.min(1, kk))));
      }, () => it.scale.setScalar(1));
    });
    const a = v.geo.anchor;
    this.burst(new THREE.Vector3(a.x, 1.6, a.z), '#ffe066', 30, { speed: 2.4, up: 3.2, size: 0.09, life: 1.0 });
    this.burst(new THREE.Vector3(a.x, 1.6, a.z), '#ff9fb2', 20, { speed: 2.4, up: 3.2, size: 0.08, life: 1.0 });
    // 区域高亮约 1 秒，不锁输入
    const glow = makeRing(2.2, '#fff1a8');
    glow.position.set(a.x, 0.04, a.z);
    this.scene.add(glow);
    this.tween(1.0, (k) => {
      glow.scale.setScalar(0.6 + k * 0.8);
      glow.material.opacity = 0.9 * (1 - k);
    }, () => {
      this.scene.remove(glow);
      glow.geometry.dispose();
    });
  }

  fxAllComplete() {
    this.confetti();
    const h0 = this.hemi.intensity;
    const s0 = this.sun.intensity;
    this.tween(1.2, (k) => {
      this.hemi.intensity = h0 + 0.6 * k;
      this.sun.intensity = s0 + 0.5 * k;
    });
  }

  // ———————————————————— 状态同步 ————————————————————
  setBuilding(zoneId) {
    this.buildingZone = zoneId;
  }

  // 抬起/飞行动画：item 从当前位置飞到目标位置
  fly(group, to, { dur = 0.32, arc = 0.8, rotTo = null, scaleTo = null, done } = {}) {
    const from = group.position.clone();
    const r0 = group.rotation.y;
    const s0 = group.scale.x;
    group.userData.flying = true;
    this.tween(dur, (k) => {
      const e = easeInOut(k);
      group.position.lerpVectors(from, to, e);
      group.position.y += Math.sin(k * Math.PI) * arc;
      if (rotTo !== null) {
        let d = rotTo - r0;
        d = Math.atan2(Math.sin(d), Math.cos(d));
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

  ensureMaterialView(m) {
    let g = this.views.material.get(m.id);
    if (!g) {
      g = makeMaterial(m.styleId);
      this.scene.add(g);
      this.views.material.set(m.id, g);
    }
    return g;
  }

  removeMaterialView(mid) {
    const g = this.views.material.get(mid);
    if (g) {
      this.scene.remove(g);
      this.views.material.delete(mid);
    }
  }

  // 手持物摆放
  carryPose(kind, player, out) {
    const a = player.facing;
    const bob = player.moving ? Math.abs(Math.sin(player.walkPhase * 2)) * 0.05 : 0;
    if (kind === 'material') {
      out.set(player.x + Math.cos(a) * 0.3 + Math.sin(a) * 0.05, 1.32 + bob, player.z - Math.sin(a) * 0.3 + Math.cos(a) * 0.05);
    } else {
      out.set(player.x + Math.sin(a) * 0.1, 1.5 + bob, player.z + Math.cos(a) * 0.1);
    }
    return out;
  }

  // 每帧：按状态摆放所有物件（飞行中的物件由动画控制）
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
      if (m.state === 'returned') {
        this.removeMaterialView(m.id);
        continue;
      }
      const g = this.ensureMaterialView(m);
      if (g.userData.flying) continue;
      if (m.state === 'held') {
        this.carryPose('material', player, g.position);
        g.rotation.y = player.facing + Math.PI / 2;
        g.scale.setScalar(0.9);
      } else if (m.state === 'loose') {
        g.position.set(m.x, 0, m.z);
        g.rotation.y = m.rot || 0;
        g.scale.setScalar(1);
      } else if (m.state === 'bound') {
        const z = st.zone(m.zoneId);
        const v = this.zoneViews.get(m.zoneId);
        // 施工推进时表现消耗；完工后收走空包装
        const s = z.constructionDone ? 0 : 1 - 0.55 * z.progress;
        g.visible = s > 0.01;
        g.position.set(v.slot.position.x, 0.08, v.slot.position.z);
        g.scale.setScalar(Math.max(0.01, s));
      }
    }
  }

  syncZones(dt) {
    const st = this.state;
    for (const z of st.zones) {
      const v = this.zoneViews.get(z.id);
      const n = v.blocks.length;
      for (let i = 0; i < n; i++) {
        const m = v.blocks[i];
        const fill = Math.max(0, Math.min(1, z.progress * n - i));
        if (v.cfg.kind === 'wall') {
          m.visible = fill > 0;
          m.scale.y = Math.max(0.0001, fill);
        } else {
          m.visible = fill > 0;
          const b = m.userData.base;
          if (fill >= 1) {
            if (m.userData.bounce !== undefined) {
              m.userData.bounce += dt / 0.25;
              const k = Math.min(1, m.userData.bounce);
              m.position.set(b.x, b.y + Math.sin(k * Math.PI) * 0.06, b.z);
              m.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.04);
              if (k >= 1) delete m.userData.bounce;
            } else {
              m.position.copy(b);
              m.scale.setScalar(1);
            }
            m.material.opacity = 1;
            m.material.transparent = false;
          } else if (fill > 0) {
            m.material.transparent = true;
            m.material.opacity = 0.35 + 0.65 * fill;
            m.position.set(b.x, b.y + (1 - fill) * 0.35, b.z);
            m.scale.setScalar(0.55 + 0.45 * fill);
          }
        }
      }
      v.outline.visible = !z.constructionDone;
      if (v.floorOutline) v.floorOutline.visible = !z.constructionDone;
      // 施工前沿工具
      const building = this.buildingZone === z.id && !z.constructionDone;
      v.roller.visible = building;
      if (building) {
        const idx = Math.min(n - 1, Math.floor(z.progress * n));
        const fill = z.progress * n - idx;
        if (v.cfg.kind === 'wall') {
          const bw = v.geo.blockWidth;
          const c = v.cfg.from + bw * (idx + 0.5) + Math.sin(this.time * 9) * bw * 0.25;
          const y = PAINT_Y0 + Math.max(0.15, fill * PAINT_H);
          if (v.cfg.wall === 'back') v.roller.position.set(c, y, ROOM.z0 + 0.1);
          else v.roller.position.set(ROOM.x0 + 0.1, y, c);
        } else {
          const b = v.blocks[idx].userData.base;
          v.roller.position.set(b.x + Math.sin(this.time * 5) * 0.2, 0.35 + Math.abs(Math.sin(this.time * 14)) * 0.25, b.z);
        }
      }
      // 材料位标签
      if (this.labels) {
        const style = MATERIAL_STYLES[z.material];
        let html;
        let cls = 'slot';
        if (z.constructionDone) {
          html = '';
        } else if (z.boundMaterialId) {
          html = `✓ ${style.name}已到`;
          cls = 'slot ok';
        } else {
          html = `<img src="${materialIconURL(z.material, 64)}"/>需要 ${style.name}`;
        }
        this.labels.set('slot_' + z.id, { html, cls, visible: !!html });
        this.labels.set('zone_' + z.id, { cls: z.complete ? 'zone done' : 'zone' });
      }
      v.slot.visible = !z.constructionDone; // 完工后收走托盘与空包装
      v.slotRing.visible = !z.boundMaterialId;
    }
    // 家具目标位
    for (const f of st.furniture) {
      const o = this.targetViews.get(f.id);
      const open = st.targetOpen(f.id);
      o.visible = f.state !== 'placed';
      o.userData.mat.color.set(open ? '#ffe45c' : '#9aa0a6');
      o.userData.mat.opacity = open ? 0.6 + 0.4 * Math.abs(Math.sin(this.time * 3)) : 0.7;
      if (this.labels) this.labels.set('ft_' + f.id, { visible: f.state !== 'placed' && (open || f.state === 'held'), cls: open ? 'ftarget open' : 'ftarget' });
    }
  }

  // 墙体按查看方向切换为低矮剖面，回位时恢复
  updateWalls(camPos, dt) {
    for (const w of this.walls) {
      const want = w.test(camPos) ? 1 : 0;
      w.cut += (want - w.cut) * Math.min(1, dt * 12);
      if (Math.abs(w.cut - want) < 0.01) w.cut = want;
      const s = 1 - 0.86 * w.cut;
      w.group.scale.y = s;
      w.deco.visible = w.cut < 0.35;
    }
  }

  snapWalls(camPos) {
    for (const w of this.walls) w.cut = w.test(camPos) ? 1 : 0;
    this.updateWalls(camPos, 0);
  }

  // 唯一目标高亮
  setHighlight(target) {
    const prev = this.highlight;
    if (prev && prev.object && prev.object !== target?.object) this._emissive(prev.object, 0);
    this.highlight = target;
    if (!target) {
      this.ring.visible = false;
      return;
    }
    this.ring.visible = true;
    this.ring.position.set(target.pos.x, 0.035, target.pos.z);
    const r = target.radius || 0.75;
    this.ring.scale.setScalar(r / 0.75);
    this.ring.material.color.set(target.bad ? '#ff8a65' : '#ffd84a');
  }

  _emissive(obj, k) {
    obj.traverse((o) => {
      if (o.isMesh && o.material && !Array.isArray(o.material) && o.material.emissive) {
        if (o.userData.baseEmissive === undefined) {
          o.userData.baseEmissive = o.material.emissive.getHex();
          o.userData.baseEI = o.material.emissiveIntensity;
        }
        if (k > 0) {
          o.material.emissive.set('#ffcf40');
          o.material.emissiveIntensity = k;
        } else {
          o.material.emissive.setHex(o.userData.baseEmissive);
          o.material.emissiveIntensity = o.userData.baseEI;
        }
      }
    });
  }

  // tone：go 去做事、door 先去门口（都是橙色，门口另有地垫闪烁）/ bad 拿错了（红）
  setArrows(points, tone = 'go') {
    const color = tone === 'bad' ? '#ff5252' : '#ff7a2f';
    const g = points[0];
    this.guideRing.visible = !!g;
    if (g) {
      this.guideRing.position.set(g.x, 0.04, g.z);
      this.guideRing.material.color.set(color);
    }
    this.arrows.forEach((a, i) => {
      const p = points[i];
      a.visible = !!p;
      if (!p) return;
      a.userData.p = p;
      if (a.userData.tone !== tone) {
        a.userData.tone = tone;
        a.children[0].material.color.set(color);
      }
    });
  }

  // 需要穿过门时让门口地垫和门牌跟着闪
  setDoorCue(on) {
    if (this.doorCue === on) return;
    this.doorCue = on;
    if (this.labels) this.labels.set('door', { cls: on ? 'sign door cue' : 'sign door' });
  }

  // simDt：模拟时间（暂停时为 0）；realDt：真实时间
  update(simDt, realDt, camera, player) {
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
    this.syncZones(simDt);
    // 高亮脉冲
    if (this.highlight) {
      const k = 0.25 + 0.2 * Math.sin(this.time * 7);
      if (this.highlight.object) this._emissive(this.highlight.object, k);
      this.ring.material.opacity = 0.6 + 0.35 * Math.sin(this.time * 7);
      if (this.highlight.track) {
        const p = this.highlight.track();
        this.ring.position.set(p.x, 0.035, p.z);
      }
    }
    if (this.guideRing.visible) {
      const k = (this.time * 1.2) % 1;
      this.guideRing.scale.setScalar(0.7 + 0.6 * k);
      this.guideRing.material.opacity = 0.85 * (1 - k);
    }
    if (this.doorMat) this.doorMat.material.emissiveIntensity = this.doorCue ? 0.22 + 0.22 * Math.sin(this.time * 6) : 0;
    for (const a of this.arrows) {
      if (!a.visible) continue;
      const p = a.userData.p;
      a.position.set(p.x, (p.y ?? 1.6) + 0.25 + Math.abs(Math.sin(this.time * 4)) * 0.3, p.z);
      a.rotation.y = this.time * 2;
    }
    // 粒子
    const pm = this.particleMesh;
    let n = 0;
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
        p.v.y = Math.abs(p.v.y) * 0.3;
      }
      p.rot += simDt * 6;
    }
    for (const p of this.particles) {
      if (n >= this.maxParticles) break;
      const s = p.size * Math.min(1, (p.life / p.max) * 2.2);
      this._ps.set(s, s, s);
      this._pq.setFromAxisAngle(_v.set(0.3, 1, 0.2).normalize(), p.rot);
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

  // 立即同步全部表现（用于最终效果预览）
  syncAllInstant(player) {
    for (const t of this.state.trash) if (t.state === 'loaded') this.views.trash.get(t.id).visible = false;
    for (const f of this.state.furniture) if (f.state === 'placed') this.fxFurniturePlacedInstant(f.id);
    for (const z of this.state.zones) {
      const v = this.zoneViews.get(z.id);
      if (z.constructionDone) v.trim.visible = true;
      if (z.complete) for (const it of v.decorItems) it.visible = true;
    }
    this.syncItems(player);
    this.syncZones(0);
  }

  fxFurniturePlacedInstant(fid) {
    const g = this.views.furniture.get(fid);
    g.traverse((o) => {
      if (o.userData.isCover) o.visible = false;
    });
  }

  dispose() {
    this.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) m.dispose();
      }
    });
  }
}

export { FURNITURE_KINDS };
