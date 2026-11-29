// 输入：左摇杆 + 右侧大交互键 + 场景空白区拖动查看。各触点独立归属，互不穿透。
const ACT_KEYS = new Set(['Space', 'KeyJ', 'KeyE', 'Enter']);
const MOVE_KEYS = {
  KeyW: [0, 1], ArrowUp: [0, 1],
  KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};
const VIEW_THRESHOLD = 14; // px
const JOY_RADIUS = 60;

export class Input {
  constructor({ canvas, joyZone, joyBase, joyKnob, actBtn }) {
    this.canvas = canvas;
    this.joyZone = joyZone;
    this.joyBase = joyBase;
    this.joyKnob = joyKnob;
    this.actBtn = actBtn;
    this.joy = { id: null, cx: 0, cy: 0, x: 0, y: 0 };
    this.act = { id: null };
    this.cam = null;
    this.ignored = new Set();
    this.keys = new Set();
    this.stale = new Set();
    this.actKey = false;
    this.handlers = {
      canWork: () => false,
      canView: () => false,
      onActDown: () => {},
      onActUp: () => {},
      onViewStart: () => false,
      onViewDrag: () => {},
      onViewEnd: () => {},
      onTap: () => {},
      onAlt: () => {},
      onKey: () => {},
    };
    this._bind();
  }

  setHandlers(h) {
    Object.assign(this.handlers, h);
  }

