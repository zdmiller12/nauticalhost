import { describe, it, expect } from 'vitest';
import { CATALOG, MAX_PIPELINE_STEPS } from '../src/lib/logo/catalog';
import {
  DEFAULT_CURVE_RESOLUTION,
  isConvex,
  ringArea,
  type Point,
  type Ring,
} from '../src/lib/logo/geometry';
import { castStroke, type JoinStyle, type LogoGeometry } from '../src/lib/logo/stroke';
import {
  applyMatrixToRing,
  bufferRing,
  composeMatrix,
  convexHullRing,
  cornerRadiusRing,
  identityMatrix,
  matrixForStep,
  runPipeline,
  simplifyRing,
  smoothRing,
  type TransformStep,
} from '../src/lib/logo/transform';

const unwrap = <T>(result: { ok: true; value: T } | { ok: false; error: string }): T => {
  if (!result.ok) throw new Error(`expected ok, got error: ${result.error}`);
  return result.value;
};

const geometryOf = (sides: number, width = 12): LogoGeometry =>
  unwrap(
    castStroke({
      circumradius: 100,
      curveResolution: DEFAULT_CURVE_RESOLUTION,
      miterLimit: 4,
      sideStyles: Array.from({ length: sides }, () => ({
        color: '#000000',
        opacity: 1,
        width,
      })),
      sides,
      vertexJoins: Array.from({ length: sides === 1 ? 0 : sides }, () => 'miter' as JoinStyle),
    }),
  );

const run = (steps: TransformStep[], geometry = geometryOf(6)): LogoGeometry =>
  unwrap(runPipeline(geometry, steps, DEFAULT_CURVE_RESOLUTION));

const centroid = (ring: Ring): Point => ({
  x: ring.points.reduce((sum, p) => sum + p.x, 0) / ring.points.length,
  y: ring.points.reduce((sum, p) => sum + p.y, 0) / ring.points.length,
});

const square: Ring = {
  points: [
    { x: 50, y: 50 },
    { x: -50, y: 50 },
    { x: -50, y: -50 },
    { x: 50, y: -50 },
  ],
};

describe('the convexity invariant', () => {
  // The tripwire. Every operation in the catalog must preserve convexity,
  // because that is the only reason the pipeline needs no boolean library. An
  // operation added without this property fails here.
  it('is preserved by every catalog operation at its defaults', () => {
    const base = geometryOf(6);
    for (const spec of CATALOG) {
      const params = Object.fromEntries(spec.params.map((param) => [param.name, param.default]));
      const result = runPipeline(base, [{ op: spec.id, params }], DEFAULT_CURVE_RESOLUTION);
      expect(result.ok, `${spec.id}: ${result.ok ? '' : result.error}`).toBe(true);
      if (!result.ok) continue;
      expect(isConvex(result.value.outer), `${spec.id} broke outer convexity`).toBe(true);
      expect(isConvex(result.value.interior), `${spec.id} broke interior convexity`).toBe(true);
      for (const cell of result.value.strokeCells) {
        expect(isConvex(cell.ring), `${spec.id} broke a cell's convexity`).toBe(true);
      }
    }
  });

  it('is preserved with every ring left counter-clockwise', () => {
    const base = geometryOf(5);
    for (const spec of CATALOG) {
      const params = Object.fromEntries(spec.params.map((param) => [param.name, param.default]));
      const result = runPipeline(base, [{ op: spec.id, params }], DEFAULT_CURVE_RESOLUTION);
      if (!result.ok) continue;
      expect(ringArea(result.value.outer), `${spec.id}`).toBeGreaterThan(0);
      expect(ringArea(result.value.interior), `${spec.id}`).toBeGreaterThan(0);
    }
  });

  it('covers every catalog operation with an implementation', () => {
    for (const spec of CATALOG) {
      const params = Object.fromEntries(spec.params.map((param) => [param.name, param.default]));
      const result = runPipeline(geometryOf(4), [{ op: spec.id, params }], 0.25);
      expect(result.ok, `${spec.id} has no reachable implementation`).toBe(true);
    }
  });
});

