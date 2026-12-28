import { dom, state } from './state.js';
import { heat, updateStats } from './utils.js';
import { layoutNode } from './layout.js';
import { makeNode } from './graph.js';
import { step } from './physics.js';
import { fitView } from './camera.js';
import { draw } from './render.js';
import { syncEditor, initEditor } from './editor.js';
import { loadState, persist, initStorage } from './storage.js';
import { initInput } from './input.js';

function resize() {
  state.W = innerWidth;
  state.H = innerHeight;
  state.dpr = Math.min(2, window.devicePixelRatio || 1);
  dom.canvas.width = state.W * state.dpr;
  dom.canvas.height = state.H * state.dpr;
  dom.canvas.style.width = state.W + 'px';
  dom.canvas.style.height = state.H + 'px';
}

window.addEventListener('resize', resize);

let last = performance.now();
let acc = 0;

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const f = 1 - Math.exp(-dt * 11);
  state.cam.x += (state.camT.x - state.cam.x) * f;
  state.cam.y += (state.camT.y - state.cam.y) * f;
  state.cam.k += (state.camT.k - state.cam.k) * f;
  if (Math.abs(state.camT.k - state.cam.k) < 0.0005) state.cam.k = state.camT.k;
  acc += dt;
  let steps = 0;
  while (acc > 1 / 60 && steps < 3) {
    step();
    acc -= 1 / 60;
    steps++;
  }
  if (acc > 1 / 60) acc = 0;
  draw(now);
  if (state.editing) syncEditor();
  requestAnimationFrame(frame);
}

function seed() {
  makeNode('Idea Central', 0, 0, false).isRoot = true;
  heat(0.6);
}

resize();
initEditor();
initStorage();
initInput();

if (!loadState()) {
  seed();
  fitView();
  persist();
}
updateStats();
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => {
    for (const n of state.nodes) layoutNode(n);
  });
}
requestAnimationFrame(frame);
