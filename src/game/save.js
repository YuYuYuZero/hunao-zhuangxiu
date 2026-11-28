// 本地存档：是否完成、最快用时、最好进度、解锁进度、静音
import { LEVELS, nextLevelId } from '../logic/levels.js';

const KEY = 'hunao-zhuangxiu-save-v2';

function blank() {
  return { levels: {}, unlocked: ['tutorial'], muted: false };
}

export class Save {
  constructor() {
    this.data = blank();
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) this.data = { ...blank(), ...JSON.parse(raw) };
    } catch (_) {
      this.data = blank();
    }
  }
  persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch (_) { /* 隐私模式等 */ }
  }
  level(id) {
    return this.data.levels[id] || null;
  }
  isUnlocked(id) {
    return this.data.unlocked.includes(id);
  }
  // 重玩不降低历史记录；完成即解锁下一关
  record(levelId, { complete, time, progress }) {
    const prev = this.data.levels[levelId] || { cleared: false, bestTime: null, bestProgress: 0, plays: 0 };
    const rec = { ...prev, plays: prev.plays + 1, bestProgress: Math.max(prev.bestProgress, progress) };
    let isNewTime = false;
    if (complete) {
      rec.cleared = true;
      if (prev.bestTime === null || time < prev.bestTime) {
        isNewTime = prev.bestTime !== null;
        rec.bestTime = time;
      }
    }
    this.data.levels[levelId] = rec;
    let unlockedNext = null;
    const next = nextLevelId(levelId);
    if (complete && next && !this.isUnlocked(next)) {
      this.data.unlocked.push(next);
      unlockedNext = next;
    }
    this.persist();
    return { isNewTime, unlockedNext, record: rec };
  }
  setMuted(m) {
    this.data.muted = m;
    this.persist();
  }
  unlockAll() {
    this.data.unlocked = LEVELS.map((l) => l.id);
    this.persist();
  }
}
