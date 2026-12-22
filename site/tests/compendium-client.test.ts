// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { BrowsePhoto } from '../src/lib/photo-browse';
import { sortPhotos } from '../src/lib/photo-sort';
import { photoCardId } from '../src/lib/compendium-routes';

const photos: BrowsePhoto[] = [
  { datetime: '2026-06-01T00:00:00.000Z', latitude: 10, longitude: 20, slug: 'a', tier: 'S' },
  { datetime: '2026-06-15T00:00:00.000Z', latitude: 10, longitude: 20, slug: 'b', tier: 'C' },
  { datetime: '2026-05-20T00:00:00.000Z', latitude: null, longitude: null, slug: 'c', tier: 'B' },
];

// The map figure, matching CompendiumMap.astro's element contract. The
// stage's clientWidth/clientHeight are stubbed below the way
// map-stage.test.ts does, since happy-dom reports 0 for both.
const MAP_MARKUP = `
  <figure data-compendium-map hidden>
    <div data-map-stage>
      <div data-map-tiles></div>
      <div data-map-markers></div>
      <div data-map-legend>
        <ul data-legend-tiers></ul>
        <div data-legend-dates hidden>
          <div data-legend-gradient></div>
          <div data-legend-rug></div>
          <p><span data-legend-from></span><span data-legend-to></span></p>
        </div>
      </div>
      <div data-map-popup hidden role="dialog">
        <p data-popup-label></p>
        <p data-popup-count></p>
        <button type="button" data-popup-action="close"></button>
        <button type="button" data-popup-action="split" hidden></button>
        <ul data-popup-grid></ul>
      </div>
    </div>
    <button type="button" data-map-action="zoom-out"></button>
    <button type="button" data-map-action="zoom-in"></button>
    <button type="button" data-map-action="expand" aria-pressed="false"></button>
  </figure>
`;

const VIEW_MARKUP = `
  <details>
    <summary>
      Browse &middot; <span data-summary-view>Thumbnails</span> &middot; <span data-summary-sort>Date</span> &middot; <p id="browse-count"></p>
    </summary>
    <fieldset>
      <label><input type="radio" name="browse-view" data-view-option value="thumbnails" checked /> Thumbnails</label>
      <label><input type="radio" name="browse-view" data-view-option value="map" /> Map</label>
    </fieldset>
    <span data-sort-label>Sort by</span>
  </details>
  <p id="browse-unlocated" hidden></p>
`;

function stubStageSize(): void {
  const stageEl = document.querySelector('[data-map-stage]');
  if (!stageEl) return;
  Object.defineProperty(stageEl, 'clientWidth', { configurable: true, value: 640 });
  Object.defineProperty(stageEl, 'clientHeight', { configurable: true, value: 400 });
}

// Server-rendered in the default (date) order.
function renderMarkup(): void {
  document.body.innerHTML = `
    <script type="application/json" id="photo-data">${JSON.stringify(photos)}</script>
    ${VIEW_MARKUP}
    <select id="sort-select">
      <option value="date">Date</option>
      <option value="tier">Tier</option>
    </select>
    <input type="checkbox" data-tier-filter value="S" checked />
    <input type="checkbox" data-tier-filter value="A" checked />
    <input type="checkbox" data-tier-filter value="B" checked />
    <input type="checkbox" data-tier-filter value="C" checked />
    <input type="checkbox" data-tier-filter value="D" checked />
    <input type="checkbox" data-tier-filter value="E" checked />
    <input type="checkbox" data-tier-filter value="F" checked />
    <input type="date" id="filter-from" />
    <input type="date" id="filter-to" />
    <ul id="photo-grid">
      <li id="photo-b"><a data-photo-link="b" href="/compendium/photos/b">b</a></li>
      <li id="photo-a"><a data-photo-link="a" href="/compendium/photos/a">a</a></li>
      <li id="photo-c"><a data-photo-link="c" href="/compendium/photos/c">c</a></li>
    </ul>
    ${MAP_MARKUP}
  `;
  stubStageSize();
}

