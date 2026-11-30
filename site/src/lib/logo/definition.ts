/**
 * The logo definition file: its shape, its validation, and its YAML rendering.
 *
 * YAML is **hand-rendered**, as `scripts/lib/photo-yaml.ts` does on its write
 * path. `js-yaml` is a devDependency for the Node CLI and is not available to
 * browser code at all, so there is no round-trip option here even in principle.
 *
 * Field order is alphabetical at every level, per `site/CLAUDE.md`, and the
 * renderer below is written out longhand rather than looping over object keys
 * so that order is guaranteed by the code rather than by insertion.
 */

import { z } from 'zod';
import { CATALOG, MAX_PIPELINE_STEPS, findTransform } from './catalog';
import { MAX_SIDES, MIN_POLYGON_SIDES, type GeometryResult } from './geometry';

/** Limits from the feature request. */
export const AUTHOR_MAX = 41;
export const DESCRIPTION_MAX = 149;
export const SLUG_MAX = 31;

/**
 * The slug names files inside the ZIP, so the feature request's length cap is
 * not sufficient on its own — it also has to be a safe filename.
 */
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const COLOR_PATTERN = /^#[0-9a-f]{6}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const colorSchema = z.string().regex(COLOR_PATTERN, 'Use a six-digit lowercase hex colour.');
const opacitySchema = z.number().min(0).max(1);

const fillSchema = z.object({
  color: colorSchema,
  opacity: opacitySchema,
});

const sideStyleSchema = z.object({
  color: colorSchema,
  opacity: opacitySchema,
  width: z.number().positive(),
});

const transformStepSchema = z.object({
  op: z.string(),
  params: z.record(z.string(), z.union([z.number(), z.string()])),
});

const shapeSchema = z.object({
  circumradius: z.number().positive(),
  sideStyles: z.array(sideStyleSchema).min(1),
  sides: z
    .number()
    .int()
    .refine(
      (sides) => sides === 1 || (sides >= MIN_POLYGON_SIDES && sides <= MAX_SIDES),
      `Side count must be 1 for a circle, or ${MIN_POLYGON_SIDES}–${MAX_SIDES} for a polygon.`,
    ),
  vertexJoins: z.array(z.enum(['bevel', 'miter', 'round'])),
});

export const logoDefinitionSchema = z
  .object({
    author: z.string().max(AUTHOR_MAX),
    date: z.string().regex(DATE_PATTERN, 'Use YYYY-MM-DD.'),
    definition: z.object({
      canvas: z.object({
        color: colorSchema,
        opacity: opacitySchema,
        size: z.number().int().positive(),
      }),
      curveResolution: z.number().positive(),
      dissolveBand: z.boolean(),
      interior: fillSchema,
      shape: shapeSchema,
      transformations: z.array(transformStepSchema).max(MAX_PIPELINE_STEPS),
    }),
    description: z.string().max(DESCRIPTION_MAX),
    slug: z.string().max(SLUG_MAX).regex(SLUG_PATTERN, 'Use lowercase words joined by hyphens.'),
  })
  .superRefine((value, context) => {
    const { shape, transformations } = value.definition;

    if (shape.sideStyles.length !== shape.sides) {
      context.addIssue({
        code: 'custom',
        message: `Expected ${shape.sides} side style(s), got ${shape.sideStyles.length}.`,
        path: ['definition', 'shape', 'sideStyles'],
      });
    }
    // A circle has one side and no vertices, so it carries no joins.
    const expectedJoins = shape.sides === 1 ? 0 : shape.sides;
    if (shape.vertexJoins.length !== expectedJoins) {
      context.addIssue({
        code: 'custom',
        message: `Expected ${expectedJoins} vertex join(s), got ${shape.vertexJoins.length}.`,
        path: ['definition', 'shape', 'vertexJoins'],
      });
    }

    transformations.forEach((step, index) => {
      const path = ['definition', 'transformations', index];
      const spec = findTransform(step.op);
      if (spec === undefined) {
        context.addIssue({
          code: 'custom',
          message: `Unknown transformation "${step.op}".`,
          path,
        });
        return;
      }

      for (const param of spec.params) {
        if (param.required && !(param.name in step.params)) {
          context.addIssue({
            code: 'custom',
            message: `"${step.op}" needs a value for "${param.name}".`,
            path,
          });
        }
      }

      // This is the one place the catalog's declared thresholds are enforced.
      // A bound that exists in catalog.ts and is not checked here is a hole.
      for (const [name, value] of Object.entries(step.params)) {
        const param = spec.params.find((candidate) => candidate.name === name);
        if (param === undefined) {
          context.addIssue({
            code: 'custom',
            message: `"${step.op}" has no parameter "${name}".`,
            path,
          });
          continue;
        }
        if (param.kind === 'enum') {
          if (typeof value !== 'string' || !param.options!.includes(value)) {
            context.addIssue({
              code: 'custom',
              message: `"${name}" must be one of: ${param.options!.join(', ')}.`,
              path,
            });
          }
          continue;
        }
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          context.addIssue({
            code: 'custom',
            message: `"${name}" must be a number.`,
            path,
          });
          continue;
        }
        // Every non-enum catalog parameter declares min, max, and step; the
        // catalog's own test enforces that, so these are not optional here.
        if (value < param.min! || value > param.max!) {
          context.addIssue({
            code: 'custom',
            message: `"${name}" must be between ${param.min} and ${param.max}.`,
            path,
          });
          continue;
        }
        if (param.kind === 'integer' && !Number.isInteger(value)) {
          context.addIssue({
            code: 'custom',
            message: `"${name}" must be a whole number.`,
            path,
          });
        }
      }
    });
  });

