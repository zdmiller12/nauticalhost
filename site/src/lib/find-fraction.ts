/**
 * Find Your Fraction widget: the closest proper fraction to a value in (0, 1),
 * once per band of denominator sizes.
 *
 * For a fixed denominator `d` the closest numerator is just `round(value * d)`,
 * so the best fraction in a band is found by walking the band's denominators
 * and keeping the winner. That is 999 divisions across all three bands —
 * cheaper than it would take to set up the continued-fraction machinery, and
 * exactly correct by construction rather than by proof.
 *
 * Numerators are clamped to `0 < n < d`, so every answer is a genuine proper
 * fraction. Without the clamp a value near either end would answer with 0/1 or
 * 1/1, which is a whole number wearing a fraction's clothes and carries a
 * relative error of 100%.
 */

export interface Band {
  max: number;
  min: number;
}

export interface Approximation {
  /** Distance from the input value to this fraction. */
  absoluteError: number;
  denominator: number;
  numerator: number;
  /** `absoluteError` as a share of the input value. */
  relativeError: number;
}

/**
 * One band per order of magnitude, each topping out at the round number and
 * picking up where the last left off. 1000 is the largest denominator this
 * widget searches.
 */
export const BANDS: Band[] = [
  { max: 10, min: 1 },
  { max: 100, min: 11 },
  { max: 1000, min: 101 },
];

/*
  What the input offers, as opposed to what it accepts. `isProperValue` is the
  real gate — anything strictly between 0 and 1 is computed, however it arrives
  — while these four shape the control.

  Bounds are thousandths rather than a hair off 0 and 1, so the slider's 999
  positions land on exact thousandths instead of on 0.318001 and its like. Six
  decimal places are worth typing and impossible to drag to, which is the whole
  reason the slider carries a coarser step of its own.
*/
export const VALUE_DEFAULT = 0.31831;
export const VALUE_MAX = 0.999;
export const VALUE_MIN = 0.001;
export const VALUE_SLIDER_STEP = 0.001;
export const VALUE_STEP = 0.000001;

/** The widget's domain. Excludes both endpoints, and so excludes NaN too. */
export function isProperValue(value: number): boolean {
  return value > 0 && value < 1;
}

/**
 * The closest proper fraction to `value` whose denominator lies in `band`, or
 * null if there is none. Ties keep the denominator found first, which is the
 * smallest: 1/2 rather than 2/4, and 5/10 rather than 6/12.
 */
export function bestFraction(value: number, band: Band): Approximation | null {
  if (!isProperValue(value)) return null;

  let best: Approximation | null = null;
  // A denominator of 1 has no proper numerator, so the first band starts at 2.
  for (let denominator = Math.max(2, band.min); denominator <= band.max; denominator += 1) {
    const numerator = Math.min(denominator - 1, Math.max(1, Math.round(value * denominator)));
    const absoluteError = Math.abs(value - numerator / denominator);
    if (best !== null && absoluteError >= best.absoluteError) continue;
    best = {
      absoluteError,
      denominator,
      numerator,
      relativeError: absoluteError / value,
    };
  }
  return best;
}

/**
 * One approximation per band, index-aligned with `BANDS`, or null if the value
 * is not strictly between 0 and 1. Every band in `BANDS` spans at least one
 * usable denominator, so a value in range always yields a full set.
 */
export function findFractions(value: number): Approximation[] | null {
  if (!isProperValue(value)) return null;
  return BANDS.map((band) => bestFraction(value, band)!);
}

const SIGNIFICANT_DIGITS = 3;
/** Below this, the decimal form is mostly leading zeros and stops being read. */
const EXPONENTIAL_BELOW = 1e-4;

/**
 * Render an absolute error, always in exponential form.
 *
 * These are read down the column rather than one at a time — the point of
 * three rows is that each is nearer than the last — and a column that
 * switched notation part way down reads as two columns. Holding one notation
 * puts the comparison in the exponent, where it can be seen at a glance.
 *
 * An exact hit is the one exception: it has no magnitude to state, and
 * `0.00e+0` is noise where a bare zero is unmistakable.
 */
export function formatAbsoluteError(value: number): string {
  if (value === 0) return '0';
  return value.toExponential(SIGNIFICANT_DIGITS - 1);
}

/** Render a non-negative magnitude for a table cell: short, never all zeros. */
export function formatMagnitude(value: number): string {
  if (value === 0) return '0';
  return value < EXPONENTIAL_BELOW
    ? value.toExponential(SIGNIFICANT_DIGITS - 1)
    : value.toPrecision(SIGNIFICANT_DIGITS);
}

/** Two places beyond the six an input can carry, so a near miss still shows. */
const VALUE_DECIMALS = 8;

/** Render a fraction's own value, padded so a column of them lines up. */
export function formatFractionValue(
  fraction: Pick<Approximation, 'denominator' | 'numerator'>,
): string {
  return (fraction.numerator / fraction.denominator).toFixed(VALUE_DECIMALS);
}

/** Render a ratio as a percentage, to the same precision. */
export function formatErrorPercent(ratio: number): string {
  return `${formatMagnitude(ratio * 100)}%`;
}
