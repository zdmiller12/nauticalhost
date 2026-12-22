// Draws the Compendium map's popup: a place card for whichever pin is
// selected. It owns `[data-map-popup]` only — the grid it borrows cards into
// and returns them from belongs to the page's client, reached through
// `adopt`/`release` so this module never touches the thumbnail grid itself.

import type { Cluster } from '../lib/map-clusters';
import { placePopup } from '../lib/map-popup-layout';
import type { MarkerSelection } from './compendium-map';

/** Stage pixels: half the diameter of the largest marker (a full count pin,
 * `PIN_SIZE + Math.min(24, n * 2)` in compendium-map.ts, capped at 52px
 * diameter). */
const MAX_MARKER_RADIUS = 26;

/** Stage pixels of clearance beyond the largest marker's edge, so the popup's
 * corner never sits on top of the marker it describes. */
const POPUP_GAP = 8;

/**
 * Stage pixels: the offset applied to both axes when placing the popup
 * relative to its anchor. `radius + gap` keeps the popup's near corner
 * outside every marker's bounding circle, so the marker stays visible and
 * clickable even once the popup is frozen open.
 */
const POPUP_OFFSET = MAX_MARKER_RADIUS + POPUP_GAP;

/**
 * How many cards the mini-grid borrows, however many photos the pin holds.
 *
 * The stage is 28rem (448px) tall and clips its overflow, and a row of the
 * two-column grid is ~153px of real `PhotoCard`, so three rows is already
 * taller than the stage: the fourth photo onward would be cut away with no
 * scrollbar and nothing to say it had been. A place card is a glance, not a
 * gallery — and the rest of the pin's photos are already one labelled click
 * away through the header's "Zoom in to separate" / "Fan out", which fans the
 * members into pins of their own.
 *
 * The cards shown are the first by the active sort, since `update()` hands
 * the map its photos already sorted.
 */
const POPUP_GRID_CAP = 4;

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
  /** Marks the open popup frozen, so a pointer leaving its marker won't close it. */
  freeze(): void;
  isFrozen(): boolean;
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
  // The stage is the popup's positioning context *and* its clipping
  // rectangle, so without it there is no way to keep a popup on screen —
  // which makes it as much a dependency of this module as the popup's own
  // children below.
  const stageEl = root.querySelector<HTMLElement>('[data-map-stage]');
  const popupEl = root.querySelector<HTMLElement>('[data-map-popup]');
  const labelEl = popupEl?.querySelector<HTMLElement>('[data-popup-label]');
  const countEl = popupEl?.querySelector<HTMLElement>('[data-popup-count]');
  const gridEl = popupEl?.querySelector<HTMLElement>('[data-popup-grid]');
  const closeButton = popupEl?.querySelector<HTMLButtonElement>('[data-popup-action="close"]');
  const splitButton = popupEl?.querySelector<HTMLButtonElement>('[data-popup-action="split"]');
  if (!stageEl || !popupEl || !labelEl || !countEl || !gridEl || !closeButton || !splitButton) return null;

  const listeners = new AbortController();
  const { signal } = listeners;

  let anchor: { x: number; y: number } | null = null;
  let cluster: Cluster | null = null;
  let frozen = false;

  // Order-independent: a cluster's own slug order need not match between the
  // currently-shown cluster and the one a new hover/click just reported.
  const sameSlugs = (a: string[], b: string[]): boolean =>
    a.length === b.length && new Set(a).size === new Set([...a, ...b]).size;

  const close = (): void => {
    options.release();
    anchor = null;
    cluster = null;
    frozen = false;
    popupEl.style.pointerEvents = 'none';
    delete popupEl.dataset.frozen;
    popupEl.hidden = true;
  };

  // Placement reads the popup's own box, which exists only once the popup is
  // visible and filled, so every path positions it *last*. Nothing paints
  // between filling and placing inside one synchronous call.
  const place = (at: { x: number; y: number }): void => {
    anchor = at;
    const { left, top } = placePopup({
      anchor: at,
      offset: POPUP_OFFSET,
      popup: { height: popupEl.offsetHeight, width: popupEl.offsetWidth },
      stage: { height: stageEl.clientHeight, width: stageEl.clientWidth },
    });
    popupEl.style.left = `${left}px`;
    popupEl.style.top = `${top}px`;
  };

  // The popup's height is not knowable at the moment it opens: the cards it
  // borrows carry images that have not downloaded yet, so the box grows under
  // it a beat later — by ~110px for a full mini-grid, against a stage with
  // only ~20px of slack. One measurement is therefore always a guess, and
  // re-placing on every size change is the only version that is not. Moving
  // the popup changes its position, never its size, so this cannot recur.
  const sizeWatcher = new ResizeObserver(() => {
    if (!popupEl.hidden && anchor) place(anchor);
  });
  sizeWatcher.observe(popupEl);

  const show = (selection: MarkerSelection, label: string): void => {
    // Hovering across markers of the same cluster (a pin and its own fanned
    // leaf, or redundant pointerenter/leave pairs) would otherwise release
    // and re-adopt the same cards on every call. Reposition in place instead.
    if (!popupEl.hidden && cluster && sameSlugs(cluster.slugs, selection.cluster.slugs)) {
      cluster = selection.cluster;
      place(selection.anchor);
      return;
    }

    close();
    cluster = selection.cluster;

    labelEl.textContent = label;
    const count = selection.cluster.slugs.length;
    // `cluster` keeps every slug — the header's zoom/fan action works on the
    // whole cluster — but only a popup-full is borrowed and shown.
    const shown = selection.cluster.slugs.slice(0, POPUP_GRID_CAP);
    countEl.textContent =
      shown.length < count
        ? `Showing ${shown.length} of ${count} photos here`
        : `${count} photo${count === 1 ? '' : 's'} here`;

    popupEl.style.pointerEvents = 'none';

    splitButton.hidden = count <= 1;
    splitButton.textContent = selection.cluster.splittable ? 'Zoom in to separate' : 'Fan out';

    options.adopt(shown, gridEl);
    popupEl.hidden = false;
    place(selection.anchor);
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
    destroy: () => {
      listeners.abort();
      sizeWatcher.disconnect();
    },
    // `data-frozen` is the visual half of the same state `pointerEvents`
    // carries: pinned open, and interactive. CompendiumMap.astro styles it.
    freeze: () => {
      frozen = true;
      popupEl.style.pointerEvents = 'auto';
      popupEl.dataset.frozen = '';
    },
    isFrozen: () => frozen,
    show,
  };
}
