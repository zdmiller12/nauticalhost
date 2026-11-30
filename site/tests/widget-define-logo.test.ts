// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { PNG_SIGNATURE, pngChunk } from '../src/lib/logo/binary';
import { CATALOG } from '../src/lib/logo/catalog';
import { REQUIRED_IDS, initDefineLogo } from '../src/scripts/widget-define-logo';

/** A structurally valid PNG, so the real metadata splicing path runs. */
function fakePng(): Uint8Array {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, 16, false);
  view.setUint32(4, 16, false);
  header[8] = 8;
  header[9] = 6;
  const parts = [
    PNG_SIGNATURE,
    pngChunk('IHDR', header),
    pngChunk('IDAT', new Uint8Array([1, 2, 3])),
    pngChunk('IEND', new Uint8Array(0)),
  ];
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const png = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    png.set(part, offset);
    offset += part.length;
  }
  return png;
}

/**
 * One numeric field, matching what `NumericField.astro` emits closely enough
 * that `linkNumericField` has both halves to pair up.
 */
function numeric(tag: string, min: number, max: number, step: number, value: number): string {
  return `
    <div data-numeric>
      <input type="number" ${tag} data-numeric-input
        min="${min}" max="${max}" step="${step}" value="${value}" />
      <span data-numeric-low></span>
      <input type="range" data-numeric-range />
      <span data-numeric-high></span>
    </div>`;
}

/** Mirrors the parts of src/pages/widgets.astro this script binds to. */
function renderMarkup(): void {
  const operations = CATALOG.map(
    (spec) => `<button type="button" data-logo-op="${spec.id}">${spec.name}</button>`,
  ).join('');

  const numbering = [1, 3, 4, 5, 6, 7, 8]
    .map((n) => `<div data-logo-numbering="${n}" hidden><svg></svg></div>`)
    .join('');

  document.body.innerHTML = `
    <section data-widget-panel="define-logo">
      <ol id="logo-steps">
        ${[1, 2, 3, 4].map((n) => `<li><button type="button" data-logo-tab="${n}">${n}</button></li>`).join('')}
      </ol>

      <section data-logo-step="1">
        <select id="logo-sides">
          ${[1, 3, 4, 5, 6, 7, 8].map((n) => `<option value="${n}"${n === 6 ? ' selected' : ''}>${n}</option>`).join('')}
        </select>
      </section>

      <section data-logo-step="2" hidden>
        ${numbering}
        <input id="logo-canvas-color" type="color" value="#ffffff" />
        ${numeric('id="logo-canvas-opacity"', 0, 1, 0.05, 1)}
        <input id="logo-interior-color" type="color" value="#1e293b" />
        ${numeric('id="logo-interior-opacity"', 0, 1, 0.05, 1)}
        <input id="logo-match-interior" type="checkbox" />
        <input id="logo-uniform-sides" type="checkbox" checked />
        <div id="logo-side-rows"></div>
        <div data-logo-vertices>
          <input id="logo-uniform-joins" type="checkbox" checked />
          <div id="logo-vertex-rows"></div>
        </div>
      </section>

      <section data-logo-step="3" hidden>
        <span id="logo-step-count">0</span>
        <div id="logo-catalog">${operations}</div>
        <form id="logo-param-form" hidden></form>
        <ol id="logo-pipeline"></ol>
        <input id="logo-dissolve-band" type="checkbox" />
      </section>

      <section data-logo-step="4" hidden>
        <span data-logo-count="author"></span>
        <input id="logo-author" type="text" maxlength="41" />
        <span data-logo-count="description"></span>
        <input id="logo-description" type="text" maxlength="149" />
        <span data-logo-count="slug"></span>
        <input id="logo-slug" type="text" maxlength="31" value="my-logo" />
        <ul id="logo-manifest"></ul>
        <button id="logo-download" type="button">Download ZIP</button>
      </section>

      <button type="button" data-logo-nav="back">Back</button>
      <button type="button" data-logo-nav="next">Continue</button>
      <p id="logo-message"></p>

      <canvas id="logo-preview" width="1024" height="1024"></canvas>
      ${numeric('id="logo-curve-resolution"', 0.05, 4, 0.05, 0.25)}
    </section>

    <template id="logo-side-row-template">
      <div data-logo-side>
        <span data-logo-side-label></span>
        <input type="color" data-logo-side-color value="#0f172a" />
        ${numeric('data-logo-side-opacity', 0, 1, 0.05, 1)}
        ${numeric('data-logo-side-width', 1, 256, 1, 24)}
      </div>
    </template>

    <template id="logo-vertex-row-template">
      <div data-logo-vertex>
        <span data-logo-vertex-label></span>
        <select data-logo-vertex-join>
          <option value="bevel">bevel</option>
          <option value="miter" selected>miter</option>
          <option value="round">round</option>
        </select>
      </div>
    </template>
  `;
}

