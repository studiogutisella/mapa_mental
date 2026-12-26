/* =====================================================================
   REFERENCIAS DOM, CONSTANTES Y ESTADO COMPARTIDO
   ===================================================================== */
const canvas = document.getElementById('lienzo');

export const dom = {
  canvas,
  ctx: canvas.getContext('2d'),
  editor: document.getElementById('editor'),
  statsEl: document.getElementById('stats'),
  toastsEl: document.getElementById('toasts'),
  fileIn: document.getElementById('fileInput'),
};

export const CFG = {
  BG: '#101012',
  NODE_BG: '#1e1e24',
  NODE_STROKE: '#33333b',
  NODE_STROKE_HOVER: '#52525c',
  INK: '#d9d9de',
  INK_ROOT: '#f2f2f5',
  LINK_C: '#3a3a42',
  LINK_HI: '#70707c',
  ACCENT: '#d3a557',
  NODE_FONT: '"Space Grotesk","Segoe UI",sans-serif',
  FS: 13.5,
  LS_KEY: 'mapa-mental:v1',
};

export const state = {
  W: 0,
  H: 0,
  dpr: 1,
  nodes: [],
  links: [],
  ghosts: [],
  selected: null,
  hoverNode: null,
  hoverBtn: null,
  linkDrag: null,
  linkDrop: null,
  dragNode: null,
  editing: null,
  editPrev: '',
  editIsNew: false,
  alpha: 0,
  simWasActive: false,
  idSeq: 0,
  saveT: 0,
  cam: { x: 0, y: 0, k: 1 },
  camT: { x: 0, y: 0, k: 1 },
  ctxAnim: new Map(),
};
