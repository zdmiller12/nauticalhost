import {
  MAX_ZOOM,
  MIN_ZOOM,
  OPENSTREETMAP,
  clampCenter,
  clampZoom,
  rescale,
  tileRange,
  tileUrl,
} from '../lib/slippy-map';
import type { Point, Size } from '../lib/zoom';

const KEYBOARD_PAN = 80;
// Stage pixels a pointer must travel before a press counts as a drag. Below
// this, it is an ordinary click or tap, and the pointer is left uncaptured so
// its click reaches whatever element it landed on (a marker, say) rather than
// being retargeted to the stage.
const DRAG_THRESHOLD = 3;

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** The engine's view of itself, handed to `onRender` so an overlay can place itself. */
export interface MapStage {
  /** The world-pixel center, already clamped for this frame. */
  center(): Point;
  destroy(): void;
  /** Jumps to a world-pixel center at a zoom, clamping the zoom to the cap. */
  moveTo(center: Point, zoom: number): void;
  render(): void;
  /** World pixels to stage pixels, for placing an overlay this frame. */
  toStage(point: Point): Point;
  /** Stage pixels: the visible size of `[data-map-stage]`. */
  viewport(): Size;
  zoom(): number;
}

export interface MapStageOptions {
  /** Where the map opens, and where the `0` key returns it to. */
  home: () => { center: Point; zoom: number };
  /** Draws the consumer's overlay, after this frame's tiles are placed. */
  onRender: (stage: MapStage) => void;
}

/**
 * Wires one map root: drag to pan, wheel/pinch/double-click/keyboard/buttons to
 * zoom, and a click to expand to the full window. Returns `null` when the root
 * is missing any of the elements it drives, so a consumer can bail.
 *
 * The center is held in *world pixels* rather than as a latitude/longitude.
 * World pixels do not depend on the stage's size or on what is drawn over the
 * tiles, so a resize or an expand needs no re-derivation, panning stays exact
 * instead of drifting through a projection round trip, and the engine needs no
 * knowledge of its overlay. That is what makes one engine serve both the photo
 * mini-map and the Compendium map.
 */
export function createMapStage(root: HTMLElement, options: MapStageOptions): MapStage | null {
  const stageEl = root.querySelector<HTMLElement>('[data-map-stage]');
  const field = root.querySelector<HTMLElement>('[data-map-tiles]');
  const button = (action: string) => root.querySelector<HTMLButtonElement>(`[data-map-action="${action}"]`);
  const zoomInButton = button('zoom-in');
  const zoomOutButton = button('zoom-out');
  const expandButton = button('expand');
  if (!stageEl || !field || !zoomInButton || !zoomOutButton || !expandButton) return null;

  const template = root.dataset.tiles || OPENSTREETMAP.template;

  const listeners = new AbortController();
  const { signal } = listeners;
  // Keyed by tile slot, so a pan repositions the tiles it keeps rather than
  // dropping and refetching them.
  const rendered = new Map<string, HTMLImageElement>();
  const pointers = new Map<number, Point>();
  const starts = new Map<number, Point>();
  const captured = new Set<number>();
  const start = options.home();
  let zoom = start.zoom;
  let center: Point = start.center;
  let expanded = false;
  let pinch: { distance: number; zoom: number } | null = null;

  const viewport = (): Size => ({ height: stageEl.clientHeight, width: stageEl.clientWidth });
  const toStage = (event: { clientX: number; clientY: number }): Point => {
    const rect = stageEl.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  /** Zoom anchors are measured from the stage center, where `center` lives. */
  const anchorOf = (point: Point): Point => ({
    x: point.x - stageEl.clientWidth / 2,
    y: point.y - stageEl.clientHeight / 2,
  });

  const stage: MapStage = {
    center: () => center,
    destroy: () => listeners.abort(),
    moveTo: (target, targetZoom) => {
      center = target;
      zoom = clampZoom(targetZoom);
      render();
    },
    render: () => render(),
    toStage: (point) => {
      const box = viewport();
      return { x: point.x - center.x + box.width / 2, y: point.y - center.y + box.height / 2 };
    },
    viewport,
    zoom: () => zoom,
  };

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

    // Inline, a vertical swipe belongs to the page; the full view claims both axes.
    stageEl.style.touchAction = expanded ? 'none' : 'pan-y';
    zoomInButton.disabled = zoom >= MAX_ZOOM;
    zoomOutButton.disabled = zoom <= MIN_ZOOM;
    options.onRender(stage);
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
    const target = options.home();
    center = target.center;
    zoom = target.zoom;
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

  stageEl.addEventListener(
    'dblclick',
    (event) => {
      event.preventDefault();
      zoomBy(1, anchorOf(toStage(event)));
    },
    { signal }
  );

  stageEl.addEventListener(
    'wheel',
    (event) => {
      // Inline, the wheel scrolls the page; only the full view hijacks it.
      if (!expanded) return;
      event.preventDefault();
      zoomBy(event.deltaY < 0 ? 1 : -1, anchorOf(toStage(event)));
    },
    { passive: false, signal }
  );

  stageEl.addEventListener(
    'pointerdown',
    (event) => {
      const point = toStage(event);
      pointers.set(event.pointerId, point);
      starts.set(event.pointerId, point);
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { distance: distance(a, b), zoom };
      }
    },
    { signal }
  );

  stageEl.addEventListener(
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
        if (!captured.has(event.pointerId)) {
          const origin = starts.get(event.pointerId)!;
          if (distance(point, origin) > DRAG_THRESHOLD) {
            stageEl.setPointerCapture(event.pointerId);
            captured.add(event.pointerId);
          }
        }
        // A press that hasn't yet crossed the drag threshold stays an
        // ordinary click: panning here would re-render, which rebuilds every
        // marker element and destroys the one the pointer landed on.
        if (captured.has(event.pointerId)) {
          panBy(point.x - previous.x, point.y - previous.y);
        }
      }
    },
    { signal }
  );

  const release = (event: PointerEvent): void => {
    pointers.delete(event.pointerId);
    starts.delete(event.pointerId);
    captured.delete(event.pointerId);
    if (pointers.size < 2) pinch = null;
  };
  stageEl.addEventListener('pointerup', release, { signal });
  stageEl.addEventListener('pointercancel', release, { signal });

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

  // The stage is overflow-hidden, but overlays draw outside its box whenever
  // the map is panned — so it is a real scroll container with no scrollbar,
  // and anything that reveals an off-view child scrolls it. Focusing a marker
  // button outside the view is the ordinary way in: the browser scrolls the
  // nearest scrollable ancestor, every tile and marker shifts under the clip,
  // and nothing scrolls them back. Panning is this map's only way to move, so
  // scrolling is undone rather than interpreted.
  stageEl.addEventListener(
    'scroll',
    () => {
      stageEl.scrollLeft = 0;
      stageEl.scrollTop = 0;
    },
    { signal }
  );

  render();
  return stage;
}