async function loadModule(): Promise<void> {
  vi.resetModules();
  await import('../src/scripts/compendium-client');
}

async function mount(query = ''): Promise<void> {
  if (query) window.history.replaceState(null, '', `/compendium${query}`);
  renderMarkup();
  await loadModule();
}

const chooseView = (view: string): void => {
  const option = document.querySelector<HTMLInputElement>(`[data-view-option][value="${view}"]`)!;
  option.checked = true;
  option.dispatchEvent(new Event('change', { bubbles: true }));
};

const gridOrder = (): (string | null)[] =>
  Array.from(document.getElementById('photo-grid')!.children).map((el) => el.id);
const linkHrefs = (): (string | null)[] =>
  Array.from(document.querySelectorAll('a[data-photo-link]')).map((a) => a.getAttribute('href'));
const select = (): HTMLSelectElement => document.getElementById('sort-select') as HTMLSelectElement;

function chooseSort(value: string): void {
  select().value = value;
  select().dispatchEvent(new Event('change'));
}

const visibleOrder = (): string[] =>
  Array.from(document.getElementById('photo-grid')!.children)
    .filter((el) => !(el as HTMLElement).hidden)
    .map((el) => el.id);
const count = (): string => document.getElementById('browse-count')!.textContent!;
const dateInput = (id: string): HTMLInputElement => document.getElementById(id) as HTMLInputElement;
const tierBox = (tier: string): HTMLInputElement =>
  document.querySelector(`[data-tier-filter][value="${tier}"]`) as HTMLInputElement;

function setDate(id: string, value: string): void {
  dateInput(id).value = value;
  dateInput(id).dispatchEvent(new Event('change'));
}
function toggleTier(tier: string): void {
  tierBox(tier).checked = !tierBox(tier).checked;
  tierBox(tier).dispatchEvent(new Event('change'));
}

describe('compendium-client', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    window.history.replaceState(null, '', '/compendium');
  });

  it('reorders the grid cards to match the selected sort key', async () => {
    renderMarkup();
    await loadModule();

    chooseSort('tier');

    expect(gridOrder()).toEqual(['photo-a', 'photo-c', 'photo-b']);
  });

  it('points each card at its photo page with the chosen sort, and records it in the URL', async () => {
    renderMarkup();
    await loadModule();

    chooseSort('tier');
    expect(linkHrefs()).toEqual([
      '/compendium/photos/a?sort=tier',
      '/compendium/photos/c?sort=tier',
      '/compendium/photos/b?sort=tier',
    ]);
    expect(window.location.search).toBe('?sort=tier');

    chooseSort('date');
    expect(linkHrefs()).toEqual(['/compendium/photos/b', '/compendium/photos/a', '/compendium/photos/c']);
    expect(window.location.search).toBe('');
  });

  it('leaves the server-rendered order alone when arriving without ?sort=', async () => {
    renderMarkup();
    await loadModule();

    expect(select().value).toBe('date');
    expect(gridOrder()).toEqual(['photo-b', 'photo-a', 'photo-c']);
  });

  it('applies ?sort= on load and scrolls back to the #photo card', async () => {
    window.history.replaceState(null, '', '/compendium?sort=tier#photo-c');
    renderMarkup();
    const card = document.getElementById('photo-c')!;
    card.scrollIntoView = vi.fn();
    await loadModule();

    expect(select().value).toBe('tier');
    expect(gridOrder()).toEqual(['photo-a', 'photo-c', 'photo-b']);
    expect(linkHrefs()[0]).toBe('/compendium/photos/a?sort=tier');
    expect(card.scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
  });

  it('applies ?sort= on load without scrolling when there is no hash or no matching card', async () => {
    window.history.replaceState(null, '', '/compendium?sort=tier');
    renderMarkup();
    await loadModule();
    expect(gridOrder()).toEqual(['photo-a', 'photo-c', 'photo-b']);

    window.history.replaceState(null, '', '/compendium?sort=tier#photo-gone');
    renderMarkup();
    await expect(loadModule()).resolves.toBeUndefined();
  });

  it('does nothing when the required elements are missing from the page', async () => {
    document.body.innerHTML = '<div id="photo-grid"></div>';
    await expect(loadModule()).resolves.toBeUndefined();
  });

  it('treats missing photo-data text as an empty photo list', async () => {
    renderMarkup();
    const dataEl = document.getElementById('photo-data') as HTMLScriptElement;
    dataEl.textContent = '';
    await loadModule();

    expect(() => chooseSort('date')).not.toThrow();
  });

});

