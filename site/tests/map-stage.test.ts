// @vitest-environment happy-dom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createMapStage, type MapStage } from '../src/scripts/map-stage';
import { DEFAULT_ZOOM, MAX_ZOOM, TILE_SIZE, project } from '../src/lib/slippy-map';

const HOME = { latitude: 37.16, longitude: -80.45 };
const STAGE = { height: 400, width: 640 };

let renders = 0;
let stage: MapStage | null = null;

function mount(): MapStage {
  document.body.innerHTML = `
    <div data-test-map>
      <div data-map-stage><div data-map-tiles></div></div>
      <button data-map-action="zoom-out"></button>
      <button data-map-action="zoom-in"></button>
      <button data-map-action="expand" aria-pressed="false"></button>
    </div>
  `;
  const stageEl = document.querySelector('[data-map-stage]')!;
  Object.defineProperty(stageEl, 'clientWidth', { configurable: true, value: STAGE.width });
  Object.defineProperty(stageEl, 'clientHeight', { configurable: true, value: STAGE.height });
  renders = 0;
  const created = createMapStage(document.querySelector<HTMLElement>('[data-test-map]')!, {
    home: () => ({ center: project(HOME, DEFAULT_ZOOM), zoom: DEFAULT_ZOOM }),
    onRender: () => {
      renders += 1;
    },
  });
  stage = created;
  return created!;
}

afterEach(() => {
  stage?.destroy();
  stage = null;
});

describe('moveTo', () => {
  it('moves the center and zoom together and re-renders', () => {
    const map = mount();
    const target = project({ latitude: 40.71, longitude: -74.0 }, 10);
    map.moveTo(target, 10);
    expect(map.zoom()).toBe(10);
    expect(map.center().x).toBeCloseTo(target.x, 6);
  });

  it('clamps a zoom past the privacy ceiling', () => {
    const map = mount();
    map.moveTo(project(HOME, MAX_ZOOM), MAX_ZOOM + 3);
    expect(map.zoom()).toBe(MAX_ZOOM);
  });
});

describe('toStage', () => {
  it('puts the center of the map at the center of the stage', () => {
    const map = mount();
    expect(map.toStage(map.center())).toEqual({ x: STAGE.width / 2, y: STAGE.height / 2 });
  });

  it('offsets a point east of center to the right of the stage center', () => {
    const map = mount();
    const east = { x: map.center().x + TILE_SIZE, y: map.center().y };
    expect(map.toStage(east).x).toBe(STAGE.width / 2 + TILE_SIZE);
  });
});

describe('render', () => {
  it('redraws on demand and calls back into the overlay', () => {
    const map = mount();
    // Creating the stage renders once; render() is the consumer's way to ask
    // for another without changing the center or zoom.
    expect(renders).toBe(1);
    map.render();
    expect(renders).toBe(2);
    expect(map.zoom()).toBe(DEFAULT_ZOOM);
  });
});

describe('pointer capture', () => {
  // happy-dom's getBoundingClientRect is all zeros, so client coords are stage coords.
  const stageEl = () => document.querySelector<HTMLElement>('[data-map-stage]')!;
  const pointer = (type: string, pointerId: number, clientX: number, clientY: number) =>
    stageEl().dispatchEvent(new PointerEvent(type, { bubbles: true, clientX, clientY, pointerId }));

  it('does not capture a press that never moves', () => {
    mount();
    const spy = vi.spyOn(stageEl(), 'setPointerCapture');
    pointer('pointerdown', 1, 100, 100);
    pointer('pointerup', 1, 100, 100);
    expect(spy).not.toHaveBeenCalled();
  });

  it('does not capture or pan movement below the drag threshold', () => {
    const map = mount();
    const before = map.center();
    const rendersBefore = renders;
    const spy = vi.spyOn(stageEl(), 'setPointerCapture');
    pointer('pointerdown', 1, 100, 100);
    pointer('pointermove', 1, 102, 100);
    expect(spy).not.toHaveBeenCalled();
    expect(map.center()).toEqual(before);
    expect(renders).toBe(rendersBefore);
  });

  it('captures once movement crosses the drag threshold, and not again on further moves', () => {
    mount();
    const spy = vi.spyOn(stageEl(), 'setPointerCapture');
    pointer('pointerdown', 1, 100, 100);
    pointer('pointermove', 1, 110, 100);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(1);
    pointer('pointermove', 1, 120, 100);
    pointer('pointermove', 1, 130, 100);
    expect(spy).toHaveBeenCalledTimes(1);
    pointer('pointerup', 1, 130, 100);
  });

  it('pans once movement crosses the threshold, and keeps panning on later small moves', () => {
    const map = mount();
    const before = map.center();
    pointer('pointerdown', 1, 100, 100);
    pointer('pointermove', 1, 110, 100);
    const afterCross = map.center();
    expect(afterCross.x).not.toBe(before.x);

    // A later move smaller than the threshold still pans: the gesture is
    // already a drag, so there is no re-arming of the threshold mid-gesture.
    pointer('pointermove', 1, 111, 100);
    expect(map.center().x).not.toBe(afterCross.x);
    pointer('pointerup', 1, 111, 100);
  });

  it('releases the captured pointer id, so the next gesture starts uncaptured', () => {
    mount();
    const spy = vi.spyOn(stageEl(), 'setPointerCapture');
    pointer('pointerdown', 1, 100, 100);
    pointer('pointermove', 1, 110, 100);
    pointer('pointerup', 1, 110, 100);
    expect(spy).toHaveBeenCalledTimes(1);

    pointer('pointerdown', 1, 200, 200);
    pointer('pointermove', 1, 210, 200);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('starts a fresh gesture uncaptured after release, so a small move does not pan', () => {
    const map = mount();
    pointer('pointerdown', 1, 100, 100);
    pointer('pointermove', 1, 110, 100);
    pointer('pointerup', 1, 110, 100);

    const before = map.center();
    const spy = vi.spyOn(stageEl(), 'setPointerCapture');
    pointer('pointerdown', 1, 200, 200);
    pointer('pointermove', 1, 202, 200);
    expect(spy).not.toHaveBeenCalled();
    expect(map.center()).toEqual(before);
  });
});

describe('the stage as a scroll container', () => {
  it('undoes any scroll of itself, since the map pans rather than scrolls', () => {
    mount();
    const stageEl = document.querySelector<HTMLElement>('[data-map-stage]')!;

    // Markers sit outside the stage's box whenever the map is panned, which
    // makes an overflow-hidden stage genuinely scrollable even though it shows
    // no scrollbar: focusing an off-view marker button, or an automation
    // reaching for one, scrolls the whole map's contents and nothing scrolls
    // them back. The clip rectangle has to stay put.
    stageEl.scrollTop = 159;
    stageEl.scrollLeft = 234;
    stageEl.dispatchEvent(new Event('scroll'));

    expect(stageEl.scrollTop).toBe(0);
    expect(stageEl.scrollLeft).toBe(0);
  });
});