const drawCalls: string[] = [];
const clicked: { download: string; href: string }[] = [];
let contextAvailable = true;
let blobAvailable = true;

/** A no-op 2D context that records nothing but the fact it was used. */
const fakeContext = (): unknown => ({
  beginPath: () => drawCalls.push('beginPath'),
  clearRect: () => drawCalls.push('clearRect'),
  closePath: () => undefined,
  fill: () => drawCalls.push('fill'),
  fillStyle: '',
  globalAlpha: 1,
  lineTo: () => undefined,
  moveTo: () => undefined,
  rect: () => undefined,
  restore: () => undefined,
  save: () => undefined,
});

beforeEach(() => {
  drawCalls.length = 0;
  clicked.length = 0;
  contextAvailable = true;
  blobAvailable = true;

  // happy-dom has no canvas implementation and no object URLs, so the pieces
  // the export genuinely needs from the browser are stubbed here.
  vi.spyOn(window.HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => (contextAvailable ? (fakeContext() as CanvasRenderingContext2D) : null),
  );
  window.HTMLCanvasElement.prototype.toBlob = function toBlob(
    callback: (blob: Blob | null) => void,
  ): void {
    callback(blobAvailable ? new Blob([fakePng() as unknown as BlobPart]) : null);
  } as HTMLCanvasElement['toBlob'];
  URL.createObjectURL = vi.fn(() => 'blob:zip');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(window.HTMLAnchorElement.prototype, 'click').mockImplementation(function click(
    this: HTMLAnchorElement,
  ) {
    clicked.push({ download: this.download, href: this.href });
  });

  renderMarkup();
  initDefineLogo();
});

afterEach(() => {
  vi.restoreAllMocks();
});

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const input = (id: string): HTMLInputElement => el<HTMLInputElement>(id);
const sideRows = (): HTMLElement[] => Array.from(document.querySelectorAll('[data-logo-side]'));
const vertexRows = (): HTMLElement[] => Array.from(document.querySelectorAll('[data-logo-vertex]'));
const pipelineRows = (): HTMLElement[] =>
  Array.from(document.querySelectorAll('[data-logo-step-row]'));
const message = (): string => el('logo-message').textContent ?? '';

const change = (element: HTMLElement): void => {
  element.dispatchEvent(new Event('change', { bubbles: true }));
};
const type = (element: HTMLInputElement, value: string): void => {
  element.value = value;
  element.dispatchEvent(new Event('input', { bubbles: true }));
};
const press = (selector: string): void => {
  (document.querySelector(selector) as HTMLElement).dispatchEvent(
    new Event('click', { bubbles: true }),
  );
};
const addStep = (op: string, params: Record<string, string> = {}): void => {
  press(`[data-logo-op="${op}"]`);
  for (const [name, value] of Object.entries(params)) {
    const field = document.querySelector<HTMLInputElement>(`[data-logo-param="${name}"]`)!;
    field.value = value;
  }
  press('[data-logo-add-step]');
};

describe('the markup contract', () => {
  it('provides every element the script requires', () => {
    // Keeps this fixture from drifting away from widgets.astro unnoticed.
    for (const id of REQUIRED_IDS) {
      expect(document.getElementById(id), id).not.toBeNull();
    }
  });

  it('stays inert when the widget is not on the page', () => {
    document.body.innerHTML = '<div>not the widgets page</div>';
    expect(() => initDefineLogo()).not.toThrow();
  });

  it('stays inert when one required element is missing', () => {
    el('logo-preview').remove();
    expect(() => initDefineLogo()).not.toThrow();
  });

  it('stays inert without the joins section it addresses by attribute', () => {
    document.querySelector('[data-logo-vertices]')!.remove();
    expect(() => initDefineLogo()).not.toThrow();
  });
});

