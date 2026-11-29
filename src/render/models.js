// 低复杂度程序化模型。所有模型以底部中心为原点，正面朝 +z。
import * as THREE from 'three';
import { FURNITURE_KINDS } from '../logic/levels.js';
import { MATERIAL_STYLES } from '../logic/materials.js';
import { packageLabelTexture, frameArtTexture, rng, drawPattern, woodGrainTexture, fabricTexture, floralTexture, braidRugTexture, corkTexture, knitTexture } from './textures.js';
import { FIXTURE_KINDS } from '../logic/levels.js';

let _plaid = null;
function plaidTexture() {
  if (_plaid) return _plaid;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#5f7aa6';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = 'rgba(240,244,250,0.55)';
  for (let i = 0; i < 128; i += 32) {
    ctx.fillRect(i + 10, 0, 8, 128);
    ctx.fillRect(0, i + 10, 128, 8);
  }
  ctx.fillStyle = 'rgba(30,45,80,0.35)';
  for (let i = 0; i < 128; i += 32) {
    ctx.fillRect(i + 24, 0, 4, 128);
    ctx.fillRect(0, i + 24, 128, 4);
  }
  _plaid = new THREE.CanvasTexture(c);
  _plaid.colorSpace = THREE.SRGBColorSpace;
  _plaid.wrapS = _plaid.wrapT = THREE.RepeatWrapping;
  _plaid.repeat.set(2, 2);
  return _plaid;
}

// 木纹材质（颜色着色）
export function W(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ map: woodGrainTexture(), color, roughness: opts.r ?? 0.72, metalness: 0 });
}
// 布料材质（颜色着色）
export function F(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ map: fabricTexture(), color, roughness: opts.r ?? 0.95, metalness: 0 });
}

export function M(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.r ?? 0.82,
    metalness: opts.m ?? 0,
    ...(opts.extra || {}),
  });
}

export function box(w, h, d, mat, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

export function cyl(rt, rb, h, mat, x = 0, y = 0, z = 0, seg = 16) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function sphere(r, mat, x = 0, y = 0, z = 0, seg = 16) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(8, seg * 0.75)), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// —— 角色 ——
export function makePlayer() {
  const root = new THREE.Group();
  const body = new THREE.Group(); // 用于上下颠动
  root.add(body);
  const skin = M('#f3c9a1');
  const overall = M('#3d6fb6');
  const shirt = M('#f08a3c');
  const boot = M('#5a4130');

  const legL = new THREE.Group();
  const legR = new THREE.Group();
  legL.position.set(-0.11, 0.46, 0);
  legR.position.set(0.11, 0.46, 0);
  legL.add(box(0.15, 0.42, 0.17, overall, 0, -0.21, 0));
  legR.add(box(0.15, 0.42, 0.17, overall, 0, -0.21, 0));
  legL.add(box(0.17, 0.09, 0.24, boot, 0, -0.42, 0.03));
  legR.add(box(0.17, 0.09, 0.24, boot, 0, -0.42, 0.03));
  body.add(legL, legR);

  const torso = box(0.48, 0.42, 0.32, overall, 0, 0.68, 0);
  body.add(torso);
  body.add(box(0.5, 0.2, 0.34, shirt, 0, 0.92, 0));
  // 背带
  body.add(box(0.08, 0.2, 0.02, M('#2d5394'), -0.13, 0.86, 0.17));
  body.add(box(0.08, 0.2, 0.02, M('#2d5394'), 0.13, 0.86, 0.17));
  body.add(box(0.2, 0.12, 0.02, M('#2d5394'), 0, 0.68, 0.165));

  const head = new THREE.Group();
  head.position.set(0, 1.2, 0);
  head.add(sphere(0.23, skin, 0, 0, 0, 20));
  const eye = M('#222222', { r: 0.4 });
  head.add(sphere(0.03, eye, -0.08, 0.02, 0.21, 8));
  head.add(sphere(0.03, eye, 0.08, 0.02, 0.21, 8));
  head.add(box(0.08, 0.02, 0.02, M('#c46a5a'), 0, -0.07, 0.215));
  // 安全帽
  const hat = M('#ffcf2e', { r: 0.45 });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.25, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), hat);
  dome.position.y = 0.05;
  dome.castShadow = true;
  head.add(dome);
  const brim = cyl(0.3, 0.3, 0.03, hat, 0, 0.05, 0.04, 20);
  head.add(brim);
  body.add(head);

  const armL = new THREE.Group();
  const armR = new THREE.Group();
  armL.position.set(-0.31, 0.98, 0);
  armR.position.set(0.31, 0.98, 0);
  armL.add(box(0.13, 0.42, 0.14, shirt, 0, -0.2, 0));
  armR.add(box(0.13, 0.42, 0.14, shirt, 0, -0.2, 0));
  armL.add(sphere(0.075, skin, 0, -0.44, 0, 10));
  armR.add(sphere(0.075, skin, 0, -0.44, 0, 10));
  body.add(armL, armR);

  // 工具（自动切换）
  const roller = new THREE.Group();
  roller.add(cyl(0.025, 0.025, 0.7, M('#7a5a3a'), 0, -0.35, 0, 8));
  const rc = cyl(0.075, 0.075, 0.36, M('#f2f2f2', { r: 0.9 }), 0, -0.72, 0, 12);
  rc.rotation.z = Math.PI / 2;
  roller.add(rc);
  roller.visible = false;
  const mallet = new THREE.Group();
  mallet.add(cyl(0.025, 0.025, 0.42, M('#7a5a3a'), 0, -0.21, 0, 8));
  const mh = cyl(0.08, 0.08, 0.24, M('#333333'), 0, -0.45, 0, 12);
  mh.rotation.z = Math.PI / 2;
  mallet.add(mh);
  mallet.visible = false;
  armR.add(roller, mallet);
  roller.position.y = -0.44;
  mallet.position.y = -0.44;

  // 阴影圆片（便于看清站位）
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(0.36, 20),
    new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.18, depthWrite: false })
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.015;
  root.add(blob);

  root.userData = { body, legL, legR, armL, armR, head, roller, mallet, rollerHead: rc };
  return root;
}

