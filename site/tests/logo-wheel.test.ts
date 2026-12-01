import { describe, it, expect } from 'vitest';
import { WHEEL, piecePaths, wheelPaths, wheelPieces, type Piece } from '../src/lib/logo/wheel';

/** Every number in a path's data, so geometry can be asserted on. */
function coordinates(path: string): number[] {
  return (path.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
}

const centre = WHEEL.canvas / 2;

/** How far the furthest point of a path strays from the canvas centre. */
function reach(path: string): number {
  const numbers = coordinates(path);
  let furthest = 0;
  for (let i = 0; i < numbers.length; i += 2) {
    furthest = Math.max(furthest, Math.hypot(numbers[i] - centre, numbers[i + 1] - centre));
  }
  return furthest;
}

describe('wheelPieces', () => {
  it('is four bars, a rim and a hub', () => {
    const pieces = wheelPieces(WHEEL);
    expect(pieces).toHaveLength(WHEEL.bars + 2);
    expect(pieces.filter((piece) => piece.solid)).toHaveLength(WHEEL.bars);
    // The two rings are circles; the bars are squares turned into spokes.
    expect(pieces.filter((piece) => piece.sides === 1)).toHaveLength(2);
  });

  it('spreads the bars evenly over a half turn', () => {
    // Each bar crosses the centre, so four of them at 45° apart give the eight
    // handles a wheel has — spreading them over a full turn would double up.
    const degrees = wheelPieces(WHEEL)
      .filter((piece) => piece.solid)
      .map((piece) => piece.steps.find((step) => step.op === 'rotate')!.params.degrees);
    expect(degrees).toEqual([0, 45, 90, 135]);
  });

  it('asks only for operations the catalog offers', () => {
    const ops = new Set(wheelPieces(WHEEL).flatMap((piece) => piece.steps.map((s) => s.op)));
    // The mark is meant to be something the widget itself could have exported.
    expect([...ops].sort()).toEqual(['cornerRadius', 'rotate', 'scale']);
    for (const piece of wheelPieces(WHEEL)) {
      expect(piece.steps.length).toBeLessThanOrEqual(5);
    }
  });
});

describe('wheelPaths', () => {
  const paths = (): string[] => {
    const result = wheelPaths(WHEEL);
    if (!result.ok) throw new Error(result.error);
    return result.value;
  };

  it('draws one path per piece', () => {
    expect(paths()).toHaveLength(WHEEL.bars + 2);
  });

  it('gives the hollow pieces a hole and the solid ones none', () => {
    const subpaths = paths().map((path) => (path.match(/M/g) ?? []).length);
    // A bar is one outline; the rim and hub carry their interior as an
    // even-odd hole, which is two.
    expect(subpaths).toEqual([1, 1, 1, 1, 2, 2]);
  });

  it('runs the bars past the rim, which is what makes them handles', () => {
    const all = paths();
    const bar = reach(all[0]);
    const rim = reach(all[WHEEL.bars]);
    expect(bar).toBeGreaterThan(rim);
  });

  it('keeps the whole mark inside its canvas', () => {
    for (const path of paths()) {
      for (const value of coordinates(path)) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(WHEEL.canvas);
      }
    }
  });

  it('centres the rim on the canvas', () => {
    const rim = coordinates(paths()[WHEEL.bars]);
    const xs = rim.filter((_, i) => i % 2 === 0);
    const ys = rim.filter((_, i) => i % 2 === 1);
    const mid = (values: number[]): number => (Math.min(...values) + Math.max(...values)) / 2;
    expect(mid(xs)).toBeCloseTo(centre, 1);
    expect(mid(ys)).toBeCloseTo(centre, 1);
  });

  it('reports a band too wide for its own circle', () => {
    const result = wheelPaths({ ...WHEEL, rimWidth: WHEEL.rimRadius * 3 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/too wide/i);
  });
});

describe('piecePaths', () => {
  it('reports a piece whose transformations cannot run', () => {
    // Buffering inward past the inradius is rejected rather than turned
    // inside out, which is the one failure a fixed set of proportions cannot
    // reach on its own.
    const piece: Piece = {
      bandWidth: 10,
      circumradius: 100,
      sides: 4,
      solid: true,
      steps: [{ op: 'buffer', params: { distance: -5000, join: 'miter' } }],
    };
    const result = piecePaths([piece], WHEEL.canvas);
    expect(result.ok).toBe(false);
  });

  it('builds nothing from nothing', () => {
    expect(piecePaths([], WHEEL.canvas)).toEqual({ ok: true, value: [] });
  });
});
