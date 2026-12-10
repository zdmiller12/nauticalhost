// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest';
import {
  BANDS,
  VALUE_DEFAULT,
  VALUE_MAX,
  VALUE_MIN,
  VALUE_SLIDER_STEP,
  VALUE_STEP,
} from '../src/lib/find-fraction';
import { initFindYourFraction } from '../src/scripts/widget-find-your-fraction';

const EM_DASH = '—';

/** Mirrors the parts of src/pages/widgets.astro this script binds to. */
function renderMarkup(): void {
  const rows = BANDS.map(
    (band) => `
      <tr data-fraction-row>
        <th scope="row">${band.min}&ndash;${band.max}</th>
        <td>
          <span data-fraction-reading class="sr-only"></span>
          <span aria-hidden="true">
            <span data-fraction-numerator>${EM_DASH}</span>
            <span>/</span>
            <span data-fraction-denominator>${EM_DASH}</span>
          </span>
        </td>
        <td data-fraction-value>${EM_DASH}</td>
        <td data-fraction-absolute>${EM_DASH}</td>
        <td data-fraction-relative>${EM_DASH}</td>
      </tr>`,
  ).join('');

  document.body.innerHTML = `
    <section data-widget-panel="find-your-fraction">
      <div data-numeric data-numeric-range-step="${VALUE_SLIDER_STEP}">
        <input id="fraction-value" type="number" data-numeric-input
               min="${VALUE_MIN}" max="${VALUE_MAX}" step="${VALUE_STEP}"
               value="${VALUE_DEFAULT}" />
        <span data-numeric-low></span>
        <input type="range" data-numeric-range />
        <span data-numeric-high></span>
      </div>
      <table><tbody>${rows}</tbody></table>
      <p id="fraction-message"></p>
    </section>
  `;
}

const valueInput = (): HTMLInputElement =>
  document.getElementById('fraction-value') as HTMLInputElement;

const range = (): HTMLInputElement =>
  document.querySelector<HTMLInputElement>('[data-numeric-range]')!;

const message = (): string => document.getElementById('fraction-message')!.textContent!;

/** Read one cell out of every row, top band first. */
const column = (selector: string): (string | null)[] =>
  Array.from(document.querySelectorAll('[data-fraction-row]')).map(
    (row) => row.querySelector(selector)!.textContent,
  );

/** Type a value the way a visitor would, and let the widget react. */
function type(value: string): void {
  valueInput().value = value;
  valueInput().dispatchEvent(new Event('input', { bubbles: true }));
}

describe('initFindYourFraction', () => {
  beforeEach(() => {
    renderMarkup();
    initFindYourFraction();
  });

  it('fills one row per band, in band order', () => {
    expect(column('[data-fraction-numerator]')).toEqual(['1', '7', '113']);
    expect(column('[data-fraction-denominator]')).toEqual(['3', '22', '355']);
  });

  // The stacked fraction is two numbers either side of a rule, which assistive
  // tech would otherwise announce as "113 355".
  it('gives each stacked fraction something to read aloud', () => {
    expect(column('[data-fraction-reading]')).toEqual([
      '1 over 3',
      '7 over 22',
      '113 over 355',
    ]);
  });

  it('shows each fraction its own value', () => {
    expect(column('[data-fraction-value]')).toEqual([
      '0.33333333',
      '0.31818182',
      '0.31830986',
    ]);
  });

  it('shows the absolute and relative error of each fraction', () => {
    // The absolute error column is exponential on every row, so each is read
    // against the rows above it by exponent alone. The relative error column
    // is a percentage instead, which is the more familiar unit for "how far
    // off is this approximation".
    expect(column('[data-fraction-absolute]')).toEqual(['1.50e-2', '1.28e-4', '1.41e-7']);
    expect(column('[data-fraction-relative]')).toEqual(['4.72%', '0.0403%', '0.0000442%']);
  });

  // 3/4 is exact, so the wider bands answer with the smallest multiple of 4
  // they contain rather than repeating the denominator.
  it('recomputes when a new value is typed', () => {
    type('0.75');

    expect(column('[data-fraction-numerator]')).toEqual(['3', '9', '78']);
    expect(column('[data-fraction-denominator]')).toEqual(['4', '12', '104']);
  });

  it('takes the coarse slider step from the wrapper, not the input', () => {
    // Six decimal places are worth typing but impossible to drag to. The
    // slider's 999 positions then land on exact thousandths, because its own
    // bounds are thousandths too.
    expect(valueInput().step).toBe('0.000001');
    expect(range().step).toBe('0.001');
    expect([range().min, range().max]).toEqual(['0.001', '0.999']);
  });

  it('recomputes while the slider is dragged', () => {
    range().value = '0.5';
    range().dispatchEvent(new Event('input'));

    expect(valueInput().value).toBe('0.5');
    expect(column('[data-fraction-denominator]')).toEqual(['2', '12', '102']);
  });

  it('names the fraction when one lands exactly on the value', () => {
    type('0.5');
    expect(message()).toBe('1/2 is exactly 0.5.');
  });

  it('names the closest fraction when none lands exactly', () => {
    expect(message()).toBe('Closest is 113/355, within 1.41e-7 of 0.31831.');
  });

  it('clears every row and says why when the value is out of range', () => {
    type('1');

    expect(column('[data-fraction-numerator]')).toEqual([EM_DASH, EM_DASH, EM_DASH]);
    expect(column('[data-fraction-value]')).toEqual([EM_DASH, EM_DASH, EM_DASH]);
    expect(column('[data-fraction-absolute]')).toEqual([EM_DASH, EM_DASH, EM_DASH]);
    expect(column('[data-fraction-relative]')).toEqual([EM_DASH, EM_DASH, EM_DASH]);
    // Nothing left to read aloud, rather than a stale reading of a blank row.
    expect(column('[data-fraction-reading]')).toEqual(['', '', '']);
    expect(message()).toBe('Enter a value greater than 0 and less than 1.');
  });

  it('clears when the field is emptied', () => {
    type('');
    expect(message()).toBe('Enter a value greater than 0 and less than 1.');
  });
});

describe('initFindYourFraction on a page without the widget', () => {
  it('returns without touching the page', () => {
    document.body.innerHTML = '<p>Nothing here</p>';
    expect(() => initFindYourFraction()).not.toThrow();
  });
});
