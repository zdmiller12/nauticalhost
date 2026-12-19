# Improved Compendium Browsing, Cycle 1 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add date-range and tier filtering to the Compendium grid, with all browse state carried in the URL, and retune the tier color ramp so its seven steps are actually distinguishable.

**Architecture:** A new pure module `src/lib/photo-browse.ts` owns the filter model and the URL encode/decode pair; `src/lib/compendium-routes.ts` generalizes from taking a bare `SortKey` to taking a `BrowseState`; a new `BrowseControls.astro` renders the one control bar both views will share; `compendium-client.ts` applies filter + sort to the grid and keeps the URL in step; and `photo-nav.ts` narrows a photo page's prev/next to the filtered set. No map code is touched in this cycle.

**Tech Stack:** Astro 7, TypeScript, Tailwind CSS v4 (CSS-first `@theme`), Vitest + happy-dom, v8 coverage.

**Spec:** `docs/superpowers/specs/2026-12-18-improved-browsing-design.md`

## Global Constraints

- **Tests gate at 100%**, per-file, over `scripts/` and `src/` (`vitest.config.ts`). One undertested file fails the whole run. New code needs tests in the same change. Narrow `/* v8 ignore */` only for lines requiring a real process exit or CLI exec.
- **Object and schema fields are ordered alphabetically.** Keep new fields in alphabetical position rather than appending.
- **Tailwind only emits utilities it sees as literal strings.** An interpolated class name (`` `bg-tier-${tier}` ``) renders nothing. Class names stay literal.
- **`BrowseState` in this cycle is `{ filter, sort }` only.** The spec's type also carries `view`; that field and the `?view=` parameter arrive in cycle 2. Do not add an unreachable `view` field — the 100% gate would have no way to cover it.
- **`BrowsePhoto` (with `latitude`/`longitude`) is cycle 2.** `filterPhotos` is generic over `T extends PhotoSummary`, so it serves both cycles without the coordinate fields existing yet.
- **No View toggle renders in this cycle.** A toggle with one reachable option is worse than no toggle.
- **Published coordinates and `MAX_ZOOM` are untouched.** Both encode a privacy decision.
- **Dev server runs in background mode:** `astro dev --background`, managed with `astro dev stop|status|logs`.

---

### Task 1: Retune the tier ordinal ramp

Tier is an **ordinal** scale (swapping S and F changes the meaning), so the ramp is one hue with monotone lightness steps. The current ramp fails three of the four ordinal checks. Widening the lightness span pushes the dark end below usable contrast on the dark surface, so `.dark` gains tier tokens for the first time.

**Files:**
- Modify: `site/src/styles/global.css:36-44` (the `@theme` tier block)
- Modify: `site/src/styles/global.css:51-58` (the `.dark` block — add a tier block)
- Test: none. CSS is outside the coverage `include` (`['scripts/**/*.ts', 'src/**/*.ts']`). The validator run below is this task's red/green cycle.

**Interfaces:**
- Consumes: nothing.
- Produces: the seven `--color-tier-*` custom properties, unchanged in name, consumed by `TierBadge.astro` today and by `TIER_DOT_CLASS` in Task 3.

**Locating the validator.** It ships with the bundled `dataviz` skill at
`<skill-base>/scripts/validate_palette.js`. The base directory is version-stamped
and will differ between machines; find it with:

```bash
VALIDATOR=$(find / -path '*/dataviz/scripts/validate_palette.js' -not -path '*/node_modules/*' 2>/dev/null | head -1)
echo "$VALIDATOR"
```

- [ ] **Step 1: Run the validator on the current ramp to see it fail**

```bash
node "$VALIDATOR" "#5f7a4a,#748a5c,#8a9a6e,#9fa98c,#b4b8a6,#c7c7be,#d8d4c8" \
  --ordinal --mode light --surface "#faf6ef"
```

Expected: exit 1, with

```
  [PASS] Lightness monotone     steps read light→dark
  [FAIL] Adjacent ΔL            steps too close: ... 0.058 ... 0.043 ...
  [FAIL] Light-end contrast     #d8d4c8 at 1.38:1 vs surface — below 2:1 floor
  [FAIL] Single hue             hue spread 41° — >40°, not a one-hue ramp
```

- [ ] **Step 2: Replace the light-mode ramp**

In `site/src/styles/global.css`, replace the tier block inside `@theme`:

```css
  /* Photo tier ordinal ramp, S (best) -> F (worst). One hue (spread 1°),
     monotone lightness, adjacent ΔL >= 0.06, light end 2.24:1 on --color-paper.
     Validated with the dataviz skill's validate_palette.js --ordinal; see
     docs/superpowers/specs/2026-12-18-improved-browsing-design.md. The dark
     block below carries its own selected steps -- not an automatic flip. */
  --color-tier-s: #253a0f;
  --color-tier-a: #344d1e;
  --color-tier-b: #44602c;
  --color-tier-c: #55743b;
  --color-tier-d: #6a8752;
  --color-tier-e: #7f9b69;
  --color-tier-f: #94af80;
```

- [ ] **Step 3: Run the validator on the light ramp to see it pass**

```bash
node "$VALIDATOR" "#253a0f,#344d1e,#44602c,#55743b,#6a8752,#7f9b69,#94af80" \
  --ordinal --mode light --surface "#faf6ef"
```

Expected: exit 0, all four PASS, light end `#94af80 at 2.24:1 vs surface`.

- [ ] **Step 4: Add the dark-mode ramp**

Append inside the existing `.dark` block in `site/src/styles/global.css`, after `--color-clay`:

```css
  /* Tier ramp, selected for the dark surface rather than flipped: S remains
     the step furthest from the surface, F the nearest, so "S stands out most"
     reads the same in both themes. Dark end 2.38:1 on #211e1a. */
  --color-tier-s: #c6e2b1;
  --color-tier-a: #aecc98;
  --color-tier-b: #97b67f;
  --color-tier-c: #81a166;
  --color-tier-d: #6d8b56;
  --color-tier-e: #5b7545;
  --color-tier-f: #496035;
```

- [ ] **Step 5: Run the validator on the dark ramp to see it pass**

```bash
node "$VALIDATOR" "#c6e2b1,#aecc98,#97b67f,#81a166,#6d8b56,#5b7545,#496035" \
  --ordinal --mode dark --surface "#211e1a"
```

Expected: exit 0, all four PASS, `#496035 at 2.38:1 vs surface`.

- [ ] **Step 6: Confirm the badges still render a background**

```bash
cd site && npx astro dev --background
```

Open `/compendium` and confirm each `TierBadge` dot shows a color (Tailwind must
have emitted `bg-tier-c` / `bg-tier-e`). A dot with no background means the class
was not seen as a literal string. Then toggle dark mode and confirm the dots are
visible against the dark paper.

- [ ] **Step 7: Commit**

```bash
git add site/src/styles/global.css
git commit -m "Retune the tier ramp as a validated ordinal scale

The seven steps were a single-hue ramp compressed into roughly 25% of the
lightness range, which reads fine as an 8px dot beside the words 'Tier E'
and not at all as a standalone mark. Widens the span so adjacent steps
clear a 0.06 lightness gap and the light end clears 2:1 on the paper.

Dark mode gains its own selected steps. It had none, which only worked
because every step was mid-tone -- the same property that made them
indistinguishable.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 2: Export the ordered tier list from `photo-sort.ts`

`TIER_RANK` already encodes the order but is module-private. The tier checkboxes and the filter model both need the ordered list, so it becomes the single source and `TIER_RANK` derives from it.

**Files:**
- Modify: `site/src/lib/photo-sort.ts:1-5`
- Test: `site/tests/photo-sort.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `TIERS: readonly Tier[]` — `['S','A','B','C','D','E','F']`, best to worst. Consumed by Task 3 (`photo-browse.ts`), Task 3 (`TIER_DOT_CLASS`) and Task 5 (`BrowseControls.astro`).