describe('shape step', () => {
  it('renders one side row per side and one join per vertex', () => {
    expect(sideRows()).toHaveLength(6);
    expect(vertexRows()).toHaveLength(6);
  });

  it('follows a change of side count', () => {
    el<HTMLSelectElement>('logo-sides').value = '3';
    change(el('logo-sides'));
    expect(sideRows()).toHaveLength(3);
    expect(vertexRows()).toHaveLength(3);
  });

  it('gives a circle one edge and no joins', () => {
    el<HTMLSelectElement>('logo-sides').value = '1';
    change(el('logo-sides'));
    expect(sideRows()).toHaveLength(1);
    expect(vertexRows()).toHaveLength(0);
    // The whole joins section goes away, not just its rows.
    expect((document.querySelector('[data-logo-vertices]') as HTMLElement).hidden).toBe(true);
  });

  it('labels the circle edge differently from a polygon side', () => {
    expect(sideRows()[0].querySelector('[data-logo-side-label]')!.textContent).toBe('Side 0');
    el<HTMLSelectElement>('logo-sides').value = '1';
    change(el('logo-sides'));
    expect(sideRows()[0].querySelector('[data-logo-side-label]')!.textContent).toBe('Edge');
  });

  it('keeps existing side styles when the count grows', () => {
    const width = sideRows()[0].querySelector<HTMLInputElement>('[data-logo-side-width]')!;
    width.value = '30';
    change(width);
    el<HTMLSelectElement>('logo-sides').value = '8';
    change(el('logo-sides'));
    for (const row of sideRows()) {
      expect(row.querySelector<HTMLInputElement>('[data-logo-side-width]')!.value).toBe('30');
    }
  });
});

describe('the numbering diagram', () => {
  const shown = (): string[] =>
    Array.from(document.querySelectorAll<HTMLElement>('[data-logo-numbering]'))
      .filter((diagram) => !diagram.hidden)
      .map((diagram) => diagram.dataset.logoNumbering!);

  it('shows the one matching the opening shape', () => {
    expect(shown()).toEqual(['6']);
  });

  it('hangs the toggle on an HTML element rather than the <svg> itself', () => {
    // `hidden` is a property of HTMLElement, not SVGElement. Setting it on an
    // <svg> writes a plain JS property and leaves the diagram hidden forever —
    // which happy-dom does not reproduce, so only this assertion catches it.
    for (const diagram of document.querySelectorAll('[data-logo-numbering]')) {
      expect(diagram).toBeInstanceOf(HTMLElement);
    }
  });

  it('follows the side count', () => {
    el<HTMLSelectElement>('logo-sides').value = '5';
    change(el('logo-sides'));
    expect(shown()).toEqual(['5']);
  });

  it('shows the circle, which numbers nothing', () => {
    el<HTMLSelectElement>('logo-sides').value = '1';
    change(el('logo-sides'));
    expect(shown()).toEqual(['1']);
  });
});

describe('the paired numeric controls', () => {
  const sideField = (tag: string): { input: HTMLInputElement; range: HTMLInputElement } => {
    const wrapper = sideRows()[0]
      .querySelector(`[${tag}]`)!
      .closest('[data-numeric]')!;
    return {
      input: wrapper.querySelector<HTMLInputElement>('[data-numeric-input]')!,
      range: wrapper.querySelector<HTMLInputElement>('[data-numeric-range]')!,
    };
  };

  it('gives a cloned side row a working slider', () => {
    const { input, range } = sideField('data-logo-side-width');
    expect([range.min, range.max, range.value]).toEqual(['1', '256', '24']);

    range.value = '40';
    range.dispatchEvent(new Event('input'));
    expect(input.value).toBe('40');
  });

  it('redraws while a slider is being dragged', () => {
    const { range } = sideField('data-logo-side-width');
    drawCalls.length = 0;

    range.value = '40';
    range.dispatchEvent(new Event('input'));
    expect(drawCalls).toContain('fill');
  });

  it('survives a drag, because propagating an edit does not rebuild the rows', () => {
    const first = sideRows()[0];
    const { range } = sideField('data-logo-side-width');

    // "Same for all" writes the other rows; replacing them instead would tear
    // this very slider out of the document mid-drag.
    range.value = '40';
    range.dispatchEvent(new Event('input'));

    expect(sideRows()[0]).toBe(first);
    expect(range.isConnected).toBe(true);
  });

  it('moves the sliders of the sides an edit propagates to', () => {
    const { range } = sideField('data-logo-side-width');
    range.value = '40';
    range.dispatchEvent(new Event('input'));

    const others = sideRows()
      .slice(1)
      .map(
        (row) =>
          row
            .querySelector('[data-logo-side-width]')!
            .closest('[data-numeric]')!
            .querySelector<HTMLInputElement>('[data-numeric-range]')!.value,
      );
    expect(others).toEqual(['40', '40', '40', '40', '40']);
  });
});

