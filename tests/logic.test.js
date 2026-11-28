import test from 'node:test';
import assert from 'node:assert/strict';
import { LevelState } from '../src/logic/state.js';
import { LEVELS, levelById, zoneGeometry, furnitureFootprint } from '../src/logic/levels.js';
import { PauseManager } from '../src/logic/pause.js';
import { rectsOverlap, expandRect, rectContains, ROOM, DROP_ZONE, PICK_ZONE } from '../src/logic/constants.js';

const L3 = levelById('level3');

function runZone(s, zid) {
  for (const t of s.trashOf(zid)) s.loadTrash(t.id);
  const z = s.zone(zid);
  const m = s.takeMaterial(z.material);
  assert.ok(m, 'correct material must be obtainable');
  assert.ok(s.deliver(m.id, zid).ok);
  while (!z.constructionDone) s.addProgress(zid, 0.1);
  for (const f of s.furnitureOf(zid)) assert.ok(s.placeFurniture(f.id));
  s.updateZones();
  assert.ok(z.complete);
}

test('先A后B、先B后A均可完成，无死锁', () => {
  for (const order of [['A', 'B'], ['B', 'A']]) {
    const s = new LevelState(L3);
    for (const zid of order) runZone(s, zid);
    assert.ok(s.allComplete());
    assert.equal(s.stars(), 3);
    assert.equal(Math.round(s.score().total), 100);
  }
});

test('先送所有材料再清运、先清运再送料均可完成', () => {
  const s = new LevelState(L3);
  for (const z of s.zones) {
    const m = s.takeMaterial(z.material);
    assert.ok(m);
    assert.ok(s.deliver(m.id, z.id).ok);
    // 提前收料不提前开放施工
    assert.equal(s.canConstruct(z.id).ok, false);
    assert.equal(s.canConstruct(z.id).reason, 'trash');
  }
  for (const t of s.trash) s.loadTrash(t.id);
  for (const z of s.zones) {
    while (!z.constructionDone) s.addProgress(z.id, 0.5);
  }
  for (const f of s.furniture) assert.ok(s.placeFurniture(f.id));
  s.updateZones();
  assert.ok(s.allComplete());
});

test('无正确材料不施工；错误材料不绑定、不消耗', () => {
  const s = new LevelState(L3);
  for (const t of s.trashOf('A')) s.loadTrash(t.id);
  assert.equal(s.canConstruct('A').reason, 'material');
  const r = s.addProgress('A', 1);
  assert.equal(s.zone('A').progress, 0);
  assert.equal(r.completedBlocks.length, 0);
  const wrong = s.takeMaterial('paint_greyblue');
  const chk = s.deliverCheck(wrong.id, 'A');
  assert.equal(chk.ok, false);
  assert.equal(chk.reason, 'wrong');
  assert.match(chk.text, /暖白墙漆/);
  assert.equal(s.material(wrong.id).state, 'held');
  assert.equal(s.zone('A').boundMaterialId, null);
  // 免费更换
  const right = s.exchangeMaterial(wrong.id, 'paint_warm');
  assert.ok(right);
  assert.equal(s.material(wrong.id).state, 'returned');
  assert.ok(s.deliver(right.id, 'A').ok);
  // 重复交付被拒绝
  const extra = s.takeMaterial('paint_greyblue');
  assert.equal(s.deliverCheck(extra.id, 'A').reason, 'already');
});