// —— 旧物 ——
export function makeTrash(kind, seed = 1) {
  const g = new THREE.Group();
  const R = rng(seed * 97 + 3);
  switch (kind) {
    case 'boxes': {
      const card = M('#b98a55');
      const tape = M('#e1c48a');
      const sizes = [
        [0.62, 0.42, 0.5, 0, 0.21, 0, 0.1],
        [0.5, 0.36, 0.42, 0.05, 0.6, 0.02, -0.25],
        [0.38, 0.28, 0.34, -0.06, 0.92, 0, 0.35],
      ];
      for (const [w, h, d, x, y, z, r] of sizes) {
        const b = box(w, h, d, card, x, y, z);
        b.rotation.y = r;
        b.add(box(w + 0.01, 0.05, 0.1, tape, 0, h / 2 - 0.02, 0, false));
        g.add(b);
      }
      break;
    }
    case 'chair': {
      const wood = M('#8a6a4a');
      const seat = box(0.48, 0.06, 0.46, wood, 0, 0.42, 0);
      g.add(seat);
      g.add(box(0.48, 0.5, 0.05, wood, 0, 0.7, -0.21));
      for (const [x, z] of [[-0.2, -0.19], [0.2, -0.19], [-0.2, 0.19]]) g.add(box(0.05, 0.42, 0.05, wood, x, 0.21, z));
      g.add(box(0.05, 0.25, 0.05, wood, 0.32, 0.03, 0.3)); // 掉下的腿
      g.children[g.children.length - 1].rotation.z = Math.PI / 2;
      g.rotation.z = 0.08;
      g.add(box(0.3, 0.05, 0.02, M('#5a4430'), 0.1, 0.75, -0.18));
      break;
    }
    case 'roll': {
      const c = cyl(0.24, 0.24, 1.3, M('#9c5b4b'), 0, 0.24, 0, 18);
      c.rotation.z = Math.PI / 2;
      g.add(c);
      for (const x of [-0.66, 0.66]) {
        const e = cyl(0.245, 0.245, 0.02, M('#7a4436'), x, 0.24, 0, 18);
        e.rotation.z = Math.PI / 2;
        g.add(e);
        const e2 = cyl(0.12, 0.12, 0.025, M('#c58f78'), x, 0.24, 0, 14);
        e2.rotation.z = Math.PI / 2;
        g.add(e2);
      }
      const band = cyl(0.25, 0.25, 0.08, M('#d8c28a'), 0.25, 0.24, 0, 18);
      band.rotation.z = Math.PI / 2;
      g.add(band);
      break;
    }
    case 'rubble': {
      const cols = ['#9a9a95', '#b46a4c', '#857f77', '#c7c2b8'];
      for (let i = 0; i < 11; i++) {
        const b = box(0.18 + R() * 0.2, 0.08 + R() * 0.1, 0.14 + R() * 0.16, M(cols[i % 4]), (R() - 0.5) * 0.7, 0.05 + R() * 0.25, (R() - 0.5) * 0.6);
        b.rotation.set(R() * 0.6, R() * 3, R() * 0.6);
        g.add(b);
      }
      const bag = box(0.42, 0.18, 0.3, M('#d7d0bf'), 0.15, 0.09, 0.15);
      bag.rotation.y = 0.4;
      g.add(bag);
      break;
    }
    case 'bags': {
      const bagM = M('#2f3236', { r: 0.35 });
      for (const [x, z, s] of [[-0.2, 0, 1], [0.22, 0.05, 0.9], [0, -0.15, 0.8]]) {
        const b = sphere(0.28 * s, bagM, x, 0.24 * s, z, 14);
        b.scale.y = 0.85;
        g.add(b);
        g.add(cyl(0.02, 0.06, 0.1, bagM, x, 0.47 * s, z, 6));
      }
      break;
    }
    case 'oldtv': {
      const shell = M('#7d7a73');
      g.add(box(0.72, 0.56, 0.6, shell, 0, 0.28, 0));
      g.add(box(0.52, 0.4, 0.02, M('#2a3a3a', { r: 0.25 }), -0.05, 0.3, 0.31));
      g.add(box(0.06, 0.06, 0.02, M('#c33'), 0.27, 0.2, 0.31));
      const a1 = cyl(0.01, 0.01, 0.4, M('#444'), -0.1, 0.72, 0, 6);
      a1.rotation.z = 0.5;
      const a2 = cyl(0.01, 0.01, 0.4, M('#444'), 0.1, 0.72, 0, 6);
      a2.rotation.z = -0.5;
      g.add(a1, a2);
      break;
    }
  }
  return g;
}

