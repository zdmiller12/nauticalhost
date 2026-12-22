import { describe, it, expect } from 'vitest';
import { MARK_COLOR, faviconSvg } from '../src/lib/logo/favicon';
import { WHEEL, wheelPaths } from '../src/lib/logo/wheel';

describe('faviconSvg', () => {
  it('draws the same geometry the nav renders', () => {
    const wheel = wheelPaths(WHEEL);
    expect(wheel.ok).toBe(true);
    const svg = faviconSvg();

    // Not "contains a path" -- every path of the real mark, in order, so the
    // tab icon and the banner cannot drift apart.
    for (const d of wheel.ok ? wheel.value : []) {
      expect(svg).toContain(`<path d="${d}" fill="${MARK_COLOR}" fill-rule="evenodd"/>`);
    }
  });

  it('states an intrinsic size as well as a viewBox, so a rasteriser cannot guess', () => {
    const svg = faviconSvg();
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain(`width="${WHEEL.canvas}" height="${WHEEL.canvas}"`);
    expect(svg).toContain(`viewBox="0 0 ${WHEEL.canvas} ${WHEEL.canvas}"`);
  });

  it('paints a literal colour, because a favicon inherits none', () => {
    expect(faviconSvg()).not.toContain('currentColor');
    expect(faviconSvg(WHEEL, '#000000')).toContain('fill="#000000"');
  });

  it('throws rather than emitting a blank icon when the proportions are bad', () => {
    expect(() => faviconSvg({ ...WHEEL, rimRadius: 0 })).toThrow(
      /The favicon mark could not be built/,
    );
  });
});
