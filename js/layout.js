import { dom, CFG } from './state.js';

export function measure(s) {
  dom.ctx.font = `500 ${CFG.FS}px ${CFG.NODE_FONT}`;
  return dom.ctx.measureText(s).width;
}

export function truncateStr(s, maxW) {
  if (measure(s) <= maxW) return s;
  while (s.length > 1 && measure(s + '…') > maxW) s = s.slice(0, -1);
  return s + '…';
}

export function wrapText(text, maxW) {
  text = String(text || '').replace(/\s+/g, ' ').trim();
  if (!text) return [''];
  const words = [];
  for (const w of text.split(' ')) {
    if (!w) continue;
    if (measure(w) <= maxW) {
      words.push(w);
      continue;
    }
    let piece = '';
    for (const ch of w) {
      if (piece && measure(piece + ch) > maxW) {
        words.push(piece);
        piece = ch;
      } else {
        piece += ch;
      }
    }
    if (piece) words.push(piece);
  }
  const lines = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (!cur || measure(t) <= maxW) {
      cur = t;
      continue;
    }
    lines.push(cur);
    cur = w;
  }
  if (cur) lines.push(cur);
  if (lines.length > 2) return [lines[0], truncateStr(lines.slice(1).join(' '), maxW)];
  return lines;
}

export function layoutNode(n, maxW = 210) {
  n.lines = wrapText(n.text, maxW);
  let w = 0;
  for (const l of n.lines) w = Math.max(w, measure(l));
  n.w = Math.max(58, Math.ceil(w) + 38);
  n.h = n.lines.length > 1 ? 52 : 36;
}
