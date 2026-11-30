import { describe, it, expect } from 'vitest';
import {
  DEFAULT_CURVE_RESOLUTION,
  MAX_ARC_SEGMENTS,
  arcSegments,
  basePolygon,
  flattenArc,
  isConvex,
  lineIntersection,
  normalize,
  offsetConvexRing,
  offsetSegment,
  outwardNormal,
  ringArea,
  vertexAngles,
  type Point,
  type Ring,
} from '../src/lib/logo/geometry';

const deg = (radians: number[]): number[] =>
  radians.map((r) => Math.round(((r * 180) / Math.PI) * 1e6) / 1e6);

const unwrap = <T>(result: { ok: true; value: T } | { ok: false; error: string }): T => {
  if (!result.ok) throw new Error(`expected ok, got error: ${result.error}`);
  return result.value;
};

describe('vertexAngles', () => {
  it('puts vertex 0 at 12 o_clock for odd side counts', () => {
    expect(deg(vertexAngles(3))).toEqual([90, 210, 330]);
    expect(deg(vertexAngles(5))).toEqual([90, 162, 234, 306, 18]);
    expect(deg(vertexAngles(7))[0]).toBe(90);
  });

  it('puts a horizontal side 0 on top for even side counts', () => {
    expect(deg(vertexAngles(4))).toEqual([45, 135, 225, 315]);
    expect(deg(vertexAngles(6))).toEqual([60, 120, 180, 240, 300, 0]);
    expect(deg(vertexAngles(8))[0]).toBe(67.5);
  });

  it('normalises every angle into [0, 360)', () => {
    for (let n = 3; n <= 8; n += 1) {
      for (const angle of vertexAngles(n)) {
        expect(angle).toBeGreaterThanOrEqual(0);
        expect(angle).toBeLessThan(2 * Math.PI);
      }
    }
  });

  it('increments counter-clockwise by a full turn divided by the side count', () => {
    for (let n = 3; n <= 8; n += 1) {
      const angles = vertexAngles(n);
      for (let i = 1; i < angles.length; i += 1) {
        // Angles are normalised, so compare the wrapped step rather than the
        // raw difference: the last step of an even polygon crosses zero.
        const step = (angles[i] - angles[i - 1] + 2 * Math.PI) % (2 * Math.PI);
        expect(step).toBeCloseTo((2 * Math.PI) / n, 10);
      }
    }
  });
});

describe('basePolygon', () => {
  it('produces one vertex per side, counter-clockwise', () => {
    for (let n = 3; n <= 8; n += 1) {
      const ring = unwrap(basePolygon(n, 100));
      expect(ring.points).toHaveLength(n);
      expect(ringArea(ring)).toBeGreaterThan(0);
    }
  });

  it('puts vertex 0 at the top for odd side counts', () => {
    for (const n of [3, 5, 7]) {
      const [v0] = unwrap(basePolygon(n, 100)).points;
      expect(v0.x).toBeCloseTo(0, 10);
      expect(v0.y).toBeCloseTo(100, 10);
    }
  });

  it('makes side 0 a horizontal side on top for even side counts', () => {
    for (const n of [4, 6, 8]) {
      const [v0, v1] = unwrap(basePolygon(n, 100)).points;
      expect(v0.y).toBeCloseTo(v1.y, 10);
      expect(v0.y).toBeGreaterThan(0);
      // Running counter-clockwise means travelling leftward along the top side.
      expect(v1.x).toBeLessThan(v0.x);
    }
  });

  it('keeps every vertex on the circumscribed circle', () => {
    for (let n = 3; n <= 8; n += 1) {
      for (const p of unwrap(basePolygon(n, 250)).points) {
        expect(Math.hypot(p.x, p.y)).toBeCloseTo(250, 9);
      }
    }
  });

  it('treats one side as a circle flattened to the tolerance', () => {
    const ring = unwrap(basePolygon(1, 409.6));
    expect(ring.points.length).toBeGreaterThan(50);
    for (const p of ring.points) expect(Math.hypot(p.x, p.y)).toBeCloseTo(409.6, 9);
    // The ring is closed by convention, so the first point must not repeat.
    const [first] = ring.points;
    const last = ring.points[ring.points.length - 1];
    expect(Math.hypot(first.x - last.x, first.y - last.y)).toBeGreaterThan(1);
    expect(ringArea(ring)).toBeGreaterThan(0);
  });

  it('gives a coarser circle for a looser tolerance', () => {
    const fine = unwrap(basePolygon(1, 100, 0.05)).points.length;
    const coarse = unwrap(basePolygon(1, 100, 5)).points.length;
    expect(coarse).toBeLessThan(fine);
  });

  it('rejects side counts the feature does not define', () => {
    for (const sides of [0, 2, 9, -3]) {
      const result = basePolygon(sides, 100);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatch(/1|3/);
    }
  });

  it('rejects a non-integer side count', () => {
    const result = basePolygon(3.5, 100);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/whole number/i);
  });

  it('rejects a circumradius that is not a positive number', () => {
    for (const radius of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const result = basePolygon(5, radius);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatch(/circumradius/i);
    }
  });
});

