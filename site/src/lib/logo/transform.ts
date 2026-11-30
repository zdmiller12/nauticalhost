/**
 * The ten transformations and the sequential pipeline that runs them.
 *
 * ## The convexity invariant
 *
 * Every operation here preserves convexity, and that is load-bearing: the
 * inward offset of a *convex* ring never self-intersects, which is the only
 * reason this module needs no polygon-boolean library.
 *
 * - every regular polygon and the circle is convex;
 * - affine maps preserve convexity;
 * - the offset of a convex set is convex;
 * - Douglas-Peucker keeps a subset of a convex ring's vertices, so it stays convex;
 * - the convex hull is convex by definition;
 * - Chaikin subdivision of a convex ring is convex;
 * - filleting a convex corner stays inside the corner, so it stays convex.
 *
 * **The first operation added that can produce a non-convex ring breaks this**
 * and does require a boolean library — `clipper2-js` is the candidate. Union,
 * difference, and intersection against a second shape were considered and
 * deliberately excluded for exactly this reason. The convexity sweep in
 * `tests/logo-transform.test.ts` is the tripwire; it is driven off the catalog,
 * so a new entry cannot dodge it.
 */

import { MAX_PIPELINE_STEPS, findTransform, type ParamSpec } from './catalog';
import {
  arcSegments,
  flattenArc,
  normalize,
  offsetConvexRing,
  outwardNormal,
  ringArea,
  type GeometryResult,
  type Point,
  type Ring,
} from './geometry';
import { DEFAULT_MITER_LIMIT, wedgePoints, joinWedge, type Cell, type JoinStyle, type LogoGeometry } from './stroke';

export interface TransformStep {
  op: string;
  params: Record<string, number | string>;
}

/**
 * An affine map as `[a, b, c, d, e, f]`, matching SVG's `matrix()`:
 * `x' = a*x + c*y + e` and `y' = b*x + d*y + f`.
 */
export type Matrix = readonly [number, number, number, number, number, number];

/** Turns shallower than this are treated as straight when filleting. */
const STRAIGHT_SINE = 1e-9;

/** Points closer than this are merged after an offset. */
const DUPLICATE_DISTANCE = 1e-9;

const DEGREES = Math.PI / 180;

export function identityMatrix(): Matrix {
  return [1, 0, 0, 1, 0, 0];
}