- [ ] **Step 1: Write the failing test**

Append to `site/tests/photo-sort.test.ts`:

```ts
import { TIERS } from '../src/lib/photo-sort';

describe('TIERS', () => {
  it('lists every tier once, best to worst', () => {
    expect(TIERS).toEqual(['S', 'A', 'B', 'C', 'D', 'E', 'F']);
  });

  it('agrees with the order sortPhotos produces', () => {
    const photos = [...TIERS].reverse().map((tier, i) => ({
      datetime: `2026-01-0${i + 1}T00:00:00.000Z`,
      slug: tier.toLowerCase(),
      tier,
    }));
    expect(sortPhotos(photos, 'tier').map((p) => p.tier)).toEqual([...TIERS]);
  });
});
```

Add `TIERS` to the existing import from `../src/lib/photo-sort` if one is already
present, rather than adding a second import statement.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd site && npx vitest run tests/photo-sort.test.ts`
Expected: FAIL — `TIERS` is not exported.

- [ ] **Step 3: Write the implementation**

In `site/src/lib/photo-sort.ts`, replace lines 1-5:

```ts
// Deliberately in tier-list rank order (best to worst), not alphabetical —
// that ordering *is* the point of this type.
export const TIERS = ['S', 'A', 'B', 'C', 'D', 'E', 'F'] as const;
export type Tier = (typeof TIERS)[number];

// Derived from TIERS so the rank and the list can never disagree.
const TIER_RANK: Record<Tier, number> = Object.fromEntries(
  TIERS.map((tier, rank) => [tier, rank]),
) as Record<Tier, number>;
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd site && npx vitest run tests/photo-sort.test.ts`
Expected: PASS, including the pre-existing sort tests.

- [ ] **Step 5: Commit**

```bash
git add site/src/lib/photo-sort.ts site/tests/photo-sort.test.ts
git commit -m "Export TIERS and derive TIER_RANK from it

The tier filter's checkboxes and the filter model both need the ordered
list, and a second hand-written copy of it could drift from TIER_RANK.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 3: The filter model — `photo-browse.ts`

**Files:**
- Create: `site/src/lib/photo-browse.ts`
- Create: `site/src/lib/tier-color.ts`
- Create: `site/tests/photo-browse.test.ts`
- Create: `site/tests/tier-color.test.ts`
- Modify: `site/src/components/TierBadge.astro:9-18` (read the shared map)

**Interfaces:**
- Consumes: `TIERS`, `Tier`, `PhotoSummary`, `SortKey`, `DEFAULT_SORT`, `parseSortKey` from `./photo-sort` (Task 2).
- Produces:
  - `interface BrowseFilter { from: string | null; tiers: Tier[]; to: string | null }`
  - `interface BrowseState { filter: BrowseFilter; sort: SortKey }`
  - `DEFAULT_FILTER: BrowseFilter`, `DEFAULT_BROWSE_STATE: BrowseState`
  - `filterPhotos<T extends PhotoSummary>(photos: T[], filter: BrowseFilter): T[]`
  - `isFiltered(filter: BrowseFilter): boolean`
  - `parseBrowseState(params: URLSearchParams): BrowseState`
  - `browseQuery(state: BrowseState): string` — `''` or `?a=b&c=d`
  - `interface NavPhoto extends PhotoSummary { title: string }`
  - `TIER_DOT_CLASS: Record<Tier, string>` (from `tier-color.ts`)

  Consumed by Tasks 4, 5, 6 and 7.

- [ ] **Step 1: Write the failing test for `tier-color.ts`**

Create `site/tests/tier-color.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { TIER_DOT_CLASS } from '../src/lib/tier-color';
import { TIERS } from '../src/lib/photo-sort';

describe('TIER_DOT_CLASS', () => {
  it('maps every tier to a literal Tailwind background class', () => {
    expect(Object.keys(TIER_DOT_CLASS).sort()).toEqual([...TIERS].sort());
    for (const tier of TIERS) {
      expect(TIER_DOT_CLASS[tier]).toBe(`bg-tier-${tier.toLowerCase()}`);
    }
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd site && npx vitest run tests/tier-color.test.ts`
Expected: FAIL — cannot resolve `../src/lib/tier-color`.

- [ ] **Step 3: Create `tier-color.ts`**

```ts
import type { Tier } from './photo-sort';

// Written out rather than built from a template: Tailwind only emits utilities
// it sees as literal strings, so `bg-tier-${tier}` would render no background
// at all. The test asserts the mapping matches the pattern, which catches a
// typo without letting the pattern into the source.
export const TIER_DOT_CLASS: Record<Tier, string> = {
  S: 'bg-tier-s',
  A: 'bg-tier-a',
  B: 'bg-tier-b',
  C: 'bg-tier-c',
  D: 'bg-tier-d',
  E: 'bg-tier-e',
  F: 'bg-tier-f',
};
```

- [ ] **Step 4: Point `TierBadge.astro` at it**

Replace lines 1-18 of `site/src/components/TierBadge.astro` (the frontmatter) with:

```astro
---
import type { Tier } from '../lib/photo-sort';
import { TIER_DOT_CLASS } from '../lib/tier-color';

interface Props {
  tier: Tier;
}

const { tier } = Astro.props;
---
```

and change the dot `<span>`'s class expression from `${tierDotClass[tier]}` to
`${TIER_DOT_CLASS[tier]}`.

- [ ] **Step 5: Run it to verify it passes**

Run: `cd site && npx vitest run tests/tier-color.test.ts`
Expected: PASS.

- [ ] **Step 6: Write the failing test for `photo-browse.ts`**

