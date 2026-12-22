import { compendiumHref, photoCardId, photoHref } from '../lib/compendium-routes';
import { formatLocation } from '../lib/photo-display';
import {
  filterPhotos,
  parseBrowseState,
  parseViewKey,
  tierSummary,
  VIEW_LABELS,
  type BrowsePhoto,
  type BrowseState,
} from '../lib/photo-browse';
import { parseSortKey, SORT_LABELS, sortPhotos, type Tier } from '../lib/photo-sort';
import { initCompendiumMap, type CompendiumMapController, type MarkerSelection } from './compendium-map';
import { createMapPopup, type MapPopup } from './map-popup';

const dataEl = document.getElementById('photo-data');
const gridEl = document.getElementById('photo-grid');
const selectEl = document.getElementById('sort-select') as HTMLSelectElement | null;
const fromEl = document.getElementById('filter-from') as HTMLInputElement | null;
const toEl = document.getElementById('filter-to') as HTMLInputElement | null;
const countEl = document.getElementById('browse-count');
const sortLabelEl = document.querySelector<HTMLElement>('[data-sort-label]');
const mapEl = document.querySelector<HTMLElement>('[data-compendium-map]');
const unlocatedEl = document.getElementById('browse-unlocated');
const viewInputs = Array.from(document.querySelectorAll<HTMLInputElement>('[data-view-option]'));
const summaryViewEl = document.querySelector<HTMLElement>('[data-summary-view]');
const summarySortEl = document.querySelector<HTMLElement>('[data-summary-sort]');
const summaryTiersEl = document.querySelector<HTMLElement>('[data-summary-tiers]');

