// 无头浏览器冒烟测试：node tools/shot.mjs <scenario> [width] [height]
import puppeteer from 'puppeteer-core';

const scenario = process.argv[2] || 'screens';
const W = +(process.argv[3] || 1280);
const H = +(process.argv[4] || 640);
const URL = 'http://localhost:5188/';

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
  if (m.text().startsWith('[T]')) console.log(m.text());
});
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message + '\n' + e.stack));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => {
  await page.screenshot({ path: `shots/${scenario}-${name}.png` });
  console.log('shot', name);
};
const js = (fn, ...a) => page.evaluate(fn, ...a);

await page.goto(URL + '?unlockall', { waitUntil: 'networkidle0' });
await sleep(800);

// 自动寻路（游戏内调试接口，走真实移动/碰撞）
async function go(...pts) {
  await js((pts) => window.__hz.game.autoWalk(pts), pts.map(([x, z, tol]) => ({ x, z, tol })));
  const t0 = Date.now();
  while (Date.now() - t0 < 20000) {
    const done = await js(() => !window.__hz.game._auto);
    if (done) break;
    await sleep(50);
  }
  await sleep(120);
}
const DOOR_IN = [4.0, 0.9];
const DOOR_OUT = [6.0, 0.9];
async function walkTo(x, z) {
  return go([x, z]);
}
async function toYard(...pts) {
  return go(DOOR_IN, DOOR_OUT, ...pts);
}
async function toRoom(...pts) {
  return go(DOOR_OUT, DOOR_IN, ...pts);
}
async function tap() {
  await page.keyboard.down('Space');
  await sleep(60);
  await page.keyboard.up('Space');
  await sleep(150);
}
async function hold(ms) {
  await page.keyboard.down('Space');
  await sleep(ms);
  await page.keyboard.up('Space');
  await sleep(150);
}
const action = () => js(() => document.getElementById('actLabel').innerText.replace(/\n/g, ' '));
const T = (...a) => console.log('[T]', ...a);

if (scenario === 'screens') {
  await shot('title');
  await page.click('[data-start]');
  await sleep(400);
  await shot('levels');
  await page.click('.lcard[data-id="level3"]');
  await sleep(1200);
  await shot('briefing');
  await page.click('[data-start]');
  await sleep(1500);
  await shot('game');
}

if (scenario === 'play3') {
  await js(() => window.__hz.startLevel('level3'));
  await sleep(1200);
  await page.click('[data-start]');
  await sleep(600);
  const DROP = [7.1, -3.1];
  const PICK = [8.1, 3.1];
  const pos = () => js(() => `${window.__hz.game.player.x.toFixed(2)},${window.__hz.game.player.z.toFixed(2)} held=${JSON.stringify(window.__hz.game.held)}`);
  // A 区：两组旧物装车
  for (const [tx, tz, id] of [[-5.6, -3.6, 't1'], [-3.3, -3.6, 't2']]) {
    await go([tx + 0.8, tz + 0.3]);
    T('near', id, await action());
    await tap();
    await toYard(DROP);
    T('at drop', await action(), await pos());
    await tap();
    await go(DOOR_OUT);
  }
  await shot('a-cleared');
  // 选料：先故意选错
  await go(PICK);
  T('at rack', await action());
  await tap();
  await sleep(300);
  await shot('panel');
  await page.click('[data-style="paint_greyblue"]');
  await sleep(200);
  await toRoom([-0.8, -3.1]);
  T('wrong slot', await action());
  await tap();
  await shot('wrong');
  // 回车旁换料
  await toYard(PICK);
  T('rack holding', await action());
  await tap();
  await sleep(300);
  await shot('exchange');
  await page.click('[data-style="paint_warm"]');
  await sleep(200);
  await toRoom([-0.8, -3.1]);
  T('right slot', await action());
  await tap();
  // 刷墙
  await go([-4.4, -2.8]);
  T('wall', await action());
  await hold(2200);
  await shot('painting-half');
  T('progress', await js(() => window.__hz.game.state.zone('A').progress));
  await hold(5000);
  T('progress', await js(() => window.__hz.game.state.zone('A').progress));
  // 矮柜
  await go([1.8, -2.7]);
  T('cabinet', await action());
  await tap();
  await go([-4.4, -3.2]);
  T('cabinet target', await action());
  await tap();
  await sleep(1300);
  await shot('a-done');
  // 拖动查看
  await page.mouse.move(700, 200);
  await page.mouse.down();
  for (let i = 0; i < 20; i++) {
    await page.mouse.move(700 + i * 15, 200 + i * 3);
    await sleep(16);
  }
  await shot('viewing');
  T('cam state', await js(() => window.__hz.game.camRig.state + ' paused=' + window.__hz.game.pause.paused));
  await page.mouse.up();
  await sleep(600);
  T('cam state after', await js(() => {
    const r = window.__hz.game.camRig;
    return r.state + ' yaw=' + r.cur.yaw.toFixed(4) + ' work=' + r.work.yaw.toFixed(4) + ' paused=' + window.__hz.game.pause.paused;
  }));
  // B 区：回程顺路带木纹地砖
  await go([-4.8, 1.3]);
  T('near t3', await action());
  await tap();
  await toYard(DROP);
  await tap();
  await go(DOOR_OUT, DOOR_IN, [-3.2, 3.0]);
  T('near t4', await action());
  await tap();
  await toYard(DROP);
  await tap();
  await go(PICK);
  await tap();
  await sleep(300);
  await page.click('[data-style="tile_wood"]');
  await sleep(200);
  await toRoom([-1.5, 1.3]);
  T('B slot', await action());
  await tap();
  await go([-2.4, 2.4]);
  T('floor', await action());
  await hold(2600);
  await shot('tiling');
  await hold(4500);
  T('B progress', await js(() => window.__hz.game.state.zone('B').progress));
  await go([1.3, 2.7]);
  T('sofa', await action());
  await tap();
  await go([-5.0, 2.5]);
  T('sofa target', await action(), await pos());
  await tap();
  await sleep(1200);
  await shot('finish');
  await sleep(1500);
  await shot('results');
  T('status', await js(() => window.__hz.game.status + ' ' + JSON.stringify(window.__hz.game.result?.score) + ' elapsed=' + window.__hz.game.elapsed.toFixed(1)));
}