/** `outer` applied after `inner`. */
export function composeMatrix(outer: Matrix, inner: Matrix): Matrix {
  const [a1, b1, c1, d1, e1, f1] = outer;
  const [a2, b2, c2, d2, e2, f2] = inner;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

export function applyMatrixToRing(matrix: Matrix, ring: Ring): Ring {
  const [a, b, c, d, e, f] = matrix;
  return {
    points: ring.points.map((point) => ({
      x: a * point.x + c * point.y + e,
      y: b * point.x + d * point.y + f,
    })),
  };
}

const paramSpec = (step: TransformStep, name: string): ParamSpec =>
  findTransform(step.op)!.params.find((param) => param.name === name)!;

/** A parameter's value, falling back to its catalog default when absent. */
const numberParam = (step: TransformStep, name: string): number => {
  const value = step.params[name];
  return typeof value === 'number' ? value : (paramSpec(step, name).default as number);
};

const stringParam = (step: TransformStep, name: string): string => {
  const value = step.params[name];
  return typeof value === 'string' ? value : (paramSpec(step, name).default as string);
};

/**
 * The affine matrix for a step, or null when the step is a shape operation.
 */
export function matrixForStep(step: TransformStep): Matrix | null {
  switch (step.op) {
    case 'translate':
      return [1, 0, 0, 1, numberParam(step, 'dx'), numberParam(step, 'dy')];
    case 'rotate': {
      const angle = numberParam(step, 'degrees') * DEGREES;
      const originX = numberParam(step, 'originX');
      const originY = numberParam(step, 'originY');
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      // Counter-clockwise in a y-up frame, which is what the request requires.
      return [
        cos,
        sin,
        -sin,
        cos,
        originX - (originX * cos - originY * sin),
        originY - (originX * sin + originY * cos),
      ];
    }
    case 'scale': {
      const sx = numberParam(step, 'sx');
      const sy = numberParam(step, 'sy');
      const originX = numberParam(step, 'originX');
      const originY = numberParam(step, 'originY');
      return [sx, 0, 0, sy, originX * (1 - sx), originY * (1 - sy)];
    }
    case 'reflect': {
      const axis = stringParam(step, 'axis');
      if (axis === 'x') return [1, 0, 0, -1, 0, 0];
      if (axis === 'y') return [-1, 0, 0, 1, 0, 0];
      // A mirror across a line at `degrees` through the centre.
      const doubled = 2 * numberParam(step, 'degrees') * DEGREES;
      return [Math.cos(doubled), Math.sin(doubled), Math.sin(doubled), -Math.cos(doubled), 0, 0];
    }
    case 'shear':
      return [1, numberParam(step, 'ay'), numberParam(step, 'ax'), 1, 0, 0];
    default:
      return null;
  }
}

const along = (point: Point, normal: Point, distance: number): Point => ({
  x: point.x + normal.x * distance,
  y: point.y + normal.y * distance,
});

/** Drop points that coincide with their predecessor, cyclically. */
function dedupe(points: Point[]): Point[] {
  return points.filter((point, i) => {
    const previous = points[(i + points.length - 1) % points.length];
    return Math.hypot(point.x - previous.x, point.y - previous.y) > DUPLICATE_DISTANCE;
  });
}

/**
 * Grow or shrink a convex ring by a fixed distance.
 *
 * Outward, the join style decides each corner. Inward, the offset lines of two
 * adjacent sides always converge on a convex ring, so the corner is always the
 * miter intersection and there is no style to apply — the same asymmetry the
 * casting step has.
 */
export function bufferRing(
  ring: Ring,
  distance: number,
  join: string,
  tolerance: number,
): GeometryResult<Ring> {
  if (distance === 0) return { ok: true, value: ring };
  const points = ring.points;
  const count = points.length;
  if (count < 3) return { error: 'Cannot buffer a degenerate ring.', ok: false };

  const normals = points.map((point, i) => outwardNormal(point, points[(i + 1) % count]));
  const back = (i: number): number => (i + count - 1) % count;

  if (distance < 0) {
    const shrunk = offsetConvexRing(ring, points.map(() => distance));
    if (!shrunk.ok) return { error: 'That buffer distance collapses the shape.', ok: false };
    return { ok: true, value: { points: dedupe(shrunk.value.points) } };
  }

  const grown = points.flatMap((vertex, j) => {
    const last = back(j);
    return wedgePoints(
      joinWedge(
        vertex,
        normals[last],
        distance,
        normals[j],
        distance,
        join as JoinStyle,
        DEFAULT_MITER_LIMIT,
        tolerance,
      ),
    );
  });
  return { ok: true, value: { points: dedupe(grown) } };
}

/** Perpendicular distance from `point` to the segment's infinite line. */
function perpendicularDistance(point: Point, from: Point, to: Point): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  // A zero-length chord happens at the top of a closed ring, where the first
  // and last points coincide; distance from the shared point is the right answer.
  if (length === 0) return Math.hypot(point.x - from.x, point.y - from.y);
  return Math.abs((point.x - from.x) * dy - (point.y - from.y) * dx) / length;
}

function douglasPeucker(points: Point[], tolerance: number): Point[] {
  if (points.length <= 2) return points;
  const first = points[0];
  const last = points[points.length - 1];
  let index = 0;
  let furthest = -1;
  for (let i = 1; i < points.length - 1; i += 1) {
    const distance = perpendicularDistance(points[i], first, last);
    if (distance > furthest) {
      furthest = distance;
      index = i;
    }
  }
  if (furthest <= tolerance) return [first, last];
  return [
    ...douglasPeucker(points.slice(0, index + 1), tolerance).slice(0, -1),
    ...douglasPeucker(points.slice(index), tolerance),
  ];
}

