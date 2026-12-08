import {
  findFractions,
  formatAbsoluteError,
  formatErrorPercent,
  formatFractionValue,
} from '../lib/find-fraction';
import { linkNumericFields } from '../lib/numeric-field';

/** Every cell a row fills from an approximation, cleared together. */
const RESULT_CELLS = [
  '[data-fraction-absolute]',
  '[data-fraction-denominator]',
  '[data-fraction-numerator]',
  '[data-fraction-relative]',
  '[data-fraction-value]',
];

/**
 * Wire up the Find Your Fraction widget.
 *
 * One row per band, in the order `BANDS` declares them, so a row needs no id
 * of its own: its position *is* which band it answers for, and the markup is
 * generated from the same array.
 *
 * Element lookups happen inside the function rather than at module scope so a
 * test can re-render the markup and re-initialise. Returns silently when the
 * markup is absent, which is every page but /widgets.
 */
export function initFindYourFraction(): void {
  const panel = document.querySelector<HTMLElement>('[data-widget-panel="find-your-fraction"]');
  const valueInput = document.getElementById('fraction-value') as HTMLInputElement | null;
  const messageEl = document.getElementById('fraction-message');

  if (!panel || !valueInput || !messageEl) return;

  const EM_DASH = '—';

  const rows = Array.from(panel.querySelectorAll<HTMLElement>('[data-fraction-row]'));

  const cell = (row: HTMLElement, selector: string): HTMLElement =>
    row.querySelector<HTMLElement>(selector)!;

  const clearResults = (): void => {
    for (const row of rows) {
      for (const selector of RESULT_CELLS) cell(row, selector).textContent = EM_DASH;
      // Emptied rather than dashed: an em dash read aloud between two blank
      // rows says nothing, and there is no fraction left to announce.
      cell(row, '[data-fraction-reading]').textContent = '';
    }
  };

  const recalculate = (): void => {
    // `valueAsNumber` is NaN for an empty field, which is not a proper value
    // and so takes the same path as 0 or 1.
    const found = findFractions(valueInput.valueAsNumber);
    if (found === null) {
      clearResults();
      messageEl.textContent = 'Enter a value greater than 0 and less than 1.';
      return;
    }

    rows.forEach((row, i) => {
      const approximation = found[i];
      const { absoluteError, denominator, numerator, relativeError } = approximation;
      cell(row, '[data-fraction-absolute]').textContent = formatAbsoluteError(absoluteError);
      cell(row, '[data-fraction-denominator]').textContent = String(denominator);
      cell(row, '[data-fraction-numerator]').textContent = String(numerator);
      // A stacked fraction is two numbers either side of a rule, which
      // assistive tech would read as "7 22" without this.
      cell(row, '[data-fraction-reading]').textContent = `${numerator} over ${denominator}`;
      cell(row, '[data-fraction-relative]').textContent = formatErrorPercent(relativeError);
      cell(row, '[data-fraction-value]').textContent = formatFractionValue(approximation);
    });

    // The last band is always among the closest, so it needs no search: every
    // denominator in a lower band has a multiple inside a higher one, which
    // names the same value to the same precision. So the error can only narrow
    // as the bands widen.
    const closest = found[found.length - 1];
    // An exact hit is worth saying out loud, and it is the smallest exact
    // denominator that is interesting rather than the widest band's multiple
    // of it.
    const exact = found.find((approximation) => approximation.absoluteError === 0);
    messageEl.textContent =
      exact === undefined
        ? `Closest is ${closest.numerator}/${closest.denominator}, within ` +
          `${formatAbsoluteError(closest.absoluteError)} of ${valueInput.value}.`
        : `${exact.numerator}/${exact.denominator} is exactly ${valueInput.value}.`;
  };

  for (const event of ['change', 'input']) valueInput.addEventListener(event, recalculate);

  // Scoped to this panel: the widget owns its own slider rather than relying on
  // another widget's page-wide pass to wire it.
  linkNumericFields(panel);
  recalculate();
}
