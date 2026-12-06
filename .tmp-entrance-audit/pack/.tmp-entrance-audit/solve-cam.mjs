// 离线解机位：按 three.js 的投影公式算角色屏幕包围盒，再解出 D / lookX / lookY
const CHAR = { x: 1.52, z: -0.8, h: 2.12, r: 0.46 };

function project(Q, P, T, fov, W, H) {
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const z = norm(sub(P, T));
  const x = norm(cross([0, 1, 0], z));
  const y = cross(z, x);
  const v = sub(Q, P);
  const depth = -dot(v, z);
  if (depth <= 0.01) return null;
  const tanV = Math.tan((fov * Math.PI) / 360);
  const nx = dot(v, x) / depth / (tanV * (W / H));
  const ny = dot(v, y) / depth / tanV;
  return [(nx * 0.5 + 0.5) * W, (-ny * 0.5 + 0.5) * H];
}

function measure(P, T, fov, W, H, c) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const px = c.x + Math.cos(a) * c.r, pz = c.z + Math.sin(a) * c.r;
    for (const yy of [0, c.h * 0.5, c.h]) {
      const p = project([px, yy, pz], P, T, fov, W, H);
      if (!p) return null;
      x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]);
      y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]);
    }
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

export function solve({ fov = 31, camY = 1.06, azim = 0.16, hFrac, bottom, cx, W = 1920, H = 1080, c = CHAR, lookDist = 12 }) {
  const n = Math.hypot(azim, 1);
  const ux = azim / n, uz = 1 / n;
  let D = (c.h / (2 * Math.tan((fov * Math.PI) / 360) * hFrac)) * 1.0;
  let lx = c.x, ly = c.h * 0.5;
  const err = () => {
    const P = [c.x + ux * D, camY, c.z + uz * D];
    // 视点放在角色池后面 lookDist 处，保证看着角色所在方向
    const f = norm3([c.x + (lx - c.x) * 0.0 - P[0], ly - P[1], c.z - P[2]]);
    const T = [P[0] + f[0] * lookDist, P[1] + f[1] * lookDist, P[2] + f[2] * lookDist];
    const m = measure(P, T, fov, W, H, c);
    if (!m) return { e: 1e9, m, P, T };
    const targetH = hFrac * H;
    const ex = ((m.x0 + m.x1) / 2) - cx * W;
    const ey = m.y1 - bottom * H;
    const eh = m.h - targetH;
    return { e: Math.abs(eh) / targetH + Math.abs(ey) / H + Math.abs(ex) / W, m, P, T, eh, ey, ex };
  };
  function norm3(a) { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  // 直接调 look 点位置（lx/ly），视点距离固定 lookDist：
  // 通过 look 点水平/垂直偏移来控制角色在画面里的位置
  const build = () => {
    const P = [c.x + ux * D, camY, c.z + uz * D];
    return { P, T: [lx, ly, c.z - lookDist] };
  };
  let best = null;
  for (let step = 0; step < 60; step++) {
    const { P, T } = build();
    const m = measure(P, T, fov, W, H, c);
    if (!m) { D *= 1.05; continue; }
    const targetH = hFrac * H;
    const dH = (targetH - m.h) / targetH;
    const dY = (m.y1 - bottom * H) / H;
    const dX = (((m.x0 + m.x1) / 2) - cx * W) / W;
    const gain = 0.7;
    D *= 1 - dH * gain * 1.2;
    ly += dY * 2 * D * Math.tan((fov * Math.PI) / 360) * gain * -1;
    lx += dX * 2 * D * Math.tan((fov * Math.PI) / 360) * (W / H) * gain;
    best = { P, T, m, dH, dY, dX };
    if (Math.abs(dH) < 0.002 && Math.abs(dY) < 0.002 && Math.abs(dX) < 0.002) break;
  }
  return best;
}

const menu = solve({ fov: 31, camY: 1.0, azim: -0.08, hFrac: 0.66, bottom: 0.9, cx: 0.5 });
console.log('menu', JSON.stringify({
  pos: menu.P.map((v) => +v.toFixed(2)), look: menu.T.map((v) => +v.toFixed(2)),
  box: Object.fromEntries(Object.entries(menu.m).map(([k, v]) => [k, Math.round(v)])),
}));
const sel = solve({ fov: 31, camY: 1.15, azim: 0.1, hFrac: 0.78, bottom: 0.92, cx: 0.52, c: { x: 0.55, z: 1.0, h: 2.12, r: 0.46 } });
console.log('select', JSON.stringify({
  pos: sel.P.map((v) => +v.toFixed(2)), look: sel.T.map((v) => +v.toFixed(2)),
  box: Object.fromEntries(Object.entries(sel.m).map(([k, v]) => [k, Math.round(v)])),
}));

