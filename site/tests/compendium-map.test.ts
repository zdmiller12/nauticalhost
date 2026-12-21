// @vitest-environment happy-dom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { initCompendiumMap, type CompendiumMapController, type MarkerSelection } from '../src/scripts/compendium-map';
import { MAX_ZOOM } from '../src/lib/slippy-map';
import type { BrowsePhoto } from '../src/lib/photo-browse';

const STAGE = { height: 400, width: 640 };

const photo = (slug: string, latitude: number | null, longitude: number | null, datetime = '2026-01-01T00:00:00.000Z'): BrowsePhoto => ({
  datetime,
  latitude,
  longitude,
  slug,
  tier: 'C',
});

let controller: CompendiumMapController | null = null;
let selections: (MarkerSelection | null)[] = [];

function mount(): CompendiumMapController {
  document.body.innerHTML = `
    <figure data-compendium-map>
      <div data-map-stage>
        <div data-map-tiles></div>
        <div data-map-markers></div>
        <div data-map-legend>
          <ul data-legend-tiers></ul>
          <div data-legend-dates hidden>
            <div data-legend-gradient></div>
            <div data-legend-rug></div>
            <span data-legend-from></span>
            <span data-legend-to></span>
          </div>
        </div>
      </div>
      <button data-map-action="zoom-out"></button>
      <button data-map-action="zoom-in"></button>
      <button data-map-action="expand" aria-pressed="false"></button>
    </figure>
  `;
  const stageEl = document.querySelector('[data-map-stage]')!;
  Object.defineProperty(stageEl, 'clientWidth', { configurable: true, value: STAGE.width });
  Object.defineProperty(stageEl, 'clientHeight', { configurable: true, value: STAGE.height });
  selections = [];
  controller = initCompendiumMap(document.querySelector<HTMLElement>('[data-compendium-map]')!, {
    onSelect: (selection) => selections.push(selection),
  });
  return controller!;
}

const markers = () => [...document.querySelectorAll<HTMLButtonElement>('[data-map-markers] [data-marker]')];

afterEach(() => {
  controller?.destroy();
  controller = null;
});

