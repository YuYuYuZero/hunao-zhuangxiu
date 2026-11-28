// 本地存档：历史最好星级、最高分、三星完整交付最好用时、解锁进度
import { LEVELS, nextLevelId } from '../logic/levels.js';

const KEY = 'hunao-zhuangxiu-save-v1';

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
  // 重玩不降低历史记录
  record(levelId, { stars, score, time, complete, tutorial }) {
    const prev = this.data.levels[levelId] || { bestStars: 0, bestScore: 0, bestTime: null, plays: 0 };
    const rec = { ...prev, plays: (prev.plays || 0) + 1 };
    const isNewStars = stars > prev.bestStars;
    const isNewScore = score > prev.bestScore + 1e-9;
    let isNewTime = false;
    rec.bestStars = Math.max(prev.bestStars, stars);
    rec.bestScore = Math.max(prev.bestScore, score);
    if (complete && time !== null && (prev.bestTime === null || time < prev.bestTime)) {
      rec.bestTime = time;
      isNewTime = prev.bestTime !== null; // 刷新已有的三星最快用时
    }
    this.data.levels[levelId] = rec;
    // 教学完成开放正式1；正式关二星及以上开放下一关
    let unlockedNext = null;
    const next = nextLevelId(levelId);
    if (next && !this.isUnlocked(next) && ((tutorial && complete) || (!tutorial && stars >= 2))) {
      this.data.unlocked.push(next);
      unlockedNext = next;
    }
    this.persist();
    return { isNewStars, isNewScore, isNewTime, unlockedNext, record: rec };
  }
  setMuted(m) {
    this.data.muted = m;
    this.persist();
  }
  resetAll() {
    this.data = blank();
    this.persist();
  }
  unlockAll() {
    this.data.unlocked = LEVELS.map((l) => l.id);
    this.persist();
  }
}
