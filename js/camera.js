import { state } from './state.js';
import { clamp } from './utils.js';
import { markDirty } from './storage.js';

export function w2s(x, y) {
  return {
    x: (x - state.cam.x) * state.cam.k + state.W / 2,
    y: (y - state.cam.y) * state.cam.k + state.H / 2,
  };
}

export function s2w(x, y) {
  return {
    x: (x - state.W / 2) / state.cam.k + state.cam.x,
    y: (y - state.H / 2) / state.cam.k + state.cam.y,
  };
}

export function fitView() {
  const { nodes, camT, W, H } = state;
  if (!nodes.length) {
    camT.x = 0;
    camT.y = 0;
    camT.k = 1;
    return;
  }
  let x0 = 1e9;
  let y0 = 1e9;
  let x1 = -1e9;
  let y1 = -1e9;
  for (const n of nodes) {
    x0 = Math.min(x0, n.x - n.w / 2);
    x1 = Math.max(x1, n.x + n.w / 2);
    y0 = Math.min(y0, n.y - n.h / 2);
    y1 = Math.max(y1, n.y + n.h / 2);
  }
  const pad = 90;
  camT.k = clamp(Math.min(W / (x1 - x0 + pad * 2), H / (y1 - y0 + pad * 2)), 0.15, 1.4);
  camT.x = (x0 + x1) / 2;
  camT.y = (y0 + y1) / 2;
  markDirty();
}