describe('matching the interior', () => {
  const sideColor = (i: number): HTMLInputElement =>
    sideRows()[i].querySelector<HTMLInputElement>('[data-logo-side-color]')!;

  it('paints every side with the interior colour when switched on', () => {
    input('logo-interior-color').value = '#abcdef';
    change(input('logo-interior-color'));

    input('logo-match-interior').checked = true;
    change(input('logo-match-interior'));

    expect(sideRows().map((_, i) => sideColor(i).value)).toEqual(Array(6).fill('#abcdef'));
  });

  it('follows the interior colour while it stays on', () => {
    input('logo-match-interior').checked = true;
    change(input('logo-match-interior'));

    input('logo-interior-color').value = '#102030';
    change(input('logo-interior-color'));
    expect(sideColor(0).value).toBe('#102030');
  });

  it('implies "same for all" and takes it out of play', () => {
    input('logo-uniform-sides').checked = false;
    input('logo-match-interior').checked = true;
    change(input('logo-match-interior'));

    // One colour across every side is what matching means, so the choice is
    // no longer the visitor's to make.
    expect(input('logo-uniform-sides').checked).toBe(true);
    expect(input('logo-uniform-sides').disabled).toBe(true);
  });

  it('disables the per-side swatches, which no longer decide anything', () => {
    input('logo-match-interior').checked = true;
    change(input('logo-match-interior'));
    expect(sideRows().map((_, i) => sideColor(i).disabled)).toEqual(Array(6).fill(true));
  });

  it('hands the swatches and "same for all" back when switched off', () => {
    input('logo-match-interior').checked = true;
    change(input('logo-match-interior'));
    input('logo-match-interior').checked = false;
    change(input('logo-match-interior'));

    expect(input('logo-uniform-sides').disabled).toBe(false);
    expect(sideColor(0).disabled).toBe(false);
  });

  it('keeps per-side opacity out of it', () => {
    const opacity = sideRows()[0].querySelector<HTMLInputElement>('[data-logo-side-opacity]')!;
    opacity.value = '0.4';
    change(opacity);

    input('logo-match-interior').checked = true;
    change(input('logo-match-interior'));

    // A band and an interior sharing a colour at different opacities is an
    // ordinary thing to want.
    expect(opacity.value).toBe('0.4');
  });

  it('paints a side added after it was switched on', () => {
    input('logo-interior-color').value = '#abcdef';
    change(input('logo-interior-color'));
    input('logo-match-interior').checked = true;
    change(input('logo-match-interior'));

    el<HTMLSelectElement>('logo-sides').value = '8';
    change(el('logo-sides'));
    expect(sideRows().map((_, i) => sideColor(i).value)).toEqual(Array(8).fill('#abcdef'));
  });
});

