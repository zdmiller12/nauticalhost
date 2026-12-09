import { describe, it, expect } from 'vitest';
import { WIDGETS } from '../src/lib/widgets';

describe('WIDGETS', () => {
  it('registers every widget in display order', () => {
    expect(WIDGETS.map((w) => w.id)).toEqual([
      'balance-accounts',
      'definicon',
      'find-your-fraction',
    ]);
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

  it('credits Josh Wardle in the definicon intro', () => {
    const intro = WIDGETS.find((w) => w.id === 'definicon')?.intro ?? '';
    expect(intro).toContain('Josh Wardle');
    expect(intro).toContain('https://www.powerlanguage.co.uk/');
  });

  it('names Milü in the find-your-fraction intro', () => {
    const intro = WIDGETS.find((w) => w.id === 'find-your-fraction')?.intro ?? '';
    expect(intro).toContain('Milü');
    expect(intro).toContain('355/113');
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
