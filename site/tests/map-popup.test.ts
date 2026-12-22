// @vitest-environment happy-dom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createMapPopup, type MapPopup } from '../src/scripts/map-popup';
import type { Cluster } from '../src/lib/map-clusters';

const selection = (slugs: string[], splittable: boolean, anchor = { x: 100, y: 120 }) => ({
  anchor,
  cluster: { center: { x: 0, y: 0 }, slugs, splittable, zoom: 10 } satisfies Cluster,
});

let popup: MapPopup | null = null;
let adopted: string[][] = [];
let released = 0;
let opened: Cluster[] = [];

function mount(): MapPopup {
  document.body.innerHTML = `
    <div data-compendium-map>
      <div data-map-popup hidden>
        <p data-popup-label></p>
        <p data-popup-count></p>
        <button data-popup-action="close"></button>
        <button data-popup-action="split" hidden></button>
        <ul data-popup-grid></ul>
      </div>
    </div>
  `;
  adopted = [];
  released = 0;
  opened = [];
  popup = createMapPopup(document.querySelector<HTMLElement>('[data-compendium-map]')!, {
    adopt: (slugs) => adopted.push(slugs),
    onOpenCluster: (cluster) => opened.push(cluster),
    release: () => { released += 1; },
  });
  return popup!;
}

const el = (selector: string) => document.querySelector<HTMLElement>(selector)!;

afterEach(() => {
  popup?.destroy();
  popup = null;
});