export type LogoDefinition = z.infer<typeof logoDefinitionSchema>;

/** Validate untrusted input, reporting the first problem found. */
export function parseDefinition(input: unknown): GeometryResult<LogoDefinition> {
  const result = logoDefinitionSchema.safeParse(input);
  if (result.success) return { ok: true, value: result.data };
  const [first] = result.error.issues;
  const where = first.path.join('.');
  return { error: where === '' ? first.message : `${where}: ${first.message}`, ok: false };
}

/** Today in YYYY-MM-DD, in the visitor's own timezone. */
export function todayIso(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/**
 * Strings that need no quoting: a letter, then letters, digits, spaces, and
 * light punctuation. Everything else is quoted, which covers the empty string,
 * `#rrggbb` colours (where `#` would start a comment), anything that would
 * otherwise read as a number or boolean, and any value holding a comma or
 * brace that would terminate a flow mapping.
 */
const PLAIN_SCALAR = /^[A-Za-z][A-Za-z0-9 ._-]*$/;

function scalar(value: boolean | number | string): string {
  if (typeof value !== 'string') return String(value);
  // JSON strings are valid YAML strings, which is how photo-yaml.ts quotes too.
  return PLAIN_SCALAR.test(value) ? value : JSON.stringify(value);
}

export function renderDefinitionYaml(definition: LogoDefinition): string {
  const { canvas, curveResolution, dissolveBand, interior, shape, transformations } =
    definition.definition;

  const lines: string[] = [
    `author: ${scalar(definition.author)}`,
    // Quoted deliberately: YAML reads a bare 2026-11-30 as a timestamp, and
    // this field is specified as a string.
    `date: ${scalar(definition.date)}`,
    'definition:',
    '  canvas:',
    `    color: ${scalar(canvas.color)}`,
    `    opacity: ${scalar(canvas.opacity)}`,
    `    size: ${scalar(canvas.size)}`,
    `  curveResolution: ${scalar(curveResolution)}`,
    `  dissolveBand: ${scalar(dissolveBand)}`,
    '  interior:',
    `    color: ${scalar(interior.color)}`,
    `    opacity: ${scalar(interior.opacity)}`,
    '  shape:',
    `    circumradius: ${scalar(shape.circumradius)}`,
    '    sideStyles:',
  ];

  for (const style of shape.sideStyles) {
    lines.push(
      `      - color: ${scalar(style.color)}`,
      `        opacity: ${scalar(style.opacity)}`,
      `        width: ${scalar(style.width)}`,
    );
  }

  lines.push(`    sides: ${scalar(shape.sides)}`);

  if (shape.vertexJoins.length === 0) {
    lines.push('    vertexJoins: []');
  } else {
    lines.push('    vertexJoins:');
    for (const join of shape.vertexJoins) lines.push(`      - ${join}`);
  }

  if (transformations.length === 0) {
    lines.push('  transformations: []');
  } else {
    lines.push('  transformations:');
    for (const step of transformations) {
      const params = Object.entries(step.params)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, value]) => `${name}: ${scalar(value)}`)
        .join(', ');
      lines.push(
        `    - op: ${scalar(step.op)}`,
        `      params: ${params === '' ? '{}' : `{ ${params} }`}`,
      );
    }
  }

  lines.push(`description: ${scalar(definition.description)}`, `slug: ${scalar(definition.slug)}`);
  return `${lines.join('\n')}\n`;
}

/** Every operation id the catalog offers, for the widget's step picker. */
export const TRANSFORM_IDS: string[] = CATALOG.map((spec) => spec.id);
