import test from 'node:test';
import assert from 'node:assert/strict';
import { LevelState } from '../src/logic/state.js';
import { LEVELS, levelById, furnitureFootprint } from '../src/logic/levels.js';
import { buildLayout } from '../src/logic/layout.js';
import { PauseManager } from '../src/logic/pause.js';
import { PAINT, TILE, SPAWN, rectsOverlap, rectContains, distToRect, DROP_ZONE, PICK_ZONE } from '../src/logic/constants.js';

// 按真实规则完成一个房间：清运 → 取料上托盘 → 蘸漆逐块刷 → 逐块铺地 → 家具归位
function finishRoom(s, roomId) {
  for (const t of s.trash.filter((x) => x.room === roomId)) {
    assert.ok(s.pickTrash(t.id));
    assert.ok(s.loadTrash(t.id));
  }
  // 地面上的家具先搬起，铺完再放
  const furn = s.furniture.filter((f) => f.room === roomId);
  const heldOut = [];
  for (const f of s.furniture) {
    if (f.state === 'held') continue;
    const blocking = s.floors.filter((fl) => fl.room === roomId).some((fl) => fl.cells.some((c) => s.cellBlocked(fl, c) === f.name));
    if (blocking) {
      s.pickFurniture(f.id);
      heldOut.push(f);
    }
  }
  for (const surf of s.surfaces.filter((x) => x.room === roomId)) {
    for (const b of surf.blocks) {
      if (s.blockCorrect(surf, b)) continue;
      if (s.roller.color !== surf.paint || s.roller.units < 1) {
        let bucket = s.materialsInRoom(roomId, surf.paint)[0];
        if (!bucket) {
          const m = s.takeMaterial(surf.paint);
          assert.ok(m, 'paint obtainable');
          assert.ok(s.putOnPallet(m.id, roomId));
          bucket = m;
        }
        assert.ok(s.dip(bucket.id) > 0);
      }
      let guard = 0;
      while (!s.blockCorrect(surf, b) && guard++ < 100) s.paintStep(surf.id, b.i, 0.1);
      assert.ok(s.blockCorrect(surf, b));
    }
  }
  for (const fl of s.floors.filter((x) => x.room === roomId)) {
    for (const c of fl.cells) {
      if (c.laid) continue;
      if (s.roomStock(roomId, fl.tile) < 1) {
        const m = s.takeMaterial(fl.tile);
        assert.ok(m, 'tiles obtainable');
        assert.ok(s.putOnPallet(m.id, roomId));
      }
      assert.equal(s.cellBlocked(fl, c), null, `cell ${c.i} blocked`);
      let guard = 0;
      while (!c.laid && guard++ < 100) s.layStep(fl.id, c.i, 0.1);
      assert.ok(c.laid);
    }
  }
  for (const f of [...heldOut, ...furn]) {
    if (f.state === 'placed') continue;
    if (f.state !== 'held') assert.ok(s.pickFurniture(f.id));
    // 其他房间的家具先放回原处
    if (f.room !== roomId) assert.ok(s.dropFurniture(f.id, f.cfg.start.x, f.cfg.start.z, f.cfg.start.rot));
    else assert.ok(s.placeFurniture(f.id));
  }
  assert.ok(s.roomStatus(roomId).complete, `${roomId} complete`);
}

test('每关按不同房间顺序都能完成，材料用量不超过所需包数', () => {
  for (const L of LEVELS) {
    for (const order of [L.rooms.map((r) => r.id), [...L.rooms.map((r) => r.id)].reverse()]) {
      const s = new LevelState(L);
      for (const rid of order) finishRoom(s, rid);
      assert.ok(s.allComplete(), `${L.id} ${order}`);
      assert.equal(s.progress().ratio, 1);
      assert.ok(s.materials.length <= s.packsNeeded(), `${L.id} used ${s.materials.length} packs`);
    }
  }
});

