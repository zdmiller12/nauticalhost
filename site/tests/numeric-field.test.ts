// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { createNumericField, linkNumericField, linkNumericFields } from '../src/lib/numeric-field';

/** A hand-written wrapper, standing in for what NumericField.astro emits. */
function wrapper(inner: string): HTMLElement {
  const host = document.createElement('div');
  host.dataset.numeric = '';
  // Static markup written here in the test, never anything from outside it.
  host.innerHTML = inner;
  return host;
}

const NUMBER = '<input type="number" data-numeric-input min="0" max="10" step="2" value="4" />';
const RANGE = '<input type="range" data-numeric-range />';

const spec = { label: 'Width', max: 256, min: 1, step: 1, value: 24 };

describe('createNumericField', () => {
  it('builds a labelled number input paired with a slider', () => {
    const { element, input } = createNumericField(spec);

    expect(element.dataset.numeric).toBe('');
    expect(input.type).toBe('number');
    expect(input.getAttribute('aria-label')).toBe('Width');
    expect([input.min, input.max, input.step, input.value]).toEqual(['1', '256', '1', '24']);
  });

  it('gives the slider the thresholds of the number input rather than its own', () => {
    const { element } = createNumericField(spec);
    const range = element.querySelector<HTMLInputElement>('[data-numeric-range]')!;

    expect([range.min, range.max, range.step, range.value]).toEqual(['1', '256', '1', '24']);
  });

  it('prints the range at the two ends of the track', () => {
    const { element } = createNumericField(spec);

    expect(element.querySelector('[data-numeric-low]')!.textContent).toBe('1');
    expect(element.querySelector('[data-numeric-high]')!.textContent).toBe('256');
  });

  it('gives the slider a coarser step of its own when the spec asks for one', () => {
    const { element, input } = createNumericField({ ...spec, rangeStep: 8 });
    const range = element.querySelector<HTMLInputElement>('[data-numeric-range]')!;

    // The typed value keeps its fine step; only the thumb is coarsened.
    expect(input.step).toBe('1');
    expect(range.step).toBe('8');
  });

  it('keeps the slider out of the accessibility tree and the tab order', () => {
    const { element } = createNumericField(spec);
    const range = element.querySelector<HTMLInputElement>('[data-numeric-range]')!;

    // The number input is the one control; the slider is a second way to reach
    // the same value, so exposing it would announce the control twice.
    expect(range.getAttribute('aria-hidden')).toBe('true');
    expect(range.tabIndex).toBe(-1);
  });
});

describe('a linked pair', () => {
  it('reports a drag as a change on the number input', () => {
    const { element, input } = createNumericField(spec);
    const range = element.querySelector<HTMLInputElement>('[data-numeric-range]')!;
    const seen: string[] = [];
    input.addEventListener('change', () => seen.push(input.value));

    range.value = '60';
    range.dispatchEvent(new Event('input'));

    // Every move, not only the release: the preview has to track the thumb.
    expect(input.value).toBe('60');
    expect(seen).toEqual(['60']);
  });

  it('moves the slider when the value is typed', () => {
    const { element, input } = createNumericField(spec);
    const range = element.querySelector<HTMLInputElement>('[data-numeric-range]')!;

    input.value = '100';
    input.dispatchEvent(new Event('input'));
    expect(range.value).toBe('100');
  });

  it('moves the slider when the value is changed from elsewhere', () => {
    const { element, input } = createNumericField(spec);
    const range = element.querySelector<HTMLInputElement>('[data-numeric-range]')!;

    input.value = '7';
    input.dispatchEvent(new Event('change'));
    expect(range.value).toBe('7');
  });
});

describe('linkNumericField', () => {
  it('takes the slider and the end labels from the number input', () => {
    const host = wrapper(
      `${NUMBER}<span data-numeric-low></span>${RANGE}<span data-numeric-high></span>`,
    );
    linkNumericField(host);
    const range = host.querySelector<HTMLInputElement>('[data-numeric-range]')!;

    expect([range.min, range.max, range.step, range.value]).toEqual(['0', '10', '2', '4']);
    expect(host.querySelector('[data-numeric-low]')!.textContent).toBe('0');
    expect(host.querySelector('[data-numeric-high]')!.textContent).toBe('10');
  });

  // A slider is dragged with a thumb a few hundred pixels wide, so it cannot
  // usefully resolve the step a typed value can. Where the two differ, the
  // wrapper says so and the number input stays authoritative.
  it('prefers the slider step the wrapper declares over the number input', () => {
    const host = wrapper(
      `${NUMBER}<span data-numeric-low></span>${RANGE}<span data-numeric-high></span>`,
    );
    host.dataset.numericRangeStep = '0.5';

    linkNumericField(host);
    const range = host.querySelector<HTMLInputElement>('[data-numeric-range]')!;

    expect(range.step).toBe('0.5');
    expect(host.querySelector<HTMLInputElement>('[data-numeric-input]')!.step).toBe('2');
    // Everything else still comes from the number input.
    expect([range.min, range.max, range.value]).toEqual(['0', '10', '4']);
  });

  it('wires a pair that carries no end labels', () => {
    const host = wrapper(`${NUMBER}${RANGE}`);
    linkNumericField(host);
    const range = host.querySelector<HTMLInputElement>('[data-numeric-range]')!;

    range.value = '8';
    range.dispatchEvent(new Event('input'));
    expect(host.querySelector<HTMLInputElement>('[data-numeric-input]')!.value).toBe('8');
  });

  // One field can be reached by more than one sweep: a widget wiring its own
  // panel, and another widget's page-wide pass finding the same wrapper. The
  // second must not double the handlers on it.
  it('wires a pair only once, however many sweeps reach it', () => {
    const host = wrapper(`${NUMBER}${RANGE}`);
    linkNumericField(host);
    linkNumericField(host);

    const input = host.querySelector<HTMLInputElement>('[data-numeric-input]')!;
    const range = host.querySelector<HTMLInputElement>('[data-numeric-range]')!;
    let changes = 0;
    input.addEventListener('change', () => {
      changes += 1;
    });

    range.value = '8';
    range.dispatchEvent(new Event('input'));

    expect(changes).toBe(1);
  });

  it('leaves a wrapper with no number input alone', () => {
    const host = wrapper(RANGE);
    expect(() => linkNumericField(host)).not.toThrow();
    // Untouched: with nothing to mirror, half-wiring it would be worse.
    expect(host.querySelector<HTMLInputElement>('[data-numeric-range]')!.max).toBe('');
  });

  it('leaves a wrapper with no slider alone', () => {
    const host = wrapper(NUMBER);
    expect(() => linkNumericField(host)).not.toThrow();
  });
});

describe('linkNumericFields', () => {
  it('wires every field under the root', () => {
    const root = document.createElement('div');
    for (const _ of [0, 1]) {
      root.appendChild(wrapper(`${NUMBER}${RANGE}<span data-numeric-high></span>`));
    }

    linkNumericFields(root);

    const highs = Array.from(root.querySelectorAll('[data-numeric-high]'));
    expect(highs.map((span) => span.textContent)).toEqual(['10', '10']);
  });
});
