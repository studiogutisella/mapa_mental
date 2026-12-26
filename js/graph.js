import { state } from './state.js';
import { uid } from './utils.js';
import { layoutNode } from './layout.js';

export function makeNode(text, x, y, animate) {
  const n = {
    id: uid(),
    text: String(text ?? ''),
    x,
    y,
    vx: 0,
    vy: 0,
    _vx: 0,
    _vy: 0,
    born: animate ? performance.now() : 0,
  };
  layoutNode(n);
  state.nodes.push(n);
  return n;
}

export function makeLink(s, t, animate) {
  return { s, t, born: animate ? performance.now() : 0 };
}

export function centroid() {
  if (!state.nodes.length) return { x: 0, y: 0 };
  let x = 0;
  let y = 0;
  for (const n of state.nodes) {
    x += n.x;
    y += n.y;
  }
  return { x: x / state.nodes.length, y: y / state.nodes.length };
}
