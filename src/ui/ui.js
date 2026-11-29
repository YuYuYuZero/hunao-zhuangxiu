// DOM 界面：顶部状态、操作区、查看卡、选料面板、图纸、暂停与结果。默认安静，交互时才表达。
import { MATERIAL_STYLES } from '../logic/materials.js';
import { LEVELS, nextLevelId } from '../logic/levels.js';
import { PAINT, TILE } from '../logic/constants.js';
import { icon } from './icons.js';
import { drawCornerCard, drawSwatch } from './blueprintCards.js';
import { sfx } from '../game/audio.js';

const $ = (id) => document.getElementById(id);

export function fmtTime(sec) {
  if (sec === null || sec === undefined) return '—';
  const s = Math.max(0, Math.ceil(sec - 1e-6));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// ———————————————————— HUD ————————————————————
export class Hud {
  constructor() {
    this.el = $('hud');
    this.timer = $('timer');
    this.timerPill = $('timerPill');
    this.progFill = $('progFill');
    this.progPct = $('progPct');
    this.actBtn = $('actBtn');
    this.actIcon = $('actIcon');
    this.actLabel = $('actLabel');
    this.altBtn = $('altBtn');
    this.gauge = $('rollerGauge');
    this.toastEl = $('toast');
    this.hintEl = $('hint');
    this.inspectEl = $('inspect');
    this.workEl = $('workChip');
    this.bannerEl = $('banner');
    this.viewBadge = $('viewBadge');
    $('btnBlueprint').innerHTML = icon('blueprint');
    $('btnPause').innerHTML = icon('pause');
    $('timerIcon').innerHTML = icon('clock');
    $('progIcon').innerHTML = icon('house');
    this.viewBadge.innerHTML = `${icon('eye')}<span>松手回到工作视角</span>`;
    this._act = '';
    this._alt = '';
    this._gauge = '';
    this._toastAt = new Map();
  }

  show(game) {
    this.el.classList.remove('hidden');
    this.bannerEl.className = 'hidden';
    this.hideInspect();
    this.hideWork();
    this.hint(null);
    this.toastEl.className = 'hidden';
    this.setAlt(null);
    $('btnBlueprint').onclick = (e) => {
      e.stopPropagation();
      game.openBlueprint();
    };
    $('btnPause').onclick = (e) => {
      e.stopPropagation();
      game.openMenu();
    };
    this.altBtn.onpointerdown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      game.onAlt();
    };
  }

  hide() {
    this.el.classList.add('hidden');
  }

  setTimer(text, warn) {
    if (this.timer.textContent !== text) this.timer.textContent = text;
    this.timerPill.classList.toggle('warn', !!warn);
  }

  setProgress(ratio) {
    const pct = Math.floor(ratio * 100 + 1e-6);
    this.progFill.style.width = pct + '%';
    const t = pct + '%';
    if (this.progPct.textContent !== t) this.progPct.textContent = t;
  }

  // 时段图标（清晨/白天/黄昏/夜晚），放在倒计时左侧
  setPhase(name) {
    if (name === this._phase) return;
    this._phase = name;
    const ic = { dawn: 'sunrise', day: 'sun', dusk: 'sunset', night: 'moon' }[name] || 'clock';
    document.getElementById('timerIcon').innerHTML = icon(ic);
    this.timerPill.dataset.phase = name;
  }

  setPaused(p) {
    this.el.classList.toggle('paused', p);
  }

  setViewing(v) {
    this.viewBadge.classList.toggle('hidden', !v);
  }

  setAction({ icon: ic = '', label = '', mode = 'idle' }) {
    const key = ic + label + mode;
    if (key === this._act) return;
    this._act = key;
    this.actIcon.innerHTML = ic ? icon(ic) : '';
    this.actLabel.textContent = label;
    this.actBtn.className = 'mode-' + mode;
  }

  setAlt(a) {
    const key = a ? a.icon + a.label : '';
    if (key === this._alt) return;
    this._alt = key;
    if (!a) {
      this.altBtn.classList.add('hidden');
      return;
    }
    this.altBtn.innerHTML = `${icon(a.icon)}<span>${a.label}</span>`;
    this.altBtn.classList.remove('hidden');
  }

  // 滚筒余量：颜色 + 份数格
  setRoller(roller, show) {
    const key = show ? `${roller.color}|${roller.units}` : '';
    if (key === this._gauge) return;
    this._gauge = key;
    if (!show) {
      this.gauge.classList.add('hidden');
      return;
    }
    const c = roller.color ? MATERIAL_STYLES[roller.color].color : '#ddd';
    let pips = '';
    for (let i = 0; i < PAINT.rollerCap; i++) pips += `<i class="${i < roller.units ? 'on' : ''}" style="${i < roller.units ? `background:${c}` : ''}"></i>`;
    this.gauge.innerHTML = `${icon('roller')}<span class="pips">${pips}</span>`;
    this.gauge.classList.remove('hidden');
    this.gauge.classList.toggle('empty', roller.units === 0);
  }

  flashGauge() {
    this.gauge.classList.remove('flash');
    void this.gauge.offsetWidth;
    this.gauge.classList.add('flash');
  }

  // 单条短提示：去重、限频
  toast(text, type = 'info', ms = 1500) {
    const now = performance.now();
    if ((this._toastAt.get(text) || -1e9) > now - 2500) return;
    this._toastAt.set(text, now);
    this.toastEl.textContent = text;
    this.toastEl.className = 'show ' + type;
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => (this.toastEl.className = 'hidden'), ms);
  }

  hint(text) {
    if (!text) {
      this.hintEl.classList.add('hidden');
      this._hint = null;
      return;
    }
    if (text === this._hint) return;
    this._hint = text;
    this.hintEl.textContent = text;
    this.hintEl.classList.remove('hidden');
  }

  banner(text, type) {
    this.bannerEl.textContent = text;
    this.bannerEl.className = 'banner ' + type;
  }

  // 浮动小卡：优先放在锚点上方，避开人物、按钮和屏幕边缘
  _place(el, x, y, avoid) {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const r = el.getBoundingClientRect();
    const w = r.width;
    const h = r.height;
    const cands = [
      [x - w / 2, y - h - 16],
      [x - w / 2, y + 26],
      [x + 26, y - h / 2],
      [x - w - 26, y - h / 2],
    ];
    const overlaps = (cx, cy) => avoid.some((a) => cx < a.x1 && cx + w > a.x0 && cy < a.y1 && cy + h > a.y0);
    let best = null;
    for (const c of cands) {
      c[0] = Math.max(8, Math.min(W - w - 8, c[0]));
      c[1] = Math.max(8, Math.min(H - h - 8, c[1]));
      if (!overlaps(c[0], c[1])) {
        best = c;
        break;
      }
    }
    best = best || cands[0];
    el.style.transform = `translate(${best[0].toFixed(0)}px,${best[1].toFixed(0)}px)`;
  }

  inspect(html, x, y, avoid) {
    if (this.inspectEl.innerHTML !== html) this.inspectEl.innerHTML = html;
    this.inspectEl.classList.remove('hidden');
    this._place(this.inspectEl, x, y, avoid);
  }
  hideInspect() {
    this.inspectEl.classList.add('hidden');
  }
  work(html, x, y, avoid) {
    if (this.workEl.innerHTML !== html) this.workEl.innerHTML = html;
    this.workEl.classList.remove('hidden');
    this._place(this.workEl, x, y, avoid);
  }
  hideWork() {
    this.workEl.classList.add('hidden');
  }

  avoidRects() {
    const rects = [];
    for (const id of ['joyBase', 'actArea', 'topbar', 'topRight']) {
      const r = $(id).getBoundingClientRect();
      if (r.width) rects.push({ x0: r.left - 6, x1: r.right + 6, y0: r.top - 6, y1: r.bottom + 6 });
    }
    return rects;
  }
}

