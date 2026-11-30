import { describe, it, expect } from 'vitest';
import { load } from 'js-yaml';
import {
  AUTHOR_MAX,
  DESCRIPTION_MAX,
  SLUG_MAX,
  TRANSFORM_IDS,
  parseDefinition,
  renderDefinitionYaml,
  todayIso,
  type LogoDefinition,
} from '../src/lib/logo/definition';
import { CATALOG } from '../src/lib/logo/catalog';

const base = (): LogoDefinition => ({
  author: 'Zack Miller',
  date: '2026-11-30',
  definition: {
    canvas: { color: '#ffffff', opacity: 1, size: 1024 },
    curveResolution: 0.25,
    dissolveBand: false,
    interior: { color: '#1e293b', opacity: 1 },
    shape: {
      circumradius: 409.6,
      sideStyles: Array.from({ length: 6 }, () => ({
        color: '#0f172a',
        opacity: 1,
        width: 24,
      })),
      sides: 6,
      vertexJoins: Array.from({ length: 6 }, () => 'miter' as const),
    },
    transformations: [
      { op: 'rotate', params: { degrees: 30, originX: 0, originY: 0 } },
      { op: 'buffer', params: { distance: 8, join: 'round' } },
    ],
  },
  description: 'A six-sided mark with a buffered band.',
  slug: 'hex-mark',
});

/** The base definition with one deep edit applied. */
const withShape = (shape: Partial<LogoDefinition['definition']['shape']>): LogoDefinition => {
  const value = base();
  return { ...value, definition: { ...value.definition, shape: { ...value.definition.shape, ...shape } } };
};

const withTransformations = (
  transformations: LogoDefinition['definition']['transformations'],
): LogoDefinition => {
  const value = base();
  return { ...value, definition: { ...value.definition, transformations } };
};

