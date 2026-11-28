import test from 'node:test';
import assert from 'node:assert/strict';
import { LevelState } from '../src/logic/state.js';
import { LEVELS, levelById, zoneGeometry, furnitureFootprint } from '../src/logic/levels.js';
import { isWalkable, distToRect, ROOM, DOOR, YARD, DROP_ZONE, PICK_ZONE, rectCenter } from '../src/logic/constants.js';
import { Player, staticColliders, nearestFreeSpot } from '../src/game/player.js';
import { nextStep, DOOR_POINT } from '../src/logic/guide.js';

const R = 0.32;
const clear = (x, z, cols) => cols.every((b) => distToRect(b, x, z) >= R - 1e-6);

test('可走区域：屋内、门洞、院子可站；墙外、围栏外、右墙非门洞段不可站', () => {
  assert.ok(isWalkable(0, 0));
  assert.ok(isWalkable(ROOM.x1 + 0.1, (DOOR.z0 + DOOR.z1) / 2));
  assert.ok(isWalkable(8, 0));
  assert.ok(!isWalkable(-4.5, ROOM.z0 - 0.5)); // 后墙外
  assert.ok(!isWalkable(9.5, YARD.z0 - 0.6)); // 院子围栏外（截图里角色站的位置）
  assert.ok(!isWalkable(ROOM.x1 + 0.1, ROOM.z0 + 0.5)); // 右墙实心段
});

test('孩子的书房：贴着后墙站着放书桌，人留在屋里（复现截图问题）', () => {
  const L = levelById('level2');
  const f = L.furniture.find((x) => x.kind === 'desk');
  const fp = furnitureFootprint(f.kind, f.target.x, f.target.z, f.target.rot);
  const cols = [...staticColliders(), fp];
  const p = new Player({ x: f.target.x, z: ROOM.z0 + R + 0.01 }); // 刷完后墙，人贴墙站
  // 旧做法：按最小穿透方向推，会穿过后墙
  const old = new Player({ x: p.x, z: p.z });
  old.resolve(cols);
  assert.ok(!isWalkable(old.x, old.z), '旧做法应能复现被推到墙外');
  assert.ok(p.ejectFrom(cols));
  assert.ok(isWalkable(p.x, p.z) && rectsInside(p), `ended at ${p.x.toFixed(2)},${p.z.toFixed(2)}`);
  assert.ok(clear(p.x, p.z, cols));
  assert.ok(p.z > fp.z1, '应挪到书桌前面（屋内一侧）');
});

function rectsInside(p) {
  return p.x > ROOM.x0 && p.x < ROOM.x1 && p.z > ROOM.z0 && p.z < ROOM.z1;
}

test('所有关卡、所有家具：在能归位的任何站位放下，人都在可走区域且不压家具', () => {
  for (const L of LEVELS) {
    for (const f of L.furniture) {
      const fp = furnitureFootprint(f.kind, f.target.x, f.target.z, f.target.rot);
      // 最坏情况：其他家具都已归位
      const others = L.furniture.filter((g) => g.id !== f.id).map((g) => furnitureFootprint(g.kind, g.target.x, g.target.z, g.target.rot));
      const before = [...staticColliders(), ...others];
      let n = 0;
      for (let x = fp.x0 - 1.0; x <= fp.x1 + 1.0; x += 0.1) {
        for (let z = fp.z0 - 1.0; z <= fp.z1 + 1.0; z += 0.1) {
          if (!isWalkable(x, z) || !clear(x, z, before) || distToRect(fp, x, z) > 1.0) continue;
          const p = new Player({ x, z });
          const cols = [...before, fp];
          assert.ok(p.ejectFrom(cols), `${L.id} ${f.id} from ${x.toFixed(1)},${z.toFixed(1)}`);
          assert.ok(isWalkable(p.x, p.z), `${L.id} ${f.id} from ${x.toFixed(1)},${z.toFixed(1)} → ${p.x.toFixed(2)},${p.z.toFixed(2)}`);
          assert.ok(clear(p.x, p.z, cols));
          n++;
        }
      }
      assert.ok(n > 20, `${L.id} ${f.id} sampled ${n}`);
    }
  }
});

