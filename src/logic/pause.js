// 暂停原因独立管理：多个原因并存时，只有全部解除才恢复计时。
export class PauseManager {
  constructor() {
    this.reasons = new Set();
    this.listeners = [];
  }
  add(reason) {
    const was = this.paused;
    this.reasons.add(reason);
    if (!was) this._emit();
  }
  remove(reason) {
    const was = this.paused;
    this.reasons.delete(reason);
    if (was && !this.paused) this._emit();
  }
  has(reason) {
    return this.reasons.has(reason);
  }
  clear() {
    this.reasons.clear();
    this._emit();
  }
  get paused() {
    return this.reasons.size > 0;
  }
  onChange(fn) {
    this.listeners.push(fn);
  }
  _emit() {
    for (const fn of this.listeners) fn(this.paused);
  }
}