describe('compendium-client filtering', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    window.history.replaceState(null, '', '/compendium');
  });

  it('shows everything by default and says so', async () => {
    renderMarkup();
    await loadModule();

    expect(visibleOrder()).toEqual(['photo-b', 'photo-a', 'photo-c']);
    expect(count()).toBe('3 of 3 photos');
    expect(window.location.search).toBe('');
  });

  it('hides photos outside the date range and records it in the URL', async () => {
    renderMarkup();
    await loadModule();

    setDate('filter-from', '2026-06-01');

    expect(visibleOrder()).toEqual(['photo-b', 'photo-a']);
    expect(count()).toBe('2 of 3 photos');
    expect(window.location.search).toBe('?from=2026-06-01');
  });

  it('hides photos whose tier is unchecked', async () => {
    renderMarkup();
    await loadModule();

    // Unchecking C leaves the other six checked, so the URL lists six tiers —
    // the param is an explicit selection, not a list of what was removed.
    toggleTier('C');

    expect(visibleOrder()).toEqual(['photo-a', 'photo-c']);
    expect(count()).toBe('2 of 3 photos');
    expect(window.location.search).toBe('?tiers=S,A,B,D,E,F');
  });

  it('shows nothing when every tier is unchecked', async () => {
    renderMarkup();
    await loadModule();

    for (const tier of ['S', 'A', 'B', 'C', 'D', 'E', 'F']) toggleTier(tier);

    expect(visibleOrder()).toEqual([]);
    expect(count()).toBe('0 of 3 photos');
    expect(window.location.search).toBe('?tiers=');
  });

  it('combines the filter with the sort in both the order and the links', async () => {
    renderMarkup();
    await loadModule();

    chooseSort('tier');
    setDate('filter-to', '2026-06-10');

    expect(visibleOrder()).toEqual(['photo-a', 'photo-c']);
    expect(linkHrefs()).toEqual([
      '/compendium/photos/a?sort=tier&to=2026-06-10',
      '/compendium/photos/c?sort=tier&to=2026-06-10',
      '/compendium/photos/b?sort=tier&to=2026-06-10',
    ]);
    expect(window.location.search).toBe('?sort=tier&to=2026-06-10');
  });

  it('restores the controls from the URL on load', async () => {
    window.history.replaceState(null, '', '/compendium?sort=tier&from=2026-06-01&tiers=S,C');
    renderMarkup();
    await loadModule();

    expect(select().value).toBe('tier');
    expect(dateInput('filter-from').value).toBe('2026-06-01');
    expect(dateInput('filter-to').value).toBe('');
    expect(tierBox('S').checked).toBe(true);
    expect(tierBox('A').checked).toBe(false);
    expect(visibleOrder()).toEqual(['photo-a', 'photo-b']);
    expect(count()).toBe('2 of 3 photos');
  });

  it('does nothing when the filter controls are missing from the page', async () => {
    document.body.innerHTML = `
      <script type="application/json" id="photo-data">${JSON.stringify(photos)}</script>
      <select id="sort-select"><option value="date">Date</option></select>
      <ul id="photo-grid"></ul>
    `;
    await expect(loadModule()).resolves.toBeUndefined();
  });

  it('drops a malformed from= from the URL on load', async () => {
    window.history.replaceState(null, '', '/compendium?from=garbage');
    renderMarkup();
    await loadModule();

    expect(window.location.search).toBe('');
  });

  it('drops an unknown tier from the URL on load', async () => {
    window.history.replaceState(null, '', '/compendium?tiers=S,Z,A');
    renderMarkup();
    await loadModule();

    expect(window.location.search).toBe('?tiers=S,A');
  });

  it('leaves a canonical URL byte-identical on load', async () => {
    window.history.replaceState(null, '', '/compendium?sort=tier&from=2026-06-01');
    renderMarkup();
    await loadModule();

    expect(window.location.href).toBe('http://localhost:3000/compendium?sort=tier&from=2026-06-01');
  });

  it('preserves an existing #photo-… hash when normalising the URL', async () => {
    window.history.replaceState(null, '', '/compendium?from=garbage#photo-c');
    renderMarkup();
    const card = document.getElementById('photo-c')!;
    card.scrollIntoView = vi.fn();
    await loadModule();

    expect(window.location.search).toBe('');
    expect(window.location.hash).toBe('#photo-c');
    expect(card.scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
  });

  it('skips a sorted photo that has no card in the grid', async () => {
    document.body.innerHTML = `
      <script type="application/json" id="photo-data">${JSON.stringify(photos)}</script>
      ${VIEW_MARKUP}
      <select id="sort-select">
        <option value="date">Date</option>
        <option value="tier">Tier</option>
      </select>
      <input type="checkbox" data-tier-filter value="S" checked />
      <input type="checkbox" data-tier-filter value="A" checked />
      <input type="checkbox" data-tier-filter value="B" checked />
      <input type="checkbox" data-tier-filter value="C" checked />
      <input type="checkbox" data-tier-filter value="D" checked />
      <input type="checkbox" data-tier-filter value="E" checked />
      <input type="checkbox" data-tier-filter value="F" checked />
      <input type="date" id="filter-from" />
      <input type="date" id="filter-to" />
      <ul id="photo-grid">
        <li id="photo-a"><a data-photo-link="a" href="/compendium/photos/a">a</a></li>
      </ul>
      ${MAP_MARKUP}
    `;
    stubStageSize();
    await loadModule();

    expect(visibleOrder()).toEqual(['photo-a']);
    expect(count()).toBe('3 of 3 photos');
  });
});