// —— 家具 ——
export function makeFurniture(kind, { covered = false } = {}) {
  const k = FURNITURE_KINDS[kind];
  const g = new THREE.Group();
  const { w, d, h } = k;
  switch (kind) {
    case 'cabinet':
    case 'tvcabinet': {
      const wood = W('#c48a52');
      const front = W(kind === 'tvcabinet' ? '#8fa6c4' : '#e0b27e');
      g.add(box(w, h - 0.08, d, wood, 0, (h - 0.08) / 2 + 0.08, 0));
      for (const x of [-w / 2 + 0.08, w / 2 - 0.08]) g.add(box(0.06, 0.08, d - 0.1, W('#6b4a2e'), x, 0.04, 0));
      const n = 3;
      for (let i = 0; i < n; i++) {
        const fw = (w - 0.12) / n - 0.04;
        const x = -w / 2 + 0.06 + 0.02 + i * (fw + 0.04) + fw / 2;
        g.add(box(fw, h - 0.2, 0.03, front, x, (h - 0.08) / 2 + 0.08, d / 2 + 0.01));
        g.add(box(0.1, 0.03, 0.03, M('#c9a25a', { m: 0.6, r: 0.35 }), x, h - 0.16, d / 2 + 0.04));
      }
      break;
    }
    case 'sofa': {
      const fabric = F('#7f97b8');
      const cushion = F('#8ea6c6');
      g.add(box(w, 0.28, d, fabric, 0, 0.22, 0));
      g.add(box(w, 0.5, 0.24, fabric, 0, 0.55, -d / 2 + 0.12));
      g.add(box(0.22, 0.34, d, fabric, -w / 2 + 0.11, 0.5, 0));
      g.add(box(0.22, 0.34, d, fabric, w / 2 - 0.11, 0.5, 0));
      for (const x of [-0.5, 0.5]) g.add(box(w / 2 - 0.27, 0.13, d - 0.3, cushion, x * (w / 2 - 0.2), 0.42, 0.1));
      for (const x of [-w / 2 + 0.12, w / 2 - 0.12]) for (const z of [-d / 2 + 0.12, d / 2 - 0.12]) g.add(cyl(0.04, 0.03, 0.08, W('#5a3a26'), x, 0.04, z, 8));
      const pillow = box(0.42, 0.38, 0.12, new THREE.MeshStandardMaterial({ map: plaidTexture(), roughness: 0.9 }), -w / 2 + 0.5, 0.66, -d / 2 + 0.3);
      pillow.rotation.set(-0.25, 0.2, 0.1);
      g.add(pillow);
      const throwB = box(0.5, 0.05, d + 0.05, new THREE.MeshStandardMaterial({ map: knitTexture(), roughness: 1 }), w / 2 - 0.35, 0.58, 0.02);
      throwB.rotation.z = -0.12;
      g.add(throwB);
      if (covered) {
        const sheet = box(w + 0.12, 0.95, d + 0.12, M('#f1ece2', { extra: { transparent: true, opacity: 0.78 } }), 0, 0.47, 0, false);
        sheet.userData.isCover = true;
        g.add(sheet);
      }
      break;
    }
    case 'bed': {
      const wood = W('#a8723f');
      g.add(box(w, 0.26, d, wood, 0, 0.13, 0));
      g.add(box(w - 0.08, 0.2, d - 0.12, new THREE.MeshStandardMaterial({ map: floralTexture(), roughness: 0.95 }), 0, 0.36, 0.03));
      g.add(box(w, 0.42, 0.08, wood, 0, 0.3, d / 2 - 0.04));
      g.add(box(w, 0.85, 0.1, wood, 0, 0.5, -d / 2 + 0.05));
      for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) g.add(cyl(0.05, 0.05, 0.95, wood, x, 0.48, -d / 2 + 0.05, 10));
      const blanket = new THREE.Mesh(new THREE.BoxGeometry(w - 0.02, 0.07, d * 0.32), new THREE.MeshStandardMaterial({ map: plaidTexture(), roughness: 0.9 }));
      blanket.position.set(0, 0.49, d * 0.3);
      blanket.castShadow = true;
      g.add(blanket);
      for (const x of [-0.36, 0.36]) {
        const p = box(0.62, 0.14, 0.32, new THREE.MeshStandardMaterial({ map: floralTexture(), color: '#dfe6f4', roughness: 0.95 }), x * (w / 1.6), 0.52, -d / 2 + 0.32);
        p.rotation.x = -0.15;
        g.add(p);
      }
      break;
    }
    case 'desk': {
      const top = W('#c08550');
      const leg = W('#8a5a34');
      g.add(box(w, 0.05, d, top, 0, h - 0.025, 0));
      for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) for (const z of [-d / 2 + 0.05, d / 2 - 0.05]) g.add(box(0.05, h - 0.05, 0.05, leg, x, (h - 0.05) / 2, z));
      g.add(box(0.45, 0.4, d - 0.08, W('#b07a46'), w / 2 - 0.3, h - 0.25, 0));
      g.add(box(0.12, 0.03, 0.02, M('#5b4030'), w / 2 - 0.3, h - 0.2, d / 2 - 0.03));
      break;
    }
    case 'table': {
      const top = W('#c48a52');
      const leg = W('#7a5638');
      g.add(box(w, 0.06, d, top, 0, h - 0.03, 0));
      for (const x of [-w / 2 + 0.08, w / 2 - 0.08]) for (const z of [-d / 2 + 0.08, d / 2 - 0.08]) g.add(box(0.07, h - 0.06, 0.07, leg, x, (h - 0.06) / 2, z));
      for (const z of [-d / 2 - 0.28, d / 2 + 0.28]) {
        const ch = new THREE.Group();
        ch.add(box(0.42, 0.05, 0.4, W('#b98250'), 0, 0.45, 0));
        ch.add(box(0.42, 0.4, 0.05, W('#b98250'), 0, 0.68, z < 0 ? -0.18 : 0.18));
        for (const x of [-0.17, 0.17]) for (const zz of [-0.16, 0.16]) ch.add(box(0.04, 0.45, 0.04, leg, x, 0.225, zz));
        ch.position.set(0, 0, z);
        g.add(ch);
      }
      break;
    }
    case 'shelf': {
      const wood = W('#a8723f');
      g.add(box(0.05, h, d, wood, -w / 2 + 0.025, h / 2, 0));
      g.add(box(0.05, h, d, wood, w / 2 - 0.025, h / 2, 0));
      g.add(box(w, h, 0.03, W('#8f5f34'), 0, h / 2, -d / 2 + 0.015));
      const R = rng(41);
      const bookCols = ['#b85c4a', '#5f7fa8', '#d9b35a', '#6e9a6a', '#8a6a9a', '#d98a5a', '#e9dcc4'];
      for (let i = 0; i < 4; i++) {
        const y = 0.04 + i * (h / 4);
        g.add(box(w, 0.04, d, wood, 0, y, 0));
        if (i < 4) {
          let x = -w / 2 + 0.1;
          while (x < w / 2 - 0.25) {
            const bw = 0.06 + R() * 0.06;
            const bh = 0.22 + R() * 0.12;
            g.add(box(bw, bh, d - 0.12, M(bookCols[Math.floor(R() * 7)]), x + bw / 2, y + 0.02 + bh / 2, 0.02));
            x += bw + 0.01 + (R() < 0.15 ? 0.15 : 0);
          }
        }
      }
      g.add(box(w, 0.04, d, wood, 0, h - 0.02, 0));
      break;
    }
  }
  return g;
}

// —— 材料包装 ——
export function makeMaterial(styleId) {
  const s = MATERIAL_STYLES[styleId];
  const g = new THREE.Group();
  const label = packageLabelTexture(styleId);
  if (s.type === 'paint') {
    const side = new THREE.MeshStandardMaterial({ map: label, roughness: 0.6 });
    const top = M('#9aa0a6', { m: 0.5, r: 0.4 });
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, 0.4, 24, 1, true), side);
    bucket.position.y = 0.2;
    bucket.castShadow = true;
    bucket.rotation.y = -Math.PI / 2;
    g.add(bucket);
    const lid = cyl(0.225, 0.225, 0.04, top, 0, 0.41, 0, 24);
    g.add(lid);
    const bottom = cyl(0.2, 0.2, 0.01, top, 0, 0.005, 0, 24);
    g.add(bottom);
    // 盖顶色块，方便俯视识别
    const cap = new THREE.Mesh(new THREE.CircleGeometry(0.14, 20), M(s.color));
    cap.rotation.x = -Math.PI / 2;
    cap.position.y = 0.432;
    g.add(cap);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.012, 6, 20, Math.PI), top);
    handle.position.y = 0.41;
    handle.rotation.y = Math.PI / 2;
    g.add(handle);
  } else {
    const w = 0.66;
    const h = 0.26;
    const d = 0.46;
    const plain = new THREE.MeshStandardMaterial({ color: s.pkg, roughness: 0.75 });
    const lab = new THREE.MeshStandardMaterial({ map: label, roughness: 0.75 });
    const topC = document.createElement('canvas');
    topC.width = 256;
    topC.height = 180;
    const tctx = topC.getContext('2d');
    drawPattern(tctx, s.pattern, 0, 0, 256, 180, s.ink, s.color);
    tctx.fillStyle = 'rgba(255,255,255,0.85)';
    tctx.fillRect(40, 60, 176, 60);
    tctx.fillStyle = s.ink;
    tctx.font = 'bold 36px "PingFang SC","Microsoft YaHei",sans-serif';
    tctx.textAlign = 'center';
    tctx.textBaseline = 'middle';
    tctx.fillText(s.name, 128, 92);
    const topTex = new THREE.CanvasTexture(topC);
    topTex.colorSpace = THREE.SRGBColorSpace;
    const topM = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.75 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [plain, plain, topM, plain, lab, lab]);
    b.position.y = h / 2;
    b.castShadow = true;
    b.receiveShadow = true;
    g.add(b);
  }
  return g;
}

