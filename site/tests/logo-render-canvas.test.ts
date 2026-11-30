import { describe, it, expect } from 'vitest';
import type { LogoDefinition } from '../src/lib/logo/definition';
import type { Ring } from '../src/lib/logo/geometry';
import { drawLogo } from '../src/lib/logo/render-canvas';
import { renderSvg, type RenderOptions } from '../src/lib/logo/render-svg';
import type { LogoGeometry } from '../src/lib/logo/stroke';

type Call =
  | { args: number[]; name: 'lineTo' | 'moveTo' | 'rect' }
  | { args: []; name: 'beginPath' | 'closePath' | 'restore' | 'save' }
  | { args: [string]; name: 'fill' }
  | { args: [number]; name: 'alpha' }
  | { args: [string]; name: 'style' };

/**
 * A recording 2D context. happy-dom has no canvas, and node has none either,
 * so asserting on draw calls is the only way to test the rasterisation path.
 */
function recorder(): { calls: Call[]; context: CanvasRenderingContext2D } {
  const calls: Call[] = [];
  const context = {
    beginPath: () => calls.push({ args: [], name: 'beginPath' }),
    closePath: () => calls.push({ args: [], name: 'closePath' }),
    fill: (rule: string) => calls.push({ args: [rule], name: 'fill' }),
    lineTo: (x: number, y: number) => calls.push({ args: [x, y], name: 'lineTo' }),
    moveTo: (x: number, y: number) => calls.push({ args: [x, y], name: 'moveTo' }),
    rect: (x: number, y: number, w: number, h: number) =>
      calls.push({ args: [x, y, w, h], name: 'rect' }),
    restore: () => calls.push({ args: [], name: 'restore' }),
    save: () => calls.push({ args: [], name: 'save' }),
    set fillStyle(value: string) {
      calls.push({ args: [value], name: 'style' });
    },
    set globalAlpha(value: number) {
      calls.push({ args: [value], name: 'alpha' });
    },
  };
  return { calls, context: context as unknown as CanvasRenderingContext2D };
}

const ring = (...points: [number, number][]): Ring => ({
  points: points.map(([x, y]) => ({ x, y })),
});

const definition = (): LogoDefinition => ({
  author: 'Zack Miller',
  date: '2026-11-30',
  definition: {
    canvas: { color: '#ffffff', opacity: 1, size: 100 },
    curveResolution: 0.25,
    dissolveBand: false,
    interior: { color: '#1e293b', opacity: 1 },
    shape: {
      circumradius: 30,
      sideStyles: [{ color: '#0f172a', opacity: 1, width: 4 }],
      sides: 1,
      vertexJoins: [],
    },
    transformations: [],
  },
  description: 'A test mark.',
  slug: 'test-mark',
});

const options = (overrides: Partial<RenderOptions> = {}): RenderOptions => ({
  canvas: { color: '#ffffff', opacity: 1, size: 100 },
  definition: definition(),
  dissolveBand: false,
  interior: { color: '#1e293b', opacity: 0.5 },
  ...overrides,
});

const geometry = (): LogoGeometry => ({
  interior: ring([20, 20], [-20, 20], [-20, -20], [20, -20]),
  outer: ring([30, 30], [-30, 30], [-30, -30], [30, -30]),
  strokeCells: [
    {
      ring: ring([30, 30], [-30, 30], [-20, 20], [20, 20]),
      style: { color: '#aa0000', opacity: 1, width: 10 },
    },
    {
      ring: ring([-30, -30], [30, -30], [20, -20], [-20, -20]),
      style: { color: '#00bb00', opacity: 0.25, width: 10 },
    },
  ],
});

const circleGeometry = (): LogoGeometry => ({
  interior: ring([18, 0], [0, 18], [-18, 0], [0, -18]),
  outer: ring([22, 0], [0, 22], [-22, 0], [0, -22]),
  strokeCells: [
    {
      hole: ring([18, 0], [0, 18], [-18, 0], [0, -18]),
      ring: ring([22, 0], [0, 22], [-22, 0], [0, -22]),
      style: { color: '#334455', opacity: 1, width: 4 },
    },
  ],
});

const square = { height: 100, width: 100 };

const styles = (calls: Call[]): string[] =>
  calls.filter((call) => call.name === 'style').map((call) => call.args[0] as string);

const draw = (
  geometryValue = geometry(),
  renderOptions = options(),
  target = square,
): Call[] => {
  const { calls, context } = recorder();
  drawLogo(context, geometryValue, renderOptions, target);
  return calls;
};