test('滚筒：容量有限、每块消耗一份、空漆停止、补漆继续、换色不叠加', () => {
  const s = new LevelState(levelById('level1'));
  const wall = s.surfaces.find((x) => x.room === 'living');
  const b0 = wall.blocks[0];
  // 没漆不能施工
  assert.equal(s.paintStep(wall.id, 0, 1).empty, true);
  const bucket = s.takeMaterial('paint_warm');
  assert.ok(s.putOnPallet(bucket.id, 'living'));
  assert.equal(s.dip(bucket.id), PAINT.rollerCap);
  assert.equal(bucket.units, PAINT.bucketUnits - PAINT.rollerCap);
  assert.equal(s.dipAmount(bucket.id), 0, '满滚筒不能再蘸');
  // 中途停下不扣料
  s.paintStep(wall.id, 0, PAINT.blockTime / 2);
  assert.equal(s.roller.units, PAINT.rollerCap);
  assert.ok(b0.prog > 0 && b0.color === null);
  s.paintStep(wall.id, 0, PAINT.blockTime);
  assert.equal(b0.color, 'paint_warm');
  assert.equal(s.roller.units, PAINT.rollerCap - 1);
  // 正确块不重复刷、不扣料
  const r = s.paintStep(wall.id, 0, 1);
  assert.equal(r.progressed, false);
  assert.equal(s.roller.units, PAINT.rollerCap - 1);
  // 换色：倒掉余漆，不叠加
  const mint = s.takeMaterial('paint_mint');
  assert.ok(s.putOnPallet(mint.id, 'living'));
  assert.equal(s.dip(mint.id), PAINT.rollerCap);
  assert.equal(s.roller.color, 'paint_mint');
  assert.equal(s.roller.units, PAINT.rollerCap);
  // 刷错颜色：真实保留、消耗但不计完成
  while (wall.blocks[1].color !== 'paint_mint') s.paintStep(wall.id, 1, 0.2);
  assert.equal(s.roller.units, PAINT.rollerCap - 1);
  assert.equal(s.roomStatus('living').walls[0].done, 1);
  assert.equal(s.roomStatus('living').walls[0].wrong, 1);
  // 同色错块不会被反复重刷
  assert.equal(s.blockPaintable(wall, wall.blocks[1]), false);
  assert.equal(s.paintStep(wall.id, 1, 1).progressed, false);
  // 刷完滚筒为空即停
  while (s.roller.units > 0) {
    const i = wall.blocks.findIndex((b) => s.blockPaintable(wall, b));
    s.paintStep(wall.id, i, 0.2);
  }
  assert.equal(s.paintStep(wall.id, 3, 1).empty, true);
  // 用正确颜色覆盖错块后计入完成
  s.dip(bucket.id);
  for (let i = 1; i < 4; i++) while (!s.blockCorrect(wall, wall.blocks[i])) {
    if (s.roller.units < 1 && !s.dip(bucket.id)) {
      const more = s.takeMaterial('paint_warm');
      s.putOnPallet(more.id, 'living');
      s.dip(more.id);
    }
    s.paintStep(wall.id, i, 0.2);
  }
  assert.equal(s.roomStatus('living').walls[0].done, 4);
});

test('半块施工换色后重新开始，不出现只扣料或没扣料却计数', () => {
  const s = new LevelState(levelById('level1'));
  const wall = s.surfaces.find((x) => x.room === 'bed');
  const a = s.takeMaterial('paint_mint');
  s.putOnPallet(a.id, 'bed');
  const b = s.takeMaterial('paint_warm');
  s.putOnPallet(b.id, 'bed');
  s.dip(b.id);
  s.paintStep(wall.id, 0, PAINT.blockTime * 0.6);
  assert.equal(wall.blocks[0].progColor, 'paint_warm');
  s.dip(a.id);
  const units = s.roller.units;
  s.paintStep(wall.id, 0, 0.01);
  assert.equal(wall.blocks[0].progColor, 'paint_mint');
  assert.ok(wall.blocks[0].prog < 0.05);
  assert.equal(s.roller.units, units);
});