Create `site/tests/photo-browse.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import {
  DEFAULT_BROWSE_STATE,
  DEFAULT_FILTER,
  browseQuery,
  filterPhotos,
  isFiltered,
  parseBrowseState,
} from '../src/lib/photo-browse';
import type { BrowseState } from '../src/lib/photo-browse';
import type { PhotoSummary } from '../src/lib/photo-sort';

const photos: PhotoSummary[] = [
  { datetime: '2025-09-13T23:05:44.000Z', slug: 'old', tier: 'E' },
  { datetime: '2026-03-01T12:00:00.000Z', slug: 'mid', tier: 'C' },
  { datetime: '2026-08-30T14:34:14.000Z', slug: 'new', tier: 'S' },
];
const slugs = (list: PhotoSummary[]): string[] => list.map((p) => p.slug);

describe('filterPhotos', () => {
  it('returns everything under the default filter', () => {
    expect(slugs(filterPhotos(photos, DEFAULT_FILTER))).toEqual(['old', 'mid', 'new']);
  });

  it('treats both date bounds as inclusive', () => {
    const onBoundaries = { ...DEFAULT_FILTER, from: '2025-09-13', to: '2026-08-30' };
    expect(slugs(filterPhotos(photos, onBoundaries))).toEqual(['old', 'mid', 'new']);

    const inside = { ...DEFAULT_FILTER, from: '2025-09-14', to: '2026-08-29' };
    expect(slugs(filterPhotos(photos, inside))).toEqual(['mid']);
  });

  it('applies each bound independently', () => {
    expect(slugs(filterPhotos(photos, { ...DEFAULT_FILTER, from: '2026-01-01' }))).toEqual(['mid', 'new']);
    expect(slugs(filterPhotos(photos, { ...DEFAULT_FILTER, to: '2026-01-01' }))).toEqual(['old']);
  });

  it('keeps only the selected tiers', () => {
    expect(slugs(filterPhotos(photos, { ...DEFAULT_FILTER, tiers: ['S', 'C'] }))).toEqual(['mid', 'new']);
  });

  it('matches nothing when no tier is selected', () => {
    expect(filterPhotos(photos, { ...DEFAULT_FILTER, tiers: [] })).toEqual([]);
  });
});

describe('isFiltered', () => {
  it('is false for the default filter and true for every narrowing', () => {
    expect(isFiltered(DEFAULT_FILTER)).toBe(false);
    expect(isFiltered({ ...DEFAULT_FILTER, from: '2026-01-01' })).toBe(true);
    expect(isFiltered({ ...DEFAULT_FILTER, to: '2026-01-01' })).toBe(true);
    expect(isFiltered({ ...DEFAULT_FILTER, tiers: ['S'] })).toBe(true);
  });
});

describe('parseBrowseState', () => {
  const parse = (query: string) => parseBrowseState(new URLSearchParams(query));

  it('falls back to the default state for an empty query', () => {
    expect(parse('')).toEqual(DEFAULT_BROWSE_STATE);
  });

  it('reads sort, dates and tiers', () => {
    expect(parse('sort=tier&from=2026-01-01&to=2026-06-30&tiers=S,A')).toEqual({
      filter: { from: '2026-01-01', tiers: ['S', 'A'], to: '2026-06-30' },
      sort: 'tier',
    });
  });

  it('rejects a malformed date rather than trusting it', () => {
    expect(parse('from=01-01-2026&to=yesterday').filter).toEqual(DEFAULT_FILTER);
  });

  it('drops unknown tiers, and reads an empty tiers param as none selected', () => {
    expect(parse('tiers=S,Z,A').filter.tiers).toEqual(['S', 'A']);
    expect(parse('tiers=').filter.tiers).toEqual([]);
    expect(parse('tiers=Z').filter.tiers).toEqual([]);
  });

  it('returns tiers in rank order regardless of the order given', () => {
    expect(parse('tiers=F,S,C').filter.tiers).toEqual(['S', 'C', 'F']);
  });
});

describe('browseQuery', () => {
  it('is empty for the default state', () => {
    expect(browseQuery(DEFAULT_BROWSE_STATE)).toBe('');
  });

  it('emits only the non-default parts, unescaped', () => {
    expect(browseQuery({ filter: DEFAULT_FILTER, sort: 'tier' })).toBe('?sort=tier');
    expect(browseQuery({ filter: { ...DEFAULT_FILTER, from: '2026-01-01' }, sort: 'date' })).toBe('?from=2026-01-01');
    expect(browseQuery({ filter: { ...DEFAULT_FILTER, to: '2026-01-01' }, sort: 'date' })).toBe('?to=2026-01-01');
    expect(browseQuery({ filter: { ...DEFAULT_FILTER, tiers: ['S', 'A'] }, sort: 'date' })).toBe('?tiers=S,A');
    expect(browseQuery({ filter: { ...DEFAULT_FILTER, tiers: [] }, sort: 'date' })).toBe('?tiers=');
  });

  it('round-trips every state parseBrowseState can produce', () => {
    // Typed as BrowseState, not `as const`: the fields are mutable Tier[] and
    // SortKey, and a readonly tuple would not assign to them.
    const state: BrowseState = {
      filter: { from: '2026-01-01', tiers: ['S', 'C'], to: '2026-06-30' },
      sort: 'tier',
    };
    expect(parseBrowseState(new URLSearchParams(browseQuery(state).slice(1)))).toEqual(state);
  });
});
```

- [ ] **Step 7: Run it to verify it fails**

Run: `cd site && npx vitest run tests/photo-browse.test.ts`
Expected: FAIL — cannot resolve `../src/lib/photo-browse`.

- [ ] **Step 8: Write the implementation**

Create `site/src/lib/photo-browse.ts`:

```ts
import { DEFAULT_SORT, TIERS, parseSortKey, type PhotoSummary, type SortKey, type Tier } from './photo-sort';

/** `YYYY-MM-DD`. Anything else in the URL is treated as absent. */
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export interface BrowseFilter {
  /** Inclusive lower bound on capture date; `null` means unbounded. */
  from: string | null;
  tiers: Tier[];
  /** Inclusive upper bound on capture date; `null` means unbounded. */
  to: string | null;
}

export interface BrowseState {
  filter: BrowseFilter;
  sort: SortKey;
}

/** A photo page's payload: a summary plus the title its nav links need. */
export interface NavPhoto extends PhotoSummary {
  title: string;
}

export const DEFAULT_FILTER: BrowseFilter = { from: null, tiers: [...TIERS], to: null };
export const DEFAULT_BROWSE_STATE: BrowseState = { filter: DEFAULT_FILTER, sort: DEFAULT_SORT };

export function isFiltered(filter: BrowseFilter): boolean {
  return filter.from !== null || filter.to !== null || filter.tiers.length !== TIERS.length;
}

export function filterPhotos<T extends PhotoSummary>(photos: T[], filter: BrowseFilter): T[] {
  const tiers = new Set(filter.tiers);
  return photos.filter((photo) => {
    // `datetime` is ISO 8601, so the first ten characters are the capture day
    // and compare chronologically as strings against the YYYY-MM-DD bounds.
    const day = photo.datetime.slice(0, 10);
    if (!tiers.has(photo.tier)) return false;
    if (filter.from && day < filter.from) return false;
    return !(filter.to && day > filter.to);
  });
}

const parseDate = (value: string | null): string | null => (value && DATE_PATTERN.test(value) ? value : null);

/**
 * An absent `tiers` param means every tier; a present one is an explicit
 * selection, so `?tiers=` legitimately selects none and shows nothing.
 */
function parseTiers(value: string | null): Tier[] {
  if (value === null) return [...TIERS];
  const chosen = new Set(value.split(','));
  return TIERS.filter((tier) => chosen.has(tier));
}

export function parseBrowseState(params: URLSearchParams): BrowseState {
  return {
    filter: {
      from: parseDate(params.get('from')),
      tiers: parseTiers(params.get('tiers')),
      to: parseDate(params.get('to')),
    },
    sort: parseSortKey(params.get('sort')),
  };
}

/**
 * Built by hand rather than with `URLSearchParams.toString()`, which would
 * percent-encode the commas in `tiers` into an unreadable `S%2CA`. Every value
 * here comes from a constrained set — a sort key, a date matching
 * `DATE_PATTERN`, or tier letters — so none of them needs escaping.
 */
export function browseQuery(state: BrowseState): string {
  const { filter, sort } = state;
  const parts: string[] = [];
  if (sort !== DEFAULT_SORT) parts.push(`sort=${sort}`);
  if (filter.from) parts.push(`from=${filter.from}`);
  if (filter.to) parts.push(`to=${filter.to}`);
  if (filter.tiers.length !== TIERS.length) parts.push(`tiers=${filter.tiers.join(',')}`);
  return parts.length ? `?${parts.join('&')}` : '';
}
```

