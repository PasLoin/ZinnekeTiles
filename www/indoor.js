export const INDOOR_MODES = ['off', 'above', 'below', 'select'];

export const BUILDING_LAYERS = {
  flat: ['buildings-fill', 'buildings-outline'],
  extruded: ['buildings-3d', 'building-parts-3d'],
};

export const DIMMED_OPACITY = 0.25;

const NUM = (field) => ['to-number', ['get', field], 0];

export const ARROW_THICKNESS = 0.12;

export const KIND_BIAS = {
  pedestrian: 0.05,
  area: 0.05,
  corridor: 0.1,
  footway: 0.1,
  steps: 0.15,
  escalator: 0.15,
};

export const GHOST_OPACITY = 0.35;

export const SHADE_COLOR = '#1f1d2b';

export const SHADE_STRENGTH = 0.3;

export function kindBias() {
  const expr = ['match', ['get', 'kind']];
  for (const kind of Object.keys(KIND_BIAS).sort()) expr.push(kind, KIND_BIAS[kind]);
  expr.push(0);
  return expr;
}

const VALUE = (field) =>
  field === 'top'
    ? ['to-number', ['coalesce', ['get', 'z_top'], ['get', 'level_max']], 0]
    : NUM(field);

export function levelValues(levelsDoc) {
  const levels = levelsDoc && Array.isArray(levelsDoc.levels) ? levelsDoc.levels : [];
  return levels
    .map((entry) => Number(typeof entry === 'object' ? entry.level : entry))
    .filter((v) => Number.isFinite(v))
    .sort((a, b) => a - b);
}

export function levelWindow(mode, selected, available) {
  if (mode === 'above') return { lo: 0, hi: 99, offset: 0 };
  if (mode === 'below') {
    const below = (available || []).filter((v) => v < 0);
    if (!below.length) return null;
    const lo = Math.min(...below);
    return { lo, hi: Math.max(...below), offset: lo };
  }
  if (mode === 'select') {
    const values = [...(selected || [])].map(Number).filter(Number.isFinite);
    if (!values.length) return null;
    const lo = Math.min(...values);
    return { lo, hi: Math.max(...values), offset: lo };
  }
  return null;
}

export function levelFilter(mode, selected) {
  if (mode === 'above') return ['>=', NUM('level_max'), 0];
  if (mode === 'below') return ['<', NUM('level_min'), 0];
  if (mode === 'select') {
    const values = [...(selected || [])]
      .map(Number)
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    if (!values.length) return ['==', 1, 0];
    return [
      'any',
      ...values.map((v) => ['all', ['<=', NUM('level_min'), v], ['>=', NUM('level_max'), v]]),
    ];
  }
  return ['==', 1, 0];
}

export function levelExpr(field, win, levelHeight) {
  const clamped = ['max', win.lo, ['min', win.hi, VALUE(field)]];
  return ['*', ['-', clamped, win.offset], levelHeight];
}

export function indoorPaint(extrusion, win, settings) {
  const h = settings.level_height;
  const top = levelExpr('top', win, h);
  if (extrusion === 'arrow') {
    const lifted = ['+', top, Math.round((settings.slab + KIND_BIAS.escalator) * 1000) / 1000];
    return {
      'fill-extrusion-base': lifted,
      'fill-extrusion-height': ['+', lifted, ARROW_THICKNESS],
    };
  }
  if (extrusion === 'slab') {
    const bias = kindBias();
    return {
      'fill-extrusion-base': ['+', levelExpr('level_min', win, h), bias],
      'fill-extrusion-height': ['+', top, ['+', bias, settings.slab]],
    };
  }
  const extra = Math.round(h * settings.volume_ratio * 1000) / 1000;
  return {
    'fill-extrusion-base': levelExpr('level_min', win, h),
    'fill-extrusion-height': ['+', top, extra],
  };
}

export function buildingsState({ is3d, buildingsOn, window: win, isolated = false }) {
  const exploded = !!win && win.offset !== 0;
  const flat = buildingsOn && (!is3d || isolated);
  const extruded = buildingsOn && is3d && !exploded && !isolated;
  const visibility = {};
  for (const id of BUILDING_LAYERS.flat) visibility[id] = flat ? 'visible' : 'none';
  for (const id of BUILDING_LAYERS.extruded) visibility[id] = extruded ? 'visible' : 'none';
  return { visibility, dimmed: extruded && !!win, ghost: flat && is3d && isolated };
}

export function shownLevels(mode, selected, win, levels) {
  if (!win) return [];
  const picked = mode === 'select' ? new Set([...(selected || [])].map(Number)) : null;
  return [...new Set((levels || []).map(Number))]
    .filter((v) => Number.isFinite(v) && v >= win.lo && v <= win.hi)
    .filter((v) => !picked || picked.has(v))
    .sort((a, b) => a - b);
}

export function levelShade(color, shown) {
  if (!shown || shown.length < 2) return color;
  const lo = shown[0];
  const hi = shown[shown.length - 1];
  const clamped = ['max', lo, ['min', hi, VALUE('top')]];
  const t = ['/', ['-', clamped, lo], hi - lo];
  const k = Math.round(((1 - SHADE_STRENGTH) / SHADE_STRENGTH) * 1000) / 1000;
  return ['interpolate', ['linear'], t, -k, SHADE_COLOR, 1, color];
}

export function levelTag(value) {
  if (value === 0) return 'N0';
  return value > 0 ? `N+${value}` : `N${value}`;
}

export function levelLabelItems(win, shown, settings) {
  if (!win) return [];
  return (shown || []).map((level) => ({
    level,
    text: levelTag(level),
    z: (level - win.offset) * settings.level_height + settings.slab,
  }));
}

