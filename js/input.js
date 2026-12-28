import { dom, state } from './state.js';
import { clamp, heat, updateStats } from './utils.js';
import { s2w, fitView } from './camera.js';
import { makeNode, makeLink, pickNode, pick, createChildAt, createChild, deleteNode } from './graph.js';
import { openEditor, confirmEditor } from './editor.js';
import { markDirty } from './storage.js';

export function initInput() {
  const { canvas } = dom;
  let mode = null;
  let dragMoved = false;
  let dragOff = { x: 0, y: 0 };
  let moved = false;
  let lastPt = { x: 0, y: 0 };
  let downPos = { x: 0, y: 0 };
  let pinch = null;
  const pointers = new Map();

  function startPinch() {
    const [a, b] = [...pointers.values()];
    const w = s2w((a.x + b.x) / 2, (a.y + b.y) / 2);
    pinch = {
      d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)),
      k: state.cam.k,
      wx: w.x,
      wy: w.y,
    };
    state.dragNode = null;
    state.linkDrag = null;
    state.linkDrop = null;
  }

  function updatePinch() {
    const [a, b] = [...pointers.values()];
    const cx = (a.x + b.x) / 2;
    const cy = (a.y + b.y) / 2;
    const nk = clamp((pinch.k * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.d, 0.12, 3.5);
    state.camT.k = nk;
    state.camT.x = pinch.wx - (cx - state.W / 2) / nk;
    state.camT.y = pinch.wy - (cy - state.H / 2) / nk;
    state.cam.x = state.camT.x;
    state.cam.y = state.camT.y;
    state.cam.k = state.camT.k;
    markDirty();
  }

  function updateHover(sx, sy) {
    const hit = pick(sx, sy);
    state.hoverBtn = hit && hit.btn ? { node: hit.node, type: hit.btn } : null;
    if (hit && hit.node) state.hoverNode = hit.node;
    else if (hit && hit.btn) state.hoverNode = hit.node;
    else state.hoverNode = null;
    canvas.style.cursor = state.hoverBtn || state.hoverNode ? 'pointer' : 'grab';
  }

  function finishLinkDrag(sx, sy) {
    const ld = state.linkDrag;
    state.linkDrag = null;
    state.linkDrop = null;
    canvas.style.cursor = 'grab';
    if (!ld) return;
    const w = s2w(sx, sy);
    if (!ld.moved) {
      createChild(ld.source);
      return;
    }
    const target = pickNode(w, ld.source);
    if (target) {
      const dup = state.links.some(
        (l) => (l.s === ld.source && l.t === target) || (l.s === target && l.t === ld.source)
      );
      if (!dup) {
        state.links.push(makeLink(ld.source, target, true));
        heat(0.4);
        markDirty();
        updateStats();
      }
    } else {
      createChildAt(ld.source, w.x, w.y);
    }
  }

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (state.editing) confirmEditor();

    if (pointers.size === 2) {
      mode = 'pinch';
      startPinch();
      return;
    }
    if (pointers.size > 2) return;

    const sx = e.clientX;
    const sy = e.clientY;
    downPos = { x: sx, y: sy };
    lastPt = { x: sx, y: sy };
    moved = false;

    if (e.button === 1 || e.button === 2) {
      mode = 'pan';
      canvas.style.cursor = 'grabbing';
      return;
    }
    if (e.button !== 0) return;

    const hit = pick(sx, sy);
    if (hit && hit.btn === 'add') {
      mode = 'link';
      const w = s2w(sx, sy);
      state.linkDrag = { source: hit.node, x: w.x, y: w.y, moved: false };
      canvas.style.cursor = 'crosshair';
      return;
    }
    if (hit && hit.btn === 'del') {
      deleteNode(hit.node);
      mode = null;
      return;
    }
    if (hit && hit.node) {
      mode = 'node';
      state.dragNode = hit.node;
      dragMoved = false;
      const w = s2w(sx, sy);
      dragOff = { x: w.x - state.dragNode.x, y: w.y - state.dragNode.y };
      state.dragNode._vx = 0;
      state.dragNode._vy = 0;
      heat(0.5);
      return;
    }
    mode = 'pan';
    canvas.style.cursor = 'grabbing';
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (p) {
      p.x = e.clientX;
      p.y = e.clientY;
    }
    const sx = e.clientX;
    const sy = e.clientY;

    if (mode === 'pinch') {
      updatePinch();
      return;
    }

    if (mode === 'pan') {
      const dx = sx - lastPt.x;
      const dy = sy - lastPt.y;
      lastPt = { x: sx, y: sy };
      moved = moved || Math.hypot(sx - downPos.x, sy - downPos.y) > 3;
      state.camT.x -= dx / state.cam.k;
      state.camT.y -= dy / state.cam.k;
      state.cam.x = state.camT.x;
      state.cam.y = state.camT.y;
    } else if (mode === 'node' && state.dragNode) {
      const w = s2w(sx, sy);
      const nx = w.x - dragOff.x;
      const ny = w.y - dragOff.y;
      if (!dragMoved && Math.hypot(sx - downPos.x, sy - downPos.y) > 3) dragMoved = true;
      state.dragNode._vx = state.dragNode._vx * 0.6 + (nx - state.dragNode.x) * 0.55;
      state.dragNode._vy = state.dragNode._vy * 0.6 + (ny - state.dragNode.y) * 0.55;
      state.dragNode.x = nx;
      state.dragNode.y = ny;
      heat(0.5);
    } else if (mode === 'link' && state.linkDrag) {
      const w = s2w(sx, sy);
      state.linkDrag.x = w.x;
      state.linkDrag.y = w.y;
      state.linkDrag.moved = state.linkDrag.moved || Math.hypot(sx - downPos.x, sy - downPos.y) > 6;
      state.linkDrop = state.linkDrag.moved ? pickNode(w, state.linkDrag.source) : null;
      canvas.style.cursor = state.linkDrop ? 'pointer' : 'crosshair';
    } else {
      updateHover(sx, sy);
    }
  });

  function endPointer(e, cancelled) {
    pointers.delete(e.pointerId);
    if (mode === 'pinch') {
      if (pointers.size === 1) {
        const r = [...pointers.values()][0];
        lastPt = { x: r.x, y: r.y };
        moved = true;
        mode = 'pan';
      } else if (pointers.size === 0) {
        mode = null;
      }
      return;
    }
    if (cancelled) {
      mode = null;
      state.dragNode = null;
      state.linkDrag = null;
      state.linkDrop = null;
      canvas.style.cursor = 'grab';
      return;
    }
    if (mode === 'node' && state.dragNode) {
      if (dragMoved) {
        state.dragNode.vx = clamp(state.dragNode._vx, -12, 12);
        state.dragNode.vy = clamp(state.dragNode._vy, -12, 12);
        heat(0.45);
        markDirty();
      } else {
        state.selected = state.dragNode;
      }
      state.dragNode = null;
      mode = null;
      updateHover(e.clientX, e.clientY);
    } else if (mode === 'link') {
      finishLinkDrag(e.clientX, e.clientY);
      mode = null;
    } else if (mode === 'pan') {
      if (!moved && e.button === 0) state.selected = null;
      mode = null;
      canvas.style.cursor = 'grab';
      markDirty();
    } else {
      mode = null;
    }
  }

  canvas.addEventListener('pointerup', (e) => endPointer(e, false));
  canvas.addEventListener('pointercancel', (e) => endPointer(e, true));
  canvas.addEventListener('pointerleave', () => {
    if (!mode) {
      state.hoverNode = null;
      state.hoverBtn = null;
      canvas.style.cursor = 'grab';
    }
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const dy = e.deltaMode === 1 ? e.deltaY * 18 : e.deltaY;
      const nk = clamp(state.camT.k * Math.exp(-dy * 0.0013), 0.12, 3.5);
      const wx = (e.clientX - state.W / 2) / state.camT.k + state.camT.x;
      const wy = (e.clientY - state.H / 2) / state.camT.k + state.camT.y;
      state.camT.k = nk;
      state.camT.x = wx - (e.clientX - state.W / 2) / nk;
      state.camT.y = wy - (e.clientY - state.H / 2) / nk;
      markDirty();
    },
    { passive: false }
  );

  canvas.addEventListener('dblclick', (e) => {
    if (state.editing) return;
    const hit = pick(e.clientX, e.clientY);
    if (hit && hit.btn) return;
    if (hit && hit.node) {
      openEditor(hit.node, false);
      return;
    }
    const w = s2w(e.clientX, e.clientY);
    const n = makeNode('', w.x, w.y, true);
    state.selected = n;
    heat(0.3);
    markDirty();
    updateStats();
    openEditor(n, true);
  });

  window.addEventListener('keydown', (e) => {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    const k = e.key;
    if (k === 'Tab' || k === 'Insert') {
      if (state.selected) {
        e.preventDefault();
        createChild(state.selected);
      }
    } else if (k === 'Delete' || k === 'Backspace') {
      if (state.selected) {
        e.preventDefault();
        deleteNode(state.selected);
      }
    } else if (k === 'Enter') {
      if (state.selected && !state.editing) openEditor(state.selected, false);
    } else if (k === 'Escape') {
      state.selected = null;
    } else if (k === 'f' || k === 'F') {
      fitView();
    }
  });
}
