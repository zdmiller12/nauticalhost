import { describe, it, expect } from 'vitest';
import {
  BANDS,
  bestFraction,
  findFractions,
  formatAbsoluteError,
  formatErrorPercent,
  formatFractionValue,
  formatMagnitude,
  isProperValue,
} from '../src/lib/find-fraction';

/*
  The expectations below are the continued-fraction convergents of the test
  values, worked out independently of the implementation. 0.318310 is 1/π to
  six places, whose expansion is [0; 3, 7, 15, 1, 55, 2, 2] — so its convergent
  denominators are 3, 22, 333, 355, and the three bands land on 1/3, 7/22 and
  113/355. That last one is 355/113 upside down.
*/
const INVERSE_PI = 0.31831;

describe('isProperValue', () => {
  it('accepts a value strictly between 0 and 1', () => {
    expect(isProperValue(0.5)).toBe(true);
    expect(isProperValue(0.000001)).toBe(true);
    expect(isProperValue(0.999999)).toBe(true);
  });

  it('rejects both endpoints of the interval', () => {
    expect(isProperValue(0)).toBe(false);
    expect(isProperValue(1)).toBe(false);
  });

  it('rejects a value outside the interval', () => {
    expect(isProperValue(-0.5)).toBe(false);
    expect(isProperValue(1.5)).toBe(false);
  });

  // `valueAsNumber` on an empty number input is NaN, which is the usual way
  // this arrives from the widget rather than an exotic edge case.
  it('rejects NaN', () => {
    expect(isProperValue(Number.NaN)).toBe(false);
  });
});

describe('BANDS', () => {
  it('climbs by a power of ten per band, without overlapping', () => {
    expect(BANDS).toEqual([
      { max: 10, min: 1 },
      { max: 100, min: 11 },
      { max: 1000, min: 101 },
    ]);
  });
});

describe('bestFraction', () => {
  it('finds the closest denominator of ten or under', () => {
    expect(bestFraction(INVERSE_PI, BANDS[0])).toMatchObject({
      denominator: 3,
      numerator: 1,
    });
  });

  it('finds the closest denominator between 11 and 100', () => {
    expect(bestFraction(INVERSE_PI, BANDS[1])).toMatchObject({
      denominator: 22,
      numerator: 7,
    });
  });

  it('finds the closest denominator between 101 and 1000', () => {
    expect(bestFraction(INVERSE_PI, BANDS[2])).toMatchObject({
      denominator: 355,
      numerator: 113,
    });
  });

  it('reports the absolute error as the distance to the input', () => {
    const approximation = bestFraction(INVERSE_PI, BANDS[0])!;
    expect(approximation.absoluteError).toBeCloseTo(1 / 3 - INVERSE_PI, 12);
  });

  it('reports the relative error as the absolute error over the input', () => {
    const approximation = bestFraction(INVERSE_PI, BANDS[0])!;
    expect(approximation.relativeError).toBeCloseTo((1 / 3 - INVERSE_PI) / INVERSE_PI, 12);
  });

  it('reports no error at all for a value the band hits exactly', () => {
    expect(bestFraction(0.5, BANDS[0])).toEqual({
      absoluteError: 0,
      denominator: 2,
      numerator: 1,
      relativeError: 0,
    });
  });

  // Ties are common: every multiple of an exact denominator repeats it, and
  // 2/6 and 3/9 are the same number as 1/3. The smallest denominator is the
  // one worth reading, so it wins — here, the first even number in each band.
  it('keeps the smaller denominator when two fractions are equally close', () => {
    expect(bestFraction(0.5, BANDS[1])).toMatchObject({ denominator: 12, numerator: 6 });
    expect(bestFraction(0.5, BANDS[2])).toMatchObject({ denominator: 102, numerator: 51 });
  });

  // The numerator is clamped at both ends, so a value close to an endpoint
  // cannot answer with 0/d or d/d.
  it('never answers with zero or one, however close the input gets', () => {
    for (const value of [0.000001, 0.05, 0.95, 0.999999]) {
      for (const band of BANDS) {
        const { denominator, numerator } = bestFraction(value, band)!;
        expect(numerator).toBeGreaterThan(0);
        expect(numerator).toBeLessThan(denominator);
      }
    }
  });

  // 0.95 * 10 rounds to 10, which would be 10/10; the clamp pulls it back to
  // the largest proper numerator instead of discarding the denominator.
  it('rounds down to a proper fraction near the top of the interval', () => {
    expect(bestFraction(0.95, BANDS[0])).toMatchObject({ denominator: 10, numerator: 9 });
  });

  // 0.04 * 10 rounds to 0, and the clamp lifts it to 1.
  it('rounds up to a proper fraction near the bottom of the interval', () => {
    expect(bestFraction(0.04, BANDS[0])).toMatchObject({ denominator: 10, numerator: 1 });
  });

  it('returns nothing for a value outside the unit interval', () => {
    expect(bestFraction(0, BANDS[0])).toBeNull();
    expect(bestFraction(1, BANDS[0])).toBeNull();
  });

  // A denominator of 1 admits no proper numerator, so the first band really
  // searches 2-9. A band that is nothing but 1 therefore has no answer.
  it('returns nothing for a band that admits no proper fraction', () => {
    expect(bestFraction(0.5, { max: 1, min: 1 })).toBeNull();
  });
});

