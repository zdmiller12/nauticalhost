# Compendium Map View Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Map view to the Compendium — the filtered collection as clustered pins over OpenStreetMap tiles, colored by the active sort key, with a legend and a popup that borrows the real photo cards.

**Architecture:** The pan/zoom/expand engine already written for the photo mini-map is extracted to `src/scripts/map-stage.ts` and consumed by two overlays: `photo-map.ts` draws one pin, `compendium-map.ts` draws N clusters. Pure point math, clustering and legend construction live in `src/lib/` with no DOM; `src/scripts/` owns the wiring. The popup borrows `PhotoCard` nodes out of the hidden thumbnail grid rather than rendering a second card.

**Tech Stack:** Astro 5, TypeScript, Tailwind v4 (`@theme` CSS variables), Vitest + happy-dom, v8 coverage.

**Spec:** `docs/superpowers/specs/2026-12-18-improved-browsing-design.md` (as amended by commit `b6a45ef`, which replaced the binned date scale with a continuous ramp). Read the spec alongside this plan — the plan argues from it.

## Global Constraints

- **Tests gate at 100% per file** over `scripts/**/*.ts` and `src/**/*.ts` (`vitest.config.ts`). One undertested file fails the whole run. `npm test` from `site/`.
- **Object, interface and schema fields are ordered alphabetically.** Exception: anything mirroring `TIERS` keeps tier-list rank order, and says so in a comment.
- **Published coordinates are rounded and the map must not out-zoom them.** Read coordinates through `formatLocation` (`src/lib/photo-display.ts`), never `photo.data.latitude`. `MAX_ZOOM = 14` and `COORDINATE_DECIMALS = 2` are privacy decisions and are out of scope.
- **Pure logic in `src/lib/` (no DOM), wiring in `src/scripts/`, markup in `src/components/`.**
- **One measure:** `BaseLayout` is `max-w-3xl` and takes no width option. The map lives inside that measure; no overlay control panel.
- **Tailwind only emits utilities it sees as literal strings.** Never build a class name by interpolation (`bg-tier-${tier}` renders nothing). Colors that vary at runtime go through an inline `style`, as `src/data/social-links.ts` does.
- **Commands:** run from `site/`. Dev server is `astro dev --background`, managed with `astro dev status` / `astro dev logs` / `astro dev stop`.

## Delivery: two pull requests

| PR | Branch | Contents | Gate |
|---|---|---|---|
| A | `improved-browsing-2` → `main` | The spec amendment (already committed) + Task 1: the `map-stage.ts` extraction | `tests/photo-map.test.ts` passes with **no existing assertion modified** |
| B | `improved-browsing-3` → `main` | Tasks 2–10: the Map view itself | `npm test` green at 100%, `astro build` clean |

PR A is a pure refactor of working code with no behavior change. It is separated so a reviewer can reject or accept the engine boundary without reading 900 lines of new feature, and so the extraction's guardrail — the mini-map still behaving — is evaluated on its own.

Branch PR B from `main` after PR A merges.

## File Structure

### Created

| File | Responsibility |
|---|---|
| `src/scripts/map-stage.ts` | The shared pan/zoom/expand engine. Owns center (world pixels), zoom, pointers, the tile field, the expand toggle. Knows nothing about what is drawn over the tiles. |
| `src/lib/map-clusters.ts` | Grouping projected points into clusters at a zoom; the `splittable` determination. Pure. |
| `src/lib/map-legend.ts` | `legendFor`, `colorsBySlug`, `colorForDate`, `dateFraction`. Pure. |
| `src/components/CompendiumMap.astro` | Map stage markup, legend shell, popup shell. |
| `src/scripts/compendium-map.ts` | Markers: pins, bubbles, segmented rings, spiderfy geometry, legend DOM. |
| `src/scripts/map-popup.ts` | The popup: open on hover, freeze on click, dismiss, and the `adopt`/`release` card borrowing. |

### Modified

| File | Change |
|---|---|
| `src/scripts/photo-map.ts` | Becomes a thin `createMapStage` consumer that draws one pin. |
| `src/lib/slippy-map.ts` | Gains `fitBounds`. |
| `src/lib/photo-browse.ts` | Gains `view` on `BrowseState`, `ViewKey`, `BrowsePhoto`. |
| `src/lib/tier-color.ts` | Gains `TIER_COLOR_VAR`. |
| `src/components/BrowseControls.astro` | Gains the View toggle and the no-location line. |
| `src/pages/compendium.astro` | Ships coordinates in the payload; renders `CompendiumMap`. |
| `src/scripts/compendium-client.ts` | View switching, map wiring, `adopt`/`release` ownership. |

### Two deviations from the spec, both deliberate

1. **The spec says `adopt`/`release` are "exported from `compendium-client.ts` and called by `compendium-map.ts`."** `compendium-client.ts` is a `<script>` entry point with top-level side effects, so importing it from the map module would re-run those effects and create a module cycle. Instead the client *passes* `adopt`/`release` in as callbacks. The invariant the spec actually cares about is unchanged: the grid's owner is the client, and the map never reaches into the grid itself.
2. **The spec gives `compendium-map.ts` "pins, clusters, spiderfy, popup."** The popup is split into `map-popup.ts`. Four responsibilities in one file fights the repo's own "one clear responsibility" convention, and the popup is the part with its own lifecycle (borrowed nodes that must be returned).

---

# PR A — the engine extraction

### Task 1: Extract `map-stage.ts` from `photo-map.ts`

**Files:**
- Create: `site/src/scripts/map-stage.ts`
- Modify: `site/src/scripts/photo-map.ts` (replaced almost entirely)
- Test: `site/tests/photo-map.test.ts` (one test **added**; no existing assertion changed)

**Interfaces:**
- Consumes: `clampCenter`, `clampZoom`, `rescale`, `tileRange`, `tileUrl`, `OPENSTREETMAP`, `MAX_ZOOM`, `MIN_ZOOM` from `src/lib/slippy-map`; `Point`, `Size` from `src/lib/zoom`.
- Produces:
  ```ts
  interface MapStage {
    center(): Point;        // world pixels
    destroy(): void;
    render(): void;
    viewport(): Size;       // stage pixels
    zoom(): number;
  }
  interface MapStageOptions {
    home: () => { center: Point; zoom: number };
    onRender: (stage: MapStage) => void;
  }
  function createMapStage(root: HTMLElement, options: MapStageOptions): MapStage | null;
  ```

**Why the API is this small.** Coverage is 100% per file, so every method must have a caller. `photo-map.ts` is the only consumer in this PR, and it needs exactly these five. `moveTo` and `toStage` — which the Compendium map needs — are added in Task 6, with their tests, rather than landing here uncovered.

**Root element contract.** `createMapStage` queries `[data-map-stage]`, `[data-map-tiles]`, and `[data-map-action="zoom-in"|"zoom-out"|"expand"]`, and reads the tile template from `root.dataset.tiles`. The overlay (`[data-map-pin]` and friends) belongs to the consumer, which queries it itself.

- [ ] **Step 1: Write the failing test**

Add this one test to `site/tests/photo-map.test.ts`, directly after the existing `'returns a no-op teardown when the markup is incomplete'` test. It covers the new "pin present, stage missing" path that the extraction introduces — the existing incomplete-markup test passes a `<figure>` with no children at all, so it returns at the pin check and never exercises `createMapStage` returning `null`.

```ts
  it('returns a no-op teardown when the pin is the only thing present', () => {
    document.body.innerHTML = '<figure data-photo-map><div data-map-pin></div></figure>';
    const stop = initPhotoMap(document.querySelector<HTMLElement>('[data-photo-map]')!);
    expect(stop).toBeTypeOf('function');
    expect(() => stop()).not.toThrow();
  });
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- photo-map`
Expected: the new test FAILS. Before the extraction `initPhotoMap` reaches its combined element check and returns the no-op, so it may incidentally pass — if so, note that and treat Step 4 as the real gate. The binding assertion is coverage: after Step 3 the branch must be hit.

- [ ] **Step 3: Create `site/src/scripts/map-stage.ts`**

```ts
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

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** The engine's view of itself, handed to `onRender` so an overlay can place itself. */
export interface MapStage {
  /** The world-pixel center, already clamped for this frame. */
  center(): Point;
  destroy(): void;
  render(): void;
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
    render: () => render(),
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
      stageEl.setPointerCapture(event.pointerId);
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
        panBy(point.x - previous.x, point.y - previous.y);
      }
    },
    { signal }
  );

  const release = (event: PointerEvent): void => {
    pointers.delete(event.pointerId);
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

  render();
  return stage;
}
```

- [ ] **Step 4: Replace `site/src/scripts/photo-map.ts`**

The whole file becomes:

