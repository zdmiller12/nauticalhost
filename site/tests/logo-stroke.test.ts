import { describe, it, expect } from 'vitest';
import {
  DEFAULT_CURVE_RESOLUTION,
  isConvex,
  ringArea,
  type Point,
} from '../src/lib/logo/geometry';
import {
  DEFAULT_MITER_LIMIT,
  castStroke,
  joinWedge,
  wedgePoints,
  type CastInput,
  type JoinStyle,
  type LogoGeometry,
  type SideStyle,
} from '../src/lib/logo/stroke';

const side = (width: number, color = '#000000'): SideStyle => ({ color, opacity: 1, width });

const input = (overrides: Partial<CastInput> = {}): CastInput => ({
  circumradius: 100,
  curveResolution: DEFAULT_CURVE_RESOLUTION,
  miterLimit: DEFAULT_MITER_LIMIT,
  sideStyles: Array.from({ length: 6 }, () => side(10)),
  sides: 6,
  vertexJoins: Array.from({ length: 6 }, () => 'miter' as JoinStyle),
  ...overrides,
});

const cast = (overrides: Partial<CastInput> = {}): LogoGeometry => {
  const result = castStroke(input(overrides));
  if (!result.ok) throw new Error(`expected ok, got error: ${result.error}`);
  return result.value;
};

const uniform = (sides: number, width: number, join: JoinStyle): Partial<CastInput> => ({
  sideStyles: Array.from({ length: sides }, () => side(width)),
  sides,
  // The circle has no vertices, so it carries no joins.
  vertexJoins: Array.from({ length: sides === 1 ? 0 : sides }, () => join),
});

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Distance from a point to the infinite line through `origin` along unit `direction`. */
const distanceToLine = (point: Point, origin: Point, direction: Point): number =>
  Math.abs((point.x - origin.x) * direction.y - (point.y - origin.y) * direction.x);

describe('joinWedge', () => {
  // The top and left sides of a square: outward normals up then left, turning
  // counter-clockwise, which is how a counter-clockwise ring always turns.
  const vertex: Point = { x: -70, y: 70 };
  const normalA: Point = { x: 0, y: 1 };
  const normalB: Point = { x: -1, y: 0 };

  it('holds a constant radius for a round join between equal widths', () => {
    const wedge = joinWedge(vertex, normalA, 12, normalB, 12, 'round', DEFAULT_MITER_LIMIT, 0.01);
    // The arc vertices sit on the circle. The cut is a chord midpoint by
    // construction, so it is excluded here and checked separately below.
    for (const point of [...wedge.before, ...wedge.after]) {
      expect(distance(point, vertex)).toBeCloseTo(12, 9);
    }
    expect(wedge.before.length + wedge.after.length).toBeGreaterThan(2);
  });

  it('interpolates radius across a round join between unequal widths', () => {
    const wedge = joinWedge(vertex, normalA, 4, normalB, 20, 'round', DEFAULT_MITER_LIMIT, 0.01);
    const points = wedgePoints(wedge);
    // The Archimedean spiral: radius runs linearly from one half-width to the
    // other, so it touches both corners exactly.
    expect(distance(points[0], vertex)).toBeCloseTo(4, 9);
    expect(distance(points[points.length - 1], vertex)).toBeCloseTo(20, 9);
    for (let i = 1; i < points.length; i += 1) {
      expect(distance(points[i], vertex)).toBeGreaterThan(distance(points[i - 1], vertex) - 1e-9);
    }
  });

  it('degenerates a one-segment round join into exactly the bevel chord', () => {
    // A tolerance past the radius collapses the arc to a single chord, which is
    // what a bevel already is.
    const round = joinWedge(vertex, normalA, 6, normalB, 6, 'round', DEFAULT_MITER_LIMIT, 1000);
    const bevel = joinWedge(vertex, normalA, 6, normalB, 6, 'bevel', DEFAULT_MITER_LIMIT, 1000);
    expect(round).toEqual(bevel);
  });

  it('puts an unequal-width miter point on both offset lines', () => {
    const halfA = 20;
    const halfB = 5;
    const wedge = joinWedge(vertex, normalA, halfA, normalB, halfB, 'miter', 4, 0.25);
    expect(wedge.before).toEqual([]);
    expect(wedge.after).toEqual([]);

    const cornerA = { x: vertex.x + normalA.x * halfA, y: vertex.y + normalA.y * halfA };
    const cornerB = { x: vertex.x + normalB.x * halfB, y: vertex.y + normalB.y * halfB };
    // Each offset line runs along its side, i.e. perpendicular to its normal.
    expect(distanceToLine(wedge.cut, cornerA, { x: -normalA.y, y: normalA.x })).toBeCloseTo(0, 9);
    expect(distanceToLine(wedge.cut, cornerB, { x: -normalB.y, y: normalB.x })).toBeCloseTo(0, 9);
    // Asymmetric: it reaches further than either half-width.
    expect(distance(wedge.cut, vertex)).toBeGreaterThan(Math.max(halfA, halfB));
  });

  it('falls back to a bevel past the miter limit', () => {
    // A 120 degree normal turn needs a miter reach of 2 half-widths.
    const sharpA: Point = { x: 0, y: 1 };
    const sharpB: Point = { x: -Math.sin(Math.PI / 3), y: -Math.cos(Math.PI / 3) };
    const limited = joinWedge(vertex, sharpA, 10, sharpB, 10, 'miter', 1.1, 0.25);
    const bevel = joinWedge(vertex, sharpA, 10, sharpB, 10, 'bevel', 1.1, 0.25);
    expect(limited).toEqual(bevel);

    const generous = joinWedge(vertex, sharpA, 10, sharpB, 10, 'miter', 100, 0.25);
    expect(generous).not.toEqual(bevel);
    expect(generous.before).toEqual([]);
  });

  it('falls back to a bevel when the two sides are parallel', () => {
    // Antiparallel normals leave the offset lines with no intersection at all.
    const wedge = joinWedge(vertex, { x: 0, y: 1 }, 8, { x: 0, y: -1 }, 8, 'miter', 100, 0.25);
    expect(wedge.before).toHaveLength(1);
    expect(wedge.after).toHaveLength(1);
  });

  it('splits an even-segment arc on an arc vertex', () => {
    const wedge = joinWedge(vertex, normalA, 12, normalB, 12, 'round', DEFAULT_MITER_LIMIT, 0.01);
    const segments = wedge.before.length + wedge.after.length;
    // Even segment counts put the cut exactly on the curve.
    if (segments % 2 === 0) expect(distance(wedge.cut, vertex)).toBeCloseTo(12, 9);
  });

  it('keeps the cut on the wedge boundary between its two halves', () => {
    for (const style of ['bevel', 'miter', 'round'] as JoinStyle[]) {
      const wedge = joinWedge(vertex, normalA, 9, normalB, 15, style, DEFAULT_MITER_LIMIT, 0.25);
      const points = wedgePoints(wedge);
      expect(points[wedge.before.length]).toEqual(wedge.cut);
      expect(points).toHaveLength(wedge.before.length + wedge.after.length + 1);
    }
  });
});

