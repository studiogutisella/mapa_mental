import { dom, CFG, state } from './state.js';
import { easeOutCubic, easeOutBack } from './utils.js';

export function markDirty() {
  state.dirty = true;
}

function capsulePath(x, y, w, h, r) {
  const { ctx } = dom;
  ctx.beginPath();
  if (ctx.roundRect) {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawGrid() {
  const { ctx } = dom;
  const { cam, W, H, dpr } = state;
  let s = 44;
  while (s * cam.k < 26) s *= 2;
  const k = cam.k;
  const x0 = Math.floor((cam.x - W / (2 * k)) / s) * s;
  const x1 = cam.x + W / (2 * k);
  const y0 = Math.floor((cam.y - H / (2 * k)) / s) * s;
  const y1 = cam.y + H / (2 * k);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#1a1a1f';
  for (let x = x0; x <= x1; x += s) {
    for (let y = y0; y <= y1; y += s) {
      const sx = (x - cam.x) * k + W / 2;
      const sy = (y - cam.y) * k + H / 2;
      ctx.fillRect(sx - 0.6, sy - 0.6, 1.2, 1.2);
    }
  }
}

function drawGhosts(now) {
  const { ctx } = dom;
  const { ghosts, cam } = state;
  for (let i = ghosts.length - 1; i >= 0; i--) {
    const g = ghosts[i];
    const t = (now - g.t0) / 260;
    if (t >= 1) {
      ghosts.splice(i, 1);
      continue;
    }
    ctx.globalAlpha = (1 - t) * 0.8;
    ctx.strokeStyle = CFG.LINK_C;
    ctx.lineWidth = 1 / cam.k;
    ctx.beginPath();
    for (const L of g.links) {
      ctx.moveTo(L.x1, L.y1);
      ctx.lineTo(L.x2, L.y2);
    }
    ctx.stroke();
    const sc = 1 - 0.15 * t;
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.scale(sc, sc);
    capsulePath(-g.w / 2, -g.h / 2, g.w, g.h, g.h / 2);
    ctx.fillStyle = CFG.NODE_BG;
    ctx.fill();
    ctx.strokeStyle = CFG.NODE_STROKE;
    ctx.stroke();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

export function ctxBtnPos(n, type) {
  const k = state.cam.k;
  const off = 24 / k;
  return type === 'add'
    ? { x: n.x + n.w / 2 + off, y: n.y, r: 10 / k }
    : { x: n.x - n.w / 2 - off, y: n.y, r: 10 / k };
}

function drawBtn(n, type, now, seen) {
  if (!n) return;
  const { ctx } = dom;
  const { cam, ctxAnim, hoverBtn } = state;
  const key = type + n.id;
  seen.add(key);
  let t0 = ctxAnim.get(key);
  if (t0 == null) {
    t0 = now;
    ctxAnim.set(key, t0);
  }
  const t = Math.min(1, (now - t0) / 230);
  const p = easeOutBack(t);
  const { x, y, r } = ctxBtnPos(n, type);
  const active = hoverBtn && hoverBtn.node === n && hoverBtn.type === type;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(p, p);
  ctx.globalAlpha = t;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, 7);
  ctx.fillStyle = active ? '#2b2b33' : '#232329';
  ctx.fill();
  ctx.lineWidth = 1.2 / cam.k;
  ctx.strokeStyle =
    type === 'add'
      ? active
        ? CFG.ACCENT
        : 'rgba(211,165,87,.55)'
      : active
        ? '#8a8a94'
        : '#3d3d46';
  ctx.stroke();
  ctx.strokeStyle = type === 'add' ? CFG.ACCENT : '#9a9aa4';
  ctx.lineWidth = 1.6 / cam.k;
  ctx.lineCap = 'round';
  const a = 4.2 / cam.k;
  ctx.beginPath();
  ctx.moveTo(-a, 0);
  ctx.lineTo(a, 0);
  if (type === 'add') {
    ctx.moveTo(0, -a);
    ctx.lineTo(0, a);
  }
  ctx.stroke();
  ctx.restore();
}

function drawCtxButtons(now) {
  const { editing, ctxAnim, linkDrag, hoverNode, selected } = state;
  if (editing) {
    ctxAnim.clear();
    return;
  }
  const seen = new Set();
  const plus = linkDrag ? linkDrag.source : hoverNode || selected;
  const del = selected && !linkDrag ? selected : null;
  drawBtn(plus, 'add', now, seen);
  drawBtn(del, 'del', now, seen);
  for (const key of ctxAnim.keys()) {
    if (!seen.has(key)) ctxAnim.delete(key);
  }
}

export function draw(now) {
  const { ctx } = dom;
  const { cam, W, H, dpr, links, nodes, linkDrag, hoverNode, selected, linkDrop, editing } = state;
  const k = cam.k;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = CFG.BG;
  ctx.fillRect(0, 0, W, H);
  drawGrid();
  ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W / 2 - cam.x * k), dpr * (H / 2 - cam.y * k));

  const hi = linkDrag ? linkDrag.source : hoverNode || selected;
  ctx.lineWidth = 1 / k;
  ctx.lineCap = 'round';
  const anim = [];
  const fresh = [];
  ctx.strokeStyle = CFG.LINK_C;
  ctx.beginPath();
  for (const l of links) {
    if (l.born && now - l.born < 320) {
      anim.push(l);
      continue;
    }
    if (l.s === hi || l.t === hi) {
      fresh.push(l);
      continue;
    }
    ctx.moveTo(l.s.x, l.s.y);
    ctx.lineTo(l.t.x, l.t.y);
  }
  ctx.stroke();
  ctx.strokeStyle = CFG.LINK_HI;
  ctx.beginPath();
  for (const l of fresh) {
    ctx.moveTo(l.s.x, l.s.y);
    ctx.lineTo(l.t.x, l.t.y);
  }
  ctx.stroke();
  for (const l of anim) {
    ctx.globalAlpha = easeOutCubic((now - l.born) / 320);
    ctx.strokeStyle = CFG.LINK_C;
    ctx.beginPath();
    ctx.moveTo(l.s.x, l.s.y);
    ctx.lineTo(l.t.x, l.t.y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  drawGhosts(now);

  for (const n of nodes) {
    const sc = n.born ? easeOutBack(Math.min(1, (now - n.born) / 320)) : 1;
    ctx.save();
    ctx.translate(n.x, n.y);
    if (sc !== 1) ctx.scale(sc, sc);
    const hovered = n === hoverNode;
    const sel = n === selected;
    const drop = linkDrop === n;
    capsulePath(-n.w / 2, -n.h / 2, n.w, n.h, n.h / 2);
    ctx.fillStyle = CFG.NODE_BG;
    ctx.fill();
    ctx.lineWidth = (sel ? 1.6 : 1.1) / k;
    ctx.strokeStyle =
      drop || sel
        ? CFG.ACCENT
        : hovered
          ? CFG.NODE_STROKE_HOVER
          : n.isRoot
            ? '#42424c'
            : CFG.NODE_STROKE;
    ctx.stroke();
    if (sel) {
      ctx.save();
      ctx.setLineDash([5 / k, 6 / k]);
      ctx.lineDashOffset = -(now * 0.022) / k;
      ctx.strokeStyle = 'rgba(211,165,87,.55)';
      ctx.lineWidth = 1.1 / k;
      const R = 7 / k;
      capsulePath(-n.w / 2 - R, -n.h / 2 - R, n.w + 2 * R, n.h + 2 * R, (n.h + 2 * R) / 2);
      ctx.stroke();
      ctx.restore();
    }
    if (editing !== n && CFG.FS * k >= 4.5) {
      ctx.fillStyle = n.isRoot ? CFG.INK_ROOT : CFG.INK;
      ctx.font = `500 ${CFG.FS}px ${CFG.NODE_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (n.lines.length === 1) ctx.fillText(n.lines[0], 0, 0.5);
      else {
        ctx.fillText(n.lines[0], 0, -9);
        ctx.fillText(n.lines[1], 0, 9);
      }
    }
    ctx.restore();
  }

  if (linkDrag) {
    const s = linkDrag.source;
    ctx.save();
    ctx.strokeStyle = CFG.ACCENT;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 1.4 / k;
    ctx.setLineDash([6 / k, 5 / k]);
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(linkDrag.x, linkDrag.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(linkDrag.x, linkDrag.y, 3.5 / k, 0, 7);
    ctx.fillStyle = CFG.ACCENT;
    ctx.fill();
    ctx.restore();
  }

  drawCtxButtons(now);
}
