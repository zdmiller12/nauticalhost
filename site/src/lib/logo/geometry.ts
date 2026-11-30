/**
 * Base geometry for the Define a Logo widget: points, rings, the base shape's
 * vertex numbering, arc flattening, and the line primitives the casting and
 * transformation modules both need.
 *
 * Everything here works in **user units with the origin at the canvas centre
 * and the y-axis up** — the mathematical convention, so that counter-clockwise
 * is positive as the feature request requires. The flip to screen coordinates
 * happens once, inside each renderer.
 */

export interface Point {
  x: number;
  y: number;
}

export interface Ring {
  /** Closed, counter-clockwise, first point not repeated. */
  points: Point[];
}

/**
 * The result convention for this whole directory: invalid input comes back as
 * an error value rather than an exception, so the widget can show a message
 * and the tests can assert on the failure path.
 */
export type GeometryResult<T> = { ok: true; value: T } | { ok: false; error: string };

export const DEFAULT_CANVAS_SIZE = 1024;
/**
 * How much of the canvas the mark spans, as a radius.
 *
 * Fixed rather than offered as a control: a logo is rasterized into whatever
 * box it lands in, so its size relative to its own frame is a property of the
 * export, not a choice. Holding it constant also makes side widths — which are
 * absolute — mean the same thing from one logo to the next.
 */
export const DEFAULT_CIRCUMRADIUS = DEFAULT_CANVAS_SIZE * 0.4;
export const DEFAULT_CURVE_RESOLUTION = 0.25;
export const MAX_SIDES = 8;
export const MIN_POLYGON_SIDES = 3;

/** Below this, two directions count as parallel and lines as non-intersecting. */
const PARALLEL_EPSILON = 1e-12;

/**
 * Turns shallower than this count as collinear in `isConvex`. Expressed as the
 * sine of the turn angle, so it is scale-free: roughly a thousandth of a degree.
 */
const COLLINEAR_SINE = 1e-9;

/**
 * Slack allowed when testing whether an offset vertex still lies inside every
 * side's half-plane. Vertices legitimately sit exactly on two of those planes,
 * so the comparison needs room for rounding; user units run to a few hundred,
 * which leaves this many orders of magnitude of headroom.
 */
const HALF_PLANE_EPSILON = 1e-6;

/**
 * Ceiling on the segments any single arc is flattened into. Bounds the size of
 * every exported file no matter how tight a tolerance the caller asks for.
 */
export const MAX_ARC_SEGMENTS = 2048;

const TAU = 2 * Math.PI;

/**
 * Where vertex `k` sits, in radians counter-clockwise from the positive x-axis.
 *
 * Odd side counts put vertex 0 at 12 o'clock. Even side counts back off half a
 * step so that side 0 — which runs from vertex 0 to vertex 1 — straddles the
 * vertical and therefore lies horizontal across the top. Both are what the
 * feature request specifies.
 */
export function vertexAngles(sides: number): number[] {
  const step = TAU / sides;
  const start = sides % 2 === 1 ? Math.PI / 2 : Math.PI / 2 - Math.PI / sides;
  return Array.from({ length: sides }, (_, k) => (((start + k * step) % TAU) + TAU) % TAU);
}

/** Scale a vector to unit length. The zero vector has no direction, so it passes through. */
export function normalize(vector: Point): Point {
  const length = Math.hypot(vector.x, vector.y);
  if (length === 0) return { x: 0, y: 0 };
  return { x: vector.x / length, y: vector.y / length };
}

/**
 * The outward unit normal of the side running `from` -> `to`.
 *
 * For counter-clockwise vertices in a y-up frame this is `(dy, -dx)` normalized.
 * Check: the top side of a square runs leftward, giving `(0, +1)` — up, which
 * is outward.
 */
export function outwardNormal(from: Point, to: Point): Point {
  return normalize({ x: to.y - from.y, y: -(to.x - from.x) });
}