describe('affine operations', () => {
  it('translates by exactly the requested offset', () => {
    const before = centroid(geometryOf(6).outer);
    const after = centroid(run([{ op: 'translate', params: { dx: 30, dy: -12 } }]).outer);
    expect(after.x - before.x).toBeCloseTo(30, 9);
    expect(after.y - before.y).toBeCloseTo(-12, 9);
  });

  it('rotates counter-clockwise for a positive angle', () => {
    // The feature request's explicit requirement.
    const matrix = matrixForStep({ op: 'rotate', params: { degrees: 90 } })!;
    const moved = applyMatrixToRing(matrix, { points: [{ x: 1, y: 0 }] });
    expect(moved.points[0].x).toBeCloseTo(0, 9);
    expect(moved.points[0].y).toBeCloseTo(1, 9);
  });

  it('leaves the rotation origin fixed', () => {
    const matrix = matrixForStep({
      op: 'rotate',
      params: { degrees: 37, originX: 25, originY: -40 },
    })!;
    const moved = applyMatrixToRing(matrix, { points: [{ x: 25, y: -40 }] });
    expect(moved.points[0].x).toBeCloseTo(25, 9);
    expect(moved.points[0].y).toBeCloseTo(-40, 9);
  });

  it('scales area by the product of its factors', () => {
    const before = ringArea(geometryOf(6).outer);
    const after = ringArea(run([{ op: 'scale', params: { sx: 2, sy: 3 } }]).outer);
    expect(after / before).toBeCloseTo(6, 6);
  });

  it('leaves the scale origin fixed', () => {
    const matrix = matrixForStep({
      op: 'scale',
      params: { originX: 10, originY: 20, sx: 4, sy: 4 },
    })!;
    const moved = applyMatrixToRing(matrix, { points: [{ x: 10, y: 20 }] });
    expect(moved.points[0].x).toBeCloseTo(10, 9);
    expect(moved.points[0].y).toBeCloseTo(20, 9);
  });

  it('makes the band anisotropic under a non-uniform scale', () => {
    // Stroke-to-path then scale: the intended behaviour, not a defect.
    const geometry = run([{ op: 'scale', params: { sx: 4, sy: 1 } }], geometryOf(4, 20));
    const width = (ring: Ring): number =>
      Math.max(...ring.points.map((p) => p.x)) - Math.min(...ring.points.map((p) => p.x));
    const height = (ring: Ring): number =>
      Math.max(...ring.points.map((p) => p.y)) - Math.min(...ring.points.map((p) => p.y));
    const horizontal = (width(geometry.outer) - width(geometry.interior)) / 2;
    const vertical = (height(geometry.outer) - height(geometry.interior)) / 2;
    expect(horizontal / vertical).toBeCloseTo(4, 1);
  });

  it('mirrors across each axis', () => {
    const across = (axis: string): Point =>
      applyMatrixToRing(matrixForStep({ op: 'reflect', params: { axis } })!, {
        points: [{ x: 7, y: 11 }],
      }).points[0];
    expect(across('x')).toEqual({ x: 7, y: -11 });
    expect(across('y')).toEqual({ x: -7, y: 11 });
  });

  it('mirrors across a line at any angle', () => {
    // A mirror along the 45 degree line swaps the coordinates.
    const matrix = matrixForStep({ op: 'reflect', params: { axis: 'line', degrees: 45 } })!;
    const moved = applyMatrixToRing(matrix, { points: [{ x: 7, y: 11 }] });
    expect(moved.points[0].x).toBeCloseTo(11, 9);
    expect(moved.points[0].y).toBeCloseTo(7, 9);
  });

  it('restores counter-clockwise winding after a reflection', () => {
    // Reflection flips orientation, and every consumer assumes CCW.
    const geometry = run([{ op: 'reflect', params: { axis: 'y' } }]);
    expect(ringArea(geometry.outer)).toBeGreaterThan(0);
    expect(ringArea(geometry.interior)).toBeGreaterThan(0);
    for (const cell of geometry.strokeCells) expect(ringArea(cell.ring)).toBeGreaterThan(0);
  });

  it('preserves area under a shear', () => {
    const before = ringArea(geometryOf(6).outer);
    const after = ringArea(run([{ op: 'shear', params: { ax: 0.75, ay: 0 } }]).outer);
    expect(after).toBeCloseTo(before, 6);
  });

  it('shears each axis by the other', () => {
    const matrix = matrixForStep({ op: 'shear', params: { ax: 2, ay: 0 } })!;
    expect(applyMatrixToRing(matrix, { points: [{ x: 0, y: 10 }] }).points[0]).toEqual({
      x: 20,
      y: 10,
    });
    const other = matrixForStep({ op: 'shear', params: { ax: 0, ay: 3 } })!;
    expect(applyMatrixToRing(other, { points: [{ x: 10, y: 0 }] }).points[0]).toEqual({
      x: 10,
      y: 30,
    });
  });

  it('returns no matrix for a shape operation', () => {
    expect(matrixForStep({ op: 'buffer', params: { distance: 4 } })).toBeNull();
  });

  it('falls back to a parameter default when it is omitted', () => {
    expect(matrixForStep({ op: 'translate', params: {} })).toEqual(identityMatrix());
    // A number where a string belongs, and vice versa, also falls back.
    expect(matrixForStep({ op: 'reflect', params: { axis: 4 as unknown as string } })).toEqual(
      matrixForStep({ op: 'reflect', params: { axis: 'x' } }),
    );
    expect(
      matrixForStep({ op: 'rotate', params: { degrees: 'nope' as unknown as number } }),
    ).toEqual(matrixForStep({ op: 'rotate', params: { degrees: 0 } }));
  });
});