describe('initCompendiumMap', () => {
  it('returns null when the markup is incomplete', () => {
    document.body.innerHTML = '<figure data-compendium-map></figure>';
    expect(initCompendiumMap(document.querySelector<HTMLElement>('[data-compendium-map]')!, { onSelect: () => {} })).toBeNull();
  });

  it('returns null when the stage is present but its controls are not', () => {
    document.body.innerHTML = `
      <figure data-compendium-map>
        <div data-map-stage>
          <div data-map-tiles></div>
          <div data-map-markers></div>
          <div data-map-legend>
            <ul data-legend-tiers></ul>
            <div data-legend-dates hidden>
              <div data-legend-gradient></div>
              <div data-legend-rug></div>
              <span data-legend-from></span>
              <span data-legend-to></span>
            </div>
          </div>
        </div>
      </figure>
    `;
    expect(
      initCompendiumMap(document.querySelector<HTMLElement>('[data-compendium-map]')!, { onSelect: () => {} })
    ).toBeNull();
  });

  it('draws one marker per distant photo', () => {
    const map = mount();
    map.update([photo('a', 37.16, -80.45), photo('b', 40.71, -74.0)], 'date');
    expect(markers()).toHaveLength(2);
  });

  it('skips photos that carry no location', () => {
    const map = mount();
    map.update([photo('a', 37.16, -80.45), photo('b', null, null)], 'date');
    expect(markers()).toHaveLength(1);
  });

  it('draws nothing when no photo has a location', () => {
    const map = mount();
    map.update([photo('a', null, null)], 'date');
    expect(markers()).toHaveLength(0);
  });

  it('labels a multi-member bubble with its count', () => {
    const map = mount();
    map.update([photo('a', 37.16, -80.45), photo('b', 37.16, -80.45)], 'date');
    const [bubble] = markers();
    expect(bubble.textContent).toContain('2');
  });

  it('reports the cluster behind a clicked marker instead of zooming', () => {
    const map = mount();
    map.update([photo('a', 37.16, -80.45)], 'date');
    const before = markers()[0].style.left;
    markers()[0].click();
    expect(selections).toHaveLength(1);
    expect(selections[0]?.cluster.slugs).toEqual(['a']);
    expect(markers()[0].style.left).toBe(before);
  });

  it('zooms toward a splittable cluster when it is opened', () => {
    const map = mount();
    // A third, distant photo ('c') is essential here, not incidental: with
    // only two photos, fitBounds always zooms in until they roughly fill the
    // viewport (or hits the privacy ceiling), and either way they land more
    // than CLUSTER_RADIUS apart -- a 2-photo set can never open already
    // merged. The distant photo holds the overall fit zoom down so 'a' and
    // 'b' (0.6 degrees apart) start merged, then separate on the first zoom
    // step `open` takes, which is the behavior under test.
    map.update(
      [photo('a', 37.16, -80.45), photo('b', 37.16, -79.85), photo('c', 37.16, -90.29375)],
      'date'
    );
    const bubble = markers().find((marker) => marker.textContent?.includes('2'));
    expect(bubble).toBeDefined();
    map.open({ center: { x: 0, y: 0 }, slugs: ['a', 'b'], splittable: true });
    // Separating them is the whole point: the bubble becomes two pins.
    expect(markers().length).toBeGreaterThan(2);
  });

  it('centers a splittable cluster\'s own members on the stage after opening', () => {
    const map = mount();
    // 'c' is distant so fitBounds frames below MAX_ZOOM and the 'a'/'b' pair
    // stays splittable rather than hitting the privacy ceiling.
    map.update(
      [photo('a', 37.16, -80.45), photo('b', 37.16, -79.85), photo('c', 37.16, -90.29375)],
      'date'
    );
    const bubble = markers().find((marker) => marker.dataset.markerSlugs === 'a,b' || marker.dataset.markerSlugs === 'b,a');
    expect(bubble).toBeDefined();
    bubble!.click();
    const cluster = selections.at(-1)!.cluster;
    expect(cluster.slugs.sort()).toEqual(['a', 'b']);
    expect(cluster.splittable).toBe(true);

    map.open(cluster);

    const aMarker = markers().find((marker) => marker.dataset.markerSlugs === 'a')!;
    const bMarker = markers().find((marker) => marker.dataset.markerSlugs === 'b')!;
    expect(aMarker).toBeDefined();
    expect(bMarker).toBeDefined();
    const meanX = (Number.parseFloat(aMarker.style.left) + Number.parseFloat(bMarker.style.left)) / 2;
    const meanY = (Number.parseFloat(aMarker.style.top) + Number.parseFloat(bMarker.style.top)) / 2;
    expect(meanX).toBeCloseTo(STAGE.width / 2, 0);
    expect(meanY).toBeCloseTo(STAGE.height / 2, 0);
  });

  it('fans an unsplittable cluster into one leaf per member', () => {
    const map = mount();
    const stacked = [photo('a', 37.16, -80.45), photo('b', 37.16, -80.45), photo('c', 37.16, -80.45)];
    map.update(stacked, 'date');
    map.open({ center: { x: 0, y: 0 }, slugs: ['a', 'b', 'c'], splittable: false });
    const leaves = [...document.querySelectorAll('[data-marker-leaf]')];
    expect(leaves).toHaveLength(3);
  });

  it('reports a single photo when a fanned leaf is clicked', () => {
    const map = mount();
    map.update([photo('a', 37.16, -80.45), photo('b', 37.16, -80.45)], 'date');
    map.open({ center: { x: 0, y: 0 }, slugs: ['a', 'b'], splittable: false });
    document.querySelector<HTMLButtonElement>('[data-marker-leaf]')!.click();
    expect(selections.at(-1)?.cluster.slugs).toHaveLength(1);
  });

  it('clears the fan when the filtered set changes', () => {
    const map = mount();
    map.update([photo('a', 37.16, -80.45), photo('b', 37.16, -80.45)], 'date');
    map.open({ center: { x: 0, y: 0 }, slugs: ['a', 'b'], splittable: false });
    expect(document.querySelectorAll('[data-marker-leaf]').length).toBeGreaterThan(0);
    map.update([photo('a', 37.16, -80.45)], 'date');
    expect(document.querySelectorAll('[data-marker-leaf]')).toHaveLength(0);
  });

  it('reports no selection when the map itself is clicked', () => {
    const map = mount();
    map.update([photo('a', 37.16, -80.45)], 'date');
    document.querySelector<HTMLElement>('[data-map-stage]')!.click();
    expect(selections.at(-1)).toBeNull();
  });

  it('ignores a click that bubbles up from the popup', () => {
    const map = mount();
    map.update([photo('a', 37.16, -80.45)], 'date');
    const stageEl = document.querySelector<HTMLElement>('[data-map-stage]')!;
    const popup = document.createElement('div');
    popup.setAttribute('data-map-popup', '');
    const button = document.createElement('button');
    popup.append(button);
    stageEl.append(popup);
    button.click();
    expect(selections).toHaveLength(0);
  });

  it('renders the tier legend for the tier scale', () => {
    const map = mount();
    map.update([photo('a', 37.16, -80.45)], 'tier');
    expect(document.querySelectorAll('[data-legend-tiers] li')).toHaveLength(1);
    expect(document.querySelector<HTMLElement>('[data-legend-dates]')!.hidden).toBe(true);
  });

  it('renders the date gradient and a rug mark per photo for the date scale', () => {
    const map = mount();
    map.update(
      [photo('a', 37.16, -80.45, '2025-09-13T00:00:00.000Z'), photo('b', 40.71, -74.0, '2026-08-30T00:00:00.000Z')],
      'date'
    );
    expect(document.querySelector<HTMLElement>('[data-legend-dates]')!.hidden).toBe(false);
    expect(document.querySelectorAll('[data-legend-rug] span')).toHaveLength(2);
    expect(document.querySelector<HTMLElement>('[data-legend-from]')!.textContent).toBe('2025-09-13');
    expect(document.querySelector<HTMLElement>('[data-legend-gradient]')!.style.background).toContain('linear-gradient');
  });

  it('hides the legend entirely when nothing is located', () => {
    const map = mount();
    map.update([], 'date');
    expect(document.querySelector<HTMLElement>('[data-map-legend]')!.hidden).toBe(true);
  });

  it('frames the located photos on the first update', () => {
    const map = mount();
    map.update([photo('a', 37.16, -80.45), photo('b', 37.51, -80.98)], 'date');
    // Both markers land inside the stage, which is what fitBounds promises.
    for (const marker of markers()) {
      expect(Number.parseFloat(marker.style.left)).toBeGreaterThanOrEqual(0);
      expect(Number.parseFloat(marker.style.left)).toBeLessThanOrEqual(STAGE.width);
    }
  });

  it('releases its listeners on destroy', () => {
    const map = mount();
    map.update([photo('a', 37.16, -80.45)], 'date');
    map.destroy();
    controller = null;
    expect(() => window.dispatchEvent(new Event('resize'))).not.toThrow();
  });
});
