/**
 * Dismissal for the `<details>`-based popovers.
 *
 * The markup opens and closes on its own, which is why it is a `<details>` at
 * all — the explanation is reachable before any script runs. What a bare
 * `<details>` will not do is close when attention moves elsewhere, so a popover
 * opened mid-form stays on top of the controls underneath it.
 *
 * Three ways out, wired here: the ✕ in the corner, the "Close" link at the
 * foot, and a click anywhere outside. Escape closes too, because a layer that
 * covers content and traps nothing should still answer the key everyone tries.
 * The first two are help-popover furniture; a popover without them, like the
 * Compendium's tier dropdown, simply never matches that path and keeps the
 * outside-click and Escape behaviour, which is the whole reason the marker is
 * `data-popover` and not `data-help-tip`.
 *
 * The listeners are attached once per root rather than once per popover: a
 * click outside is, by definition, not an event any one popover receives.
 */

/** Marks a `<details>` that should close when attention moves elsewhere. */
export const POPOVER = '[data-popover]';

/** Marks a control inside one that closes it. */
export const HELP_CLOSE = '[data-help-close]';

const open = (root: ParentNode): HTMLDetailsElement[] =>
  Array.from(root.querySelectorAll<HTMLDetailsElement>(POPOVER)).filter(
    (tip) => tip.open,
  );

/** Close every open popover under `root`, except one left alone deliberately. */
function closeAll(root: ParentNode, except: Element | null): void {
  for (const tip of open(root)) {
    if (tip !== except) tip.open = false;
  }
}

export function initHelpTips(root: Document): void {
  // Capture, so a popover still closes when the click lands on a control that
  // stops the event on its way back up.
  root.addEventListener(
    'click',
    (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(HELP_CLOSE) !== null) {
        // Closing from inside: let the button close its own popover rather
        // than relying on the outside-click path, which would never fire.
        const tip = target.closest<HTMLDetailsElement>(POPOVER);
        if (tip !== null) tip.open = false;
        return;
      }
      // Anything else closes every popover the click was not inside. Clicking
      // one popover's marker therefore closes the others.
      closeAll(root, target.closest(POPOVER));
    },
    true,
  );

  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeAll(root, null);
  });
}