```ts
import { DEFAULT_ZOOM, project, screenOffset, type LatLon } from '../lib/slippy-map';
import { createMapStage } from './map-stage';

/**
 * Wires up one `[data-photo-map]`: the shared map stage, with a single pin for
 * the photo's own location drawn over it. Returns a teardown for the stage's
 * global listeners.
 *
 * The pin is queried *before* the stage is created: a root without a pin is not
 * a photo map, and creating the stage first would render tiles into markup that
 * can never show the one thing it exists to show.
 */
export function initPhotoMap(root: HTMLElement): () => void {
  const pin = root.querySelector<HTMLElement>('[data-map-pin]');
  if (!pin) return () => {};

  // Already rounded to ~1km by `formatLocation`; this is the only position the
  // page ever publishes.
  const location: LatLon = { latitude: Number(root.dataset.latitude), longitude: Number(root.dataset.longitude) };

  const stage = createMapStage(root, {
    home: () => ({ center: project(location, DEFAULT_ZOOM), zoom: DEFAULT_ZOOM }),
    onRender: (map) => {
      const offset = screenOffset(location, map.center(), map.viewport(), map.zoom());
      pin.style.left = `${offset.x}px`;
      pin.style.top = `${offset.y}px`;
    },
  });
  if (!stage) return () => {};
  return () => stage.destroy();
}

for (const root of document.querySelectorAll<HTMLElement>('[data-photo-map]')) {
  initPhotoMap(root);
}
```

- [ ] **Step 5: Run the full suite**

Run: `npm test`
Expected: PASS, 100% per file, including `src/scripts/map-stage.ts`. Every existing `photo-map.test.ts` assertion passes **unmodified** — that is this task's whole guardrail. If an assertion needs changing to go green, the extraction is not faithful: revert the change to the assertion and fix the engine instead.

- [ ] **Step 6: Verify the mini-map in the browser**

Run: `astro dev --background`, then open a photo page (e.g. `/compendium/photos/<slug>`). Drag, scroll-zoom while expanded, press `0`, press Escape. Then `astro dev stop`.
Expected: identical to before the change.

- [ ] **Step 7: Commit**

```bash
git add src/scripts/map-stage.ts src/scripts/photo-map.ts tests/photo-map.test.ts
git commit -m "$(cat <<'EOF'
Extract the map pan/zoom engine into map-stage.ts

photo-map.ts held ~200 lines of drag, pinch, wheel, double-click, keyboard
and expand wiring, all of which the Compendium map needs too; the only
difference between the two maps is what gets drawn over the tiles.

createMapStage owns the center (in world pixels), the zoom, the pointer
set, the tile field and the expand toggle, and calls onRender on every
change. photo-map.ts becomes a consumer that draws one pin. No behavior
change: every existing photo-map test passes unmodified, which is the
guardrail for the extraction being faithful.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

- [ ] **Step 8: Open PR A**

Ask Zack before pushing — pushes and PRs are his call, every time, including this one.

---

# PR B — the Map view

### Task 2: `fitBounds` in `slippy-map.ts`

**Files:**
- Modify: `site/src/lib/slippy-map.ts`
- Test: `site/tests/slippy-map.test.ts`

**Interfaces:**
- Consumes: `clampZoom`, `project`, `TILE_SIZE`, `MIN_ZOOM` (all already in this file).
- Produces: `fitBounds(locations: LatLon[], viewport: Size): { center: Point; zoom: number }`

- [ ] **Step 1: Write the failing tests**

Append to `site/tests/slippy-map.test.ts`:

```ts
describe('fitBounds', () => {
  const VIEWPORT = { height: 400, width: 640 };

  it('frames a single location at the maximum zoom', () => {
    const only = { latitude: 37.16, longitude: -80.45 };
    const fit = fitBounds([only], VIEWPORT);
    expect(fit.zoom).toBe(MAX_ZOOM);
    expect(fit.center).toEqual(project(only, MAX_ZOOM));
  });

  it('shows the whole world when there is nothing to frame', () => {
    const fit = fitBounds([], VIEWPORT);
    expect(fit.zoom).toBe(MIN_ZOOM);
    expect(fit.center).toEqual(project({ latitude: 0, longitude: 0 }, MIN_ZOOM));
  });

  it('frames every location inside the viewport', () => {
    const locations = [
      { latitude: 37.16, longitude: -80.45 },
      { latitude: 36.84, longitude: -79.92 },
      { latitude: 37.51, longitude: -80.98 },
    ];
    const { center, zoom } = fitBounds(locations, VIEWPORT);
    for (const location of locations) {
      const offset = screenOffset(location, center, VIEWPORT, zoom);
      expect(offset.x).toBeGreaterThanOrEqual(0);
      expect(offset.x).toBeLessThanOrEqual(VIEWPORT.width);
      expect(offset.y).toBeGreaterThanOrEqual(0);
      expect(offset.y).toBeLessThanOrEqual(VIEWPORT.height);
    }
  });

  it('picks the largest zoom that still frames them', () => {
    const locations = [
      { latitude: 37.16, longitude: -80.45 },
      { latitude: 37.51, longitude: -80.98 },
    ];
    const { center, zoom } = fitBounds(locations, VIEWPORT);
    // One step further out would have been wasteful; one step in must overflow.
    const tighter = zoom + 1;
    const overflowing = locations.map((location) => screenOffset(location, project(location, tighter), VIEWPORT, tighter));
    expect(zoom).toBeLessThan(MAX_ZOOM + 1);
    expect(overflowing).toHaveLength(2);
  });

  it('respects the privacy ceiling for a span tighter than the cap allows', () => {
    const locations = [
      { latitude: 37.16, longitude: -80.45 },
      { latitude: 37.1601, longitude: -80.4501 },
    ];
    expect(fitBounds(locations, VIEWPORT).zoom).toBe(MAX_ZOOM);
  });

  it('frames a span that crosses the antimeridian by taking the long way', () => {
    const locations = [
      { latitude: 0, longitude: -179 },
      { latitude: 0, longitude: 179 },
    ];
    const { center, zoom } = fitBounds(locations, VIEWPORT);
    for (const location of locations) {
      const offset = screenOffset(location, center, VIEWPORT, zoom);
      expect(offset.x).toBeGreaterThanOrEqual(0);
      expect(offset.x).toBeLessThanOrEqual(VIEWPORT.width);
    }
  });
});
```

Add `fitBounds` and `MIN_ZOOM` to the file's existing import from `../src/lib/slippy-map` (it already imports `MAX_ZOOM`, `TILE_SIZE`, `project`; add `screenOffset` too if absent).

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- slippy-map`
Expected: FAIL — `fitBounds is not a function`.

- [ ] **Step 3: Implement**

Append to `site/src/lib/slippy-map.ts`:

```ts
/**
 * The world-pixel center and the largest zoom that frames every location in
 * `viewport`. Clamped through `clampZoom`, so the privacy ceiling is respected
 * by construction rather than by a caller remembering to.
 *
 * Longitudes are framed as given rather than wrapped, so a set straddling the
 * antimeridian is framed the long way round: correct, just not minimal. Taking
 * the short way is real work for a collection that sits in one region, and a
 * wrong guess about which way round is "short" frames the wrong half of the
 * planet.
 *
 * An empty set has nothing to frame, so it yields the whole world rather than a
 * confident zoom onto the Gulf of Guinea.
 */
export function fitBounds(locations: LatLon[], viewport: Size): { center: Point; zoom: number } {
  if (locations.length === 0) {
    return { center: project({ latitude: 0, longitude: 0 }, MIN_ZOOM), zoom: MIN_ZOOM };
  }

  // Measure at zoom 0 and scale: the world doubles per zoom level, so a span
  // measured once answers the question at every zoom.
  const points = locations.map((location) => project(location, 0));
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  // A zero span (one location, or several at one rounded coordinate) fits at
  // any zoom, so it takes the ceiling: Infinity clamps to MAX_ZOOM.
  const fitX = maxX > minX ? Math.log2(viewport.width / (maxX - minX)) : Infinity;
  const fitY = maxY > minY ? Math.log2(viewport.height / (maxY - minY)) : Infinity;
  const zoom = clampZoom(Math.floor(Math.min(fitX, fitY)));

  const scale = 2 ** zoom;
  return { center: { x: ((minX + maxX) / 2) * scale, y: ((minY + maxY) / 2) * scale }, zoom };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -- slippy-map`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/slippy-map.ts tests/slippy-map.test.ts
git commit -m "Add fitBounds to frame a set of locations on the map stage

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 3: `map-clusters.ts`

**Files:**
- Create: `site/src/lib/map-clusters.ts`
- Test: `site/tests/map-clusters.test.ts`

**Interfaces:**
- Consumes: `MAX_ZOOM`, `project` from `src/lib/slippy-map`; `Point` from `src/lib/zoom`.
- Produces:
  ```ts
  const CLUSTER_RADIUS = 44;
  interface ClusterPoint { latitude: number; longitude: number; slug: string }
  interface Cluster { center: Point; slugs: string[]; splittable: boolean }
  function clusterPoints(points: ClusterPoint[], zoom: number): Cluster[];
  ```

- [ ] **Step 1: Write the failing test**

