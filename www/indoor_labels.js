import { mainMatrix, mercatorZScale } from './roofs.js';

export const LEVEL_LABELS_LAYER_ID = 'indoor-level-labels';

export const LABEL_GAP = 20;

export function spreadLabels(points, gap = LABEL_GAP) {
  const out = [];
  let previous = null;
  for (const p of points) {
    if (!p) {
      out.push(null);
      continue;
    }
    const y = previous === null ? p[1] : Math.min(p[1], previous - gap);
    out.push([p[0], y]);
    previous = y;
  }
  return out;
}

export function mercatorXY(lng, lat) {
  const x = (lng + 180) / 360;
  const s = Math.sin((lat * Math.PI) / 180);
  const y = 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
  return [x, y];
}

export function projectPoint(matrix, x, y, z, width, height) {
  const m = matrix;
  const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
  const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
  const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
  if (!(cw > 0)) return null;
  return [((cx / cw + 1) / 2) * width, ((1 - cy / cw) / 2) * height];
}

export function bboxCorners(bbox) {
  const [w, s, e, n] = bbox;
  return [
    [w, s],
    [w, n],
    [e, s],
    [e, n],
  ];
}

export function leftmostCorner(matrix, bbox, width, height) {
  let best = null;
  for (const [lng, lat] of bboxCorners(bbox)) {
    const [x, y] = mercatorXY(lng, lat);
    const p = projectPoint(matrix, x, y, 0, width, height);
    if (p && (!best || p[0] < best.screen[0])) best = { lng, lat, screen: p };
  }
  return best;
}

function styleLabel(el) {
  Object.assign(el.style, {
    position: 'absolute',
    left: '0',
    top: '0',
    padding: '1px 6px',
    borderRadius: '9px',
    background: 'rgba(31, 29, 43, 0.85)',
    color: '#fff',
    font: '600 11px/16px system-ui, sans-serif',
    whiteSpace: 'nowrap',
    pointerEvents: 'none',
    willChange: 'transform',
  });
}

export function createLevelLabelsLayer({ id = LEVEL_LABELS_LAYER_ID, minzoom = 15 } = {}) {
  let map = null;
  let root = null;
  let items = [];
  let bbox = null;
  let signature = '';
  const nodes = new Map();

  function sync() {
    if (!root) return;
    const wanted = new Set(items.map((item) => item.level));
    for (const [level, el] of nodes) {
      if (!wanted.has(level)) {
        el.remove();
        nodes.delete(level);
      }
    }
    for (const item of items) {
      let el = nodes.get(item.level);
      if (!el) {
        el = document.createElement('div');
        el.className = 'indoor-level-label';
        styleLabel(el);
        root.appendChild(el);
        nodes.set(item.level, el);
      }
      el.textContent = item.text;
    }
  }

  function hideAll() {
    for (const el of nodes.values()) el.style.display = 'none';
  }

  const layer = {
    id,
    type: 'custom',
    renderingMode: '3d',

    setLabels(nextItems, nextBbox) {
      const key = JSON.stringify([nextItems || [], nextBbox || null]);
      if (key === signature) return;
      signature = key;
      items = nextItems || [];
      bbox = nextBbox || null;
      sync();
      if (!items.length || !bbox) hideAll();
      if (map) map.triggerRepaint();
    },

    onAdd(m) {
      map = m;
      root = document.createElement('div');
      root.className = 'indoor-level-labels';
      Object.assign(root.style, {
        position: 'absolute',
        inset: '0',
        overflow: 'hidden',
        pointerEvents: 'none',
      });
      map.getCanvasContainer().appendChild(root);
      sync();
    },

    onRemove() {
      if (root) root.remove();
      nodes.clear();
      root = null;
      map = null;
    },

    render(gl, arg) {
      if (!root || !items.length || !bbox || map.getZoom() < minzoom) {
        hideAll();
        return;
      }
      const canvas = map.getCanvas();
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const matrix = mainMatrix(arg);
      const corner = leftmostCorner(matrix, bbox, width, height);
      if (!corner) {
        hideAll();
        return;
      }
      const [x, y] = mercatorXY(corner.lng, corner.lat);
      const zScale = mercatorZScale(corner.lat);
      const ordered = [...items].sort((a, b) => a.z - b.z);
      const points = spreadLabels(
        ordered.map((item) => projectPoint(matrix, x, y, item.z * zScale, width, height))
      );
      ordered.forEach((item, i) => {
        const el = nodes.get(item.level);
        if (!el) return;
        const p = points[i];
        if (!p) {
          el.style.display = 'none';
          return;
        }
        el.style.display = 'block';
        el.style.transform = `translate(${Math.round(p[0] + 6)}px, ${Math.round(p[1])}px) translateY(-50%)`;
      });
    },
  };
  return layer;
}
