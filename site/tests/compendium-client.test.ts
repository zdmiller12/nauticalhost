// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { PhotoSummary } from '../src/lib/photo-sort';

const photos: PhotoSummary[] = [
  { datetime: '2026-06-01T00:00:00.000Z', slug: 'a', tier: 'S' },
  { datetime: '2026-06-15T00:00:00.000Z', slug: 'b', tier: 'C' },
  { datetime: '2026-05-20T00:00:00.000Z', slug: 'c', tier: 'B' },
];

// Server-rendered in the default (date) order.
function renderMarkup(): void {
  document.body.innerHTML = `
    <script type="application/json" id="photo-data">${JSON.stringify(photos)}</script>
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
    <p id="browse-count"></p>
    <ul id="photo-grid">
      <li id="photo-b"><a data-photo-link="b" href="/compendium/photos/b">b</a></li>
      <li id="photo-a"><a data-photo-link="a" href="/compendium/photos/a">a</a></li>
      <li id="photo-c"><a data-photo-link="c" href="/compendium/photos/c">c</a></li>
    </ul>
  `;
}

async function loadModule(): Promise<void> {
  vi.resetModules();
  await import('../src/scripts/compendium-client');
}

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
      <p id="browse-count"></p>
      <ul id="photo-grid">
        <li id="photo-a"><a data-photo-link="a" href="/compendium/photos/a">a</a></li>
      </ul>
    `;
    await loadModule();

    expect(visibleOrder()).toEqual(['photo-a']);
    expect(count()).toBe('3 of 3 photos');
  });
});