describe('parseDefinition', () => {
  it('accepts the canonical definition', () => {
    expect(parseDefinition(base()).ok).toBe(true);
  });

  it('enforces each text limit at and over its boundary', () => {
    const cases: [keyof LogoDefinition, number][] = [
      ['author', AUTHOR_MAX],
      ['description', DESCRIPTION_MAX],
    ];
    for (const [field, max] of cases) {
      expect(parseDefinition({ ...base(), [field]: 'a'.repeat(max) }).ok, field).toBe(true);
      expect(parseDefinition({ ...base(), [field]: 'a'.repeat(max + 1) }).ok, field).toBe(false);
    }
  });

  it('enforces the slug limit at and over its boundary', () => {
    expect(parseDefinition({ ...base(), slug: 'a'.repeat(SLUG_MAX) }).ok).toBe(true);
    expect(parseDefinition({ ...base(), slug: 'a'.repeat(SLUG_MAX + 1) }).ok).toBe(false);
  });

  it('accepts a kebab-case slug', () => {
    for (const slug of ['hex-mark', 'a1', 'a-b-c', '2026-logo']) {
      expect(parseDefinition({ ...base(), slug }).ok, slug).toBe(true);
    }
  });

  it('rejects a slug that would not be a safe filename', () => {
    for (const slug of ['Hex Mark', '-x', 'x-', 'x--y', '', 'hex_mark', 'hex.mark', 'héx']) {
      expect(parseDefinition({ ...base(), slug }).ok, slug).toBe(false);
    }
  });

  it('reports where the problem is', () => {
    const result = parseDefinition({ ...base(), slug: 'Nope' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/^slug: /);
  });

  it('requires a YYYY-MM-DD date', () => {
    expect(parseDefinition({ ...base(), date: '30-11-2026' }).ok).toBe(false);
    expect(parseDefinition({ ...base(), date: '2026-11-30' }).ok).toBe(true);
  });

  it('requires six-digit lowercase hex colours', () => {
    const value = base();
    for (const color of ['#FFFFFF', '#fff', 'white', '#gggggg']) {
      const broken = { ...value, definition: { ...value.definition, interior: { color, opacity: 1 } } };
      expect(parseDefinition(broken).ok, color).toBe(false);
    }
  });

  it('keeps opacity within zero and one', () => {
    const value = base();
    for (const opacity of [-0.1, 1.1]) {
      const broken = {
        ...value,
        definition: { ...value.definition, interior: { color: '#000000', opacity } },
      };
      expect(parseDefinition(broken).ok, String(opacity)).toBe(false);
    }
  });

  it('accepts a circle and every polygon the feature defines', () => {
    for (const sides of [1, 3, 4, 5, 6, 7, 8]) {
      const definition = withShape({
        sideStyles: Array.from({ length: sides }, () => ({
          color: '#000000',
          opacity: 1,
          width: 10,
        })),
        sides,
        vertexJoins: Array.from({ length: sides === 1 ? 0 : sides }, () => 'miter' as const),
      });
      expect(parseDefinition(definition).ok, `${sides} sides`).toBe(true);
    }
  });

  it('rejects side counts the feature does not define', () => {
    for (const sides of [0, 2, 9, 3.5]) {
      expect(parseDefinition(withShape({ sides })).ok, String(sides)).toBe(false);
    }
  });

  it('ties the style list length to the side count', () => {
    expect(parseDefinition(withShape({ sideStyles: [{ color: '#000000', opacity: 1, width: 5 }] })).ok).toBe(
      false,
    );
  });

  it('ties the join list length to the side count', () => {
    expect(parseDefinition(withShape({ vertexJoins: ['miter'] })).ok).toBe(false);
  });

  it('requires the circle to carry no joins', () => {
    const circle = withShape({
      sideStyles: [{ color: '#000000', opacity: 1, width: 10 }],
      sides: 1,
      vertexJoins: ['miter'],
    });
    expect(parseDefinition(circle).ok).toBe(false);
  });

  it('requires a positive line width', () => {
    expect(
      parseDefinition(withShape({ sideStyles: Array.from({ length: 6 }, () => ({ color: '#000000', opacity: 1, width: 0 })) })).ok,
    ).toBe(false);
  });

  it('caps the pipeline at five steps', () => {
    const step = { op: 'translate', params: { dx: 1, dy: 1 } };
    expect(parseDefinition(withTransformations(Array.from({ length: 5 }, () => step))).ok).toBe(true);
    expect(parseDefinition(withTransformations(Array.from({ length: 6 }, () => step))).ok).toBe(false);
  });

  it('accepts an empty pipeline', () => {
    expect(parseDefinition(withTransformations([])).ok).toBe(true);
  });

  it('accepts every catalog operation at its defaults', () => {
    for (const spec of CATALOG) {
      const params = Object.fromEntries(spec.params.map((param) => [param.name, param.default]));
      const result = parseDefinition(withTransformations([{ op: spec.id, params }]));
      expect(result.ok, `${spec.id}: ${result.ok ? '' : result.error}`).toBe(true);
    }
  });

  it('rejects an unknown operation', () => {
    const result = parseDefinition(withTransformations([{ op: 'teleport', params: {} }]));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/teleport/);
  });

  it('rejects an unknown parameter', () => {
    const result = parseDefinition(
      withTransformations([{ op: 'rotate', params: { degrees: 10, wobble: 2 } }]),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/wobble/);
  });

  it('requires every required parameter', () => {
    const result = parseDefinition(withTransformations([{ op: 'rotate', params: {} }]));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/degrees/);
  });

  it('allows an optional parameter to be omitted', () => {
    expect(parseDefinition(withTransformations([{ op: 'buffer', params: { distance: 4 } }])).ok).toBe(
      true,
    );
  });

  it('accepts an operation that takes no parameters', () => {
    expect(parseDefinition(withTransformations([{ op: 'convexHull', params: {} }])).ok).toBe(true);
  });

  it('enforces the bounds the catalog declares', () => {
    expect(parseDefinition(withTransformations([{ op: 'rotate', params: { degrees: 400 } }])).ok).toBe(
      false,
    );
    expect(parseDefinition(withTransformations([{ op: 'rotate', params: { degrees: -400 } }])).ok).toBe(
      false,
    );
    expect(parseDefinition(withTransformations([{ op: 'rotate', params: { degrees: 360 } }])).ok).toBe(
      true,
    );
  });

  it('requires numbers where the catalog expects them', () => {
    const result = parseDefinition(
      withTransformations([{ op: 'rotate', params: { degrees: 'lots' } }]),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/number/);
  });

  it('rejects a non-finite number', () => {
    expect(
      parseDefinition(withTransformations([{ op: 'rotate', params: { degrees: Number.NaN } }])).ok,
    ).toBe(false);
  });

  it('requires one of the offered options for an enum parameter', () => {
    const result = parseDefinition(
      withTransformations([{ op: 'buffer', params: { distance: 4, join: 'swirl' } }]),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/bevel, miter, round/);
  });

  it('rejects a number where an enum parameter belongs', () => {
    expect(
      parseDefinition(withTransformations([{ op: 'buffer', params: { distance: 4, join: 7 } }])).ok,
    ).toBe(false);
  });

  it('requires whole numbers for an integer parameter', () => {
    expect(parseDefinition(withTransformations([{ op: 'smooth', params: { iterations: 2.5 } }])).ok).toBe(
      false,
    );
    expect(parseDefinition(withTransformations([{ op: 'smooth', params: { iterations: 2 } }])).ok).toBe(
      true,
    );
  });

  it('rejects input that is not an object at all', () => {
    for (const input of [null, 'nope', 42, []]) {
      expect(parseDefinition(input).ok).toBe(false);
    }
  });
});