if (scenario === 'levels') {
  for (const id of ['tutorial', 'level1', 'level2', 'level3']) {
    await js((id) => window.__hz.startLevel(id), id);
    await sleep(1200);
    await shot(id + '-brief');
    await page.click('[data-start]');
    await sleep(900);
    await shot(id + '-game');
  }
}

if (scenario === 'timeout') {
  await js(() => window.__hz.startLevel('level1'));
  await sleep(1200);
  await page.click('[data-start]');
  await sleep(500);
  await go([-5.3 + 0.8, -3.7 + 0.3]);
  await tap();
  await toYard([7.1, -3.1]);
  await tap();
  await go([8.1, 3.1]);
  await tap();
  await sleep(300);
  await shot('panel');
  // 选料面板打开时直接把时间拨到将尽
  await js(() => (window.__hz.game.timeLeft = 0.4));
  await sleep(1200);
  T('panel hidden', await js(() => document.getElementById('matPanel').classList.contains('hidden')), 'held', await js(() => JSON.stringify(window.__hz.game.held)), 'mats', await js(() => window.__hz.game.state.materials.length));
  await sleep(1800);
  await shot('results');
  T('result', await js(() => JSON.stringify({ stars: window.__hz.game.result.stars, total: window.__hz.game.result.score.total, hint: window.__hz.game.result.hint })));
}