// —— 回收车 ——
export function makeTruck(len = 4.0, wid = 2.3) {
  const g = new THREE.Group(); // 原点：车尾底部中心
  const body = new THREE.Group();
  g.add(body);
  const green = M('#3c9a5f');
  const dark = M('#2b2b2b', { r: 0.6 });
  const bedLen = 2.65;
  // 底盘
  body.add(box(len, 0.25, wid - 0.3, dark, len / 2, 0.55, 0));
  // 货厢
  body.add(box(bedLen, 0.08, wid, M('#6f6f6f'), bedLen / 2, 0.72, 0));
  body.add(box(bedLen, 0.6, 0.08, green, bedLen / 2, 1.06, -wid / 2 + 0.04));
  body.add(box(bedLen, 0.6, 0.08, green, bedLen / 2, 1.06, wid / 2 - 0.04));
  body.add(box(0.08, 0.6, wid, green, bedLen - 0.04, 1.06, 0));
  // 放下的尾板
  const gate = box(0.06, 0.5, wid - 0.1, green, -0.12, 0.6, 0);
  gate.rotation.z = -0.9;
  body.add(gate);
  // 车头
  const cabX = bedLen + (len - bedLen) / 2;
  body.add(box(len - bedLen - 0.05, 1.1, wid, M('#4fb374'), cabX, 1.28, 0));
  body.add(box(len - bedLen - 0.3, 0.45, wid + 0.02, M('#a9d8f0', { r: 0.2, m: 0.1 }), cabX - 0.05, 1.5, 0, false));
  body.add(box(0.12, 0.2, wid - 0.4, M('#ffe08a', { extra: { emissive: '#ffcc44', emissiveIntensity: 0.4 } }), len - 0.02, 0.85, 0, false));
  // 侧面色带（不用文字）
  for (const zs of [1, -1]) {
    body.add(box(bedLen - 0.2, 0.1, 0.02, M('#ffd166'), bedLen / 2, 0.98, zs * (wid / 2 + 0.01), false));
    body.add(box(bedLen - 0.2, 0.1, 0.02, M('#ffffff'), bedLen / 2, 1.12, zs * (wid / 2 + 0.01), false));
  }
  // 车轮
  const wheels = [];
  for (const x of [0.6, len - 0.6]) {
    for (const z of [-wid / 2 + 0.15, wid / 2 - 0.15]) {
      const wh = cyl(0.36, 0.36, 0.26, dark, x, 0.36, z, 18);
      wh.rotation.x = Math.PI / 2;
      wh.add(cyl(0.18, 0.18, 0.27, M('#bbbbbb', { m: 0.5, r: 0.4 }), 0, 0, 0, 12));
      g.add(wh);
      wheels.push(wh);
    }
  }
  const cargo = new THREE.Group();
  cargo.position.set(0, 0.76, 0);
  body.add(cargo);
  g.userData = { body, cargo, bedLen, wid };
  return g;
}

// —— 材料架 ——（正面朝 -x）
export function makeRack(styles, depth = 0.8, width = 2.4) {
  const g = new THREE.Group(); // 原点：架子底部中心
  const frame = M('#5b6b7a', { m: 0.3, r: 0.5 });
  const plank = M('#d8c3a0');
  for (const z of [-width / 2 + 0.04, width / 2 - 0.04]) for (const x of [-depth / 2 + 0.04, depth / 2 - 0.04]) g.add(box(0.06, 1.9, 0.06, frame, x, 0.95, z));
  const levels = [0.1, 0.75, 1.4];
  for (const y of levels) g.add(box(depth, 0.05, width, plank, 0, y, 0));
  g.add(box(0.04, 1.9, width, M('#8796a5'), depth / 2 - 0.02, 0.95, 0));
  // 展示样品
  const per = Math.max(2, Math.ceil(styles.length / 2));
  styles.forEach((sid, i) => {
    const row = i < per ? 1 : 0;
    const idx = i < per ? i : i - per;
    const count = row === 1 ? Math.min(per, styles.length) : styles.length - per;
    const m = makeMaterial(sid);
    const spacing = width / Math.max(count, 1);
    m.position.set(-0.05, levels[row] + 0.03, -width / 2 + spacing * (idx + 0.5));
    m.rotation.y = -Math.PI / 2;
    m.scale.setScalar(0.85);
    g.add(m);
    // 底层摆两份，显示可领取
    const m2 = makeMaterial(sid);
    m2.position.set(-0.05, levels[row === 1 ? 2 : 0] + 0.03, -width / 2 + spacing * (idx + 0.5));
    m2.rotation.y = -Math.PI / 2;
    m2.scale.setScalar(0.75);
    if (styles.length <= 2) g.add(m2);
  });
  // 顶部挡板（色块，不用文字）
  g.add(box(0.06, 0.32, width, M('#2f80c8'), -depth / 2 + 0.02, 2.05, 0));
  return g;
}