// ———————————————————— 选料面板（不暂停计时） ————————————————————
export class MaterialPanel {
  constructor() {
    this.el = $('matPanel');
    this.handlers = null;
  }
  get isOpen() {
    return !this.el.classList.contains('hidden');
  }
  open(handlers) {
    this.handlers = handlers;
    this.el.classList.remove('hidden');
    this.el.onpointerdown = (e) => e.stopPropagation();
  }
  close() {
    this.el.classList.add('hidden');
    this.el.innerHTML = '';
    this.handlers = null;
  }
  render({ options, full }) {
    const cards = options
      .map((o) => {
        const s = MATERIAL_STYLES[o.styleId];
        return `<button class="mcard ${o.available ? '' : 'dis'}" data-style="${o.styleId}" ${o.available ? '' : 'disabled'}>
          <canvas class="msw" data-sw="${o.styleId}"></canvas>
          <span class="mrow">${icon(s.type === 'paint' ? 'bucket' : 'tilebox')}<b>${s.name}</b></span>
          <span class="mcap">${icon(s.type === 'paint' ? 'roller' : 'trowel')}×${s.type === 'paint' ? PAINT.bucketUnits : TILE.boxUnits}</span>
        </button>`;
      })
      .join('');
    this.el.innerHTML = `<div class="mp-head"><span class="sh-title">${icon('rack')}选料</span>
        ${full ? '<span class="mp-full">场上材料已满，先用完或退回</span>' : '<span class="mp-sub">计时中</span>'}
        <button class="rbtn small" data-act="blueprint" aria-label="图纸">${icon('blueprint')}</button>
        <button class="rbtn small" data-act="cancel" aria-label="关闭">${icon('close')}</button></div>
      <div class="mp-cards">${cards}</div>`;
    this.el.querySelectorAll('canvas[data-sw]').forEach((c) => drawSwatch(c, c.dataset.sw));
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
        if (b.dataset.act === 'cancel') this.handlers?.onCancel();
        else this.handlers?.onBlueprint();
      };
    });
  }
}

