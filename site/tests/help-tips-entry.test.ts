// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest';

// The entry script `HelpTip.astro` loads. Its whole job is to call
// `initHelpTips(document)`, so the test is that importing it leaves the
// document wired — not merely that the module resolves.
async function loadEntry(): Promise<void> {
  vi.resetModules();
  await import('../src/scripts/help-tips');
}

const tip = (): HTMLDetailsElement => document.querySelector('[data-help-tip]')!;

describe('help-tips entry script', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <details data-help-tip open>
        <summary>?</summary>
        <div><button type="button" data-help-close>Close</button></div>
      </details>
      <p id="elsewhere">body text</p>
    `;
  });

  it('closes an open help tip when the click lands outside it', async () => {
    await loadEntry();

    document.getElementById('elsewhere')!.dispatchEvent(new Event('click', { bubbles: true }));

    expect(tip().open).toBe(false);
  });

  it('closes an open help tip on Escape', async () => {
    await loadEntry();

    document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));

    expect(tip().open).toBe(false);
  });
});
