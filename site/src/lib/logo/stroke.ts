/**
 * Stroke-to-path casting: turn a styled ring into filled polygons.
 *
 * This is the operation Inkscape calls "Stroke to Path", Skia calls
 * `getFillPath`, and Clipper calls `InflatePaths`. It runs **before** any
 * transformation, and that ordering is the point:
 *
 * - Per-side colour and width stop being topological properties ("side 3's
 *   colour" only means something while there still is a side 3) and become
 *   per-feature attributes, which survive any coordinate change.
 * - **SVG cannot express per-side stroke widths at all** — one `<path>` carries
 *   one `stroke-width` — so casting is the only way the per-side definition is
 *   representable in SVG, and it makes SVG, PNG, and ICO derive from identical
 *   geometry with no stroke-scaling ambiguity at 16px.
 *
 * The outer join style never applies to the inner boundary: on a convex ring
 * the inner offsets always converge, so the inner boundary always miters.
 */

import {
  arcSegments,
  basePolygon,
  flattenArc,
  isConvex,
  lineIntersection,
  outwardNormal,
  ringArea,
  type GeometryResult,
  type Point,
  type Ring,
} from './geometry';

export type JoinStyle = 'bevel' | 'miter' | 'round';

export interface SideStyle {
  color: string;
  opacity: number;
  width: number;
}

export interface Cell {
  /** Only the circle populates this: its single cell is an annulus. */
  hole?: Ring;
  ring: Ring;
  style: SideStyle;
}

export interface LogoGeometry {
  /** Inner boundary of the band, which is also the shape interior. */
  interior: Ring;
  /** Outer boundary of the band. */
  outer: Ring;
  /** One per side, index-aligned, each carrying its own style. */
  strokeCells: Cell[];
}

export interface CastInput {
  circumradius: number;
  curveResolution: number;
  miterLimit: number;
  sideStyles: SideStyle[];
  sides: number;
  vertexJoins: JoinStyle[];
}

/**
 * One join's outer boundary, already split into the halves that belong to the
 * two cells either side of it.
 *
 * The split point `cut` is shared by both neighbouring cells by construction,
 * which is what guarantees an untransformed band has no seams: the two cells
 * reference the same coordinates rather than each recomputing them.
 */
export interface JoinWedge {
  /** Boundary points belonging to the following side. */
  after: Point[];
  /** Boundary points belonging to the preceding side. */
  before: Point[];
  cut: Point;
}

/** Matches SVG's `stroke-miterlimit` default. */
export const DEFAULT_MITER_LIMIT = 4;

const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

const along = (vertex: Point, normal: Point, distance: number): Point => ({
  x: vertex.x + normal.x * distance,
  y: vertex.y + normal.y * distance,
});

/** A side runs perpendicular to its outward normal. */
const sideDirection = (normal: Point): Point => ({ x: -normal.y, y: normal.x });

/** The full outer boundary of a join, in ring order. */
export function wedgePoints(wedge: JoinWedge): Point[] {
  return [...wedge.before, wedge.cut, ...wedge.after];
}

/**
 * The outer boundary at one joint, between a side of half-width `halfWidthA`
 * and the next of half-width `halfWidthB`.
 *
 * With unequal widths the two outer corners sit at different distances from the
 * vertex, which each join style handles differently:
 *
 * - **miter** — the offset *lines* still intersect; the miter point is simply
 *   asymmetric, pulled toward the wider side. Exact, no special case.
 * - **bevel** — the straight chord between the corners. Exact.
 * - **round** — no constant-radius arc touches both corners. The exact
 *   generalization is an arc of linearly varying radius, an Archimedean spiral
 *   `r(t) = halfA + t * (halfB - halfA)`, which degenerates correctly in both
 *   directions: equal widths make `r` constant, giving the classic circular
 *   arc, and a single segment gives the bevel chord.
 *
 * Because a bevel *is* the one-segment case, bevel and round share one code
 * path here rather than being special-cased apart.
 */
export function joinWedge(
  vertex: Point,
  normalA: Point,
  halfWidthA: number,
  normalB: Point,
  halfWidthB: number,
  style: JoinStyle,
  miterLimit: number,
  tolerance: number,
): JoinWedge {
  const cornerA = along(vertex, normalA, halfWidthA);
  const cornerB = along(vertex, normalB, halfWidthB);
  const sweep = Math.atan2(
    normalA.x * normalB.y - normalA.y * normalB.x,
    normalA.x * normalB.x + normalA.y * normalB.y,
  );

  if (style === 'miter') {
    const point = lineIntersection(
      cornerA,
      sideDirection(normalA),
      cornerB,
      sideDirection(normalB),
    );
    // The miter ratio is the reach past the vertex measured in half-widths,
    // which for equal widths is SVG's 1/sin(half the interior angle).
    const reach = point === null ? 0 : Math.hypot(point.x - vertex.x, point.y - vertex.y);
    if (point !== null && reach / Math.max(halfWidthA, halfWidthB) <= miterLimit) {
      return { after: [], before: [], cut: point };
    }
    // Parallel sides, or past the limit: fall through to the bevel chord.
  }

  const segments =
    style === 'round' ? arcSegments(Math.max(halfWidthA, halfWidthB), sweep, tolerance) : 1;
  const points = flattenArc(
    vertex,
    Math.atan2(normalA.y, normalA.x),
    sweep,
    (t) => halfWidthA + t * (halfWidthB - halfWidthA),
    segments,
  );

  // Split at the middle of the sweep. An even segment count lands on an arc
  // vertex; an odd one lands mid-segment, and for a single segment that is
  // exactly the chord midpoint, so a bevel splits down its middle.
  if (segments % 2 === 0) {
    const mid = segments / 2;
    return { after: points.slice(mid + 1), before: points.slice(0, mid), cut: points[mid] };
  }
  const last = (segments - 1) / 2;
  return {
    after: points.slice(last + 1),
    before: points.slice(0, last + 1),
    cut: midpoint(points[last], points[last + 1]),
  };
}