describe('composeMatrix', () => {
  it('equals applying each step in turn', () => {
    const steps: TransformStep[] = [
      { op: 'rotate', params: { degrees: 30 } },
      { op: 'translate', params: { dx: 20, dy: -5 } },
      { op: 'scale', params: { sx: 1.5, sy: 0.5 } },
    ];
    const composed = run(steps).outer.points;

    let sequential = geometryOf(6);
    for (const step of steps) sequential = run([step], sequential);

    expect(composed).toHaveLength(sequential.outer.points.length);
    composed.forEach((point, i) => {
      expect(point.x).toBeCloseTo(sequential.outer.points[i].x, 8);
      expect(point.y).toBeCloseTo(sequential.outer.points[i].y, 8);
    });
  });

  it('applies the inner matrix first', () => {
    const scale = matrixForStep({ op: 'scale', params: { sx: 2, sy: 2 } })!;
    const move = matrixForStep({ op: 'translate', params: { dx: 10, dy: 0 } })!;
    // Scaling after the move multiplies the offset; before it does not.
    const moveThenScale = applyMatrixToRing(composeMatrix(scale, move), {
      points: [{ x: 0, y: 0 }],
    });
    expect(moveThenScale.points[0].x).toBeCloseTo(20, 9);
    const scaleThenMove = applyMatrixToRing(composeMatrix(move, scale), {
      points: [{ x: 0, y: 0 }],
    });
    expect(scaleThenMove.points[0].x).toBeCloseTo(10, 9);
  });

  it('leaves a ring untouched for the identity', () => {
    expect(applyMatrixToRing(identityMatrix(), square)).toEqual(square);
  });
});

