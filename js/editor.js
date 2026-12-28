import { dom, CFG, state } from './state.js';
import { heat } from './utils.js';
import { layoutNode } from './layout.js';
import { w2s } from './camera.js';
import { deleteNode } from './graph.js';
import { markDirty } from './storage.js';

export function openEditor(n, isNew) {
  const { editor } = dom;
  state.editing = n;
  state.editPrev = n.text;
  state.editIsNew = isNew;
  if (isNew) {
    n.text = '';
    layoutNode(n, 340);
  }
  editor.value = isNew ? '' : n.text;
  editor.placeholder = isNew ? 'Escribe una idea…' : '';
  editor.style.display = 'block';
  if (state.camT.k < 0.85) {
    state.camT.k = 1;
    state.camT.x = n.x;
    state.camT.y = n.y;
  }
  syncEditor();
  requestAnimationFrame(() => {
    editor.focus();
    if (!isNew) editor.select();
  });
}

export function syncEditor() {
  const { editor } = dom;
  const k = state.cam.k;
  const s = w2s(state.editing.x, state.editing.y);
  const fs = Math.max(11, CFG.FS * k);
  const padY = Math.max(4, (state.editing.h * k - fs * 1.25) / 2);
  editor.style.left = s.x + 'px';
  editor.style.top = s.y + 'px';
  editor.style.fontSize = fs + 'px';
  editor.style.width = Math.max(64, state.editing.w * k) + 'px';
  editor.style.padding = `${padY}px ${18 * k}px`;
}

export function closeEditor() {
  dom.editor.style.display = 'none';
  dom.editor.value = '';
  state.editing = null;
}

export function confirmEditor() {
  if (!state.editing) return;
  const n = state.editing;
  const prev = state.editPrev;
  const val = dom.editor.value.trim();
  closeEditor();
  if (val) n.text = val;
  else if (prev) n.text = prev;
  else {
    deleteNode(n);
    return;
  }
  layoutNode(n);
  heat(0.35);
  markDirty();
}

export function cancelEditor() {
  if (!state.editing) return;
  const n = state.editing;
  const prev = state.editPrev;
  const isNew = state.editIsNew;
  closeEditor();
  if (isNew && !prev) {
    deleteNode(n);
    return;
  }
  n.text = prev;
  layoutNode(n);
  markDirty();
}

export function initEditor() {
  const { editor } = dom;
  editor.addEventListener('input', () => {
    if (!state.editing) return;
    state.editing.text = editor.value;
    layoutNode(state.editing, 340);
  });
  editor.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      confirmEditor();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelEditor();
    }
  });
  editor.addEventListener('blur', () => {
    if (state.editing) confirmEditor();
  });
}