if (scenario === 'tutorial') {
  await js(() => { localStorage.clear(); });
  await page.goto(URL, { waitUntil: 'networkidle0' });
  await sleep(600);
  T('unlocked before', await js(() => JSON.stringify(window.__hz.save.data.unlocked)));
  await js(() => window.__hz.startLevel('tutorial'));
  await sleep(1200);
  await page.click('[data-start]');
  await sleep(500);
  const guide = () => js(() => document.getElementById('guide').innerText);
  T('g', await guide());
  for (const [x, z] of [[-3.0, -3.65], [-1.0, -3.5]]) {
    await go([x + 0.8, z + 0.4]);
    await tap();
    T('g', await guide());
    await toYard([7.1, -3.1]);
    await tap();
    await go([6.0, 0.9]);
    T('g', await guide());
  }
  // 测试图纸暂停
  const el0 = await js(() => window.__hz.game.elapsed);
  await page.keyboard.press('KeyM');
  await sleep(600);
  await shot('blueprint');
  const el1 = await js(() => window.__hz.game.elapsed);
  T('blueprint paused', await js(() => [...window.__hz.game.pause.reasons].join(',')), 'elapsed delta', (el1 - el0).toFixed(3));
  await page.keyboard.press('Escape');
  await sleep(300);
  T('after close', await js(() => [...window.__hz.game.pause.reasons].join(',')));
  // 后台 + 图纸叠加：关闭图纸不解除后台暂停
  await js(() => window.__hz.game.onBackground(true));
  await page.keyboard.press('KeyM');
  await sleep(200);
  T('bp while bg', await js(() => [...window.__hz.game.pause.reasons].join(',')));
  await js(() => window.__hz.game.onBackground(false));
  T('bg off', await js(() => [...window.__hz.game.pause.reasons].join(',')));
  await page.keyboard.press('Escape');
  await sleep(200);
  T('bp closed', await js(() => [...window.__hz.game.pause.reasons].join(',') || 'running'));
  await go([8.1, 3.1]);
  await tap();
  await sleep(300);
  await page.click('[data-style="paint_warm"]');
  await sleep(200);
  T('g', await guide());
  // 菜单 + 脱困（手持材料保持）
  await page.keyboard.press('Escape');
  await sleep(300);
  await shot('menu');
  await page.click('[data-a="unstuck"]');
  await sleep(300);
  T('after unstuck', await js(() => `${window.__hz.game.player.x.toFixed(1)},${window.__hz.game.player.z.toFixed(1)} held=${JSON.stringify(window.__hz.game.held)} mats=${window.__hz.game.state.materials.length}`));
  await go([1.3 + 0.5, -3.2 + 0.4]);
  await tap();
  T('g', await guide());
  await go([-2.0, -2.9]);
  await hold(6500);
  T('g', await guide());
  await go([-4.2 + 0.9, 1.8]);
  T('furn', await action());
  await tap();
  // 临时放下再拿起
  await go([-1.0, 0.5]);
  await tap();
  T('dropped', await js(() => JSON.stringify(window.__hz.game.state.furniture[0])));
  await tap();
  await go([-2.0, -3.3]);
  T('place', await action());
  await tap();
  await sleep(3500);
  await shot('results');
  T('unlocked after', await js(() => JSON.stringify(window.__hz.save.data.unlocked)), await js(() => window.__hz.game.result?.stars));
}

// 复现：孩子的书房刷完后墙、贴墙站着把书桌归位，人不能被推到墙外；顺带截「下一步」引导和门口
if (scenario === 'stuck') {
  await js(() => window.__hz.startLevel('level2'));
  await sleep(1200);
  await page.click('[data-start]');
  await sleep(600);
  const st = () =>
    js(() => {
      const g = window.__hz.game;
      const a = g.world.arrows[0];
      return `pos=${g.player.x.toFixed(2)},${g.player.z.toFixed(2)} held=${g.held?.kind || '-'} guide="${document.getElementById('guide').innerText}" arrow=${a.visible ? a.userData.tone : 'off'}`;
    });
  T('start', await st());
  await shot('start');
  const info = await js(() => {
    const g = window.__hz.game;
    const z = g.level.zones[0];
    return {
      trash: g.state.trash.filter((t) => t.zone === z.id).map((t) => ({ x: t.x, z: t.z })),
      material: z.material, slot: z.slot, work: g.zoneGeo.get(z.id).workArea,
      desk: g.state.furniture.find((f) => f.zone === z.id),
    };
  });
  for (const [i, t] of info.trash.entries()) {
    await go([t.x + 0.3, t.z + 0.85]);
    await tap();
    T('holding trash', await st());
    if (i === 0) await shot('trash-to-door');
    await toYard([7.1, -3.1]);
    await tap();
    await go([6.0, 0.9]);
  }
  T('after loading', await st());
  await go([8.1, 3.1]);
  await tap();
  await sleep(250);
  await page.click(`[data-style="${info.material}"]`);
  await sleep(150);
  await toRoom([info.slot.x + 0.6, info.slot.z + 0.2]);
  await tap();
  T('delivered', await st());
  // 贴着后墙刷墙
  const wallZ = -4.1;
  await go([(info.work.x0 + info.work.x1) / 2, wallZ]);
  // 按住直到刷完（无头浏览器帧率低，游戏时间比真实时间慢，不能按固定时长）
  await page.keyboard.down('Space');
  for (let t0 = Date.now(); Date.now() - t0 < 15000; ) {
    if (await js(() => window.__hz.game.state.zones[0].constructionDone)) break;
    await sleep(100);
  }
  await page.keyboard.up('Space');
  await sleep(150);
  T('painted', await st(), 'progress', await js(() => window.__hz.game.state.zones[0].progress.toFixed(2)));
  await go([info.desk.x - 1.0, info.desk.z - 0.4]);
  await tap();
  T('holding desk', await st());
  await shot('desk-held');
  // 走到书桌目标位、贴墙站着归位（原来会被推到墙外）
  await go([info.desk.cfg.target.x, -3.9], [info.desk.cfg.target.x, -4.16, 0.03]);
  T('before place', await st(), await action());
  await tap();
  await sleep(400);
  const after = await js(() => {
    const g = window.__hz.game;
    const f = g.state.furniture.find((x) => x.kind === 'desk');
    return { x: g.player.x, z: g.player.z, placed: f.state };
  });
  const inside = after.x > -7 && after.x < 5 && after.z > -4.5 && after.z < 4.5;
  T('after place', JSON.stringify(after), inside ? 'INSIDE ✓' : 'OUTSIDE ✗');
  await shot('desk-placed');
  // 还能正常走回门口
  await go([4.0, 0.9]);
  T('walk to door', await st());
}

