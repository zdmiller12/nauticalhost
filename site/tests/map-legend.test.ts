import { describe, it, expect } from 'vitest';
import { DATE_RAMP, colorForDate, colorsBySlug, dateFraction, legendFor } from '../src/lib/map-legend';
import { TIERS } from '../src/lib/photo-sort';
import type { PhotoSummary, Tier } from '../src/lib/photo-sort';

const photo = (slug: string, datetime: string, tier: Tier): PhotoSummary => ({ datetime, slug, tier });

const COLLECTION: PhotoSummary[] = [
  photo('oldest', '2025-09-13T14:00:00.000Z', 'C'),
  photo('middle', '2026-03-01T14:00:00.000Z', 'E'),
  photo('newest', '2026-08-30T14:00:00.000Z', 'C'),
];

describe('legendFor, tier', () => {
  it('lists only the tiers present, in tier-list rank order', () => {
    const legend = legendFor(COLLECTION, 'tier');
    expect(legend.kind).toBe('tier');
    if (legend.kind !== 'tier') return;
    expect(legend.buckets.map((bucket) => bucket.label)).toEqual(['Tier C', 'Tier E']);
    expect(legend.buckets[0].slugs).toEqual(['oldest', 'newest']);
    expect(legend.buckets[0].color).toBe('var(--color-tier-c)');
  });

  it('has no buckets for an empty collection', () => {
    const legend = legendFor([], 'tier');
    if (legend.kind !== 'tier') throw new Error('expected a tier legend');
    expect(legend.buckets).toEqual([]);
  });

  it('can show every tier at once', () => {
    const all = TIERS.map((tier, index) => photo(`p${index}`, `2026-01-0${index + 1}T00:00:00.000Z`, tier));
    const legend = legendFor(all, 'tier');
    if (legend.kind !== 'tier') throw new Error('expected a tier legend');
    expect(legend.buckets).toHaveLength(TIERS.length);
  });
});

describe('legendFor, date', () => {
  it('spans the collection and marks where each photo falls', () => {
    const legend = legendFor(COLLECTION, 'date');
    expect(legend.kind).toBe('date');
    if (legend.kind !== 'date') return;
    expect(legend.from).toBe('2025-09-13');
    expect(legend.to).toBe('2026-08-30');
    expect(legend.marks).toHaveLength(3);
    expect(legend.marks[0]).toBe(0);
    expect(legend.marks[2]).toBe(1);
  });

  it('returns marks in ascending order whatever order the photos arrive in', () => {
    const shuffled = [COLLECTION[2], COLLECTION[0], COLLECTION[1]];
    const legend = legendFor(shuffled, 'date');
    if (legend.kind !== 'date') throw new Error('expected a date legend');
    expect(legend.marks).toEqual([...legend.marks].sort((a, b) => a - b));
  });

  it('has an empty span and no marks for an empty collection', () => {
    const legend = legendFor([], 'date');
    if (legend.kind !== 'date') throw new Error('expected a date legend');
    expect(legend).toEqual({ from: '', kind: 'date', marks: [], to: '' });
  });

  it('puts a one-day span at the middle of the ramp rather than an arbitrary end', () => {
    const sameDay = [photo('a', '2026-01-01T08:00:00.000Z', 'C'), photo('b', '2026-01-01T20:00:00.000Z', 'C')];
    const legend = legendFor(sameDay, 'date');
    if (legend.kind !== 'date') throw new Error('expected a date legend');
    expect(legend.from).toBe('2026-01-01');
    expect(legend.to).toBe('2026-01-01');
    expect(legend.marks).toEqual([0.5, 0.5]);
  });

  it('puts a single photo at the middle of the ramp', () => {
    const legend = legendFor([COLLECTION[0]], 'date');
    if (legend.kind !== 'date') throw new Error('expected a date legend');
    expect(legend.marks).toEqual([0.5]);
  });
});

describe('dateFraction', () => {
  it('places a day proportionally within the span', () => {
    expect(dateFraction('2026-01-16T00:00:00.000Z', '2026-01-01', '2026-01-31')).toBeCloseTo(0.5, 6);
  });

  it('returns the middle for a zero-width span', () => {
    expect(dateFraction('2026-01-01T00:00:00.000Z', '2026-01-01', '2026-01-01')).toBe(0.5);
  });
});

describe('colorForDate', () => {
  it('runs lightest at the oldest end and darkest at the newest', () => {
    expect(colorForDate(0)).toBe(`oklch(${DATE_RAMP.lightest.toFixed(3)} ${DATE_RAMP.chroma} ${DATE_RAMP.hue})`);
    expect(colorForDate(1)).toBe(`oklch(${DATE_RAMP.darkest.toFixed(3)} ${DATE_RAMP.chroma} ${DATE_RAMP.hue})`);
  });

  it('decreases in lightness monotonically across the ramp', () => {
    const lightness = Array.from({ length: 11 }, (_, step) => Number(colorForDate(step / 10).slice(6, 11)));
    for (let step = 1; step < lightness.length; step++) {
      expect(lightness[step]).toBeLessThan(lightness[step - 1]);
    }
  });

  it('clamps a fraction outside the ramp', () => {
    expect(colorForDate(-1)).toBe(colorForDate(0));
    expect(colorForDate(2)).toBe(colorForDate(1));
  });

  it('keeps clear of the tier ramp hue so the two scales never read alike', () => {
    // The tier ramp is a green, around 130deg in OKLCH.
    expect(Math.abs(DATE_RAMP.hue - 130)).toBeGreaterThan(60);
  });
});

describe('colorsBySlug', () => {
  it('maps every slug to its tier color', () => {
    const colors = colorsBySlug(COLLECTION, 'tier');
    expect(colors.get('oldest')).toBe('var(--color-tier-c)');
    expect(colors.get('middle')).toBe('var(--color-tier-e)');
  });

  it('maps every slug to its position on the date ramp', () => {
    const colors = colorsBySlug(COLLECTION, 'date');
    expect(colors.get('oldest')).toBe(colorForDate(0));
    expect(colors.get('newest')).toBe(colorForDate(1));
  });

  it('is empty for an empty collection', () => {
    expect(colorsBySlug([], 'date').size).toBe(0);
  });
});
