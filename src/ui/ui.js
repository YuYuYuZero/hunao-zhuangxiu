// DOM 界面：HUD、选料面板、图纸、暂停菜单与各屏幕
import { MATERIAL_STYLES, MATERIAL_TYPES } from '../logic/materials.js';
import { LEVELS, nextLevelId, zoneBlockCount } from '../logic/levels.js';
import { SCORE } from '../logic/state.js';
import { materialIconURL, patternSwatchURL } from '../render/textures.js';
import { drawBlueprintMap } from './blueprintMap.js';
import { sfx } from '../game/audio.js';

const $ = (id) => document.getElementById(id);

const DECOR_NAMES = {
  frames: '照片墙', plant: '绿植', pillow: '枕头', wallshelf: '墙上书架', desklamp: '台灯', chair: '椅子',
  books: '书本', tv: '电视', cushions: '抱枕', floorlamp: '落地灯', rug: '地毯', toys: '玩具',
};

function fmtTime(sec) {
  if (sec === null || sec === undefined) return '—';
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function starStr(n, max = 3) {
  let s = '';
  for (let i = 0; i < max; i++) s += `<span class="${i < n ? 'on' : 'off'}">★</span>`;
  return s;
}

function matChip(styleId, size = 28) {
  const s = MATERIAL_STYLES[styleId];
  return `<span class="matchip"><img src="${materialIconURL(styleId, 64)}" style="width:${size}px;height:${size}px"/><b>${s.name}</b><img class="sw" src="${patternSwatchURL(styleId)}"/></span>`;
}

function verbOf(zone) {
  return MATERIAL_TYPES[MATERIAL_STYLES[zone.material].type].verb;
}

// ———————————————————— HUD ————————————————————
export class Hud {
  constructor() {
    this.el = $('hud');
    this.goalsBody = $('goalsBody');
    this.timer = $('timer');
    this.actBtn = $('actBtn');
    this.actLabel = $('actLabel');
    this.guideEl = $('guide');
    this.toasts = $('toasts');
    this.bannerEl = $('banner');
    this.viewBadge = $('viewBadge');
    this._goalsHtml = '';
    this._act = '';
    this._recent = new Map();
    $('goalsToggle').addEventListener('click', () => {
      $('goals').classList.toggle('collapsed');
      $('goalsToggle').textContent = $('goals').classList.contains('collapsed') ? '展开' : '收起';
    });
  }

  show(game) {
    this.el.classList.remove('hidden');
    this.bannerEl.classList.add('hidden');
    this.toasts.innerHTML = '';
    this._goalsHtml = '';
    this.guide(null);
    $('btnBlueprint').onclick = (e) => {
      e.stopPropagation();
      game.openBlueprint();
    };
    $('btnPause').onclick = (e) => {
      e.stopPropagation();
      game.openMenu();
    };
  }

  hide() {
    this.el.classList.add('hidden');
  }

  setTimer(text, warn) {
    if (this.timer.textContent !== text) this.timer.textContent = text;
    this.timer.classList.toggle('warn', !!warn);
  }

  setPaused(p) {
    this.el.classList.toggle('paused', p);
  }

  setViewing(v) {
    this.viewBadge.classList.toggle('hidden', !v);
  }

  setGoals(state, force) {
    const rem = state.remainingTasks();
    const last = rem.length <= 2 && !state.level.tutorial;
    let html = '';
    for (const z of state.zones) {
      const st = state.zoneStatus(z.id);
      const trash = state.trashOf(z.id);
      const loaded = trash.filter((t) => t.state === 'loaded').length;
      const furn = state.furnitureOf(z.id);
      const s = MATERIAL_STYLES[z.material];
      const isRem = (kind, id) => last && rem.some((r) => r.kind === kind && (r.id === id || r.zone === z.id && kind !== 'trash' && kind !== 'furniture'));
      html += `<div class="zc ${z.complete ? 'done' : ''}">
        <div class="zc-h"><b>${z.id}</b>${z.name}<span class="zst ${st.key}">${st.text}</span></div>
        <div class="zc-r ${loaded === trash.length ? 'ok' : ''} ${last && loaded < trash.length ? 'last' : ''}">🗑 清运 ${loaded}/${trash.length}</div>
        <div class="zc-r ${z.boundMaterialId ? 'ok' : ''} ${isRem('deliver', z.id) ? 'last' : ''}"><img src="${materialIconURL(z.material, 48)}"/>${s.name} ${z.boundMaterialId ? '✓' : '未送'}</div>
        <div class="zc-r ${z.constructionDone ? 'ok' : ''} ${isRem('build', z.id) ? 'last' : ''}">🛠 ${verbOf(z)} ${Math.floor(z.progress * 100)}%</div>
        ${furn.map((f) => `<div class="zc-r ${f.state === 'placed' ? 'ok' : ''} ${last && f.state !== 'placed' ? 'last' : ''}">🛋 ${f.name} ${f.state === 'placed' ? '✓' : '未归位'}</div>`).join('')}
        <div class="zc-mini">
          <span class="${loaded === trash.length ? 'ok' : ''}">🗑${loaded}/${trash.length}</span>
          <span class="${z.boundMaterialId ? 'ok' : ''}"><img src="${materialIconURL(z.material, 48)}"/>${z.boundMaterialId ? '✓' : '✗'}</span>
          <span class="${z.constructionDone ? 'ok' : ''}">🛠${Math.floor(z.progress * 100)}%</span>
          ${furn.map((f) => `<span class="${f.state === 'placed' ? 'ok' : ''}">🛋${f.state === 'placed' ? '✓' : '✗'}</span>`).join('')}
        </div>
      </div>`;
    }
    if (force || html !== this._goalsHtml) {
      this._goalsHtml = html;
      this.goalsBody.innerHTML = html;
    }
  }

  setAction(label, mode) {
    const key = label + '|' + mode;
    if (key === this._act) return;
    this._act = key;
    this.actLabel.innerHTML = label ? label.replace(/\n/g, '<br>') : '·';
    this.actBtn.className = 'mode-' + mode;
  }

  toast(text, type = 'info', ms = 1800) {
    const now = performance.now();
    if (this._recent.get(text) > now - 700) return;
    this._recent.set(text, now);
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.textContent = text;
    this.toasts.appendChild(el);
    while (this.toasts.children.length > 3) this.toasts.firstChild.remove();
    setTimeout(() => el.classList.add('out'), ms);
    setTimeout(() => el.remove(), ms + 400);
  }

  guide(text) {
    if (!text) {
      this.guideEl.classList.add('hidden');
      this._guide = null;
      return;
    }
    if (text === this._guide) return;
    this._guide = text;
    this.guideEl.textContent = text;
    this.guideEl.classList.remove('hidden');
    this.guideEl.classList.remove('pop');
    void this.guideEl.offsetWidth;
    this.guideEl.classList.add('pop');
  }

  banner(text, type) {
    this.bannerEl.textContent = text;
    this.bannerEl.className = 'banner ' + type;
  }
}

// ———————————————————— 选料面板（不暂停计时） ————————————————————
const REASON_TEXT = {
  sentAll: '已送齐',
  enough: '已领够，先送去',
  cap: '在场材料已达上限',
  closed: '已全部送齐',
};

export class MaterialPanel {
  constructor() {
    this.el = $('matPanel');
    this.handlers = null;
  }
  open(handlers) {
    this.handlers = handlers;
    this.el.classList.remove('hidden');
    this.el.onpointerdown = (e) => e.stopPropagation();
  }
  close() {
    this.el.classList.add('hidden');
    this.handlers = null;
  }
  render({ mode, options, heldStyle, state }) {
    const exchange = mode === 'exchange';
    const field = state.inField(exchange && heldStyle ? state.materials.find((m) => m.state === 'held')?.id : null).length;
    const groups = {};
    for (const o of options) {
      const t = MATERIAL_STYLES[o.styleId].type;
      (groups[t] = groups[t] || []).push(o);
    }
    let html = `<div class="mp-head">
      <div><div class="mp-title">${exchange ? '材料架 · 退回或免费更换' : '材料架 · 按图纸选一份'}</div>
      <div class="mp-sub">⏱ 选料时计时继续 · 每份够一个施工区 · 在场未交付 ${field}/${state.inFieldCap}</div></div>
      <button class="mp-x" data-act="cancel">✕</button></div>`;
    for (const [type, opts] of Object.entries(groups)) {
      html += `<div class="mp-group"><div class="mp-gt">${MATERIAL_TYPES[type].name}</div><div class="mp-cards">`;
      for (const o of opts) {
        const s = MATERIAL_STYLES[o.styleId];
        const same = exchange && heldStyle === o.styleId;
        const disabled = !o.available || same;
        const act = same ? '手上就是这份' : !o.available ? REASON_TEXT[o.reason] : exchange ? '换成这份' : '拿这份';
        html += `<button class="mcard ${disabled ? 'dis' : ''}" data-style="${o.styleId}" ${disabled ? 'disabled' : ''}>
          <img class="mi" src="${materialIconURL(o.styleId, 96)}"/>
          <div class="mn">${s.name}</div>
          <div class="mt">${MATERIAL_TYPES[s.type].name} · 1${MATERIAL_TYPES[s.type].unit}</div>
          <img class="ms" src="${patternSwatchURL(o.styleId)}"/>
          <div class="md">${s.desc}</div>
          <div class="ma">${act}</div>
        </button>`;
      }
      html += '</div></div>';
    }
    html += `<div class="mp-foot">
      <button class="btn ghost" data-act="blueprint">📋 查看图纸核对</button>
      ${exchange ? `<button class="btn warn" data-act="return">退回手上的${MATERIAL_STYLES[heldStyle].name}</button>` : ''}
      <button class="btn ghost" data-act="cancel">取消</button></div>`;
    this.el.innerHTML = html;
    this.el.querySelectorAll('[data-style]').forEach((b) => {
      b.onclick = () => {
        if (b.disabled) return;
        sfx.play('click');
        this.handlers?.onPick(b.dataset.style);
      };
    });
    this.el.querySelectorAll('[data-act]').forEach((b) => {
      b.onclick = () => {
        sfx.play('click');
        const a = b.dataset.act;
        if (a === 'cancel') this.handlers?.onCancel();
        else if (a === 'blueprint') this.handlers?.onBlueprint();
        else if (a === 'return') this.handlers?.onReturn();
      };
    });
  }
}

// ———————————————————— 图纸 ————————————————————
function zoneReqHtml(level, state) {
  return level.zones
    .map((zc) => {
      const z = state.zone(zc.id);
      const st = state.zoneStatus(zc.id);
      const trash = state.trashOf(zc.id);
      const loaded = trash.filter((t) => t.state === 'loaded').length;
      const furn = state.furnitureOf(zc.id);
      const s = MATERIAL_STYLES[zc.material];
      const decor = (zc.decor || []).map((d) => DECOR_NAMES[d.kind]).filter(Boolean);
      return `<div class="req ${z.complete ? 'done' : ''}">
        <div class="req-h"><b>${zc.id}</b>${zc.name}<span class="zst ${st.key}">${st.text}</span></div>
        <div class="req-r"><i>①清运</i>${trash.map((t) => `<span class="${t.state === 'loaded' ? 'ok' : ''}">${t.name}</span>`).join('、')} <em>${loaded}/${trash.length} 已装车</em></div>
        <div class="req-r"><i>②材料</i>${matChip(zc.material)}<em>${s.desc}</em></div>
        <div class="req-r"><i>③施工</i>${verbOf(zc)}（${zoneBlockCount(zc)}块）<em>${Math.floor(z.progress * 100)}%</em></div>
        <div class="req-r"><i>④归位</i>${furn.map((f) => `<span class="${f.state === 'placed' ? 'ok' : ''}">${f.name}</span>`).join('、')}</div>
        ${decor.length ? `<div class="req-r dim"><i>完工后</i>${decor.join('、')}出现</div>` : ''}
      </div>`;
    })
    .join('');
}

function blueprintBody(game) {
  const L = game.level;
  return `
    <div class="bp-commission">“${L.commission}”</div>
    <div class="bp-grid">
      <div class="bp-images col">
        <figure><img src="${game.beforeImage}"/><figcaption>当前旧屋</figcaption></figure>
        <figure><img src="${game.finalImage}"/><figcaption>最终效果</figcaption></figure>
      </div>
      <div class="bp-map"><canvas class="bpcanvas"></canvas>
        <div class="bp-legend"><span><i class="lg x"></i>要清运的旧物</span><span><i class="lg zone"></i>施工区（纹样=所需材料）</span><span><i class="lg tray"></i>材料位（托盘）</span><span><i class="lg dash"></i>家具最终位置</span></div>
      </div>
      <div class="bp-reqs">${zoneReqHtml(L, game.state)}
        <div class="bp-tip">两个区域可以各自推进，先做哪一角都行。开工需同时满足：对应旧物已装车 + 正确材料已送到托盘。</div>
      </div>
    </div>`;
}

export class BlueprintView {
  constructor() {
    this.el = $('blueprint');
  }
  open(game, onClose) {
    game.state._playerPos = { x: game.player.x, z: game.player.z };
    this.el.innerHTML = `<div class="sheet bp">
      <div class="sheet-head"><h2>📋 委托图纸 · ${game.level.name}</h2><span class="paused-tag">⏸ 计时已暂停</span><button class="btn primary" data-close>回到工作</button></div>
      ${blueprintBody(game)}
    </div>`;
    this.el.classList.remove('hidden');
    this.el.onpointerdown = (e) => e.stopPropagation();
    requestAnimationFrame(() => drawBlueprintMap(this.el.querySelector('.bpcanvas'), game.level, game.state));
    const close = () => {
      sfx.play('click');
      this.el.classList.add('hidden');
      this.el.innerHTML = '';
      window.removeEventListener('keydown', onKey, true);
      onClose && onClose();
    };
    const onKey = (e) => {
      if (e.code === 'Escape' || e.code === 'Tab' || e.code === 'KeyM') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    };
    window.addEventListener('keydown', onKey, true);
    this.el.querySelector('[data-close]').onclick = close;
  }
  get isOpen() {
    return !this.el.classList.contains('hidden');
  }
}

// ———————————————————— 暂停菜单 ————————————————————
export class Menu {
  constructor() {
    this.el = $('menu');
  }
  open(h) {
    this.el.innerHTML = `<div class="sheet small">
      <h2>⏸ 暂停</h2>
      <button class="btn primary" data-a="resume">继续施工</button>
      <button class="btn" data-a="unstuck">卡住了？免费脱困</button>
      <button class="btn" data-a="restart">重新开始本单</button>
      <button class="btn ghost" data-a="exit">退出到选关</button>
      <div class="kb">键盘：WASD/方向键 移动 · 空格/J 交互（按住施工）· M/Tab 图纸 · Esc 暂停 · 鼠标拖动查看</div>
    </div>`;
    this.el.classList.remove('hidden');
    this.el.onpointerdown = (e) => e.stopPropagation();
    const close = () => {
      this.el.classList.add('hidden');
      this.el.innerHTML = '';
      window.removeEventListener('keydown', onKey, true);
    };
    const onKey = (e) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
        h.onResume();
      }
    };
    window.addEventListener('keydown', onKey, true);
    this.el.querySelectorAll('[data-a]').forEach((b) => {
      b.onclick = () => {
        sfx.play('click');
        const a = b.dataset.a;
        close();
        if (a === 'resume') h.onResume();
        else if (a === 'unstuck') h.onUnstuck();
        else if (a === 'restart') h.onRestart();
        else if (a === 'exit') h.onExit();
      };
    });
  }
}

