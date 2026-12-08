/**
 * A number the user can either type or drag.
 *
 * Every numeric control in a widget is a pair: an editable `<input
 * type="number">` holding the authoritative value, and an `<input
 * type="range">` beneath it flanked by its own end points, so the allowable
 * range is visible without trial and error.
 *
 * The pair is built two ways — `NumericField.astro` writes the ones the page
 * knows about, `createNumericField` builds the ones whose spec only exists at
 * run time (the transformation catalog's parameters). Both emit the same
 * structure and both are wired by `linkNumericField`, so the behaviour has one
 * implementation however the markup arrived.
 *
 * The slider takes its thresholds *from* the number input rather than
 * declaring its own. A range is then stated exactly once, in one element, and
 * the two halves of the control cannot drift apart.
 *
 * Step is the one threshold the two halves may legitimately disagree on: a
 * thumb dragged across a few hundred pixels cannot resolve what a typed value
 * can, so a field whose value is worth six decimal places still wants a slider
 * that moves in thousandths. A wrapper states that in
 * `data-numeric-range-step`, which both builders always emit — equal to the
 * number input's step unless a caller asked for something coarser.
 *
 * The number input is the accessible control; the slider is `aria-hidden` and
 * out of the tab order, so assistive technology sees one control rather than
 * two of the same thing. Arrow keys step the number input, so nothing is lost.
 */

export interface NumericFieldSpec {
  label: string;
  max: number;
  min: number;
  /** How coarsely the slider moves. Defaults to `step`. */
  rangeStep?: number;
  step: number;
  value: number;
}

export interface NumericField {
  element: HTMLElement;
  /** The authoritative value. Read it, and listen to it, not the slider. */
  input: HTMLInputElement;
}

const INPUT_CLASS = 'w-24 rounded border border-line bg-paper px-2 py-1 text-ink';
const LIMIT_CLASS = 'shrink-0 text-xs tabular-nums text-ink-muted';
/** Marks a wrapper whose two halves are already paired up. */
const WIRED = 'data-numeric-wired';

/**
 * Pair up the slider and the number input inside one `[data-numeric]` wrapper.
 *
 * Safe to call on the same wrapper repeatedly, which is what lets each widget
 * wire its own panel without having to know whether some other widget's
 * page-wide sweep got there first. Wiring a field twice would otherwise double
 * every handler on it, and a slider handler that is not a pure render would
 * then fire twice per drag.
 */
export function linkNumericField(wrapper: Element): void {
  const input = wrapper.querySelector<HTMLInputElement>('[data-numeric-input]');
  const range = wrapper.querySelector<HTMLInputElement>('[data-numeric-range]');
  // A wrapper missing either half is markup that is not a numeric field, and
  // is left alone rather than half-wired. Checked before the mark, so markup
  // completed later can still be wired.
  if (input === null || range === null) return;
  if (wrapper.hasAttribute(WIRED)) return;
  wrapper.setAttribute(WIRED, '');

  range.max = input.max;
  range.min = input.min;
  range.step = wrapper.getAttribute('data-numeric-range-step') ?? input.step;
  range.value = input.value;

  const high = wrapper.querySelector('[data-numeric-high]');
  const low = wrapper.querySelector('[data-numeric-low]');
  if (high !== null) high.textContent = input.max;
  if (low !== null) low.textContent = input.min;

  range.addEventListener('input', () => {
    input.value = range.value;
    // A drag reports `change` on every move rather than only on release: the
    // preview is the whole point of these controls, so it tracks the thumb.
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  for (const event of ['change', 'input']) {
    input.addEventListener(event, () => {
      range.value = input.value;
    });
  }
}

/** Wire every numeric field under `root`. */
export function linkNumericFields(root: ParentNode): void {
  for (const wrapper of root.querySelectorAll('[data-numeric]')) linkNumericField(wrapper);
}

/** Build one numeric field. The DOM mirrors `NumericField.astro` exactly. */
export function createNumericField(spec: NumericFieldSpec): NumericField {
  const element = document.createElement('div');
  element.className = 'grid gap-1 text-sm';
  element.dataset.numeric = '';
  element.dataset.numericRangeStep = String(spec.rangeStep ?? spec.step);

  const head = document.createElement('div');
  head.className = 'flex items-baseline justify-between gap-3';
  const caption = document.createElement('span');
  caption.textContent = spec.label;
  head.appendChild(caption);

  const input = document.createElement('input');
  input.className = INPUT_CLASS;
  input.dataset.numericInput = '';
  input.max = String(spec.max);
  input.min = String(spec.min);
  input.setAttribute('aria-label', spec.label);
  input.step = String(spec.step);
  input.type = 'number';
  input.value = String(spec.value);
  head.appendChild(input);
  element.appendChild(head);

  const track = document.createElement('div');
  track.className = 'flex items-center gap-2';

  const low = document.createElement('span');
  low.className = LIMIT_CLASS;
  low.dataset.numericLow = '';
  track.appendChild(low);

  const range = document.createElement('input');
  range.className = 'min-w-0 flex-1';
  range.dataset.numericRange = '';
  range.setAttribute('aria-hidden', 'true');
  range.tabIndex = -1;
  range.type = 'range';
  track.appendChild(range);

  const high = document.createElement('span');
  high.className = LIMIT_CLASS;
  high.dataset.numericHigh = '';
  track.appendChild(high);

  element.appendChild(track);
  linkNumericField(element);
  return { element, input };
}
