import { describe, it, expect } from 'vitest';
import { CATALOG, MAX_PIPELINE_STEPS, findTransform } from '../src/lib/logo/catalog';

describe('CATALOG', () => {
  it('offers ten operations in two groups', () => {
    expect(CATALOG).toHaveLength(10);
    expect(CATALOG.filter((spec) => spec.group === 'affine')).toHaveLength(5);
    expect(CATALOG.filter((spec) => spec.group === 'shape')).toHaveLength(5);
  });

  it('uses unique ids', () => {
    const ids = CATALOG.map((spec) => spec.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('uses unique parameter names within each operation', () => {
    for (const spec of CATALOG) {
      const names = spec.params.map((param) => param.name);
      expect(new Set(names).size, spec.id).toBe(names.length);
    }
  });

  it('documents every operation with a summary and an https link', () => {
    for (const spec of CATALOG) {
      expect(spec.docsUrl, spec.id).toMatch(/^https:\/\//);
      expect(spec.name.length, spec.id).toBeGreaterThan(0);
      expect(spec.summary.length, spec.id).toBeGreaterThan(0);
    }
  });

  it('labels every parameter', () => {
    for (const spec of CATALOG) {
      for (const param of spec.params) {
        expect(param.label.length, `${spec.id}.${param.name}`).toBeGreaterThan(0);
      }
    }
  });

  // These three make the registry self-policing: a new entry whose default sits
  // outside its own slider, or an enum with no choices, fails here rather than
  // rendering a control the user cannot satisfy.
  it('keeps every numeric default inside its own bounds', () => {
    for (const spec of CATALOG) {
      for (const param of spec.params) {
        if (typeof param.default !== 'number') continue;
        if (param.min !== undefined) {
          expect(param.default, `${spec.id}.${param.name}`).toBeGreaterThanOrEqual(param.min);
        }
        if (param.max !== undefined) {
          expect(param.default, `${spec.id}.${param.name}`).toBeLessThanOrEqual(param.max);
        }
      }
    }
  });

  it('gives every enum parameter options that include its default', () => {
    for (const spec of CATALOG) {
      for (const param of spec.params) {
        if (param.kind !== 'enum') continue;
        expect(param.options, `${spec.id}.${param.name}`).toBeDefined();
        expect(param.options!.length).toBeGreaterThan(1);
        expect(param.options).toContain(param.default as string);
        // An enum's choices are what the control offers, so bounds are meaningless.
        expect(param.max).toBeUndefined();
        expect(param.min).toBeUndefined();
      }
    }
  });

  it('gives every numeric parameter a usable control range', () => {
    for (const spec of CATALOG) {
      for (const param of spec.params) {
        if (param.kind === 'enum') continue;
        expect(param.max, `${spec.id}.${param.name}`).toBeDefined();
        expect(param.min, `${spec.id}.${param.name}`).toBeDefined();
        expect(param.step, `${spec.id}.${param.name}`).toBeDefined();
        expect(param.max!).toBeGreaterThan(param.min!);
        expect(param.step!).toBeGreaterThan(0);
        expect(param.options).toBeUndefined();
      }
    }
  });

  it('steps integer parameters by whole numbers', () => {
    for (const spec of CATALOG) {
      for (const param of spec.params) {
        if (param.kind !== 'integer') continue;
        expect(param.step, `${spec.id}.${param.name}`).toBe(1);
        expect(Number.isInteger(param.default)).toBe(true);
      }
    }
  });

  it('lists required parameters before optional ones', () => {
    // The parameter form collapses the optional group, so a required parameter
    // hiding below it would be unreachable without expanding.
    for (const spec of CATALOG) {
      const firstOptional = spec.params.findIndex((param) => !param.required);
      if (firstOptional === -1) continue;
      for (const param of spec.params.slice(firstOptional)) {
        expect(param.required, `${spec.id}.${param.name}`).toBe(false);
      }
    }
  });

  it('never lets a scale factor reach zero, which would flatten the shape', () => {
    const scale = findTransform('scale')!;
    for (const name of ['sx', 'sy']) {
      expect(scale.params.find((param) => param.name === name)!.min).toBeGreaterThan(0);
    }
  });

  it('allows a signed buffer distance so the shape can shrink', () => {
    const distance = findTransform('buffer')!.params.find((param) => param.name === 'distance')!;
    expect(distance.min).toBeLessThan(0);
    expect(distance.max).toBeGreaterThan(0);
  });

  it('caps the pipeline at the length the feature request asks for', () => {
    expect(MAX_PIPELINE_STEPS).toBe(5);
  });
});

describe('findTransform', () => {
  it('resolves every catalog id', () => {
    for (const spec of CATALOG) expect(findTransform(spec.id)).toBe(spec);
  });

  it('returns undefined for an unknown id', () => {
    expect(findTransform('nope')).toBeUndefined();
  });
});