if (
  dataEl &&
  gridEl &&
  selectEl &&
  fromEl &&
  toEl &&
  countEl &&
  sortLabelEl &&
  mapEl &&
  unlocatedEl &&
  viewInputs.length > 0 &&
  summaryViewEl &&
  summarySortEl &&
  summaryTiersEl
) {
  const photos: BrowsePhoto[] = JSON.parse(dataEl.textContent || '[]');
  const tierBoxes = Array.from(document.querySelectorAll<HTMLInputElement>('[data-tier-filter]'));
  const photosBySlug = new Map(photos.map((photo) => [photo.slug, photo]));

  /** The state the controls currently describe. */
  const readControls = (): BrowseState => ({
    filter: {
      from: fromEl.value || null,
      tiers: tierBoxes.filter((box) => box.checked).map((box) => box.value as Tier),
      to: toEl.value || null,
    },
    sort: parseSortKey(selectEl.value),
    view: parseViewKey(viewInputs.find((input) => input.checked)?.value),
  });

  const writeControls = (state: BrowseState): void => {
    selectEl.value = state.sort;
    fromEl.value = state.filter.from ?? '';
    toEl.value = state.filter.to ?? '';
    const chosen = new Set<string>(state.filter.tiers);
    for (const box of tierBoxes) box.checked = chosen.has(box.value);
    for (const input of viewInputs) input.checked = input.value === state.view;
  };

  // Returns every card to the grid in sort order, with the filtered-out ones
  // hidden. This is the whole of what releasing a borrowed card requires:
  // borrowing changes which DOM node sits where, not which photos match, so
  // the count, the URL and the map's framing all stay as they are.
  const restoreGrid = (state: BrowseState, visible: Set<string>): void => {
    for (const photo of sortPhotos(photos, state.sort)) {
      const card = document.getElementById(photoCardId(photo.slug));
      if (!card) continue;
      card.hidden = !visible.has(photo.slug);
      gridEl.appendChild(card);
    }
  };

  // The popup shows the real PhotoCard nodes rather than a second card
  // implementation, so they are moved out of the grid and must come back.
  const adopt = (slugs: string[], into: HTMLElement): void => {
    for (const slug of slugs) {
      const card = document.getElementById(photoCardId(slug));
      if (card) into.appendChild(card);
    }
  };

  // Release restores the grid ONLY: it must not run apply's view/map
  // handling. The popup's close() -- and so this -- runs on every open, so if
  // this called the full apply() every popup open would re-frame the map
  // through fitBounds/moveTo, instantly undoing whatever pan or zoom the
  // popup's own "zoom in to separate" button had just triggered.
  const release = (): void => {
    const state = readControls();
    const visible = new Set(filterPhotos(photos, state.filter).map((photo) => photo.slug));
    restoreGrid(state, visible);
  };

  // Two invariants justify the two assertions below, neither checkable here
  // without duplicating the owning code's own logic:
  // - `cluster.slugs[0]` is always a slug this file put into `photosBySlug`
  //   from the same `photos` array, so the lookup is owned by this file.
  // - compendium-map.ts's `isLocated` filter only ever clusters photos whose
  //   lat/long are non-null, so `formatLocation` here is never handed a null
  //   pair — that invariant is owned by compendium-map.ts, not this file.
  // Going through formatLocation keeps the popup's place name identical to
  // the rest of the site, rather than a second formatting of the same
  // rounded coordinates.
  const labelFor = (cluster: MarkerSelection['cluster']): string => {
    const photo = photosBySlug.get(cluster.slugs[0])!;
    return formatLocation(photo.latitude, photo.longitude)!.label;
  };

  let controller: CompendiumMapController | null = null;
  let popup: MapPopup | null = null;

  // Hovering opens a popup unfrozen; leaving it closes it again unless a
  // click has since frozen it open. Clicking shows it (identical to a hover)
  // and then freezes it, so it survives the pointer leaving.
  const onHover = (selection: MarkerSelection | null): void => {
    if (selection) {
      popup?.show(selection, labelFor(selection.cluster));
      return;
    }
    if (!popup?.isFrozen()) popup?.close();
  };

  const onSelect = (selection: MarkerSelection | null): void => {
    if (!selection) {
      popup?.close();
      return;
    }
    popup?.show(selection, labelFor(selection.cluster));
    popup?.freeze();
  };

  // Built the first time Map view is entered, so a visitor who never opens
  // the map never fetches a tile. `mapEl` ships as one atomic figure
  // (CompendiumMap.astro) together with its stage and popup markup, so once
  // the top-level guard above has found `mapEl`, the map controller below is
  // real.
  const map = (): CompendiumMapController => {
    if (controller) return controller;
    controller = initCompendiumMap(mapEl, {
      onHover,
      // A place card anchored to a marker is meaningless once the map moves,
      // so every actual stage render (pan, zoom, fan, update) closes it
      // rather than teaching it to track its marker. Hovering triggers no
      // render, so the popup a hover just opened survives.
      onRedraw: () => popup?.close(),
      onSelect,
    });
    // CompendiumMap.astro is expected to ship every popup child element
    // atomically with the figure, but unlike `controller` above this isn't
    // guaranteed by code already run in this function, so it gets a real
    // check rather than an assertion: a future edit that drops one popup
    // child degrades to a map with no popup, not an uncaught TypeError.
    const created = createMapPopup(mapEl, { adopt, onOpenCluster: (cluster) => map().open(cluster), release });
    if (!created) return controller!;
    popup = created;
    // `controller` was just assigned unconditionally above, so this `!` is a
    // narrowing artefact (TypeScript can't see through the reassignment),
    // not a skipped check.
    return controller!;
  };

  // Filtered-out cards stay in the grid and are hidden rather than removed: the
  // sort order is a property of the whole collection, and the map popup
  // borrows these same nodes.
  const apply = (state: BrowseState): void => {
    // A sort, filter or view change leaves the grid under the popup
    // reshuffled or re-filtered, so an open popup's own mini-grid, label and
    // split button would go stale (or empty) if it stayed open across this.
    // Guarded: `popup` is null until Map view has been entered once.
    popup?.close();

    const matching = filterPhotos(photos, state.filter);
    const visible = new Set(matching.map((photo) => photo.slug));
    restoreGrid(state, visible);

    // Carry the browse state into each photo page so its prev/next follows the grid.
    for (const link of gridEl.querySelectorAll<HTMLAnchorElement>('a[data-photo-link]')) {
      link.setAttribute('href', photoHref(link.dataset.photoLink!, state));
    }
    countEl.textContent = `${matching.length} of ${photos.length} photos`;
    summaryViewEl.textContent = VIEW_LABELS[state.view];
    summarySortEl.textContent = SORT_LABELS[state.sort];
    // The tier dropdown's own closed state, so collapsing it costs no
    // information either -- the same bargain the Browse summary strikes.
    summaryTiersEl.textContent = tierSummary(state.filter.tiers);

    gridEl.hidden = state.view === 'map';
    mapEl.hidden = state.view !== 'map';
    sortLabelEl.textContent = state.view === 'map' ? 'Color by' : 'Sort by';

    const unlocated = matching.filter((photo) => photo.latitude === null || photo.longitude === null).length;
    unlocatedEl.hidden = state.view !== 'map' || unlocated === 0;
    unlocatedEl.textContent = `${unlocated} photo${unlocated === 1 ? ' has' : 's have'} no location`;

    if (state.view === 'map') map().update(matching, state.sort);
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
  for (const control of [selectEl, fromEl, toEl, ...tierBoxes, ...viewInputs]) {
    control.addEventListener('change', onChange);
  }
}