describe('arcSegments', () => {
  it('never returns fewer than one segment', () => {
    expect(arcSegments(100, 0, DEFAULT_CURVE_RESOLUTION)).toBe(1);
  });

  it('collapses a join arc to a single chord when the tolerance exceeds the radius', () => {
    // This is how a round join degenerates to a bevel.
    expect(arcSegments(10, Math.PI / 3, 50)).toBe(1);
  });

  it('never uses fewer segments for a tighter tolerance', () => {
    let previous = 0;
    for (const tolerance of [8, 4, 2, 1, 0.5, 0.25, 0.1]) {
      const segments = arcSegments(400, Math.PI / 2, tolerance);
      expect(segments).toBeGreaterThanOrEqual(previous);
      previous = segments;
    }
  });

  it('uses more segments for a wider sweep', () => {
    const quarter = arcSegments(100, Math.PI / 2, 0.25);
    expect(arcSegments(100, Math.PI, 0.25)).toBeGreaterThan(quarter);
  });

  it('falls back to one segment for a degenerate radius', () => {
    expect(arcSegments(0, Math.PI, 0.25)).toBe(1);
    expect(arcSegments(-5, Math.PI, 0.25)).toBe(1);
  });

  it('caps the segment count for a zero tolerance', () => {
    // Asking for an exact curve lands on the cap instead of dividing by zero.
    expect(arcSegments(100, Math.PI, 0)).toBe(MAX_ARC_SEGMENTS);
  });

  it('caps the segment count for an impossibly tight tolerance', () => {
    expect(arcSegments(400, 2 * Math.PI, 1e-12)).toBe(MAX_ARC_SEGMENTS);
  });

  it('keeps the chord error within the requested tolerance', () => {
    const radius = 200;
    const sweep = Math.PI / 2;
    const tolerance = 0.25;
    const segments = arcSegments(radius, sweep, tolerance);
    // Sagitta of one segment: r * (1 - cos(half the per-segment sweep)).
    const error = radius * (1 - Math.cos(sweep / segments / 2));
    expect(error).toBeLessThanOrEqual(tolerance);
  });
});

describe('flattenArc', () => {
  const centre: Point = { x: 0, y: 0 };

  it('includes both endpoints', () => {
    const points = flattenArc(centre, 0, Math.PI / 2, () => 10, 4);
    expect(points).toHaveLength(5);
    expect(points[0].x).toBeCloseTo(10, 10);
    expect(points[0].y).toBeCloseTo(0, 10);
    expect(points[4].x).toBeCloseTo(0, 10);
    expect(points[4].y).toBeCloseTo(10, 10);
  });

  it('holds a constant radius for a circular arc', () => {
    for (const p of flattenArc(centre, 0, Math.PI, () => 7, 8)) {
      expect(Math.hypot(p.x, p.y)).toBeCloseTo(7, 10);
    }
  });

  it('interpolates radius linearly for a spiral arc', () => {
    // The unequal-width round join: radius runs from 2 to 6 across the sweep.
    const points = flattenArc(centre, 0, Math.PI / 2, (t) => 2 + t * 4, 4);
    expect(Math.hypot(points[0].x, points[0].y)).toBeCloseTo(2, 10);
    expect(Math.hypot(points[2].x, points[2].y)).toBeCloseTo(4, 10);
    expect(Math.hypot(points[4].x, points[4].y)).toBeCloseTo(6, 10);
  });

  it('sweeps clockwise for a negative sweep', () => {
    const points = flattenArc(centre, 0, -Math.PI / 2, () => 10, 2);
    expect(points[2].y).toBeCloseTo(-10, 10);
  });
});