/**
 * How many straight segments approximate an arc of `radius` over `sweep`
 * radians without the chord ever straying further than `tolerance` from the
 * true curve.
 *
 * `min(tolerance, radius)` keeps `acos` inside its domain when the tolerance is
 * the larger of the two; a loose tolerance then yields a single chord, which is
 * exactly how a round join degenerates into a bevel.
 */
export function arcSegments(radius: number, sweep: number, tolerance: number): number {
  if (radius <= 0) return 1;
  const halfAngle = Math.acos(1 - Math.min(tolerance, radius) / radius);
  // A tolerance of zero asks for an exact curve, which no polygon delivers, so
  // it lands on the cap rather than dividing by zero. The cap also keeps a very
  // tight tolerance from putting millions of points into every exported file.
  const needed = halfAngle > 0 ? Math.ceil(Math.abs(sweep) / (2 * halfAngle)) : MAX_ARC_SEGMENTS;
  return Math.min(MAX_ARC_SEGMENTS, Math.max(1, needed));
}

/**
 * Flatten an arc into `segments + 1` points, **both endpoints included**.
 *
 * `radiusAt` receives the fraction of the sweep travelled, which lets one
 * function serve both the constant-radius circular arc and the linearly
 * varying radius an unequal-width round join needs. A caller building a closed
 * ring drops the duplicated final point.
 */
export function flattenArc(
  centre: Point,
  startAngle: number,
  sweep: number,
  radiusAt: (t: number) => number,
  segments: number,
): Point[] {
  return Array.from({ length: segments + 1 }, (_, i) => {
    const t = i / segments;
    const angle = startAngle + sweep * t;
    const radius = radiusAt(t);
    return { x: centre.x + radius * Math.cos(angle), y: centre.y + radius * Math.sin(angle) };
  });
}

/**
 * The starting shape: a regular polygon of `sides` sides, or the circle when
 * `sides` is 1. Counter-clockwise, centred on the origin.
 *
 * The circle is flattened here rather than carried as a special case through
 * the rest of the pipeline, so every downstream module sees only rings.
 */
export function basePolygon(
  sides: number,
  circumradius: number,
  tolerance: number = DEFAULT_CURVE_RESOLUTION,
): GeometryResult<Ring> {
  if (!Number.isInteger(sides)) {
    return { error: 'Side count must be a whole number.', ok: false };
  }
  if (sides !== 1 && (sides < MIN_POLYGON_SIDES || sides > MAX_SIDES)) {
    return {
      error: `Side count must be 1 for a circle, or ${MIN_POLYGON_SIDES}–${MAX_SIDES} for a polygon.`,
      ok: false,
    };
  }
  if (!Number.isFinite(circumradius) || circumradius <= 0) {
    return { error: 'The circumradius must be a positive number.', ok: false };
  }

  if (sides === 1) {
    const segments = arcSegments(circumradius, TAU, tolerance);
    // Drop the final point: it repeats the first, and rings are closed by
    // convention rather than by a repeated vertex.
    const points = flattenArc({ x: 0, y: 0 }, 0, TAU, () => circumradius, segments).slice(0, -1);
    return { ok: true, value: { points } };
  }

  const points = vertexAngles(sides).map((angle) => ({
    x: circumradius * Math.cos(angle),
    y: circumradius * Math.sin(angle),
  }));
  return { ok: true, value: { points } };
}

/** Twice-signed-area over two: positive when the ring winds counter-clockwise. */
export function ringArea(ring: Ring): number {
  const { points } = ring;
  if (points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

/**
 * Whether every turn in the ring goes the same way, collinear points allowed.
 *
 * This is the tripwire for the pipeline's convexity invariant — see
 * `transform.ts` for why that invariant is load-bearing.
 *
 * The comparison is against a *relative* threshold, not zero. Dividing the
 * cross product by both edge lengths turns it into the sine of the turn angle,
 * so `COLLINEAR_SINE` is an angular tolerance that behaves the same at any
 * coordinate scale. Exact zero would be useless here: rings legitimately carry
 * collinear points — a split join, a simplified edge — and in floating point
 * those produce noise of either sign, which a zero test reads as a reversal.
 */
export function isConvex(ring: Ring): boolean {
  const { points } = ring;
  if (points.length < 3) return false;
  let sign = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const c = points[(i + 2) % points.length];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    const scale = Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - b.x, c.y - b.y);
    if (Math.abs(cross) <= COLLINEAR_SINE * scale) continue;
    const current = Math.sign(cross);
    if (sign === 0) sign = current;
    else if (current !== sign) return false;
  }
  return true;
}