- [ ] **Step 9: Run it to verify it passes**

Run: `cd site && npx vitest run tests/photo-browse.test.ts tests/tier-color.test.ts`
Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add site/src/lib/photo-browse.ts site/src/lib/tier-color.ts site/src/components/TierBadge.astro site/tests/photo-browse.test.ts site/tests/tier-color.test.ts
git commit -m "Add the browse filter model

Date-range and tier filtering with a single encode/decode pair, so the
question 'what is being browsed right now' has exactly one answer: the URL.
An absent tiers param means all tiers and a present one is an explicit
selection, which keeps '?tiers=' meaning 'none' rather than 'all'.

TierBadge's dot colors move to a shared map, since the tier checkboxes need
the same literal class names and Tailwind will not emit an interpolated one.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 4: Generalize `compendium-routes.ts` to `BrowseState`

Every link that carries browse state — grid cards, photo-page prev/next, the back link — goes through these two helpers. Generalizing them is what makes the filter travel.

**Files:**
- Modify: `site/src/lib/compendium-routes.ts` (whole file)
- Modify: `site/src/components/PhotoCard.astro:4-18`
- Modify: `site/src/components/PhotoNav.astro:1-28`
- Modify: `site/src/scripts/compendium-client.ts:1-37`
- Test: `site/tests/compendium-routes.test.ts`

**Interfaces:**
- Consumes: `BrowseState`, `DEFAULT_BROWSE_STATE`, `DEFAULT_FILTER`, `browseQuery` from `./photo-browse` (Task 3).
- Produces: `photoHref(slug: string, state: BrowseState): string` and `compendiumHref(state: BrowseState, slug?: string): string`. `photoCardId` is unchanged. Consumed by Tasks 5, 6 and 7.

Note the argument order change on `compendiumHref`: state first, optional slug second.

- [ ] **Step 1: Rewrite the test**

Replace the body of `site/tests/compendium-routes.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { compendiumHref, photoCardId, photoHref } from '../src/lib/compendium-routes';
import { DEFAULT_BROWSE_STATE, DEFAULT_FILTER } from '../src/lib/photo-browse';
import type { BrowseState } from '../src/lib/photo-browse';

const byTier: BrowseState = { filter: DEFAULT_FILTER, sort: 'tier' };
const filtered: BrowseState = {
  filter: { from: '2026-01-01', tiers: ['S', 'A'], to: null },
  sort: 'tier',
};

describe('compendium-routes', () => {
  it('omits the query entirely for the default state', () => {
    expect(photoHref('5G7A0001', DEFAULT_BROWSE_STATE)).toBe('/compendium/photos/5G7A0001');
    expect(compendiumHref(DEFAULT_BROWSE_STATE)).toBe('/compendium');
  });

  it('carries a non-default sort in the query string', () => {
    expect(photoHref('5G7A0001', byTier)).toBe('/compendium/photos/5G7A0001?sort=tier');
    expect(compendiumHref(byTier)).toBe('/compendium?sort=tier');
  });

  it('carries the whole filter, not just the sort', () => {
    expect(photoHref('5G7A0001', filtered)).toBe(
      '/compendium/photos/5G7A0001?sort=tier&from=2026-01-01&tiers=S,A',
    );
    expect(compendiumHref(filtered)).toBe('/compendium?sort=tier&from=2026-01-01&tiers=S,A');
  });

  it('links back to a specific card on the grid', () => {
    expect(photoCardId('5G7A0001')).toBe('photo-5G7A0001');
    expect(compendiumHref(byTier, '5G7A0001')).toBe('/compendium?sort=tier#photo-5G7A0001');
    expect(compendiumHref(DEFAULT_BROWSE_STATE, '5G7A0001')).toBe('/compendium#photo-5G7A0001');
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd site && npx vitest run tests/compendium-routes.test.ts`
Expected: FAIL — the filtered case returns no filter parameters, and
`compendiumHref(byTier)` is called with an object where the old signature wanted a
sort key. Note that nothing in this repo type-checks (there is no `typescript`
dependency; `tsx`, `esbuild` and Vite all strip types without checking), so the
signature mismatch surfaces as a runtime failure — `browseQuery` receiving a
string — rather than as a compile error.

- [ ] **Step 3: Rewrite `compendium-routes.ts`**

```ts
import { browseQuery, type BrowseState } from './photo-browse';

// The whole browse state travels in the URL (defaults omitted) so the grid and
// the photo pages agree on what "next" means without any stored state.

export function photoCardId(slug: string): string {
  return `photo-${slug}`;
}

export function photoHref(slug: string, state: BrowseState): string {
  return `/compendium/photos/${slug}${browseQuery(state)}`;
}

export function compendiumHref(state: BrowseState, slug?: string): string {
  return `/compendium${browseQuery(state)}${slug ? `#${photoCardId(slug)}` : ''}`;
}
```

- [ ] **Step 4: Update the three call sites so the build stays green**

`site/src/components/PhotoCard.astro` — change the `photo-sort` import of
`DEFAULT_SORT` to a `photo-browse` import of `DEFAULT_BROWSE_STATE`, and the
`href` to `photoHref(slug, DEFAULT_BROWSE_STATE)`.

`site/src/components/PhotoNav.astro` — add
`import { DEFAULT_FILTER } from '../lib/photo-browse';`, then inside the
`navs.map(...)` body derive the per-nav state once:

```astro
{navs.map(({ index, key, next, prev, total }) => {
  const state = { filter: DEFAULT_FILTER, sort: key };
  return (
    <nav ...>
```

and replace `compendiumHref(key, slug)` with `compendiumHref(state, slug)` and
both `photoHref(prev.slug, key)` / `photoHref(next.slug, key)` with
`photoHref(prev.slug, state)` / `photoHref(next.slug, state)`. Close the arrow
body with `);\n})`.

`site/src/scripts/compendium-client.ts` — minimally adapt to the new signatures;
Task 6 rewrites this file properly. Replace `photoHref(link.dataset.photoLink!, key)`
with `photoHref(link.dataset.photoLink!, { filter: DEFAULT_FILTER, sort: key })` and
`compendiumHref(key)` with `compendiumHref({ filter: DEFAULT_FILTER, sort: key })`,
importing `DEFAULT_FILTER` from `../lib/photo-browse`.

- [ ] **Step 5: Run the full suite**

Run: `cd site && npm test`
Expected: PASS at 100% per-file. `compendium-client.test.ts` must still pass
unchanged — its assertions are about URLs that the default filter leaves alone.

- [ ] **Step 6: Verify the site still builds**

Run: `cd site && npm run build`
Expected: success. The build strips types rather than checking them, so this
confirms the `.astro` call sites still parse, import and render — not that their
types line up. Type agreement at the call sites is verified by the runtime tests
and by reading the three edited files against the new signatures.

- [ ] **Step 7: Commit**

