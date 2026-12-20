import type { Tier } from './photo-sort';

/**
 * A, B, C, D and F are the American letter grades, which skip E — so the five
 * of them share one gloss and E is free to mean something else.
 */
export const LETTER_GRADE_MEANING = 'letter grade';

// Order mirrors `TIERS` (photo-sort.ts) deliberately — tier-list rank order,
// not alphabetical. Keyed by `Tier`, so a new tier cannot be added without a
// gloss for it.
export const TIER_MEANING: Record<Tier, string> = {
  S: 'shū (秀), "exemplary"',
  A: LETTER_GRADE_MEANING,
  B: LETTER_GRADE_MEANING,
  C: LETTER_GRADE_MEANING,
  D: LETTER_GRADE_MEANING,
  E: 'empty; no tier assigned',
  F: LETTER_GRADE_MEANING,
};