describe('re-checking "same for all"', () => {
  const widthOf = (i: number): HTMLInputElement =>
    sideRows()[i].querySelector<HTMLInputElement>('[data-logo-side-width]')!;
  const joinOf = (i: number): HTMLSelectElement =>
    vertexRows()[i].querySelector<HTMLSelectElement>('[data-logo-vertex-join]')!;

  const scatterSides = (): void => {
    input('logo-uniform-sides').checked = false;
    const width = widthOf(2);
    width.value = '77';
    change(width);
  };

  it('puts drifted side values back to the defaults', () => {
    scatterSides();
    expect(widthOf(2).value).toBe('77');

    input('logo-uniform-sides').checked = true;
    change(input('logo-uniform-sides'));

    // No principled way to elect one row's value as the winner, so none wins.
    expect(sideRows().map((_, i) => widthOf(i).value)).toEqual(Array(6).fill('24'));
  });

  it('leaves values alone when they already agree', () => {
    const width = widthOf(0);
    width.value = '40';
    change(width);

    input('logo-uniform-sides').checked = false;
    change(input('logo-uniform-sides'));
    input('logo-uniform-sides').checked = true;
    change(input('logo-uniform-sides'));

    expect(sideRows().map((_, i) => widthOf(i).value)).toEqual(Array(6).fill('40'));
  });

  it('does nothing when the box is being cleared', () => {
    scatterSides();
    input('logo-uniform-sides').checked = false;
    change(input('logo-uniform-sides'));
    expect(widthOf(2).value).toBe('77');
  });

  it('puts drifted vertex joins back to the default', () => {
    input('logo-uniform-joins').checked = false;
    const join = joinOf(3);
    join.value = 'round';
    change(join);
    expect(joinOf(3).value).toBe('round');

    input('logo-uniform-joins').checked = true;
    change(input('logo-uniform-joins'));
    expect(vertexRows().map((_, i) => joinOf(i).value)).toEqual(Array(6).fill('miter'));
  });

  it('leaves joins alone when they already agree', () => {
    const join = joinOf(0);
    join.value = 'bevel';
    change(join);

    input('logo-uniform-joins').checked = false;
    change(input('logo-uniform-joins'));
    input('logo-uniform-joins').checked = true;
    change(input('logo-uniform-joins'));

    expect(vertexRows().map((_, i) => joinOf(i).value)).toEqual(Array(6).fill('bevel'));
  });

  it('restores the interior colour rather than the default when matching', () => {
    input('logo-interior-color').value = '#abcdef';
    change(input('logo-interior-color'));
    scatterSides();

    input('logo-match-interior').checked = true;
    change(input('logo-match-interior'));
    // Matching re-checks "same for all" without firing its handler, so the
    // widths stay; switching the box itself is what resets them.
    input('logo-uniform-sides').disabled = false;
    input('logo-uniform-sides').checked = false;
    change(input('logo-uniform-sides'));
    input('logo-uniform-sides').checked = true;
    change(input('logo-uniform-sides'));

    const colors = sideRows().map(
      (row) => row.querySelector<HTMLInputElement>('[data-logo-side-color]')!.value,
    );
    expect(colors).toEqual(Array(6).fill('#abcdef'));
  });
});

describe('stepping through', () => {
  const nav = (direction: string): HTMLElement =>
    document.querySelector<HTMLElement>(`[data-logo-nav="${direction}"]`)!;
  const goTo = (step: number): void => press(`[data-logo-tab="${step}"]`);

  it('offers no Back on the first step', () => {
    expect(nav('back').hidden).toBe(true);
    expect(nav('next').hidden).toBe(false);
  });

  it('offers both in the middle', () => {
    goTo(2);
    expect([nav('back').hidden, nav('next').hidden]).toEqual([false, false]);
  });

  it('offers no Continue on the last step', () => {
    goTo(4);
    expect(nav('next').hidden).toBe(true);
    expect(nav('back').hidden).toBe(false);
  });

  it('brings the control back on the way out of an end', () => {
    goTo(4);
    goTo(3);
    expect(nav('next').hidden).toBe(false);
  });
});

describe('the export step', () => {
  const count = (name: string): string =>
    document.querySelector(`[data-logo-count="${name}"]`)!.textContent ?? '';

  it('counts each field against its own limit', () => {
    expect(count('author')).toBe('0/41');
    expect(count('description')).toBe('0/149');
    expect(count('slug')).toBe('7/31');
  });

  it('keeps counting as the visitor types', () => {
    type(input('logo-author'), 'Zack Miller');
    expect(count('author')).toBe('11/41');
  });
});