describe('drawLogo', () => {
  it('brackets its work in save and restore', () => {
    const calls = draw();
    expect(calls[0].name).toBe('save');
    expect(calls[calls.length - 1].name).toBe('restore');
  });

  it('fills the exterior, the interior, then each cell in order', () => {
    expect(styles(draw())).toEqual(['#ffffff', '#1e293b', '#aa0000', '#00bb00']);
  });

  it('punches the outer boundary out of the full target rectangle', () => {
    const calls = draw();
    const rect = calls.find((call) => call.name === 'rect');
    expect(rect?.args).toEqual([0, 0, 100, 100]);
    // Even-odd against the traced outer ring is what makes it a hole, so a
    // translucent interior composites against the page as it does in the SVG.
    const firstFill = calls.find((call) => call.name === 'fill');
    expect(firstFill?.args).toEqual(['evenodd']);
  });

  it('agrees with the SVG renderer coordinate for coordinate', () => {
    // The guarantee that the preview matches the export. Both renderers must
    // apply the same y-flip, which is why only one of them defines it.
    const calls = draw();
    const svg = renderSvg(geometry(), options());
    const interiorPath = (svg.match(/<path [^>]*\/>/g) ?? [])[1];
    const [, x, y] = interiorPath.match(/d="M([-\d.]+) ([-\d.]+)/)!;

    // The interior is the second begun path, so its moveTo follows the first.
    const moveTos = calls.filter((call) => call.name === 'moveTo');
    expect(moveTos[1].args).toEqual([Number(x), Number(y)]);
  });

  it('closes every ring it traces', () => {
    const calls = draw();
    const moveTos = calls.filter((call) => call.name === 'moveTo').length;
    const closes = calls.filter((call) => call.name === 'closePath').length;
    expect(closes).toBe(moveTos);
  });

  it('traces every point of every ring', () => {
    const calls = draw();
    // Exterior traces the outer ring, interior its own, and two cells of four.
    const traced = calls.filter((call) => call.name === 'lineTo' || call.name === 'moveTo').length;
    expect(traced).toBe(4 + 4 + 4 + 4);
  });

  it('carries opacity as the global alpha', () => {
    const alphas = draw()
      .filter((call) => call.name === 'alpha')
      .map((call) => call.args[0]);
    expect(alphas).toEqual([1, 0.5, 1, 0.25]);
  });

  it('fills a cell without a hole using the non-zero rule', () => {
    const rules = draw()
      .filter((call) => call.name === 'fill')
      .map((call) => call.args[0]);
    expect(rules).toEqual(['evenodd', 'nonzero', 'nonzero', 'nonzero']);
  });

  it('fills a cell with a hole using the even-odd rule', () => {
    const rules = draw(circleGeometry())
      .filter((call) => call.name === 'fill')
      .map((call) => call.args[0]);
    expect(rules).toEqual(['evenodd', 'nonzero', 'evenodd']);
  });

  it('collapses the band into one feature when dissolved', () => {
    const calls = draw(geometry(), options({ dissolveBand: true }));
    expect(styles(calls)).toEqual(['#ffffff', '#1e293b', '#aa0000']);
    const rules = calls.filter((call) => call.name === 'fill').map((call) => call.args[0]);
    expect(rules).toEqual(['evenodd', 'nonzero', 'evenodd']);
  });

  it('scales to a smaller target', () => {
    const calls = draw(geometry(), options(), { height: 50, width: 50 });
    const moveTos = calls.filter((call) => call.name === 'moveTo');
    // Interior point (20, 20) maps to (70, 30) at full size, so (35, 15) here.
    expect(moveTos[1].args).toEqual([35, 15]);
  });

  it('letterboxes a non-square target, centring on the smaller dimension', () => {
    // mstile-310x150 is the only non-square target in the package.
    const calls = draw(geometry(), options(), { height: 150, width: 310 });
    const rect = calls.find((call) => call.name === 'rect');
    // The background covers the whole tile, bars included.
    expect(rect?.args).toEqual([0, 0, 310, 150]);

    const moveTos = calls.filter((call) => call.name === 'moveTo');
    // Scale is 150/100, so the logo is 150 wide and offset by (310-150)/2 = 80.
    expect(moveTos[1].args).toEqual([80 + 70 * 1.5, 0 + 30 * 1.5]);
  });

  it('centres a taller-than-wide target too', () => {
    const calls = draw(geometry(), options(), { height: 310, width: 150 });
    const moveTos = calls.filter((call) => call.name === 'moveTo');
    expect(moveTos[1].args).toEqual([0 + 70 * 1.5, 80 + 30 * 1.5]);
  });
});
