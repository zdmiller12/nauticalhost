import { browseQuery, type BrowseState } from './photo-browse';

// The whole browse state travels in the URL (defaults omitted) so the grid and
// the photo pages agree on what "next" means without any stored state.

export function photoCardId(slug: string): string {
  return `photo-${slug}`;
}

export function photoHref(slug: string, state: BrowseState): string {
  // On photo pages this slug can arrive via photo-nav.ts from DOM text (a
  // JSON blob re-parsed client-side), not just from trusted content
  // collection data, so it is percent-encoded here rather than assumed safe.
  return `/compendium/photos/${encodeURIComponent(slug)}${browseQuery(state)}`;
}

export function compendiumHref(state: BrowseState, slug?: string): string {
  // photoCardId's output is a DOM id contract other modules depend on and
  // must not change; encode only here, at the point this id is used as a
  // URL fragment, for the same not-fully-trusted-slug reason as photoHref.
  return `/compendium${browseQuery(state)}${slug ? `#${encodeURIComponent(photoCardId(slug))}` : ''}`;
}