// ———————————————————— 屏幕 ————————————————————
export class Screens {
  constructor() {
    this.el = $('screen');
  }
  hide() {
    this.el.classList.add('hidden');
    this.el.innerHTML = '';
  }
  _show(html, cls = '') {
    this.el.className = 'overlay ' + cls;
    this.el.innerHTML = html;
    this.el.onpointerdown = (e) => e.stopPropagation();
  }

  title(onStart, save) {
    this._show(`<div class="title-wrap">
      <div class="logo">胡闹<span>装修</span></div>
      <div class="slogan">清旧物 · 选材料 · 刷墙铺地 · 家具归位<br/>在限时内把杂乱旧屋变成新家</div>
      <button class="btn primary big" data-start>开始接单</button>
      <div class="title-foot">横屏 · 单人 · 3D 原型 v0.3<button class="link" data-mute>${save.data.muted ? '🔇 已静音' : '🔊 音效开'}</button></div>
    </div>`, 'title');
    this.el.querySelector('[data-start]').onclick = () => {
      sfx.unlock();
      sfx.play('click');
      onStart();
    };
    this.el.querySelector('[data-mute]').onclick = (e) => {
      const m = !save.data.muted;
      save.setMuted(m);
      sfx.setMuted(m);
      e.target.textContent = m ? '🔇 已静音' : '🔊 音效开';
    };
  }