describe('style step', () => {
  it('applies one side edit to every side while "same for all" is set', () => {
    const color = sideRows()[2].querySelector<HTMLInputElement>('[data-logo-side-color]')!;
    color.value = '#123456';
    change(color);
    for (const row of sideRows()) {
      expect(row.querySelector<HTMLInputElement>('[data-logo-side-color]')!.value).toBe('#123456');
    }
  });

  it('applies a side edit to one side once "same for all" is cleared', () => {
    input('logo-uniform-sides').checked = false;
    const color = sideRows()[2].querySelector<HTMLInputElement>('[data-logo-side-color]')!;
    color.value = '#123456';
    change(color);
    expect(sideRows()[2].querySelector<HTMLInputElement>('[data-logo-side-color]')!.value).toBe(
      '#123456',
    );
    expect(sideRows()[0].querySelector<HTMLInputElement>('[data-logo-side-color]')!.value).toBe(
      '#0f172a',
    );
  });

  it('applies one join edit to every vertex while "same for all" is set', () => {
    const join = vertexRows()[1].querySelector<HTMLSelectElement>('[data-logo-vertex-join]')!;
    join.value = 'round';
    change(join);
    for (const row of vertexRows()) {
      expect(row.querySelector<HTMLSelectElement>('[data-logo-vertex-join]')!.value).toBe('round');
    }
  });

  it('applies a join edit to one vertex once "same for all" is cleared', () => {
    input('logo-uniform-joins').checked = false;
    const join = vertexRows()[1].querySelector<HTMLSelectElement>('[data-logo-vertex-join]')!;
    join.value = 'bevel';
    change(join);
    expect(vertexRows()[1].querySelector<HTMLSelectElement>('[data-logo-vertex-join]')!.value).toBe(
      'bevel',
    );
    expect(vertexRows()[0].querySelector<HTMLSelectElement>('[data-logo-vertex-join]')!.value).toBe(
      'miter',
    );
  });

  it('reports a width that would turn the band inside out', () => {
    const width = sideRows()[0].querySelector<HTMLInputElement>('[data-logo-side-width]')!;
    width.value = '2000';
    change(width);
    expect(message()).toMatch(/too wide/i);
    expect(el<HTMLButtonElement>('logo-download').disabled).toBe(true);
  });

  it('recovers once the width is valid again', () => {
    const width = sideRows()[0].querySelector<HTMLInputElement>('[data-logo-side-width]')!;
    width.value = '2000';
    change(width);
    width.value = '20';
    change(width);
    expect(message()).toBe('');
    expect(el<HTMLButtonElement>('logo-download').disabled).toBe(false);
  });
});