```bash
git add site/src/lib/compendium-routes.ts site/src/components/PhotoCard.astro site/src/components/PhotoNav.astro site/src/scripts/compendium-client.ts site/tests/compendium-routes.test.ts
git commit -m "Carry the whole browse state in compendium links

photoHref and compendiumHref took a bare sort key, so a filtered grid could
not hand its filter to a photo page. They now take a BrowseState and defer
to browseQuery, which keeps 'defaults are omitted' in one place.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 5: The shared control bar

Static markup only — the controls render and carry the hooks Task 6 reads, but nothing is wired yet. The sort select keeps `id="sort-select"` so the existing client code and its tests keep working across this task.

**Files:**
- Create: `site/src/components/BrowseControls.astro`
- Modify: `site/src/pages/compendium.astro` (replace the inline sort label, pass the date bounds)
- Test: none. `.astro` files are outside the coverage `include`; verified by build and by the dev server.

**Interfaces:**
- Consumes: `TIERS`, `SORT_KEYS`, `SORT_LABELS` from `../lib/photo-sort`; `TIER_DOT_CLASS` from `../lib/tier-color` (Task 3).
- Produces the DOM contract Task 6 depends on:
  - `#sort-select` — the existing select, now inside the bar
  - `#filter-from`, `#filter-to` — `<input type="date">` with `min`/`max` set to the collection span
  - `[data-tier-filter]` — seven checkboxes, `value` is the tier letter, all `checked`
  - `#browse-count` — the live count's text node

- [ ] **Step 1: Create the component**

`site/src/components/BrowseControls.astro`:

```astro
---
import { SORT_KEYS, SORT_LABELS, TIERS } from '../lib/photo-sort';
import { TIER_DOT_CLASS } from '../lib/tier-color';

interface Props {
  /** `YYYY-MM-DD` of the oldest photo, used to bound the date inputs. */
  earliest: string;
  latest: string;
  total: number;
}

const { earliest, latest, total } = Astro.props;

const fieldClass = 'rounded border border-line bg-paper px-2 py-1 text-ink';
const groupLabelClass = 'text-xs font-semibold uppercase tracking-wider text-ink-muted';
---
<div class="mt-4 space-y-3 rounded-lg border border-line bg-paper p-3 text-sm text-ink-muted">
  <label class="flex items-center gap-2">
    Sort by
    <select id="sort-select" class={fieldClass}>
      {SORT_KEYS.map((key) => <option value={key}>{SORT_LABELS[key]}</option>)}
    </select>
  </label>

  <fieldset>
    <legend class={groupLabelClass}>Tiers</legend>
    <div class="mt-1.5 flex flex-wrap gap-x-3 gap-y-1.5">
      {TIERS.map((tier) => (
        <label class="flex items-center gap-1.5">
          <input type="checkbox" data-tier-filter value={tier} checked class="accent-clay" />
          <span class={`h-2 w-2 rounded-full ${TIER_DOT_CLASS[tier]}`}></span>
          {tier}
        </label>
      ))}
    </div>
  </fieldset>

  <fieldset>
    <legend class={groupLabelClass}>Dates</legend>
    <div class="mt-1.5 flex flex-wrap items-center gap-2">
      <input type="date" id="filter-from" min={earliest} max={latest} aria-label="Earliest capture date" class={fieldClass} />
      <span aria-hidden="true">&rarr;</span>
      <input type="date" id="filter-to" min={earliest} max={latest} aria-label="Latest capture date" class={fieldClass} />
    </div>
  </fieldset>

  <!-- aria-live so a filter change is announced, not just rendered. -->
  <p id="browse-count" aria-live="polite">{total} of {total} photos</p>
</div>
```

- [ ] **Step 2: Render it from the Compendium page**

In `site/src/pages/compendium.astro`, add
`import BrowseControls from '../components/BrowseControls.astro';` and, after the
`orderedPhotos` line, derive the span from the summaries:

```ts
// Both ends of the capture range, so the date inputs cannot be dragged outside
// the collection. `datetime` is ISO 8601, so string comparison is chronological.
const days = summaries.map((p) => p.datetime.slice(0, 10)).sort();
const earliest = days[0];
const latest = days[days.length - 1];
```

Then replace the whole `<div class="mt-4 text-sm text-ink-muted">…</div>` block
(lines 25-32, the inline `Sort by` label) with:

```astro
  <BrowseControls earliest={earliest} latest={latest} total={summaries.length} />
```

- [ ] **Step 3: Verify the build and the render**

```bash
cd site && npm run build && npx astro dev --background
```