describe('todayIso', () => {
  it('formats a date as YYYY-MM-DD', () => {
    // Built from local components so the result does not depend on timezone.
    expect(todayIso(new Date(2026, 10, 30, 12, 0, 0))).toBe('2026-11-30');
  });

  it('pads single-digit months and days', () => {
    expect(todayIso(new Date(2026, 0, 5, 12, 0, 0))).toBe('2026-01-05');
  });
});

describe('renderDefinitionYaml', () => {
  it('round-trips through a YAML parser', () => {
    // js-yaml is a devDependency, so it is available to this test but not to
    // the module under test, which is exactly why that module hand-renders.
    const definition = base();
    expect(load(renderDefinitionYaml(definition))).toEqual(definition);
  });

  it('orders keys alphabetically at the top level', () => {
    const yaml = renderDefinitionYaml(base());
    const order = ['author:', 'date:', 'definition:', 'description:', 'slug:'];
    const positions = order.map((key) => yaml.indexOf(`\n${key}`) === -1 ? yaml.indexOf(key) : yaml.indexOf(`\n${key}`));
    for (let i = 1; i < positions.length; i += 1) {
      expect(positions[i], order[i]).toBeGreaterThan(positions[i - 1]);
    }
  });

  it('orders keys alphabetically inside the definition', () => {
    const yaml = renderDefinitionYaml(base());
    const order = [
      '  canvas:',
      '  curveResolution:',
      '  dissolveBand:',
      '  interior:',
      '  shape:',
      '  transformations:',
    ];
    const positions = order.map((key) => yaml.indexOf(key));
    for (const position of positions) expect(position).toBeGreaterThan(-1);
    for (let i = 1; i < positions.length; i += 1) {
      expect(positions[i], order[i]).toBeGreaterThan(positions[i - 1]);
    }
  });

  it('orders transformation parameters alphabetically', () => {
    const yaml = renderDefinitionYaml(
      withTransformations([{ op: 'rotate', params: { originY: 2, degrees: 1, originX: 3 } }]),
    );
    expect(yaml).toContain('params: { degrees: 1, originX: 3, originY: 2 }');
  });

  it('quotes a colour, because a hash would start a comment', () => {
    expect(renderDefinitionYaml(base())).toContain('color: "#ffffff"');
  });

  it('quotes the date, which YAML would otherwise read as a timestamp', () => {
    const yaml = renderDefinitionYaml(base());
    expect(yaml).toContain('date: "2026-11-30"');
    expect(typeof (load(yaml) as LogoDefinition).date).toBe('string');
  });

  it('leaves ordinary prose unquoted', () => {
    expect(renderDefinitionYaml(base())).toContain('author: Zack Miller\n');
  });

  it('quotes a description holding YAML punctuation', () => {
    const value = base();
    const description = 'Colours: teal #2 & slate, 50% opacity';
    const yaml = renderDefinitionYaml({ ...value, description });
    expect(load(yaml)).toEqual({ ...value, description });
  });

  it('quotes an empty string', () => {
    const value = { ...base(), author: '' };
    expect(renderDefinitionYaml(value)).toContain('author: ""');
    expect(load(renderDefinitionYaml(value))).toEqual(value);
  });

  it('renders an empty join list as a flow sequence', () => {
    const circle = withShape({
      sideStyles: [{ color: '#000000', opacity: 1, width: 10 }],
      sides: 1,
      vertexJoins: [],
    });
    const yaml = renderDefinitionYaml(circle);
    expect(yaml).toContain('vertexJoins: []');
    expect(load(yaml)).toEqual(circle);
  });

  it('renders an empty pipeline as a flow sequence', () => {
    const yaml = renderDefinitionYaml(withTransformations([]));
    expect(yaml).toContain('transformations: []');
    expect(load(yaml)).toEqual(withTransformations([]));
  });

  it('renders an operation with no parameters as an empty mapping', () => {
    const yaml = renderDefinitionYaml(withTransformations([{ op: 'convexHull', params: {} }]));
    expect(yaml).toContain('params: {}');
    expect(load(yaml)).toEqual(withTransformations([{ op: 'convexHull', params: {} }]));
  });

  it('round-trips a circle and every polygon', () => {
    for (const sides of [1, 3, 8]) {
      const definition = withShape({
        sideStyles: Array.from({ length: sides }, (_, i) => ({
          color: '#000000',
          opacity: i / sides,
          width: 10 + i,
        })),
        sides,
        vertexJoins: Array.from({ length: sides === 1 ? 0 : sides }, () => 'round' as const),
      });
      expect(load(renderDefinitionYaml(definition)), `${sides} sides`).toEqual(definition);
    }
  });

  it('ends with a trailing newline', () => {
    expect(renderDefinitionYaml(base()).endsWith('\n')).toBe(true);
  });
});

describe('TRANSFORM_IDS', () => {
  it('lists every catalog operation', () => {
    expect(TRANSFORM_IDS).toEqual(CATALOG.map((spec) => spec.id));
  });
});
