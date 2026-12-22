// @vitest-environment happy-dom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { initPhotoMap } from '../src/scripts/photo-map';
import { DEFAULT_ZOOM, MAX_ZOOM, MIN_ZOOM, TILE_SIZE, project } from '../src/lib/slippy-map';

// A 640x192 inline stage over the privacy-rounded coordinates of a real photo.
const LOCATION = { latitude: 37.16, longitude: -80.45 };
const STAGE = { height: 192, width: 640 };

let teardown: (() => void) | null = null;

function renderMap(tiles?: string): HTMLElement {
  document.body.innerHTML = `
    <figure
      data-photo-map
      data-latitude="${LOCATION.latitude}"
      data-longitude="${LOCATION.longitude}"
      ${tiles ? `data-tiles="${tiles}"` : ''}
    >
      <div>
        <div data-map-stage>
          <div data-map-tiles></div>
          <div data-map-pin></div>
        </div>
        <button data-map-action="zoom-out"></button>
        <button data-map-action="zoom-in"></button>
        <button data-map-action="expand" aria-pressed="false" aria-label="Open full map"></button>
      </div>
    </figure>
  `;
  const stage = document.querySelector('[data-map-stage]')!;
  Object.defineProperty(stage, 'clientWidth', { configurable: true, value: STAGE.width });
  Object.defineProperty(stage, 'clientHeight', { configurable: true, value: STAGE.height });
  return document.querySelector<HTMLElement>('[data-photo-map]')!;
}

function start(tiles?: string): HTMLElement {
  const root = renderMap(tiles);
  teardown = initPhotoMap(root);
  return root;
}

afterEach(() => {
  teardown?.();
  teardown = null;
  document.documentElement.style.overflow = '';
});

const q = <T extends Element>(selector: string): T => document.querySelector<T>(selector)!;
const root = () => q<HTMLElement>('[data-photo-map]');
const stage = () => q<HTMLElement>('[data-map-stage]');
const pin = () => q<HTMLElement>('[data-map-pin]');
const button = (action: string) => q<HTMLButtonElement>(`[data-map-action="${action}"]`);
const images = () => [...document.querySelectorAll<HTMLImageElement>('[data-map-tiles] img')];
const sources = () => images().map((image) => image.getAttribute('src')!);
const pinAt = () => ({ left: pin().style.left, top: pin().style.top });

// happy-dom's getBoundingClientRect is all zeros, so client coords are stage coords.
const pointer = (type: string, pointerId: number, clientX: number, clientY: number) =>
  stage().dispatchEvent(new PointerEvent(type, { bubbles: true, clientX, clientY, pointerId }));

const drag = (from: { x: number; y: number }, to: { x: number; y: number }) => {
  pointer('pointerdown', 1, from.x, from.y);
  pointer('pointermove', 1, to.x, to.y);
  pointer('pointerup', 1, to.x, to.y);
};

function key(name: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { cancelable: true, key: name });
  window.dispatchEvent(event);
  return event;
}

function wheel(deltaY: number): WheelEvent {
  const event = new WheelEvent('wheel', { cancelable: true, deltaY });
  Object.defineProperties(event, { clientX: { value: 320 }, clientY: { value: 96 } });
  stage().dispatchEvent(event);
  return event;
}

/** The zoom level every rendered tile URL agrees on. */
function renderedZoom(): number {
  const zooms = new Set(sources().map((src) => Number(/\/(\d+)\/\d+\/\d+\.png$/.exec(src)![1])));
  expect(zooms.size).toBe(1);
  return [...zooms][0];
}

