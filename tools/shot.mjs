// 无头浏览器自动化：node tools/shot.mjs <scenario> [width] [height] [levelId]
// 移动由游戏内寻路转换成摇杆输入（走真实移动与碰撞）；拿取、装车、蘸漆、施工、归位均通过真实按键（空格点按/按住），
// 选料通过点击面板卡片。不直接改任务进度、不冻结计时。
import puppeteer from 'puppeteer-core';
import { mkdirSync, writeFileSync } from 'node:fs';

const scenario = process.argv[2] || 'screens';
const W = +(process.argv[3] || 1280);
const H = +(process.argv[4] || 640);
const LEVEL = process.argv[5] || 'level3';
const URL = process.env.HZ_URL || 'http://localhost:5188/';
mkdirSync('shots', { recursive: true });

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
  defaultViewport: { width: W, height: H, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
page.on('framenavigated', (f) => {
  if (f === page.mainFrame()) console.log('[nav]', f.url());
});
page.on('error', (e) => console.log('[crash]', e.message));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tag = scenario === "solve" ? `solve-${LEVEL}-${W}x${H}` : `${scenario}-${W}x${H}`;
const shot = async (name) => {
  await page.screenshot({ path: `shots/${tag}-${name}.png` });
  console.log('shot', name);
};
const js = (fn, ...a) => page.evaluate(fn, ...a);
const T = (...a) => console.log('[T]', ...a);

await page.goto(URL + '?unlockall' + (process.env.HZ_LOW ? '&lowgfx' : ''), { waitUntil: 'networkidle0' });
await sleep(700);

async function startLevel(id) {
  await js((id) => window.__hz.startLevel(id), id);
  await sleep(900);
}
async function begin() {
  await page.click('#blueprint [data-close]');
  await sleep(300);
}
async function go(x, z) {
  const ok = await js((x, z) => window.__hz.game.autoWalkTo(x, z), x, z);
  if (!ok) throw new Error(`no path to ${x.toFixed(2)},${z.toFixed(2)}`);
  const t0 = Date.now();
  while (Date.now() - t0 < 25000) {
    if (await js(() => !window.__hz.game._auto)) break;
    await sleep(40);
  }
  await sleep(80);
}
async function tap() {
  await page.keyboard.down('Space');
  await sleep(50);
  await page.keyboard.up('Space');
  await sleep(120);
}
// 按住直到条件满足或施工自动停止
async function holdUntil(cond, maxMs = 15000, midShot = null) {
  await page.keyboard.down('Space');
  const t0 = Date.now();
  await sleep(120);
  let shotTaken = !midShot;
  while (Date.now() - t0 < maxMs) {
    if (!shotTaken && Date.now() - t0 > 1500) {
      shotTaken = true;
      await shot(midShot);
    }
    if (await js(cond)) break;
    if (await js(() => !window.__hz.game.building)) break;
    await sleep(60);
  }
  await page.keyboard.up('Space');
  await sleep(120);
}
const action = () => js(() => document.getElementById('actLabel').textContent);
const st = () => js(() => {
  const g = window.__hz.game;
  return { held: g.held, roller: { ...g.state.roller }, elapsed: g.elapsed, status: g.status, progress: g.state.progress().ratio };
});

// —— 通用自动通关：按房间完成，所有动作走真实输入；每步读取游戏当前目标做校验 ——
const tgt = () => js(() => {
  const g = window.__hz.game;
  const t = g.target;
  const a = g.alt;
  return { main: t ? { type: t.type, id: t.id, room: t.room } : null, alt: a ? { type: a.type, id: a.id } : null, held: g.held };
});
const nearFree = (x, z) => js((x, z) => window.__hz.game.nearestFree(x, z, 0.1), x, z);
async function goNear(x, z) {
  const p = await nearFree(x, z);
  if (!p) throw new Error(`no free spot near ${x},${z}`);
  await go(p.x, p.z);
}
// 依次尝试站位，直到主按钮（或次要按钮）对准期望目标，然后按下
async function actAt(spots, match, { useAlt = true } = {}) {
  for (const [x, z] of spots) {
    await goNear(x, z);
    const t = await tgt();
    if (t.main && match(t.main)) {
      await tap();
      return 'main';
    }
    if (useAlt && t.alt && match(t.alt)) {
      await page.keyboard.press('KeyQ');
      await sleep(150);
      return 'alt';
    }
  }
  const t = await tgt();
  throw new Error('target not reachable: ' + JSON.stringify(t));
}
const around = (x, z, r = 0.75) => [[x, z + r], [x + r, z], [x - r, z], [x, z - r], [x + r, z + r], [x - r, z + r]];
async function footprintSpots(id, out = 0.55) {
  return js((id, out) => {
    const g = window.__hz.game;
    const f = g.state.furniture.find((x) => x.id === id);
    const k = { w: 0, d: 0 };
    const fp = (() => {
      const def = { cabinet: [2.0, 0.55], tvcabinet: [2.2, 0.55], sofa: [2.3, 0.95], bed: [1.6, 2.1], desk: [1.6, 0.75], shelf: [1.8, 0.45], table: [1.4, 0.9] }[f.kind];
      const q = Math.abs(Math.round(f.rot / (Math.PI / 2))) % 2 === 1;
      k.w = q ? def[1] : def[0];
      k.d = q ? def[0] : def[1];
      return { x0: f.x - k.w / 2, x1: f.x + k.w / 2, z0: f.z - k.d / 2, z1: f.z + k.d / 2 };
    })();
    const cx = (fp.x0 + fp.x1) / 2;
    const cz = (fp.z0 + fp.z1) / 2;
    return [[cx, fp.z1 + out], [fp.x1 + out, cz], [fp.x0 - out, cz], [cx, fp.z0 - out], [fp.x0 + 0.3, fp.z1 + out], [fp.x1 - 0.3, fp.z1 + out]];
  }, id, out);
}
async function targetSpots(id) {
  return js((id) => {
    const g = window.__hz.game;
    const f = g.state.furniture.find((x) => x.id === id);
    const t = f.cfg.target;
    const def = { cabinet: [2.0, 0.55], tvcabinet: [2.2, 0.55], sofa: [2.3, 0.95], bed: [1.6, 2.1], desk: [1.6, 0.75], shelf: [1.8, 0.45], table: [1.4, 0.9] }[f.kind];
    const q = Math.abs(Math.round(t.rot / (Math.PI / 2))) % 2 === 1;
    const w = q ? def[1] : def[0];
    const d = q ? def[0] : def[1];
    return [[t.x, t.z + d / 2 + 0.6], [t.x, t.z - d / 2 - 0.6], [t.x + w / 2 + 0.6, t.z], [t.x - w / 2 - 0.6, t.z]];
  }, id);
}
const DROP = [6.0, -2.9];
const RACKP = [8.3, 2.6];
async function fetchMaterial(style) {
  await actAt([RACKP, [8.0, 3.2]], (m) => m.type === 'rack', { useAlt: false });
  await page.waitForSelector(`#matPanel [data-style="${style}"]`, { timeout: 5000 });
  await page.click(`#matPanel [data-style="${style}"]`);
  await sleep(150);
  const t = await tgt();
  if (t.held?.kind !== 'material') throw new Error('material not taken');
}
async function toPallet(pallet) {
  await actAt([[pallet.x, pallet.z - 1.0], [pallet.x + 1.1, pallet.z], [pallet.x - 1.1, pallet.z], [pallet.x, pallet.z + 1.0]], (m) => m.type === 'toPallet' && m.room === pallet.room, { useAlt: false });
  if ((await tgt()).held) throw new Error('toPallet failed');
}
async function dropHeldNear(x, z) {
  await actAt([[x, z], [x + 0.8, z], [x, z + 0.8], [x - 0.8, z]], (m) => m.type === 'drop');
  if ((await tgt()).held) throw new Error('drop failed');
}

async function solveLevel(opts = {}) {
  const info = await js(() => {
    const g = window.__hz.game;
    const s = g.state;
    return {
      rooms: s.rooms.map((r) => ({ id: r.id, inner: r.inner })),
      pallets: s.pallets.map((p) => ({ room: p.room, x: p.x, z: p.z })),
      trash: s.trash.map((t) => ({ id: t.id, room: t.room })),
      surfaces: s.surfaces.map((x) => ({ id: x.id, room: x.room, paint: x.paint, blocks: x.blocks.length })),
      floors: s.floors.map((f) => ({ id: f.id, room: f.room, tile: f.tile, cells: f.cells.length })),
      furniture: s.furniture.map((f) => ({ id: f.id, room: f.room })),
    };
  });
  // 1) 清运：拿起 → 出门 → 车尾装车
  for (const t of info.trash) {
    const cur = await js((id) => window.__hz.game.state.trash.find((x) => x.id === id), t.id);
    if (cur.state !== 'loose') continue;
    await actAt(around(cur.x, cur.z), (m) => m.type === 'pickTrash' && m.id === t.id);
    await actAt([DROP, [6.3, -2.4]], (m) => m.type === 'loadTrash', { useAlt: false });
    const ok = await js((id) => window.__hz.game.state.trash.find((x) => x.id === id).state === 'loaded', t.id);
    if (!ok) throw new Error('trash not loaded ' + t.id);
  }
  if (opts.afterTrash) await opts.afterTrash();
  for (const room of info.rooms) {
    const pallet = info.pallets.find((p) => p.room === room.id);
    const need = {};
    for (const s of info.surfaces.filter((x) => x.room === room.id)) need[s.paint] = (need[s.paint] || 0) + s.blocks;
    for (const f of info.floors.filter((x) => x.room === room.id)) need[f.tile] = (need[f.tile] || 0) + f.cells;
    // 2) 取料送到房间托盘
    for (const [style, units] of Object.entries(need)) {
      const packs = Math.ceil(units / (style.startsWith('paint') ? 6 : 8));
      for (let k = 0; k < packs; k++) {
        await fetchMaterial(style);
        await toPallet(pallet);
      }
    }
    // 3) 地板：先把压在地面上的家具挪到院子，再逐块铺
    for (const f of info.floors.filter((x) => x.room === room.id)) {
      for (let guard = 0; guard < 6; guard++) {
        const blocker = await js((fid) => {
          const g = window.__hz.game;
          const fl = g.state.floor(fid);
          for (const c of fl.cells) {
            if (c.laid) continue;
            const b = g.state.cellBlocked(fl, c);
            const fu = g.state.furniture.find((x) => x.name === b && x.state !== 'held');
            if (fu) return fu.id;
          }
          return null;
        }, f.id);
        if (!blocker) break;
        await actAt(await footprintSpots(blocker), (m) => m.type === 'pickFurniture' && m.id === blocker);
        await dropHeldNear(6.8, 0.6);
      }
      for (let guard = 0; guard < 30; guard++) {
        const next = await js((fid) => {
          const g = window.__hz.game;
          const fl = g.state.floor(fid);
          const c = fl.cells.find((x) => !x.laid && !g.state.cellBlocked(fl, x));
          return c ? { cx: c.cx, cz: c.cz } : null;
        }, f.id);
        if (!next) break;
        await goNear(next.cx, next.cz);
        const t = await tgt();
        if (t.main?.type !== 'lay') throw new Error('lay target missing: ' + JSON.stringify(t));
        await holdUntil(() => false, 20000, guard === 0 ? 'tiling' : null);
      }
    }
    // 4) 墙面：蘸漆 → 按住连续刷 → 空了再蘸
    for (const s of info.surfaces.filter((x) => x.room === room.id)) {
      for (let guard = 0; guard < 20; guard++) {
        const left = await js((sid) => {
          const g = window.__hz.game;
          const sf = g.state.surface(sid);
          const b = sf.blocks.find((x) => !g.state.blockCorrect(sf, x));
          if (!b) return null;
          return sf.axis === 'z' ? { x: b.c, z: sf.at + 0.75 } : { x: sf.at + 0.75, z: b.c };
        }, s.id);
        if (!left) break;
        const r = (await st()).roller;
        if (r.units < 1 || r.color !== s.paint) {
          let bucket = await js((room, style) => {
            const m = window.__hz.game.state.materialsInRoom(room, style)[0];
            return m ? { id: m.id, x: m.x, z: m.z } : null;
          }, room.id, s.paint);
          if (!bucket) {
            await fetchMaterial(s.paint);
            await toPallet(pallet);
            continue;
          }
          await actAt([[bucket.x, bucket.z - 0.8], [bucket.x + 0.8, bucket.z], [bucket.x - 0.8, bucket.z], [bucket.x, bucket.z + 0.8]], (m) => m.type === 'dip' && m.id === bucket.id);
        }
        await goNear(left.x, left.z);
        const t = await tgt();
        if (t.main?.type !== 'paint') throw new Error('paint target missing: ' + JSON.stringify(t));
        await holdUntil(() => false, 12000, guard === 0 ? 'painting-' + room.id : null);
      }
    }
    // 5) 家具归位
    for (const f of info.furniture.filter((x) => x.room === room.id)) {
      const cur = await js((id) => window.__hz.game.state.furniture.find((x) => x.id === id).state, f.id);
      if (cur === 'placed') continue;
      await actAt(await footprintSpots(f.id), (m) => m.type === 'pickFurniture' && m.id === f.id);
      await actAt(await targetSpots(f.id), (m) => m.type === 'place' && m.id === f.id, { useAlt: false });
    }
    T('room', room.id, JSON.stringify(await js((rid) => window.__hz.game.state.roomStatus(rid).complete, room.id)), 't=' + (await st()).elapsed.toFixed(1));
    if (opts.afterRoom) await opts.afterRoom(room.id);
  }
}

if (scenario === 'screens') {
  await shot('home');
  await page.click('.lcard[data-id="level3"]');
  await sleep(1000);
  await shot('start-blueprint');
  await begin();
  await sleep(500);
  await shot('game');
  // 点击查看：墙面、旧物、托盘
  const pts = await js(() => {
    const g = window.__hz.game;
    const s = g.state.surfaces[0];
    const t = g.state.trash[0];
    const mid = (s.a0 + s.a1) / 2;
    return {
      wall: s.axis === 'z' ? g._screenOf(mid, 1.4, s.at + 0.05) : g._screenOf(s.at + 0.05, 1.4, mid),
      trash: g._screenOf(t.x, 0.3, t.z),
      sofa: g._screenOf(g.state.furniture[1].x, 0.5, g.state.furniture[1].z),
    };
  });
  for (const [k, p] of Object.entries(pts)) {
    await page.mouse.click(Math.round(p.x), Math.round(p.y));
    await sleep(350);
    await shot('inspect-' + k);
  }
  await page.mouse.click(Math.round(W * 0.5), Math.round(H * 0.95));
  await sleep(300);
  T('inspect hidden after blank tap', await js(() => document.getElementById('inspect').classList.contains('hidden')));
}

if (scenario === 'throw') {
  // 长按蓄力投掷：旧物从车旁空地扔进车斗；材料扔到托盘上
  await startLevel('level1');
  await begin();
  const t3 = await js(() => window.__hz.game.state.trash.find((x) => x.id === 't3'));
  await actAt(around(t3.x, t3.z), (m) => m.type === 'pickTrash' && m.id === 't3');
  // 站在离车尾约 3 米处，面朝车
  await goNear(5.0, -0.2);
  await go(5.0, -0.2);
  await js(() => {
    const g = window.__hz.game;
    g.player.facing = Math.atan2(8.0 - g.player.x, -2.9 - g.player.z);
  });
  await page.keyboard.down('Space');
  await sleep(700);
  await shot('aiming');
  await page.keyboard.up('Space');
  await sleep(900);
  T('trash after throw', JSON.stringify(await js(() => window.__hz.game.state.trash.find((x) => x.id === 't3').state)));
  await shot('thrown');
  // 短按仍是放下
  const t4 = await js(() => window.__hz.game.state.trash.find((x) => x.id === 't4'));
  await actAt(around(t4.x, t4.z), (m) => m.type === 'pickTrash' && m.id === 't4');
  await tap();
  T('short tap drops', JSON.stringify(await js(() => window.__hz.game.state.trash.find((x) => x.id === 't4').state)));
  // 材料扔上托盘
  await fetchMaterial('paint_warm');
  const pal = await js(() => window.__hz.game.state.pallets.find((p) => p.room === 'living'));
  await goNear(pal.x + 1.8, pal.z);
  T('throw from', JSON.stringify(await js(() => [window.__hz.game.player.x.toFixed(2), window.__hz.game.player.z.toFixed(2)])));
  await js((px, pz) => {
    const g = window.__hz.game;
    g.player.facing = Math.atan2(px - g.player.x, pz - g.player.z);
  }, pal.x, pal.z);
  // 像玩家一样看着落点：落点圈变绿（会落在托盘上）时松手
  await page.keyboard.down('Space');
  const t0 = Date.now();
  while (Date.now() - t0 < 3000) {
    const ok = await js(() => {
      const g = window.__hz.game;
      return !!(g.charge && g.charge.t >= 0.22 && g._throwPlan(g._throwPower(g.charge.t)).into);
    });
    if (ok) break;
    await sleep(15);
  }
  await page.keyboard.up('Space');
  await sleep(900);
  T('material after throw', JSON.stringify(await js(() => window.__hz.game.state.materials.map((m) => m.state + ':' + (m.room || '')))));
}

if (scenario === 'phases') {
  // 昼夜光影截图：仅用于查看表现（直接设置关卡已用时间）
  await startLevel(LEVEL);
  await begin();
  const lim = await js(() => window.__hz.game.level.timeLimit || 100);
  for (const f of [0, 0.5, 1]) {
    await js((t) => {
      window.__hz.game.elapsed = t;
    }, lim * f);
    await sleep(400);
    await shot('t' + Math.round(f * 100));
  }
  // 完工后的样子（仅用于查看画风：直接把状态设为完成）
  await js(() => {
    const g = window.__hz.game;
    g.elapsed = 0;
    g.settled = true; // 只看画面，不进入结算
    g.state.forceCompleteAll();
    for (const r of g.state.rooms) g.world.fxRoomComplete(r.id);
    g._rebuildColliders();
    g.player.x = 6.0;
    g.player.z = 0.6;
  });
  await sleep(1500);
  await shot('done');
}

if (scenario === 'solve') {
  await startLevel(LEVEL);
  await shot('start');
  await begin();
  await shot('before');
  await solveLevel({
    afterRoom: async (rid) => {
      await sleep(400);
      await shot('room-' + rid);
    },
  });
  await sleep(1800);
  const r = await js(() => {
    const g = window.__hz.game;
    return { status: g.status, complete: g.result?.complete, progress: g.result?.progress, elapsed: g.elapsed, limit: g.level.timeLimit };
  });
  T('result', JSON.stringify(r));
  await shot('result');
  // 同机位前后对比（游戏内截取）
  const imgs = await js(() => ({ before: window.__hz.game.result?.before, after: window.__hz.game.result?.after }));
  for (const [k, v] of Object.entries(imgs)) if (v) writeFileSync(`shots/${tag}-${k}.jpg`, Buffer.from(v.split(',')[1], 'base64'));
}

if (scenario === 'build') {
  // 施工过程截图：刷墙到一半、铺地到一半
  await startLevel('level3');
  await begin();
  await solveLevel({
    afterTrash: async () => {
      await shot('trash-cleared');
    },
    afterRoom: async (rid) => {
      await shot('done-' + rid);
    },
  });
}

if (scenario === 'wrong') {
  // 刷错颜色 → 真实保留并消耗 → 用正确颜色覆盖
  await startLevel('level1');
  await begin();
  const pal = await js(() => window.__hz.game.state.pallets.find((p) => p.room === 'living'));
  const living = () => js(() => {
    const g = window.__hz.game;
    const sf = g.state.surfaces.find((x) => x.room === 'living');
    return { blocks: sf.blocks.map((b) => b.color), roller: g.state.roller, wall: g.state.roomStatus('living').walls[0] };
  });
  const dipFrom = async (style) => {
    const b = await js((style) => {
      const m = window.__hz.game.state.materialsInRoom('living', style)[0];
      return { id: m.id, x: m.x, z: m.z };
    }, style);
    await actAt([[b.x, b.z - 0.8], [b.x + 0.8, b.z]], (m) => m.type === 'dip' && m.id === b.id);
  };
  await fetchMaterial('paint_mint');
  await toPallet(pal);
  await dipFrom('paint_mint');
  T('roller', JSON.stringify((await st()).roller));
  const firstBlock = await js(() => {
    const g = window.__hz.game;
    const sf = g.state.surfaces.find((x) => x.room === 'living');
    const b = sf.blocks[0];
    return sf.axis === 'z' ? { x: b.c, z: sf.at + 0.75 } : { x: sf.at + 0.75, z: b.c };
  });
  await goNear(firstBlock.x, firstBlock.z);
  T('action', await action());
  await holdUntil(() => false, 8000);
  T('after wrong', JSON.stringify(await living()));
  await shot('wrong-color');
  const wp = await js(() => {
    const g = window.__hz.game;
    const sf = g.state.surfaces.find((x) => x.room === 'living');
    const b = sf.blocks[0];
    return sf.axis === 'z' ? g._screenOf(b.c, 1.4, sf.at + 0.02) : g._screenOf(sf.at + 0.02, 1.4, b.c);
  });
  await page.mouse.click(Math.round(wp.x), Math.round(wp.y));
  await sleep(350);
  await shot('wrong-inspect');
  // 换正确颜色：换色时滚筒余漆倒掉，覆盖错色块后才计入完成
  await fetchMaterial('paint_warm');
  await toPallet(pal);
  for (let k = 0; k < 12; k++) {
    const left = await living();
    if (left.wall.done === left.wall.total) break;
    void 0;
    if (left.roller.units < 1 || left.roller.color !== 'paint_warm') await dipFrom('paint_warm');
    const b = await js(() => {
      const g = window.__hz.game;
      for (const sf of g.state.surfaces.filter((x) => x.room === 'living')) {
        const bb = sf.blocks.find((x) => !g.state.blockCorrect(sf, x));
        if (bb) return sf.axis === 'z' ? { x: bb.c, z: sf.at + 0.75 } : { x: sf.at + 0.75, z: bb.c };
      }
      return null;
    });
    if (!b) break;
    await goNear(b.x, b.z);
    await holdUntil(() => false, 8000);
  }
  T('after repaint', JSON.stringify(await living()));
  await shot('repainted');
}

if (scenario === 'timeout') {
  await startLevel('level1');
  await begin();
  await go(8.3, 2.6);
  await tap();
  await sleep(300);
  await shot('panel');
  // 选料面板打开时时间耗尽：不生成材料，结算一次
  await js(() => (window.__hz.game.timeLeft = 0.3));
  await sleep(900);
  T('panel closed', await js(() => document.getElementById('matPanel').classList.contains('hidden')), 'materials', await js(() => window.__hz.game.state.materials.length));
  await sleep(1500);
  await shot('result');
  T('status', await js(() => window.__hz.game.status + ' ' + JSON.stringify(window.__hz.game.result.complete)));
}

if (scenario === 'pause') {
  await startLevel('level1');
  await begin();
  await sleep(300);
  const e0 = await js(() => window.__hz.game.elapsed);
  await page.keyboard.press('KeyM');
  await sleep(500);
  await shot('blueprint');
  T('bp reasons', await js(() => [...window.__hz.game.pause.reasons].join(',')), 'elapsed delta', ((await js(() => window.__hz.game.elapsed)) - e0).toFixed(3));
  await page.keyboard.press('Escape');
  await sleep(200);
  // 暂停菜单 → 图纸 → 返回仍在菜单
  await page.keyboard.press('Escape');
  await sleep(300);
  await shot('menu');
  await page.click('#menu [data-a="blueprint"]');
  await sleep(300);
  T('menu+bp', await js(() => [...window.__hz.game.pause.reasons].join(',')));
  await page.click('#blueprint [data-close]');
  await sleep(300);
  T('back to menu', await js(() => !document.getElementById('menu').classList.contains('hidden')), await js(() => [...window.__hz.game.pause.reasons].join(',')));
  await page.click('#menu [data-a="resume"]');
  await sleep(200);
  // 后台 + 图纸叠加
  await js(() => window.__hz.game.onBackground(true));
  await js(() => window.__hz.game.openBlueprint());
  await js(() => window.__hz.game.onBackground(false));
  T('bg off, bp open', await js(() => [...window.__hz.game.pause.reasons].join(',')));
  await page.click('#blueprint [data-close]');
  await sleep(200);
  T('all closed', (await js(() => [...window.__hz.game.pause.reasons].join(','))) || 'running');
  // 重玩：上一局延迟回调不影响新局
  await js(() => {
    const g = window.__hz.game;
    g.settle('timeout');
  });
  await sleep(100);
  await js(() => window.__hz.startLevel('level1'));
  await sleep(2000);
  T('after restart', await js(() => `${window.__hz.game.status} results=${!document.getElementById('screen').classList.contains('hidden') && document.getElementById('screen').classList.contains('res')}`));
}

if (errors.length) console.log('ERRORS:\n' + [...new Set(errors)].slice(0, 20).join('\n'));
await browser.close();