// —— 装饰 ——
export function makeDecor(d) {
  const g = new THREE.Group();
  switch (d.kind) {
    case 'frames': {
      const offs = [-0.7, 0, 0.7];
      offs.forEach((o, i) => {
        const f = new THREE.Group();
        const h = i === 1 ? 0.62 : 0.48;
        f.add(box(0.46, h, 0.04, M(i === 1 ? '#3b3b3b' : '#a0703f'), 0, 0, 0));
        const art = new THREE.Mesh(new THREE.PlaneGeometry(0.38, h - 0.08), new THREE.MeshStandardMaterial({ map: frameArtTexture(i + 1, d.kids), roughness: 0.6 }));
        art.position.z = 0.022;
        f.add(art);
        f.position.set(o, i === 1 ? 0.06 : -0.02, 0);
        f.rotation.z = (i - 1) * 0.03;
        g.add(f);
      });
      break;
    }
    case 'plant': {
      g.add(cyl(0.17, 0.13, 0.32, M('#e9e2d2'), 0, 0.16, 0, 14));
      g.add(cyl(0.18, 0.18, 0.04, M('#d8cfbc'), 0, 0.32, 0, 14));
      g.add(cyl(0.15, 0.15, 0.03, M('#5a3e2a'), 0, 0.33, 0, 14));
      const leafs = [M('#3f8f4a'), M('#5aa85a'), M('#2f7a44')];
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * Math.PI * 2 + (i % 2) * 0.3;
        const l = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), leafs[i % 3]);
        l.scale.set(0.75, 0.22, 1.25);
        const r = 0.12 + (i % 3) * 0.06;
        l.position.set(Math.cos(a) * r, 0.5 + (i % 4) * 0.09, Math.sin(a) * r);
        l.rotation.set(0.5 * Math.sin(a), -a, 0.5 * Math.cos(a));
        l.castShadow = true;
        g.add(l);
      }
      break;
    }
    // 吊兰/绿萝：挂在墙架上垂下的藤
    case 'hangplant': {
      g.add(cyl(0.13, 0.1, 0.2, M('#e9e2d2'), 0, 0, 0, 12));
      const leaf = M('#4a9a52');
      const leaf2 = M('#6dba64');
      for (let v = 0; v < 5; v++) {
        const a = (v / 5) * Math.PI * 2;
        for (let k = 0; k < 6; k++) {
          const l = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), k % 2 ? leaf : leaf2);
          l.scale.set(1, 0.45, 1.3);
          l.position.set(Math.cos(a) * (0.1 + k * 0.015), 0.05 - k * 0.13, Math.sin(a) * (0.1 + k * 0.015));
          g.add(l);
        }
      }
      for (let i = 0; i < 6; i++) {
        const l = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), leaf2);
        l.scale.set(1, 0.4, 1.3);
        l.position.set(Math.cos(i) * 0.08, 0.14, Math.sin(i) * 0.08);
        g.add(l);
      }
      break;
    }
    // 带罐子和小绿植的墙架（挂在墙上，朝 +z）
    case 'jarshelf': {
      const wood = W('#a8723f');
      for (const y of [0, 0.42]) g.add(box(1.3, 0.04, 0.24, wood, 0, y, 0.12));
      for (const x of [-0.55, 0.55]) g.add(box(0.04, 0.2, 0.18, wood, x, -0.1, 0.06));
      const jar = new THREE.MeshStandardMaterial({ color: '#d8ecf2', roughness: 0.15, transparent: true, opacity: 0.75 });
      const fills = ['#c9874a', '#e8d9a8', '#8a5a34', '#d9b25a'];
      [-0.42, -0.2, 0.05].forEach((x, i) => {
        g.add(cyl(0.07, 0.07, 0.18, jar, x, 0.11, 0.12, 12));
        g.add(cyl(0.06, 0.06, 0.1, M(fills[i]), x, 0.07, 0.12, 10));
        g.add(cyl(0.072, 0.072, 0.025, W('#b07a46'), x, 0.21, 0.12, 12));
      });
      ['#f0ebe0', '#e8e0f0', '#dfe9f3'].forEach((c, i) => g.add(cyl(0.1, 0.07, 0.07, M(c), -0.35 + i * 0.25, 0.47, 0.12, 14)));
      const hp = makeDecor({ kind: 'hangplant' });
      hp.position.set(0.4, 0.13, 0.12);
      g.add(hp);
      break;
    }
    // 软木留言板（挂墙，朝 +z）
    case 'corkboard': {
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.8, 0.04), [W('#8a5a30'), W('#8a5a30'), W('#8a5a30'), W('#8a5a30'), new THREE.MeshStandardMaterial({ map: corkTexture(), roughness: 0.95 }), W('#8a5a30')]);
      g.add(b);
      break;
    }
    // 编织圆毯
    case 'braidrug': {
      const r = d.r || 1.0;
      const rug = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshStandardMaterial({ map: braidRugTexture(d.tone || 'blue'), roughness: 1 }));
      rug.rotation.x = -Math.PI / 2;
      rug.position.y = 0.022;
      rug.scale.set(d.oval ? 1.35 : 1, 1, 1);
      rug.receiveShadow = true;
      g.add(rug);
      break;
    }
    // 圆茶几：花瓶与马克杯
    case 'coffeetable': {
      const wood = W('#9a6436');
      g.add(cyl(0.48, 0.48, 0.05, wood, 0, 0.42, 0, 28));
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const leg = cyl(0.03, 0.025, 0.42, wood, Math.cos(a) * 0.3, 0.2, Math.sin(a) * 0.3, 8);
        leg.rotation.set(Math.sin(a) * 0.15, 0, -Math.cos(a) * 0.15);
        g.add(leg);
      }
      g.add(cyl(0.06, 0.05, 0.16, M('#f3efe6'), -0.12, 0.53, 0.05, 12));
      for (let i = 0; i < 5; i++) g.add(sphere(0.035, M(i % 2 ? '#ffffff' : '#f6e7a8'), -0.12 + Math.cos(i) * 0.06, 0.66 + (i % 2) * 0.03, 0.05 + Math.sin(i) * 0.06, 8));
      g.add(cyl(0.045, 0.04, 0.08, M('#f4f1ea'), 0.18, 0.49, -0.05, 10));
      g.add(box(0.28, 0.04, 0.2, M('#6d86b8'), 0.1, 0.47, 0.18));
      break;
    }
    // 粉色小猪玩偶（一对）
    case 'plush': {
      const pink = F('#f2b3b0');
      const pink2 = F('#e89a98');
      [[-0.14, 0], [0.14, 0.06]].forEach(([x, z]) => {
        const p = new THREE.Group();
        const body = sphere(0.14, pink, 0, 0.14, 0, 14);
        body.scale.set(1.1, 1, 1);
        p.add(body);
        p.add(sphere(0.1, pink, 0, 0.27, 0.06, 12));
        const snout = cyl(0.045, 0.045, 0.04, pink2, 0, 0.26, 0.15, 10);
        snout.rotation.x = Math.PI / 2;
        p.add(snout);
        for (const ex of [-0.05, 0.05]) {
          p.add(sphere(0.012, M('#3a2a2a'), ex, 0.3, 0.14, 6));
          const ear = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.06, 8), pink2);
          ear.position.set(ex * 1.4, 0.36, 0.03);
          p.add(ear);
        }
        p.position.set(x, 0, z);
        p.rotation.y = -x * 2;
        g.add(p);
      });
      break;
    }
    // 窗台上睡觉的猫
    case 'cat': {
      const fur = F('#8c8580');
      const white = F('#f2eee8');
      const body = sphere(0.16, fur, 0, 0.1, 0, 14);
      body.scale.set(1.4, 0.6, 0.9);
      g.add(body);
      g.add(sphere(0.09, white, 0.18, 0.1, 0.05, 12));
      g.add(sphere(0.085, fur, 0.18, 0.15, 0.02, 12));
      for (const z of [-0.03, 0.06]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.06, 6), fur);
        ear.position.set(0.2, 0.23, z);
        g.add(ear);
      }
      const tail = cyl(0.03, 0.03, 0.3, fur, -0.1, 0.06, 0.14, 8);
      tail.rotation.set(0, 0.6, Math.PI / 2);
      g.add(tail);
      break;
    }
    // 藤编篮（叠着毯子）
    case 'basket': {
      g.add(cyl(0.22, 0.18, 0.26, W('#c29a5e'), 0, 0.13, 0, 16));
      g.add(cyl(0.2, 0.2, 0.06, new THREE.MeshStandardMaterial({ map: knitTexture(), roughness: 1 }), 0, 0.27, 0, 16));
      break;
    }
    case 'stool': {
      const wood = W('#9a6436');
      g.add(cyl(0.18, 0.18, 0.05, wood, 0, 0.5, 0, 18));
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const leg = cyl(0.025, 0.025, 0.5, wood, Math.cos(a) * 0.12, 0.25, Math.sin(a) * 0.12, 6);
        leg.rotation.set(Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12);
        g.add(leg);
      }
      break;
    }
    case 'pillow':
      g.add(box(0.9, 0.12, 0.35, M('#ffffff'), 0, 0.54, 0.05));
      break;
    case 'wallshelf': {
      g.add(box(1.4, 0.04, 0.26, W('#a8723f'), 0, 0, 0));
      const cols = ['#e45b5b', '#4f8fe0', '#f2c140', '#5dbb73'];
      for (let i = 0; i < 7; i++) g.add(box(0.07, 0.22 + (i % 3) * 0.03, 0.18, M(cols[i % 4]), -0.5 + i * 0.09, 0.13, 0));
      g.add(cyl(0.08, 0.06, 0.14, M('#c4673f'), 0.45, 0.09, 0, 10));
      g.add(sphere(0.1, M('#4caf50'), 0.45, 0.22, 0, 10));
      break;
    }
    case 'desklamp': {
      g.add(cyl(0.09, 0.1, 0.03, M('#333'), 0, 0.015, 0, 12));
      const arm = cyl(0.012, 0.012, 0.36, M('#333'), 0, 0.2, 0, 6);
      arm.rotation.z = 0.25;
      g.add(arm);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.14, 14, 1, true), M('#ffd25a', { extra: { emissive: '#ffcc55', emissiveIntensity: 0.6, side: THREE.DoubleSide } }));
      shade.position.set(-0.05, 0.38, 0);
      shade.userData.lamp = true;
      g.add(shade);
      break;
    }
    case 'chair': {
      const wood = W('#b07a46');
      g.add(box(0.42, 0.05, 0.42, wood, 0, 0.45, 0));
      g.add(box(0.42, 0.42, 0.04, wood, 0, 0.68, -0.19));
      for (const x of [-0.18, 0.18]) for (const z of [-0.18, 0.18]) g.add(box(0.04, 0.45, 0.04, wood, x, 0.225, z));
      break;
    }
    case 'armchairD':
      return makeFixture('armchair');
    case 'books': {
      const cols = ['#e45b5b', '#4f8fe0', '#f2c140'];
      for (let i = 0; i < 3; i++) {
        const b = box(0.32, 0.05, 0.24, M(cols[i]), 0, 0.025 + i * 0.05, 0);
        b.rotation.y = i * 0.2;
        g.add(b);
      }
      break;
    }
    case 'tv': {
      g.add(box(0.3, 0.03, 0.18, M('#222'), 0, 0.015, 0));
      g.add(box(0.05, 0.12, 0.04, M('#222'), 0, 0.08, 0));
      g.add(box(1.4, 0.8, 0.05, M('#1b1b1b', { r: 0.3 }), 0, 0.55, 0));
      g.add(box(1.32, 0.72, 0.01, M('#2c5a8a', { r: 0.2, extra: { emissive: '#3a78b8', emissiveIntensity: 0.35 } }), 0, 0.55, 0.03, false));
      break;
    }
    case 'cushions': {
      const mats = [new THREE.MeshStandardMaterial({ map: plaidTexture(), roughness: 0.9 }), new THREE.MeshStandardMaterial({ map: knitTexture(), roughness: 1 }), new THREE.MeshStandardMaterial({ map: floralTexture(), roughness: 0.95 })];
      [-0.7, 0, 0.7].forEach((x, i) => {
        const c = box(0.38, 0.36, 0.12, mats[i], x, 0.66, -0.22);
        c.rotation.x = -0.25;
        c.rotation.z = (i - 1) * 0.15;
        g.add(c);
      });
      break;
    }
    case 'floorlamp': {
      g.add(cyl(0.18, 0.2, 0.04, M('#8a6a3a', { m: 0.5, r: 0.4 }), 0, 0.02, 0, 14));
      g.add(cyl(0.02, 0.02, 1.5, M('#b08a4a', { m: 0.6, r: 0.35 }), 0, 0.77, 0, 8));
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 0.32, 18, 1, true), M('#fff1c8', { extra: { emissive: '#ffdd88', emissiveIntensity: 0.7, side: THREE.DoubleSide } }));
      shade.position.y = 1.55;
      shade.userData.lamp = true;
      g.add(shade);
      break;
    }
    case 'rug':
      return makeDecor({ kind: 'braidrug', r: d.round ? 1.0 : 0.95, oval: !d.round, tone: d.tone });
    case 'toys': {
      const cols = ['#e45b5b', '#4f8fe0', '#f2c140', '#5dbb73'];
      for (let i = 0; i < 4; i++) {
        const b = box(0.18, 0.18, 0.18, M(cols[i]), (i % 2) * 0.22 - 0.1, 0.09 + (i > 1 ? 0.18 : 0), 0);
        b.rotation.y = i * 0.4;
        g.add(b);
      }
      g.add(sphere(0.14, M('#ff8a3d'), 0.45, 0.14, 0.15, 14));
      break;
    }
  }
  return g;
}

