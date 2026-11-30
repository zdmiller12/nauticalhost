/**
 * The transformation catalog, as data.
 *
 * The widget renders its own controls from these entries: `kind` selects the
 * control, `min`/`max`/`step` become its thresholds, and `options`
 * pre-populates enumerations. Adding an operation is one entry here plus one
 * implementation in `transform.ts` and needs no interface change — the same
 * registry discipline the widget list itself uses.
 *
 * `catalog.ts` holds no behaviour, so it stays free of imports and the bounds
 * declared here are enforced in exactly one place, `definition.ts`.
 */

export interface ParamSpec {
  default: number | string;
  kind: 'angle' | 'enum' | 'integer' | 'length' | 'ratio';
  label: string;
  max?: number;
  min?: number;
  name: string;
  /** For `kind: 'enum'`, the choices a `<select>` is pre-populated with. */
  options?: string[];
  required: boolean;
  step?: number;
}

export interface TransformSpec {
  /** Parameters for the built-in before/after diagram. Merged over defaults. */
  demo: Record<string, number | string>;
  /** Side count the diagram is drawn on, when 6 would not show the effect. */
  demoSides?: number;
  docsUrl: string;
  group: 'affine' | 'shape';
  id: string;
  name: string;
  params: ParamSpec[];
  summary: string;
  /** When and why to reach for it, shown beside the diagram. */
  whenToUse: string;
}

/** The feature request's cap on pipeline length. */
export const MAX_PIPELINE_STEPS = 5;

const MDN = 'https://developer.mozilla.org/en-US/docs/Web/CSS/transform-function';

/** Where a transformation may move a point to, in user units. */
const EXTENT = 512;

const origin = (axis: 'X' | 'Y'): ParamSpec => ({
  default: 0,
  kind: 'length',
  label: `Origin ${axis.toLowerCase()}`,
  max: EXTENT,
  min: -EXTENT,
  name: `origin${axis}`,
  required: false,
  step: 1,
});