describe('transform step', () => {
  it('builds a control per parameter, carrying the catalog thresholds', () => {
    press('[data-logo-op="rotate"]');
    const degrees = document.querySelector<HTMLInputElement>('[data-logo-param="degrees"]')!;
    expect(degrees.type).toBe('number');
    expect(degrees.min).toBe('-360');
    expect(degrees.max).toBe('360');
    expect(degrees.step).toBe('1');
    expect(degrees.value).toBe('0');
  });

  it('pre-populates an enumeration as a select', () => {
    press('[data-logo-op="buffer"]');
    const join = document.querySelector<HTMLSelectElement>('[data-logo-param="join"]')!;
    expect(join.tagName).toBe('SELECT');
    expect(Array.from(join.options).map((option) => option.value)).toEqual([
      'bevel',
      'miter',
      'round',
    ]);
    expect(join.value).toBe('round');
  });

  it('collapses optional parameters behind a disclosure', () => {
    press('[data-logo-op="rotate"]');
    const details = document.querySelector('[data-logo-optional]')!;
    expect(details.tagName).toBe('DETAILS');
    // degrees is required, the two origins are not.
    expect(details.querySelectorAll('[data-logo-param]')).toHaveLength(2);
  });

  it('shows no disclosure for an operation with only required parameters', () => {
    press('[data-logo-op="translate"]');
    expect(document.querySelector('[data-logo-optional]')).toBeNull();
  });

  it('shows no parameters at all for an operation that takes none', () => {
    press('[data-logo-op="convexHull"]');
    expect(document.querySelectorAll('[data-logo-param]')).toHaveLength(0);
    expect(document.querySelector('[data-logo-add-step]')).not.toBeNull();
  });

  it('adds a step to the pipeline', () => {
    addStep('rotate', { degrees: '30' });
    expect(pipelineRows()).toHaveLength(1);
    expect(pipelineRows()[0].textContent).toContain('Rotate');
    expect(pipelineRows()[0].textContent).toContain('degrees 30');
    expect(el('logo-step-count').textContent).toBe('1');
    expect(el<HTMLFormElement>('logo-param-form').hidden).toBe(true);
  });

  it('labels a parameterless step without a trailing separator', () => {
    addStep('convexHull');
    expect(pipelineRows()[0].textContent).toContain('Convex hull');
    expect(pipelineRows()[0].textContent).not.toContain('—');
  });

  it('clamps a parameter typed outside its range', () => {
    addStep('rotate', { degrees: '9999' });
    expect(pipelineRows()[0].textContent).toContain('degrees 360');
  });

  it('abandons a step on cancel', () => {
    press('[data-logo-op="rotate"]');
    press('[data-logo-cancel-step]');
    expect(pipelineRows()).toHaveLength(0);
    expect(el<HTMLFormElement>('logo-param-form').hidden).toBe(true);
  });

  it('removes a step', () => {
    addStep('rotate', { degrees: '30' });
    addStep('translate', { dx: '10', dy: '0' });
    expect(pipelineRows()).toHaveLength(2);
    press('[data-logo-remove-step="0"]');
    expect(pipelineRows()).toHaveLength(1);
    expect(pipelineRows()[0].textContent).toContain('Translate');
  });

  it('refuses a sixth step', () => {
    for (let i = 0; i < 5; i += 1) addStep('translate', { dx: '1', dy: '0' });
    expect(pipelineRows()).toHaveLength(5);
    press('[data-logo-op="translate"]');
    expect(message()).toMatch(/at most 5/i);
    expect(el<HTMLFormElement>('logo-param-form').hidden).toBe(true);
  });

  it('offers the dissolve toggle only for a translucent band under a shape step', () => {
    const dissolve = input('logo-dissolve-band');
    expect(dissolve.disabled).toBe(true);

    // A shape step alone is not enough while every side is opaque.
    addStep('buffer', { distance: '8' });
    expect(dissolve.disabled).toBe(true);

    const opacity = sideRows()[0].querySelector<HTMLInputElement>('[data-logo-side-opacity]')!;
    opacity.value = '0.5';
    change(opacity);
    expect(dissolve.disabled).toBe(false);
  });

  it('clears the dissolve toggle when it stops applying', () => {
    const opacity = sideRows()[0].querySelector<HTMLInputElement>('[data-logo-side-opacity]')!;
    opacity.value = '0.5';
    change(opacity);
    addStep('buffer', { distance: '8' });
    const dissolve = input('logo-dissolve-band');
    dissolve.checked = true;
    change(dissolve);

    press('[data-logo-remove-step="0"]');
    expect(dissolve.disabled).toBe(true);
    expect(dissolve.checked).toBe(false);
  });

  it('reports a transformation that collapses the shape', () => {
    addStep('buffer', { distance: '-256' });
    expect(message()).toMatch(/collapse/i);
    expect(el<HTMLButtonElement>('logo-download').disabled).toBe(true);
  });
});

describe('step navigation', () => {
  const visible = (): string[] =>
    Array.from(document.querySelectorAll<HTMLElement>('[data-logo-step]'))
      .filter((section) => !section.hidden)
      .map((section) => section.dataset.logoStep!);

  it('starts on the first step', () => {
    expect(visible()).toEqual(['1']);
  });

  it('moves forward and back', () => {
    press('[data-logo-nav="next"]');
    expect(visible()).toEqual(['2']);
    press('[data-logo-nav="back"]');
    expect(visible()).toEqual(['1']);
  });

  it('stops at the first and last step', () => {
    press('[data-logo-nav="back"]');
    expect(visible()).toEqual(['1']);
    for (let i = 0; i < 8; i += 1) press('[data-logo-nav="next"]');
    expect(visible()).toEqual(['4']);
  });

  it('jumps to a step from its tab', () => {
    press('[data-logo-tab="3"]');
    expect(visible()).toEqual(['3']);
    expect(document.querySelector('[data-logo-tab="3"]')!.getAttribute('aria-current')).toBe('true');
    expect(document.querySelector('[data-logo-tab="1"]')!.getAttribute('aria-current')).toBe('false');
  });
});