// —— 指示物 ——
export function makeRing(radius = 0.8, color = '#ffd84a') {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.78, radius, 40),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.03;
  m.renderOrder = 5;
  return m;
}

export function thickDashedRect(w, h, color = '#ffffff', thick = 0.05, dash = 0.22, gap = 0.14) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false });
  const seg = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.floor(len / (dash + gap)));
    const step = len / n;
    const dx = (x1 - x0) / len;
    const dz = (z1 - z0) / len;
    for (let i = 0; i < n; i++) {
      const c = i * step + Math.min(dash, step * 0.7) / 2;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(dash, step * 0.7), thick), mat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = -Math.atan2(dz, dx);
      m.position.set(x0 + dx * c, 0, z0 + dz * c);
      g.add(m);
    }
  };
  seg(-w / 2, -h / 2, w / 2, -h / 2);
  seg(w / 2, -h / 2, w / 2, h / 2);
  seg(w / 2, h / 2, -w / 2, h / 2);
  seg(-w / 2, h / 2, -w / 2, -h / 2);
  g.userData.mat = mat;
  return g;
}

// —— 固定设施（表达房间用途；不可搬） ——
export function makeFixture(kind, def = null) {
  const k = def || FIXTURE_KINDS[kind];
  // 已装修房间里的陈设复用家具模型
  const asFurniture = { bedset: 'bed', sofaset: 'sofa', dining: 'table', bookshelf: 'shelf' }[kind];
  if (asFurniture) return makeFurniture(asFurniture);
  const g = new THREE.Group();
  const { w, d, h } = k;
  switch (kind) {
    case 'wardrobe': {
      const body = W('#c9935e');
      g.add(box(w, h, d, body, 0, h / 2, 0));
      g.add(box(0.02, h - 0.2, 0.02, M('#b89a70'), 0, h / 2, d / 2 + 0.01, false));
      for (const x of [-0.12, 0.12]) g.add(box(0.04, 0.22, 0.04, M('#7a5a3a'), x, h * 0.55, d / 2 + 0.03, false));
      g.add(box(w + 0.06, 0.06, d + 0.06, M('#d2b48a'), 0, h, 0));
      break;
    }
    case 'counter': {
      g.add(box(w, h - 0.06, d, W('#8ea2be'), 0, (h - 0.06) / 2, 0));
      g.add(box(w + 0.04, 0.06, d + 0.04, W('#b9804a'), 0, h - 0.03, 0));
      // 白色水槽与黄铜龙头、灶台
      g.add(box(0.62, 0.05, 0.42, M('#f4f2ee', { r: 0.3 }), -w / 4, h + 0.005, 0, false));
      const tap = cyl(0.02, 0.02, 0.28, M('#c9a25a', { m: 0.7, r: 0.3 }), -w / 4, h + 0.14, -0.2, 8);
      g.add(tap);
      g.add(box(0.62, 0.03, 0.46, M('#2d3035'), w / 4, h + 0.01, 0, false));
      for (const [x, z] of [[-0.15, -0.1], [0.15, -0.1], [-0.15, 0.12], [0.15, 0.12]]) g.add(cyl(0.075, 0.075, 0.015, M('#555b62'), w / 4 + x, h + 0.03, z, 14));
      const n = Math.max(2, Math.round(w / 0.6));
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + (i + 0.5) * (w / n);
        g.add(box(w / n - 0.06, h - 0.22, 0.02, W('#9fb1ca'), x, (h - 0.06) / 2, d / 2 + 0.01, false));
        g.add(box(0.08, 0.02, 0.03, M('#c9a25a', { m: 0.7, r: 0.3 }), x, h - 0.2, d / 2 + 0.03, false));
      }
      // 台面上的小物：砧板、罐子
      g.add(box(0.3, 0.02, 0.2, W('#b98a55'), w / 2 - 0.3, h + 0.01, -0.05));
      g.add(cyl(0.05, 0.05, 0.14, M('#e8e2d2'), w / 2 - 0.15, h + 0.07, -0.18, 10));
      break;
    }
    case 'fridge': {
      g.add(box(w, h, d, M('#f3ead6', { r: 0.45 }), 0, h / 2, 0));
      g.add(box(w - 0.04, 0.02, 0.02, M('#b9c6cf'), 0, h * 0.62, d / 2 + 0.01, false));
      g.add(box(0.04, 0.4, 0.04, M('#9aa4ad', { m: 0.5 }), w / 2 - 0.12, h * 0.78, d / 2 + 0.03, false));
      g.add(box(0.04, 0.3, 0.04, M('#9aa4ad', { m: 0.5 }), w / 2 - 0.12, h * 0.45, d / 2 + 0.03, false));
      break;
    }
    case 'shoecab': {
      g.add(box(w, h, d, W('#c08a54'), 0, h / 2, 0));
      g.add(box(w - 0.08, 0.02, 0.02, M('#a07c55'), 0, h / 2, d / 2 + 0.01, false));
      break;
    }
    case 'armchair': {
      const f = F('#8fa6c4');
      g.add(box(w, 0.4, d, f, 0, 0.25, 0));
      g.add(box(w, 0.5, 0.18, f, 0, 0.6, -d / 2 + 0.09));
      g.add(box(0.14, 0.3, d, f, -w / 2 + 0.07, 0.5, 0));
      g.add(box(0.14, 0.3, d, f, w / 2 - 0.07, 0.5, 0));
      break;
    }
    case 'oldcabinet': {
      g.add(box(w, h, d, M('#8d7a62'), 0, h / 2, 0));
      g.add(box(w - 0.1, h - 0.2, 0.02, M('#7a6650'), 0, h / 2, d / 2 + 0.01, false));
      g.add(box(w * 0.5, 0.25, d * 0.7, M('#b98a55'), -0.1, h + 0.12, 0));
      break;
    }
    case 'toybox': {
      g.add(box(w, h, d, M('#f2a65a'), 0, h / 2, 0));
      g.add(box(w + 0.04, 0.06, d + 0.04, M('#e0823a'), 0, h, 0));
      g.add(box(0.2, 0.12, 0.02, M('#ffffff'), 0, h * 0.6, d / 2 + 0.01, false));
      break;
    }
  }
  return g;
}