describe('castStroke', () => {
  it('builds one cell per side, index-aligned with its style', () => {
    const styles = [side(10, '#111111'), side(20, '#222222'), side(30, '#333333')];
    const geometry = cast({
      sideStyles: styles,
      sides: 3,
      vertexJoins: ['miter', 'miter', 'miter'],
    });
    expect(geometry.strokeCells).toHaveLength(3);
    geometry.strokeCells.forEach((cell, i) => {
      expect(cell.style).toEqual(styles[i]);
      expect(cell.hole).toBeUndefined();
    });
  });

  it('keeps the interior inside the outer boundary', () => {
    const geometry = cast();
    expect(Math.abs(ringArea(geometry.interior))).toBeLessThan(Math.abs(ringArea(geometry.outer)));
  });

  it('keeps both band boundaries convex and counter-clockwise', () => {
    for (const sides of [1, 3, 4, 5, 6, 7, 8]) {
      for (const join of ['bevel', 'miter', 'round'] as JoinStyle[]) {
        const geometry = cast(uniform(sides, 12, join));
        expect(isConvex(geometry.outer), `outer, ${sides} sides, ${join}`).toBe(true);
        expect(isConvex(geometry.interior), `interior, ${sides} sides, ${join}`).toBe(true);
        expect(ringArea(geometry.outer)).toBeGreaterThan(0);
        expect(ringArea(geometry.interior)).toBeGreaterThan(0);
      }
    }
  });

  it('shares cut edges exactly between adjacent cells', () => {
    // The no-seams guarantee: an untransformed band must have no visible joins.
    const geometry = cast({
      sideStyles: [side(24), side(8), side(16), side(8), side(30), side(8)],
      sides: 6,
      vertexJoins: ['round', 'miter', 'bevel', 'round', 'miter', 'bevel'],
    });
    const cells = geometry.strokeCells;
    for (let i = 0; i < cells.length; i += 1) {
      const current = cells[i].ring.points;
      const previous = cells[(i + cells.length - 1) % cells.length].ring.points;
      const cut = current[0];
      const inner = current[current.length - 1];
      // The previous cell closes across the same cut, in the opposite direction.
      expect(previous[previous.length - 2]).toEqual(inner);
      expect(previous[previous.length - 3]).toEqual(cut);
    }
  });

  it('gives every cell a positive area', () => {
    const geometry = cast({
      sideStyles: [side(24), side(8), side(16), side(8), side(30), side(8)],
      sides: 6,
      vertexJoins: ['round', 'miter', 'bevel', 'round', 'miter', 'bevel'],
    });
    for (const cell of geometry.strokeCells) {
      expect(ringArea(cell.ring)).toBeGreaterThan(0);
    }
  });

  it('makes the circle a single annular cell', () => {
    const geometry = cast({ ...uniform(1, 20, 'miter'), circumradius: 100 });
    expect(geometry.strokeCells).toHaveLength(1);
    const [cell] = geometry.strokeCells;
    expect(cell.hole).toBeDefined();
    for (const point of cell.ring.points) expect(Math.hypot(point.x, point.y)).toBeCloseTo(110, 6);
    for (const point of cell.hole!.points) expect(Math.hypot(point.x, point.y)).toBeCloseTo(90, 6);
    for (const point of geometry.interior.points) {
      expect(Math.hypot(point.x, point.y)).toBeCloseTo(90, 6);
    }
  });

  it('does not alias the interior into the circle cell hole', () => {
    // The pipeline transforms both, so sharing one object would transform twice.
    const geometry = cast(uniform(1, 20, 'miter'));
    expect(geometry.strokeCells[0].hole).not.toBe(geometry.interior);
  });

  it('rejects a side width that would turn the band inside out', () => {
    // Half the width must stay under the inradius, 100*cos(45) for a square.
    const inradius = 100 * Math.cos(Math.PI / 4);
    const tooWide = castStroke(input(uniform(4, inradius * 2 + 1, 'miter')));
    expect(tooWide.ok).toBe(false);
    if (!tooWide.ok) expect(tooWide.error).toMatch(/side 0/i);

    const widest = castStroke(input(uniform(4, inradius * 2 - 0.1, 'miter')));
    expect(widest.ok).toBe(true);
  });

  it('names the offending side when only one is too wide', () => {
    const inradius = 100 * Math.cos(Math.PI / 4);
    const result = castStroke(
      input({
        sideStyles: [side(10), side(10), side(inradius * 2 + 1), side(10)],
        sides: 4,
        vertexJoins: ['miter', 'miter', 'miter', 'miter'],
      }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/side 2/i);
  });

  it('rejects a circle whose stroke swallows its own interior', () => {
    const result = castStroke(input({ ...uniform(1, 200, 'miter'), circumradius: 100 }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/side 0/i);
  });

  it('rejects widths so unequal that the inner boundary degenerates', () => {
    // Every width passes the inradius ceiling on its own, but two neighbours
    // nearly reach the centre while a third stays at the rim, which leaves the
    // inner ring self-intersecting rather than merely small.
    const result = castStroke(
      input({
        sideStyles: [side(0.02), side(170), side(10), side(10), side(170), side(10)],
        sides: 6,
        vertexJoins: Array.from({ length: 6 }, () => 'miter' as JoinStyle),
      }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/width/i);
  });

  it('rejects a style list that does not match the side count', () => {
    const result = castStroke(input({ sideStyles: [side(10)], sides: 6 }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/6/);
  });

  it('rejects a join list that does not match the side count', () => {
    const result = castStroke(input({ vertexJoins: ['miter'] }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/join/i);
  });

  it('requires the circle to carry no joins at all', () => {
    const result = castStroke(
      input({ ...uniform(1, 10, 'miter'), vertexJoins: ['miter'] as JoinStyle[] }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/join/i);
  });

  it('rejects a non-positive line width', () => {
    for (const width of [0, -5, Number.NaN]) {
      const result = castStroke(input(uniform(4, width, 'miter')));
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatch(/width/i);
    }
  });

  it('rejects a miter limit below one', () => {
    const result = castStroke(input({ miterLimit: 0.5 }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/miter limit/i);
  });

  it('passes an invalid side count straight through from the base shape', () => {
    const result = castStroke(input({ ...uniform(2, 10, 'miter'), sides: 2 }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/side count/i);
  });

  it('widens the band as the width grows', () => {
    const thin = cast(uniform(5, 6, 'miter'));
    const thick = cast(uniform(5, 24, 'miter'));
    expect(ringArea(thick.outer)).toBeGreaterThan(ringArea(thin.outer));
    expect(ringArea(thick.interior)).toBeLessThan(ringArea(thin.interior));
  });

  it('puts more points in a round join than a mitered one', () => {
    const mitered = cast(uniform(6, 20, 'miter'));
    const rounded = cast(uniform(6, 20, 'round'));
    expect(rounded.outer.points.length).toBeGreaterThan(mitered.outer.points.length);
  });
});
