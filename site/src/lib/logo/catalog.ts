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
  docsUrl: string;
  group: 'affine' | 'shape';
  id: string;
  name: string;
  params: ParamSpec[];
  summary: string;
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
  },
  {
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
  },
  {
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
  },
  {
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
  },
  {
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
  },
  {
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
  },
  {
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
  },
  {
    docsUrl: 'https://en.wikipedia.org/wiki/Convex_hull',
    group: 'shape',
    id: 'convexHull',
    name: 'Convex hull',
    params: [],
    summary: 'Shrink-wrap the outline, replacing it with the smallest shape that contains it.',
  },
  {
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
  },
  {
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
  },
];

export function findTransform(id: string): TransformSpec | undefined {
  return CATALOG.find((spec) => spec.id === id);
}