Open `/compendium` and confirm: the bar renders inside one bordered card; all
seven tier checkboxes are checked and each shows a colored dot; both date inputs
are bounded to the collection span; the count reads `58 of 58 photos`; and the
sort select still reorders the grid (Task 4's client code is still live).

- [ ] **Step 4: Run the full suite**

Run: `cd site && npm test`
Expected: PASS. `compendium-client.test.ts` builds its own fixture markup, so it
is unaffected by the page change.

- [ ] **Step 5: Commit**

```bash
git add site/src/components/BrowseControls.astro site/src/pages/compendium.astro
git commit -m "Add the shared browse control bar

One bar above the content holding sort, tier checkboxes and a bounded date
range -- the same controls the map view will use in cycle 2, so there is one
implementation rather than one per view. Inert for now; the next change
wires it up.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 6: Apply filter and sort to the grid

**Files:**
- Modify: `site/src/scripts/compendium-client.ts` (whole file)
- Test: `site/tests/compendium-client.test.ts`

**Interfaces:**
- Consumes: the DOM contract from Task 5; `photoHref`/`compendiumHref`/`photoCardId` from Task 4; `filterPhotos`/`parseBrowseState`/`DEFAULT_FILTER` from Task 3.
- Produces: nothing other tasks import. This is an entry script.

- [ ] **Step 1: Write the failing tests**

In `site/tests/compendium-client.test.ts`, extend `renderMarkup()` to include the
new controls, and add the cases below. Replace the existing `renderMarkup` with:

```ts
function renderMarkup(): void {
  document.body.innerHTML = `
    <script type="application/json" id="photo-data">${JSON.stringify(photos)}</script>
    <select id="sort-select">
      <option value="date">Date</option>
      <option value="tier">Tier</option>
    </select>
    <input type="checkbox" data-tier-filter value="S" checked />
    <input type="checkbox" data-tier-filter value="A" checked />
    <input type="checkbox" data-tier-filter value="B" checked />
    <input type="checkbox" data-tier-filter value="C" checked />
    <input type="checkbox" data-tier-filter value="D" checked />
    <input type="checkbox" data-tier-filter value="E" checked />
    <input type="checkbox" data-tier-filter value="F" checked />
    <input type="date" id="filter-from" />
    <input type="date" id="filter-to" />
    <p id="browse-count"></p>
    <ul id="photo-grid">
      <li id="photo-b"><a data-photo-link="b" href="/compendium/photos/b">b</a></li>
      <li id="photo-a"><a data-photo-link="a" href="/compendium/photos/a">a</a></li>
      <li id="photo-c"><a data-photo-link="c" href="/compendium/photos/c">c</a></li>
    </ul>
  `;
}
```

and add these helpers beside the existing ones:

```ts
const visibleOrder = (): string[] =>
  Array.from(document.getElementById('photo-grid')!.children)
    .filter((el) => !(el as HTMLElement).hidden)
    .map((el) => el.id);
const count = (): string => document.getElementById('browse-count')!.textContent!;
const dateInput = (id: string): HTMLInputElement => document.getElementById(id) as HTMLInputElement;
const tierBox = (tier: string): HTMLInputElement =>
  document.querySelector(`[data-tier-filter][value="${tier}"]`) as HTMLInputElement;

function setDate(id: string, value: string): void {
  dateInput(id).value = value;
  dateInput(id).dispatchEvent(new Event('change'));
}
function toggleTier(tier: string): void {
  tierBox(tier).checked = !tierBox(tier).checked;
  tierBox(tier).dispatchEvent(new Event('change'));
}
```

Then add this describe block:

```ts
describe('compendium-client filtering', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    window.history.replaceState(null, '', '/compendium');
  });

  it('shows everything by default and says so', async () => {
    renderMarkup();
    await loadModule();

    expect(visibleOrder()).toEqual(['photo-b', 'photo-a', 'photo-c']);
    expect(count()).toBe('3 of 3 photos');
    expect(window.location.search).toBe('');
  });

  it('hides photos outside the date range and records it in the URL', async () => {
    renderMarkup();
    await loadModule();

    setDate('filter-from', '2026-06-01');

    expect(visibleOrder()).toEqual(['photo-b', 'photo-a']);
    expect(count()).toBe('2 of 3 photos');
    expect(window.location.search).toBe('?from=2026-06-01');
  });

  it('hides photos whose tier is unchecked', async () => {
    renderMarkup();
    await loadModule();

    // Unchecking C leaves the other six checked, so the URL lists six tiers —
    // the param is an explicit selection, not a list of what was removed.
    toggleTier('C');

    expect(visibleOrder()).toEqual(['photo-a', 'photo-c']);
    expect(count()).toBe('2 of 3 photos');
    expect(window.location.search).toBe('?tiers=S,A,B,D,E,F');
  });

  it('shows nothing when every tier is unchecked', async () => {
    renderMarkup();
    await loadModule();

    for (const tier of ['S', 'A', 'B', 'C', 'D', 'E', 'F']) toggleTier(tier);

    expect(visibleOrder()).toEqual([]);
    expect(count()).toBe('0 of 3 photos');
    expect(window.location.search).toBe('?tiers=');
  });

  it('combines the filter with the sort in both the order and the links', async () => {
    renderMarkup();
    await loadModule();

    chooseSort('tier');
    setDate('filter-to', '2026-06-10');

    expect(visibleOrder()).toEqual(['photo-a', 'photo-c']);
    expect(linkHrefs()).toEqual([
      '/compendium/photos/a?sort=tier&to=2026-06-10',
      '/compendium/photos/c?sort=tier&to=2026-06-10',
      '/compendium/photos/b?sort=tier&to=2026-06-10',
    ]);
    expect(window.location.search).toBe('?sort=tier&to=2026-06-10');
  });

  it('restores the controls from the URL on load', async () => {
    window.history.replaceState(null, '', '/compendium?sort=tier&from=2026-06-01&tiers=S,C');
    renderMarkup();
    await loadModule();

    expect(select().value).toBe('tier');
    expect(dateInput('filter-from').value).toBe('2026-06-01');
    expect(dateInput('filter-to').value).toBe('');
    expect(tierBox('S').checked).toBe(true);
    expect(tierBox('A').checked).toBe(false);
    expect(visibleOrder()).toEqual(['photo-a', 'photo-b']);
    expect(count()).toBe('2 of 3 photos');
  });

  it('does nothing when the filter controls are missing from the page', async () => {
    document.body.innerHTML = `
      <script type="application/json" id="photo-data">${JSON.stringify(photos)}</script>
      <select id="sort-select"><option value="date">Date</option></select>
      <ul id="photo-grid"></ul>
    `;
    await expect(loadModule()).resolves.toBeUndefined();
  });
});
```

The pre-existing `compendium-client` describe block stays as it is, except that
its "applies ?sort= on load and scrolls back" case now also passes with the
unconditional scroll restore below.

- [ ] **Step 2: Run them to verify they fail**

Run: `cd site && npx vitest run tests/compendium-client.test.ts`
Expected: FAIL — `#browse-count` is never written, and no card is ever hidden.

- [ ] **Step 3: Rewrite `compendium-client.ts`**

```ts
import { compendiumHref, photoCardId, photoHref } from '../lib/compendium-routes';
import { filterPhotos, parseBrowseState, type BrowseState } from '../lib/photo-browse';
import { parseSortKey, sortPhotos, type PhotoSummary, type Tier } from '../lib/photo-sort';

const dataEl = document.getElementById('photo-data');
const gridEl = document.getElementById('photo-grid');
const selectEl = document.getElementById('sort-select') as HTMLSelectElement | null;
const fromEl = document.getElementById('filter-from') as HTMLInputElement | null;
const toEl = document.getElementById('filter-to') as HTMLInputElement | null;
const countEl = document.getElementById('browse-count');

if (dataEl && gridEl && selectEl && fromEl && toEl && countEl) {
  const photos: PhotoSummary[] = JSON.parse(dataEl.textContent || '[]');
  const tierBoxes = Array.from(document.querySelectorAll<HTMLInputElement>('[data-tier-filter]'));

  /** The state the controls currently describe. */
  const readControls = (): BrowseState => ({
    filter: {
      from: fromEl.value || null,
      tiers: tierBoxes.filter((box) => box.checked).map((box) => box.value as Tier),
      to: toEl.value || null,
    },
    sort: parseSortKey(selectEl.value),
  });

  const writeControls = (state: BrowseState): void => {
    selectEl.value = state.sort;
    fromEl.value = state.filter.from ?? '';
    toEl.value = state.filter.to ?? '';
    const chosen = new Set<string>(state.filter.tiers);
    for (const box of tierBoxes) box.checked = chosen.has(box.value);
  };

  // Filtered-out cards stay in the grid and are hidden rather than removed: the
  // sort order is a property of the whole collection, and cycle 2's map popup
  // borrows these same nodes.
  const apply = (state: BrowseState): void => {
    const matching = filterPhotos(photos, state.filter);
    const visible = new Set(matching.map((photo) => photo.slug));
    for (const photo of sortPhotos(photos, state.sort)) {
      const card = document.getElementById(photoCardId(photo.slug));
      if (!card) continue;
      card.hidden = !visible.has(photo.slug);
      gridEl.appendChild(card);
    }
    // Carry the browse state into each photo page so its prev/next follows the grid.
    for (const link of gridEl.querySelectorAll<HTMLAnchorElement>('a[data-photo-link]')) {
      link.setAttribute('href', photoHref(link.dataset.photoLink!, state));
    }
    countEl.textContent = `${matching.length} of ${photos.length} photos`;
  };

  // Arriving with a query (e.g. from a photo page's back link): the server
  // rendered the unfiltered default order, so restore the controls, re-apply,
  // then re-find the #photo-… card the browser scrolled to before cards moved.
  const initial = parseBrowseState(new URLSearchParams(window.location.search));
  writeControls(initial);
  apply(initial);
  const target = window.location.hash && document.getElementById(window.location.hash.slice(1));
  if (target) target.scrollIntoView({ block: 'center' });

  const onChange = (): void => {
    const state = readControls();
    apply(state);
    window.history.replaceState(null, '', compendiumHref(state));
  };
  for (const control of [selectEl, fromEl, toEl, ...tierBoxes]) {
    control.addEventListener('change', onChange);
  }
}
```

- [ ] **Step 4: Run them to verify they pass**

Run: `cd site && npx vitest run tests/compendium-client.test.ts`
Expected: PASS, both describe blocks.

- [ ] **Step 5: Run the full suite with coverage**

Run: `cd site && npm test`
Expected: PASS at 100% per-file. If `compendium-client.ts` reports an uncovered
branch, the usual culprits are `dataEl.textContent || '[]'`, `fromEl.value || null`
and `state.filter.from ?? ''` — the existing "treats missing photo-data text as an
empty photo list" case covers the first, and the filtering cases above cover the
rest in both directions.