/** Douglas-Peucker on a closed ring, never reducing it below a triangle. */
export function simplifyRing(ring: Ring, tolerance: number): Ring {
  if (ring.points.length <= 3) return ring;
  const simplified = douglasPeucker([...ring.points, ring.points[0]], tolerance).slice(0, -1);
  return simplified.length >= 3 ? { points: simplified } : ring;
}

/** Andrew's monotone chain, returning a counter-clockwise hull. */
export function convexHullRing(ring: Ring): Ring {
  if (ring.points.length < 3) return ring;
  const sorted = [...ring.points].sort((a, b) => a.x - b.x || a.y - b.y);
  const turn = (o: Point, a: Point, b: Point): number =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const chain = (sequence: Point[]): Point[] => {
    const stack: Point[] = [];
    for (const point of sequence) {
      while (stack.length >= 2 && turn(stack[stack.length - 2], stack[stack.length - 1], point) <= 0) {
        stack.pop();
      }
      stack.push(point);
    }
    return stack;
  };
  const lower = chain(sorted);
  const upper = chain([...sorted].reverse());
  return { points: [...lower.slice(0, -1), ...upper.slice(0, -1)] };
}

/** Chaikin subdivision on a closed ring. Each pass doubles the point count. */
export function smoothRing(ring: Ring, iterations: number): Ring {
  let points = ring.points;
  for (let pass = 0; pass < iterations; pass += 1) {
    const next: Point[] = [];
    for (let i = 0; i < points.length; i += 1) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
      next.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
    }
    points = next;
  }
  return { points };
}

/**
 * Replace each corner with a tangent arc.
 *
 * The radius is clamped to what the two adjacent edges can carry — half of the
 * shorter one — so adjacent fillets can never overlap and eat each other.
 */
export function cornerRadiusRing(ring: Ring, radius: number, tolerance: number): Ring {
  if (radius <= 0 || ring.points.length < 3) return ring;
  const points = ring.points;
  const count = points.length;
  const filleted: Point[] = [];

  for (let i = 0; i < count; i += 1) {
    const previous = points[(i + count - 1) % count];
    const vertex = points[i];
    const next = points[(i + 1) % count];
    const incoming = normalize({ x: vertex.x - previous.x, y: vertex.y - previous.y });
    const outgoing = normalize({ x: next.x - vertex.x, y: next.y - vertex.y });
    const turn = Math.atan2(
      incoming.x * outgoing.y - incoming.y * outgoing.x,
      incoming.x * outgoing.x + incoming.y * outgoing.y,
    );
    if (Math.abs(Math.sin(turn)) < STRAIGHT_SINE) {
      filleted.push(vertex);
      continue;
    }

    const half = Math.tan((Math.PI - Math.abs(turn)) / 2);
    const longest =
      Math.min(
        Math.hypot(vertex.x - previous.x, vertex.y - previous.y),
        Math.hypot(next.x - vertex.x, next.y - vertex.y),
      ) / 2;
    const tangent = Math.min(radius / half, longest);
    const arcRadius = tangent * half;
    const start = along(vertex, incoming, -tangent);
    // The arc centre sits off the incoming edge, on the side the ring turns to.
    const inward = { x: -incoming.y * Math.sign(turn), y: incoming.x * Math.sign(turn) };
    const centre = along(start, inward, arcRadius);
    filleted.push(
      ...flattenArc(
        centre,
        Math.atan2(start.y - centre.y, start.x - centre.x),
        turn,
        () => arcRadius,
        arcSegments(arcRadius, Math.abs(turn), tolerance),
      ),
    );
  }
  return { points: dedupe(filleted) };
}

type RingOp = (ring: Ring) => GeometryResult<Ring>;