/**
 * Where the infinite lines through `aPoint` along `aDirection` and through
 * `bPoint` along `bDirection` cross, or null when they are parallel.
 *
 * Used for miter points on the outer ring and, unconditionally, for the inner
 * ring where a convex shape's offsets always converge.
 */
export function lineIntersection(
  aPoint: Point,
  aDirection: Point,
  bPoint: Point,
  bDirection: Point,
): Point | null {
  const denominator = aDirection.x * bDirection.y - aDirection.y * bDirection.x;
  if (Math.abs(denominator) < PARALLEL_EPSILON) return null;
  const t =
    ((bPoint.x - aPoint.x) * bDirection.y - (bPoint.y - aPoint.y) * bDirection.x) / denominator;
  return { x: aPoint.x + aDirection.x * t, y: aPoint.y + aDirection.y * t };
}

/**
 * Offset every side of a convex ring by its own signed distance, mitering at
 * each corner, and verify the result did not turn inside out.
 *
 * Shared by the casting step's interior boundary and by an inward `buffer`,
 * which are the same operation. Corners are always the miter intersection: on a
 * convex ring, two adjacent *inward* offsets always converge, so there is no
 * join style to apply.
 *
 * The validity test is **half-plane containment** — every resulting vertex must
 * satisfy every side's offset constraint, not merely the two it was built from.
 * Checking area and convexity is not enough: offsetting a square inward past
 * its inradius yields a smaller square rotated by half a turn, which is convex
 * and counter-clockwise and has positive area while being entirely wrong. The
 * same failure appears when widths are unequal enough that one side's offset
 * line stops contributing an edge at all.
 */
export function offsetConvexRing(ring: Ring, offsets: number[]): GeometryResult<Ring> {
  const { points } = ring;
  const count = points.length;
  if (count < 3) return { error: 'Cannot offset a degenerate ring.', ok: false };

  const normals = points.map((point, i) => outwardNormal(point, points[(i + 1) % count]));
  const moved: Point[] = [];
  for (let j = 0; j < count; j += 1) {
    const back = (j + count - 1) % count;
    const corner = lineIntersection(
      offsetSegment(points[back], points[(back + 1) % count], offsets[back]).from,
      { x: -normals[back].y, y: normals[back].x },
      offsetSegment(points[j], points[(j + 1) % count], offsets[j]).from,
      { x: -normals[j].y, y: normals[j].x },
    );
    // Parallel neighbours mean a collinear vertex, which contributes no corner.
    if (corner !== null) moved.push(corner);
  }

  if (moved.length < 3) return { error: 'Those offsets collapse the shape.', ok: false };
  const contained = moved.every((candidate) =>
    points.every((vertex, i) => {
      const limit = vertex.x * normals[i].x + vertex.y * normals[i].y + offsets[i];
      const reach = candidate.x * normals[i].x + candidate.y * normals[i].y;
      return reach <= limit + HALF_PLANE_EPSILON;
    }),
  );
  if (!contained) return { error: 'Those offsets collapse the shape.', ok: false };
  return { ok: true, value: { points: moved } };
}

/** A side's centreline pushed `distance` along its outward normal. */
export function offsetSegment(
  from: Point,
  to: Point,
  distance: number,
): { from: Point; to: Point } {
  const normal = outwardNormal(from, to);
  return {
    from: { x: from.x + normal.x * distance, y: from.y + normal.y * distance },
    to: { x: to.x + normal.x * distance, y: to.y + normal.y * distance },
  };
}