// ———————————————————— 图纸：按房间分组的目标示意卡 ————————————————————
function roomGroupHtml(state, room) {
  const st = state.roomStatus(room.id);
  const cards = [];
  for (const w of st.walls) {
    const done = w.done === w.total;
    cards.push(`<div class="bp-card ${done ? 'done' : ''}">
      <canvas data-card="wall" data-style="${w.style}"></canvas>
      <div class="bp-cf">${icon('roller')}<span>${done ? icon('check', 'ok') : `${w.done}/${w.total}`}</span></div>
    </div>`);
  }
  for (const f of st.floors) {
    const done = f.done === f.total;
    cards.push(`<div class="bp-card ${done ? 'done' : ''}">
      <canvas data-card="floor" data-style="${f.style}"></canvas>
      <div class="bp-cf">${icon('trowel')}<span>${done ? icon('check', 'ok') : `${f.done}/${f.total}`}</span></div>
    </div>`);
  }
  const foot = [];
  if (st.trash.total) foot.push(`<span class="${st.trash.done === st.trash.total ? 'ok' : ''}">${icon('trash')}${st.trash.done}/${st.trash.total}</span>`);
  if (st.delivery !== null) foot.push(`<span class="${st.delivery ? 'ok' : ''}">${icon('tilebox')}${st.delivery ? icon('check') : icon('cross', 'no')}</span>`);
  if (st.furniture.total) foot.push(`<span class="${st.furniture.done === st.furniture.total ? 'ok' : ''}">${icon('sofa')}${st.furniture.done}/${st.furniture.total}</span>`);
  return `<div class="bp-room ${st.complete ? 'done' : ''}">
    <div class="bp-rh"><span>${room.name}</span>${st.complete ? icon('check', 'ok') : ''}</div>
    <div class="bp-cards">${cards.join('')}</div>
    <div class="bp-rf">${foot.join('')}</div>
  </div>`;
}

