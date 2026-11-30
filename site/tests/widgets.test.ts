import { describe, it, expect } from 'vitest';
import { WIDGETS } from '../src/lib/widgets';

describe('WIDGETS', () => {
  it('registers both widgets in display order', () => {
    expect(WIDGETS.map((w) => w.id)).toEqual(['balance-accounts', 'define-logo']);
  });

  it('gives every widget a name and a summary for its catalog card', () => {
    for (const { name, summary } of WIDGETS) {
      expect(name.length).toBeGreaterThan(0);
      expect(summary.length).toBeGreaterThan(0);
    }
  });

  it('gives every widget a unique id', () => {
    const ids = WIDGETS.map((w) => w.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('credits the motivating book in the balance-accounts intro', () => {
    const intro = WIDGETS[0].intro ?? '';
    expect(intro).toContain('Yes, You Can!');
    expect(intro).toContain(
      'https://www.hachettebookgroup.com/titles/sam-deep/yes-you-can/9780201479652/?lens=basic-books',
    );
  });

  it('credits the favicons package in the define-logo intro', () => {
    const intro = WIDGETS.find((w) => w.id === 'define-logo')?.intro ?? '';
    expect(intro).toContain('favicons');
    expect(intro).toContain('https://pypi.org/project/favicons/');
  });

  // WidgetPanel renders the intro as an <aside>, which assistive tech exposes
  // as a landmark. An unnamed one is announced as a bare "complementary", so a
  // widget that writes intro copy owes it a label.
  it('names the intro box of every widget that has one', () => {
    for (const { intro, introLabel } of WIDGETS) {
      if (!intro) continue;
      expect(introLabel?.trim()).toBeTruthy();
    }
  });

  // The box spans the whole column, which fits about this much 14px copy on one
  // line. Muted text that long is fine for a line or two and turns into a slab
  // past that, so intro copy gets a two-line budget: a brief note, not a
  // paragraph. Narrow viewports wrap sooner, so this is a length budget rather
  // than a promise about how many lines render.
  const INTRO_CHARS_PER_LINE = 112;
  const INTRO_MAX_LINES = 2;

  it('keeps every widget intro short enough to stay a note', () => {
    for (const { intro } of WIDGETS) {
      if (!intro) continue;
      // Count what renders: inline tags add no text, and HTML collapses runs of
      // whitespace, so copy written across several source lines isn't charged
      // for its own indentation.
      let stripped = intro;
      let previous;
      do {
        previous = stripped;
        stripped = stripped.replace(/<[^>]+>/g, '');
      } while (stripped !== previous);
      const visible = stripped.replace(/\s+/g, ' ').trim();
      expect(visible.length).toBeLessThanOrEqual(INTRO_CHARS_PER_LINE * INTRO_MAX_LINES);
    }
  });

  // Intro copy goes through `set:html`, so a link without these two attributes
  // would open in-place or leak the referrer.
  it('opens every intro link safely in a new tab', () => {
    for (const { intro } of WIDGETS) {
      for (const anchor of intro?.match(/<a\b[^>]*>/g) ?? []) {
        expect(anchor).toContain('target="_blank"');
        expect(anchor).toContain('rel="noopener noreferrer"');
      }
    }
  });
});