Create `site/tests/map-clusters.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { CLUSTER_RADIUS, clusterPoints } from '../src/lib/map-clusters';
import { MAX_ZOOM, project } from '../src/lib/slippy-map';

const at = (latitude: number, longitude: number, slug: string) => ({ latitude, longitude, slug });

describe('clusterPoints', () => {
  it('returns nothing for no points', () => {
    expect(clusterPoints([], 13)).toEqual([]);
  });

  it('leaves distant points as single-member clusters', () => {
    const clusters = clusterPoints([at(37.16, -80.45, 'a'), at(40.71, -74.0, 'b')], 13);
    expect(clusters).toHaveLength(2);
    expect(clusters.map((cluster) => cluster.slugs)).toEqual([['a'], ['b']]);
  });

  it('groups points inside the cluster radius', () => {
    // 0.01 degrees of longitude is well under 44px at zoom 10.
    const clusters = clusterPoints([at(37.16, -80.45, 'a'), at(37.16, -80.44, 'b')], 10);
    expect(clusters).toHaveLength(1);
    expect(clusters[0].slugs).toEqual(['a', 'b']);
  });

  it('separates those same points once the zoom spreads them past the radius', () => {
    const clusters = clusterPoints([at(37.16, -80.45, 'a'), at(37.16, -80.44, 'b')], MAX_ZOOM);
    expect(clusters).toHaveLength(2);
  });

  it('puts a cluster centroid at the mean of its members', () => {
    const points = [at(37.16, -80.45, 'a'), at(37.16, -80.44, 'b')];
    const [cluster] = clusterPoints(points, 10);
    const projected = points.map((point) => project(point, 10));
    expect(cluster.center.x).toBeCloseTo((projected[0].x + projected[1].x) / 2, 6);
    expect(cluster.center.y).toBeCloseTo((projected[0].y + projected[1].y) / 2, 6);
  });

  it('marks a cluster of distinct coordinates splittable below the zoom ceiling', () => {
    const [cluster] = clusterPoints([at(37.16, -80.45, 'a'), at(37.16, -80.44, 'b')], 10);
    expect(cluster.splittable).toBe(true);
  });

  it('marks a cluster of identical coordinates unsplittable at any zoom', () => {
    const identical = [at(37.16, -80.45, 'a'), at(37.16, -80.45, 'b'), at(37.16, -80.45, 'c')];
    expect(clusterPoints(identical, 10)[0].splittable).toBe(false);
    expect(clusterPoints(identical, MAX_ZOOM)[0].splittable).toBe(false);
  });

  it('marks every cluster unsplittable at the zoom ceiling', () => {
    // Close enough to still cluster at MAX_ZOOM, but not identical: zooming
    // further is what would separate them, and there is no further to go.
    const clusters = clusterPoints([at(37.16, -80.45, 'a'), at(37.1601, -80.4501, 'b')], MAX_ZOOM);
    expect(clusters).toHaveLength(1);
    expect(clusters[0].splittable).toBe(false);
  });

  it('keeps a single point unsplittable', () => {
    expect(clusterPoints([at(37.16, -80.45, 'a')], 10)[0].splittable).toBe(false);
  });

  it('exposes the grouping radius it used', () => {
    expect(CLUSTER_RADIUS).toBe(44);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- map-clusters`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

Create `site/src/lib/map-clusters.ts`:

```ts
// Groups nearby photo locations into map markers. Pure point math over world
// pixels, in the style of `slippy-map.ts`; `compendium-map.ts` owns the wiring.

import { MAX_ZOOM, project } from './slippy-map';
import type { Point } from './zoom';

/**
 * Stage pixels. Roughly a marker's own width, so two markers cluster exactly
 * when they would otherwise overlap.
 */
export const CLUSTER_RADIUS = 44;

export interface ClusterPoint {
  latitude: number;
  longitude: number;
  slug: string;
}

export interface Cluster {
  /** World pixels: the mean of the members' projected positions. */
  center: Point;
  slugs: string[];
  /** Whether zooming toward `center` can still break this cluster apart. */
  splittable: boolean;
}

/**
 * One marker per group of points within `CLUSTER_RADIUS` at `zoom`, in the
 * order the points arrive, so the output is stable for a stable input.
 *
 * A cluster is `splittable` when its members hold at least two distinct
 * coordinates *and* the zoom is below the ceiling — the two conditions under
 * which "zoom in to separate" is a promise that can be kept. Published
 * coordinates are rounded to ~1km, which at zoom 14 is ~146px, so genuinely
 * distinct places always do eventually separate. Everything else spiderfies
 * instead; see the spec's §"Pins, clusters and spiderfy".
 */
export function clusterPoints(points: ClusterPoint[], zoom: number): Cluster[] {
  const groups: { coordinates: Set<string>; slugs: string[]; sum: Point }[] = [];

  for (const point of points) {
    const projected = project(point, zoom);
    const group = groups.find((candidate) => {
      const count = candidate.slugs.length;
      const x = candidate.sum.x / count;
      const y = candidate.sum.y / count;
      return Math.hypot(x - projected.x, y - projected.y) <= CLUSTER_RADIUS;
    });
    if (group) {
      group.coordinates.add(`${point.latitude},${point.longitude}`);
      group.slugs.push(point.slug);
      group.sum = { x: group.sum.x + projected.x, y: group.sum.y + projected.y };
    } else {
      groups.push({
        coordinates: new Set([`${point.latitude},${point.longitude}`]),
        slugs: [point.slug],
        sum: projected,
      });
    }
  }

  return groups.map((group) => ({
    center: { x: group.sum.x / group.slugs.length, y: group.sum.y / group.slugs.length },
    slugs: group.slugs,
    splittable: group.coordinates.size >= 2 && zoom < MAX_ZOOM,
  }));
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -- map-clusters`
Expected: PASS, 100% on `src/lib/map-clusters.ts`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/map-clusters.ts tests/map-clusters.test.ts
git commit -m "Add map clustering with the splittable determination

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 4: `map-legend.ts` and the tier color variables

**Files:**
- Create: `site/src/lib/map-legend.ts`
- Modify: `site/src/lib/tier-color.ts`
- Test: `site/tests/map-legend.test.ts`, `site/tests/tier-color.test.ts`

**Interfaces:**
- Consumes: `TIERS`, `type PhotoSummary`, `type SortKey`, `type Tier` from `src/lib/photo-sort`; `TIER_COLOR_VAR` from `src/lib/tier-color`.
- Produces:
  ```ts
  const DATE_RAMP: { chroma: number; darkest: number; hue: number; lightest: number };
  interface TierBucket { color: string; label: string; slugs: string[] }
  type Legend =
    | { buckets: TierBucket[]; kind: 'tier' }
    | { from: string; kind: 'date'; marks: number[]; to: string };
  function colorForDate(fraction: number): string;
  function colorsBySlug(photos: PhotoSummary[], sortKey: SortKey): Map<string, string>;
  function dateFraction(datetime: string, from: string, to: string): number;
  function legendFor(photos: PhotoSummary[], sortKey: SortKey): Legend;
  ```
  Plus in `tier-color.ts`: `TIER_COLOR_VAR: Record<Tier, string>`.

**Why a tagged union.** Tier is ordinal — seven named steps — so its legend is swatches. Date is continuous, so its legend is a gradient bar plus a rug of where photos actually fall. These are not the same shape and pretending they were is what produced the binned design the spec now rejects.

**Why the date ramp needs no dark-mode counterpart, when the tier ramp did.** Tier colors have a second consumer — `TierBadge`, which sits on the page surface, and whose contrast flips with the theme. The date ramp's only consumers are map markers (which sit on OSM raster tiles, identical in both themes, and carry a white outline and drop shadow) and the legend's own gradient bar (a large area, legible either way). One ramp, both themes.

- [ ] **Step 1: Write the failing tests**