/** Reflection flips winding, and every consumer downstream assumes CCW. */
const ensureCounterClockwise = (ring: Ring): Ring =>
  ringArea(ring) < 0 ? { points: [...ring.points].reverse() } : ring;

const shapeOp = (step: TransformStep, tolerance: number): RingOp => {
  switch (step.op) {
    case 'buffer':
      return (ring) =>
        bufferRing(ring, numberParam(step, 'distance'), stringParam(step, 'join'), tolerance);
    case 'simplify':
      return (ring) => ({ ok: true, value: simplifyRing(ring, numberParam(step, 'tolerance')) });
    case 'convexHull':
      return (ring) => ({ ok: true, value: convexHullRing(ring) });
    case 'smooth':
      return (ring) => ({ ok: true, value: smoothRing(ring, numberParam(step, 'iterations')) });
    // Every catalog id is either affine or one of these, and the caller has
    // already rejected ids that are in neither.
    default:
      return (ring) => ({
        ok: true,
        value: cornerRadiusRing(ring, numberParam(step, 'radius'), tolerance),
      });
  }
};

/**
 * Turn a step list into ring operations, folding each **run** of affine steps
 * into one matrix.
 *
 * The folding is per run, not across the whole list: a single matrix for every
 * affine step regardless of position would hoist a translate across a buffer
 * and silently change the result.
 */
function buildOps(steps: TransformStep[], tolerance: number): GeometryResult<RingOp[]> {
  const ops: RingOp[] = [];
  let pending: Matrix | null = null;

  const flush = (): void => {
    if (pending === null) return;
    const matrix = pending;
    ops.push((ring) => ({
      ok: true,
      value: ensureCounterClockwise(applyMatrixToRing(matrix, ring)),
    }));
    pending = null;
  };

  for (const step of steps) {
    if (findTransform(step.op) === undefined) {
      return { error: `Unknown transformation "${step.op}".`, ok: false };
    }
    const matrix = matrixForStep(step);
    if (matrix !== null) {
      pending = pending === null ? matrix : composeMatrix(matrix, pending);
      continue;
    }
    flush();
    ops.push(shapeOp(step, tolerance));
  }
  flush();
  return { ok: true, value: ops };
}

/**
 * Run the pipeline over every ring of the cast geometry: the interior, the
 * outer boundary, and each cell's ring and hole.
 */
export function runPipeline(
  geometry: LogoGeometry,
  steps: TransformStep[],
  tolerance: number,
): GeometryResult<LogoGeometry> {
  if (steps.length > MAX_PIPELINE_STEPS) {
    return { error: `A pipeline runs at most ${MAX_PIPELINE_STEPS} steps.`, ok: false };
  }
  const ops = buildOps(steps, tolerance);
  if (!ops.ok) return ops;

  const applyAll = (ring: Ring): GeometryResult<Ring> => {
    let current = ring;
    for (const op of ops.value) {
      const next = op(current);
      if (!next.ok) return next;
      current = next.value;
    }
    return { ok: true, value: current };
  };

  // Every ring goes through one call site, which collects failures rather than
  // returning at each one. A per-ring early return would read more naturally
  // but gives each ring its own unreachable error branch: the interior is
  // strictly inside the outer boundary, so no operation can fail on the outer
  // ring while succeeding on the interior.
  const failures: string[] = [];
  const transform = (ring: Ring): Ring => {
    const result = applyAll(ring);
    if (result.ok) return result.value;
    failures.push(result.error);
    return ring;
  };

  const interior = transform(geometry.interior);
  const outer = transform(geometry.outer);
  const strokeCells: Cell[] = geometry.strokeCells.map((cell) => ({
    ...(cell.hole === undefined ? {} : { hole: transform(cell.hole) }),
    ring: transform(cell.ring),
    style: cell.style,
  }));

  if (failures.length > 0) return { error: failures[0], ok: false };
  return { ok: true, value: { interior, outer, strokeCells } };
}