describe('createMapPopup', () => {
  it('returns null when the popup markup is absent', () => {
    document.body.innerHTML = '<div data-compendium-map></div>';
    expect(createMapPopup(document.querySelector<HTMLElement>('[data-compendium-map]')!, {
      adopt: () => {},
      onOpenCluster: () => {},
      release: () => {},
    })).toBeNull();
  });

  it('shows the place label and the photo count', () => {
    const map = mount();
    map.show(selection(['a', 'b'], false), '37.16° N, 80.45° W');
    expect(el('[data-map-popup]').hidden).toBe(false);
    expect(el('[data-popup-label]').textContent).toBe('37.16° N, 80.45° W');
    expect(el('[data-popup-count]').textContent).toBe('2 photos here');
  });

  it('borrows the cluster’s cards into its own grid', () => {
    const map = mount();
    map.show(selection(['a', 'b'], false), 'anywhere');
    expect(adopted).toEqual([['a', 'b']]);
  });

  it('returns the borrowed cards before borrowing the next pin’s', () => {
    const map = mount();
    map.show(selection(['a'], false), 'first');
    map.show(selection(['b'], false), 'second');
    // close() is unconditional and idempotent, so the second show()'s own
    // call to close() releases too, even though nothing new was borrowed in
    // between. Two shows means two releases.
    expect(released).toBe(2);
    expect(adopted).toEqual([['a'], ['b']]);
  });

  it('offers zooming in when the cluster can be separated', () => {
    const map = mount();
    map.show(selection(['a', 'b'], true), 'anywhere');
    const split = el('[data-popup-action="split"]');
    expect(split.hidden).toBe(false);
    expect(split.textContent).toBe('Zoom in to separate');
  });

  it('offers fanning out when it cannot', () => {
    const map = mount();
    map.show(selection(['a', 'b'], false), 'anywhere');
    expect(el('[data-popup-action="split"]').textContent).toBe('Fan out');
  });

  it('offers no cluster action for a single photo', () => {
    const map = mount();
    map.show(selection(['a'], false), 'anywhere');
    expect(el('[data-popup-action="split"]').hidden).toBe(true);
    expect(el('[data-popup-count]').textContent).toBe('1 photo here');
  });

  it('hands the cluster back when the action is used', () => {
    const map = mount();
    map.show(selection(['a', 'b'], true), 'anywhere');
    el('[data-popup-action="split"]').click();
    expect(opened).toHaveLength(1);
    expect(opened[0].splittable).toBe(true);
  });

  it('closes on the × and returns the cards', () => {
    const map = mount();
    map.show(selection(['a'], false), 'anywhere');
    el('[data-popup-action="close"]').click();
    expect(el('[data-map-popup]').hidden).toBe(true);
    // show() itself releases unconditionally (nothing was borrowed yet, but
    // close() is unconditional), then the × click releases again.
    expect(released).toBe(2);
  });

  it('closes on Escape', () => {
    const map = mount();
    map.show(selection(['a'], false), 'anywhere');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(el('[data-map-popup]').hidden).toBe(true);
  });

  it('ignores other keys', () => {
    const map = mount();
    map.show(selection(['a'], false), 'anywhere');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(el('[data-map-popup]').hidden).toBe(false);
  });

  it('returns the cards even when closed twice, so the grid is never left short', () => {
    const map = mount();
    map.show(selection(['a'], false), 'anywhere');
    map.close();
    map.close();
    // Three unconditional close() invocations in this sequence: the one
    // inside show(), and the two explicit calls.
    expect(released).toBe(3);
    expect(el('[data-map-popup]').hidden).toBe(true);
  });

  it('places itself beside the marker it belongs to, offset clear of its radius', () => {
    const map = mount();
    map.show(selection(['a'], false), 'anywhere');
    expect(el('[data-map-popup]').style.left).toBe('134px');
    expect(el('[data-map-popup]').style.top).toBe('154px');
  });

  it('stays pointer-transparent while unfrozen, so it cannot steal the marker’s hover', () => {
    const map = mount();
    map.show(selection(['a'], false), 'anywhere');
    expect(el('[data-map-popup]').style.pointerEvents).toBe('none');
  });

  it('becomes interactive once frozen, so the cards inside are clickable', () => {
    const map = mount();
    map.show(selection(['a'], false), 'anywhere');
    map.freeze();
    expect(el('[data-map-popup]').style.pointerEvents).toBe('auto');
  });

  it('returns to pointer-transparent on close, so the next hover-show starts transparent', () => {
    const map = mount();
    map.show(selection(['a'], false), 'anywhere');
    map.freeze();
    map.close();
    expect(el('[data-map-popup]').style.pointerEvents).toBe('none');
  });

  // `data-frozen` is what CompendiumMap.astro styles, so a hovering popup and
  // a pinned one are visually distinguishable. It must track `isFrozen()`
  // exactly — a stale attribute would claim the popup is pinned when the next
  // pointer move will dismiss it.
  it('carries no frozen marker while it is only following the pointer', () => {
    const map = mount();
    map.show(selection(['a'], false), 'anywhere');
    expect(el('[data-map-popup]').hasAttribute('data-frozen')).toBe(false);
  });

  it('marks itself frozen for styling once pinned', () => {
    const map = mount();
    map.show(selection(['a'], false), 'anywhere');
    map.freeze();
    expect(el('[data-map-popup]').hasAttribute('data-frozen')).toBe(true);
  });

  it('drops the frozen marker on close, and on a show() for a different pin', () => {
    const map = mount();
    map.show(selection(['a'], false), 'first');
    map.freeze();
    map.close();
    expect(el('[data-map-popup]').hasAttribute('data-frozen')).toBe(false);

    map.show(selection(['a'], false), 'first');
    map.freeze();
    map.show(selection(['b'], false), 'second');
    expect(el('[data-map-popup]').hasAttribute('data-frozen')).toBe(false);
  });

  it('releases its listeners on destroy', () => {
    const map = mount();
    map.destroy();
    popup = null;
    expect(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))).not.toThrow();
  });

  it('starts unfrozen', () => {
    const map = mount();
    expect(map.isFrozen()).toBe(false);
  });

  it('freezes on request and unfreezes on close', () => {
    const map = mount();
    map.show(selection(['a'], false), 'anywhere');
    map.freeze();
    expect(map.isFrozen()).toBe(true);
    map.close();
    expect(map.isFrozen()).toBe(false);
  });

  it('unfreezes again on the next show(), since a new pin starts unfrozen', () => {
    const map = mount();
    map.show(selection(['a'], false), 'first');
    map.freeze();
    map.show(selection(['b'], false), 'second');
    expect(map.isFrozen()).toBe(false);
  });

  it('repositions in place for the same cluster instead of releasing and re-adopting, applying the same offset', () => {
    const map = mount();
    map.show(selection(['a', 'b'], false, { x: 10, y: 10 }), 'anywhere');
    map.show(selection(['b', 'a'], false, { x: 50, y: 60 }), 'anywhere');
    expect(released).toBe(1);
    expect(adopted).toEqual([['a', 'b']]);
    expect(el('[data-map-popup]').style.left).toBe('84px');
    expect(el('[data-map-popup]').style.top).toBe('94px');
  });

  it('does not reposition in place when the popup is not currently open', () => {
    const map = mount();
    map.show(selection(['a'], false), 'first');
    map.close();
    map.show(selection(['a'], false), 'second');
    expect(released).toBe(3);
  });
});
