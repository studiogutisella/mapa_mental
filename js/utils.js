import { dom, state } from './state.js';

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const uid = () =>
  'n' + (++state.idSeq).toString(36) + Math.random().toString(36).slice(2, 6);

export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

export const easeOutBack = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

export const esc = (s) =>
  String(s).replace(/[&<>"]/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
  }[c]));

export function toast(msg, type = 'ok') {
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span class="dot ${type}"></span>${esc(msg)}`;
  dom.toastsEl.appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 350);
  }, 2600);
}

export function updateStats() {
  const nLen = state.nodes.length;
  const lLen = state.links.length;
  dom.statsEl.textContent =
    nLen + (nLen === 1 ? ' nodo' : ' nodos') +
    ' · ' + lLen + (lLen === 1 ? ' enlace' : ' enlaces');
}

export function heat(v) {
  state.alpha = Math.max(state.alpha, v);
}