describe('bufferRing', () => {
  it('grows area for a positive distance and shrinks it for a negative one', () => {
    const grown = unwrap(bufferRing(square, 10, 'round', 0.25));
    const shrunk = unwrap(bufferRing(square, -10, 'round', 0.25));
    expect(ringArea(grown)).toBeGreaterThan(ringArea(square));
    expect(ringArea(shrunk)).toBeLessThan(ringArea(square));
    expect(isConvex(grown)).toBe(true);
    expect(isConvex(shrunk)).toBe(true);
  });

  it('offsets every edge by exactly the distance', () => {
    const grown = unwrap(bufferRing(square, 10, 'miter', 0.25));
    // A mitered square buffer is a larger square: 50 out to 60 on each side.
    expect(Math.max(...grown.points.map((p) => p.y))).toBeCloseTo(60, 9);
    expect(Math.min(...grown.points.map((p) => p.x))).toBeCloseTo(-60, 9);
  });

  it('returns the ring unchanged for a zero distance', () => {
    expect(unwrap(bufferRing(square, 0, 'round', 0.25))).toEqual(square);
  });

  it('rounds the corners for a round join', () => {
    const rounded = unwrap(bufferRing(square, 10, 'round', 0.1));
    const mitered = unwrap(bufferRing(square, 10, 'miter', 0.1));
    expect(rounded.points.length).toBeGreaterThan(mitered.points.length);
    expect(ringArea(rounded)).toBeLessThan(ringArea(mitered));
  });

  it('rejects a negative distance that collapses the shape', () => {
    const result = bufferRing(square, -60, 'round', 0.25);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/collapse/i);
  });

  it('rejects a degenerate ring', () => {
    const result = bufferRing({ points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }, 5, 'round', 0.25);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/degenerate/i);
  });

  it('drops the duplicate points a collinear vertex would produce', () => {
    // The cast splits join wedges, so cell rings legitimately carry collinear
    // points; buffering them must not multiply into zero-length edges.
    const withMidpoint: Ring = {
      points: [
        { x: 50, y: 50 },
        { x: 0, y: 50 },
        { x: -50, y: 50 },
        { x: -50, y: -50 },
        { x: 50, y: -50 },
      ],
    };
    const grown = unwrap(bufferRing(withMidpoint, 10, 'miter', 0.25));
    for (let i = 0; i < grown.points.length; i += 1) {
      const a = grown.points[i];
      const b = grown.points[(i + 1) % grown.points.length];
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(1e-9);
    }
  });

  it('surfaces a collapse that only a cell suffers', () => {
    // A cell is only as thick as the band, so a modest inward buffer collapses
    // it while the interior and outer boundaries are still comfortable.
    const result = runPipeline(
      geometryOf(6, 12),
      [{ op: 'buffer', params: { distance: -7 } }],
      DEFAULT_CURVE_RESOLUTION,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/collapse/i);
  });

  it('surfaces a collapse through the pipeline', () => {
    const result = runPipeline(
      geometryOf(6),
      [{ op: 'buffer', params: { distance: -400 } }],
      DEFAULT_CURVE_RESOLUTION,
    );
    expect(result.ok).toBe(false);
  });
});

describe('simplifyRing', () => {
  it('drops points that stray less than the tolerance', () => {
    const circle = geometryOf(1, 10).outer;
    const simplified = simplifyRing(circle, 8);
    expect(simplified.points.length).toBeLessThan(circle.points.length);
    expect(isConvex(simplified)).toBe(true);
  });

  it('keeps a subset of the original points', () => {
    const circle = geometryOf(1, 10).outer;
    const originals = new Set(circle.points.map((p) => `${p.x},${p.y}`));
    for (const point of simplifyRing(circle, 8).points) {
      expect(originals.has(`${point.x},${point.y}`)).toBe(true);
    }
  });

  it('leaves a triangle alone', () => {
    const triangle = { points: square.points.slice(0, 3) };
    expect(simplifyRing(triangle, 100)).toEqual(triangle);
  });

  it('keeps at least a triangle when the tolerance would erase the ring', () => {
    const simplified = simplifyRing(geometryOf(1, 10).outer, 100000);
    expect(simplified.points.length).toBeGreaterThanOrEqual(3);
  });

  it('changes nothing for a zero tolerance', () => {
    expect(simplifyRing(square, 0).points).toHaveLength(4);
  });
});