describe('view switching', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    window.history.replaceState(null, '', '/compendium');
  });

  it('starts on the thumbnails with the map hidden', async () => {
    await mount();
    expect(document.querySelector<HTMLElement>('#photo-grid')!.hidden).toBe(false);
    expect(document.querySelector<HTMLElement>('[data-compendium-map]')!.hidden).toBe(true);
  });

  it('shows the map and hides the grid when the view changes', async () => {
    await mount();
    chooseView('map');
    expect(document.querySelector<HTMLElement>('#photo-grid')!.hidden).toBe(true);
    expect(document.querySelector<HTMLElement>('[data-compendium-map]')!.hidden).toBe(false);
  });

  it('reads the view back out of the sort control’s label', async () => {
    await mount();
    chooseView('map');
    expect(document.querySelector('[data-sort-label]')!.textContent).toBe('Color by');
    chooseView('thumbnails');
    expect(document.querySelector('[data-sort-label]')!.textContent).toBe('Sort by');
  });

  it('carries the view in the URL', async () => {
    await mount();
    chooseView('map');
    expect(window.location.search).toBe('?view=map');
  });

  it('opens straight into the map when the URL says so', async () => {
    await mount('?view=map');
    expect(document.querySelector<HTMLElement>('[data-compendium-map]')!.hidden).toBe(false);
  });

  it('counts the photos it cannot place, in the map view only', async () => {
    await mount();
    const line = document.querySelector<HTMLElement>('#browse-unlocated')!;
    expect(line.hidden).toBe(true);
    chooseView('map');
    expect(line.hidden).toBe(false);
    expect(line.textContent).toMatch(/1 photo has no location/);
  });

  it('says nothing when every visible photo has a location', async () => {
    await mount('?tiers=S');
    chooseView('map');
    expect(document.querySelector<HTMLElement>('#browse-unlocated')!.hidden).toBe(true);
  });

  it('pluralizes the unlocated count when more than one photo has no location', async () => {
    const unlocatedPhotos: BrowsePhoto[] = [
      { datetime: '2026-06-01T00:00:00.000Z', latitude: null, longitude: null, slug: 'x', tier: 'S' },
      { datetime: '2026-06-02T00:00:00.000Z', latitude: null, longitude: null, slug: 'y', tier: 'A' },
    ];
    document.body.innerHTML = `
      <script type="application/json" id="photo-data">${JSON.stringify(unlocatedPhotos)}</script>
      ${VIEW_MARKUP}
      <select id="sort-select"><option value="date">Date</option><option value="tier">Tier</option></select>
      <input type="checkbox" data-tier-filter value="S" checked />
      <input type="checkbox" data-tier-filter value="A" checked />
      <input type="checkbox" data-tier-filter value="B" checked />
      <input type="checkbox" data-tier-filter value="C" checked />
      <input type="checkbox" data-tier-filter value="D" checked />
      <input type="checkbox" data-tier-filter value="E" checked />
      <input type="checkbox" data-tier-filter value="F" checked />
      <input type="date" id="filter-from" />
      <input type="date" id="filter-to" />
      <ul id="photo-grid">
        <li id="photo-x"><a data-photo-link="x" href="/compendium/photos/x">x</a></li>
        <li id="photo-y"><a data-photo-link="y" href="/compendium/photos/y">y</a></li>
      </ul>
      ${MAP_MARKUP}
    `;
    stubStageSize();
    await loadModule();

    chooseView('map');
    const line = document.querySelector<HTMLElement>('#browse-unlocated')!;
    expect(line.hidden).toBe(false);
    expect(line.textContent).toBe('2 photos have no location');
  });

  it('does nothing when the sort label element is missing', async () => {
    renderMarkup();
    document.querySelector('[data-sort-label]')!.remove();
    await expect(loadModule()).resolves.toBeUndefined();
  });

  it('does nothing when the map element is missing', async () => {
    renderMarkup();
    document.querySelector('[data-compendium-map]')!.remove();
    await expect(loadModule()).resolves.toBeUndefined();
  });

  it('does nothing when the unlocated line is missing', async () => {
    renderMarkup();
    document.getElementById('browse-unlocated')!.remove();
    await expect(loadModule()).resolves.toBeUndefined();
  });

  it('does nothing when the view radios are missing', async () => {
    renderMarkup();
    for (const option of document.querySelectorAll('[data-view-option]')) option.remove();
    await expect(loadModule()).resolves.toBeUndefined();
  });

  it('does nothing when the summary view segment is missing', async () => {
    renderMarkup();
    document.querySelector('[data-summary-view]')!.remove();
    await expect(loadModule()).resolves.toBeUndefined();
  });

  it('does nothing when the summary sort segment is missing', async () => {
    renderMarkup();
    document.querySelector('[data-summary-sort]')!.remove();
    await expect(loadModule()).resolves.toBeUndefined();
  });
});