// —— 材料托盘（木栈板） ——
export function makePallet() {
  const g = new THREE.Group();
  const wood = W('#c99c62');
  const dark = W('#a67b45');
  for (const z of [-0.36, 0, 0.36]) g.add(box(1.4, 0.06, 0.18, wood, 0, 0.1, z));
  for (const x of [-0.6, 0, 0.6]) g.add(box(0.14, 0.08, 0.9, dark, x, 0.04, 0));
  return g;
}

// —— 门框（门洞两侧立柱 + 门楣） ——
export function makeDoorFrame(width, axis = 'x', h = 2.2, t = 0.3) {
  // axis 'x'：门在常量 x 的墙上（门洞沿 z）；axis 'z'：门在常量 z 的墙上（门洞沿 x）
  const g = new THREE.Group();
  const m = W('#9a6a40');
  g.add(box(t, h, 0.08, m, 0, h / 2, -width / 2 - 0.04));
  g.add(box(t, h, 0.08, m, 0, h / 2, width / 2 + 0.04));
  const lintel = box(t, 0.1, width + 0.16, m, 0, h, 0);
  lintel.userData.lintel = true;
  g.add(lintel);
  if (axis === 'z') g.rotation.y = Math.PI / 2;
  return g;
}

// —— 入户双开木门（带玻璃格），铰链在门洞两端，向院子方向打开、贴着外墙 ——
export function makeDoorLeaves(width, h = 2.1) {
  const g = new THREE.Group();
  const wood = W('#8a5a34');
  const glass = M('#cfe6f5', { r: 0.15, extra: { emissive: '#dff2ff', emissiveIntensity: 0.3 } });
  const lw = width / 2 - 0.02;
  for (const side of [-1, 1]) {
    const leaf = new THREE.Group();
    const panel = new THREE.Group();
    panel.add(box(0.05, h, lw, wood, 0, h / 2, 0));
    for (const [y, z] of [[0.66, -0.2], [0.66, 0.2], [0.3, -0.2], [0.3, 0.2]]) panel.add(box(0.06, 0.28, 0.3, glass, 0, h * 0.5 + y, z * (lw / 0.9), false));
    panel.add(box(0.07, 0.04, 0.04, M('#c9a25a', { m: 0.7, r: 0.3 }), 0.05, h * 0.48, -side * (lw / 2 - 0.1), false));
    panel.position.z = -side * (lw / 2);
    leaf.add(panel);
    leaf.position.z = side * (width / 2);
    leaf.rotation.y = -side * 2.95;
    g.add(leaf);
  }
  return g;
}