describe('convexHullRing', () => {
  it('is idempotent on a ring that is already convex', () => {
    const hull = convexHullRing(square);
    expect(hull.points).toHaveLength(4);
    expect(ringArea(hull)).toBeCloseTo(ringArea(square), 9);
    expect(ringArea(convexHullRing(hull))).toBeCloseTo(ringArea(hull), 9);
  });

  it('winds counter-clockwise', () => {
    expect(ringArea(convexHullRing(square))).toBeGreaterThan(0);
  });

  it('discards an interior point', () => {
    const withDent: Ring = { points: [...square.points, { x: 0, y: 0 }] };
    expect(convexHullRing(withDent).points).toHaveLength(4);
  });

  it('wraps a non-convex ring into a convex one', () => {
    const dart: Ring = {
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 50, y: 50 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
    };
    expect(isConvex(dart)).toBe(false);
    expect(isConvex(convexHullRing(dart))).toBe(true);
  });

  it('leaves a degenerate ring alone', () => {
    const pair: Ring = { points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] };
    expect(convexHullRing(pair)).toEqual(pair);
  });
});

describe('smoothRing', () => {
  it('doubles the point count on each pass', () => {
    expect(smoothRing(square, 1).points).toHaveLength(8);
    expect(smoothRing(square, 2).points).toHaveLength(16);
    expect(smoothRing(square, 5).points).toHaveLength(4 * 2 ** 5);
  });

  it('stays inside the original ring and stays convex', () => {
    const smoothed = smoothRing(square, 3);
    expect(ringArea(smoothed)).toBeLessThan(ringArea(square));
    expect(isConvex(smoothed)).toBe(true);
  });

  it('changes nothing for zero passes', () => {
    expect(smoothRing(square, 0)).toEqual(square);
  });
});

describe('cornerRadiusRing', () => {
  it('replaces each corner with an arc', () => {
    const filleted = cornerRadiusRing(square, 20, 0.1);
    expect(filleted.points.length).toBeGreaterThan(square.points.length);
    expect(isConvex(filleted)).toBe(true);
    expect(ringArea(filleted)).toBeLessThan(ringArea(square));
  });

  it('keeps the straight part of each edge', () => {
    // A 100-unit square with a 20 radius keeps its edge midpoints exactly.
    const filleted = cornerRadiusRing(square, 20, 0.1);
    const hasMidpoint = filleted.points.some(
      (p) => Math.abs(p.y - 50) < 1e-9 && Math.abs(p.x) < 30,
    );
    expect(hasMidpoint).toBe(true);
  });

  it('is a no-op for a zero radius', () => {
    expect(cornerRadiusRing(square, 0, 0.1)).toEqual(square);
  });

  it('clamps a radius larger than the edges can carry', () => {
    const filleted = cornerRadiusRing(square, 10000, 0.5);
    expect(isConvex(filleted)).toBe(true);
    expect(ringArea(filleted)).toBeGreaterThan(0);
  });

  it('leaves a degenerate ring alone', () => {
    const pair: Ring = { points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] };
    expect(cornerRadiusRing(pair, 5, 0.1)).toEqual(pair);
  });

  it('leaves a collinear point in place', () => {
    const withMidpoint: Ring = {
      points: [
        { x: 50, y: 50 },
        { x: 0, y: 50 },
        { x: -50, y: 50 },
        { x: -50, y: -50 },
        { x: 50, y: -50 },
      ],
    };
    const filleted = cornerRadiusRing(withMidpoint, 5, 0.1);
    expect(filleted.points).toContainEqual({ x: 0, y: 50 });
  });
});