/**
 * Cast the styled base shape into two boundary rings plus one styled cell per
 * side. Invalid input comes back as an error rather than bad geometry.
 */
export function castStroke(input: CastInput): GeometryResult<LogoGeometry> {
  const { circumradius, curveResolution, miterLimit, sideStyles, sides, vertexJoins } = input;

  const base = basePolygon(sides, circumradius, curveResolution);
  if (!base.ok) return base;

  if (sideStyles.length !== sides) {
    return { error: `Expected ${sides} side style(s), got ${sideStyles.length}.`, ok: false };
  }
  // A circle has one side and no vertices, so it carries no joins.
  const expectedJoins = sides === 1 ? 0 : sides;
  if (vertexJoins.length !== expectedJoins) {
    return { error: `Expected ${expectedJoins} vertex join(s), got ${vertexJoins.length}.`, ok: false };
  }
  if (!(miterLimit >= 1)) {
    return { error: 'The miter limit must be at least 1.', ok: false };
  }
  for (let i = 0; i < sideStyles.length; i += 1) {
    const { width } = sideStyles[i];
    if (!Number.isFinite(width) || width <= 0) {
      return { error: `Side ${i} needs a positive line width.`, ok: false };
    }
  }

  return sides === 1
    ? castCircle(base.value, circumradius, sideStyles[0])
    : castPolygon(base.value, circumradius, sideStyles, vertexJoins, miterLimit, curveResolution);
}

/**
 * The circle's band is an annulus. Both boundaries reuse the base ring's own
 * angular samples, scaled radially, so the two rings correspond point for point
 * and carry one consistent resolution.
 */
function castCircle(
  base: Ring,
  circumradius: number,
  style: SideStyle,
): GeometryResult<LogoGeometry> {
  const half = style.width / 2;
  if (half >= circumradius) {
    return { error: 'Side 0 is too wide: the stroke would swallow the interior.', ok: false };
  }
  const scaled = (factor: number): Ring => ({
    points: base.points.map((point) => ({ x: point.x * factor, y: point.y * factor })),
  });
  const outer = scaled((circumradius + half) / circumradius);
  return {
    ok: true,
    value: {
      // Built twice on purpose: the pipeline transforms the interior and every
      // cell hole, so one shared object would be transformed twice.
      interior: scaled((circumradius - half) / circumradius),
      outer,
      strokeCells: [{ hole: scaled((circumradius - half) / circumradius), ring: outer, style }],
    },
  };
}

function castPolygon(
  base: Ring,
  circumradius: number,
  sideStyles: SideStyle[],
  vertexJoins: JoinStyle[],
  miterLimit: number,
  tolerance: number,
): GeometryResult<LogoGeometry> {
  const vertices = base.points;
  const count = vertices.length;
  const halves = sideStyles.map((style) => style.width / 2);
  const inradius = circumradius * Math.cos(Math.PI / count);

  for (let i = 0; i < count; i += 1) {
    if (halves[i] >= inradius) {
      return { error: `Side ${i} is too wide: the inner boundary would turn inside out.`, ok: false };
    }
  }

  const normals = vertices.map((point, i) => outwardNormal(point, vertices[(i + 1) % count]));
  const previous = (i: number): number => (i + count - 1) % count;

  // The inner boundary always miters: on a convex ring the inward offsets of
  // two adjacent sides always converge, so there is no join style to apply.
  const interiorPoints: Point[] = vertices.map((_, j) => {
    const back = previous(j);
    // Never null: adjacent sides of a regular n-gon differ in direction by
    // 2*pi/n, which is non-zero for every n this function accepts, and the
    // caller has already validated the side count.
    return lineIntersection(
      along(vertices[back], normals[back], -halves[back]),
      sideDirection(normals[back]),
      along(vertices[j], normals[j], -halves[j]),
      sideDirection(normals[j]),
    )!;
  });
  const interior: Ring = { points: interiorPoints };

  // Each side's inward offset line passes on the far side of the centre, so the
  // half-planes always intersect in a convex region containing the centre. The
  // ring built above only traces that region's boundary while every side still
  // contributes an edge; widths unequal enough to make one side redundant leave
  // the ring self-intersecting instead, which this catches.
  if (ringArea(interior) <= 0 || !isConvex(interior)) {
    return {
      error: 'These side widths are too unequal: the inner boundary degenerates.',
      ok: false,
    };
  }

  const wedges = vertices.map((vertex, j) => {
    const back = previous(j);
    return joinWedge(
      vertex,
      normals[back],
      halves[back],
      normals[j],
      halves[j],
      vertexJoins[j],
      miterLimit,
      tolerance,
    );
  });

  const outer: Ring = { points: wedges.flatMap(wedgePoints) };

  // Cell `i` runs along side `i`'s outer offset between the two cuts that bound
  // it, crosses to the inner boundary, and comes back — taking with it the half
  // of each join wedge on its side of the cut. Neighbours reference the same
  // `cut` and interior points, so the shared edges match exactly.
  const strokeCells: Cell[] = sideStyles.map((style, i) => {
    const ahead = (i + 1) % count;
    return {
      ring: {
        points: [
          wedges[i].cut,
          ...wedges[i].after,
          ...wedges[ahead].before,
          wedges[ahead].cut,
          interiorPoints[ahead],
          interiorPoints[i],
        ],
      },
      style,
    };
  });

  return { ok: true, value: { interior, outer, strokeCells } };
}