export function indoorNote(mode, win, isolated = false) {
  if (mode === 'off') return '';
  if (!win)
    return mode === 'select' ? 'Cochez un ou plusieurs niveaux.' : 'Aucun niveau dans cette vue.';
  if (isolated)
    return `Vue isolée : le niveau ${win.lo} est posé au sol, seule l\u2019emprise des bâtiments reste affichée.`;
  if (win.offset !== 0)
    return `Vue éclatée : le niveau ${win.lo} est posé au sol, bâtiments 3D masqués.`;
  return 'Bâtiments 3D atténués pour voir l\u2019intérieur.';
}

export function lazyLayersOf(lazy, group) {
  return ((lazy && lazy.layers) || []).filter(
    (layer) => (layer.metadata || {})['brussels:group'] === group
  );
}

export function ensureLazyGroup(map, lazy, group, baseHref) {
  if (!lazy || !lazy.sources || !lazy.sources[group]) return false;
  if (map.getSource(group)) return false;
  const src = { ...lazy.sources[group] };
  if (src.url && src.url.endsWith('.pmtiles')) {
    src.url = 'pmtiles://' + new URL(src.url, baseHref).href;
  }
  map.addSource(group, src);
  const before = lazy.before && map.getLayer(lazy.before) ? lazy.before : undefined;
  for (const layer of lazyLayersOf(lazy, group)) {
    map.addLayer(JSON.parse(JSON.stringify(layer)), before);
  }
  return true;
}

export function featureLevels(props) {
  const lo = Number((props || {}).level_min);
  const hi = Number((props || {}).level_max ?? lo);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [];
  const a = Math.min(lo, hi);
  const b = Math.max(lo, hi);
  const out = new Set([a, b]);
  for (let z = Math.ceil(a); z <= Math.floor(b); z += 1) out.add(z);
  return [...out];
}

function eachCoord(coords, fn) {
  if (!Array.isArray(coords)) return;
  if (typeof coords[0] === 'number') {
    fn(coords);
    return;
  }
  for (const c of coords) eachCoord(c, fn);
}

export function geometryBbox(geometry) {
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  eachCoord(geometry && geometry.coordinates, ([x, y]) => {
    if (x < w) w = x;
    if (x > e) e = x;
    if (y < s) s = y;
    if (y > n) n = y;
  });
  return Number.isFinite(w) ? [w, s, e, n] : null;
}

export function bboxIntersection(a, b) {
  if (!bboxIntersects(a, b)) return null;
  return [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
}

export function levelsBbox(features, shown, bounds) {
  const wanted = new Set(shown || []);
  let out = null;
  for (const f of features || []) {
    if (!featureLevels(f.properties).some((v) => wanted.has(v))) continue;
    const box = bounds
      ? bboxIntersection(geometryBbox(f.geometry), bounds)
      : geometryBbox(f.geometry);
    if (!box) continue;
    out = out
      ? [
          Math.min(out[0], box[0]),
          Math.min(out[1], box[1]),
          Math.max(out[2], box[2]),
          Math.max(out[3], box[3]),
        ]
      : box;
  }
  return out;
}

export function bboxIntersects(a, b) {
  return !!a && !!b && a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

export function visibleLevels(features, bounds) {
  const out = new Set();
  for (const f of features || []) {
    if (bounds && !bboxIntersects(geometryBbox(f.geometry), bounds)) continue;
    for (const v of featureLevels(f.properties)) out.add(v);
  }
  return [...out].sort((a, b) => a - b);
}

export function sameLevels(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  return a.every((v, i) => v === b[i]);
}

export function panelLevels(available, selected) {
  const present = new Set(available || []);
  const all = new Set([...present, ...[...(selected || [])].map(Number).filter(Number.isFinite)]);
  return [...all].sort((a, b) => b - a).map((level) => ({ level, present: present.has(level) }));
}

export function levelLabel(value) {
  if (value === 0) return '0 · rez-de-chaussée';
  return value > 0 ? `+${value}` : `${value}`;
}

export const LEVEL_AWARE_SOURCES = ['poi', 'street_furniture'];

export function poiLevelFilter(mode, selected) {
  if (mode === 'above') return ['>=', NUM('level_max'), 0];
  if (mode === 'below') return ['<', NUM('level_min'), 0];
  if (mode === 'select') {
    const values = [...(selected || [])].map(Number).filter(Number.isFinite);
    if (!values.length) return null;
    return ['all', ['!=', ['get', 'level_hint'], 'roof'], levelFilter('select', values)];
  }
  return null;
}

export function combineFilters(base, extra) {
  if (!extra) return base ?? null;
  if (!base) return extra;
  return ['all', base, extra];
}

export function levelAwareFilter(current, memo, extra) {
  const unchanged =
    memo && JSON.stringify(current ?? null) === JSON.stringify(memo.applied ?? null);
  const base = unchanged ? memo.base : (current ?? null);
  return { base, applied: combineFilters(base, extra) };
}

export const ISOLATION_KEEP = new Set([
  'background',
  'indoor-level-labels',
  ...BUILDING_LAYERS.flat,
  ...BUILDING_LAYERS.extruded,
]);

export function isIsolated(mode, selected, win) {
  if (!win) return false;
  if (mode === 'below') return true;
  if (mode === 'select') return ![...(selected || [])].map(Number).includes(0);
  return false;
}

export function keepsInIsolation(layer) {
  if (!layer) return false;
  if (ISOLATION_KEEP.has(layer.id)) return true;
  if (LEVEL_AWARE_SOURCES.includes(layer.source)) return true;
  const group = (layer.metadata || {})['brussels:group'];
  return group === 'indoor' || group === 'building_parts';
}