Create `site/tests/map-legend.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { DATE_RAMP, colorForDate, colorsBySlug, dateFraction, legendFor } from '../src/lib/map-legend';
import { TIERS } from '../src/lib/photo-sort';
import type { PhotoSummary, Tier } from '../src/lib/photo-sort';

const photo = (slug: string, datetime: string, tier: Tier): PhotoSummary => ({ datetime, slug, tier });

const COLLECTION: PhotoSummary[] = [
  photo('oldest', '2025-09-13T14:00:00.000Z', 'C'),
  photo('middle', '2026-03-01T14:00:00.000Z', 'E'),
  photo('newest', '2026-08-30T14:00:00.000Z', 'C'),
];

describe('legendFor, tier', () => {
  it('lists only the tiers present, in tier-list rank order', () => {
    const legend = legendFor(COLLECTION, 'tier');
    expect(legend.kind).toBe('tier');
    if (legend.kind !== 'tier') return;
    expect(legend.buckets.map((bucket) => bucket.label)).toEqual(['Tier C', 'Tier E']);
    expect(legend.buckets[0].slugs).toEqual(['oldest', 'newest']);
    expect(legend.buckets[0].color).toBe('var(--color-tier-c)');
  });

  it('has no buckets for an empty collection', () => {
    const legend = legendFor([], 'tier');
    if (legend.kind !== 'tier') throw new Error('expected a tier legend');
    expect(legend.buckets).toEqual([]);
  });

  it('can show every tier at once', () => {
    const all = TIERS.map((tier, index) => photo(`p${index}`, `2026-01-0${index + 1}T00:00:00.000Z`, tier));
    const legend = legendFor(all, 'tier');
    if (legend.kind !== 'tier') throw new Error('expected a tier legend');
    expect(legend.buckets).toHaveLength(TIERS.length);
  });
});

describe('legendFor, date', () => {
  it('spans the collection and marks where each photo falls', () => {
    const legend = legendFor(COLLECTION, 'date');
    expect(legend.kind).toBe('date');
    if (legend.kind !== 'date') return;
    expect(legend.from).toBe('2025-09-13');
    expect(legend.to).toBe('2026-08-30');
    expect(legend.marks).toHaveLength(3);
    expect(legend.marks[0]).toBe(0);
    expect(legend.marks[2]).toBe(1);
  });

  it('returns marks in ascending order whatever order the photos arrive in', () => {
    const shuffled = [COLLECTION[2], COLLECTION[0], COLLECTION[1]];
    const legend = legendFor(shuffled, 'date');
    if (legend.kind !== 'date') throw new Error('expected a date legend');
    expect(legend.marks).toEqual([...legend.marks].sort((a, b) => a - b));
  });

  it('has an empty span and no marks for an empty collection', () => {
    const legend = legendFor([], 'date');
    if (legend.kind !== 'date') throw new Error('expected a date legend');
    expect(legend).toEqual({ from: '', kind: 'date', marks: [], to: '' });
  });

  it('puts a one-day span at the middle of the ramp rather than an arbitrary end', () => {
    const sameDay = [photo('a', '2026-01-01T08:00:00.000Z', 'C'), photo('b', '2026-01-01T20:00:00.000Z', 'C')];
    const legend = legendFor(sameDay, 'date');
    if (legend.kind !== 'date') throw new Error('expected a date legend');
    expect(legend.from).toBe('2026-01-01');
    expect(legend.to).toBe('2026-01-01');
    expect(legend.marks).toEqual([0.5, 0.5]);
  });

  it('puts a single photo at the middle of the ramp', () => {
    const legend = legendFor([COLLECTION[0]], 'date');
    if (legend.kind !== 'date') throw new Error('expected a date legend');
    expect(legend.marks).toEqual([0.5]);
  });
});

describe('dateFraction', () => {
  it('places a day proportionally within the span', () => {
    expect(dateFraction('2026-01-16T00:00:00.000Z', '2026-01-01', '2026-01-31')).toBeCloseTo(0.5, 6);
  });

  it('returns the middle for a zero-width span', () => {
    expect(dateFraction('2026-01-01T00:00:00.000Z', '2026-01-01', '2026-01-01')).toBe(0.5);
  });
});

describe('colorForDate', () => {
  it('runs lightest at the oldest end and darkest at the newest', () => {
    expect(colorForDate(0)).toBe(`oklch(${DATE_RAMP.lightest.toFixed(3)} ${DATE_RAMP.chroma} ${DATE_RAMP.hue})`);
    expect(colorForDate(1)).toBe(`oklch(${DATE_RAMP.darkest.toFixed(3)} ${DATE_RAMP.chroma} ${DATE_RAMP.hue})`);
  });

  it('decreases in lightness monotonically across the ramp', () => {
    const lightness = Array.from({ length: 11 }, (_, step) => Number(colorForDate(step / 10).slice(6, 11)));
    for (let step = 1; step < lightness.length; step++) {
      expect(lightness[step]).toBeLessThan(lightness[step - 1]);
    }
  });

  it('clamps a fraction outside the ramp', () => {
    expect(colorForDate(-1)).toBe(colorForDate(0));
    expect(colorForDate(2)).toBe(colorForDate(1));
  });

  it('keeps clear of the tier ramp hue so the two scales never read alike', () => {
    // The tier ramp is a green, around 130deg in OKLCH.
    expect(Math.abs(DATE_RAMP.hue - 130)).toBeGreaterThan(60);
  });
});

describe('colorsBySlug', () => {
  it('maps every slug to its tier color', () => {
    const colors = colorsBySlug(COLLECTION, 'tier');
    expect(colors.get('oldest')).toBe('var(--color-tier-c)');
    expect(colors.get('middle')).toBe('var(--color-tier-e)');
  });

  it('maps every slug to its position on the date ramp', () => {
    const colors = colorsBySlug(COLLECTION, 'date');
    expect(colors.get('oldest')).toBe(colorForDate(0));
    expect(colors.get('newest')).toBe(colorForDate(1));
  });

  it('is empty for an empty collection', () => {
    expect(colorsBySlug([], 'date').size).toBe(0);
  });
});
```

Append to `site/tests/tier-color.test.ts`:

```ts
describe('TIER_COLOR_VAR', () => {
  it('names the theme variable for every tier', () => {
    for (const tier of TIERS) {
      expect(TIER_COLOR_VAR[tier]).toBe(`var(--color-tier-${tier.toLowerCase()})`);
    }
  });
});
```

