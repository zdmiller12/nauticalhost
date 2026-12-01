import { describe, expect, it } from 'vitest';
import { logoDefinitionSchema } from '../src/lib/logo/definition';
import { SAMPLE_LOGOS } from '../src/lib/logo/samples';
import { DEFAULT_MITER_LIMIT, castStroke } from '../src/lib/logo/stroke';
import { runPipeline } from '../src/lib/logo/transform';

describe('SAMPLE_LOGOS', () => {
  it('has a unique slug per example', () => {
    const slugs = SAMPLE_LOGOS.map((sample) => sample.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  for (const sample of SAMPLE_LOGOS) {
    it(`"${sample.slug}" is a valid, castable definition that survives its own pipeline`, () => {
      expect(logoDefinitionSchema.safeParse(sample).success).toBe(true);

      const { curveResolution, shape, transformations } = sample.definition;
      const cast = castStroke({
        circumradius: shape.circumradius,
        curveResolution,
        miterLimit: DEFAULT_MITER_LIMIT,
        sideStyles: shape.sideStyles,
        sides: shape.sides,
        vertexJoins: shape.vertexJoins,
      });
      expect(cast.ok).toBe(true);
      if (!cast.ok) return;

      const pipeline = runPipeline(cast.value, transformations, curveResolution);
      expect(pipeline.ok).toBe(true);
    });
  }
});
