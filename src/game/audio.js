// 合成音效（WebAudio），无需外部素材。
class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.loops = new Map();
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.55;
      this.master.connect(this.ctx.destination);
      this._noiseBuf = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const d = this._noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.55;
  }

  suspend() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend();
  }
  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  tone(freq, dur, { type = 'sine', vol = 0.3, slide = null, delay = 0, attack = 0.005 } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  noise(dur, { vol = 0.2, freq = 1200, q = 1, type = 'bandpass', delay = 0 } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const s = this.ctx.createBufferSource();
    s.buffer = this._noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t);
    s.stop(t + dur + 0.02);
  }

  play(name) {
    if (!this.ctx || this.muted) return;
    switch (name) {
      case 'click':
        this.tone(880, 0.06, { type: 'triangle', vol: 0.15 });
        break;
      case 'pick':
        this.tone(320, 0.12, { type: 'triangle', vol: 0.3, slide: 620 });
        this.noise(0.08, { vol: 0.12, freq: 900 });
        break;
      case 'throw':
        this.noise(0.22, { vol: 0.18, freq: 900, q: 0.7, type: 'bandpass' });
        this.tone(500, 0.18, { type: 'sine', vol: 0.08, slide: 260 });
        break;
      case 'drop':
        this.tone(260, 0.12, { type: 'triangle', vol: 0.25, slide: 140 });
        break;
      case 'truck':
        this.noise(0.25, { vol: 0.35, freq: 220, q: 0.8, type: 'lowpass' });
        this.tone(110, 0.25, { type: 'square', vol: 0.12, slide: 70 });
        this.tone(660, 0.12, { type: 'triangle', vol: 0.12, delay: 0.12, slide: 990 });
        break;
      case 'tray':
        this.tone(1200, 0.1, { type: 'triangle', vol: 0.18 });
        this.tone(1600, 0.16, { type: 'sine', vol: 0.14, delay: 0.05 });
        break;
      case 'block':
        this.tone(520, 0.1, { type: 'square', vol: 0.1 });
        this.tone(780, 0.16, { type: 'triangle', vol: 0.2, delay: 0.05 });
        break;
      case 'tile':
        this.noise(0.06, { vol: 0.3, freq: 2400, q: 3 });
        this.tone(300, 0.08, { type: 'square', vol: 0.12 });
        break;
      case 'snap':
        this.tone(400, 0.08, { type: 'triangle', vol: 0.25, slide: 800 });
        this.tone(800, 0.18, { type: 'sine', vol: 0.18, delay: 0.07, slide: 600 });
        break;
      case 'zone':
        [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.25, { type: 'triangle', vol: 0.2, delay: i * 0.08 }));
        break;
      case 'complete':
        [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.32, { type: 'triangle', vol: 0.22, delay: i * 0.1 }));
        break;
      case 'error':
        this.tone(220, 0.16, { type: 'sawtooth', vol: 0.1, slide: 180 });
        break;
      case 'hint':
        this.tone(660, 0.08, { type: 'sine', vol: 0.12 });
        break;
      case 'tick':
        this.tone(1000, 0.05, { type: 'square', vol: 0.06 });
        break;
      case 'timeup':
        this.tone(440, 0.4, { type: 'sawtooth', vol: 0.15, slide: 220 });
        break;
      case 'panel':
        this.tone(700, 0.07, { type: 'triangle', vol: 0.14, slide: 900 });
        break;
      default:
        break;
    }
  }

  // 施工持续音（刷墙沙沙 / 铺砖咚咚由 block 音补充）
  startLoop(name) {
    if (!this.ctx || this.loops.has(name) || this.muted) return;
    const s = this.ctx.createBufferSource();
    s.buffer = this._noiseBuf;
    s.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = name === 'paint' ? 1800 : 600;
    f.Q.value = 0.9;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    g.gain.linearRampToValueAtTime(name === 'paint' ? 0.09 : 0.06, this.ctx.currentTime + 0.05);
    const lfo = this.ctx.createOscillator();
    const lg = this.ctx.createGain();
    lfo.frequency.value = name === 'paint' ? 4.5 : 7;
    lg.gain.value = 0.05;
    lfo.connect(lg).connect(g.gain);
    s.connect(f).connect(g).connect(this.master);
    s.start();
    lfo.start();
    this.loops.set(name, { s, g, lfo });
  }

  stopLoop(name) {
    const l = this.loops.get(name);
    if (!l) return;
    const t = this.ctx.currentTime;
    l.g.gain.cancelScheduledValues(t);
    l.g.gain.setValueAtTime(l.g.gain.value, t);
    l.g.gain.linearRampToValueAtTime(0, t + 0.06);
    l.s.stop(t + 0.08);
    l.lfo.stop(t + 0.08);
    this.loops.delete(name);
  }

  stopAllLoops() {
    for (const k of [...this.loops.keys()]) this.stopLoop(k);
  }
}

export const sfx = new Sfx();
