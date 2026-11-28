// 场景内浮动标签（DOM），每帧投影到屏幕。
import * as THREE from 'three';

const v = new THREE.Vector3();

export class LabelLayer {
  constructor(root) {
    this.root = root;
    this.items = new Map();
  }
  add(id, html, cls = '', anchor = 'bottom') {
    const el = document.createElement('div');
    el.className = 'wlabel ' + cls;
    el.innerHTML = html;
    this.root.appendChild(el);
    const item = { el, pos: new THREE.Vector3(), visible: true, html, ay: anchor === 'top' ? '0%' : '-100%' };
    this.items.set(id, item);
    return item;
  }
  set(id, { html, pos, visible, cls } = {}) {
    const it = this.items.get(id);
    if (!it) return;
    if (html !== undefined && html !== it.html) {
      it.el.innerHTML = html;
      it.html = html;
    }
    if (pos) it.pos.copy(pos);
    if (visible !== undefined) it.visible = visible;
    if (cls !== undefined && it.cls !== cls) {
      it.el.className = 'wlabel ' + cls;
      it.cls = cls;
    }
  }
  remove(id) {
    const it = this.items.get(id);
    if (it) {
      it.el.remove();
      this.items.delete(id);
    }
  }
  clear() {
    for (const it of this.items.values()) it.el.remove();
    this.items.clear();
  }
  hideAll(h) {
    this.root.style.display = h ? 'none' : '';
  }
  update(camera, w, h) {
    for (const it of this.items.values()) {
      if (!it.visible) {
        if (it.el.style.display !== 'none') it.el.style.display = 'none';
        continue;
      }
      v.copy(it.pos).project(camera);
      if (v.z > 1) {
        it.el.style.display = 'none';
        continue;
      }
      if (it.el.style.display === 'none') it.el.style.display = '';
      const x = (v.x * 0.5 + 0.5) * w;
      const y = (-v.y * 0.5 + 0.5) * h;
      it.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,${it.ay})`;
    }
  }
}