describe('the collapsible summary', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    window.history.replaceState(null, '', '/compendium');
  });

  it('is collapsed by default', async () => {
    await mount();
    expect(document.querySelector('details')!.hasAttribute('open')).toBe(false);
  });

  it('follows the View toggle', async () => {
    await mount();
    expect(document.querySelector('[data-summary-view]')!.textContent).toBe('Thumbnails');
    chooseView('map');
    expect(document.querySelector('[data-summary-view]')!.textContent).toBe('Map');
    chooseView('thumbnails');
    expect(document.querySelector('[data-summary-view]')!.textContent).toBe('Thumbnails');
  });

  it('follows the sort select', async () => {
    await mount();
    expect(document.querySelector('[data-summary-sort]')!.textContent).toBe('Date');
    chooseSort('tier');
    expect(document.querySelector('[data-summary-sort]')!.textContent).toBe('Tier');
  });

  it('keeps the count inside the summary up to date', async () => {
    await mount();
    expect(count()).toBe('3 of 3 photos');
    toggleTier('C');
    expect(count()).toBe('2 of 3 photos');
  });

  it('keeps the unlocated line outside the summary, visible only in Map view', async () => {
    await mount();
    const line = document.getElementById('browse-unlocated')!;
    expect(document.querySelector('details')!.contains(line)).toBe(false);
    expect(line.hidden).toBe(true);
    chooseView('map');
    expect(line.hidden).toBe(false);
  });
});

