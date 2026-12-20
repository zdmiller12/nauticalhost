import { compendiumHref, photoCardId, photoHref } from '../lib/compendium-routes';
import { DEFAULT_VIEW, filterPhotos, parseBrowseState, type BrowseState } from '../lib/photo-browse';
import { parseSortKey, sortPhotos, type PhotoSummary, type Tier } from '../lib/photo-sort';

const dataEl = document.getElementById('photo-data');
const gridEl = document.getElementById('photo-grid');
const selectEl = document.getElementById('sort-select') as HTMLSelectElement | null;
const fromEl = document.getElementById('filter-from') as HTMLInputElement | null;
const toEl = document.getElementById('filter-to') as HTMLInputElement | null;
const countEl = document.getElementById('browse-count');

if (dataEl && gridEl && selectEl && fromEl && toEl && countEl) {
  const photos: PhotoSummary[] = JSON.parse(dataEl.textContent || '[]');
  const tierBoxes = Array.from(document.querySelectorAll<HTMLInputElement>('[data-tier-filter]'));

  /** The state the controls currently describe. */
  const readControls = (): BrowseState => ({
    filter: {
      from: fromEl.value || null,
      tiers: tierBoxes.filter((box) => box.checked).map((box) => box.value as Tier),
      to: toEl.value || null,
    },
    sort: parseSortKey(selectEl.value),
    // No View toggle is rendered yet, so thumbnails is genuinely the current
    // view. Task 10 replaces this with a read of the toggle's radios.
    view: DEFAULT_VIEW,
  });

  const writeControls = (state: BrowseState): void => {
    selectEl.value = state.sort;
    fromEl.value = state.filter.from ?? '';
    toEl.value = state.filter.to ?? '';
    const chosen = new Set<string>(state.filter.tiers);
    for (const box of tierBoxes) box.checked = chosen.has(box.value);
  };

  // Filtered-out cards stay in the grid and are hidden rather than removed: the
  // sort order is a property of the whole collection, and cycle 2's map popup
  // borrows these same nodes.
  const apply = (state: BrowseState): void => {
    const matching = filterPhotos(photos, state.filter);
    const visible = new Set(matching.map((photo) => photo.slug));
    for (const photo of sortPhotos(photos, state.sort)) {
      const card = document.getElementById(photoCardId(photo.slug));
      if (!card) continue;
      card.hidden = !visible.has(photo.slug);
      gridEl.appendChild(card);
    }
    // Carry the browse state into each photo page so its prev/next follows the grid.
    for (const link of gridEl.querySelectorAll<HTMLAnchorElement>('a[data-photo-link]')) {
      link.setAttribute('href', photoHref(link.dataset.photoLink!, state));
    }
    countEl.textContent = `${matching.length} of ${photos.length} photos`;
  };

  // Arriving with a query (e.g. from a photo page's back link): the server
  // rendered the unfiltered default order, so restore the controls, re-apply,
  // then re-find the #photo-… card the browser scrolled to before cards moved.
  const initial = parseBrowseState(new URLSearchParams(window.location.search));
  writeControls(initial);
  apply(initial);
  // Rewrite the URL to what it actually describes: a malformed `from` or an
  // unknown tier was silently dropped by `parseBrowseState` above, so without
  // this the address bar would go on claiming a filter nothing is applying.
  // The existing hash (a deep link to a #photo-… card) isn't part of browse
  // state, so it's preserved rather than passed through `compendiumHref`.
  window.history.replaceState(null, '', compendiumHref(initial) + window.location.hash);
  const target = window.location.hash && document.getElementById(window.location.hash.slice(1));
  if (target) target.scrollIntoView({ block: 'center' });

  const onChange = (): void => {
    const state = readControls();
    apply(state);
    window.history.replaceState(null, '', compendiumHref(state));
  };
  for (const control of [selectEl, fromEl, toEl, ...tierBoxes]) {
    control.addEventListener('change', onChange);
  }
}