describe('runPipeline', () => {
  it('returns the geometry unchanged for an empty pipeline', () => {
    const base = geometryOf(6);
    expect(run([], base)).toEqual(base);
  });

  it('applies steps in sequence', () => {
    // Scaling after a move multiplies the offset, so order is observable.
    const moveThenScale = run([
      { op: 'translate', params: { dx: 10, dy: 0 } },
      { op: 'scale', params: { sx: 2, sy: 2 } },
    ]);
    const scaleThenMove = run([
      { op: 'scale', params: { sx: 2, sy: 2 } },
      { op: 'translate', params: { dx: 10, dy: 0 } },
    ]);
    expect(centroid(moveThenScale.outer).x).toBeCloseTo(20, 6);
    expect(centroid(scaleThenMove.outer).x).toBeCloseTo(10, 6);
  });

  it('does not reorder affine steps across a shape step', () => {
    // Folding every affine step into one matrix regardless of position would
    // move the translate to the wrong side of the buffer.
    const withBufferBetween = run([
      { op: 'translate', params: { dx: 40, dy: 0 } },
      { op: 'buffer', params: { distance: 10, join: 'miter' } },
      { op: 'scale', params: { sx: 2, sy: 2 } },
    ]);
    expect(centroid(withBufferBetween.outer).x).toBeCloseTo(80, 6);
  });

  it('transforms the circle cell hole as well as its ring', () => {
    // The hole is the easiest ring to forget, and only the circle has one.
    const geometry = run([{ op: 'translate', params: { dx: 25, dy: 0 } }], geometryOf(1, 20));
    const [cell] = geometry.strokeCells;
    expect(cell.hole).toBeDefined();
    expect(centroid(cell.hole!).x).toBeCloseTo(25, 6);
    expect(centroid(cell.ring).x).toBeCloseTo(25, 6);
    expect(centroid(geometry.interior).x).toBeCloseTo(25, 6);
  });

  it('transforms every cell of a polygon', () => {
    const geometry = run([{ op: 'translate', params: { dx: 25, dy: 0 } }]);
    const before = geometryOf(6);
    geometry.strokeCells.forEach((cell, i) => {
      expect(centroid(cell.ring).x - centroid(before.strokeCells[i].ring).x).toBeCloseTo(25, 6);
      expect(cell.hole).toBeUndefined();
    });
  });

  it('rejects a pipeline longer than the cap', () => {
    const steps = Array.from({ length: MAX_PIPELINE_STEPS + 1 }, () => ({
      op: 'translate',
      params: { dx: 1, dy: 0 },
    }));
    const result = runPipeline(geometryOf(6), steps, DEFAULT_CURVE_RESOLUTION);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/5/);
  });

  it('accepts a pipeline exactly at the cap', () => {
    const steps = Array.from({ length: MAX_PIPELINE_STEPS }, () => ({
      op: 'translate',
      params: { dx: 1, dy: 0 },
    }));
    expect(runPipeline(geometryOf(6), steps, DEFAULT_CURVE_RESOLUTION).ok).toBe(true);
  });

  it('rejects an unknown operation', () => {
    const result = runPipeline(
      geometryOf(6),
      [{ op: 'teleport', params: {} }],
      DEFAULT_CURVE_RESOLUTION,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/teleport/);
  });

  it('runs a mixed affine and shape pipeline', () => {
    const geometry = run([
      { op: 'rotate', params: { degrees: 30 } },
      { op: 'buffer', params: { distance: 8, join: 'round' } },
      { op: 'simplify', params: { tolerance: 0.5 } },
      { op: 'smooth', params: { iterations: 1 } },
      { op: 'scale', params: { sx: 1.2, sy: 1.2 } },
    ]);
    expect(isConvex(geometry.outer)).toBe(true);
    expect(ringArea(geometry.outer)).toBeGreaterThan(0);
    expect(geometry.strokeCells).toHaveLength(6);
  });
});