describe('findFractions', () => {
  it('returns one approximation per band, index-aligned with BANDS', () => {
    const found = findFractions(INVERSE_PI)!;
    expect(found).toHaveLength(BANDS.length);
    expect(found.map((approximation) => approximation.denominator)).toEqual([3, 22, 355]);
    expect(found.map((approximation) => approximation.numerator)).toEqual([1, 7, 113]);
  });

  it('narrows the error as the denominators grow', () => {
    const errors = findFractions(INVERSE_PI)!.map((approximation) => approximation.absoluteError);
    expect(errors[1]).toBeLessThan(errors[0]);
    expect(errors[2]).toBeLessThan(errors[1]);
  });

  it('returns nothing when the value is not strictly between 0 and 1', () => {
    expect(findFractions(0)).toBeNull();
    expect(findFractions(Number.NaN)).toBeNull();
  });
});

describe('formatMagnitude', () => {
  it('renders an exact match as a bare zero', () => {
    expect(formatMagnitude(0)).toBe('0');
  });

  it('renders three significant digits for a readable magnitude', () => {
    expect(formatMagnitude(1 / 3 - INVERSE_PI)).toBe('0.0150');
    expect(formatMagnitude(0.000128181818)).toBe('0.000128');
  });

  // Past three leading zeros the decimal form is unreadable in a table cell,
  // so it switches to exponential rather than growing a column of zeros.
  it('renders a tiny magnitude in exponential form', () => {
    expect(formatMagnitude(0.00000014084507)).toBe('1.41e-7');
    expect(formatMagnitude(0.0000083183183)).toBe('8.32e-6');
  });
});

describe('formatAbsoluteError', () => {
  // Always exponential, however large. A column that switched notation part
  // way down is read as two columns, and the whole point of this one is that
  // the rows are compared against each other.
  it('renders every magnitude in exponential form', () => {
    expect(formatAbsoluteError(1 / 3 - INVERSE_PI)).toBe('1.50e-2');
    expect(formatAbsoluteError(0.000128181818)).toBe('1.28e-4');
    expect(formatAbsoluteError(0.00000014084507)).toBe('1.41e-7');
  });

  // The one exception: an exact hit has no magnitude to state, and 0.00e+0
  // is noise where a bare zero is unmistakable.
  it('renders an exact match as a bare zero', () => {
    expect(formatAbsoluteError(0)).toBe('0');
  });
});

describe('formatFractionValue', () => {
  // Two places beyond the six the input can carry, so the column shows where
  // the fraction parts company with the value rather than echoing it back.
  it('renders the fraction as a fixed-width decimal', () => {
    expect(formatFractionValue({ denominator: 3, numerator: 1 })).toBe('0.33333333');
    expect(formatFractionValue({ denominator: 355, numerator: 113 })).toBe('0.31830986');
  });

  it('pads a short decimal so the column stays aligned', () => {
    expect(formatFractionValue({ denominator: 2, numerator: 1 })).toBe('0.50000000');
  });
});

describe('formatErrorPercent', () => {
  it('scales a ratio to a percentage', () => {
    expect(formatErrorPercent(1.22222)).toBe('122%');
    expect(formatErrorPercent(0.0471975)).toBe('4.72%');
  });

  it('renders an exact match as zero percent', () => {
    expect(formatErrorPercent(0)).toBe('0%');
  });

  it('keeps a tiny ratio legible as a percentage', () => {
    expect(formatErrorPercent(0.000402694)).toBe('0.0403%');
    expect(formatErrorPercent(0.00000044246)).toBe('4.42e-5%');
  });
});
