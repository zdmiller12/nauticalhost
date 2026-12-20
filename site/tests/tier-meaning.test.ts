import { describe, it, expect } from 'vitest';
import { LETTER_GRADE_MEANING, TIER_MEANING } from '../src/lib/tier-meaning';
import { TIERS } from '../src/lib/photo-sort';

describe('TIER_MEANING', () => {
  it('explains every tier and no others', () => {
    // Keyed off TIERS so adding an eighth tier fails here rather than quietly
    // rendering a help list with a gap in it.
    expect(Object.keys(TIER_MEANING).sort()).toEqual([...TIERS].sort());
  });

  it('glosses S with its Japanese origin', () => {
    expect(TIER_MEANING.S).toBe('shū (秀), "exemplary"');
  });

  it('glosses E as the absence of a grade, not a bad one', () => {
    expect(TIER_MEANING.E).toBe('empty; no tier assigned');
  });

  it('gives the five letter-grade tiers one shared gloss', () => {
    // A, B, C, D and F are the American letter grades; E is the letter that
    // sequence skips, which is why it means something else entirely.
    for (const tier of ['A', 'B', 'C', 'D', 'F'] as const) {
      expect(TIER_MEANING[tier]).toBe(LETTER_GRADE_MEANING);
    }
    expect(TIER_MEANING.S).not.toBe(LETTER_GRADE_MEANING);
    expect(TIER_MEANING.E).not.toBe(LETTER_GRADE_MEANING);
  });
});
