// @vitest-environment happy-dom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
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

// Stage and popup boxes, the two measurements placement needs. happy-dom
// reports 0 for every box, so a test that cares about placement states them;
// one that does not leaves them at 0, which placePopup reads as "unknown" and
// so places at the plain anchor offset.
function stubBoxes(stage: { height: number; width: number }, popup: { height: number; width: number }): void {
  const stageEl = document.querySelector('[data-map-stage]')!;
  Object.defineProperty(stageEl, 'clientWidth', { configurable: true, value: stage.width });
  Object.defineProperty(stageEl, 'clientHeight', { configurable: true, value: stage.height });
  const popupEl = document.querySelector('[data-map-popup]')!;
  Object.defineProperty(popupEl, 'offsetWidth', { configurable: true, value: popup.width });
  Object.defineProperty(popupEl, 'offsetHeight', { configurable: true, value: popup.height });
}

function mount(): MapPopup {
  document.body.innerHTML = `
    <div data-compendium-map>
     <div data-map-stage>
      <div data-map-popup hidden>
        <p data-popup-label></p>
        <p data-popup-count></p>
        <button data-popup-action="close"></button>
        <button data-popup-action="split" hidden></button>
        <ul data-popup-grid></ul>
      </div>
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

// happy-dom supplies a ResizeObserver that never fires, since it has no
// layout to observe. This stands in for it so a test can say "the box just
// grew" -- which in a browser is what an image finishing its download does.
let fireResize: () => void = () => {};
let disconnects = 0;

beforeEach(() => {
  disconnects = 0;
  fireResize = () => {};
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        fireResize = callback;
      }
      disconnect(): void {
        disconnects += 1;
      }
      observe(): void {}
      unobserve(): void {}
    }
  );
});

afterEach(() => {
  popup?.destroy();
  popup = null;
  vi.unstubAllGlobals();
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

  it('returns null when the stage is absent, since placement cannot be bounded without it', () => {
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
    expect(
      createMapPopup(document.querySelector<HTMLElement>('[data-compendium-map]')!, {
        adopt: () => {},
        onOpenCluster: () => {},
        release: () => {},
      })
    ).toBeNull();
  });

  it('flips the popup to the near side of an anchor in the stage corner', () => {
    const map = mount();
    stubBoxes({ height: 448, width: 768 }, { height: 240, width: 224 });

    map.show(selection(['a'], false, { x: 700, y: 400 }), 'corner');

    // Placed down-right it would overrun both edges of an overflow-hidden
    // stage, which hides it rather than letting it spill.
    expect(el('[data-map-popup]').style.left).toBe(`${700 - 34 - 224}px`);
    expect(el('[data-map-popup]').style.top).toBe(`${400 - 34 - 240}px`);
  });

  it('re-places a popup repositioned onto the same cluster', () => {
    const map = mount();
    stubBoxes({ height: 448, width: 768 }, { height: 240, width: 224 });

    map.show(selection(['a', 'b'], false, { x: 100, y: 100 }), 'middle');
    // Same slugs, so this takes the reposition-in-place path rather than
    // re-adopting -- which must still respect the stage's edges.
    map.show(selection(['b', 'a'], false, { x: 700, y: 400 }), 'middle');

    expect(el('[data-map-popup]').style.left).toBe(`${700 - 34 - 224}px`);
    expect(el('[data-map-popup]').style.top).toBe(`${400 - 34 - 240}px`);
  });

  it('re-places the popup when its box grows after opening', () => {
    const map = mount();
    // What a browser reports while the borrowed cards' images are still
    // downloading: the popup is real, visible and too short.
    stubBoxes({ height: 448, width: 768 }, { height: 300, width: 224 });

    map.show(selection(['a'], false, { x: 100, y: 100 }), 'loading');
    expect(el('[data-map-popup]').style.top).toBe('134px');

    // The images land and the popup grows past what the stage can hold below
    // the anchor, so it has to be re-placed -- against the new box, not the
    // one measured a frame earlier.
    stubBoxes({ height: 448, width: 768 }, { height: 428, width: 224 });
    fireResize();

    expect(el('[data-map-popup]').style.top).toBe('20px');
  });

  it('ignores a resize while the popup is closed', () => {
    const map = mount();
    stubBoxes({ height: 448, width: 768 }, { height: 428, width: 224 });

    map.show(selection(['a'], false, { x: 100, y: 100 }), 'loading');
    map.close();
    // A valid length, since CSSOM drops anything it cannot parse.
    el('[data-map-popup]').style.top = '-1px';
    fireResize();

    expect(el('[data-map-popup]').style.top).toBe('-1px');
  });

  it('stops observing when destroyed', () => {
    const map = mount();
    map.destroy();
    expect(disconnects).toBe(1);
  });

  it('borrows at most a popup-full of cards and says so', () => {
    const map = mount();

    map.show(selection(['a', 'b', 'c', 'd', 'e', 'f'], true), 'a busy place');

    // The stage is 448px tall and a row of the 2-column mini-grid is ~153px,
    // so more than two rows is content the stage would clip away unseen.
    expect(adopted).toEqual([['a', 'b', 'c', 'd']]);
    expect(el('[data-popup-count]').textContent).toBe('Showing 4 of 6 photos here');
  });

  it('shows the whole cluster when it fits, without the subset wording', () => {
    const map = mount();

    map.show(selection(['a', 'b', 'c', 'd'], true), 'an exactly-full place');

    expect(adopted).toEqual([['a', 'b', 'c', 'd']]);
    expect(el('[data-popup-count]').textContent).toBe('4 photos here');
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
