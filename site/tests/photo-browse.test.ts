import { describe, it, expect } from 'vitest';
import {
  DEFAULT_BROWSE_STATE,
  DEFAULT_FILTER,
  browseQuery,
  filterPhotos,
  isFiltered,
  parseBrowseState,
  parseViewKey,
  tierSummary,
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

describe('tierSummary', () => {
  it('names the whole scale rather than listing it', () => {
    expect(tierSummary(DEFAULT_FILTER.tiers)).toBe('All tiers');
  });

  it('says so when nothing is selected', () => {
    expect(tierSummary([])).toBe('No tiers');
  });

  it('lists a partial selection in scale order, not click order', () => {
    expect(tierSummary(['B', 'S'])).toBe('Tiers S, B');
    expect(tierSummary(['C'])).toBe('Tier C');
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
      view: 'thumbnails',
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
    expect(browseQuery({ filter: DEFAULT_FILTER, sort: 'tier', view: 'thumbnails' })).toBe('?sort=tier');
    expect(
      browseQuery({ filter: { ...DEFAULT_FILTER, from: '2026-01-01' }, sort: 'date', view: 'thumbnails' }),
    ).toBe('?from=2026-01-01');
    expect(browseQuery({ filter: { ...DEFAULT_FILTER, to: '2026-01-01' }, sort: 'date', view: 'thumbnails' })).toBe(
      '?to=2026-01-01',
    );
    expect(
      browseQuery({ filter: { ...DEFAULT_FILTER, tiers: ['S', 'A'] }, sort: 'date', view: 'thumbnails' }),
    ).toBe('?tiers=S,A');
    expect(browseQuery({ filter: { ...DEFAULT_FILTER, tiers: [] }, sort: 'date', view: 'thumbnails' })).toBe(
      '?tiers=',
    );
  });

  it('round-trips every state parseBrowseState can produce', () => {
    // Typed as BrowseState, not `as const`: the fields are mutable Tier[] and
    // SortKey, and a readonly tuple would not assign to them.
    const state: BrowseState = {
      filter: { from: '2026-01-01', tiers: ['S', 'C'], to: '2026-06-30' },
      sort: 'tier',
      view: 'thumbnails',
    };
    expect(parseBrowseState(new URLSearchParams(browseQuery(state).slice(1)))).toEqual(state);
  });
});

describe('view', () => {
  it('defaults to thumbnails when absent or unknown', () => {
    expect(parseViewKey(null)).toBe('thumbnails');
    expect(parseViewKey('gallery')).toBe('thumbnails');
    expect(parseViewKey(undefined)).toBe('thumbnails');
  });

  it('parses the map view', () => {
    expect(parseViewKey('map')).toBe('map');
  });

  it('reads the view out of the query string', () => {
    expect(parseBrowseState(new URLSearchParams('view=map')).view).toBe('map');
  });

  it('omits the default view from the query but keeps the map view', () => {
    expect(browseQuery({ ...DEFAULT_BROWSE_STATE, view: 'thumbnails' })).toBe('');
    expect(browseQuery({ ...DEFAULT_BROWSE_STATE, view: 'map' })).toBe('?view=map');
  });

  it('puts the view first, so the URL reads presentation then selection', () => {
    const query = browseQuery({
      filter: { from: '2025-11-01', tiers: ['S', 'A', 'B'], to: '2026-06-30' },
      sort: 'tier',
      view: 'map',
    });
    expect(query).toBe('?view=map&sort=tier&from=2025-11-01&to=2026-06-30&tiers=S,A,B');
  });

  it('round-trips every state through the query string', () => {
    const state = {
      filter: { from: '2026-01-01', tiers: ['S' as const], to: '2026-02-01' },
      sort: 'tier' as const,
      view: 'map' as const,
    };
    expect(parseBrowseState(new URLSearchParams(browseQuery(state).slice(1)))).toEqual(state);
  });
});
