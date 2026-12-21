// Draws the Compendium map's popup: a place card for whichever pin is
// selected. It owns `[data-map-popup]` only — the grid it borrows cards into
// and returns them from belongs to the page's client, reached through
// `adopt`/`release` so this module never touches the thumbnail grid itself.

import type { Cluster } from '../lib/map-clusters';
import type { MarkerSelection } from './compendium-map';

export interface MapPopupOptions {
  /** Moves the named cards into the popup grid; owned by compendium-client.ts. */
  adopt: (slugs: string[], into: HTMLElement) => void;
  /** Opens the cluster behind the popup: zoom to separate, or fan out. */
  onOpenCluster: (cluster: Cluster) => void;
  /** Returns every borrowed card to the grid. */
  release: () => void;
}

export interface MapPopup {
  close(): void;
  destroy(): void;
  show(selection: MarkerSelection, label: string): void;
}

/**
 * Wires one map root's popup. Returns `null` when the root lacks the popup
 * markup or any element inside it this module drives, matching the other
 * map modules' contract for a missing dependency.
 *
 * `close()` is unconditional and idempotent: it always calls
 * `options.release()`, even if nothing is currently borrowed. That is what
 * lets every grid-mutating path on the page — a pin change, a view switch, a
 * sort, a filter — call `close()` without first checking whether the popup
 * happens to be open.
 */
export function createMapPopup(root: HTMLElement, options: MapPopupOptions): MapPopup | null {
  const popupEl = root.querySelector<HTMLElement>('[data-map-popup]');
  const labelEl = popupEl?.querySelector<HTMLElement>('[data-popup-label]');
  const countEl = popupEl?.querySelector<HTMLElement>('[data-popup-count]');
  const gridEl = popupEl?.querySelector<HTMLElement>('[data-popup-grid]');
  const closeButton = popupEl?.querySelector<HTMLButtonElement>('[data-popup-action="close"]');
  const splitButton = popupEl?.querySelector<HTMLButtonElement>('[data-popup-action="split"]');
  if (!popupEl || !labelEl || !countEl || !gridEl || !closeButton || !splitButton) return null;

  const listeners = new AbortController();
  const { signal } = listeners;

  let cluster: Cluster | null = null;

  const close = (): void => {
    options.release();
    cluster = null;
    popupEl.hidden = true;
  };

  const show = (selection: MarkerSelection, label: string): void => {
    close();
    cluster = selection.cluster;

    labelEl.textContent = label;
    const count = selection.cluster.slugs.length;
    countEl.textContent = `${count} photo${count === 1 ? '' : 's'} here`;

    popupEl.style.left = `${selection.anchor.x}px`;
    popupEl.style.top = `${selection.anchor.y}px`;

    splitButton.hidden = count <= 1;
    splitButton.textContent = selection.cluster.splittable ? 'Zoom in to separate' : 'Fan out';

    options.adopt(selection.cluster.slugs, gridEl);
    popupEl.hidden = false;
  };

  closeButton.addEventListener('click', close, { signal });
  splitButton.addEventListener(
    'click',
    // `splitButton` only leaves `hidden` once `show()` has assigned
    // `cluster`, and `close()` hides it again in the same synchronous call
    // that clears `cluster` — so no state exists in which this button is
    // clickable with `cluster === null`.
    () => options.onOpenCluster(cluster!),
    { signal }
  );
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') close();
    },
    { signal }
  );

  return {
    close,
    destroy: () => listeners.abort(),
    show,
  };
}
