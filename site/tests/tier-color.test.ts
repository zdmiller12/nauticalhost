import { describe, it, expect } from 'vitest';
import { TIER_COLOR_VAR, TIER_DOT_CLASS } from '../src/lib/tier-color';
import { TIERS } from '../src/lib/photo-sort';

describe('TIER_DOT_CLASS', () => {
  it('maps every tier to a literal Tailwind background class', () => {
    expect(Object.keys(TIER_DOT_CLASS).sort()).toEqual([...TIERS].sort());
    for (const tier of TIERS) {
      expect(TIER_DOT_CLASS[tier]).toBe(`bg-tier-${tier.toLowerCase()}`);
    }
  });
});

describe('TIER_COLOR_VAR', () => {
  it('names the theme variable for every tier', () => {
    for (const tier of TIERS) {
      expect(TIER_COLOR_VAR[tier]).toBe(`var(--color-tier-${tier.toLowerCase()})`);
    }
  });
});
