import { state } from './state.js';
import { persist } from './storage.js';

export function collide() {
  const pad = 16;
  const { nodes, dragNode } = state;
  for (let i = 0; i < nodes.length; i++) {
    const p = nodes[i];
    for (let j = i + 1; j < nodes.length; j++) {
      const q = nodes[j];
      const rx = (p.w + q.w) / 2 + pad;
      const ry = (p.h + q.h) / 2 + pad;
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      if (Math.abs(dx) > rx || Math.abs(dy) > ry) continue;
      const e = Math.hypot(dx / rx, dy / ry);
      if (e >= 1) continue;
      if (e < 1e-4) {
        q.x += (Math.random() - 0.5) * 4;
        q.y += (Math.random() - 0.5) * 4;
        continue;
      }
      const s = (1 - e) * 0.5;
      const mx = dx * s * 0.5;
      const my = dy * s * 0.5;
      if (p === dragNode) {
        q.x += dx * s;
        q.y += dy * s;
      } else if (q === dragNode) {
        p.x -= dx * s;
        p.y -= dy * s;
      } else {
        p.x -= mx;
        p.y -= my;
        q.x += mx;
        q.y += my;
      }
    }
  }
}

export function step() {
  const { nodes, links, dragNode } = state;
  if (state.alpha <= 0.002 && !dragNode) {
    if (state.simWasActive) {
      state.simWasActive = false;
      persist();
    }
    return;
  }
  const A = Math.max(state.alpha, dragNode ? 0.5 : 0);

  for (const l of links) {
    const dx = l.t.x - l.s.x;
    const dy = l.t.y - l.s.y;
    const d = Math.hypot(dx, dy) || 1e-4;
    const L = 90 + (l.s.w + l.t.w) / 2;
    const f = (d - L) * 0.028 * Math.min(1, A * 1.6);
    const fx = (dx / d) * f;
    const fy = (dy / d) * f;
    if (l.s !== dragNode) {
      l.s.vx += fx;
      l.s.vy += fy;
    }
    if (l.t !== dragNode) {
      l.t.vx -= fx;
      l.t.vy -= fy;
    }
  }

  const REP = 15000;
  const CUT2 = 760 * 760;
  for (let i = 0; i < nodes.length; i++) {
    const p = nodes[i];
    for (let j = i + 1; j < nodes.length; j++) {
      const q = nodes[j];
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > CUT2) continue;
      const d = Math.sqrt(d2) || 1e-4;
      let f = (REP * A) / d2;
      if (f > 7) f = 7;
      const fx = (dx / d) * f;
      const fy = (dy / d) * f;
      if (q !== dragNode) {
        q.vx += fx;
        q.vy += fy;
      }
      if (p !== dragNode) {
        p.vx -= fx;
        p.vy -= fy;
      }
    }
  }

  for (const n of nodes) {
    if (n === dragNode) continue;
    n.vx -= n.x * 0.0022 * A;
    n.vy -= n.y * 0.0022 * A;
  }

  for (const n of nodes) {
    if (n === dragNode) {
      n.vx = 0;
      n.vy = 0;
      continue;
    }
    n.vx *= 0.6;
    n.vy *= 0.6;
    const v = Math.hypot(n.vx, n.vy);
    if (v > 11) {
      n.vx *= 11 / v;
      n.vy *= 11 / v;
    }
    n.x += n.vx;
    n.y += n.vy;
  }

  for (let it = 0; it < 2; it++) collide();
  state.alpha *= 0.988;
  if (state.alpha < 0.002) state.alpha = 0;
  state.simWasActive = true;
}