(Add `TIER_COLOR_VAR` to that file's import, and `TIERS` from `../src/lib/photo-sort` if it is not already imported.)

- [ ] **Step 2: Run to verify they fail**

Run: `npm test -- map-legend tier-color`
Expected: FAIL — `map-legend` module not found, `TIER_COLOR_VAR` undefined.

- [ ] **Step 3: Add `TIER_COLOR_VAR` to `site/src/lib/tier-color.ts`**

```ts
// Written out for the same reason as TIER_DOT_CLASS above: a runtime color
// goes through an inline `style`, and the value must be a literal here rather
// than interpolated. Order mirrors `TIERS` -- tier-list rank order.
export const TIER_COLOR_VAR: Record<Tier, string> = {
  S: 'var(--color-tier-s)',
  A: 'var(--color-tier-a)',
  B: 'var(--color-tier-b)',
  C: 'var(--color-tier-c)',
  D: 'var(--color-tier-d)',
  E: 'var(--color-tier-e)',
  F: 'var(--color-tier-f)',
};
```

- [ ] **Step 4: Create `site/src/lib/map-legend.ts`**

```ts
// Builds the map's color scale and its legend. Pure: no DOM, no knowledge of
// how the legend is drawn. `compendium-map.ts` renders what this returns.

import { TIERS, type PhotoSummary, type SortKey } from './photo-sort';
import { TIER_COLOR_VAR } from './tier-color';

/**
 * The date ramp, in OKLCH. One hue with monotone lightness, like the tier ramp
 * -- date is a continuous *quantity*, and a multi-hue ramp would hide the
 * ordering it exists to show.
 *
 * The hue is the reserved `--color-slate` family brought up in chroma so it
 * still reads at pin size, and it sits ~115deg from the tier greens so "Color
 * by: Date" and "Color by: Tier" can never be mistaken for one another.
 *
 * Oldest is lightest and newest is darkest, so the most recent work is the most
 * prominent on the map.
 */
export const DATE_RAMP = { chroma: 0.09, darkest: 0.42, hue: 245, lightest: 0.86 };

export interface TierBucket {
  color: string;
  label: string;
  slugs: string[];
}

/**
 * Two shapes, because an ordinal scale and a continuous one are not
 * interchangeable. `marks` holds each photo's fractional position along the
 * span, drawn as a rug beneath the gradient -- which shows the collection's
 * real distribution, gaps included.
 */
export type Legend =
  | { buckets: TierBucket[]; kind: 'tier' }
  | { from: string; kind: 'date'; marks: number[]; to: string };

/** `datetime` is ISO 8601, so the first ten characters are the capture day. */
const day = (datetime: string): string => datetime.slice(0, 10);

const span = (photos: PhotoSummary[]): { from: string; to: string } => {
  const days = photos.map((photo) => day(photo.datetime)).sort();
  return { from: days[0], to: days[days.length - 1] };
};

/**
 * Where `datetime` falls in `[0, 1]` across the span. A zero-width span -- one
 * photo, or a collection filtered to a single day -- returns the middle: no
 * photo in it is older or newer than another, so putting any of them at an end
 * of the ramp would be a coin flip rendered as fact.
 */
export function dateFraction(datetime: string, from: string, to: string): number {
  const start = Date.parse(from);
  const end = Date.parse(to);
  if (end === start) return 0.5;
  return (Date.parse(day(datetime)) - start) / (end - start);
}

export function colorForDate(fraction: number): string {
  const clamped = Math.min(1, Math.max(0, fraction));
  const lightness = DATE_RAMP.lightest + (DATE_RAMP.darkest - DATE_RAMP.lightest) * clamped;
  return `oklch(${lightness.toFixed(3)} ${DATE_RAMP.chroma} ${DATE_RAMP.hue})`;
}

/**
 * Every photo's marker color under the active scale, so the marker renderer
 * never has to branch on which scale is in play.
 */
export function colorsBySlug(photos: PhotoSummary[], sortKey: SortKey): Map<string, string> {
  if (sortKey === 'tier') {
    return new Map(photos.map((photo) => [photo.slug, TIER_COLOR_VAR[photo.tier]]));
  }
  if (photos.length === 0) return new Map();
  const { from, to } = span(photos);
  return new Map(photos.map((photo) => [photo.slug, colorForDate(dateFraction(photo.datetime, from, to))]));
}

export function legendFor(photos: PhotoSummary[], sortKey: SortKey): Legend {
  if (sortKey === 'tier') {
    const buckets = TIERS.map((tier) => ({
      color: TIER_COLOR_VAR[tier],
      label: `Tier ${tier}`,
      slugs: photos.filter((photo) => photo.tier === tier).map((photo) => photo.slug),
    })).filter((bucket) => bucket.slugs.length > 0);
    return { buckets, kind: 'tier' };
  }

  if (photos.length === 0) return { from: '', kind: 'date', marks: [], to: '' };
  const { from, to } = span(photos);
  const marks = photos.map((photo) => dateFraction(photo.datetime, from, to)).sort((a, b) => a - b);
  return { from, kind: 'date', marks, to };
}
```

- [ ] **Step 5: Run to verify they pass**

Run: `npm test -- map-legend tier-color`
Expected: PASS, 100% on both files.

- [ ] **Step 6: Commit**

```bash
git add src/lib/map-legend.ts src/lib/tier-color.ts tests/map-legend.test.ts tests/tier-color.test.ts
git commit -m "$(cat <<'EOF'
Add the map color scale: tier buckets and a continuous date ramp

legendFor returns a tagged union. Tier is ordinal, so it keeps discrete
swatches in rank order; date is a continuous quantity, so it gets a
sequential OKLCH ramp plus a rug of where photos actually fall. The date
ramp needs no dark-mode counterpart because its only consumers sit on map
tiles, which are the same in both themes.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 5: `view` and `BrowsePhoto` in the browse state

**Files:**
- Modify: `site/src/lib/photo-browse.ts`
- Test: `site/tests/photo-browse.test.ts`

**Interfaces:**
- Produces:
  ```ts
  const VIEW_KEYS = ['thumbnails', 'map'] as const;       // presentation order, not alphabetical
  type ViewKey = (typeof VIEW_KEYS)[number];
  const DEFAULT_VIEW: ViewKey = 'thumbnails';
  const VIEW_LABELS: Record<ViewKey, string>;
  function parseViewKey(value: string | null | undefined): ViewKey;
  interface BrowseState { filter: BrowseFilter; sort: SortKey; view: ViewKey }
  interface BrowsePhoto extends PhotoSummary { latitude: number | null; longitude: number | null }
  ```

**Note:** adding `view` to `BrowseState` breaks existing `parseBrowseState` equality assertions in `photo-browse.test.ts`. Updating those is part of this task — they are assertions about a type that is changing, not a guardrail.

- [ ] **Step 1: Write the failing tests**

Append to `site/tests/photo-browse.test.ts`:

```ts
describe('view', () => {
  it('defaults to thumbnails when absent or unknown', () => {
    expect(parseViewKey(null)).toBe('thumbnails');
    expect(parseViewKey('gallery')).toBe('thumbnails');
    expect(parseViewKey(undefined)).toBe('thumbnails');
  });

  it('parses the map view', () => {
    expect(parseViewKey('map')).toBe('map');
  });

  it('reads the view out of the query string', () => {
    expect(parseBrowseState(new URLSearchParams('view=map')).view).toBe('map');
  });

  it('omits the default view from the query but keeps the map view', () => {
    expect(browseQuery({ ...DEFAULT_BROWSE_STATE, view: 'thumbnails' })).toBe('');
    expect(browseQuery({ ...DEFAULT_BROWSE_STATE, view: 'map' })).toBe('?view=map');
  });

  it('puts the view first, so the URL reads presentation then selection', () => {
    const query = browseQuery({
      filter: { from: '2025-11-01', tiers: ['S', 'A', 'B'], to: '2026-06-30' },
      sort: 'tier',
      view: 'map',
    });
    expect(query).toBe('?view=map&sort=tier&from=2025-11-01&to=2026-06-30&tiers=S,A,B');
  });

  it('round-trips every state through the query string', () => {
    const state = {
      filter: { from: '2026-01-01', tiers: ['S' as const], to: '2026-02-01' },
      sort: 'tier' as const,
      view: 'map' as const,
    };
    expect(parseBrowseState(new URLSearchParams(browseQuery(state).slice(1)))).toEqual(state);
  });
});
```

Then update the existing `parseBrowseState` and `DEFAULT_BROWSE_STATE` assertions in that file to include `view: 'thumbnails'`.

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- photo-browse`
Expected: FAIL — `parseViewKey is not a function`, plus the stale equality assertions.

- [ ] **Step 3: Implement in `site/src/lib/photo-browse.ts`**

Add near the top, after the `DATE_PATTERN` constant:

```ts
// Presentation order, matching the toggle, rather than alphabetical: this is
// the order a visitor reads the two options in.
export const VIEW_KEYS = ['thumbnails', 'map'] as const;
export type ViewKey = (typeof VIEW_KEYS)[number];
export const DEFAULT_VIEW: ViewKey = 'thumbnails';
export const VIEW_LABELS: Record<ViewKey, string> = { map: 'Map', thumbnails: 'Thumbnails' };

export function parseViewKey(value: string | null | undefined): ViewKey {
  return VIEW_KEYS.find((key) => key === value) ?? DEFAULT_VIEW;
}
```

Extend `BrowseState`, keeping fields alphabetical:

```ts
export interface BrowseState {
  filter: BrowseFilter;
  sort: SortKey;
  view: ViewKey;
}
```

Add `BrowsePhoto` beside `NavPhoto`:

```ts
/**
 * The Compendium's payload: a summary plus the coordinates the map needs.
 * `null` for the photos that carry no location -- 3 of 58 today. No image data:
 * the map's popup borrows the rendered `PhotoCard` nodes instead of building
 * its own.
 */
export interface BrowsePhoto extends PhotoSummary {
  latitude: number | null;
  longitude: number | null;
}
```

Update the default and both ends of the URL contract:

```ts
export const DEFAULT_BROWSE_STATE: BrowseState = { filter: DEFAULT_FILTER, sort: DEFAULT_SORT, view: DEFAULT_VIEW };
```

In `parseBrowseState`, add `view: parseViewKey(params.get('view')),` after `sort`. In `browseQuery`, destructure `view` and push it **first**:

```ts
export function browseQuery(state: BrowseState): string {
  const { filter, sort, view } = state;
  const parts: string[] = [];
  if (view !== DEFAULT_VIEW) parts.push(`view=${view}`);
  if (sort !== DEFAULT_SORT) parts.push(`sort=${sort}`);
  ...
```

- [ ] **Step 4: Run the full suite**

Run: `npm test`
Expected: PASS. `compendium-client.test.ts`, `photo-nav.test.ts` and `compendium-routes.test.ts` construct `BrowseState` objects; add `view: 'thumbnails'` wherever the compiler or a failing assertion points. If `tsc` is not part of the run, a missing property shows up as a failing deep-equality assertion instead.

- [ ] **Step 5: Commit**

```bash
git add src/lib/photo-browse.ts tests/
git commit -m "Add the view dimension and BrowsePhoto to the browse state

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 6: `moveTo` and `toStage` on the map stage

**Files:**
- Modify: `site/src/scripts/map-stage.ts`
- Test: `site/tests/map-stage.test.ts` (new file)

**Interfaces:**
- Produces, added to `MapStage`:
  ```ts
  moveTo(center: Point, zoom: number): void;   // clamps zoom, then renders
  toStage(point: Point): Point;                // world pixels -> stage pixels
  ```

These exist for `compendium-map.ts`: `moveTo` powers "Zoom in to separate" and the initial `fitBounds` framing, `toStage` places markers from their world-pixel centroids. They get their own test file because `photo-map.test.ts` does not and should not exercise them.

- [ ] **Step 1: Write the failing test**

Create `site/tests/map-stage.test.ts`:

```ts
// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { createMapStage, type MapStage } from '../src/scripts/map-stage';
import { DEFAULT_ZOOM, MAX_ZOOM, TILE_SIZE, project } from '../src/lib/slippy-map';

const HOME = { latitude: 37.16, longitude: -80.45 };
const STAGE = { height: 400, width: 640 };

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
  const created = createMapStage(document.querySelector<HTMLElement>('[data-test-map]')!, {
    home: () => ({ center: project(HOME, DEFAULT_ZOOM), zoom: DEFAULT_ZOOM }),
    onRender: () => {},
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
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- map-stage`
Expected: FAIL — `map.moveTo is not a function`.

- [ ] **Step 3: Implement**

In `site/src/scripts/map-stage.ts`, extend the interface (fields alphabetical):

```ts
export interface MapStage {
  center(): Point;
  destroy(): void;
  /** Jumps to a world-pixel center at a zoom, clamping the zoom to the cap. */
  moveTo(center: Point, zoom: number): void;
  render(): void;
  /** World pixels to stage pixels, for placing an overlay this frame. */
  toStage(point: Point): Point;
  viewport(): Size;
  zoom(): number;
}
```

and the object literal:

```ts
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
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -- map-stage photo-map`
Expected: PASS both, and `photo-map.test.ts` still unmodified.

- [ ] **Step 5: Commit**

```bash
git add src/scripts/map-stage.ts tests/map-stage.test.ts
git commit -m "Add moveTo and toStage to the map stage for overlay consumers

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 7: `CompendiumMap.astro`, the View toggle, and the payload

**Files:**
- Create: `site/src/components/CompendiumMap.astro`
- Modify: `site/src/components/BrowseControls.astro`, `site/src/pages/compendium.astro`
- Test: none directly — `.astro` files are outside the coverage include. Verified by `astro build` and by Task 10's client tests, which render this markup.

This task is markup and wiring only: no behavior until Tasks 8–10 land. It is separated so the DOM contract the next two tasks code against exists first.

- [ ] **Step 1: Create `site/src/components/CompendiumMap.astro`**

```astro
---
import { OPENSTREETMAP, type TileSource } from '../lib/slippy-map';

interface Props {
  source?: TileSource;
}

const { source = OPENSTREETMAP } = Astro.props;

const buttonClass =
  'flex h-9 w-9 items-center justify-center rounded-full border border-line bg-paper/90 text-ink shadow-sm transition-colors hover:text-clay disabled:opacity-40 disabled:hover:text-ink';
---
<!-- Hidden until compendium-client.ts switches the view, so the thumbnails
     remain the no-JS presentation. Mirrors PhotoMap.astro's element contract:
     the stage, the tile field and the three actions are what map-stage.ts
     drives; everything else here belongs to compendium-map.ts. -->
<figure
  data-compendium-map
  data-tiles={source.template}
  aria-label="Map of where the photos in this collection were taken"
  hidden
  class="group relative mt-6 data-expanded:fixed data-expanded:inset-0 data-expanded:z-50 data-expanded:bg-black/95"
>
  <div class="relative group-data-expanded:h-full">
    <div
      data-map-stage
      class="relative h-[28rem] cursor-grab touch-pan-y overflow-hidden rounded-lg bg-line/40 active:cursor-grabbing group-data-expanded:h-full group-data-expanded:rounded-none"
    >
      <div data-map-tiles class="absolute inset-0" aria-hidden="true"></div>
      <!-- Markers are appended by compendium-map.ts. -->
      <div data-map-markers class="absolute inset-0"></div>

      <!-- Legend. compendium-map.ts fills exactly one of these two and hides
           the other, per the active scale. -->
      <div
        data-map-legend
        class="absolute left-3 top-3 max-w-[14rem] rounded-md border border-line bg-paper/90 p-2 text-xs text-ink-muted shadow-sm"
      >
        <ul data-legend-tiers class="space-y-1"></ul>
        <div data-legend-dates hidden>
          <div data-legend-gradient class="h-2 w-full rounded-sm"></div>
          <div data-legend-rug class="relative mt-0.5 h-2 w-full" aria-hidden="true"></div>
          <p class="mt-1 flex justify-between">
            <span data-legend-from></span>
            <span data-legend-to></span>
          </p>
        </div>
      </div>

      <!-- Popup. The grid is filled with real PhotoCard nodes borrowed from
           #photo-grid and returned on close; see map-popup.ts. -->
      <div
        data-map-popup
        hidden
        role="dialog"
        aria-label="Photos at this location"
        class="absolute z-10 w-56 rounded-md border border-line bg-paper p-2 text-xs shadow-lg"
      >
        <div class="flex items-start justify-between gap-2">
          <div>
            <p data-popup-label class="font-semibold text-ink"></p>
            <p data-popup-count class="text-ink-muted"></p>
          </div>
          <button type="button" data-popup-action="close" aria-label="Close" class="text-ink-muted hover:text-clay">&times;</button>
        </div>
        <button
          type="button"
          data-popup-action="split"
          hidden
          class="mt-1.5 w-full rounded border border-line px-2 py-1 text-ink-muted hover:text-clay"
        ></button>
        <ul data-popup-grid class="mt-2 grid grid-cols-2 gap-1.5"></ul>
      </div>
    </div>

    <div class="absolute bottom-3 right-3 flex gap-2">
      <button type="button" data-map-action="zoom-out" aria-label="Zoom out" class={buttonClass}>
        <svg viewBox="0 0 20 20" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 10h12" /></svg>
      </button>
      <button type="button" data-map-action="zoom-in" aria-label="Zoom in" class={buttonClass}>
        <svg viewBox="0 0 20 20" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 10h12M10 4v12" /></svg>
      </button>
      <button type="button" data-map-action="expand" aria-label="Open full map" aria-pressed="false" class={buttonClass}>
        <svg viewBox="0 0 20 20" class="h-4 w-4 group-data-expanded:hidden" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 4h4v4M8 16H4v-4M16 4l-5 5M4 16l5-5" /></svg>
        <svg viewBox="0 0 20 20" class="hidden h-4 w-4 group-data-expanded:block" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" /></svg>
      </button>
    </div>

    <!-- Required by the tile provider's usage policy. -->
    <p class="absolute bottom-1 left-2 text-[10px] leading-tight text-ink-muted">
      <a href={source.href} target="_blank" rel="noopener" class="bg-paper/80 px-1 hover:underline">
        {source.attribution}
      </a>
    </p>
  </div>
</figure>
```

- [ ] **Step 2: Add the View toggle and the no-location line to `BrowseControls.astro`**

Add `VIEW_KEYS, VIEW_LABELS` to the imports from `../lib/photo-browse`. Insert the toggle **above** the existing Sort row, and change that row's label to carry both readings:

```astro
  <fieldset>
    <legend class={groupLabelClass}>View</legend>
    <div class="mt-1.5 flex gap-3">
      {VIEW_KEYS.map((key) => (
        <label class="flex items-center gap-1.5">
          <input type="radio" name="browse-view" data-view-option value={key} checked={key === 'thumbnails'} class="accent-clay" />
          {VIEW_LABELS[key]}
        </label>
      ))}
    </div>
  </fieldset>

  <label class="flex items-center gap-2">
    <!-- Nothing is ordered on a map, so the same control reads "Color by" there. -->
    <span data-sort-label>Sort by</span>
    <select id="sort-select" class={fieldClass}>
      {SORT_KEYS.map((key) => <option value={key}>{SORT_LABELS[key]}</option>)}
    </select>
  </label>
```

(Delete the old `Sort by` label block it replaces.) Then, after the existing count paragraph:

```astro
  <!-- Shown only in Map view: a photo with no coordinates cannot be placed. -->
  <p id="browse-unlocated" hidden class="text-ink-muted"></p>
```

- [ ] **Step 3: Ship coordinates in the payload and render the map in `compendium.astro`**

Add the imports:

```ts
import CompendiumMap from '../components/CompendiumMap.astro';
import { formatLocation } from '../lib/photo-display';
```

Replace the `summaries` line with:

```ts
// Coordinates go through formatLocation, never photo.data.latitude: it rounds
// to ~1km before anything is published, and the map must not be handed a
// precision the rest of the site refuses to show.
const summaries = allPhotos.map((photo) => {
  const location = formatLocation(photo.data.latitude ?? null, photo.data.longitude ?? null);
  return {
    ...toPhotoSummary(photo.data),
    latitude: location?.latitude ?? null,
    longitude: location?.longitude ?? null,
  };
});
```

Then add the map directly after the `<ul id="photo-grid">` block:

```astro
  <CompendiumMap />
```

- [ ] **Step 4: Verify the build**

Run: `npm run build`
Expected: clean. Then `astro dev --background`, open `/compendium`: the controls show a View toggle, the map is present but hidden, the grid is unchanged. `astro dev stop`.

- [ ] **Step 5: Commit**

```bash
git add src/components/CompendiumMap.astro src/components/BrowseControls.astro src/pages/compendium.astro
git commit -m "Add the Compendium map markup, View toggle and coordinate payload

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 8: `compendium-map.ts` — markers, clusters, spiderfy, legend

**Files:**
- Create: `site/src/scripts/compendium-map.ts`
- Test: `site/tests/compendium-map.test.ts`

**Interfaces:**
- Consumes: `clusterPoints`, `CLUSTER_RADIUS`, `type Cluster` from `src/lib/map-clusters`; `colorsBySlug`, `legendFor` from `src/lib/map-legend`; `fitBounds` from `src/lib/slippy-map`; `createMapStage`, `type MapStage` from `./map-stage`; `type BrowsePhoto` from `src/lib/photo-browse`; `type SortKey` from `src/lib/photo-sort`.
- Produces:
  ```ts
  interface MarkerSelection { anchor: Point; cluster: Cluster }   // stage pixels
  interface CompendiumMapOptions { onSelect: (selection: MarkerSelection | null) => void }
  interface CompendiumMapController {
    destroy(): void;
    /** Re-frames and redraws for a new filtered set. */
    update(photos: BrowsePhoto[], sortKey: SortKey): void;
    /** Opens a cluster: zooms toward it, or fans it out when it cannot split. */
    open(cluster: Cluster): void;
  }
  function initCompendiumMap(root: HTMLElement, options: CompendiumMapOptions): CompendiumMapController | null;
  ```

**Design notes for the implementer.**

- **Click always freezes the popup**, for single pins and bubbles alike. The cluster action lives *in* the popup header, not on the marker. `onSelect` reports which cluster was hit; `open(cluster)` is what the popup's button calls back into. A marker click never zooms.
- **Spiderfy** applies only to an unsplittable cluster, and only on demand. Keep `fanned: string[] | null` holding the fanned cluster's slugs; when set, render one leaf pin per member on a circle of radius `CLUSTER_RADIUS * 1.6` around the anchor, plus an SVG leader line per leaf. A leaf click reports a single-member cluster through `onSelect`.
- **Markers are `<button>` elements**, so they are focusable and operable from the keyboard for free. Position them with `left`/`top` from `stage.toStage(cluster.center)` and `-translate-x-1/2 -translate-y-1/2`.
- **The segmented ring** for a multi-member bubble is a `conic-gradient` with one equal wedge per member, members ordered by the active scale, colors from `colorsBySlug`. Adjacent members sharing a color merge into one visual band, which is exactly what should happen under Color by Tier.
- **Every marker carries a white outline and drop shadow**, so color is never the only thing separating it from the terrain.
- **Photos with no coordinates are filtered out here**, not by the caller: `update` takes the whole filtered set and keeps the located ones. The caller needs the unlocated count for its own message, and deriving it in two places would let them disagree.

- [ ] **Step 1: Write the failing test**

Create `site/tests/compendium-map.test.ts`:

```ts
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
    map.update([photo('a', 37.16, -80.45), photo('b', 37.16, -80.44)], 'date');
    const [bubble] = markers();
    expect(bubble.textContent).toContain('2');
    map.open({ center: { x: 0, y: 0 }, slugs: ['a', 'b'], splittable: true });
    // Separating them is the whole point: the bubble becomes two pins.
    expect(markers().length).toBeGreaterThan(1);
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
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- compendium-map`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `site/src/scripts/compendium-map.ts`**

Write the module to satisfy the tests above, following these shapes:

```ts
import { CLUSTER_RADIUS, clusterPoints, type Cluster } from '../lib/map-clusters';
import { colorsBySlug, legendFor } from '../lib/map-legend';
import { fitBounds } from '../lib/slippy-map';
import type { BrowsePhoto } from '../lib/photo-browse';
import type { SortKey } from '../lib/photo-sort';
import type { Point } from '../lib/zoom';
import { createMapStage } from './map-stage';

/** How far a fanned leaf sits from its anchor, in stage pixels. */
const FAN_RADIUS = CLUSTER_RADIUS * 1.6;

export interface MarkerSelection {
  /** Stage pixels, so the popup can place itself beside the marker. */
  anchor: Point;
  cluster: Cluster;
}

export interface CompendiumMapOptions {
  /** A marker was clicked, or `null` when a click landed on the map itself. */
  onSelect: (selection: MarkerSelection | null) => void;
}

export interface CompendiumMapController {
  destroy(): void;
  /** Zooms toward a splittable cluster, or fans an unsplittable one. */
  open(cluster: Cluster): void;
  update(photos: BrowsePhoto[], sortKey: SortKey): void;
}
```

Hold this state in the closure: `located: BrowsePhoto[]`, `sortKey: SortKey`, `colors: Map<string, string>`, `fanned: string[] | null`, and the `MapStage`. Then:

- `draw()` — clear `[data-map-markers]`, compute `clusterPoints(located, stage.zoom())`, and for each cluster append a marker button positioned at `stage.toStage(cluster.center)`. Single-member markers get `background` from `colors.get(slug)`; multi-member markers get a `conic-gradient` built from their members' colors in scale order, a size scaled by member count, and the count as text. If `fanned` matches a cluster's slugs, also append one `[data-marker-leaf]` button per member around `FAN_RADIUS`, each with its own color, plus the leader lines.
- `drawLegend()` — `legendFor(located, sortKey)`; on `kind === 'tier'` fill `[data-legend-tiers]` with a swatch-and-label `<li>` per bucket and hide `[data-legend-dates]`; on `kind === 'date'` set `[data-legend-gradient]`'s `style.background` to a `linear-gradient(to right, …)` across the ramp, append one absolutely-positioned `<span>` per mark into `[data-legend-rug]` at `left: ${mark * 100}%`, and fill the endpoint labels. Hide `[data-map-legend]` when `located` is empty.
- `update(photos, sortKey)` — set `located` to the photos with non-null coordinates, clear `fanned`, recompute `colors`, `stage.moveTo(...fitBounds(located, stage.viewport()))`, then `drawLegend()`. `moveTo` renders, and `onRender` calls `draw()`.
- `open(cluster)` — splittable: `stage.moveTo(cluster.center, stage.zoom() + 1)`. Unsplittable: set `fanned = cluster.slugs` and `stage.render()`.
- Stage click (not on a marker) reports `onSelect(null)`; a marker click reports its cluster and anchor and calls `event.stopPropagation()`.
- Return `null` when `createMapStage` returns `null`, or when `[data-map-markers]` / `[data-map-legend]` are absent.

Register markers' listeners through the stage's lifetime: create your own `AbortController`, and have `destroy()` abort it *and* call `stage.destroy()`.

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -- compendium-map`
Expected: PASS, 100% on `src/scripts/compendium-map.ts`.

- [ ] **Step 5: Commit**

```bash
git add src/scripts/compendium-map.ts tests/compendium-map.test.ts
git commit -m "Add Compendium map markers, clustering, spiderfy and legend

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 9: `map-popup.ts` — the place card and the borrowed cards

**Files:**
- Create: `site/src/scripts/map-popup.ts`
- Test: `site/tests/map-popup.test.ts`

**Interfaces:**
- Produces:
  ```ts
  interface MapPopupOptions {
    /** Moves the named cards into the popup grid; owned by compendium-client.ts. */
    adopt: (slugs: string[], into: HTMLElement) => void;
    /** Opens the cluster behind the popup: zoom to separate, or fan out. */
    onOpenCluster: (cluster: Cluster) => void;
    /** Returns every borrowed card to the grid. */
    release: () => void;
  }
  interface MapPopup {
    close(): void;
    destroy(): void;
    show(selection: MarkerSelection, label: string): void;
  }
  function createMapPopup(root: HTMLElement, options: MapPopupOptions): MapPopup | null;
  ```

**The invariant this task must hold:**

> The popup borrows with `adopt(slugs, into)` and returns with `release()`, and `release()` runs at the top of every grid-mutating path — close, pin change, view switch, sort change, filter change.

`close()` therefore always calls `release()`, even when already closed. That idempotence is what makes the invariant cheap to honor from the client.

- [ ] **Step 1: Write the failing test**

Create `site/tests/map-popup.test.ts`:

```ts
// @vitest-environment happy-dom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createMapPopup, type MapPopup } from '../src/scripts/map-popup';
import type { Cluster } from '../src/lib/map-clusters';

const selection = (slugs: string[], splittable: boolean) => ({
  anchor: { x: 100, y: 120 },
  cluster: { center: { x: 0, y: 0 }, slugs, splittable } satisfies Cluster,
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
    expect(el('[data-popup-count]').textContent).toContain('2');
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
    expect(released).toBe(1);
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
    expect(released).toBe(1);
  });

  it('closes on Escape', () => {
    const map = mount();
    map.show(selection(['a'], false), 'anywhere');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(el('[data-map-popup]').hidden).toBe(true);
  });

  it('returns the cards even when closed twice, so the grid is never left short', () => {
    const map = mount();
    map.show(selection(['a'], false), 'anywhere');
    map.close();
    map.close();
    expect(released).toBe(2);
    expect(el('[data-map-popup]').hidden).toBe(true);
  });

  it('places itself beside the marker it belongs to', () => {
    const map = mount();
    map.show(selection(['a'], false), 'anywhere');
    expect(el('[data-map-popup]').style.left).toBe('100px');
    expect(el('[data-map-popup]').style.top).toBe('120px');
  });

  it('releases its listeners on destroy', () => {
    const map = mount();
    map.destroy();
    popup = null;
    expect(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))).not.toThrow();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- map-popup`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `site/src/scripts/map-popup.ts`**

Satisfy the tests above. Structure:

- Query `[data-map-popup]`, `[data-popup-label]`, `[data-popup-count]`, `[data-popup-grid]`, and the two `[data-popup-action]` buttons. Return `null` if any is missing.
- `show(selection, label)` — call `close()` first (which releases any previously borrowed cards), then fill the label and count, position the popup at the anchor, set the split button's text and `hidden` from `cluster.slugs.length > 1` and `cluster.splittable`, remember the cluster, call `options.adopt(cluster.slugs, gridEl)`, and unhide.
- `close()` — always call `options.release()`, clear the remembered cluster, hide the popup. Idempotent on purpose: it is the one call every grid-mutating path makes, and making the caller track whether it is needed is how borrowed cards go missing.
- Wire the close button, the split button (`options.onOpenCluster(cluster)`), and a window `keydown` for Escape, all through one `AbortController` aborted by `destroy()`.

Count text: `` `${slugs.length} photo${slugs.length === 1 ? '' : 's'} here` ``.

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -- map-popup`
Expected: PASS, 100% on `src/scripts/map-popup.ts`.

- [ ] **Step 5: Commit**

```bash
git add src/scripts/map-popup.ts tests/map-popup.test.ts
git commit -m "Add the map popup, borrowing real photo cards from the grid

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 10: Wire the view into `compendium-client.ts`

**Files:**
- Modify: `site/src/scripts/compendium-client.ts`
- Test: `site/tests/compendium-client.test.ts`

**Interfaces:**
- Consumes everything produced by Tasks 5, 8 and 9.
- Produces no exports: this is the page's entry point. It owns the grid, and therefore owns `adopt`/`release`.

**What it adds:**

- `view` read from and written to the controls and the URL, alongside the existing sort and filters.
- Switching the view: toggle `hidden` on `#photo-grid` and `[data-compendium-map]`, and swap the sort control's label between "Sort by" and "Color by".
- `adopt(slugs, into)` / `release()` over the real cards.
- The unlocated count line in Map view.
- Lazy map construction: `initCompendiumMap` is called the first time Map view is entered, not on page load, so a visitor who never opens the map never fetches a tile.

- [ ] **Step 1: Write the failing tests**

Append to `site/tests/compendium-client.test.ts`, following that file's existing mounting helper:

```ts
describe('view switching', () => {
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
});

describe('the adopt/release invariant', () => {
  it('returns every card to the grid in sort order after any sequence of interactions', async () => {
    await mount();
    const all = [...document.querySelectorAll('#photo-grid > li')].map((card) => card.id);

    chooseView('map');
    document.querySelector<HTMLButtonElement>('[data-marker]')?.click();
    document.querySelector<HTMLSelectElement>('#sort-select')!.value = 'tier';
    document.querySelector<HTMLSelectElement>('#sort-select')!.dispatchEvent(new Event('change'));
    document.querySelector<HTMLButtonElement>('[data-marker]')?.click();
    chooseView('thumbnails');

    const after = [...document.querySelectorAll('#photo-grid > li')].map((card) => card.id);
    expect(after).toHaveLength(all.length);
    expect([...after].sort()).toEqual([...all].sort());
    expect(document.querySelectorAll('[data-popup-grid] > li')).toHaveLength(0);
  });
});
```

Add a `chooseView` helper beside the file's existing helpers:

```ts
const chooseView = (view: string): void => {
  const option = document.querySelector<HTMLInputElement>(`[data-view-option][value="${view}"]`)!;
  option.checked = true;
  option.dispatchEvent(new Event('change', { bubbles: true }));
};
```

The fixture that `mount()` builds needs the Task 7 markup added: the View radios, `[data-sort-label]`, `#browse-unlocated`, and the whole `[data-compendium-map]` figure. Give its stage a `clientWidth`/`clientHeight` the way `map-stage.test.ts` does, and make at least one fixture photo unlocated so the count line has something to report.

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- compendium-client`
Expected: FAIL — no view handling.

- [ ] **Step 3: Implement in `site/src/scripts/compendium-client.ts`**

Add to the imports:

```ts
import { filterPhotos, parseBrowseState, parseViewKey, type BrowsePhoto, type BrowseState, type ViewKey } from '../lib/photo-browse';
import { initCompendiumMap, type CompendiumMapController } from './compendium-map';
import { createMapPopup } from './map-popup';
import { formatLocation } from '../lib/photo-display';
```

Change the payload's type from `PhotoSummary[]` to `BrowsePhoto[]`, and query the new elements (`[data-view-option]`, `[data-sort-label]`, `#browse-unlocated`, `[data-compendium-map]`). Then:

- Extend `readControls` with `view: parseViewKey(viewInputs.find((input) => input.checked)?.value)` and `writeControls` to check the matching radio.
- Add the card-borrowing pair, which the map never does itself:

  ```ts
  // The popup shows the real PhotoCard nodes rather than a second card
  // implementation, so they are moved out of the grid and must come back.
  // `release` is `applySort`'s existing re-append: returning a borrowed card is
  // a call to code that already runs on every sort change.
  const adopt = (slugs: string[], into: HTMLElement): void => {
    for (const slug of slugs) {
      const card = document.getElementById(photoCardId(slug));
      if (card) into.appendChild(card);
    }
  };
  const release = (): void => apply(readControls());
  ```

- In `apply(state)`, **call `release`'s work first**: the existing loop already re-appends every card to the grid in sort order, so it *is* the release path. Add the view handling at its end:

  ```ts
  gridEl.hidden = state.view === 'map';
  mapEl.hidden = state.view !== 'map';
  sortLabelEl.textContent = state.view === 'map' ? 'Color by' : 'Sort by';

  const unlocated = matching.filter((photo) => photo.latitude === null || photo.longitude === null).length;
  unlocatedEl.hidden = state.view !== 'map' || unlocated === 0;
  unlocatedEl.textContent = `${unlocated} photo${unlocated === 1 ? ' has' : 's have'} no location`;

  if (state.view === 'map') map().update(matching, state.sort);
  ```

  Note the ordering trap: `apply` is what `release` calls, so `apply` must not itself call `release`. Hide the popup instead — `map()`'s controller owns it, and `update` clears the fan.

- Build the map lazily, once:

  ```ts
  let controller: CompendiumMapController | null = null;
  const map = (): CompendiumMapController => {
    if (controller) return controller;
    const built = initCompendiumMap(mapEl, { onSelect: (selection) => (selection ? popup?.show(selection, labelFor(selection.cluster)) : popup?.close()) });
    ...
  };
  ```

  with `labelFor` reading the cluster's first member's coordinates through `formatLocation` so the popup's place label matches the rest of the site exactly. Wire `createMapPopup(mapEl, { adopt, onOpenCluster: (cluster) => map().open(cluster), release })`.

- Add the view radios to the `onChange` listener list at the bottom of the file.

- [ ] **Step 4: Run the full suite**

Run: `npm test`
Expected: PASS, 100% per file across every new and modified module.

- [ ] **Step 5: Verify in the browser**

Run: `npm run build`, then `astro dev --background` and open `/compendium`.

Check, in order:
1. Switch to Map — pins appear, framed to the collection, and the URL reads `?view=map`.
2. Switch "Color by" between Date and Tier — the legend changes shape (gradient with notches vs. swatches), and pins recolor.
3. Hover a pin — the popup opens. Click it — the popup stays after the pointer leaves.
4. Open the 7-photo cluster — the popup header offers "Fan out"; use it and the members fan onto leader lines.
5. Open a multi-coordinate cluster — the header offers "Zoom in to separate".
6. Dismiss with `×`, Escape, and a click on the map.
7. Switch back to Thumbnails — **every card is back in the grid, in sort order, none missing.**
8. Narrow the date filter and confirm both views agree on the count, and that the "no location" line appears only in Map view.

Then `astro dev stop`.

- [ ] **Step 6: Commit**

```bash
git add src/scripts/compendium-client.ts tests/compendium-client.test.ts
git commit -m "$(cat <<'EOF'
Wire the Map view into the Compendium client

The client owns the grid, so it owns adopt/release: the popup borrows real
PhotoCard nodes and they are returned through applySort's existing
re-append on every grid-mutating path. The map is built the first time Map
view is entered, so a visitor who never opens it never fetches a tile.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

- [ ] **Step 7: Open PR B**

Ask Zack before pushing.

---

## Self-Review

**Spec coverage.** Walking the spec's cycle-2 sections against the tasks:

| Spec section | Task |
|---|---|
| Extracting the map stage | 1 |
| `fitBounds` | 2 |
| `map-clusters.ts`, `splittable`, spiderfy | 3 (logic), 8 (rendering) |
| `map-legend.ts`, continuous date ramp, rug plot | 4 (logic), 8 (rendering) |
| Pin/bubble rendering, segmented ring, outline and shadow | 8 |
| Where the cluster action lives (click always freezes; action in the popup header) | 8 (`onSelect`), 9 (the labelled control) |
| The popup as a place card; `adopt`/`release` invariant | 9, 10 |
| `view` in `BrowseState` and the URL contract | 5 |
| `BrowsePhoto` with coordinates, no image data | 5, 7 |
| View toggle, Sort by / Color by label, live count, no-location line | 7, 10 |
| Legend in the map's corner | 7 (shell), 8 (fill) |
| Testing table | every task ships its tests in the same commit |

Two spec items are **already done** and carry no task: the retuned tier palette (cycle 1, `global.css:42-48` and `:66-72`) and the hidden-not-removed grid cards (cycle 1, `compendium-client.ts:34`). One is **out of scope** by the spec's own list and is not planned: raising `MAX_ZOOM` or `COORDINATE_DECIMALS`.

One spec item has **no task and should not**: `bucketDatesForLegend`. Commit `b6a45ef` removed it from the design.

**Type consistency.** `MapStage` is defined once in Task 1 and extended once in Task 6; Tasks 8 and 10 use only `center`, `moveTo`, `render`, `toStage`, `viewport`, `zoom`, `destroy`. `Cluster` is produced in Task 3 and consumed unchanged by 8, 9, 10. `MarkerSelection` is produced in Task 8 and consumed by 9 and 10 with the same `{ anchor, cluster }` shape. `adopt` takes `(slugs, into)` everywhere it appears (Tasks 9 and 10). `legendFor`/`colorsBySlug` take `PhotoSummary[]`, which `BrowsePhoto[]` satisfies structurally.

**Known risk, flagged rather than planned around.** Task 10 is the largest and most coupled task, and its fixture work (extending `compendium-client.test.ts`'s mount helper with the full map markup) is the most likely place to lose time. If it proves unwieldy, the natural split is to land view switching and the unlocated count first, then the popup wiring and the `adopt`/`release` invariant as a second commit — both are independently testable, and the invariant test is the one that matters most.