export const CATALOG: TransformSpec[] = [
  {
    demo: { dx: 170, dy: -120 },
    docsUrl: `${MDN}/translate`,
    group: 'affine',
    id: 'translate',
    name: 'Translate',
    params: [
      {
        default: 0,
        kind: 'length',
        label: 'Move x',
        max: EXTENT,
        min: -EXTENT,
        name: 'dx',
        required: true,
        step: 1,
      },
      {
        default: 0,
        kind: 'length',
        label: 'Move y',
        max: EXTENT,
        min: -EXTENT,
        name: 'dy',
        required: true,
        step: 1,
      },
    ],
    summary: 'Slide the shape across the canvas without changing its size.',
    whenToUse:
      'Nudging the mark off-centre so it sits well inside a square favicon, or setting up a later rotate about the canvas origin.',
  },
  {
    demo: { degrees: 24 },
    docsUrl: `${MDN}/rotate`,
    group: 'affine',
    id: 'rotate',
    name: 'Rotate',
    params: [
      {
        default: 0,
        kind: 'angle',
        label: 'Degrees counter-clockwise',
        max: 360,
        min: -360,
        name: 'degrees',
        required: true,
        step: 1,
      },
      origin('X'),
      origin('Y'),
    ],
    summary: 'Turn the shape about a point. Counter-clockwise is positive.',
    whenToUse:
      'Standing a flat-topped polygon on a point, or tilting the whole mark. Rotating about a point other than the centre swings the shape around that point.',
  },
  {
    demo: { sx: 1.5, sy: 0.72 },
    docsUrl: `${MDN}/scale`,
    group: 'affine',
    id: 'scale',
    name: 'Scale',
    params: [
      {
        default: 1,
        kind: 'ratio',
        label: 'Scale x',
        max: 20,
        min: 0.05,
        name: 'sx',
        required: true,
        step: 0.05,
      },
      {
        default: 1,
        kind: 'ratio',
        label: 'Scale y',
        max: 20,
        min: 0.05,
        name: 'sy',
        required: true,
        step: 0.05,
      },
      origin('X'),
      origin('Y'),
    ],
    summary: 'Grow or shrink the shape. Unequal factors make the band thicker on one axis.',
    whenToUse:
      'Flattening or stretching the mark. Unequal factors stretch the band too, so sides facing the stretched axis come out thicker.',
  },
  {
    demo: { axis: 'line', degrees: 30 },
    docsUrl: 'https://en.wikipedia.org/wiki/Reflection_(mathematics)',
    group: 'affine',
    id: 'reflect',
    name: 'Reflect',
    params: [
      {
        default: 'x',
        kind: 'enum',
        label: 'Mirror across',
        name: 'axis',
        options: ['line', 'x', 'y'],
        required: true,
      },
      {
        default: 0,
        kind: 'angle',
        label: 'Line angle',
        max: 180,
        min: -180,
        name: 'degrees',
        required: false,
        step: 1,
      },
    ],
    summary: 'Mirror the shape across an axis, or across a line at any angle through the centre.',
    whenToUse:
      'Mirroring an asymmetric mark, or flipping one built the wrong way round. On a shape already symmetric about the chosen line, nothing moves.',
  },
  {
    demo: { ax: 0.55 },
    docsUrl: `${MDN}/skew`,
    group: 'affine',
    id: 'shear',
    name: 'Shear',
    params: [
      {
        default: 0,
        kind: 'ratio',
        label: 'Shear x by y',
        max: 5,
        min: -5,
        name: 'ax',
        required: true,
        step: 0.05,
      },
      {
        default: 0,
        kind: 'ratio',
        label: 'Shear y by x',
        max: 5,
        min: -5,
        name: 'ay',
        required: true,
        step: 0.05,
      },
    ],
    summary: 'Slant the shape, turning squares into parallelograms while preserving area.',
    whenToUse:
      'Italicising the mark. Area is preserved, so the shape leans without appearing to grow.',
  },
  {
    demo: { distance: 110, join: 'round' },
    docsUrl: 'https://shapely.readthedocs.io/en/stable/reference/shapely.buffer.html',
    group: 'shape',
    id: 'buffer',
    name: 'Buffer',
    params: [
      {
        default: 8,
        kind: 'length',
        label: 'Distance',
        max: 256,
        min: -256,
        name: 'distance',
        required: true,
        step: 1,
      },
      {
        default: 'round',
        kind: 'enum',
        label: 'Corner join',
        name: 'join',
        options: ['bevel', 'miter', 'round'],
        required: false,
      },
    ],
    summary: 'Grow or shrink the shape by a fixed distance in every direction.',
    whenToUse:
      'Growing the mark to fill more of its frame, or shrinking it to leave breathing room. A negative distance past the inradius is rejected rather than turned inside out.',
  },
  {
    demo: { tolerance: 64 },
    demoSides: 1,
    docsUrl: 'https://en.wikipedia.org/wiki/Ramer%E2%80%93Douglas%E2%80%93Peucker_algorithm',
    group: 'shape',
    id: 'simplify',
    name: 'Simplify',
    params: [
      {
        default: 1,
        kind: 'length',
        label: 'Tolerance',
        max: 64,
        min: 0,
        name: 'tolerance',
        required: true,
        step: 0.5,
      },
    ],
    summary: 'Drop points that stray less than the tolerance from the outline. Douglas-Peucker.',
    whenToUse:
      'Cutting the point count of a circle or a heavily smoothed outline, which shrinks the exported SVG. Push the tolerance far enough and the curve becomes a visible polygon.',
  },
  {
    demo: {},
    docsUrl: 'https://en.wikipedia.org/wiki/Convex_hull',
    group: 'shape',
    id: 'convexHull',
    name: 'Convex hull',
    params: [],
    summary: 'Shrink-wrap the outline, replacing it with the smallest shape that contains it.',
    whenToUse:
      'A guard rather than an effect. Every shape this pipeline builds is already convex, so the hull is the shape itself; it would earn its place only if an operation that can dent an outline were added.',
  },
  {
    demo: { iterations: 3 },
    docsUrl: 'https://en.wikipedia.org/wiki/Subdivision_surface',
    group: 'shape',
    id: 'smooth',
    name: 'Smooth',
    params: [
      {
        default: 1,
        kind: 'integer',
        label: 'Passes',
        max: 5,
        min: 1,
        name: 'iterations',
        required: true,
        step: 1,
      },
    ],
    summary: 'Round off every corner by subdividing the outline. Chaikin, one pass per step.',
    whenToUse:
      'Rounding a polygon towards its inscribed curve. Each pass cuts every corner, so three passes on a hexagon read as a soft-edged blob rather than a polygon.',
  },
  {
    demo: { radius: 150 },
    docsUrl: 'https://en.wikipedia.org/wiki/Fillet_(mechanics)',
    group: 'shape',
    id: 'cornerRadius',
    name: 'Corner radius',
    params: [
      {
        default: 16,
        kind: 'length',
        label: 'Radius',
        max: 256,
        min: 0,
        name: 'radius',
        required: true,
        step: 1,
      },
    ],
    summary: 'Replace each corner with a tangent arc of the given radius.',
    whenToUse:
      'Rounding corners by a known amount - the squircle look - while keeping the straight runs straight. Unlike smooth, the flats stay flat.',
  },
];

export function findTransform(id: string): TransformSpec | undefined {
  return CATALOG.find((spec) => spec.id === id);
}
