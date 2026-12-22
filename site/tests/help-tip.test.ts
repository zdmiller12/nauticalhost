// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest';
import { initHelpTips } from '../src/lib/help-tip';

/** Two popovers and something outside them, as the widgets page has. */
function render(): void {
  // Static markup written here in the test, never anything from outside it.
  document.body.innerHTML = `
    <main>
      <details data-popover id="first">
        <summary>?</summary>
        <div>
          <button type="button" data-help-close id="first-x">✕</button>
          <p id="first-body">What it does.</p>
          <button type="button" data-help-close id="first-close">Close</button>
        </div>
      </details>
      <details data-popover id="second">
        <summary>?</summary>
        <div><button type="button" data-help-close id="second-x">✕</button></div>
      </details>
      <details data-popover id="menu">
        <summary>All tiers</summary>
        <div><label><input type="checkbox" id="menu-box" /> S</label></div>
      </details>
      <button type="button" id="outside">Something else</button>
    </main>
  `;
}

const tip = (id: string): HTMLDetailsElement =>
  document.getElementById(id) as HTMLDetailsElement;
const press = (id: string): void => {
  document.getElementById(id)!.dispatchEvent(new Event('click', { bubbles: true }));
};
const escape = (): void => {
  document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));
};

beforeEach(() => {
  render();
  initHelpTips(document);
});

describe('initHelpTips', () => {
  it('closes an open popover when the ✕ is pressed', () => {
    tip('first').open = true;
    press('first-x');
    expect(tip('first').open).toBe(false);
  });

  it('closes an open popover from the Close link at its foot', () => {
    tip('first').open = true;
    press('first-close');
    expect(tip('first').open).toBe(false);
  });

  it('closes when a click lands outside it', () => {
    tip('first').open = true;
    press('outside');
    expect(tip('first').open).toBe(false);
  });

  it('leaves a popover open when the click is inside it', () => {
    tip('first').open = true;
    press('first-body');
    expect(tip('first').open).toBe(true);
  });

  it('closes the others when a second popover is opened', () => {
    tip('first').open = true;
    tip('second').open = true;
    // Opening the second is a click on its own marker, which is outside the
    // first — so only one explanation is ever on top of the controls.
    document.querySelector('#second summary')!.dispatchEvent(
      new Event('click', { bubbles: true }),
    );
    expect(tip('first').open).toBe(false);
    expect(tip('second').open).toBe(true);
  });

  it('dismisses a popover that carries no close controls', () => {
    // The tier dropdown's shape: a `<details>` of checkboxes with no ✕ and no
    // Close link. Ticking a box must not shut the menu you are still using.
    tip('menu').open = true;
    press('menu-box');
    expect(tip('menu').open).toBe(true);

    press('outside');
    expect(tip('menu').open).toBe(false);
  });

  it('closes every popover on Escape', () => {
    tip('first').open = true;
    tip('second').open = true;
    escape();
    expect([tip('first').open, tip('second').open]).toEqual([false, false]);
  });

  it('ignores other keys', () => {
    tip('first').open = true;
    document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'a' }));
    expect(tip('first').open).toBe(true);
  });

  it('does nothing when a click has no element behind it', () => {
    tip('first').open = true;
    // A click dispatched straight at the document has no Element target.
    document.dispatchEvent(new Event('click', { bubbles: true }));
    expect(tip('first').open).toBe(true);
  });

  it('survives a close control that sits outside any popover', () => {
    const stray = document.createElement('button');
    stray.dataset.helpClose = '';
    stray.id = 'stray';
    document.body.appendChild(stray);
    tip('first').open = true;

    expect(() => press('stray')).not.toThrow();
    // It closed nothing, because it belongs to nothing.
    expect(tip('first').open).toBe(true);
  });
});