  _bind() {
    const opts = { passive: false };
    this.joyZone.addEventListener('pointerdown', (e) => this._joyDown(e), opts);
    this.actBtn.addEventListener('pointerdown', (e) => this._actDown(e), opts);
    this.canvas.addEventListener('pointerdown', (e) => this._canvasDown(e), opts);
    window.addEventListener('pointermove', (e) => this._move(e), opts);
    window.addEventListener('pointerup', (e) => this._up(e, false), opts);
    window.addEventListener('pointercancel', (e) => this._up(e, true), opts);
    window.addEventListener('keydown', (e) => this._keyDown(e));
    window.addEventListener('keyup', (e) => this._keyUp(e));
    window.addEventListener('blur', () => this.cancelAll());
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  workActive() {
    return this.joy.id !== null || this.act.id !== null || this.actKey || this._keyMoveActive();
  }

  _keyMoveActive() {
    for (const k of this.keys) if (MOVE_KEYS[k] && !this.stale.has(k)) return true;
    return false;
  }

  _joyDown(e) {
    e.preventDefault();
    e.stopPropagation();
    if (!this.handlers.canWork() || this.joy.id !== null) {
      this.ignored.add(e.pointerId);
      return;
    }
    this.joy.id = e.pointerId;
    const r = this.joyZone.getBoundingClientRect();
    this.joy.cx = e.clientX;
    this.joy.cy = e.clientY;
    this.joy.x = this.joy.y = 0;
    this.joyBase.style.left = e.clientX - r.left + 'px';
    this.joyBase.style.top = e.clientY - r.top + 'px';
    this.joyBase.classList.add('active');
    this._setKnob(0, 0);
    try {
      this.joyZone.setPointerCapture(e.pointerId);
    } catch (_) { /* noop */ }
  }

  _actDown(e) {
    e.preventDefault();
    e.stopPropagation();
    if (!this.handlers.canWork() || this.act.id !== null || this.actKey) {
      this.ignored.add(e.pointerId);
      return;
    }
    this.act.id = e.pointerId;
    this.actBtn.classList.add('pressed');
    try {
      this.actBtn.setPointerCapture(e.pointerId);
    } catch (_) { /* noop */ }
    this.handlers.onActDown();
  }

  _canvasDown(e) {
    e.preventDefault();
    if (this.cam) {
      this.ignored.add(e.pointerId);
      return;
    }
    // 记录候选：拖动超过阈值才进入查看；未移动松手视为点击查看
    // 有工作触摸进行中或回位期间，不启动旋转查看
    this.cam = {
      id: e.pointerId, sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY,
      active: false, dead: false, canView: !this.workActive() && this.handlers.canView(),
    };
  }

  _move(e) {
    if (this.ignored.has(e.pointerId)) return;
    if (e.pointerId === this.joy.id) {
      let dx = e.clientX - this.joy.cx;
      let dy = e.clientY - this.joy.cy;
      const d = Math.hypot(dx, dy);
      if (d > JOY_RADIUS) {
        dx = (dx / d) * JOY_RADIUS;
        dy = (dy / d) * JOY_RADIUS;
      }
      this._setKnob(dx, dy);
      this.joy.x = dx / JOY_RADIUS;
      this.joy.y = -dy / JOY_RADIUS;
      return;
    }
    if (this.cam && e.pointerId === this.cam.id) {
      const c = this.cam;
      if (c.dead) return;
      if (!c.active) {
        if (Math.hypot(e.clientX - c.sx, e.clientY - c.sy) < VIEW_THRESHOLD) return;
        if (!c.canView || this.workActive() || !this.handlers.onViewStart()) {
          c.dead = true;
          return;
        }
        c.active = true;
        c.lx = e.clientX;
        c.ly = e.clientY;
      }
      this.handlers.onViewDrag(e.clientX - c.lx, e.clientY - c.ly);
      c.lx = e.clientX;
      c.ly = e.clientY;
    }
  }

  _up(e, cancel) {
    if (this.ignored.has(e.pointerId)) {
      this.ignored.delete(e.pointerId);
      return;
    }
    if (e.pointerId === this.joy.id) this._resetJoy();
    if (e.pointerId === this.act.id) {
      this.act.id = null;
      this.actBtn.classList.remove('pressed');
      this.handlers.onActUp(!!cancel);
    }
    if (this.cam && e.pointerId === this.cam.id) {
      const c = this.cam;
      this.cam = null;
      if (c.active) this.handlers.onViewEnd();
      else if (!c.dead && !cancel) this.handlers.onTap(e.clientX, e.clientY);
    }
  }

  _resetJoy() {
    this.joy.id = null;
    this.joy.x = this.joy.y = 0;
    this.joyBase.classList.remove('active');
    this._setKnob(0, 0);
  }

  _setKnob(dx, dy) {
    this.joyKnob.style.transform = `translate(-50%,-50%) translate(${dx}px,${dy}px)`;
  }

  _keyDown(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (ACT_KEYS.has(e.code) || MOVE_KEYS[e.code] || e.code === 'Tab') e.preventDefault();
    if (e.repeat) return;
    if (this.handlers.onKey(e.code)) return;
    if (e.code === 'KeyQ' || e.code === 'KeyK') {
      if (this.handlers.canWork()) this.handlers.onAlt();
      return;
    }
    this.keys.add(e.code);
    if (MOVE_KEYS[e.code] && !this.handlers.canWork()) this.stale.add(e.code);
    if (ACT_KEYS.has(e.code)) {
      if (!this.handlers.canWork() || this.act.id !== null || this.actKey) {
        this.stale.add(e.code);
        return;
      }
      this.actKey = true;
      this.actBtn.classList.add('pressed');
      this.handlers.onActDown();
    }
  }

  _keyUp(e) {
    this.keys.delete(e.code);
    const wasStale = this.stale.delete(e.code);
    if (ACT_KEYS.has(e.code) && this.actKey && !wasStale) {
      this.actKey = false;
      this.actBtn.classList.remove('pressed');
      this.handlers.onActUp();
    }
  }

  // 移动向量（屏幕坐标：x 右、y 上），已含死区
  moveVector() {
    let x = this.joy.x;
    let y = this.joy.y;
    for (const k of this.keys) {
      if (this.stale.has(k)) continue;
      const m = MOVE_KEYS[k];
      if (m) {
        x += m[0];
        y += m[1];
      }
    }
    const d = Math.hypot(x, y);
    const DEAD = 0.15;
    if (d < DEAD) return { x: 0, y: 0, mag: 0 };
    // 死区外按 1.25 次方曲线响应：小幅推杆可慢走，推到七成以上接近全速
    const m = Math.pow(Math.min(1, (Math.min(d, 1) - DEAD) / (0.85 - DEAD)), 1.25);
    return { x: x / d, y: y / d, mag: Math.min(1, Math.max(0.2, m)) };
  }

  // 中断工作输入：保留物品与进度，需重新触摸/按键才能继续
  interruptWork() {
    if (this.joy.id !== null) {
      this.ignored.add(this.joy.id);
      this._resetJoy();
    }
    if (this.act.id !== null) {
      this.ignored.add(this.act.id);
      this.act.id = null;
      this.actBtn.classList.remove('pressed');
      this.handlers.onActUp(true);
    }
    if (this.actKey) {
      this.actKey = false;
      this.actBtn.classList.remove('pressed');
      this.handlers.onActUp(true);
    }
    for (const k of this.keys) this.stale.add(k);
  }

  // 取消查看手势（不触发 onViewEnd，由调用方直接回位）
  cancelView() {
    if (this.cam) {
      this.ignored.add(this.cam.id);
      this.cam = null;
    }
  }

  // 结算或切换关卡时释放所有触点，不把旧输入带入新局
  reset() {
    this.interruptWork();
    this.cancelView();
    this.keys.clear();
    this.stale.clear();
  }

  cancelAll() {
    this.interruptWork();
    const active = this.cam && this.cam.active;
    this.cancelView();
    if (active) this.handlers.onViewEnd(true);
  }
}