describe('outwardNormal', () => {
  it('points up for the top side of a square', () => {
    // The spec's worked check: side 0 of n = 4 must face outward, i.e. up.
    const [v0, v1] = unwrap(basePolygon(4, 100)).points;
    const normal = outwardNormal(v0, v1);
    expect(normal.x).toBeCloseTo(0, 10);
    expect(normal.y).toBeCloseTo(1, 10);
  });

  it('points away from the centre for every side of every polygon', () => {
    for (let n = 3; n <= 8; n += 1) {
      const { points } = unwrap(basePolygon(n, 100));
      for (let i = 0; i < n; i += 1) {
        const from = points[i];
        const to = points[(i + 1) % n];
        const normal = outwardNormal(from, to);
        const midpoint = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
        // Outward means the normal agrees with the direction from the centre.
        expect(normal.x * midpoint.x + normal.y * midpoint.y).toBeGreaterThan(0);
        expect(Math.hypot(normal.x, normal.y)).toBeCloseTo(1, 10);
      }
    }
  });
});

describe('normalize', () => {
  it('scales a vector to unit length', () => {
    const unit = normalize({ x: 3, y: 4 });
    expect(unit.x).toBeCloseTo(0.6, 10);
    expect(unit.y).toBeCloseTo(0.8, 10);
  });

  it('returns the zero vector unchanged', () => {
    expect(normalize({ x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
  });
});

describe('ringArea', () => {
  it('is positive counter-clockwise and negative clockwise', () => {
    const ring = unwrap(basePolygon(4, 100));
    expect(ringArea(ring)).toBeGreaterThan(0);
    expect(ringArea({ points: [...ring.points].reverse() })).toBeLessThan(0);
  });

  it('matches the exact area of a square', () => {
    // Circumradius 100 at 45 degrees gives a side of 100*sqrt(2).
    expect(ringArea(unwrap(basePolygon(4, 100)))).toBeCloseTo(20000, 6);
  });

  it('is zero for a degenerate ring', () => {
    expect(ringArea({ points: [] })).toBe(0);
    expect(ringArea({ points: [{ x: 1, y: 1 }] })).toBe(0);
  });
});

describe('isConvex', () => {
  it('accepts every base polygon and the circle', () => {
    for (const n of [1, 3, 4, 5, 6, 7, 8]) {
      expect(isConvex(unwrap(basePolygon(n, 100)))).toBe(true);
    }
  });

  it('accepts a clockwise convex ring', () => {
    const ring = unwrap(basePolygon(5, 100));
    expect(isConvex({ points: [...ring.points].reverse() })).toBe(true);
  });

  it('rejects a dart', () => {
    expect(
      isConvex({
        points: [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
          { x: 50, y: 50 },
          { x: 100, y: 100 },
          { x: 0, y: 100 },
        ],
      }),
    ).toBe(false);
  });

  it('tolerates collinear points', () => {
    expect(
      isConvex({
        points: [
          { x: 0, y: 0 },
          { x: 50, y: 0 },
          { x: 100, y: 0 },
          { x: 100, y: 100 },
          { x: 0, y: 100 },
        ],
      }),
    ).toBe(true);
  });

  it('tolerates a point split onto the middle of an edge', () => {
    // A split join leaves three all-but-collinear points whose cross product is
    // rounding noise of either sign. Treating that as a reversal would make the
    // convexity tripwire fire on arithmetic rather than on geometry.
    const a = { x: 1 / 3, y: 100 / 7 };
    const b = { x: 200 / 3, y: 900 / 7 };
    expect(
      isConvex({
        points: [a, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, b, { x: 200, y: -50 }],
      }),
    ).toBe(true);
  });

  it('rejects a ring with fewer than three points', () => {
    expect(isConvex({ points: [] })).toBe(false);
    expect(isConvex({ points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] })).toBe(false);
  });
});

describe('offsetConvexRing', () => {
  const square: Ring = {
    points: [
      { x: 50, y: 50 },
      { x: -50, y: 50 },
      { x: -50, y: -50 },
      { x: 50, y: -50 },
    ],
  };

  it('pulls every side in by its own distance', () => {
    const inner = unwrap(offsetConvexRing(square, [-10, -10, -10, -10]));
    expect(Math.max(...inner.points.map((p) => p.y))).toBeCloseTo(40, 9);
    expect(Math.min(...inner.points.map((p) => p.x))).toBeCloseTo(-40, 9);
  });

  it('accepts unequal offsets', () => {
    const inner = unwrap(offsetConvexRing(square, [-30, -5, -5, -5]));
    expect(Math.max(...inner.points.map((p) => p.y))).toBeCloseTo(20, 9);
    expect(ringArea(inner)).toBeGreaterThan(0);
  });

  it('rejects an offset past the inradius, which merely rotates the shape', () => {
    // Offsetting a square inward by 60 gives a smaller square turned half a
    // turn: convex, counter-clockwise, positive area, and entirely wrong. Only
    // half-plane containment catches it.
    const result = offsetConvexRing(square, [-60, -60, -60, -60]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/collapse/i);

    const rotated = { points: [{ x: -10, y: -10 }, { x: 10, y: -10 }, { x: 10, y: 10 }, { x: -10, y: 10 }] };
    expect(isConvex(rotated)).toBe(true);
    expect(ringArea(rotated)).toBeGreaterThan(0);
  });

  it('accepts a very thin result, which is narrow rather than invalid', () => {
    expect(offsetConvexRing(square, [-1, -49, -1, -49]).ok).toBe(true);
  });

  it('skips a collinear vertex, which contributes no corner', () => {
    const withMidpoint: Ring = {
      points: [
        { x: 50, y: 50 },
        { x: 0, y: 50 },
        { x: -50, y: 50 },
        { x: -50, y: -50 },
        { x: 50, y: -50 },
      ],
    };
    const inner = unwrap(offsetConvexRing(withMidpoint, [-10, -10, -10, -10, -10]));
    // Five sides in, four corners out: the collinear one has no intersection.
    expect(inner.points).toHaveLength(4);
  });

  it('rejects a ring with fewer than three points', () => {
    const result = offsetConvexRing({ points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }, [-1, -1]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/degenerate/i);
  });

  it('rejects a ring with no area to offset', () => {
    // Three collinear points: every neighbouring pair is parallel, so no
    // corner survives at all.
    const result = offsetConvexRing(
      { points: [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }] },
      [-1, -1, -1],
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/collapse/i);
  });
});

describe('lineIntersection', () => {
  it('finds where two lines cross', () => {
    const point = lineIntersection({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 5, y: -5 }, { x: 0, y: 1 });
    expect(point).not.toBeNull();
    expect(point!.x).toBeCloseTo(5, 10);
    expect(point!.y).toBeCloseTo(0, 10);
  });

  it('returns null for parallel lines', () => {
    expect(
      lineIntersection({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 5 }, { x: 2, y: 0 }),
    ).toBeNull();
  });

  it('returns null for antiparallel lines', () => {
    expect(
      lineIntersection({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 5 }, { x: -1, y: 0 }),
    ).toBeNull();
  });
});

describe('offsetSegment', () => {
  it('pushes a segment along its outward normal', () => {
    const moved = offsetSegment({ x: 10, y: 0 }, { x: -10, y: 0 }, 5);
    // Travelling left along y = 0 puts the outward normal up.
    expect(moved.from).toEqual({ x: 10, y: 5 });
    expect(moved.to).toEqual({ x: -10, y: 5 });
  });

  it('pulls the segment inward for a negative distance', () => {
    const moved = offsetSegment({ x: 10, y: 0 }, { x: -10, y: 0 }, -5);
    expect(moved.from.y).toBeCloseTo(-5, 10);
    expect(moved.to.y).toBeCloseTo(-5, 10);
  });
});