describe('the map popup', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    window.history.replaceState(null, '', '/compendium');
  });

  it('opens a marker into the popup and returns its cards on background click', async () => {
    await mount();
    chooseView('map');

    const marker = document.querySelector<HTMLButtonElement>('[data-marker]')!;
    marker.click();

    expect(document.querySelector<HTMLElement>('[data-map-popup]')!.hidden).toBe(false);
    expect(document.querySelector('[data-popup-label]')!.textContent).toBe('10.00° N, 20.00° E');
    // Adoption order: the cluster's own slug order, which is arrival order
    // among `located` photos — a before b.
    expect([...document.querySelectorAll('[data-popup-grid] > li')].map((el) => el.id)).toEqual([
      'photo-a',
      'photo-b',
    ]);
    expect(document.querySelectorAll('#photo-grid > li').length).toBe(1);

    document.querySelector('[data-map-stage]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(document.querySelector<HTMLElement>('[data-map-popup]')!.hidden).toBe(true);
    expect(document.querySelectorAll('[data-popup-grid] > li')).toHaveLength(0);
    // Default (date) sort, unchanged by this sequence: b (newest), a, c.
    expect([...document.querySelectorAll('#photo-grid > li')].map((el) => el.id)).toEqual([
      'photo-b',
      'photo-a',
      'photo-c',
    ]);
  });

  it('opens the cluster behind the popup through the split button', async () => {
    // A dedicated fixture: two close-but-distinct locations (splittable) plus
    // a far one, so fitBounds frames at a low zoom with room left to zoom in.
    const splitPhotos: BrowsePhoto[] = [
      { datetime: '2026-06-01T00:00:00.000Z', latitude: 10, longitude: 20, slug: 'near-a', tier: 'S' },
      { datetime: '2026-06-02T00:00:00.000Z', latitude: 10, longitude: 30, slug: 'near-b', tier: 'A' },
      { datetime: '2026-06-03T00:00:00.000Z', latitude: -40, longitude: -100, slug: 'far', tier: 'B' },
    ];
    document.body.innerHTML = `
      <script type="application/json" id="photo-data">${JSON.stringify(splitPhotos)}</script>
      ${VIEW_MARKUP}
      <select id="sort-select"><option value="date">Date</option><option value="tier">Tier</option></select>
      <input type="checkbox" data-tier-filter value="S" checked />
      <input type="checkbox" data-tier-filter value="A" checked />
      <input type="checkbox" data-tier-filter value="B" checked />
      <input type="checkbox" data-tier-filter value="C" checked />
      <input type="checkbox" data-tier-filter value="D" checked />
      <input type="checkbox" data-tier-filter value="E" checked />
      <input type="checkbox" data-tier-filter value="F" checked />
      <input type="date" id="filter-from" />
      <input type="date" id="filter-to" />
      <ul id="photo-grid">
        <li id="photo-near-a"><a data-photo-link="near-a" href="/compendium/photos/near-a">a</a></li>
        <li id="photo-near-b"><a data-photo-link="near-b" href="/compendium/photos/near-b">b</a></li>
        <li id="photo-far"><a data-photo-link="far" href="/compendium/photos/far">far</a></li>
      </ul>
      ${MAP_MARKUP}
    `;
    stubStageSize();
    await loadModule();

    chooseView('map');
    const before = document.querySelectorAll('[data-marker]').length;

    const nearMarker = [...document.querySelectorAll<HTMLButtonElement>('[data-marker]')].find(
      (button) => (button.dataset.markerSlugs ?? '').split(',').length === 2
    )!;
    nearMarker.click();
    const splitButton = document.querySelector<HTMLButtonElement>('[data-popup-action="split"]')!;
    expect(splitButton.hidden).toBe(false);
    expect(splitButton.textContent).toBe('Zoom in to separate');

    splitButton.click();

    // Splitting the cluster zooms in and separates near-a/near-b into their
    // own markers, so the marker count rises from the clustered total. A
    // raised count alone can't tell a correct pan toward the cluster's own
    // centroid from a teleport to some other coordinates that also happens
    // to separate them -- so pin the pan itself: the two now-separate
    // markers must straddle the stage centre, the way compendium-map.test.ts's
    // own unit test for the same "open" behavior does.
    const markers = document.querySelectorAll<HTMLButtonElement>('[data-marker]');
    expect(markers.length).toBeGreaterThan(before);
    const aMarker = [...markers].find((marker) => marker.dataset.markerSlugs === 'near-a')!;
    const bMarker = [...markers].find((marker) => marker.dataset.markerSlugs === 'near-b')!;
    expect(aMarker).toBeDefined();
    expect(bMarker).toBeDefined();
    const meanX = (Number.parseFloat(aMarker.style.left) + Number.parseFloat(bMarker.style.left)) / 2;
    const meanY = (Number.parseFloat(aMarker.style.top) + Number.parseFloat(bMarker.style.top)) / 2;
    const stageEl = document.querySelector<HTMLElement>('[data-map-stage]')!;
    expect(meanX).toBeCloseTo(stageEl.clientWidth / 2, 0);
    expect(meanY).toBeCloseTo(stageEl.clientHeight / 2, 0);
  });

  it('skips a cluster member with no card in the grid', async () => {
    await mount();
    chooseView('map');

    document.getElementById('photo-b')!.remove();
    document.querySelector<HTMLButtonElement>('[data-marker]')!.click();

    expect([...document.querySelectorAll('[data-popup-grid] > li')].map((el) => el.id)).toEqual(['photo-a']);
  });

  it('degrades to a popup-less map when the popup markup is missing, rather than throwing', async () => {
    renderMarkup();
    document.querySelector('[data-map-popup]')!.remove();
    await loadModule();
    chooseView('map');

    expect(() => document.querySelector<HTMLButtonElement>('[data-marker]')!.click()).not.toThrow();
    expect(document.querySelectorAll('[data-marker]').length).toBeGreaterThan(0);
  });

  it('opens on hover', async () => {
    await mount();
    chooseView('map');

    document.querySelector<HTMLButtonElement>('[data-marker]')!.dispatchEvent(new Event('pointerenter'));

    expect(document.querySelector<HTMLElement>('[data-map-popup]')!.hidden).toBe(false);
  });

  it('closes again when the pointer leaves, if it was never clicked', async () => {
    await mount();
    chooseView('map');

    const marker = document.querySelector<HTMLButtonElement>('[data-marker]')!;
    marker.dispatchEvent(new Event('pointerenter'));
    marker.dispatchEvent(new Event('pointerleave'));

    expect(document.querySelector<HTMLElement>('[data-map-popup]')!.hidden).toBe(true);
  });

  it('stays open when the pointer leaves after a click froze it', async () => {
    await mount();
    chooseView('map');

    const marker = document.querySelector<HTMLButtonElement>('[data-marker]')!;
    marker.dispatchEvent(new Event('pointerenter'));
    marker.click();
    marker.dispatchEvent(new Event('pointerleave'));

    expect(document.querySelector<HTMLElement>('[data-map-popup]')!.hidden).toBe(false);
  });

  it('closes on Escape even after a click froze it', async () => {
    await mount();
    chooseView('map');

    const marker = document.querySelector<HTMLButtonElement>('[data-marker]')!;
    marker.click();
    marker.dispatchEvent(new Event('pointerleave'));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(document.querySelector<HTMLElement>('[data-map-popup]')!.hidden).toBe(true);
  });

  it('closes and empties a popup left open across a filter change', async () => {
    await mount();
    chooseView('map');

    document.querySelector<HTMLButtonElement>('[data-marker]')!.click();
    expect(document.querySelector<HTMLElement>('[data-map-popup]')!.hidden).toBe(false);

    toggleTier('S');

    expect(document.querySelector<HTMLElement>('[data-map-popup]')!.hidden).toBe(true);
    expect(document.querySelectorAll('[data-popup-grid] > li')).toHaveLength(0);
  });
});