if (scenario === 'solve') {
  const lid = process.argv[5] || 'level1';
  await js((id) => window.__hz.startLevel(id), lid);
  await sleep(1200);
  await page.click('[data-start]');
  await sleep(500);
  const info = await js(() => {
    const g = window.__hz.game;
    return {
      trash: g.state.trash.map((t) => ({ id: t.id, x: t.x, z: t.z, zone: t.zone })),
      zones: g.level.zones.map((z) => ({ id: z.id, slot: z.slot, material: z.material, anchor: g.zoneGeo.get(z.id).anchor, work: g.zoneGeo.get(z.id).workArea })),
      furn: g.state.furniture.map((f) => ({ id: f.id, zone: f.zone, x: f.x, z: f.z, t: f.cfg.target })),
    };
  });
  const toward = (x, z, d) => {
    // 从物体朝房间中心偏移 d
    const cx = -1, cz = 0.5;
    const l = Math.hypot(cx - x, cz - z) || 1;
    return [x + ((cx - x) / l) * d, z + ((cz - z) / l) * d];
  };
  let n = 0;
  for (const z of info.zones) {
    for (const t of info.trash.filter((t) => t.zone === z.id)) {
      await go(toward(t.x, t.z, 0.85));
      T(z.id, t.id, await action());
      await tap();
      await toYard([7.1, -3.1]);
      await tap();
      await go([6.0, 0.9]);
    }
    await go([8.1, 3.1]);
    await tap();
    await sleep(250);
    await page.click(`[data-style="${z.material}"]`);
    await sleep(150);
    await toRoom(toward(z.slot.x, z.slot.z, 0.6));
    T(z.id, 'slot', await action());
    await tap();
    const w = z.work;
    const bx = Math.min(Math.max(z.anchor.x, w.x0 + 0.4), w.x1 - 0.4);
    const bz = Math.min(Math.max(z.anchor.z, w.z0 + 0.4), w.z1 - 0.4);
    // 地面区站在边缘
    const stand = z.anchor.x === (w.x0 + w.x1) / 2 && z.anchor.z === (w.z0 + w.z1) / 2 ? [w.x1 - 0.5, (w.z0 + w.z1) / 2] : [bx, bz];
    await go(stand);
    T(z.id, 'build', await action());
    await hold(2000);
    await shot(lid + '-' + z.id + '-building');
    // 按住直到施工完成（无头浏览器帧率低时游戏时间比真实时间慢，固定时长会偶发没做完）
    await page.keyboard.down('Space');
    for (let t0 = Date.now(); Date.now() - t0 < 15000; ) {
      if (await js((id) => window.__hz.game.state.zone(id).constructionDone, z.id)) break;
      await sleep(100);
    }
    await page.keyboard.up('Space');
    await sleep(150);
    for (const f of info.furn.filter((f) => f.zone === z.id)) {
      await go(toward(f.x, f.z, 1.1));
      T(z.id, f.id, await action());
      await tap();
      await go(toward(f.t.x, f.t.z, 1.0));
      T(z.id, 'place', await action());
      await tap();
    }
    await sleep(1200);
    await shot(lid + '-' + z.id + '-done');
    T('zone complete', z.id, await js((id) => window.__hz.game.state.zone(id).complete, z.id));
  }
  await sleep(2500);
  T('status', await js(() => window.__hz.game.status + ' ' + JSON.stringify(window.__hz.game.result?.score?.total) + ' t=' + window.__hz.game.elapsed.toFixed(1)));
}

if (errors.length) console.log('ERRORS:\n' + errors.slice(0, 20).join('\n'));
await browser.close();