  levelSelect(save, onPick, onBack) {
    const cards = LEVELS.map((L) => {
      const rec = save.level(L.id);
      const unlocked = save.isUnlocked(L.id);
      const kinds = L.zones.map((z) => `${z.id} ${z.name}`).join(' · ');
      return `<button class="lcard ${unlocked ? '' : 'locked'}" data-id="${L.id}" ${unlocked ? '' : 'disabled'}>
        <div class="lc-tag">${L.tag}</div>
        <div class="lc-name">${L.name}</div>
        <div class="lc-kinds">${kinds}</div>
        <div class="lc-stars">${starStr(rec?.bestStars || 0)}</div>
        <div class="lc-meta">${L.timeLimit ? `限时 ${fmtTime(L.timeLimit)}` : '不计失败时间'}${rec?.bestScore ? ` · 最高 ${Math.floor(rec.bestScore)}分` : ''}${rec?.bestTime ? ` · 最快 ${fmtTime(rec.bestTime)}` : ''}</div>
        ${unlocked ? '' : `<div class="lc-lock">🔒 ${L.tutorial ? '' : '上一单二星解锁'}</div>`}
      </button>`;
    }).join('');
    this._show(`<div class="ls-wrap">
      <div class="ls-head"><button class="btn ghost" data-back>‹ 返回</button><h2>选择委托</h2><span></span></div>
      <div class="ls-cards">${cards}</div>
    </div>`, 'levels');
    this.el.querySelectorAll('.lcard[data-id]').forEach((b) => {
      b.onclick = () => {
        if (b.disabled) return;
        sfx.play('click');
        onPick(b.dataset.id);
      };
    });
    this.el.querySelector('[data-back]').onclick = () => {
      sfx.play('click');
      onBack();
    };
  }