describe('identity and download', () => {
  it('lists the package contents', () => {
    const paths = Array.from(el('logo-manifest').children).map((item) => item.textContent);
    expect(paths).toHaveLength(27);
    expect(paths).toContain('my-logo.yaml');
    expect(paths).toContain('favicon/favicon.ico');
  });

  it('renames the files with the slug', () => {
    type(input('logo-slug'), 'other-mark');
    const paths = Array.from(el('logo-manifest').children).map((item) => item.textContent);
    expect(paths).toContain('other-mark.yaml');
  });

  it('falls back to a placeholder name while the slug is empty', () => {
    type(input('logo-slug'), '');
    const paths = Array.from(el('logo-manifest').children).map((item) => item.textContent);
    expect(paths).toContain('logo.yaml');
    // An empty slug is still not downloadable, it just lists something.
    expect(el<HTMLButtonElement>('logo-download').disabled).toBe(true);
  });

  it('refuses a slug that would not be a safe filename', () => {
    type(input('logo-slug'), 'Not A Slug');
    expect(message()).toMatch(/slug/i);
    expect(el<HTMLButtonElement>('logo-download').disabled).toBe(true);
  });

  it('refuses a description past its limit', () => {
    type(input('logo-description'), 'x'.repeat(150));
    expect(el<HTMLButtonElement>('logo-download').disabled).toBe(true);
  });

  it('accepts a description exactly at its limit', () => {
    type(input('logo-description'), 'x'.repeat(149));
    expect(el<HTMLButtonElement>('logo-download').disabled).toBe(false);
  });

  it('builds and downloads a zip named from the slug', async () => {
    press('#logo-download');
    await vi.waitFor(() => expect(clicked).toHaveLength(1));
    expect(clicked[0].download).toBe('my-logo.zip');
    expect(clicked[0].href).toBe('blob:zip');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:zip');
    expect(message()).toContain('my-logo.zip');
  });

  it('renders every raster through the canvas on the way out', async () => {
    press('#logo-download');
    await vi.waitFor(() => expect(clicked).toHaveLength(1));
    // 23 distinct sizes, each drawn, plus the live preview.
    expect(drawCalls.filter((call) => call === 'clearRect').length).toBeGreaterThan(0);
    expect(drawCalls.filter((call) => call === 'fill').length).toBeGreaterThan(23);
  });

  it('reports an invalid definition instead of downloading', async () => {
    type(input('logo-slug'), 'Not A Slug');
    press('#logo-download');
    await vi.waitFor(() => expect(message()).toMatch(/slug/i));
    expect(clicked).toHaveLength(0);
  });

  it('reports invalid geometry instead of downloading', async () => {
    const width = sideRows()[0].querySelector<HTMLInputElement>('[data-logo-side-width]')!;
    width.value = '2000';
    change(width);
    press('#logo-download');
    await vi.waitFor(() => expect(message()).toMatch(/too wide/i));
    expect(clicked).toHaveLength(0);
  });

  it('reports a browser that cannot encode a PNG', async () => {
    blobAvailable = false;
    press('#logo-download');
    await vi.waitFor(() => expect(message()).toMatch(/could not encode/i));
    expect(clicked).toHaveLength(0);
    // The button comes back, so the visitor can retry.
    expect(el<HTMLButtonElement>('logo-download').disabled).toBe(false);
  });

  it('reports a browser with no canvas at all', async () => {
    contextAvailable = false;
    press('#logo-download');
    await vi.waitFor(() => expect(message()).toMatch(/cannot draw/i));
    expect(clicked).toHaveLength(0);
  });

  it('survives a thrown value that is not an error', async () => {
    window.HTMLCanvasElement.prototype.toBlob = function toBlob(): void {
      throw 'nope';
    } as HTMLCanvasElement['toBlob'];
    press('#logo-download');
    await vi.waitFor(() => expect(message()).toMatch(/could not build/i));
  });
});

describe('the preview', () => {
  it('draws on load', () => {
    expect(drawCalls).toContain('clearRect');
    expect(drawCalls).toContain('fill');
  });

  it('redraws when the curve resolution changes', () => {
    drawCalls.length = 0;
    change(input('logo-curve-resolution'));
    expect(drawCalls).toContain('fill');
  });

  it('redraws when a background colour changes', () => {
    drawCalls.length = 0;
    change(input('logo-canvas-color'));
    expect(drawCalls).toContain('fill');
  });

  it('clears but draws nothing when the geometry is invalid', () => {
    const width = sideRows()[0].querySelector<HTMLInputElement>('[data-logo-side-width]')!;
    width.value = '2000';
    drawCalls.length = 0;
    change(width);
    expect(drawCalls).toContain('clearRect');
    expect(drawCalls).not.toContain('fill');
  });

  it('carries on without a 2D context', () => {
    contextAvailable = false;
    drawCalls.length = 0;
    change(input('logo-canvas-color'));
    expect(drawCalls).toHaveLength(0);
    expect(message()).toBe('');
  });
});
