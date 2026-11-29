import * as THREE from 'three';
import { UI } from './ui/ui.js';
import { icon } from './ui/icons.js';
import { Input } from './game/input.js';
import { Game } from './game/game.js';
import { Save } from './game/save.js';
import { levelById } from './logic/levels.js';
import { LevelState } from './logic/state.js';
import { SPAWN } from './logic/constants.js';
import { World } from './render/world.js';
import { sfx } from './game/audio.js';

const $ = (id) => document.getElementById(id);

const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
// 自动化测试用：软件渲染环境下降低画质以加快帧率（不影响玩法与计时规则）
if (new URLSearchParams(location.search).has('lowgfx')) {
  renderer.setPixelRatio(0.6);
  renderer.shadowMap.enabled = false;
}

const ui = new UI();
const save = new Save();
sfx.setMuted(!!save.data.muted);
if (new URLSearchParams(location.search).has('unlockall')) save.unlockAll();
$('rotIcon').innerHTML = icon('retry');

const input = new Input({ canvas, joyZone: $('joyZone'), joyBase: $('joyBase'), joyKnob: $('joyKnob'), actBtn: $('actBtn') });

let game = null;
let showcase = null;

input.setHandlers({
  canWork: () => (game ? game.canWork() : false),
  canView: () => (game ? game.canView() : false),
  onActDown: () => game && game.onActDown(),
  onActUp: () => game && game.onActUp(),
  onAlt: () => game && game.onAlt(),
  onViewStart: () => (game ? game.onViewStart() : false),
  onViewDrag: (dx, dy) => game && game.onViewDrag(dx, dy),
  onViewEnd: () => game && game.onViewEnd(),
  onTap: (x, y) => game && game.onTap(x, y),
  onKey: (code) => {
    if (!game || game.status !== 'playing') return false;
    if (code === 'KeyM' || code === 'Tab') {
      game.openBlueprint();
      return true;
    }
    if (code === 'Escape' || code === 'KeyP') {
      if (game.panel) game.closePanel();
      else game.openMenu();
      return true;
    }
    return false;
  },
});

// —— 开始页背景：本作场景缓慢环绕 ——
function makeShowcase() {
  const level = levelById('level3');
  const state = new LevelState(level);
  const world = new World(level, state);
  const cam = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.5, 200);
  const dummy = { x: SPAWN.x, z: SPAWN.z, facing: -Math.PI / 2, moving: false, walkPhase: 0 };
  world.player.position.set(dummy.x, 0, dummy.z);
  return { world, cam, t: 0, dummy };
}

function disposeShowcase() {
  if (showcase) {
    showcase.world.dispose();
    showcase = null;
  }
}

// 彻底清理上一局：输入、面板、图纸、菜单、延迟回调
function disposeGame() {
  input.reset();
  if (game) {
    game.dispose();
    game = null;
  }
  ui.hud.hide();
  ui.materialPanel.close();
  ui.blueprint.close();
  ui.menu.close();
}

function toHome() {
  disposeGame();
  if (!showcase) showcase = makeShowcase();
  ui.screens.home(save, (id) => startLevel(id), (m) => {
    save.setMuted(m);
    sfx.setMuted(m);
  });
}

function startLevel(id) {
  disposeGame();
  disposeShowcase();
  ui.screens.hide();
  const level = levelById(id);
  game = new Game({ renderer, level, ui, save });
  game.input = input;
  game.onRestart = () => startLevel(id);
  game.onExit = () => toHome();
  game.onSettled = (r) => {
    ui.hud.hide();
    ui.screens.results(r, game, {
      isUnlocked: (lid) => save.isUnlocked(lid),
      onRetry: () => startLevel(id),
      onSelect: () => toHome(),
      onNext: (next) => startLevel(next),
    });
  };
  resize();
  game.showStart(() => toHome());
  if (orientationBlocked) game.pause.add('orientation');
}

// —— 尺寸与横屏 ——
let orientationBlocked = false;
function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  if (game) game.resize(w, h);
  if (showcase) {
    showcase.cam.aspect = w / h;
    showcase.cam.updateProjectionMatrix();
  }
  const touch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const portrait = touch && h > w;
  orientationBlocked = portrait;
  $('rotate').classList.toggle('hidden', !portrait);
  if (game && game.status !== 'done') {
    if (portrait) {
      game.forceCameraHome();
      input.interruptWork();
      game.stopBuilding();
      game.pause.add('orientation');
    } else game.pause.remove('orientation');
  }
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));
document.addEventListener('visibilitychange', () => {
  if (game) game.onBackground(document.hidden);
});

// —— 主循环 ——
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  if (game) {
    game.update(dt);
    game.render();
  } else if (showcase) {
    const s = showcase;
    s.t += dt;
    const target = new THREE.Vector3(1.6, 0.3, 0.2);
    const yaw = 0.62 + Math.sin(s.t * 0.1) * 0.35;
    const pitch = 0.88;
    const dist = 25;
    // 开始页背景缓慢经历一天的光影
    const phase = (s.t * 0.05) % 4;
    const order = ['dawn', 'day', 'dusk', 'night'];
    const i = Math.floor(phase);
    s.world.setDaylight(order[i], phase - i, order[(i + 1) % 4]);
    s.cam.position.set(target.x + Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist, target.z + Math.cos(yaw) * Math.cos(pitch) * dist);
    s.cam.lookAt(target);
    s.world.update(dt, dt, s.cam, s.dummy);
    renderer.render(s.world.scene, s.cam);
  }
}

resize();
toHome();
requestAnimationFrame(frame);

// 调试入口（自动化测试用）
window.__hz = {
  get game() {
    return game;
  },
  startLevel,
  save,
  toHome,
};
