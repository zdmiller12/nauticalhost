import type { Tier } from './photo-sort';

// Written out rather than built from a template: Tailwind only emits utilities
// it sees as literal strings, so `bg-tier-${tier}` would render no background
// at all. The test asserts the mapping matches the pattern, which catches a
// typo without letting the pattern into the source.
// Order mirrors `TIERS` (photo-sort.ts) deliberately — tier-list rank order,
// not alphabetical.
export const TIER_DOT_CLASS: Record<Tier, string> = {
  S: 'bg-tier-s',
  A: 'bg-tier-a',
  B: 'bg-tier-b',
  C: 'bg-tier-c',
  D: 'bg-tier-d',
  E: 'bg-tier-e',
  F: 'bg-tier-f',
};
