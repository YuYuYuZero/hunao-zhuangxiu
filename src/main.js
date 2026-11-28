import * as THREE from 'three';
import { UI } from './ui/ui.js';
import { LabelLayer } from './ui/labels.js';
import { Input } from './game/input.js';
import { Game } from './game/game.js';
import { Save } from './game/save.js';
import { levelById } from './logic/levels.js';
import { LevelState } from './logic/state.js';
import { World } from './render/world.js';
import { sfx } from './game/audio.js';

const $ = (id) => document.getElementById(id);

const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const ui = new UI();
const labels = new LabelLayer($('labels'));
const save = new Save();
sfx.setMuted(!!save.data.muted);
if (new URLSearchParams(location.search).has('unlockall')) save.unlockAll();

const input = new Input({
  canvas,
  joyZone: $('joyZone'),
  joyBase: $('joyBase'),
  joyKnob: $('joyKnob'),
  actBtn: $('actBtn'),
});

let game = null;
let showcase = null;

input.setHandlers({
  canWork: () => (game ? game.canWork() : false),
  canView: () => (game ? game.canView() : false),
  onActDown: () => game && game.onActDown(),
  onActUp: () => game && game.onActUp(),
  onViewStart: () => (game ? game.onViewStart() : false),
  onViewDrag: (dx, dy) => game && game.onViewDrag(dx, dy),
  onViewEnd: () => game && game.onViewEnd(),
  onKey: (code) => {
    if (!game || game.status !== 'playing') return false;
    if (code === 'KeyM' || code === 'Tab') {
      if (game.panel) return true;
      game.openBlueprint();
      return true;
    }
    if (code === 'Escape' || code === 'KeyP') {
      if (game.panel) {
        game.closePanel();
        return true;
      }
      game.openMenu();
      return true;
    }
    return false;
  },
});

// —— 标题背景：老客厅缓慢环绕 ——
function makeShowcase() {
  const level = levelById('level3');
  const state = new LevelState(level);
  const world = new World(level, state, null);
  const cam = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.5, 200);
  const dummy = { x: level.spawn.x, z: level.spawn.z, facing: -Math.PI / 2, moving: false, walkPhase: 0 };
  world.player.position.set(dummy.x, 0, dummy.z);
  return { world, cam, t: 0, dummy };
}

function disposeShowcase() {
  if (showcase) {
    showcase.world.dispose();
    showcase = null;
  }
}

function disposeGame() {
  if (game) {
    game.dispose();
    game = null;
  }
  ui.hud.hide();
  ui.materialPanel.close();
  $('blueprint').classList.add('hidden');
  $('menu').classList.add('hidden');
}

function toTitle() {
  disposeGame();
  if (!showcase) showcase = makeShowcase();
  ui.screens.title(() => toLevels(), save);
}

function toLevels() {
  disposeGame();
  if (!showcase) showcase = makeShowcase();
  ui.screens.levelSelect(save, (id) => startLevel(id), () => toTitle());
}

function startLevel(id) {
  disposeGame();
  disposeShowcase();
  const level = levelById(id);
  game = new Game({ renderer, level, ui, labels, save });
  game.input = input;
  game.onRestart = () => startLevel(id);
  game.onExit = () => toLevels();
  game.onSettled = (r) => {
    ui.hud.hide();
    ui.screens.results(r, game, {
      isUnlocked: (lid) => save.isUnlocked(lid),
      onRetry: () => startLevel(id),
      onSelect: () => toLevels(),
      onNext: (next) => startLevel(next),
    });
  };
  resize();
  game.prepareImages();
  labels.hideAll(true);
  ui.screens.briefing(
    game,
    () => {
      ui.screens.hide();
      labels.hideAll(false);
      game.begin();
      if (orientationBlocked) game.pause.add('orientation');
    },
    () => toLevels()
  );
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
  if (game && game.status === 'playing') {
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
    const target = new THREE.Vector3(-1, 0.5, 0);
    const yaw = 0.35 + Math.sin(s.t * 0.12) * 0.5;
    const pitch = 0.82;
    const dist = 21;
    s.cam.position.set(target.x + Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist, target.z + Math.cos(yaw) * Math.cos(pitch) * dist);
    s.cam.lookAt(target);
    s.world.update(dt, dt, s.cam, s.dummy);
    renderer.render(s.world.scene, s.cam);
  }
}

resize();
toTitle();
requestAnimationFrame(frame);

// 调试入口
window.__hz = {
  get game() {
    return game;
  },
  startLevel,
  save,
  toLevels,
};
