import {
  DEFAULT_ZOOM,
  MAX_ZOOM,
  MIN_ZOOM,
  OPENSTREETMAP,
  clampCenter,
  clampZoom,
  project,
  rescale,
  screenOffset,
  tileRange,
  tileUrl,
  type LatLon,
} from '../lib/slippy-map';
import type { Point } from '../lib/zoom';

const KEYBOARD_PAN = 80;

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Wires up one `[data-photo-map]`: drag to pan, wheel/pinch/double-click/
 * keyboard/buttons to zoom, and a click to expand to the full window, matching
 * the photo viewer it sits below. Returns a teardown for the global listeners.
 *
 * The center is held in *world pixels* rather than as a latitude/longitude.
 * World pixels do not depend on the stage's size, so a resize or an expand
 * needs no re-derivation, and panning stays exact instead of drifting through
 * a projection round trip on every pointer move.
 */
export function initPhotoMap(root: HTMLElement): () => void {
  const stage = root.querySelector<HTMLElement>('[data-map-stage]');
  const field = root.querySelector<HTMLElement>('[data-map-tiles]');
  const pin = root.querySelector<HTMLElement>('[data-map-pin]');
  const button = (action: string) => root.querySelector<HTMLButtonElement>(`[data-map-action="${action}"]`);
  const zoomInButton = button('zoom-in');
  const zoomOutButton = button('zoom-out');
  const expandButton = button('expand');
  if (!stage || !field || !pin || !zoomInButton || !zoomOutButton || !expandButton) return () => {};

  // Already rounded to ~1km by `formatLocation`; this is the only position the
  // page ever publishes.
  const location: LatLon = { latitude: Number(root.dataset.latitude), longitude: Number(root.dataset.longitude) };
  const template = root.dataset.tiles || OPENSTREETMAP.template;

  const listeners = new AbortController();
  const { signal } = listeners;
  // Keyed by tile slot, so a pan repositions the tiles it keeps rather than
  // dropping and refetching them.
  const rendered = new Map<string, HTMLImageElement>();
  const pointers = new Map<number, Point>();
  let zoom = DEFAULT_ZOOM;
  let center: Point = project(location, zoom);
  let expanded = false;
  let pinch: { distance: number; zoom: number } | null = null;

  const viewport = () => ({ height: stage.clientHeight, width: stage.clientWidth });
  const toStage = (event: { clientX: number; clientY: number }): Point => {
    const rect = stage.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  /** Zoom anchors are measured from the stage center, where `center` lives. */
  const anchorOf = (point: Point): Point => ({
    x: point.x - stage.clientWidth / 2,
    y: point.y - stage.clientHeight / 2,
  });

  const render = (): void => {
    const box = viewport();
    center = clampCenter(center, box, zoom);
    const tiles = tileRange(center, box, zoom);

    const keep = new Set(tiles.map((tile) => tile.key));
    for (const [key, image] of rendered) {
      if (keep.has(key)) continue;
      image.remove();
      rendered.delete(key);
    }

    for (const tile of tiles) {
      let image = rendered.get(tile.key);
      if (!image) {
        image = document.createElement('img');
        image.alt = '';
        image.draggable = false;
        image.src = tileUrl(tile, template);
        image.className = 'pointer-events-none absolute h-64 w-64 max-w-none select-none';
        rendered.set(tile.key, image);
        field.append(image);
      }
      image.style.left = `${tile.left}px`;
      image.style.top = `${tile.top}px`;
    }

    const offset = screenOffset(location, center, box, zoom);
    pin.style.left = `${offset.x}px`;
    pin.style.top = `${offset.y}px`;
    // Inline, a vertical swipe belongs to the page; the full view claims both axes.
    stage.style.touchAction = expanded ? 'none' : 'pan-y';
    zoomInButton.disabled = zoom >= MAX_ZOOM;
    zoomOutButton.disabled = zoom <= MIN_ZOOM;
  };

  const zoomBy = (delta: number, anchor: Point = { x: 0, y: 0 }): void => {
    const next = clampZoom(zoom + delta);
    if (next === zoom) return;
    center = rescale(center, zoom, next, anchor);
    zoom = next;
    render();
  };

  const panBy = (dx: number, dy: number): void => {
    center = { x: center.x - dx, y: center.y - dy };
    render();
  };

  const recenter = (): void => {
    zoom = DEFAULT_ZOOM;
    center = project(location, zoom);
    render();
  };

  const setExpanded = (value: boolean): void => {
    expanded = value;
    root.toggleAttribute('data-expanded', value);
    document.documentElement.style.overflow = value ? 'hidden' : '';
    expandButton.setAttribute('aria-pressed', String(value));
    expandButton.setAttribute('aria-label', value ? 'Close full map' : 'Open full map');
    render();
    expandButton.focus();
  };

  zoomInButton.addEventListener('click', () => zoomBy(1), { signal });
  zoomOutButton.addEventListener('click', () => zoomBy(-1), { signal });
  expandButton.addEventListener('click', () => setExpanded(!expanded), { signal });

  stage.addEventListener(
    'dblclick',
    (event) => {
      event.preventDefault();
      zoomBy(1, anchorOf(toStage(event)));
    },
    { signal }
  );

  stage.addEventListener(
    'wheel',
    (event) => {
      // Inline, the wheel scrolls the page; only the full view hijacks it.
      if (!expanded) return;
      event.preventDefault();
      zoomBy(event.deltaY < 0 ? 1 : -1, anchorOf(toStage(event)));
    },
    { passive: false, signal }
  );

  stage.addEventListener(
    'pointerdown',
    (event) => {
      const point = toStage(event);
      pointers.set(event.pointerId, point);
      stage.setPointerCapture(event.pointerId);
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { distance: distance(a, b), zoom };
      }
    },
    { signal }
  );

  stage.addEventListener(
    'pointermove',
    (event) => {
      const previous = pointers.get(event.pointerId);
      if (!previous) return;
      const point = toStage(event);
      pointers.set(event.pointerId, point);
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        // One zoom level per doubling of the span between the fingers.
        const target = Math.round(pinch.zoom + Math.log2(distance(a, b) / pinch.distance));
        zoomBy(target - zoom, anchorOf(midpoint(a, b)));
      } else {
        panBy(point.x - previous.x, point.y - previous.y);
      }
    },
    { signal }
  );

  const release = (event: PointerEvent): void => {
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinch = null;
  };
  stage.addEventListener('pointerup', release, { signal });
  stage.addEventListener('pointercancel', release, { signal });

  // Capture phase, so the photo page's arrow-key navigation (which checks
  // defaultPrevented) never sees keys the full view has claimed.
  const keyActions: Record<string, () => void> = {
    '+': () => zoomBy(1),
    '-': () => zoomBy(-1),
    '0': () => recenter(),
    '=': () => zoomBy(1),
    ArrowDown: () => panBy(0, -KEYBOARD_PAN),
    ArrowLeft: () => panBy(KEYBOARD_PAN, 0),
    ArrowRight: () => panBy(-KEYBOARD_PAN, 0),
    ArrowUp: () => panBy(0, KEYBOARD_PAN),
    Escape: () => setExpanded(false),
  };
  window.addEventListener(
    'keydown',
    (event) => {
      const action = keyActions[event.key];
      if (!expanded || !action) return;
      event.preventDefault();
      action();
    },
    { capture: true, signal }
  );

  window.addEventListener('resize', () => render(), { signal });

  render();
  return () => listeners.abort();
}

for (const root of document.querySelectorAll<HTMLElement>('[data-photo-map]')) {
  initPhotoMap(root);
}
