import { state } from './state.js';
import { uid, heat, toast, updateStats } from './utils.js';
import { layoutNode } from './layout.js';
import { s2w } from './camera.js';
import { ctxBtnPos } from './render.js';
import { markDirty } from './storage.js';
import { openEditor } from './editor.js';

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

export function pickNode(w, excl) {
  for (let i = state.nodes.length - 1; i >= 0; i--) {
    const n = state.nodes[i];
    if (n === excl) continue;
    if (Math.abs(w.x - n.x) <= n.w / 2 + 5 && Math.abs(w.y - n.y) <= n.h / 2 + 5) return n;
  }
  return null;
}

export function hitBtn(n, type, w) {
  const b = ctxBtnPos(n, type);
  return Math.hypot(w.x - b.x, w.y - b.y) <= b.r * 1.5;
}

export function pick(sx, sy) {
  if (!state.editing && !state.linkDrag) {
    const plus = state.hoverNode || state.selected;
    const w = s2w(sx, sy);
    if (plus && hitBtn(plus, 'add', w)) return { btn: 'add', node: plus };
    if (state.selected && hitBtn(state.selected, 'del', w)) return { btn: 'del', node: state.selected };
  }
  const n = pickNode(s2w(sx, sy), null);
  return n ? { node: n } : null;
}

export function createChildAt(parent, x, y) {
  const n = makeNode('', x, y, true);
  state.links.push(makeLink(parent, n, true));
  state.selected = n;
  heat(0.7);
  markDirty();
  updateStats();
  openEditor(n, true);
}

export function createChild(parent) {
  const c = centroid();
  const ang = Math.atan2(parent.y - c.y, parent.x - c.x) + (Math.random() * 1.2 - 0.6);
  const d = 150 + parent.w * 0.35;
  createChildAt(parent, parent.x + Math.cos(ang) * d, parent.y + Math.sin(ang) * d);
}

export function deleteNode(n) {
  if (!n) return;
  const inc = state.links.filter((l) => l.s === n || l.t === n);
  state.links = state.links.filter((l) => l.s !== n && l.t !== n);
  state.nodes = state.nodes.filter((m) => m !== n);
  state.ghosts.push({
    x: n.x,
    y: n.y,
    w: n.w,
    h: n.h,
    t0: performance.now(),
    links: inc.map((l) => ({ x1: l.s.x, y1: l.s.y, x2: l.t.x, y2: l.t.y })),
  });
  if (state.selected === n) state.selected = null;
  if (state.hoverNode === n) state.hoverNode = null;
  heat(0.4);
  markDirty();
  updateStats();
  if (!state.nodes.length) toast('Lienzo vacío — doble clic para crear un nodo', 'info');
}
