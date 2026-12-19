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