test('移动兜底：就算已经压在家具里，往哪走都不会被推出可走区域', () => {
  const L = levelById('level2');
  const f = L.furniture.find((x) => x.kind === 'desk');
  const cols = [...staticColliders(), furnitureFootprint(f.kind, f.target.x, f.target.z, f.target.rot)];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const p = new Player({ x: f.target.x, z: ROOM.z0 + R + 0.01 });
    for (let k = 0; k < 30; k++) p.move({ x: Math.cos(a), z: Math.sin(a) }, 1, 1 / 60, cols);
    assert.ok(isWalkable(p.x, p.z), `dir ${i}: ${p.x.toFixed(2)},${p.z.toFixed(2)}`);
  }
});

test('找空地：本来就空的位置原地不动', () => {
  const cols = staticColliders();
  assert.deepEqual(nearestFreeSpot(0, 0, R, cols), { x: 0, z: 0 });
});

// ———— 下一步引导 ————
const L2 = levelById('level2');
const anchorOf = (s) => (zid) => zoneGeometry(s.zone(zid).cfg).anchor;

test('引导：开局空手，指向最近的旧物（人在屋里，不绕门）', () => {
  const s = new LevelState(L2);
  const P = { x: L2.spawn.x, z: L2.spawn.z };
  const st = nextStep(s, null, P, anchorOf(s));
  assert.match(st.text, /搬出去装车/);
  assert.ok(!st.viaDoor);
  const t = s.trash.find((x) => x.x === st.target.x && x.z === st.target.z);
  assert.ok(t, '箭头指向某件旧物');
});

test('引导：屋里拿着旧物，箭头先指门；到门口后指车尾', () => {
  const s = new LevelState(L2);
  const t = s.trash[0];
  t.state = 'held';
  const held = { kind: 'trash', id: t.id };
  const inRoom = nextStep(s, held, { x: -3, z: 0 }, anchorOf(s));
  assert.ok(inRoom.viaDoor);
  assert.equal(inRoom.target.x, DOOR_POINT.x);
  assert.match(inRoom.text, /^出门 → /);
  const atDoor = nextStep(s, held, { x: ROOM.x1 - 0.3, z: DOOR_POINT.z }, anchorOf(s));
  assert.ok(!atDoor.viaDoor);
  assert.deepEqual({ x: atDoor.target.x, z: atDoor.target.z }, rectCenter(DROP_ZONE));
});

test('引导：装完车人在院子里、还缺材料，先去材料架（顺路）', () => {
  const s = new LevelState(L2);
  s.loadTrash(s.trash[0].id);
  const st = nextStep(s, null, { x: 7.1, z: -3.1 }, anchorOf(s));
  assert.match(st.text, /材料架/);
  assert.deepEqual({ x: st.target.x, z: st.target.z }, rectCenter(PICK_ZONE));
});

test('引导：拿错材料指回材料架；拿对材料指材料托盘', () => {
  const s = new LevelState(L2);
  const zA = s.zones[0];
  const wrongStyle = L2.rackStyles.find((id) => !s.zones.some((z) => z.material === id));
  const wrong = s.takeMaterial(wrongStyle);
  assert.ok(wrong);
  const bad = nextStep(s, { kind: 'material', id: wrong.id }, { x: 8, z: 3 }, anchorOf(s));
  assert.ok(bad.bad);
  s.returnMaterial(wrong.id);
  const ok = s.takeMaterial(zA.material);
  const good = nextStep(s, { kind: 'material', id: ok.id }, { x: -3, z: 0 }, anchorOf(s));
  assert.deepEqual({ x: good.target.x, z: good.target.z }, { x: zA.cfg.slot.x, z: zA.cfg.slot.z });
});

test('引导：能施工时优先施工，施工完指家具，全部完成后没有下一步', () => {
  const s = new LevelState(L2);
  const z = s.zones[0];
  for (const t of s.trashOf(z.id)) s.loadTrash(t.id);
  const m = s.takeMaterial(z.material);
  assert.ok(s.deliver(m.id, z.id).ok);
  const build = nextStep(s, null, { x: 0, z: 0 }, anchorOf(s));
  assert.match(build.text, /按住交互键/);
  while (!z.constructionDone) s.addProgress(z.id, 0.1);
  const furn = nextStep(s, null, { x: 0, z: 0 }, anchorOf(s));
  assert.match(furn.text, /归位/);
  s.forceCompleteAll();
  assert.equal(nextStep(s, null, { x: 0, z: 0 }, anchorOf(s)), null);
});
