// Builds the map's color scale and its legend. Pure: no DOM, no knowledge of
// how the legend is drawn. `compendium-map.ts` renders what this returns.

import { TIERS, type PhotoSummary, type SortKey } from './photo-sort';
import { TIER_COLOR_VAR } from './tier-color';

/**
 * The date ramp, in OKLCH. One hue with monotone lightness, like the tier ramp
 * -- date is a continuous *quantity*, and a multi-hue ramp would hide the
 * ordering it exists to show.
 *
 * The hue is the reserved `--color-slate` family brought up in chroma so it
 * still reads at pin size, and it sits ~115deg from the tier greens so "Color
 * by: Date" and "Color by: Tier" can never be mistaken for one another.
 *
 * Oldest is lightest and newest is darkest, so the most recent work is the most
 * prominent on the map.
 */
export const DATE_RAMP = { chroma: 0.09, darkest: 0.42, hue: 245, lightest: 0.86 };

export interface TierBucket {
  color: string;
  label: string;
  slugs: string[];
}

/**
 * Two shapes, because an ordinal scale and a continuous one are not
 * interchangeable. `marks` holds each photo's fractional position along the
 * span, drawn as a rug beneath the gradient -- which shows the collection's
 * real distribution, gaps included.
 */
export type Legend =
  | { buckets: TierBucket[]; kind: 'tier' }
  | { from: string; kind: 'date'; marks: number[]; to: string };

/** `datetime` is ISO 8601, so the first ten characters are the capture day. */
const day = (datetime: string): string => datetime.slice(0, 10);

const span = (photos: PhotoSummary[]): { from: string; to: string } => {
  const days = photos.map((photo) => day(photo.datetime)).sort();
  return { from: days[0], to: days[days.length - 1] };
};

/**
 * Where `datetime` falls in `[0, 1]` across the span. A zero-width span -- one
 * photo, or a collection filtered to a single day -- returns the middle: no
 * photo in it is older or newer than another, so putting any of them at an end
 * of the ramp would be a coin flip rendered as fact.
 */
// Exported solely as a deliberately tested seam (see tests/map-legend.test.ts); nothing in src/ imports it.
export function dateFraction(datetime: string, from: string, to: string): number {
  const start = Date.parse(from);
  const end = Date.parse(to);
  if (end === start) return 0.5;
  return (Date.parse(day(datetime)) - start) / (end - start);
}

export function colorForDate(fraction: number): string {
  const clamped = Math.min(1, Math.max(0, fraction));
  const lightness = DATE_RAMP.lightest + (DATE_RAMP.darkest - DATE_RAMP.lightest) * clamped;
  return `oklch(${lightness.toFixed(3)} ${DATE_RAMP.chroma} ${DATE_RAMP.hue})`;
}

/**
 * Every photo's marker color under the active scale, so the marker renderer
 * never has to branch on which scale is in play.
 */
export function colorsBySlug(photos: PhotoSummary[], sortKey: SortKey): Map<string, string> {
  if (sortKey === 'tier') {
    return new Map(photos.map((photo) => [photo.slug, TIER_COLOR_VAR[photo.tier]]));
  }
  if (photos.length === 0) return new Map();
  const { from, to } = span(photos);
  return new Map(photos.map((photo) => [photo.slug, colorForDate(dateFraction(photo.datetime, from, to))]));
}

export function legendFor(photos: PhotoSummary[], sortKey: SortKey): Legend {
  if (sortKey === 'tier') {
    const buckets = TIERS.map((tier) => ({
      color: TIER_COLOR_VAR[tier],
      label: `Tier ${tier}`,
      slugs: photos.filter((photo) => photo.tier === tier).map((photo) => photo.slug),
    })).filter((bucket) => bucket.slugs.length > 0);
    return { buckets, kind: 'tier' };
  }

  if (photos.length === 0) return { from: '', kind: 'date', marks: [], to: '' };
  const { from, to } = span(photos);
  const marks = photos.map((photo) => dateFraction(photo.datetime, from, to)).sort((a, b) => a - b);
  return { from, kind: 'date', marks, to };
}