  briefing(game, onStart, onBack) {
    const L = game.level;
    game.state._playerPos = null;
    this._show(`<div class="sheet bp brief">
      <div class="sheet-head"><button class="btn ghost" data-back>‹ 选关</button><h2>${L.tag} · ${L.name}</h2>
        <span class="limit">${L.timeLimit ? `⏱ 限时 ${fmtTime(L.timeLimit)}` : '教学：不计失败时间'}</span>
        <button class="btn primary big" data-start>开始施工</button></div>
      ${blueprintBody(game)}
      <div class="brief-foot">操作：左侧摇杆移动 · 右侧大按钮交互（按住施工） · 场景空白处拖动可旋转查看，松手回到工作视角 · 图纸可随时打开（计时暂停）</div>
    </div>`, 'brief');
    requestAnimationFrame(() => drawBlueprintMap(this.el.querySelector('.bpcanvas'), L, game.state));
    this.el.querySelector('[data-start]').onclick = () => {
      sfx.unlock();
      sfx.play('click');
      onStart();
    };
    this.el.querySelector('[data-back]').onclick = () => {
      sfx.play('click');
      onBack();
    };
  }

  results(r, game, h) {
    const L = game.level;
    const sc = r.score;
    const bar = (v, max) => `<div class="bar"><i style="width:${(100 * v) / max}%"></i></div>`;
    const next = nextLevelId(L.id);
    const nextOk = next && h.isUnlocked(next);
    const rec = r.rec.record;
    const title = r.complete ? '委托完成，整屋焕新！' : '时间到，按真实进度结算';
    const remaining = r.remaining.length
      ? `<div class="res-rem"><b>剩余任务</b>${r.remaining.map((x) => `<span>${x.text}</span>`).join('')}</div>`
      : '';
    const hint = !r.complete ? `<div class="res-hint">💡 ${r.hint}</div>` : '';
    const unlockMsg = r.rec.unlockedNext ? `<div class="res-unlock">🔓 已解锁下一单：${LEVELS.find((l) => l.id === r.rec.unlockedNext).name}</div>` : '';
    this._show(`<div class="sheet results">
      <div class="res-top">
        <div><h2>${title}</h2><div class="res-stars">${starStr(r.stars)}</div></div>
        <div class="res-total"><div class="num">${Math.floor(sc.total + 1e-9)}</div><div>总分</div></div>
      </div>
      <div class="res-grid">
        <div class="bp-images res-img">
          <figure><img src="${r.before}"/><figcaption>装修前</figcaption></figure>
          <figure><img src="${r.after}"/><figcaption>装修后</figcaption></figure>
        </div>
        <div class="res-scores">
          <div class="sr"><span>清运</span>${bar(sc.clean, SCORE.clean)}<b>${Math.floor(sc.clean + 1e-9)}/${SCORE.clean}</b></div>
          <div class="sr"><span>整理</span>${bar(sc.arrange, SCORE.arrange)}<b>${Math.floor(sc.arrange + 1e-9)}/${SCORE.arrange}</b></div>
          <div class="sr"><span>装修</span>${bar(sc.renovate, SCORE.deliver + SCORE.build)}<b>${Math.floor(sc.renovate + 1e-9)}/${SCORE.deliver + SCORE.build}</b></div>
          <div class="sr sub"><span>· 材料交付</span>${bar(sc.deliver, SCORE.deliver)}<b>${Math.floor(sc.deliver + 1e-9)}/${SCORE.deliver}</b></div>
          <div class="sr sub"><span>· 实际施工</span>${bar(sc.build, SCORE.build)}<b>${Math.floor(sc.build + 1e-9)}/${SCORE.build}</b></div>
          <div class="res-meta">
            <div>本次用时 <b>${fmtTime(r.elapsed)}</b>${r.complete && r.rec.isNewTime ? ' <em>新纪录</em>' : ''}</div>
            <div>历史最好 ${starStr(rec.bestStars)} · 最高 ${Math.floor(rec.bestScore + 1e-9)} 分 · 三星最快 ${fmtTime(rec.bestTime)}</div>
          </div>
          ${remaining}${hint}${unlockMsg}
        </div>
      </div>
      <div class="res-btns">
        <button class="btn" data-a="retry">重玩</button>
        <button class="btn ghost" data-a="select">选关</button>
        ${next ? `<button class="btn primary" data-a="next" ${nextOk ? '' : 'disabled'}>${nextOk ? '下一单 ›' : '二星解锁下一单'}</button>` : ''}
      </div>
    </div>`, 'res');
    this.el.querySelectorAll('[data-a]').forEach((b) => {
      b.onclick = () => {
        if (b.disabled) return;
        sfx.play('click');
        const a = b.dataset.a;
        if (a === 'retry') h.onRetry();
        else if (a === 'select') h.onSelect();
        else if (a === 'next') h.onNext(next);
      };
    });
  }
}

export class UI {
  constructor() {
    this.hud = new Hud();
    this.materialPanel = new MaterialPanel();
    this.blueprint = new BlueprintView();
    this.menu = new Menu();
    this.screens = new Screens();
  }
}