describe('initPhotoMap', () => {
  it('returns a no-op teardown when the markup is incomplete', () => {
    document.body.innerHTML = '<figure data-photo-map></figure>';
    const stop = initPhotoMap(document.querySelector<HTMLElement>('[data-photo-map]')!);
    expect(stop).toBeTypeOf('function');
    expect(() => stop()).not.toThrow();
  });

  it('returns a no-op teardown when the pin is the only thing present', () => {
    document.body.innerHTML = '<figure data-photo-map><div data-map-pin></div></figure>';
    const stop = initPhotoMap(document.querySelector<HTMLElement>('[data-photo-map]')!);
    expect(stop).toBeTypeOf('function');
    expect(() => stop()).not.toThrow();
  });

  it('covers the stage with OpenStreetMap tiles at the default zoom', () => {
    start();
    expect(images().length).toBeGreaterThan(1);
    for (const src of sources()) expect(src).toMatch(/^https:\/\/tile\.openstreetmap\.org\/13\/\d+\/\d+\.png$/);
    expect(renderedZoom()).toBe(DEFAULT_ZOOM);
  });

  it('includes the tile the photo was taken on', () => {
    start();
    const { x, y } = project(LOCATION, DEFAULT_ZOOM);
    const expected = `https://tile.openstreetmap.org/${DEFAULT_ZOOM}/${Math.floor(x / TILE_SIZE)}/${Math.floor(y / TILE_SIZE)}.png`;
    expect(sources()).toContain(expected);
  });

  it('swaps tile hosts through a single data attribute', () => {
    start('https://example.test/{z}/{x}/{y}@2x.webp');
    for (const src of sources()) expect(src).toMatch(/^https:\/\/example\.test\/13\/\d+\/\d+@2x\.webp$/);
  });

  it('pins the photo location at the center of the stage', () => {
    start();
    expect(pinAt()).toEqual({ left: '320px', top: '96px' });
  });

  // A 192px-tall map that swallowed vertical swipes would trap the page scroll
  // on a phone, so inline it only claims horizontal drags.
  it('leaves vertical touch scrolling to the page until expanded', () => {
    start();
    expect(stage().style.touchAction).toBe('pan-y');
    button('expand').click();
    expect(stage().style.touchAction).toBe('none');
  });

  it('pans with a drag, carrying the pin along', () => {
    start();
    drag({ x: 100, y: 100 }, { x: 60, y: 130 });
    expect(pinAt()).toEqual({ left: '280px', top: '126px' });
  });

  it('ignores pointer movement that never started on the stage', () => {
    start();
    pointer('pointermove', 9, 10, 10);
    expect(pinAt()).toEqual({ left: '320px', top: '96px' });
  });

  it('stops panning after the pointer is cancelled', () => {
    start();
    pointer('pointerdown', 1, 100, 100);
    pointer('pointercancel', 1, 100, 100);
    pointer('pointermove', 1, 50, 100);
    expect(pinAt()).toEqual({ left: '320px', top: '96px' });
  });

  it('reuses the tile elements that stay on screen across a pan', () => {
    start();
    const before = new Map(images().map((image) => [image.getAttribute('src')!, image]));
    drag({ x: 100, y: 100 }, { x: 90, y: 100 });
    const shared = sources().filter((src) => before.has(src));
    expect(shared.length).toBeGreaterThan(0);
    for (const src of shared) {
      expect(images().find((image) => image.getAttribute('src') === src)).toBe(before.get(src));
    }
  });

  it('drops tiles that a long pan pushed off screen', () => {
    start();
    const before = new Set(sources());
    drag({ x: 1000, y: 100 }, { x: 0, y: 100 });
    expect(sources().some((src) => !before.has(src))).toBe(true);
    expect([...before].some((src) => !sources().includes(src))).toBe(true);
  });

  it('zooms in and out with the buttons', () => {
    start();
    button('zoom-in').click();
    expect(renderedZoom()).toBe(DEFAULT_ZOOM + 1);
    button('zoom-out').click();
    expect(renderedZoom()).toBe(DEFAULT_ZOOM);
  });

  it('caps zoom at the privacy ceiling so coordinates are never over-read', () => {
    start();
    for (let i = 0; i < 5; i++) button('zoom-in').click();
    expect(renderedZoom()).toBe(MAX_ZOOM);
    expect(button('zoom-in').disabled).toBe(true);
  });

  it('stops zooming out at the minimum', () => {
    start();
    for (let i = 0; i < 20; i++) button('zoom-out').click();
    expect(renderedZoom()).toBe(MIN_ZOOM);
    expect(button('zoom-out').disabled).toBe(true);
  });

  it('leaves the page scroll alone until the map is expanded', () => {
    start();
    expect(wheel(-100).defaultPrevented).toBe(false);
    expect(renderedZoom()).toBe(DEFAULT_ZOOM);
  });

  it('zooms with the wheel once expanded', () => {
    start();
    button('expand').click();
    expect(wheel(-100).defaultPrevented).toBe(true);
    expect(renderedZoom()).toBe(DEFAULT_ZOOM + 1);
    wheel(100);
    expect(renderedZoom()).toBe(DEFAULT_ZOOM);
  });

  it('zooms in on a double click', () => {
    start();
    const event = new MouseEvent('dblclick', { bubbles: true, cancelable: true });
    Object.defineProperties(event, { clientX: { value: 400 }, clientY: { value: 60 } });
    stage().dispatchEvent(event);
    expect(renderedZoom()).toBe(DEFAULT_ZOOM + 1);
  });

  it('zooms a step for every doubling of a pinch', () => {
    start();
    pointer('pointerdown', 1, 220, 96);
    pointer('pointerdown', 2, 420, 96);
    pointer('pointermove', 2, 620, 96);
    expect(renderedZoom()).toBe(DEFAULT_ZOOM + 1);
    pointer('pointerup', 1, 220, 96);
    pointer('pointerup', 2, 620, 96);
  });

  it('keeps pinching when a third finger lifts off', () => {
    start();
    pointer('pointerdown', 1, 220, 96);
    pointer('pointerdown', 2, 420, 96);
    pointer('pointerdown', 3, 300, 96);
    pointer('pointerup', 3, 300, 96);

    // Two fingers are still down, so this is the pinch continuing -- not a pan.
    pointer('pointermove', 2, 620, 96);

    expect(renderedZoom()).toBe(DEFAULT_ZOOM + 1);
    pointer('pointerup', 1, 220, 96);
    pointer('pointerup', 2, 620, 96);
  });

  it('expands to a full-window overlay and locks the page scroll', () => {
    start();
    button('expand').click();
    expect(root().hasAttribute('data-expanded')).toBe(true);
    expect(button('expand').getAttribute('aria-pressed')).toBe('true');
    expect(button('expand').getAttribute('aria-label')).toBe('Close full map');
    expect(document.documentElement.style.overflow).toBe('hidden');
  });

  it('closes the full view with Escape and restores the page scroll', () => {
    start();
    button('expand').click();
    expect(key('Escape').defaultPrevented).toBe(true);
    expect(root().hasAttribute('data-expanded')).toBe(false);
    expect(document.documentElement.style.overflow).toBe('');
  });

  it('claims the keyboard only while expanded', () => {
    start();
    expect(key('Escape').defaultPrevented).toBe(false);
    expect(key('ArrowLeft').defaultPrevented).toBe(false);
    expect(pinAt()).toEqual({ left: '320px', top: '96px' });
  });

  it('ignores keys it has no action for', () => {
    start();
    button('expand').click();
    expect(key('q').defaultPrevented).toBe(false);
  });

  it('pans with the arrow keys when expanded', () => {
    start();
    button('expand').click();
    const before = pinAt();
    key('ArrowRight');
    expect(pinAt().left).not.toBe(before.left);
    key('ArrowLeft');
    expect(pinAt().left).toBe(before.left);
    key('ArrowDown');
    expect(pinAt().top).not.toBe(before.top);
    key('ArrowUp');
    expect(pinAt().top).toBe(before.top);
  });

  it('zooms with the keyboard and recenters on the photo with 0', () => {
    start();
    button('expand').click();
    key('+');
    expect(renderedZoom()).toBe(DEFAULT_ZOOM + 1);
    key('-');
    expect(renderedZoom()).toBe(DEFAULT_ZOOM);
    key('=');
    expect(renderedZoom()).toBe(DEFAULT_ZOOM + 1);
    drag({ x: 100, y: 100 }, { x: 40, y: 100 });
    key('0');
    expect(renderedZoom()).toBe(DEFAULT_ZOOM);
    expect(pinAt()).toEqual({ left: '320px', top: '96px' });
  });

  // The buttons go disabled at the limits, but the keyboard reaches past them.
  it('holds still when asked to zoom past a limit', () => {
    start();
    button('expand').click();
    key('+');
    key('+');
    expect(renderedZoom()).toBe(MAX_ZOOM);
  });

  it('re-renders when the stage is resized', () => {
    start();
    const before = images().length;
    Object.defineProperty(stage(), 'clientWidth', { configurable: true, value: 1600 });
    window.dispatchEvent(new Event('resize'));
    expect(images().length).toBeGreaterThan(before);
  });

  it('releases its global listeners on teardown', () => {
    start();
    button('expand').click();
    teardown!();
    teardown = null;
    expect(key('Escape').defaultPrevented).toBe(false);
    expect(root().hasAttribute('data-expanded')).toBe(true);
  });
});

describe('photo-map module', () => {
  it('initializes every map on the page when loaded', async () => {
    renderMap();
    vi.resetModules();
    await import('../src/scripts/photo-map');
    expect(images().length).toBeGreaterThan(1);
  });
});