describe('the adopt/release invariant', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    window.history.replaceState(null, '', '/compendium');
  });

  it('returns every card to the grid in sort order after any sequence of interactions', async () => {
    await mount();

    chooseView('map');
    document.querySelector<HTMLButtonElement>('[data-marker]')?.click();
    document.querySelector<HTMLSelectElement>('#sort-select')!.value = 'tier';
    document.querySelector<HTMLSelectElement>('#sort-select')!.dispatchEvent(new Event('change'));
    document.querySelector<HTMLButtonElement>('[data-marker]')?.click();
    chooseView('thumbnails');

    const after = [...document.querySelectorAll('#photo-grid > li')].map((card) => card.id);
    // The sequence ends on a 'tier' sort, so the expected order is the tier
    // ordering, not the date order captured at mount — set equality alone
    // would pass even if restoreGrid emitted the cards scrambled.
    const expected = sortPhotos(photos, 'tier').map((photo) => photoCardId(photo.slug));
    expect(after).toEqual(expected);
    expect(document.querySelectorAll('[data-popup-grid] > li')).toHaveLength(0);
  });

  it('returns the cards a hover borrowed when the pointer leaves without clicking', async () => {
    await mount();
    chooseView('map');

    const marker = document.querySelector<HTMLButtonElement>('[data-marker]')!;
    marker.dispatchEvent(new Event('pointerenter'));
    expect(document.querySelectorAll('[data-popup-grid] > li').length).toBeGreaterThan(0);
    marker.dispatchEvent(new Event('pointerleave'));

    expect(gridOrder()).toEqual(sortPhotos(photos, 'date').map((photo) => photoCardId(photo.slug)));
    expect(document.querySelectorAll('[data-popup-grid] > li')).toHaveLength(0);
  });

  it('returns the cards a hover borrowed when a sort change arrives first', async () => {
    await mount();
    chooseView('map');

    // No click and no pointerleave: the sort change is the only thing that can
    // give these cards back, which is why hover is a grid-mutating path.
    document.querySelector<HTMLButtonElement>('[data-marker]')!.dispatchEvent(new Event('pointerenter'));
    chooseSort('tier');

    expect(gridOrder()).toEqual(sortPhotos(photos, 'tier').map((photo) => photoCardId(photo.slug)));
    expect(document.querySelectorAll('[data-popup-grid] > li')).toHaveLength(0);
  });

  it('returns every card, correctly hidden, after a sequence of hovers, freezes and a fan-out', async () => {
    await mount();

    chooseView('map');
    const marker = (): HTMLButtonElement => document.querySelector<HTMLButtonElement>('[data-marker]')!;
    marker().dispatchEvent(new Event('pointerenter'));
    marker().click();
    marker().dispatchEvent(new Event('pointerleave'));
    // The pin holds two photos at one coordinate, so it can only fan.
    document.querySelector<HTMLButtonElement>('[data-popup-action="split"]')!.click();
    const leaf = document.querySelector<HTMLButtonElement>('[data-marker-leaf]')!;
    leaf.dispatchEvent(new Event('pointerenter'));
    leaf.click();
    chooseSort('tier');
    // The filter change lands last, and lands while the popup is holding
    // cards, so the returned cards' own visibility is what the final state is
    // read from rather than something a later re-render would have fixed up.
    marker().dispatchEvent(new Event('pointerenter'));
    marker().click();
    expect(document.querySelectorAll('[data-popup-grid] > li').length).toBeGreaterThan(0);
    toggleTier('S');

    expect(gridOrder()).toEqual(sortPhotos(photos, 'tier').map((photo) => photoCardId(photo.slug)));
    expect(visibleOrder()).toEqual(['photo-c', 'photo-b']);
    expect(document.querySelectorAll('[data-popup-grid] > li')).toHaveLength(0);
  });
});
