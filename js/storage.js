import { dom, CFG, state } from './state.js';
import { heat, toast, updateStats } from './utils.js';
import { makeNode, makeLink } from './graph.js';
import { fitView } from './camera.js';
import { confirmEditor, cancelEditor } from './editor.js';

export function serialize() {
  return {
    v: 1,
    nodes: state.nodes.map((n) => ({
      id: n.id,
      text: n.text,
      x: +n.x.toFixed(1),
      y: +n.y.toFixed(1),
    })),
    links: state.links.map((l) => ({ s: l.s.id, t: l.t.id })),
    cam: {
      x: +state.camT.x.toFixed(1),
      y: +state.camT.y.toFixed(1),
      k: +state.camT.k.toFixed(3),
    },
  };
}

export function persist() {
  try {
    localStorage.setItem(CFG.LS_KEY, JSON.stringify(serialize()));
  } catch (_) {}
}

export function markDirty() {
  clearTimeout(state.saveT);
  state.saveT = setTimeout(persist, 700);
}

export function buildGraph(d, animate) {
  if (!d || !Array.isArray(d.nodes) || !d.nodes.length) {
    throw new Error('el archivo no contiene nodos válidos');
  }
  state.nodes = [];
  state.links = [];
  state.ghosts = [];
  state.selected = null;
  state.hoverNode = null;
  state.linkDrag = null;
  const byId = new Map();
  const R = Math.max(160, 40 * Math.sqrt(d.nodes.length));
  let hasPos = true;
  d.nodes.forEach((o, i) => {
    let x = o.x;
    let y = o.y;
    if (typeof x !== 'number' || typeof y !== 'number') {
      hasPos = false;
      const a = (i / d.nodes.length) * Math.PI * 2;
      x = Math.cos(a) * R;
      y = Math.sin(a) * R;
    }
    const n = makeNode(String(o.text ?? o.title ?? o.name ?? ''), x, y, animate);
    byId.set(o.id ?? n.id, n);
  });
  const rawLinks = d.links ?? d.connections ?? d.edges ?? [];
  for (const l of rawLinks) {
    const s = byId.get(l.source ?? l.s ?? l.from);
    const t = byId.get(l.target ?? l.t ?? l.to);
    if (s && t && s !== t) state.links.push(makeLink(s, t, animate));
  }
  updateStats();
  return hasPos;
}

export function loadState() {
  try {
    const raw = localStorage.getItem(CFG.LS_KEY);
    if (!raw) return false;
    const d = JSON.parse(raw);
    buildGraph(d, false);
    if (d.cam && typeof d.cam.k === 'number') {
      state.cam.x = state.camT.x = d.cam.x;
      state.cam.y = state.camT.y = d.cam.y;
      state.cam.k = state.camT.k = d.cam.k;
    } else {
      fitView();
    }
    return state.nodes.length > 0;
  } catch (_) {
    return false;
  }
}

export function exportJSON() {
  if (state.editing) confirmEditor();
  const data = {
    app: 'mapa-mental',
    version: 1,
    exportado: new Date().toISOString(),
    nodes: state.nodes.map((n) => ({
      id: n.id,
      text: n.text,
      x: Math.round(n.x),
      y: Math.round(n.y),
    })),
    links: state.links.map((l) => ({ source: l.s.id, target: l.t.id })),
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'mapa-mental-' + new Date().toISOString().slice(0, 10) + '.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(`Exportados ${state.nodes.length} nodos y ${state.links.length} enlaces`, 'ok');
}

export function importFile(file) {
  if (state.editing) cancelEditor();
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const d = JSON.parse(rd.result);
      const hasPos = buildGraph(d, true);
      heat(hasPos ? 0.3 : 1);
      fitView();
      persist();
      toast(`Importados ${state.nodes.length} nodos y ${state.links.length} enlaces`, 'ok');
    } catch (err) {
      toast('No se pudo importar: ' + err.message, 'err');
    }
  };
  rd.onerror = () => toast('No se pudo leer el archivo', 'err');
  rd.readAsText(file);
}

export function initStorage() {
  document.getElementById('btnExport').addEventListener('click', exportJSON);
  document.getElementById('btnImport').addEventListener('click', () => dom.fileIn.click());
  document.getElementById('btnFit').addEventListener('click', fitView);
  dom.fileIn.addEventListener('change', () => {
    if (dom.fileIn.files && dom.fileIn.files[0]) importFile(dom.fileIn.files[0]);
    dom.fileIn.value = '';
  });
}