export class BlueprintView {
  constructor() {
    this.el = $('blueprint');
  }
  get isOpen() {
    return !this.el.classList.contains('hidden');
  }
  // mode: 'start'（开局，主按钮「开始」）| 'view'
  open(game, { mode = 'view', onClose, onBack }) {
    const state = game.state;
    const groups = state.rooms.map((r) => roomGroupHtml(state, r)).join('');
    const L = game.level;
    const start = mode === 'start';
    this.el.innerHTML = `<div class="sheet bp">
      <div class="sheet-head">
        <span class="sh-title">${icon('blueprint')}${start ? `${L.tag} · ${L.name}` : '图纸'}</span>
        ${start ? `<span class="sh-sub">${L.timeLimit ? `${icon('clock')}${fmtTime(L.timeLimit)}` : '不限时'}</span>` : '<span class="sh-sub">计时暂停</span>'}
        ${start ? '' : `<button class="rbtn small" data-close aria-label="关闭">${icon('close')}</button>`}
      </div>
      ${start ? `<div class="bp-quote">${L.commission}</div>` : ''}
      <div class="bp-rooms">${groups}</div>
      ${start ? `<div class="sheet-foot"><button class="btn ghost" data-back>${icon('home')}<span>选关</span></button><button class="btn primary big" data-close>${icon('play')}<span>开始</span></button></div>` : ''}
    </div>`;
    this.el.classList.remove('hidden');
    this.el.onpointerdown = (e) => e.stopPropagation();
    requestAnimationFrame(() => this.el.querySelectorAll('canvas[data-card]').forEach((c) => drawCornerCard(c, { mode: c.dataset.card, style: c.dataset.style })));
    const finish = () => {
      this.el.classList.add('hidden');
      this.el.innerHTML = '';
      window.removeEventListener('keydown', onKey, true);
    };
    const close = () => {
      sfx.play('click');
      finish();
      onClose && onClose();
    };
    const onKey = (e) => {
      const closeKeys = start ? ['Enter', 'Space'] : ['Escape', 'Tab', 'KeyM'];
      if (closeKeys.includes(e.code)) {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    };
    window.addEventListener('keydown', onKey, true);
    this._finish = finish;
    this.el.querySelectorAll('[data-close]').forEach((b) => (b.onclick = close));
    const back = this.el.querySelector('[data-back]');
    if (back)
      back.onclick = () => {
        sfx.play('click');
        finish();
        onBack && onBack();
      };
  }
  close() {
    if (this._finish) this._finish();
  }
}

// ———————————————————— 暂停菜单 ————————————————————
export class Menu {
  constructor() {
    this.el = $('menu');
    this._finish = null;
  }
  open(h, muted) {
    const finish = () => {
      this.el.classList.add('hidden');
      this.el.innerHTML = '';
      window.removeEventListener('keydown', onKey, true);
      this._finish = null;
    };
    const render = () => {
      this.el.innerHTML = `<div class="sheet small menu">
        <div class="sh-title center">${icon('pause')}暂停</div>
        <button class="btn primary big" data-a="resume">${icon('play')}<span>继续</span></button>
        <div class="menu-row">
          <button class="btn" data-a="blueprint">${icon('blueprint')}<span>图纸</span></button>
          <button class="btn" data-a="restart">${icon('retry')}<span>重来</span></button>
        </div>
        <div class="menu-row minor">
          <button class="btn ghost" data-a="unstuck">${icon('unstuck')}<span>脱困</span></button>
          <button class="btn ghost" data-a="sound">${icon(muted ? 'mute' : 'sound')}<span>${muted ? '已静音' : '音效'}</span></button>
          <button class="btn ghost" data-a="exit">${icon('home')}<span>选关</span></button>
        </div>
      </div>`;
      this.el.querySelectorAll('[data-a]').forEach((b) => {
        b.onclick = () => {
          sfx.play('click');
          const a = b.dataset.a;
          if (a === 'sound') {
            muted = !muted;
            h.onSound(muted);
            render();
            return;
          }
          if (a === 'blueprint') {
            // 从暂停进入图纸，返回后仍在暂停菜单
            this.el.classList.add('hidden');
            h.onBlueprint(() => this.el.classList.remove('hidden'));
            return;
          }
          finish();
          if (a === 'resume') h.onResume();
          else if (a === 'unstuck') h.onUnstuck();
          else if (a === 'restart') h.onRestart();
          else if (a === 'exit') h.onExit();
        };
      });
    };
    const onKey = (e) => {
      if (e.code === 'Escape' && !this.el.classList.contains('hidden')) {
        e.preventDefault();
        e.stopPropagation();
        finish();
        h.onResume();
      }
    };
    render();
    this.el.classList.remove('hidden');
    this.el.onpointerdown = (e) => e.stopPropagation();
    window.addEventListener('keydown', onKey, true);
    this._finish = finish;
  }
  close() {
    if (this._finish) this._finish();
  }
}

// ———————————————————— 开始页与结果 ————————————————————
export class Screens {
  constructor() {
    this.el = $('screen');
  }
  hide() {
    this.el.className = 'overlay hidden';
    this.el.innerHTML = '';
  }
  _show(html, cls) {
    this.el.className = 'overlay ' + cls;
    this.el.innerHTML = html;
    this.el.onpointerdown = (e) => e.stopPropagation();
  }

