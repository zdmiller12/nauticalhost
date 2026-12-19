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