// —— 窗（贴在内墙面，朝 +x） ——
export function makeWindow(w = 1.4, h = 1.1) {
  // 贴在墙面上，朝向 +x（西墙内侧）；北墙使用时外部旋转
  const g = new THREE.Group();
  const fr = W('#a87644');
  const glass = M('#cfeaff', { r: 0.15, extra: { emissive: '#dff2ff', emissiveIntensity: 0.6 } });
  g.add(box(0.02, h, w, glass, 0, 0, 0, false));
  g.add(box(0.06, 0.08, w + 0.12, fr, 0.02, h / 2 + 0.04, 0, false));
  g.add(box(0.14, 0.08, w + 0.2, fr, 0.06, -h / 2 - 0.04, 0, false));
  g.add(box(0.06, h, 0.08, fr, 0.02, 0, -w / 2 - 0.02, false));
  g.add(box(0.06, h, 0.08, fr, 0.02, 0, w / 2 + 0.02, false));
  g.add(box(0.05, h, 0.05, fr, 0.02, 0, 0, false));
  g.add(box(0.05, 0.05, w, fr, 0.02, 0.1, 0, false));
  const cur = M('#f6efe0');
  for (const zs of [-1, 1]) {
    const c = box(0.05, h + 0.35, 0.32, cur, 0.08, 0.05, zs * (w / 2 + 0.14), false);
    g.add(c);
  }
  g.add(box(0.04, 0.04, w + 0.9, fr, 0.08, h / 2 + 0.24, 0, false));
  g.userData.glass = glass;
  return g;
}

// —— 任务小标记：要搬出去的旧物 / 要整理的家具 ——
const _markerTex = {};
export function markerTexture(kind) {
  if (_markerTex[kind]) return _markerTex[kind];
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const ctx = c.getContext('2d');
  const col = kind === 'trash' ? '#e2694f' : '#4f86c6';
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(48, 44, 38, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.arc(48, 44, 32, 0, Math.PI * 2);
  ctx.fill();
  // 小尖角指向下方
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(38, 78);
  ctx.lineTo(58, 78);
  ctx.lineTo(48, 92);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (kind === 'trash') {
    // 垃圾桶 + 外出箭头
    ctx.beginPath();
    ctx.moveTo(32, 32);
    ctx.lineTo(64, 32);
    ctx.moveTo(42, 32);
    ctx.lineTo(42, 26);
    ctx.lineTo(54, 26);
    ctx.lineTo(54, 32);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(35, 36);
    ctx.lineTo(38, 62);
    ctx.lineTo(58, 62);
    ctx.lineTo(61, 36);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(44, 42);
    ctx.lineTo(45, 56);
    ctx.moveTo(52, 42);
    ctx.lineTo(51, 56);
    ctx.stroke();
  } else {
    // 沙发轮廓 + 归位勾
    ctx.beginPath();
    ctx.moveTo(30, 52);
    ctx.lineTo(30, 40);
    ctx.lineTo(66, 40);
    ctx.lineTo(66, 52);
    ctx.moveTo(26, 46);
    ctx.lineTo(26, 58);
    ctx.lineTo(70, 58);
    ctx.lineTo(70, 46);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(38, 28);
    ctx.lineTo(46, 34);
    ctx.lineTo(60, 22);
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  _markerTex[kind] = t;
  return t;
}

export function makeMarker(kind) {
  // 屏幕空间固定大小，远近一致、不被墙挡住
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: markerTexture(kind), depthTest: false, transparent: true, sizeAttenuation: false }));
  s.scale.set(0.042, 0.042, 1);
  s.renderOrder = 20;
  return s;
}

// —— 投掷瞄准：抛物线虚点 + 落点圈 ——
export function makeAim() {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false });
  const dots = [];
  for (let i = 0; i < 12; i++) {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), mat);
    d.renderOrder = 15;
    g.add(d);
    dots.push(d);
  }
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.36, 28), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.renderOrder = 15;
  g.add(ring);
  g.userData = { dots, ring, mat };
  return g;
}

// —— 施工目标框（当前墙块/地格的轻量轮廓） ——
export function makeTargetFrame() {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false });
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    m.renderOrder = 6;
    g.add(m);
  }
  g.userData.mat = mat;
  // 设置为 w×h 的矩形框（本地 XY 平面）
  g.userData.setSize = (w, h, t = 0.05) => {
    const [top, bottom, left, right] = g.children;
    top.scale.set(w + t, t, 1);
    top.position.set(0, h / 2, 0);
    bottom.scale.set(w + t, t, 1);
    bottom.position.set(0, -h / 2, 0);
    left.scale.set(t, h + t, 1);
    left.position.set(-w / 2, 0, 0);
    right.scale.set(t, h + t, 1);
    right.position.set(w / 2, 0, 0);
  };
  return g;
}