  home(save, onPick, onMute) {
    const cards = LEVELS.map((L) => {
      const rec = save.level(L.id);
      const unlocked = save.isUnlocked(L.id);
      const meta = !unlocked
        ? icon('lock')
        : rec?.cleared
          ? `${icon('check', 'ok')}<span>${rec.bestTime ? fmtTime(rec.bestTime) : ''}</span>`
          : L.timeLimit
            ? `${icon('clock')}<span>${fmtTime(L.timeLimit)}</span>`
            : '<span>不限时</span>';
      return `<button class="lcard ${unlocked ? '' : 'locked'} ${rec?.cleared ? 'cleared' : ''}" data-id="${L.id}" ${unlocked ? '' : 'disabled'}>
        <span class="lc-tag">${L.tag}</span>
        <span class="lc-name">${L.name}</span>
        <span class="lc-meta">${meta}</span>
      </button>`;
    }).join('');
    this._show(`<div class="home">
      <div class="logo">胡闹<span>装修</span></div>
      <div class="lcards">${cards}</div>
      <button class="rbtn home-mute" data-mute aria-label="音效">${icon(save.data.muted ? 'mute' : 'sound')}</button>
    </div>`, 'home-screen');
    this.el.querySelectorAll('.lcard[data-id]').forEach((b) => {
      b.onclick = () => {
        if (b.disabled) return;
        sfx.unlock();
        sfx.play('click');
        onPick(b.dataset.id);
      };
    });
    this.el.querySelector('[data-mute]').onclick = (e) => {
      const m = !save.data.muted;
      onMute(m);
      e.currentTarget.innerHTML = icon(m ? 'mute' : 'sound');
    };
  }

  results(r, game, h) {
    const next = nextLevelId(game.level.id);
    const nextOk = next && h.isUnlocked(next);
    const ok = r.complete;
    this._show(`<div class="sheet small result ${ok ? 'win' : 'lose'}">
      <div class="res-badge">${icon(ok ? 'check' : 'clock')}</div>
      <div class="res-title">${ok ? '完工！' : '时间到'}</div>
      <div class="res-line">${icon('house')}<b>${Math.floor(r.progress * 100 + 1e-6)}%</b><span class="sep"></span>${icon('clock')}<b>${fmtTime(r.elapsed)}</b>${ok && r.rec.isNewTime ? '<em>最快</em>' : ''}</div>
      ${!ok && r.hint ? `<div class="res-hint">${r.hint}</div>` : ''}
      <div class="res-btns">
        ${ok && next ? `<button class="btn primary big" data-a="next" ${nextOk ? '' : 'disabled'}>${icon('next')}<span>下一关</span></button>` : ''}
        <button class="btn ${ok && next ? '' : 'primary big'}" data-a="retry">${icon('retry')}<span>重玩</span></button>
        <button class="btn ghost" data-a="select">${icon('home')}<span>选关</span></button>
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