- [ ] **Step 6: Verify in the browser**

```bash
cd site && npx astro dev --background
```

On `/compendium`: uncheck a tier and confirm cards disappear, the count updates
and the URL gains `?tiers=…`; set a from-date and confirm the same; reload the
page on that URL and confirm the controls come back set and the grid matches;
click a visible card and confirm the photo page's URL carries the filter.

- [ ] **Step 7: Commit**

```bash
git add site/src/scripts/compendium-client.ts site/tests/compendium-client.test.ts
git commit -m "Filter the Compendium grid by date range and tier

Filtered-out cards are hidden rather than removed, so the sort order stays a
property of the whole collection and cycle 2's map popup can borrow the same
nodes. The URL is the only state: every control change rewrites it, and a
load reads the controls back out of it.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 7: Narrow a photo page's prev/next to the filtered set

`[slug].astro` prerenders one `<nav>` per sort key, which cannot enumerate filter combinations. The page ships the summary list and recomputes neighbors client-side when a filter is present, keeping the prerendered navs as the no-JS and no-filter path.

**Files:**
- Modify: `site/src/pages/compendium/photos/[slug].astro:18-35` (ship `NavPhoto[]`)
- Modify: `site/src/components/PhotoNav.astro` (render both link and disabled states; add hooks)
- Modify: `site/src/scripts/photo-nav.ts`
- Test: `site/tests/photo-nav.test.ts`

**Interfaces:**
- Consumes: `NavPhoto`, `isFiltered`, `parseBrowseState`, `filterPhotos` from `./photo-browse` (Task 3); `photoHref`, `compendiumHref` from Task 4.
- Produces the DOM contract: each `<nav data-sort-nav>` also carries `data-nav-slug`; within it, `[data-nav-link="prev"|"next"]` (anchors), `[data-nav-disabled="prev"|"next"]` (spans), `[data-nav-back]` and `[data-nav-count]`.

- [ ] **Step 1: Write the failing test**

Append to `site/tests/photo-nav.test.ts`. Note the conventions already in that
file: `loadModule(search)` sets the URL itself (to `/compendium/photos/x` plus
`search`) and then imports the script, and the existing fixture is `renderNavs()`.
The new cases need the richer markup, so they get their own fixture and their own
`beforeEach` — leave `renderNavs` and the existing `describe('photo-nav')` block
exactly as they are.

```ts
const navPhotos = [
  { datetime: '2026-06-01T00:00:00.000Z', slug: 'a', tier: 'S', title: 'A' },
  { datetime: '2026-06-15T00:00:00.000Z', slug: 'b', tier: 'C', title: 'B' },
  { datetime: '2026-05-20T00:00:00.000Z', slug: 'c', tier: 'B', title: 'C' },
];

// One nav per sort key, prerendered the way PhotoNav.astro does, viewing 'a'.
// The slug comes from data-nav-slug, not the URL, so loadModule's '/photos/x'
// path is irrelevant here.
function renderHookedNavs(): void {
  document.body.innerHTML = `
    <script type="application/json" id="photo-data">${JSON.stringify(navPhotos)}</script>
    <nav data-sort-nav="date" data-nav-slug="a">
      <a data-nav-back href="/compendium#photo-a">Compendium</a>
      <a data-nav-link="prev" rel="prev" href="/compendium/photos/b">Previous</a>
      <span data-nav-disabled="prev" hidden>Previous</span>
      <span data-nav-count>2 of 3</span>
      <a data-nav-link="next" rel="next" href="/compendium/photos/c">Next</a>
      <span data-nav-disabled="next" hidden>Next</span>
    </nav>
    <nav data-sort-nav="tier" data-nav-slug="a" hidden>
      <a data-nav-back href="/compendium?sort=tier#photo-a">Compendium</a>
      <a data-nav-link="prev" rel="prev" hidden href="#">Previous</a>
      <span data-nav-disabled="prev">Previous</span>
      <span data-nav-count>1 of 3</span>
      <a data-nav-link="next" rel="next" href="/compendium/photos/c?sort=tier">Next</a>
      <span data-nav-disabled="next" hidden>Next</span>
    </nav>
  `;
}

const liveNav = (): HTMLElement =>
  Array.from(document.querySelectorAll<HTMLElement>('[data-sort-nav]')).find((n) => !n.hidden)!;
const navLink = (rel: string): HTMLAnchorElement =>
  liveNav().querySelector(`[data-nav-link="${rel}"]`) as HTMLAnchorElement;
const navDisabled = (rel: string): HTMLElement =>
  liveNav().querySelector(`[data-nav-disabled="${rel}"]`) as HTMLElement;
const navCount = (): string => liveNav().querySelector('[data-nav-count]')!.textContent!;

