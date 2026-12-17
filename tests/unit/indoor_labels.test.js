import { describe, it, expect } from 'vitest';
import {
  mercatorXY,
  projectPoint,
  leftmostCorner,
  spreadLabels,
  createLevelLabelsLayer,
} from '../../www/indoor_labels.js';

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function fakeMap(zoom = 17) {
  const container = document.createElement('div');
  const canvas = document.createElement('canvas');
  Object.defineProperty(canvas, 'clientWidth', { value: 200 });
  Object.defineProperty(canvas, 'clientHeight', { value: 100 });
  let repaints = 0;
  return {
    container,
    get repaints() {
      return repaints;
    },
    getCanvasContainer: () => container,
    getCanvas: () => canvas,
    getZoom: () => zoom,
    triggerRepaint: () => {
      repaints += 1;
    },
  };
}

describe('étiquettes de niveau', () => {
  it('coordonnées Web Mercator', () => {
    expect(mercatorXY(0, 0)).toEqual([0.5, 0.5]);
    const [x, y] = mercatorXY(180, 0);
    expect(x).toBe(1);
    expect(y).toBeCloseTo(0.5);
    expect(mercatorXY(0, 60)[1]).toBeLessThan(0.5);
  });

  it('projection écran et points derrière la caméra', () => {
    expect(projectPoint(IDENTITY, 0, 0, 0, 200, 100)).toEqual([100, 50]);
    expect(projectPoint(IDENTITY, 1, 1, 0, 200, 100)).toEqual([200, 0]);
    const behind = [...IDENTITY];
    behind[15] = -1;
    expect(projectPoint(behind, 0, 0, 0, 200, 100)).toBeNull();
  });

  it('écart minimal entre pastilles empilées', () => {
    expect(spreadLabels([[10, 100], [10, 95], null, [10, 40]], 20)).toEqual([
      [10, 100],
      [10, 80],
      null,
      [10, 40],
    ]);
  });

  it('le coin le plus à gauche à l’écran sert d’ancre', () => {
    const corner = leftmostCorner(IDENTITY, [-10, -10, 10, 10], 200, 100);
    expect(corner.lng).toBe(-10);
  });

  it('crée une pastille par niveau, les retire et ne redessine pas sans changement', () => {
    const layer = createLevelLabelsLayer();
    const map = fakeMap();
    layer.onAdd(map);
    const items = [
      { level: -2, text: 'N-2', z: 0.3 },
      { level: -1, text: 'N-1', z: 3.3 },
    ];
    layer.setLabels(items, [4.35, 50.85, 4.36, 50.86]);
    const labels = () => [...map.container.querySelectorAll('.indoor-level-label')];
    expect(labels().map((el) => el.textContent)).toEqual(['N-2', 'N-1']);
    const before = map.repaints;
    layer.setLabels(items, [4.35, 50.85, 4.36, 50.86]);
    expect(map.repaints).toBe(before);
    layer.render(null, IDENTITY);
    expect(labels().every((el) => el.style.display === 'block')).toBe(true);
    layer.setLabels([items[1]], [4.35, 50.85, 4.36, 50.86]);
    expect(labels().map((el) => el.textContent)).toEqual(['N-1']);
    layer.setLabels([], null);
    layer.render(null, IDENTITY);
    expect(labels().every((el) => el.style.display === 'none')).toBe(true);
    layer.onRemove();
    expect(map.container.children.length).toBe(0);
  });

  it('masquées sous le zoom minimal', () => {
    const layer = createLevelLabelsLayer({ minzoom: 18 });
    const map = fakeMap(16);
    layer.onAdd(map);
    layer.setLabels([{ level: -1, text: 'N-1', z: 0.3 }], [0, 0, 1, 1]);
    layer.render(null, IDENTITY);
    expect(map.container.querySelector('.indoor-level-label').style.display).toBe('none');
  });
});