test('地板：送达不等于完成；按正确材料逐块扣除，不足停止；不匹配材料不推进', () => {
  const s = new LevelState(levelById('level3'));
  const fl = s.floors[0];
  for (const t of s.trash) {
    s.pickTrash(t.id);
    s.loadTrash(t.id);
  }
  s.pickFurniture('f1'); // 电视柜原本压在地面格上
  const c = fl.cells.find((x) => !s.cellBlocked(fl, x));
  assert.equal(s.layStep(fl.id, c.i, 1).noStock, true);
  const wrong = s.takeMaterial('tile_marble');
  s.putOnPallet(wrong.id, 'living');
  assert.equal(s.layStep(fl.id, c.i, 1).noStock, true, '错材料不推进');
  assert.equal(s.roomStatus('living').floors[0].done, 0);
  const box = s.takeMaterial('tile_wood');
  s.putOnPallet(box.id, 'living');
  assert.equal(s.roomStatus('living').floors[0].done, 0, '送达不等于完成');
  let laid = 0;
  for (const cell of fl.cells) {
    if (s.cellBlocked(fl, cell)) continue;
    let g = 0;
    while (!cell.laid && g++ < 50) {
      const r = s.layStep(fl.id, cell.i, 0.2);
      if (r.noStock) break;
    }
    if (cell.laid) laid++;
    if (s.roomStock('living', 'tile_wood') === 0) break;
  }
  assert.equal(laid, TILE.boxUnits);
  assert.equal(box.state, 'empty', '空箱自动收走');
  assert.equal(s.palletFreeSlot('living') >= 0, true);
  const next = fl.cells.find((x) => !x.laid && !s.cellBlocked(fl, x));
  assert.equal(s.layStep(fl.id, next.i, 1).noStock, true, '不足时停止');
});

test('家具：提前归位后可搬开并撤销归位；压住的地面格不能施工', () => {
  const s = new LevelState(levelById('level3'));
  const fl = s.floors[0];
  s.pickFurniture('f2');
  assert.ok(s.placeFurniture('f2'));
  assert.equal(s.roomStatus('living').furniture.done, 1);
  const covered = fl.cells.filter((c) => s.cellBlocked(fl, c) === '沙发');
  assert.ok(covered.length > 0);
  assert.ok(s.pickFurniture('f2'));
  assert.equal(s.roomStatus('living').furniture.done, 0, '搬离即撤销');
  assert.ok(covered.every((c) => s.cellBlocked(fl, c) !== '沙发'));
});

test('在场材料有上限，退回后可再领；不会无限叠加', () => {
  const s = new LevelState(levelById('level1'));
  const cap = s.fieldCap;
  const got = [];
  for (let i = 0; i < cap + 3; i++) {
    const m = s.takeMaterial('paint_warm');
    if (m) {
      got.push(m);
      s.dropMaterial(m.id, 0, i * 0.5);
    }
  }
  assert.equal(got.length, cap);
  assert.equal(s.rackOptions()[0].reason, 'cap');
  s.pickMaterial(got[0].id);
  assert.ok(s.returnMaterial(got[0].id));
  assert.ok(s.takeMaterial('paint_mint'));
});

test('送料状态来自真实库存；仅拿起垃圾不算清运', () => {
  const s = new LevelState(levelById('level1'));
  assert.equal(s.roomStatus('living').delivery, false);
  const m = s.takeMaterial('paint_warm');
  s.putOnPallet(m.id, 'living');
  assert.equal(s.roomStatus('living').delivery, true);
  s.pickMaterial(m.id);
  assert.equal(s.roomStatus('living').delivery, false);
  s.pickTrash('t3');
  assert.equal(s.roomStatus('living').trash.done, 0);
  assert.equal(s.progress().done, 0);
});

