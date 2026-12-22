import { DEFAULT_SORT, TIERS, parseSortKey, type PhotoSummary, type SortKey, type Tier } from './photo-sort';

/** `YYYY-MM-DD`. Anything else in the URL is treated as absent. */
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Presentation order, matching the toggle, rather than alphabetical: this is
// the order a visitor reads the two options in.
export const VIEW_KEYS = ['thumbnails', 'map'] as const;
export type ViewKey = (typeof VIEW_KEYS)[number];
export const DEFAULT_VIEW: ViewKey = 'thumbnails';
export const VIEW_LABELS: Record<ViewKey, string> = { map: 'Map', thumbnails: 'Thumbnails' };

export function parseViewKey(value: string | null | undefined): ViewKey {
  return VIEW_KEYS.find((key) => key === value) ?? DEFAULT_VIEW;
}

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
  view: ViewKey;
}

/** A photo page's payload: a summary plus the title its nav links need. */
export interface NavPhoto extends PhotoSummary {
  title: string;
}

/**
 * The Compendium's payload: a summary plus the coordinates the map needs.
 * `null` for the photos that carry no location -- 3 of 58 today. No image data:
 * the map's popup borrows the rendered `PhotoCard` nodes instead of building
 * its own.
 */
export interface BrowsePhoto extends PhotoSummary {
  latitude: number | null;
  longitude: number | null;
}

export const DEFAULT_FILTER: BrowseFilter = { from: null, tiers: [...TIERS], to: null };
export const DEFAULT_BROWSE_STATE: BrowseState = { filter: DEFAULT_FILTER, sort: DEFAULT_SORT, view: DEFAULT_VIEW };

export function isFiltered(filter: BrowseFilter): boolean {
  return filter.from !== null || filter.to !== null || filter.tiers.length !== TIERS.length;
}

/**
 * What the tier dropdown's summary reads when it is closed.
 *
 * The closed control has to report its own state, because collapsing it is
 * only free if nothing is hidden by the collapse. A full selection is named
 * rather than listed -- "All tiers" says the same thing as "S, A, B, C, D, E,
 * F" and says it in a glance -- and a partial one is re-ordered into scale
 * order, so the label does not depend on which box was ticked first.
 */
export function tierSummary(tiers: Tier[]): string {
  if (tiers.length === TIERS.length) return 'All tiers';
  if (tiers.length === 0) return 'No tiers';
  const chosen = new Set<string>(tiers);
  return `${tiers.length === 1 ? 'Tier' : 'Tiers'} ${TIERS.filter((tier) => chosen.has(tier)).join(', ')}`;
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
    view: parseViewKey(params.get('view')),
  };
}

/**
 * Built by hand rather than with `URLSearchParams.toString()`, which would
 * percent-encode the commas in `tiers` into an unreadable `S%2CA`. Every value
 * here comes from a constrained set — a sort key, a date matching
 * `DATE_PATTERN`, or tier letters — so none of them needs escaping.
 */
export function browseQuery(state: BrowseState): string {
  const { filter, sort, view } = state;
  const parts: string[] = [];
  if (view !== DEFAULT_VIEW) parts.push(`view=${view}`);
  if (sort !== DEFAULT_SORT) parts.push(`sort=${sort}`);
  if (filter.from) parts.push(`from=${filter.from}`);
  if (filter.to) parts.push(`to=${filter.to}`);
  if (filter.tiers.length !== TIERS.length) parts.push(`tiers=${filter.tiers.join(',')}`);
  return parts.length ? `?${parts.join('&')}` : '';
}