describe('photo-nav filtering', () => {
  beforeEach(renderHookedNavs);

  it('leaves the prerendered nav alone when no filter is present', async () => {
    await loadModule('?sort=tier');

    expect(liveNav().dataset.sortNav).toBe('tier');
    expect(navLink('next').getAttribute('href')).toBe('/compendium/photos/c?sort=tier');
    expect(navCount()).toBe('1 of 3');
  });

  it('recomputes neighbors and the counter against the filtered set', async () => {
    // Tiers S and B only -> a (Jun 1) and c (May 20); newest first is a, then c.
    await loadModule('?tiers=S,B');

    expect(navLink('prev').hidden).toBe(true);
    expect(navDisabled('prev').hidden).toBe(false);
    expect(navLink('next').hidden).toBe(false);
    expect(navLink('next').getAttribute('href')).toBe('/compendium/photos/c?tiers=S,B');
    expect(navLink('next').getAttribute('title')).toBe('C');
    expect(navCount()).toBe('1 of 2');
  });

  it('carries the filter into the back link', async () => {
    await loadModule('?tiers=S,B');

    expect(liveNav().querySelector('[data-nav-back]')!.getAttribute('href')).toBe(
      '/compendium?tiers=S,B#photo-a',
    );
  });

  it('hides the next link at the filtered end of the sequence', async () => {
    // Tiers B and C only -> b, then c; 'a' is filtered out, so fall through to
    // the next case. Here view 'c' instead by retargeting the navs.
    for (const nav of document.querySelectorAll<HTMLElement>('[data-sort-nav]')) {
      nav.dataset.navSlug = 'c';
    }
    await loadModule('?tiers=B,C');

    expect(navLink('prev').hidden).toBe(false);
    expect(navLink('prev').getAttribute('href')).toBe('/compendium/photos/b?tiers=B,C');
    expect(navLink('next').hidden).toBe(true);
    expect(navDisabled('next').hidden).toBe(false);
    expect(navCount()).toBe('2 of 2');
  });

  it('falls back to the prerendered nav when the photo is outside the filter', async () => {
    await loadModule('?tiers=C');

    expect(navLink('next').getAttribute('href')).toBe('/compendium/photos/c');
    expect(navCount()).toBe('2 of 3');
  });

  it('does nothing when the page ships no photo data', async () => {
    document.getElementById('photo-data')!.remove();
    await expect(loadModule('?tiers=S')).resolves.toBeUndefined();
  });

  it('treats missing photo-data text as an empty photo list', async () => {
    document.getElementById('photo-data')!.textContent = '';
    await loadModule('?tiers=S');

    // No photo matches, so the viewed slug is not in the set and the
    // prerendered nav stands.
    expect(navCount()).toBe('2 of 3');
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd site && npx vitest run tests/photo-nav.test.ts`
Expected: FAIL — the hrefs stay as prerendered.

- [ ] **Step 3: Add the hooks to `PhotoNav.astro`**

Render both the link and the disabled span for each direction, so the client
toggles `hidden` instead of swapping element types. Replace the `navs.map` body:

```astro
{navs.map(({ index, key, next, prev, total }) => {
  const state = { filter: DEFAULT_FILTER, sort: key };
  return (
    <nav
      data-sort-nav={key}
      data-nav-slug={slug}
      hidden={key !== DEFAULT_SORT}
      aria-label="Photo navigation"
      class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm"
    >
      <a data-nav-back href={compendiumHref(state, slug)} class={linkClass}>&larr; Compendium</a>
      <div class="flex items-center gap-4">
        <a
          data-nav-link="prev"
          rel="prev"
          hidden={!prev}
          href={prev ? photoHref(prev.slug, state) : '#'}
          title={prev?.title}
          class={linkClass}
        >&lsaquo; Previous</a>
        <span data-nav-disabled="prev" hidden={!!prev} class={disabledClass}>&lsaquo; Previous</span>
        <span class="text-ink-muted tabular-nums">
          <span data-nav-count>{index + 1} of {total}</span>
          <span class="hidden sm:inline">· by {SORT_LABELS[key].toLowerCase()}</span>
        </span>
        <a
          data-nav-link="next"
          rel="next"
          hidden={!next}
          href={next ? photoHref(next.slug, state) : '#'}
          title={next?.title}
          class={linkClass}
        >Next &rsaquo;</a>
        <span data-nav-disabled="next" hidden={!!next} class={disabledClass}>Next &rsaquo;</span>
      </div>
    </nav>
  );
})}
```

- [ ] **Step 4: Ship the nav payload from `[slug].astro`**

In `getStaticPaths`, build the list once and pass it to every page:

```ts
const navPhotos: NavPhoto[] = photos.map((p) => ({
  ...toPhotoSummary(p.data),
  title: titles.get(p.data.slug)!,
}));
```

Add `navPhotos` to each returned `props` object, add it to the `Props` interface
as `navPhotos: NavPhoto[]`, destructure it alongside `navs`, import `NavPhoto`
from `../../../lib/photo-browse`, and render beside the existing scripts:

```astro
<script type="application/json" id="photo-data" set:html={JSON.stringify(navPhotos)} />
```

- [ ] **Step 5: Rewrite the top of `photo-nav.ts`**

Replace the first six lines (the sort-key reveal) with:

```ts
import { compendiumHref, photoHref } from '../lib/compendium-routes';
import { filterPhotos, isFiltered, parseBrowseState, type NavPhoto } from '../lib/photo-browse';
import { sortPhotos } from '../lib/photo-sort';

// The page is prerendered with one nav per sort key (only the default
// visible). Show the one matching the state the visitor arrived with, so
// prev/next walk the same sequence the grid showed them.
const state = parseBrowseState(new URLSearchParams(window.location.search));
const navs = Array.from(document.querySelectorAll<HTMLElement>('[data-sort-nav]'));
for (const nav of navs) nav.hidden = nav.dataset.sortNav !== state.sort;
const activeNav = navs.find((nav) => !nav.hidden);

// Filter combinations cannot be prerendered, so when one is present the
// neighbors are recomputed here from the shipped summaries. The prerendered
// links stay untouched otherwise — and stay the whole story with JS off.
const dataEl = document.getElementById('photo-data');
if (activeNav && dataEl && isFiltered(state.filter)) {
  const photos: NavPhoto[] = JSON.parse(dataEl.textContent || '[]');
  const ordered = sortPhotos(filterPhotos(photos, state.filter), state.sort);
  const slug = activeNav.dataset.navSlug!;
  const index = ordered.findIndex((photo) => photo.slug === slug);
  // A hand-edited URL can filter out the photo being viewed; leave the
  // prerendered nav rather than render a position inside a set it is not in.
  if (index !== -1) {
    const setDirection = (rel: 'next' | 'prev', neighbor: NavPhoto | undefined): void => {
      const link = activeNav.querySelector<HTMLAnchorElement>(`[data-nav-link="${rel}"]`)!;
      const disabled = activeNav.querySelector<HTMLElement>(`[data-nav-disabled="${rel}"]`)!;
      link.hidden = !neighbor;
      disabled.hidden = !!neighbor;
      if (neighbor) {
        link.setAttribute('href', photoHref(neighbor.slug, state));
        link.setAttribute('title', neighbor.title);
      }
    };
    setDirection('prev', ordered[index - 1]);
    setDirection('next', ordered[index + 1]);
    activeNav.querySelector('[data-nav-count]')!.textContent = `${index + 1} of ${ordered.length}`;
    activeNav.querySelector('[data-nav-back]')!.setAttribute('href', compendiumHref(state, slug));
  }
}
```

The arrow-key handler below it needs ONE change: scope its selector to
`a[rel="${rel}"]:not([hidden])`.

An earlier draft of this plan asserted that a `hidden` anchor is not clickable and
that the handler could be left alone. That is false — `.click()` on a hidden `<a>`
still performs its default action. Because prev/next now always render an anchor
(hidden at a boundary) where previously only a `<span>` existed, leaving the
handler unscoped would navigate on every first/last photo, and at a *filtered*
boundary it would follow the stale prerendered href to a photo the filter excludes
— the exact bug this task exists to prevent. `setDirection` must also neutralize
that stale `href` (and `title`) in its no-neighbour branch, so the DOM never
advertises a link the filter has ruled out.

- [ ] **Step 6: Run the tests to verify they pass**

Run: `cd site && npx vitest run tests/photo-nav.test.ts`
Expected: PASS, including the file's pre-existing cases.

- [ ] **Step 7: Run the full suite**

Run: `cd site && npm test`
Expected: PASS at 100% per-file.

- [ ] **Step 8: Verify end to end in the browser**

```bash
cd site && npm run build && npx astro dev --background
```

On `/compendium`, filter to a couple of tiers, click a visible card, and confirm
on the photo page that the counter reads `n of <filtered total>`, that Next walks
only filtered photos, that the arrow keys agree, and that "← Compendium" returns
to the still-filtered grid scrolled to that card.

- [ ] **Step 9: Commit**

```bash
git add site/src/pages/compendium/photos/\[slug\].astro site/src/components/PhotoNav.astro site/src/scripts/photo-nav.ts site/tests/photo-nav.test.ts
git commit -m "Narrow a photo page's prev/next to the filtered set

Filter combinations cannot be prerendered the way the per-sort-key navs are,
so the page ships its summaries and recomputes neighbors client-side when a
filter is present. Without it, 'next' from a filtered grid lands on a photo
the visitor had filtered out.

Prev/next now render both the link and the disabled span with one hidden, so
the client toggles visibility instead of swapping element types.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Cycle 1 done

At this point: the Compendium filters by date range and tier, everything shows by
default, the whole browse state round-trips through the URL, a photo page's
prev/next respects the filter, and the tier ramp is a validated ordinal scale in
both themes. No map code has been touched, and `BrowseControls.astro` is ready to
be shared with the map view.

Cycle 2 (`map-stage.ts` extraction, `CompendiumMap.astro`, `map-clusters.ts`,
`map-legend.ts`, `fitBounds`, the popup, the View toggle) gets its own plan.