test('在场上限与同款上限：不能无限生成，正确材料始终可取得', () => {
  const s = new LevelState(L3);
  const a = s.takeMaterial('paint_greyblue');
  a.state = 'loose';
  const b = s.takeMaterial('tile_marble');
  b.state = 'loose';
  // 在场 2 份达到上限
  assert.equal(s.takeMaterial('paint_warm'), null);
  const opts = s.rackOptions();
  assert.equal(opts.find((o) => o.styleId === 'paint_warm').reason, 'cap');
  // 捡回一份错误材料后可以退换为正确材料
  a.state = 'held';
  assert.ok(s.canTake('paint_warm', a.id));
  const c = s.exchangeMaterial(a.id, 'paint_warm');
  assert.ok(c);
  // 同款最多领取至尚未交付区域的需求份数
  c.state = 'loose';
  b.state = 'held';
  assert.equal(s.canTake('paint_warm', b.id), false);
  assert.equal(s.rackOptions(b.id).find((o) => o.styleId === 'paint_warm').reason, 'enough');
  assert.ok(s.returnMaterial(b.id));
  // 交付后标记已送齐
  c.state = 'held';
  assert.ok(s.deliver(c.id, 'A').ok);
  assert.equal(s.rackOptions().find((o) => o.styleId === 'paint_warm').reason, 'sentAll');
  const d = s.takeMaterial('tile_wood');
  assert.ok(s.deliver(d.id, 'B').ok);
  // 全部交付后关闭领取
  assert.ok(s.rackOptions().every((o) => o.reason === 'closed'));
});

test('计分：交付分与施工分分开，施工按真实进度（含部分块）', () => {
  const s = new LevelState(L3);
  for (const t of s.trashOf('A')) s.loadTrash(t.id);
  const m = s.takeMaterial('paint_warm');
  s.deliver(m.id, 'A');
  s.addProgress('A', s.zone('A').workTime * 0.3);
  const sc = s.score();
  assert.equal(sc.clean, 15);
  assert.equal(sc.deliver, 5);
  assert.ok(Math.abs(sc.build - 4.5) < 1e-6);
  assert.equal(s.stars(), 1);
  assert.match(s.hint(), /木纹地砖还未送到会客角/);
});

test('家具不能提交到未开放目标位', () => {
  const s = new LevelState(L3);
  assert.equal(s.placeFurniture('f1'), false);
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

test('关卡布局：材料位不与施工区/家具目标/旧物重叠，交互区互不重叠', () => {
  assert.equal(rectsOverlap(DROP_ZONE, PICK_ZONE), false);
  for (const L of LEVELS) {
    const s = new LevelState(L);
    for (const z of L.zones) {
      const g = zoneGeometry(z);
      const slotRect = expandRect({ x0: z.slot.x, x1: z.slot.x, z0: z.slot.z, z1: z.slot.z }, 0.45);
      assert.ok(rectContains(ROOM, z.slot.x, z.slot.z, -0.4), `${L.id}/${z.id} slot inside room`);
      for (const z2 of L.zones) {
        const g2 = zoneGeometry(z2);
        assert.equal(rectsOverlap(slotRect, g2.workArea), false, `${L.id}/${z.id} slot vs work ${z2.id}`);
      }
      for (const f of L.furniture) {
        const fp = furnitureFootprint(f.kind, f.target.x, f.target.z, f.target.rot);
        assert.equal(rectsOverlap(slotRect, fp), false, `${L.id}/${z.id} slot vs furniture ${f.id}`);
        assert.ok(rectContains(ROOM, fp.x0, fp.z0, 0.01) && rectContains(ROOM, fp.x1, fp.z1, 0.01), `${L.id}/${f.id} target inside room`);
      }
      for (const t of L.trash) {
        assert.ok(Math.hypot(t.x - z.slot.x, t.z - z.slot.z) > 1.0, `${L.id} slot vs trash ${t.id}`);
      }
      void g;
    }
    // 家具起始位置不在任何施工区内（避免隐藏依赖）
    for (const f of L.furniture) {
      for (const z of L.zones) {
        const g = zoneGeometry(z);
        assert.equal(rectContains(g.buildArea, f.start.x, f.start.z), false, `${L.id}/${f.id} start not in build area`);
      }
    }
    // 每区对应旧物在该区施工范围内
    for (const t of L.trash) {
      const g = zoneGeometry(L.zones.find((z) => z.id === t.zone));
      assert.ok(rectContains(g.workArea, t.x, t.z), `${L.id}/${t.id} trash inside its zone`);
    }
    void s;
  }
});