test('暂停原因嵌套：关闭图纸不解除后台暂停', () => {
  const p = new PauseManager();
  p.add('blueprint');
  p.add('background');
  p.remove('blueprint');
  assert.ok(p.paused);
  p.remove('background');
  assert.ok(!p.paused);
});

test('关卡布局：托盘/家具落点/设施/旧物互不冲突，关键位置可达', () => {
  assert.equal(rectsOverlap(DROP_ZONE, PICK_ZONE), false);
  for (const L of LEVELS) {
    const lay = buildLayout(L);
    assert.ok(lay.walkable(SPAWN.x, SPAWN.z), `${L.id} spawn walkable`);
    const fixtures = lay.fixtures.map((f) => f.rect);
    const targets = L.furniture.map((f) => ({ id: f.id, r: furnitureFootprint(f.kind, f.target.x, f.target.z, f.target.rot) }));
    const starts = L.furniture.map((f) => ({ id: f.id, r: furnitureFootprint(f.kind, f.start.x, f.start.z, f.start.rot) }));
    for (const p of lay.pallets) {
      const room = lay.rooms.find((r) => r.id === p.room);
      assert.ok(rectContains(room.inner, p.x, p.z, -0.5), `${L.id} pallet ${p.room} inside room`);
      for (const fl of lay.floors) assert.equal(rectsOverlap(p.rect, fl.rect), false, `${L.id} pallet on floor zone`);
      for (const r of fixtures) assert.equal(rectsOverlap(p.rect, r), false, `${L.id} pallet vs fixture`);
      for (const t of [...targets, ...starts]) assert.equal(rectsOverlap(p.rect, t.r), false, `${L.id} pallet vs furniture ${t.id}`);
      for (const d of lay.doors) assert.ok(distToRect(d, p.x, p.z) > 1.0, `${L.id} pallet blocks door`);
    }
    for (const t of targets) {
      const f = L.furniture.find((x) => x.id === t.id);
      const room = lay.rooms.find((r) => r.id === f.room);
      assert.ok(rectContains(room.inner, t.r.x0, t.r.z0, 0.01) && rectContains(room.inner, t.r.x1, t.r.z1, 0.01), `${L.id} ${t.id} target in room`);
      for (const r of fixtures) assert.equal(rectsOverlap(t.r, r), false, `${L.id} ${t.id} target vs fixture`);
    }
    for (const s of starts) {
      for (const r of fixtures) assert.equal(rectsOverlap(s.r, r), false, `${L.id} ${s.id} start vs fixture`);
      for (const d of lay.doors) assert.equal(rectsOverlap(s.r, d), false, `${L.id} ${s.id} start blocks door`);
      for (const s2 of starts) if (s2 !== s) assert.equal(rectsOverlap(s.r, s2.r), false, `${L.id} starts overlap`);
    }
    for (const t of L.trash) {
      const room = lay.rooms.find((r) => r.id === t.room);
      assert.ok(rectContains(room.inner, t.x, t.z, -0.3), `${L.id} ${t.id} trash in its room`);
    }
    for (const s of lay.surfaces) {
      const room = lay.rooms.find((r) => r.id === s.room);
      assert.ok(s.x0 >= room.inner.x0 && s.x1 <= room.inner.x1, `${L.id} surface in room`);
      for (const r of fixtures) assert.ok(r.z0 > s.z + 0.5 || r.x1 < s.x0 || r.x0 > s.x1, `${L.id} fixture in front of paint wall`);
    }
    // 每个墙块前方都有可站立点
    for (const s of lay.surfaces) {
      for (const b of s.blocks) {
        const ok = [0.5, 0.8, 1.1].some((dz) => {
          const x = b.cx;
          const z = s.z + dz;
          return lay.walkable(x, z) && lay.colliders.every((c) => distToRect(c, x, z) >= 0.3) && fixtures.every((r) => distToRect(r, x, z) >= 0.3);
        });
        assert.ok(ok, `${L.id} block ${s.id}/${b.i} reachable`);
      }
    }
  }
});
