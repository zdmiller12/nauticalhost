/**
 * The site mark: a captain's wheel, built out of the logo widget's own parts.
 *
 * The widget cannot draw a wheel. Convexity is a pipeline invariant — the
 * reason none of this needs a polygon-boolean library — and a wheel, with its
 * hollow rim and protruding handles, is about as non-convex as a shape gets.
 *
 * Every *part* of one is convex, though, which turns that limit into a
 * compositional primitive rather than a wall:
 *
 * - the rim is a circle with a band, which is an annulus;
 * - the hub is a smaller one;
 * - a spoke is a square scaled thin along one axis and turned, and because it
 *   runs past the rim, its two ends are the handles. Four bars, eight handles,
 *   which is what a wheel has.
 *
 * So the mark is six ordinary logo definitions stacked. Each is something the
 * widget could export on its own; nothing here reaches past what the catalog
 * already offers, and the geometry comes from `castStroke` and `runPipeline`
 * rather than from hand-drawn path data.
 *
 * Paint is the caller's. These are bare outlines meant to be filled with
 * `currentColor`, so the mark follows the theme instead of carrying the
 * widget's own canvas and interior colours.
 */

import { DEFAULT_CURVE_RESOLUTION, type GeometryResult, type Ring } from './geometry';
import { toScreen } from './render-svg';
import { DEFAULT_MITER_LIMIT, castStroke, type JoinStyle } from './stroke';
import { runPipeline, type TransformStep } from './transform';

export interface WheelOptions {
  /** Half the handle count: each bar crosses the centre and protrudes twice. */
  bars: number;
  /** Canvas the paths are measured in, matching the widget's own convention. */
  canvas: number;
  hubRadius: number;
  hubWidth: number;
  /** How far each bar reaches from the centre, handles included. */
  reach: number;
  rimRadius: number;
  rimWidth: number;
  /** How wide a bar ends up after it is scaled thin. */
  spokeWidth: number;
}

/**
 * Proportioned for a mark about 28px across, so nothing lands under ~2px:
 * at that size the rim band is 3px and a spoke 2.2px.
 */
export const WHEEL: WheelOptions = {
  bars: 4,
  canvas: 1024,
  hubRadius: 72,
  hubWidth: 64,
  reach: 467,
  rimRadius: 320,
  rimWidth: 100,
  spokeWidth: 68,
};

/** One logo definition: a shape, a band, and the steps run over it. */
export interface Piece {
  bandWidth: number;
  circumradius: number;
  sides: number;
  /** Filled through, rather than left hollow like the rim and the hub. */
  solid: boolean;
  steps: TransformStep[];
}

const subpath = (ring: Ring, canvas: number): string =>
  `${ring.points
    .map((point, i) => {
      const { x, y } = toScreen(point, canvas);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join(' ')} Z`;

/** The six definitions the mark is stacked from, in paint order. */
export function wheelPieces(options: WheelOptions): Piece[] {
  const ring = (circumradius: number, bandWidth: number): Piece => ({
    bandWidth,
    circumradius,
    sides: 1,
    solid: false,
    steps: [],
  });

  // A square's inradius is what the bar's half-length comes from, so the
  // square is sized from the reach rather than the other way round.
  const square = options.reach / Math.cos(Math.PI / 4);
  const bars = Array.from({ length: options.bars }, (_, k): Piece => {
    const degrees = (180 * k) / options.bars;
    return {
      bandWidth: 10,
      circumradius: square,
      sides: 4,
      solid: true,
      steps: [
        // Thin along x only: the bar keeps its full length and becomes a
        // spoke, and its two ends clear the rim as handles.
        {
          op: 'scale',
          params: {
            originX: 0,
            originY: 0,
            sx: options.spokeWidth / (2 * options.reach),
            sy: 1,
          },
        },
        { op: 'cornerRadius', params: { radius: options.spokeWidth * 0.42 } },
        { op: 'rotate', params: { degrees, originX: 0, originY: 0 } },
      ],
    };
  });

  return [
    ...bars,
    ring(options.rimRadius, options.rimWidth),
    ring(options.hubRadius, options.hubWidth),
  ];
}

/**
 * Build a list of pieces into SVG path data, one string each.
 *
 * Separate from `wheelPaths` so the failure paths are reachable from a test:
 * the mark's own proportions are fixed and good, so nothing about *them* can
 * exercise what happens when a piece will not cast or will not transform.
 *
 * Invalid input comes back as an error rather than a broken mark, which is the
 * contract the rest of this directory keeps.
 */
export function piecePaths(parts: Piece[], canvas: number): GeometryResult<string[]> {
  const paths: string[] = [];

  for (const piece of parts) {
    const cast = castStroke({
      circumradius: piece.circumradius,
      curveResolution: DEFAULT_CURVE_RESOLUTION,
      miterLimit: DEFAULT_MITER_LIMIT,
      sideStyles: Array.from({ length: piece.sides }, () => ({
        color: '#000',
        opacity: 1,
        width: piece.bandWidth,
      })),
      sides: piece.sides,
      vertexJoins: Array.from(
        { length: piece.sides === 1 ? 0 : piece.sides },
        () => 'miter' as JoinStyle,
      ),
    });
    if (!cast.ok) return cast;

    const run = runPipeline(cast.value, piece.steps, DEFAULT_CURVE_RESOLUTION);
    if (!run.ok) return run;

    // A solid piece is just its outline. A hollow one carries its interior as
    // an even-odd hole, the same way the real renderer punches the canvas.
    const outline = subpath(run.value.outer, canvas);
    paths.push(piece.solid ? outline : `${outline} ${subpath(run.value.interior, canvas)}`);
  }

  return { ok: true, value: paths };
}

/** The site mark, as SVG path data. */
export function wheelPaths(options: WheelOptions): GeometryResult<string[]> {
  return piecePaths(wheelPieces(options), options.canvas);
}
